import { afterEach, describe, expect, it } from 'vitest';
import { createLocalStorageWelcomeAdapter } from './localStorageWelcomeAdapter';

const fakeWindow = (storage: Partial<Storage>) => Object.assign(globalThis, { window: { localStorage: storage } });
const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('LocalStorageWelcomeAdapter', () => {
  it('starts not welcomed, then remembers the two answers under one key', () => {
    const storage = memory();
    fakeWindow(storage);
    const adapter = createLocalStorageWelcomeAdapter();
    expect(adapter.readWelcome()).toBeNull();
    adapter.writeWelcome({ motivation: 'COMMUNITY', experience: null });
    expect(createLocalStorageWelcomeAdapter().readWelcome()).toEqual({ motivation: 'COMMUNITY', experience: null });
    expect([...storage.data.keys()]).toEqual(['handson.welcome']);
  });

  it('skips the welcome when storage cannot be read, and keeps new answers for this page', () => {
    const broken = () => {
      throw new Error('SecurityError');
    };
    fakeWindow({ getItem: broken, setItem: broken });
    const adapter = createLocalStorageWelcomeAdapter();
    expect(adapter.readWelcome()).toEqual({ motivation: null, experience: null });
    expect(() => adapter.writeWelcome({ motivation: null, experience: 'BEGINNER' })).not.toThrow();
    expect(adapter.readWelcome()).toEqual({ motivation: null, experience: 'BEGINNER' });
  });
});
