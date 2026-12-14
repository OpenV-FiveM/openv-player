import { CHARACTER_EVENTS, PLAYER_COMMANDS, PLAYER_KEYBINDS, PLAYER_RPCS } from '@openv/contracts';
import { Characters, Keybinds, Rpc, Ui } from '@openv/sdk-client';
import { hideIds, refreshTools, showIds, startZoom, stopZoom } from '../services/tools.ts';

const bound = [
  Keybinds.add(PLAYER_KEYBINDS.ids, showIds),
  Keybinds.add(PLAYER_KEYBINDS.zoom, startZoom, stopZoom),
  Rpc.on(CHARACTER_EVENTS.spawnAt, () => void refreshTools()),
  Rpc.on(CHARACTER_EVENTS.selecting, () => {
    hideIds();
    stopZoom();
  }),
];
for (const result of bound) if (!result.ok) console.error(`[openv-player] HUD tools: ${result.reason}`);

// Chat or F8: `uir`. The server keeps the cooldown.
RegisterCommand(
  PLAYER_COMMANDS.uir,
  async () => {
    const result = await Rpc.call(PLAYER_RPCS.uiReset, null);
    if (!result.ok) return;
    if (result.data.ok) return Ui.reset();
    Ui.notify({ type: 'error', message: "You're trying to do this too much, stop." });
  },
  false,
);

on('onClientResourceStop', (resource: string) => {
  if (resource !== GetCurrentResourceName()) return;
  hideIds();
  stopZoom();
});

if (Characters.local()) void refreshTools();
