import { HUD_TOOLS_KEY, PLAYER_CONFIG, PLAYER_RPCS, type HudTools } from '@openv/contracts';
import { Config, createLogger, Rpc } from '@openv/sdk-server';
import { tryReset } from '../../../domain/hud/tools.ts';

const log = createLogger('hud');
const DEFAULTS = PLAYER_CONFIG.hudTools.defaults?.[HUD_TOOLS_KEY] as HudTools;
let tools: HudTools = DEFAULTS;
/** Account → when its next `/uir` is allowed (Sandbox keeps it per player on the server). */
const nextReset = new Map<number, number>();

async function register(): Promise<void> {
  const result = await Config.register(PLAYER_CONFIG.hudTools, (values) => {
    tools = values.get(HUD_TOOLS_KEY) ?? DEFAULTS;
  });
  if (!result.ok) log.error('could not register player.hudTools', { reason: result.reason });
}
void register();

const answered = [
  Rpc.register(PLAYER_RPCS.hudTools, () => tools),
  Rpc.register(PLAYER_RPCS.uiReset, (_input, ctx) => {
    const result = tryReset(nextReset, Number(ctx.accountId), Date.now(), tools.resetCooldownMs);
    return result.ok ? result : { ok: false as const, reason: 'cooldown' as const, leftMs: result.leftMs };
  }),
];
for (const result of answered)
  if (!result.ok) log.error('could not register a HUD tools RPC', { reason: result.reason });
