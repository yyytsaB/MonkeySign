import { afterEach, describe, expect, it } from 'vitest';
import { createLocalStorageHandAdapter } from './localStorageHandAdapter';

/** A stand-in for window.localStorage (the unit tests run in Node). */
const fakeWindow = (storage: Partial<Storage>) => Object.assign(globalThis, { window: { localStorage: storage } });
const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('LocalStorageHandAdapter', () => {
  it('defaults to the right hand and remembers the chosen hand in one setting', () => {
    const storage = memory();
    fakeWindow(storage);
    const adapter = createLocalStorageHandAdapter();
    expect(adapter.readHand()).toBe('RIGHT');
    adapter.writeHand('LEFT');
    expect(createLocalStorageHandAdapter().readHand()).toBe('LEFT');
    expect([...storage.data.entries()]).toEqual([['handson.hand', 'LEFT']]);
    adapter.writeHand('RIGHT');
    expect(adapter.readHand()).toBe('RIGHT');
  });

  it('treats an unknown stored value as the default', () => {
    const storage = memory();
    storage.setItem('handson.hand', 'BOTH');
    fakeWindow(storage);
    expect(createLocalStorageHandAdapter().readHand()).toBe('RIGHT');
  });

  it('keeps the choice for the visit without errors when storage fails', () => {
    const broken = () => {
      throw new Error('SecurityError');
    };
    fakeWindow({ getItem: broken, setItem: broken });
    const adapter = createLocalStorageHandAdapter();
    expect(adapter.readHand()).toBe('RIGHT');
    expect(() => adapter.writeHand('LEFT')).not.toThrow();
    expect(adapter.readHand()).toBe('LEFT');
  });
});
