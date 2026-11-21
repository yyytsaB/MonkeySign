import { afterEach, describe, expect, it } from 'vitest';
import { createLocalStorageToneAdapter } from './localStorageToneAdapter';

/** A stand-in for window.localStorage (the unit tests run in Node). */
const fakeWindow = (storage: Partial<Storage>) => Object.assign(globalThis, { window: { localStorage: storage } });
const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('LocalStorageToneAdapter', () => {
  it('defaults to the Pinoy tone and remembers Classroom Mode in one setting', () => {
    const storage = memory();
    fakeWindow(storage);
    const adapter = createLocalStorageToneAdapter();
    expect(adapter.readTone()).toBe('PINOY');
    adapter.writeTone('CLASSROOM');
    expect(createLocalStorageToneAdapter().readTone()).toBe('CLASSROOM');
    expect([...storage.data.entries()]).toEqual([['handson.tone', 'CLASSROOM']]);
    adapter.writeTone('PINOY');
    expect(adapter.readTone()).toBe('PINOY');
  });

  it('treats an unknown stored value as the default', () => {
    const storage = memory();
    storage.setItem('handson.tone', 'LOUD');
    fakeWindow(storage);
    expect(createLocalStorageToneAdapter().readTone()).toBe('PINOY');
  });

  it('falls back to the default without errors when storage fails', () => {
    const broken = () => {
      throw new Error('SecurityError');
    };
    fakeWindow({ getItem: broken, setItem: broken });
    const adapter = createLocalStorageToneAdapter();
    expect(adapter.readTone()).toBe('PINOY');
    expect(() => adapter.writeTone('CLASSROOM')).not.toThrow();
  });
});
