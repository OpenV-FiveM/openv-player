import {
  SELECT_SCENE_DEFAULTS,
  SELECT_SPOT_DEFAULTS,
  selectSceneSchema,
  selectSpotSchema,
  type SelectScene,
} from '@openv/contracts';
import { describe, expect, it } from 'vitest';
import { cameraOn, castScene, lookAt, pickScene, screenPixel, spotsOf } from './scenes.ts';

const scenes = new Map(Object.entries(SELECT_SCENE_DEFAULTS));

describe('select scenes', () => {
  it('ships Sandbox scenes that pass their own schema', () => {
    for (const scene of scenes.values()) expect(selectSceneSchema.safeParse(scene).success).toBe(true);
    expect([...scenes.keys()].sort()).toEqual(['casino', 'lodge', 'rooftop']);
    for (const spot of Object.values(SELECT_SPOT_DEFAULTS))
      expect(selectSpotSchema.safeParse(spot).success).toBe(true);
  });

  it('orders each scene’s places and caps them', () => {
    const spots = new Map(Object.entries(SELECT_SPOT_DEFAULTS));
    expect(spotsOf('lodge', spots).map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    const reordered = new Map(spots).set('lodge-1', { ...spots.get('lodge-1')!, order: 9 });
    expect(spotsOf('lodge', reordered).map((s) => s.order)).toEqual([2, 3, 4, 5, 9]);
    const many = new Map(
      [...Array(12).keys()].map((i) => [`x-${i}`, { ...spots.get('lodge-1')!, scene: 'x', order: i + 1 }]),
    );
    expect(spotsOf('x', many)).toHaveLength(8);
    expect(spotsOf('nowhere', spots)).toEqual([]);
  });

  it('maps a hit on the bus stop poster to page pixels like Sandbox', () => {
    const screen = SELECT_SCENE_DEFAULTS.lodge!.screen!;
    expect(screenPixel(-0.6, 2.65, screen)).toEqual({ x: 0, y: 0 });
    expect(screenPixel(0.75, -0.1, screen)).toEqual({ x: 1024, y: 1500 });
    // Sandbox: n = (2.65 - z) / 2.75, then n * (1 + 0.27 n).
    const n = (2.65 - 1.5) / 2.75;
    expect(screenPixel(0.075, 1.5, screen)).toEqual({ x: 512, y: Math.round(n * (1 + 0.27 * n) * 1500) });
    expect(screenPixel(5, 9, screen)).toEqual({ x: 1024, y: 0 });
  });

  it('picks only enabled scenes, spread over the random range', () => {
    expect(pickScene(scenes, 0)?.id).toBe('casino');
    expect(pickScene(scenes, 0.5)?.id).toBe('lodge');
    expect(pickScene(scenes, 0.999)?.id).toBe('rooftop');
    const oneOn = new Map<string, SelectScene>(
      [...scenes].map(([id, s]) => [id, { ...s, enabled: id === 'lodge' }]),
    );
    expect(pickScene(oneOn, 0.9)?.id).toBe('lodge');
    expect(pickScene(new Map([...scenes].map(([id, s]) => [id, { ...s, enabled: false }])), 0)).toBeNull();
  });

  it('aims the camera with GTA rotations', () => {
    const o = { x: 0, y: 0, z: 0 };
    expect(lookAt(o, { x: 0, y: 5, z: 0 }).rotZ).toBeCloseTo(0);
    expect(lookAt(o, { x: -5, y: 0, z: 0 }).rotZ).toBeCloseTo(90);
    expect(lookAt(o, { x: 5, y: 0, z: 0 }).rotZ).toBeCloseTo(-90);
    expect(lookAt(o, { x: 0, y: 1, z: -1 }).rotX).toBeCloseTo(-45);
  });

  it('puts the focus camera in front of the ped, facing it', () => {
    const cam = cameraOn({ x: 10, y: 10, z: 30, heading: 0 }, 2);
    expect(cam.x).toBeCloseTo(10);
    expect(cam.y).toBeCloseTo(12);
    expect(Math.abs(cam.rotZ)).toBeCloseTo(180);
    const east = cameraOn({ x: 0, y: 0, z: 0, heading: 270 }, 2);
    expect(east.x).toBeCloseTo(2);
    expect(Math.abs(east.rotZ)).toBeCloseTo(90);
  });

  it('casts characters first, then empty places', () => {
    expect(castScene(['a', 'b'], 4)).toEqual(['a', 'b', null, null]);
    expect(castScene(['a', 'b', 'c'], 2)).toEqual(['a', 'b']);
  });
});
