import { describe, expect, it } from 'vitest';
import { createSound } from '../../src/arena/ui/audio';

/**
 * Sound is judged by ear, and nothing here can hear. What can be pinned is the
 * promise the rest of the game leans on: that where there is no audio at all —
 * a test, a browser that has not been touched yet, a device with none — every
 * call does nothing and breaks nothing.
 */
describe('sound, where there is none', () => {
  it('can be asked for anything and says nothing', () => {
    const sound = createSound();
    expect(() => {
      sound.unlock();
      sound.scene('race');
      sound.ready();
      sound.engine(0.8, true);
      sound.engine(undefined);
      for (const kind of ['tap', 'pick', 'buy', 'sell', 'no', 'open', 'close', 'race', 'augment'] as const) {
        sound.ui(kind);
      }
      sound.event({ tick: 0, kind: 'go' }, 0);
      sound.event({ tick: 1, kind: 'wreck', ship: 0, other: 1, what: 'missile' }, 0);
      sound.event({ tick: 2, kind: 'fire', ship: 1, other: 0, what: 'laser' }, 0);
      sound.event({ tick: 3, kind: 'salvage', ship: 0, amount: 1 }, 0);
      sound.event({ tick: 4, kind: 'finish', ship: 0, amount: 1 }, 0);
      sound.scene('garage');
    }).not.toThrow();
    expect(sound.level()).toBe(0);
  });

  it('is on until it is turned off, and says which', () => {
    const sound = createSound();
    expect(sound.on).toBe(true);
    expect(sound.toggle()).toBe(false);
    expect(sound.on).toBe(false);
    expect(sound.toggle()).toBe(true);
  });
});
