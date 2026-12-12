import { CHARACTER_EVENTS } from '@openv/contracts';
import { Characters, Rpc } from '@openv/sdk-client';
import { clearScene, departWith, endScene, focusCharacter, showScene } from '../services/scene.ts';

const listening = [
  Rpc.on(CHARACTER_EVENTS.selecting, () => showScene()),
  Rpc.on(CHARACTER_EVENTS.selected, ({ id }) => departWith(id)),
  Rpc.on(CHARACTER_EVENTS.spawnAt, () => endScene()),
];
for (const result of listening)
  if (!result.ok) console.error(`[openv-player] could not listen to the character service: ${result.reason}`);

Characters.onFocus((id) => focusCharacter(id));

on('onClientResourceStop', (resource: string) => {
  if (resource === GetCurrentResourceName()) clearScene(true);
});

// Started while already on character select (a restart): build the scene now.
if (Characters.local() === null) void showScene();
