import {
  CHARACTER_RPCS,
  PLAYER_RPCS,
  type CharacterSummary,
  type SceneScreen,
  type ScenePose,
  type SelectScene,
  type SelectSpot,
} from '@openv/contracts';
import { Rpc, Ui } from '@openv/sdk-client';
import { cameraOn, castScene, screenPixel, type Camera } from '../../../domain/scenes/scenes.ts';

// Sandbox's character select scene (`sandbox-characters/client/nui.lua`, `spawn.lua`): character peds in a scene, a
// drifting camera, and the chosen character waiting at the bus stop. Everything here is local to this player.

type Spot = ScenePose;

const MODELS = { male: 'mp_m_freemode_01', female: 'mp_f_freemode_01' } as const;
const GHOST_ALPHA = 127;
const FOCUS_MS = 1200;

let run = 0;
let scene: SelectScene | null = null;
let places: SelectSpot[] = [];
let cursorTick: number | null = null;
let cam: number | null = null;
const peds = new Map<number, number>();
const ghosts: number[] = [];
const spotOf = new Map<number, Spot>();
let drifting = false;
let departed = false;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitFor(check: () => boolean, timeoutMs: number): Promise<boolean> {
  const end = GetGameTimer() + timeoutMs;
  while (!check()) {
    if (GetGameTimer() > end) return false;
    await wait(0);
  }
  return true;
}

async function loadModel(model: string): Promise<number | null> {
  const hash = GetHashKey(model);
  if (!IsModelInCdimage(hash)) return null;
  RequestModel(hash);
  return (await waitFor(() => HasModelLoaded(hash), 5000)) ? hash : null;
}

function newCamera(c: Camera): number {
  return CreateCamWithParams(
    'DEFAULT_SCRIPTED_CAMERA',
    c.x,
    c.y,
    c.z,
    c.rotX,
    c.rotY,
    c.rotZ,
    c.fov,
    true,
    2,
  );
}

/** Moves to `next` over `ms` (0: cut), then drops the old camera. */
async function switchTo(next: Camera, ms: number, shake = 0.25): Promise<void> {
  const from = cam;
  const to = newCamera(next);
  ShakeCam(to, 'HAND_SHAKE', shake);
  cam = to;
  if (from === null || ms === 0) {
    SetCamActive(to, true);
    RenderScriptCams(true, false, 0, true, true);
  } else SetCamActiveWithInterp(to, from, ms, 1, 1);
  if (from !== null) {
    if (ms > 0) await wait(ms + 100);
    DestroyCam(from, false);
  }
}

function standAt(p: { x: number; y: number; z: number }): void {
  SetEntityCoordsNoOffset(PlayerPedId(), p.x, p.y, p.z, false, false, false);
  RequestCollisionAtCoord(p.x, p.y, p.z);
}

async function animate(ped: number, spot: Spot): Promise<void> {
  if (spot.scenario) return TaskStartScenarioInPlace(ped, spot.scenario, 0, true);
  if (!spot.dict || !spot.clip) return;
  RequestAnimDict(spot.dict);
  if (await waitFor(() => HasAnimDictLoaded(spot.dict!), 3000))
    TaskPlayAnim(ped, spot.dict, spot.clip, 2.0, 2.0, -1, 1, 0, false, false, false);
}

async function placePed(model: string, spot: Spot, ghost: boolean): Promise<number | null> {
  const hash = await loadModel(model);
  if (hash === null) return null;
  const ped = CreatePed(4, hash, spot.x, spot.y, spot.z, spot.heading, false, true);
  SetModelAsNoLongerNeeded(hash);
  if (!ped) return null;
  SetEntityInvincible(ped, true);
  SetBlockingOfNonTemporaryEvents(ped, true);
  SetPedDefaultComponentVariation(ped);
  if (ghost) SetEntityAlpha(ped, GHOST_ALPHA, false);
  await animate(ped, spot);
  pin(ped, spot);
  return ped;
}

/** Holds a ped exactly on its spot: the game would otherwise let it settle or fall (Sandbox does the same). */
function pin(ped: number, spot: Spot): void {
  SetEntityCoordsNoOffset(ped, spot.x, spot.y, spot.z, false, false, false);
  SetEntityHeading(ped, spot.heading);
  FreezeEntityPosition(ped, true);
  SetEntityCollision(ped, false, false);
  SetEntityCompletelyDisableCollision(ped, true, true);
}

function deletePeds(): void {
  for (const ped of [...peds.values(), ...ghosts]) if (DoesEntityExist(ped)) DeleteEntity(ped);
  peds.clear();
  ghosts.length = 0;
  spotOf.clear();
}

