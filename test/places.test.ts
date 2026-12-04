import { describe, expect, it, vi } from 'vitest';

describe('place lookups', () => {
  it('look each place up once, then remember it between visits', async () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) });
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url).searchParams.get('q')!;
      asked.push(q);
      return { ok: true, json: async () => (q.startsWith('Nowhere') ? [] : [{ lat: '1', lon: '2' }]) };
    });
    vi.useFakeTimers();
    const { geocode } = await import('../src/places.js');
    // Two maps asking at once share the lookups.
    const a = geocode(['Lyon', 'Nowhere', 'Nice']), b = geocode(['Nice', 'Lyon']);
    await vi.runAllTimersAsync();
    const [ra, rb] = await Promise.all([a, b]);
    expect(asked.sort()).toEqual(['Lyon', 'Nice', 'Nowhere']);
    expect(ra.get('Nowhere')).toBeNull();
    expect(rb.get('Nice')).toEqual([1, 2]);
    expect(JSON.parse(mem.get('pbixview-places')!)).toHaveProperty('lyon');
    // A new visit: nothing asked again.
    vi.resetModules();
    const again = await import('../src/places.js');
    const rc = again.geocode(['Lyon', 'Nowhere']);
    await vi.runAllTimersAsync();
    expect((await rc).get('Lyon')).toEqual([1, 2]);
    expect(asked.length).toBe(3);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
