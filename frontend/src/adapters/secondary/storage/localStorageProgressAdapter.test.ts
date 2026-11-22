import { afterEach, describe, expect, it } from 'vitest';
import { emptyProgress } from '../../../domain/progress/progress';
import { createLocalStorageProgressAdapter } from './localStorageProgressAdapter';

/** A stand-in for window.localStorage (the unit tests run in Node). */
const fakeWindow = (storage: Partial<Storage>) => Object.assign(globalThis, { window: { localStorage: storage } });
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
};

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('LocalStorageProgressAdapter', () => {
  it('saves, reads back and clears one record under handson.progress', () => {
    const storage = memory();
    fakeWindow(storage);
    const adapter = createLocalStorageProgressAdapter();
    expect(adapter.read()).toBeNull();
    const state = { ...emptyProgress(), cleared: ['alphabet-a-m'] };
    expect(adapter.write(state)).toBe(true);
    expect([...storage.data.keys()]).toEqual(['handson.progress']);
    expect(createLocalStorageProgressAdapter().read()).toEqual(state);
    adapter.clear();
    expect(storage.data.size).toBe(0);
  });

  it('reads unparseable JSON as nothing', () => {
    const storage = memory();
    storage.setItem('handson.progress', '{not json');
    fakeWindow(storage);
    expect(createLocalStorageProgressAdapter().read()).toBeNull();
  });

  it('reports a failed write and never throws when storage is blocked', () => {
    const broken = () => {
      throw new Error('QuotaExceededError');
    };
    fakeWindow({ getItem: broken, setItem: broken, removeItem: broken });
    const adapter = createLocalStorageProgressAdapter();
    expect(adapter.read()).toBeNull();
    expect(adapter.write(emptyProgress())).toBe(false);
    expect(() => adapter.clear()).not.toThrow();
  });
});