async function drift(current: number): Promise<void> {
  if (!scene) return;
  const views = scene.cameras;
  let index = 0;
  drifting = true;
  while (current === run && drifting && views.length > 1) {
    await wait(scene.pauseMs);
    if (current !== run || !drifting) return;
    index = (index + 1) % views.length;
    await switchTo(views[index]!, scene.moveMs);
  }
}

/** Builds the scene; a newer call (or a stop) cancels an older one between steps. */
export async function showScene(): Promise<void> {
  const current = ++run;
  // Back from choosing a spawn: straight to the scene, no opening view.
  const back = departed;
  clearScene(false);
  departed = false;
  const live = () => current === run;

  await waitFor(IsScreenFadedOut, 1500);
  const picked = await Rpc.call(PLAYER_RPCS.selectScene, null);
  if (!live() || !picked.ok || !picked.data.ok) return;
  scene = picked.data.value.scene;
  places = picked.data.value.spots;
  DisplayRadar(false);

  const listing = Rpc.call(CHARACTER_RPCS.list, null);
  if (!back) {
    standAt(scene.introStandAt);
    TransitionToBlurred(500);
    await switchTo(scene.intro, 0);
    DoScreenFadeIn(500);
    await holdIntro(scene.introMs, live);
  }
  const list = await listing;
  if (!live()) return;
  const characters: CharacterSummary[] = list.ok && list.data.ok ? list.data.value.characters : [];

  // The scene is set up behind black, then faded in (Sandbox: no camera move across the map).
  DoScreenFadeOut(500);
  await waitFor(IsScreenFadedOut, 1500);
  if (!live()) return;
  standAt(scene.standAt);
  await waitFor(() => HasCollisionLoadedAroundEntity(PlayerPedId()), 3000);
  const cast = castScene(characters, places.length);
  for (const [i, character] of cast.entries()) {
    const spot = places[i]!;
    const ped = await placePed(character ? MODELS[character.gender] : MODELS.male, spot, character === null);
    if (!live()) {
      if (ped !== null) DeleteEntity(ped);
      return;
    }
    if (ped === null) continue;
    if (character) {
      peds.set(character.id, ped);
      spotOf.set(character.id, spot);
    } else ghosts.push(ped);
  }

  if (!live()) return;
  await switchTo(scene.cameras[0]!, 0);
  TransitionFromBlurred(0);
  await wait(500);
  if (!live()) return;
  // Back from the bus stop fades in as slowly as it faded out.
  DoScreenFadeIn(back ? scene.departureFadeMs : 500);
  void drift(current);
}

/** The opening view (Sandbox: the sign, blurred) for `ms`, or until the player presses a key. */
async function holdIntro(ms: number, live: () => boolean): Promise<void> {
  if (ms <= 0) return;
  let skipped = false;
  Ui.selectIntro(true, () => void (skipped = true));
  await waitFor(() => skipped || !live(), ms);
  Ui.selectIntro(false);
}

/** Turns the camera to a character's ped; null goes back to drifting. */
export function focusCharacter(id: number | null): void {
  if (!scene || departed) return;
  const spot = id === null ? undefined : spotOf.get(id);
  if (!spot) {
    if (!drifting) void drift(run);
    return;
  }
  drifting = false;
  void switchTo(cameraOn(spot), FOCUS_MS);
}

/** The chosen character goes to wait at the departure spot (Sandbox: the bus stop) while a spawn is chosen. */
export async function departWith(id: number): Promise<void> {
  if (!scene) return;
  const current = run;
  drifting = false;
  departed = true;
  DoScreenFadeOut(scene.departureFadeMs);
  await waitFor(IsScreenFadedOut, scene.departureFadeMs + 1000);
  if (current !== run || !scene) return;

  const ped = peds.get(id);
  peds.delete(id);
  deletePeds();
  const { departure } = scene;
  if (ped !== undefined && DoesEntityExist(ped)) {
    ClearPedTasks(ped);
    peds.set(id, ped);
    await animate(ped, departure);
    pin(ped, departure);
  }
  standAt(scene.departureStandAt);
  await switchTo(scene.departureCamera, 0, 0.5);
  if (scene.screen) {
    await openScreen(scene.screen, departure, scene.departureStandAt, scene.departureFadeMs);
    // Held on black a moment longer so the screen in the world has drawn before it fades in.
    await wait(scene.departureFadeMs);
  } else console.log('[openv-player] this scene has no spawn screen set; showing the spawn panel');
  if (current !== run) return;
  DoScreenFadeIn(scene.departureFadeMs);
}

