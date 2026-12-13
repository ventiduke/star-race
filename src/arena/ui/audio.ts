// Sound: the music under everything, a click for every tap, and the race.
//
// All of it is made here, as it is needed, out of oscillators and noise —
// there is not a sound file in the game. That is partly size (a page that is a
// megabyte should not grow a second megabyte of music) and partly that a
// synthesised sound can be told how hard something hit.
//
// A browser will not make a sound until the player has touched the page, so
// nothing exists until `unlock` is called from a tap. Before that, and on a
// device with no audio at all, every call here does nothing and says nothing.
//
// The music is not a tune. It is four slow chords, a pad that swells into each
// one, a note or two picked out over the top at no fixed time, and — while a
// race is on — a pulse underneath. It can loop for an hour without anybody
// noticing where it joins, because it does not join.

import type { RaceEvent } from '../sim/race';

export type UiSound = 'tap' | 'pick' | 'buy' | 'sell' | 'no' | 'open' | 'close' | 'race' | 'augment';
export type Scene = 'garage' | 'race' | 'results';

export interface Sound {
  /** Call from a tap: makes the audio, the first time, and starts the music. */
  unlock(): void;
  /** Turn everything on or off. Returns whether it is now on. */
  toggle(): boolean;
  readonly on: boolean;
  ui(kind: UiSound): void;
  /** One thing that happened in a race. `me` is the player's ship. */
  event(event: RaceEvent, me: number): void;
  /** The lights: a beep for each second of the hold. */
  ready(): void;
  scene(scene: Scene): void;
  /**
   * The player's engine: how fast it is going as a share of flat out, and
   * whether the camera is behind it. Undefined when there is no race.
   */
  engine(speed: number | undefined, close?: boolean): void;
  /** How loud it is right now, 0 to 1: for a script that wants to know it is making a sound. */
  level(): number;
}

const KEY = 'star-race.sound';

/** The four chords, as semitones from A2. A minor ninth, F major seventh, C major seventh, G sixth. */
const CHORDS: readonly (readonly number[])[] = [
  [0, 7, 15, 22, 26],
  [-4, 3, 12, 19, 24],
  [3, 10, 19, 26, 31],
  [-2, 5, 14, 21, 26],
];
/** How long a chord is held, in seconds, and the pulse's beats a minute. */
const CHORD_TIME = 9.6;
const BPM = 100;
const A2 = 110;
const hz = (semis: number): number => A2 * Math.pow(2, semis / 12);

type Bus = 'ui' | 'sfx' | 'music';

