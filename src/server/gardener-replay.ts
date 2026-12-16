import { act, DIRS, keyOf, kind, loadRoom, newState, plantAt } from './gardener-puzzle.mjs';

interface GardenRoomReplay {
  actions: string[];
  seconds: number;
}

function isGardenerReplay(value: unknown): value is GardenRoomReplay[] {
  if (!Array.isArray(value) || value.length !== 6) return false;
  let actions = 0;
  for (const room of value) {
    if (!room || !Number.isFinite(room.seconds) || room.seconds < 0 || !Array.isArray(room.actions) || !room.actions.length) return false;
    actions += room.actions.length;
    if (actions > 4096 || !room.actions.every((command: unknown) => (
      typeof command === 'string' && /^(?:[URDLXZN]|P[vms]|F[0-3])$/.test(command)
    ))) return false;
  }
  return true;
}

function clearedGardenRoom(index: number, { actions }: GardenRoomReplay) {
  const room = loadRoom(index);
  let state = newState(room);
  const undo: (typeof state)[] = [];

  for (const command of actions) {
    if (state.won) return false;
    if (command === 'Z') {
      const previous = undo.pop();
      if (!previous) return false;
      state = previous;
    } else if (command === 'N') {
      undo.push(state);
      state = newState(room);
    } else if (command.startsWith('F')) {
      const direction = Number(command[1]);
      const [dx, dy] = DIRS[direction];
      const x = state.x + dx;
      const y = state.y + dy;
      if (state.d === direction || (kind(state, room, x, y).k !== 'bed' && !plantAt(state, x, y))) return false;
      state = { ...state, d: direction };
    } else {
      const next = act(state, room, command);
      if (!next) return false;
      const changed = keyOf(next.S) !== keyOf(state) || JSON.stringify(next.S.seeds) !== JSON.stringify(state.seeds);
      if (changed && next.ev.some((event) => event.e !== 'bump')) undo.push(state);
      state = next.S;
    }
  }
  return state.won;
}

export function replayGardener(proof: unknown, elapsed: number) {
  if (!isGardenerReplay(proof)) return null;
  const seconds = proof.reduce((total, room) => total + room.seconds, 0);
  if (seconds * 1000 > elapsed || !proof.every((room, index) => clearedGardenRoom(index, room))) return null;
  return Math.floor(seconds);
}
