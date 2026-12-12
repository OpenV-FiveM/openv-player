import { MAX_SCENE_SPOTS, type SceneScreen, type SelectScene, type SelectSpot } from '@openv/contracts';

export interface Camera {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  fov: number;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** One enabled scene, picked with `random` (0 ≤ r < 1); null when none is enabled. */
export function pickScene(
  scenes: ReadonlyMap<string, SelectScene>,
  random: number,
): { id: string; scene: SelectScene } | null {
  const enabled = [...scenes].filter(([, scene]) => scene.enabled).sort(([a], [b]) => a.localeCompare(b));
  if (enabled.length === 0) return null;
  const [id, scene] = enabled[Math.min(enabled.length - 1, Math.floor(random * enabled.length))]!;
  return { id, scene };
}

const deg = (rad: number) => (rad * 180) / Math.PI;

/** GTA camera rotation (order 2, degrees) that looks from `from` at `to`: rotZ 0 faces north, positive turns left. */
export function lookAt(from: Point, to: Point): { rotX: number; rotZ: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return { rotX: deg(Math.atan2(dz, Math.hypot(dx, dy))), rotZ: deg(Math.atan2(-dx, dy)) };
}

/** A camera in front of a ped standing at `spot`, at chest height, looking at its upper body. */
export function cameraOn(
  spot: { x: number; y: number; z: number; heading: number },
  distance = 2.2,
  fov = 40,
): Camera {
  const h = (spot.heading * Math.PI) / 180;
  // A ped facing heading h looks along (-sin h, cos h).
  const from = { x: spot.x - Math.sin(h) * distance, y: spot.y + Math.cos(h) * distance, z: spot.z + 0.6 };
  const target = { x: spot.x, y: spot.y, z: spot.z + 0.35 };
  const { rotX, rotZ } = lookAt(from, target);
  return { ...from, rotX, rotY: 0, rotZ, fov };
}

/** Which character stands at each place: characters first in list order, then empty (see-through) places. */
export function castScene<T>(characters: readonly T[], places: number): (T | null)[] {
  return Array.from({ length: places }, (_, i) => characters[i] ?? null);
}

/** A scene's places, lowest `order` first, at most MAX_SCENE_SPOTS. */
export function spotsOf(sceneId: string, spots: ReadonlyMap<string, SelectSpot>): SelectSpot[] {
  return [...spots]
    .filter(([, spot]) => spot.scene === sceneId)
    .sort(([ka, a], [kb, b]) => a.order - b.order || ka.localeCompare(kb))
    .slice(0, MAX_SCENE_SPOTS)
    .map(([, spot]) => spot);
}

/**
 * Where a hit on the screen object lands on the page, in page pixels. `across` and `up` are the hit's offsets from
 * the object (its y and z); the page spans left→right and top→bottom, and `curve` is Sandbox's height correction.
 */
export function screenPixel(across: number, up: number, s: SceneScreen): { x: number; y: number } {
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const u = clamp((across - s.left) / (s.right - s.left || 1));
  const v = clamp((s.top - up) / (s.top - s.bottom || 1));
  return { x: Math.round(u * s.width), y: Math.round(clamp(v * (1 + s.curve * v)) * s.height) };
}