export function createSound(): Sound {
  let ctx: AudioContext | undefined;
  let on = true;
  try {
    on = window.localStorage.getItem(KEY) !== '0';
  } catch {
    on = true;
  }

  let master: GainNode | undefined;
  let probe: AnalyserNode | undefined;
  const bus: Partial<Record<Bus, GainNode>> = {};
  let noiseBuffer: AudioBuffer | undefined;
  let echo: DelayNode | undefined;

  let scene: Scene = 'garage';
  /** Where the music has been written up to, in the audio clock's seconds. */
  let chordAt = 0;
  let chord = 0;
  let beatAt = 0;
  let beat = 0;
  let pingAt = 0;

  let engineOsc: OscillatorNode | undefined;
  let engineSub: OscillatorNode | undefined;
  let engineGain: GainNode | undefined;
  let engineFilter: BiquadFilterNode | undefined;

  /** The last time each kind of far-off sound was made: a field of ten is not ten times as loud. */
  const lastFar = new Map<string, number>();

  const now = (): number => ctx?.currentTime ?? 0;

  /** A note: an oscillator with a shape to its loudness, and perhaps a slide in pitch. */
  function tone(
    freq: number,
    opts: {
      type?: OscillatorType;
      dur: number;
      gain: number;
      to?: number;
      attack?: number;
      at?: number;
      bus?: Bus;
      detune?: number;
      echo?: number;
    },
  ): void {
    const out = bus[opts.bus ?? 'sfx'];
    if (ctx === undefined || out === undefined || !on) return;
    const t = (opts.at ?? now()) + 0.001;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (opts.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + opts.dur);
    if (opts.detune !== undefined) osc.detune.value = opts.detune;
    const attack = Math.min(opts.attack ?? 0.005, opts.dur * 0.5);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    osc.connect(gain).connect(out);
    if (opts.echo !== undefined && echo !== undefined) {
      const send = ctx.createGain();
      send.gain.value = opts.echo;
      gain.connect(send).connect(echo);
    }
    osc.start(t);
    osc.stop(t + opts.dur + 0.05);
  }

  /** A burst of noise through a filter that may sweep: every whoosh, hiss and bang. */
  function noise(opts: {
    dur: number;
    gain: number;
    type?: BiquadFilterType;
    from: number;
    to?: number;
    q?: number;
    attack?: number;
    at?: number;
    bus?: Bus;
  }): void {
    const out = bus[opts.bus ?? 'sfx'];
    if (ctx === undefined || out === undefined || noiseBuffer === undefined || !on) return;
    const t = (opts.at ?? now()) + 0.001;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'lowpass';
    filter.Q.value = opts.q ?? 0.8;
    filter.frequency.setValueAtTime(opts.from, t);
    if (opts.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.to), t + opts.dur);
    const gain = ctx.createGain();
    const attack = Math.min(opts.attack ?? 0.004, opts.dur * 0.5);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(filter).connect(gain).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + opts.dur + 0.05);
  }

  // -------------------------------------------------------------------------
  // The music
  // -------------------------------------------------------------------------

  /** One chord of the pad: each note twice, a little apart, swelling in and falling away. */
  function pad(at: number, notes: readonly number[]): void {
    const out = bus.music;
    if (ctx === undefined || out === undefined) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, at);
    filter.frequency.linearRampToValueAtTime(1300, at + CHORD_TIME * 0.5);
    filter.frequency.linearRampToValueAtTime(600, at + CHORD_TIME * 1.2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.09, at + CHORD_TIME * 0.4);
    gain.gain.linearRampToValueAtTime(0.0001, at + CHORD_TIME * 1.3);
    filter.connect(gain).connect(out);
    if (echo !== undefined) {
      const send = ctx.createGain();
      send.gain.value = 0.3;
      gain.connect(send).connect(echo);
    }
    notes.forEach((semis, i) => {
      for (const detune of [-7, 6]) {
        const osc = (ctx as AudioContext).createOscillator();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.value = hz(semis);
        osc.detune.value = detune + i;
        osc.connect(filter);
        osc.start(at);
        osc.stop(at + CHORD_TIME * 1.35);
      }
    });
  }

  /**
   * Write the music a little way ahead of where the clock is. Called often;
   * each call only adds what has come due since the last.
   */
  function compose(): void {
    if (ctx === undefined || !on) return;
    const ahead = now() + 0.6;
    const notes = CHORDS[chord % CHORDS.length] as readonly number[];

    while (chordAt < ahead) {
      pad(Math.max(chordAt, now()), CHORDS[chord % CHORDS.length] as readonly number[]);
      chordAt += CHORD_TIME;
      chord += 1;
    }

    // A note picked out over the top, when it likes: more of them in the garage.
    while (pingAt < ahead) {
      const semis = (notes[1 + Math.floor(Math.random() * (notes.length - 1))] ?? 12) + 12;
      tone(hz(semis), {
        type: 'sine',
        dur: 2.2,
        gain: scene === 'race' ? 0.02 : 0.045,
        attack: 0.02,
        at: Math.max(pingAt, now()),
        bus: 'music',
        echo: 0.5,
      });
      pingAt += (scene === 'race' ? 3.2 : 1.6) + Math.random() * 3.4;
    }

    // Under a race: the chord's root on every half beat, and a tick between.
    const step = 60 / BPM / 2;
    while (beatAt < ahead) {
      const at = Math.max(beatAt, now());
      if (scene === 'race') {
        const root = (CHORDS[Math.max(0, chord - 1) % CHORDS.length] as readonly number[])[0] ?? 0;
        const strong = beat % 4 === 0;
        tone(hz(root - 12 + (beat % 8 === 6 ? 7 : 0)), {
          type: 'sawtooth',
          dur: step * 0.9,
          gain: strong ? 0.085 : 0.05,
          at,
          bus: 'music',
        });
        if (beat % 2 === 1) noise({ dur: 0.04, gain: 0.03, type: 'highpass', from: 6000, at, bus: 'music' });
        if (beat % 8 === 4) noise({ dur: 0.12, gain: 0.045, type: 'bandpass', from: 1800, q: 1.2, at, bus: 'music' });
      }
      beatAt += step;
      beat += 1;
    }
  }

  // -------------------------------------------------------------------------
  // Starting, and stopping
  // -------------------------------------------------------------------------

  function build(): void {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor === undefined) return;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = on ? 0.9 : 0;
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    probe = ctx.createAnalyser();
    probe.fftSize = 1024;
    master.connect(squash).connect(probe).connect(ctx.destination);

    const levels: Record<Bus, number> = { ui: 0.5, sfx: 0.8, music: 0.55 };
    for (const name of ['ui', 'sfx', 'music'] as const) {
      const gain = ctx.createGain();
      gain.gain.value = levels[name];
      gain.connect(master);
      bus[name] = gain;
    }

    // Space: one echo, fed back into itself, that the music and a few effects lean on.
    echo = ctx.createDelay(1.5);
    echo.delayTime.value = 0.42;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.38;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1800;
    echo.connect(damp).connect(feedback).connect(echo);
    damp.connect(bus.music as GainNode);

    const length = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;

    chordAt = beatAt = now() + 0.05;
    pingAt = now() + 1.5;
    window.setInterval(compose, 120);
    compose();

    // A page nobody is looking at should not be humming to itself.
    document.addEventListener('visibilitychange', () => {
      if (ctx === undefined) return;
      if (document.hidden) void ctx.suspend();
      else if (on) void ctx.resume();
    });
  }

  function stopEngine(): void {
    if (engineGain !== undefined && ctx !== undefined) {
      engineGain.gain.setTargetAtTime(0.0001, now(), 0.08);
    }
  }

  const far = (key: string, gap: number): boolean => {
    const was = lastFar.get(key) ?? -1;
    if (now() - was < gap) return false;
    lastFar.set(key, now());
    return true;
  };

  return {
    get on() {
      return on;
    },

    unlock() {
      if (ctx === undefined) {
        try {
          build();
        } catch {
          ctx = undefined;
        }
      }
      if (ctx !== undefined && on && ctx.state === 'suspended') void ctx.resume();
    },

    toggle() {
      on = !on;
      try {
        window.localStorage.setItem(KEY, on ? '1' : '0');
      } catch {
        // It is simply not remembered.
      }
      if (ctx !== undefined && master !== undefined) {
        master.gain.setTargetAtTime(on ? 0.9 : 0, now(), 0.05);
        if (on) {
          // Pick the music up from here rather than play what was missed.
          chordAt = beatAt = now() + 0.05;
          pingAt = now() + 1;
          void ctx.resume();
        }
      }
      return on;
    },

    ui(kind) {
      switch (kind) {
        case 'tap':
          tone(720, { dur: 0.05, gain: 0.16, to: 540, bus: 'ui' });
          break;
        case 'pick':
          tone(880, { type: 'triangle', dur: 0.07, gain: 0.2, bus: 'ui' });
          break;
        case 'buy':
          tone(660, { type: 'triangle', dur: 0.09, gain: 0.26, bus: 'ui' });
          tone(990, { type: 'triangle', dur: 0.16, gain: 0.26, at: now() + 0.07, bus: 'ui', echo: 0.2 });
          break;
        case 'sell':
          tone(880, { type: 'triangle', dur: 0.08, gain: 0.2, bus: 'ui' });
          tone(587, { type: 'triangle', dur: 0.14, gain: 0.2, at: now() + 0.07, bus: 'ui' });
          break;
        case 'no':
          tone(150, { type: 'square', dur: 0.12, gain: 0.12, to: 110, bus: 'ui' });
          break;
        case 'open':
          noise({ dur: 0.16, gain: 0.1, type: 'bandpass', from: 500, to: 2400, q: 1.5, bus: 'ui' });
          break;
        case 'close':
          noise({ dur: 0.14, gain: 0.09, type: 'bandpass', from: 2200, to: 500, q: 1.5, bus: 'ui' });
          break;
        case 'race':
          noise({ dur: 0.7, gain: 0.2, type: 'bandpass', from: 200, to: 3000, q: 2, attack: 0.3, bus: 'ui' });
          tone(110, { type: 'sawtooth', dur: 0.7, gain: 0.12, to: 440, attack: 0.3, bus: 'ui' });
          break;
        case 'augment':
          [0, 4, 7, 12].forEach((semis, i) =>
            tone(hz(semis + 24), { type: 'triangle', dur: 0.5, gain: 0.2, at: now() + i * 0.07, bus: 'ui', echo: 0.4 }),
          );
          break;
      }
    },

    ready() {
      tone(440, { type: 'square', dur: 0.12, gain: 0.12 });
    },

    event(event, me) {
      if (ctx === undefined || !on) return;
      const mine = 'ship' in event && event.ship === me;
      const byMe = 'other' in event && event.other === me;
      // What happens to the player is heard; what happens to somebody else is overheard.
      const near = mine || byMe;
      const vol = near ? 1 : 0.28;
      switch (event.kind) {
        case 'go':
          tone(880, { type: 'square', dur: 0.4, gain: 0.16, echo: 0.3 });
          noise({ dur: 0.9, gain: 0.16, type: 'bandpass', from: 300, to: 2600, q: 1.5, attack: 0.1 });
          break;
        case 'boost':
          if (!near && !far('boost', 0.25)) break;
          noise({ dur: 0.7, gain: 0.26 * vol, type: 'bandpass', from: 400, to: 3200, q: 2.5, attack: 0.05 });
          tone(90, { type: 'sawtooth', dur: 0.6, gain: 0.12 * vol, to: 260 });
          break;
        case 'repair':
          if (!near) break;
          tone(520, { type: 'sine', dur: 0.35, gain: 0.16, to: 1040, attack: 0.05 });
          break;
        case 'fire':
          if (!near && !far(`fire${event.what}`, 0.12)) break;
          if (event.what === 'laser') {
            tone(1500, { type: 'sawtooth', dur: 0.13, gain: 0.13 * vol, to: 280 });
          } else if (event.what === 'missile') {
            noise({ dur: 0.45, gain: 0.2 * vol, type: 'bandpass', from: 2400, to: 500, q: 1.2 });
            tone(220, { type: 'sawtooth', dur: 0.4, gain: 0.1 * vol, to: 70 });
          } else if (event.what === 'mine') {
            tone(300, { type: 'square', dur: 0.06, gain: 0.1 * vol, to: 180 });
            tone(240, { type: 'square', dur: 0.06, gain: 0.1 * vol, at: now() + 0.09 });
          } else {
            tone(70, { type: 'square', dur: 0.5, gain: 0.2 * vol, to: 34 });
            noise({ dur: 0.5, gain: 0.18 * vol, type: 'highpass', from: 3000, to: 600 });
          }
          break;
        case 'hit':
          if (event.what === 'debris') {
            if (mine) noise({ dur: 0.25, gain: 0.14, type: 'bandpass', from: 900, q: 0.7 });
            break;
          }
          if (!near && !far('hit', 0.1)) break;
          tone(150, { type: 'sine', dur: 0.16, gain: Math.min(0.5, 0.18 + event.amount / 300) * vol, to: 48 });
          noise({ dur: 0.12, gain: 0.2 * vol, type: 'lowpass', from: 2400, to: 300 });
          break;
        case 'miss':
          if (near) noise({ dur: 0.1, gain: 0.08, type: 'highpass', from: 5000 });
          break;
        case 'thread':
          // A way through the rock: two quick rising notes, for the player only.
          if (mine) {
            tone(520, { type: 'triangle', dur: 0.08, gain: 0.1 });
            tone(780, { type: 'triangle', dur: 0.1, gain: 0.1, at: now() + 0.07 });
          }
          break;
        case 'wide':
          if (mine) noise({ dur: 0.4, gain: 0.16, type: 'bandpass', from: 1300, to: 700, q: 4 });
          break;
        case 'wreck':
          if (!near && !far('wreck', 0.2)) break;
          noise({ dur: 1.1, gain: 0.5 * vol, type: 'lowpass', from: 2600, to: 70 });
          tone(95, { type: 'sine', dur: 0.9, gain: 0.4 * vol, to: 28 });
          break;
        case 'restart':
          if (!mine) break;
          tone(220, { type: 'triangle', dur: 0.14, gain: 0.14 });
          tone(440, { type: 'triangle', dur: 0.24, gain: 0.14, at: now() + 0.12 });
          break;
        case 'pass':
          if (mine) tone(660, { type: 'triangle', dur: 0.16, gain: 0.15, to: 990 });
          else if (byMe) tone(520, { type: 'triangle', dur: 0.18, gain: 0.12, to: 330 });
          break;
        case 'salvage':
          if (!mine) break;
          tone(1320, { type: 'triangle', dur: 0.08, gain: 0.18 });
          tone(1760, { type: 'triangle', dur: 0.2, gain: 0.18, at: now() + 0.06, echo: 0.3 });
          break;
        case 'lap':
          if (!mine) break;
          tone(880, { type: 'sine', dur: 0.4, gain: 0.14, echo: 0.3 });
          tone(1320, { type: 'sine', dur: 0.5, gain: 0.12, at: now() + 0.1, echo: 0.3 });
          break;
        case 'finish': {
          if (!mine) break;
          // Up for a podium, level for the middle, down for the back.
          const shape = event.amount <= 3 ? [0, 4, 7, 12] : event.amount <= 6 ? [0, 7, 7, 12] : [7, 5, 3, 0];
          shape.forEach((semis, i) =>
            tone(hz(semis + 12), {
              type: 'triangle',
              dur: 0.5,
              gain: 0.2,
              at: now() + i * 0.13,
              echo: 0.4,
            }),
          );
          break;
        }
      }
    },

    scene(next) {
      scene = next;
      if (next !== 'race') stopEngine();
    },

    engine(speed, close = false) {
      if (ctx === undefined || !on || speed === undefined) {
        stopEngine();
        return;
      }
      if (engineOsc === undefined) {
        engineOsc = ctx.createOscillator();
        engineOsc.type = 'sawtooth';
        engineSub = ctx.createOscillator();
        engineSub.type = 'square';
        engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineGain = ctx.createGain();
        engineGain.gain.value = 0.0001;
        engineOsc.connect(engineFilter);
        engineSub.connect(engineFilter);
        engineFilter.connect(engineGain).connect(bus.sfx as GainNode);
        engineOsc.start();
        engineSub.start();
      }
      const s = Math.max(0, Math.min(1.5, speed));
      const t = now();
      engineOsc.frequency.setTargetAtTime(52 + 78 * s, t, 0.12);
      engineSub?.frequency.setTargetAtTime((52 + 78 * s) / 2, t, 0.12);
      engineFilter?.frequency.setTargetAtTime(180 + 900 * s, t, 0.12);
      engineGain?.gain.setTargetAtTime((close ? 0.075 : 0.03) * (0.35 + 0.65 * Math.min(1, s)), t, 0.15);
    },

    level() {
      if (probe === undefined) return 0;
      const data = new Float32Array(probe.fftSize);
      probe.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      return Math.sqrt(sum / data.length);
    },
  };
}
