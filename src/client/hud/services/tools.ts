import {
  CHARACTER_STATE_KEY,
  HUD_TOOLS_KEY,
  PLAYER_CONFIG,
  PLAYER_RPCS,
  type ActiveCharacter,
  type HudTools,
} from '@openv/contracts';
import { Rpc } from '@openv/sdk-client';
import { lerp, lerpAngle, textScale } from '../../../domain/hud/tools.ts';

// Sandbox's HUD tools (sandbox-hud `client/hud.lua` ShowIds, `client/zoom.lua`): state ids over nearby players for a
// few seconds, then a cooldown; a zoomed camera while the bind is held, dropped when aiming.
let tools = PLAYER_CONFIG.hudTools.defaults?.[HUD_TOOLS_KEY] as HudTools;

export async function refreshTools(): Promise<void> {
  const result = await Rpc.call(PLAYER_RPCS.hudTools, null);
  if (result.ok) tools = result.data;
}

// ---------------------------------------------------------------- state ids

interface Near {
  player: number;
  stateId: number;
}

let near: Near[] = [];
let idsTick: number | null = null;
let idsScan: ReturnType<typeof setInterval> | null = null;
let idsHide: ReturnType<typeof setTimeout> | null = null;
let idsReadyAt = 0;

function scanNear(): void {
  const [x = 0, y = 0, z = 0] = GetEntityCoords(PlayerPedId(), true);
  near = [];
  for (const player of GetActivePlayers() as number[]) {
    const ped = GetPlayerPed(player);
    if (!DoesEntityExist(ped)) continue;
    const [px = 0, py = 0, pz = 0] = GetEntityCoords(ped, true);
    if (Math.hypot(px - x, py - y, pz - z) > tools.idsRange) continue;
    const character = Player(GetPlayerServerId(player)).state[CHARACTER_STATE_KEY] as ActiveCharacter | null;
    if (character) near.push({ player, stateId: character.stateId });
  }
}

function drawId(x: number, y: number, z: number, text: string): void {
  const [onScreen, sx, sy] = World3dToScreen2d(x, y, z + 1);
  if (!onScreen) return;
  const [cx = 0, cy = 0, cz = 0] = GetGameplayCamCoord();
  const scale = textScale(Math.hypot(cx - x, cy - y, cz - z), GetGameplayCamFov());
  SetTextScale(0, scale);
  SetTextFont(0);
  SetTextProportional(true);
  SetTextColour(255, 255, 255, 255);
  SetTextEdge(2, 0, 0, 0, 150);
  SetTextDropShadow();
  SetTextOutline();
  SetTextCentre(true);
  BeginTextCommandDisplayText('STRING');
  AddTextComponentSubstringPlayerName(text);
  EndTextCommandDisplayText(sx, sy);
}

export function hideIds(): void {
  if (idsTick !== null) clearTick(idsTick);
  if (idsScan) clearInterval(idsScan);
  if (idsHide) clearTimeout(idsHide);
  idsTick = null;
  idsScan = null;
  idsHide = null;
  near = [];
}

export function showIds(): void {
  if (idsTick !== null || GetGameTimer() < idsReadyAt) return;
  void refreshTools();
  scanNear();
  idsScan = setInterval(scanNear, 2000);
  idsTick = setTick(() => {
    for (const { player, stateId } of near) {
      const ped = GetPlayerPed(player);
      if (!DoesEntityExist(ped) || !IsEntityVisible(ped)) continue;
      const [x = 0, y = 0, z = 0] = GetPedBoneCoords(ped, 0, 0, 0, 0);
      drawId(x, y, z, String(stateId));
    }
  });
  idsHide = setTimeout(() => {
    hideIds();
    idsReadyAt = GetGameTimer() + tools.idsCooldownMs;
  }, tools.idsShowMs);
}

// ---------------------------------------------------------------- zoom

const FIRST_PERSON = 4;
let cam: number | null = null;
let zoomTick: number | null = null;

function zoomFrom(): [number, number, number] {
  const ped = PlayerPedId();
  if (GetFollowPedCamViewMode() !== FIRST_PERSON) {
    const [x = 0, y = 0, z = 0] = GetGameplayCamCoord();
    return [x, y, z];
  }
  const [x = 0, y = 0, z = 0] = GetEntityCoords(ped, true);
  const [fx = 0, fy = 0, fz = 0] = GetEntityForwardVector(ped);
  return [x + fx, y + fy, z + fz + 0.5];
}

export function stopZoom(): void {
  if (zoomTick !== null) clearTick(zoomTick);
  zoomTick = null;
  if (cam === null) return;
  SetCamActive(cam, false);
  RenderScriptCams(false, true, GetFollowPedCamViewMode() === FIRST_PERSON ? 0 : 200, true, true);
  DestroyCam(cam, true);
  cam = null;
}

export function startZoom(): void {
  if (cam !== null || IsPlayerFreeAiming(PlayerId())) return;
  let [x, y, z] = zoomFrom();
  let [rx = 0, ry = 0, rz = 0] = GetGameplayCamRot(2);
  cam = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', x, y, z, rx, ry, rz, tools.zoomFov, true, 2);
  RenderScriptCams(true, true, 200, true, true);
  zoomTick = setTick(() => {
    if (cam === null) return;
    if (IsPlayerFreeAiming(PlayerId())) return stopZoom();
    const [tx, ty, tz] = zoomFrom();
    const [trx = 0, try_ = 0, trz = 0] = GetGameplayCamRot(2);
    // Sandbox smooths the camera, so stopping after a run doesn't jolt it.
    x = lerp(x, tx, 0.2);
    y = lerp(y, ty, 0.2);
    z = lerp(z, tz, 0.2);
    rx = lerpAngle(rx, trx, 0.2);
    ry = lerpAngle(ry, try_, 0.2);
    rz = lerpAngle(rz, trz, 0.2);
    SetCamCoord(cam, x, y, z);
    SetCamRot(cam, rx, ry, rz, 2);
  });
}
