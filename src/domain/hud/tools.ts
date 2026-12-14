// Sandbox's HUD tools (sandbox-hud `client/hud.lua`, `client/zoom.lua`, `server/server.lua`), headless.

/** Account → when its next `/uir` is allowed. Expired entries are dropped on each call. */
export function tryReset(
  next: Map<number, number>,
  account: number,
  now: number,
  cooldownMs: number,
): { ok: true } | { ok: false; leftMs: number } {
  for (const [key, at] of next) if (at <= now) next.delete(key);
  const at = next.get(account);
  if (at !== undefined) return { ok: false, leftMs: at - now };
  next.set(account, now + cooldownMs);
  return { ok: true };
}

export const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;

/** Takes the short way round, so 350° to 10° turns 20°, not 340°. */
export function lerpAngle(from: number, to: number, t: number): number {
  const turn = ((((to - from) % 360) + 540) % 360) - 180;
  return from + turn * t;
}

/** Sandbox's 3D text size: 2 / distance, scaled up as the camera zooms in (FOV below 100). */
export const textScale = (distance: number, fov: number): number =>
  (2 / Math.max(distance, 0.01)) * (100 / Math.max(fov, 1)) * 0.55;
