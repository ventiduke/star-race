import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWake } from '../../src/arena/app/device';

/** A browser's wake lock, as much of it as the game uses: every lock asked for, and whether it has been let go. */
function fakeLocks() {
  const locks: { released: boolean; listeners: (() => void)[] }[] = [];
  const page = { visibilityState: 'visible', listeners: [] as (() => void)[] };
  vi.stubGlobal('navigator', {
    wakeLock: {
      request: () => {
        const lock = { released: false, listeners: [] as (() => void)[] };
        locks.push(lock);
        return Promise.resolve({
          release: () => {
            lock.released = true;
            for (const listener of lock.listeners) listener();
            return Promise.resolve();
          },
          addEventListener: (_: 'release', listener: () => void) => lock.listeners.push(listener),
        });
      },
    },
  });
  vi.stubGlobal('document', {
    get visibilityState() {
      return page.visibilityState;
    },
    addEventListener: (_: string, listener: () => void) => page.listeners.push(listener),
  });
  return {
    locks,
    held: () => locks.filter((lock) => !lock.released).length,
    /** The page goes away, and the browser takes every lock back; or it returns. */
    show(visible: boolean) {
      page.visibilityState = visible ? 'visible' : 'hidden';
      if (!visible) {
        for (const lock of locks) {
          if (lock.released) continue;
          lock.released = true;
          for (const listener of lock.listeners) listener();
        }
      }
      for (const listener of page.listeners) listener();
    },
  };
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

afterEach(() => vi.unstubAllGlobals());

describe('keeping the screen awake', () => {
  it('holds one lock while something plays and lets it go after', async () => {
    const browser = fakeLocks();
    const wake = createWake();
    expect(wake.held).toBe(false);
    wake.hold(true);
    await settle();
    expect(wake.held).toBe(true);
    expect(browser.held()).toBe(1);
    wake.hold(false);
    await settle();
    expect(wake.held).toBe(false);
    expect(browser.held()).toBe(0);
  });

  it('never holds two: pause and play again before the first answer has come', async () => {
    const browser = fakeLocks();
    const wake = createWake();
    wake.hold(true);
    wake.hold(false);
    wake.hold(true);
    await settle();
    expect(browser.held()).toBe(1);
    // And when it is let go, nothing is left holding the screen on in the garage.
    wake.hold(false);
    await settle();
    expect(browser.held()).toBe(0);
    expect(wake.held).toBe(false);
  });

  it('lets go of a lock that arrives after it stopped being wanted', async () => {
    const browser = fakeLocks();
    const wake = createWake();
    wake.hold(true);
    wake.hold(false);
    await settle();
    expect(browser.held()).toBe(0);
  });

  it('asks again when the page comes back, because the browser took it away', async () => {
    const browser = fakeLocks();
    const wake = createWake();
    wake.hold(true);
    await settle();
    browser.show(false);
    expect(wake.held).toBe(false);
    browser.show(true);
    await settle();
    expect(wake.held).toBe(true);
    expect(browser.held()).toBe(1);
  });

  it('does nothing, and says so, where there is no such thing', () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => undefined });
    const wake = createWake();
    wake.hold(true);
    expect(wake.held).toBe(false);
  });
});
