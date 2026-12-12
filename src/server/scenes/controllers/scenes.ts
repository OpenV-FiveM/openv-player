import { PLAYER_CONFIG, PLAYER_RPCS, type SelectScene, type SelectSpot } from '@openv/contracts';
import { Config, createLogger, Rpc } from '@openv/sdk-server';
import { pickScene, spotsOf } from '../../../domain/scenes/scenes.ts';

const log = createLogger('scenes');
let scenes: ReadonlyMap<string, SelectScene> = new Map(
  Object.entries(PLAYER_CONFIG.selectScenes.defaults ?? {}),
);
let spots: ReadonlyMap<string, SelectSpot> = new Map(
  Object.entries(PLAYER_CONFIG.selectSpots.defaults ?? {}),
);

async function register(): Promise<void> {
  const results = await Promise.all([
    Config.register(PLAYER_CONFIG.selectScenes, (values) => void (scenes = values)),
    Config.register(PLAYER_CONFIG.selectSpots, (values) => void (spots = values)),
  ]);
  for (const result of results)
    if (!result.ok) log.error('could not register a select scene namespace', { reason: result.reason });
}
void register();

const answered = Rpc.register(PLAYER_RPCS.selectScene, () => {
  const picked = pickScene(scenes, Math.random());
  if (!picked) return { ok: false as const, reason: 'no_scene' as const };
  return { ok: true as const, value: { ...picked, spots: spotsOf(picked.id, spots) } };
});
if (!answered.ok) log.error('could not register player:selectScene', { reason: answered.reason });