// GTA controls, as Sandbox's bus stop reads them (docs.fivem.net/docs/game-references/controls).
const CURSOR_X = 239;
const CURSOR_Y = 240;
const CURSOR_ACCEPT = 237;
const SCROLL_UP = 15;
const SCROLL_DOWN = 14;
const RAY_METRES = 10;

/**
 * Draws the spawn screen onto the screen object nearest the camera and moves its cursor with the mouse, as Sandbox's
 * bus stop does (`sandbox-tickets/client/main.lua`): a ray from the camera through the mouse, its hit on that object
 * turned into page pixels. Like Sandbox, that object is hidden locally every frame; the poster still shows the page.
 */
async function openScreen(
  screen: SceneScreen,
  from: Spot,
  camera: { x: number; y: number; z: number },
  fadeMs: number,
): Promise<void> {
  // The map's objects stream in a moment after the player is moved there (Sandbox waits a second).
  const model = GetHashKey(screen.model);
  let prop = 0;
  await waitFor(() => {
    prop = GetClosestObjectOfType(camera.x, camera.y, camera.z, 50, model, false, false, false);
    return prop !== 0 && DoesEntityExist(prop);
  }, 3000);
  if (!prop || !DoesEntityExist(prop)) {
    console.warn(
      `[openv-player] no ${screen.model} within 50 m of the camera; showing the spawn panel instead`,
    );
    return;
  }
  const opened = Ui.screen.open({
    screen: 'spawn',
    model: screen.model,
    texture: screen.texture,
    width: screen.width,
    height: screen.height,
    from: { x: from.x, y: from.y, z: from.z },
    speed: screen.speed,
    fadeMs: fadeMs,
  });
  if (!opened) {
    console.warn('[openv-player] openv-ui refused the spawn screen');
    return;
  }
  SetCursorLocation(0.5, 0.5);
  Ui.screen.pointer(0, 0);
  SetMouseCursorSprite(1);
  cursorTick = setTick(() => {
    DisableAllControlActions(0);
    SetMouseCursorActiveThisFrame();
    SetEntityLocallyInvisible(prop);
    const [origin, direction] = GetWorldCoordFromScreenCoord(
      GetDisabledControlNormal(0, CURSOR_X),
      GetDisabledControlNormal(0, CURSOR_Y),
    );
    const [cx, cy, cz] = GetFinalRenderedCamCoord();
    const end = [0, 1, 2].map((i) => origin[i]! + direction[i]! * RAY_METRES);
    const ray = StartShapeTestRay(cx!, cy!, cz!, end[0]!, end[1]!, end[2]!, -1, 0, 4);
    const [, hit, at, , entity] = GetShapeTestResult(ray);
    const struck = hit === true || hit === 1;
    let pixel: { x: number; y: number } | null = null;
    if (struck && entity === prop) {
      const offset = GetOffsetFromEntityGivenWorldCoords(prop, at[0]!, at[1]!, at[2]!);
      pixel = screenPixel(offset[1]!, offset[2]!, screen);
      Ui.screen.pointer(pixel.x, pixel.y);
    }
    if (IsDisabledControlJustPressed(0, CURSOR_ACCEPT)) {
      Ui.screen.button(true);
      if (pixel) console.log(`[openv-player] spawn screen click: page ${pixel.x}, ${pixel.y}`);
      else
        console.log(
          `[openv-player] spawn screen click missed the poster (hit ${struck ? `entity ${entity}` : 'nothing'}, poster ${prop})`,
        );
    }
    if (IsDisabledControlJustReleased(0, CURSOR_ACCEPT)) Ui.screen.button(false);
    if (IsDisabledControlPressed(0, SCROLL_UP)) Ui.screen.scroll(30);
    if (IsDisabledControlPressed(0, SCROLL_DOWN)) Ui.screen.scroll(-30);
  });
}

function closeScreen(): void {
  if (cursorTick !== null) {
    clearTick(cursorTick);
    cursorTick = null;
    Ui.screen.close();
  }
}

/** Removes peds and cameras; `restore` gives the game camera and radar back (on spawn or stop). */
export function clearScene(restore: boolean): void {
  drifting = false;
  closeScreen();
  places = [];
  deletePeds();
  if (cam !== null) {
    DestroyCam(cam, false);
    cam = null;
  }
  scene = null;
  if (restore) {
    RenderScriptCams(false, false, 0, true, true);
    TransitionFromBlurred(0);
    DisplayRadar(true);
  }
}

/** On spawn: once the kernel has faded out, hand the camera back. */
export async function endScene(): Promise<void> {
  run++;
  departed = false;
  await waitFor(IsScreenFadedOut, 2000);
  clearScene(true);
}
