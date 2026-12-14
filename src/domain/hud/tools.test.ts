import { describe, expect, it } from 'vitest';
import { lerpAngle, textScale, tryReset } from './tools.ts';

describe('tryReset', () => {
  it('allows one reset per cooldown per account', () => {
    const next = new Map<number, number>();
    expect(tryReset(next, 1, 0, 300_000)).toEqual({ ok: true });
    expect(tryReset(next, 1, 1000, 300_000)).toEqual({ ok: false, leftMs: 299_000 });
    expect(tryReset(next, 2, 1000, 300_000)).toEqual({ ok: true });
    expect(tryReset(next, 1, 300_000, 300_000)).toEqual({ ok: true });
  });

  it('drops expired entries', () => {
    const next = new Map([[7, 10]]);
    tryReset(next, 1, 20, 5);
    expect(next.has(7)).toBe(false);
  });
});

describe('lerpAngle', () => {
  it('turns the short way round', () => {
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(360);
    expect(lerpAngle(10, 350, 0.5)).toBeCloseTo(0);
    expect(lerpAngle(0, 90, 0.2)).toBeCloseTo(18);
  });
});

describe('textScale', () => {
  it('shrinks with distance and grows with zoom', () => {
    expect(textScale(10, 50)).toBeGreaterThan(textScale(20, 50));
    expect(textScale(10, 20)).toBeGreaterThan(textScale(10, 50));
  });
});
