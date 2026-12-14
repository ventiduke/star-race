// The phone itself: its whole screen, its home screen, and keeping it awake.
//
// Each of these is something some browsers offer and some do not, so each is
// asked for in a way that is allowed to fail, and says whether it is there.

/** Whether a page may ask this browser for the whole screen. An iPhone's will not. */
export const canFullscreen = (): boolean => typeof document.documentElement.requestFullscreen === 'function';

/** Whether the game was opened from the home screen, with no browser round it. */
export function isInstalled(): boolean {
  try {
    return (
      window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

/** Whether this is a thing held in a hand: the only place a home screen is worth mentioning. */
export function isTouch(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/**
 * Fill the screen, or stop filling it. Full screen first, then the turn: a
 * page may only ask for an orientation once it has the whole screen, and some
 * phones will not let it ask at all.
 */
export function toggleFullscreen(): void {
  if (!canFullscreen()) return;
  if (document.fullscreenElement !== null) {
    void document.exitFullscreen();
    return;
  }
  const lock = (): void => {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (kind: string) => Promise<void> };
    orientation.lock?.('landscape').catch(() => undefined);
  };
  document.documentElement.requestFullscreen().then(lock, () => undefined);
}

export interface Wake {
  /** Keep the screen on from now, or let it sleep again. */
  hold(on: boolean): void;
  /** Whether the screen is being held awake at this moment. */
  readonly held: boolean;
}

interface Sentinel {
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
}

/**
 * A race is fifty seconds without a touch, and a phone left alone that long
 * dims and locks. While something is playing the screen is asked to stay on.
 * The browser takes the lock back whenever the page is hidden, so it is asked
 * for again when the page returns.
 */
export function createWake(): Wake {
  let wanted = false;
  let sentinel: Sentinel | undefined;
  /** Whether a lock has been asked for and not yet answered: a second asking then would be a second lock, and nothing would ever let it go. */
  let asking = false;
  const lock = (navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<Sentinel> } }).wakeLock;

  const ask = (): void => {
    if (lock === undefined || !wanted || asking || sentinel !== undefined || document.visibilityState !== 'visible') return;
    asking = true;
    lock.request('screen').then(
      (got) => {
        asking = false;
        // It may have stopped being wanted while it was being asked for.
        if (!wanted) {
          void got.release().catch(() => undefined);
          return;
        }
        sentinel = got;
        got.addEventListener('release', () => {
          if (sentinel === got) sentinel = undefined;
        });
      },
      () => {
        asking = false;
      },
    );
  };
  document.addEventListener('visibilitychange', ask);

  return {
    hold(on) {
      if (on === wanted) return;
      wanted = on;
      if (on) ask();
      else {
        const had = sentinel;
        sentinel = undefined;
        void had?.release().catch(() => undefined);
      }
    },
    get held() {
      return sentinel !== undefined;
    },
  };
}
