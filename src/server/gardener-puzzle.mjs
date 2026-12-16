/*
Dot Gardener puzzle rules by bunhine0452.
Mirrors the rules used by the single-file game in examples/dot-gardener.html.

MIT License

Copyright (c) 2026 bunhine0452

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

// ==RULES== (pure logic: the self-test, the solver and the renderer all read this; nothing here draws)
// Rules from the design session (showcase 08): 03_puzzle_rooms_and_curve.md §1. They never change between rooms.
//   vine: grows straight from its soil in the facing direction, bridging up to 4 pit/water tiles; droops (seed back) if 4 isn't enough
//   mushroom: stepping on it bounces you 2 tiles on (over a pit, fence or one ledge up); a wall ahead = no jump
//   sunflower: lights radius 3; hidden floor exists only in its light; it is tall, so it blocks its tile
//   R5+: in the dark, seeds sprout only in light (a sunflower's, or a sunbeam's)
//   empty soil is a raised bed: pressing towards it turns you to face it; a vine root or a mushroom makes it a path
// Legend: # wall  m mural  . floor  , raised floor (+1)  s soil  S raised soil  * sunbeam soil  + raised sunbeam soil
//         o pit  ~ water  f low fence  h hidden floor  H raised hidden floor  @ start  G goal  g raised goal  B shadow-bug nest
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];   // up right down left
const W = 20, H = 10;
const ROOMS = [
  { key: "moat", seeds: { v: 2, m: 0, s: 0 }, dark: false, sprout: false, hint: [7, 4], map: [
    "####################",
    "#mm.....~~.........#",
    "#.......~~..s......#",
    "#.......~~.........#",
    "#.@....s~~.......s.#",
    "#.......~~~~~~~~~~~#",
    "#.......~~~~~~~~~~~#",
    "#.......~~.....G...#",
    "#.......~~.........#",
    "####################"] },
  { key: "terraces", seeds: { v: 1, m: 2, s: 0 }, dark: false, sprout: false, hint: [4, 6], map: [
    "####################",
    "#,,,,,,,,f....~~..G#",
    "#,,,,,,,Sf...s~~...#",
    "#,,,,,,,,f....~~...#",
    "#,,,,,,,,###########",
    "#........###########",
    "#...s....###########",
    "#.@......###########",
    "#........###########",
    "####################"] },
  { key: "library", seeds: { v: 0, m: 0, s: 1 }, dark: true, sprout: false, hint: [7, 4], map: [
    "####################",
    "#B.....#ooo#.......#",
    "#......#ooo#...G...#",
    "#m.....#ooo#.......#",
    "#......sooo........#",
    "#.@.....hhh........#",
    "#.......ooo........#",
    "#......#ooo#....B..#",
    "#......#ooo#.......#",
    "####################"] },
  { key: "fountain", seeds: { v: 1, m: 1, s: 0 }, dark: false, sprout: false, hint: [8, 4], map: [
    "####################",
    "#.......#~~~~~~~~~~#",
    "#.......#~,,,,,,,,~#",
    "#m......#~,,,g,,,,~#",
    "#.@....soo,,,,,,,,~#",
    "#.......#~,,,,,,,,~#",
    "#.......#~,,,,,,,,~#",
    "#.......#~~~~~~~~~~#",
    "#..................#",
    "####################"] },
  { key: "greenhouse", seeds: { v: 2, m: 0, s: 1 }, dark: true, sprout: true, hint: [4, 4], map: [
    "####################",
    "###########......G##",
    "#######~~~~~~~~~~###",
    "#######~~~~~~~~~~###",
    "#...*##~~~#s########",
    "#.....s~~~..*#######",
    "#...###~~~##########",
    "#.@.################",
    "#...################",
    "####################"] },
  { key: "heart", seeds: { v: 1, m: 1, s: 1 }, dark: true, sprout: true, hint: [9, 5], map: [
    "####################",
    "########,,,,,+o,,,,#",
    "########,,,,,,H,,g,#",
    "########,,o,,,o,,,,#",
    "#.....##,,,,+,o,,,,#",
    "#..*..~~.s*.########",
    "#.....~~...#########",
    "#.@..s~~...#########",
    "#.....~~...#########",
    "####################"] },
];
const isWallC = (c) => c === "#" || c === "m" || c === " ";
const isSoilC = (c) => c === "s" || c === "S" || c === "*" || c === "+";
const levelC = (c) => (c === "," || c === "S" || c === "g" || c === "+" || c === "H" ? 1 : 0);

function loadRoom(i) {
  const R = ROOMS[i], map = R.map.map((row) => row.split(""));
  let start = null;
  map.forEach((row, y) => row.forEach((c, x) => { if (c === "@") start = [x, y]; }));
  return { i, R, map, start };
}
function newState(room) {
  return { x: room.start[0], y: room.start[1], d: 1, plants: [], seeds: { ...room.R.seeds }, won: false };
}
const raw = (room, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? "#" : room.map[y][x]);
const plantAt = (S, x, y) => S.plants.find((p) => p.x === x && p.y === y);
const bridgeAt = (S, x, y) => S.plants.find((p) => p.t === "v" && p.br.some(([bx, by]) => bx === x && by === y));
function lit(S, room, x, y) {   // sunflowers light radius 3 (d² ≤ 10); a sunbeam lights only its own tile
  for (const p of S.plants) if (p.t === "s" && (p.x - x) ** 2 + (p.y - y) ** 2 <= 10) return true;
  const c = raw(room, x, y); return c === "*" || c === "+";
}
// what a tile currently is: "ground" (with a level), "pit", "water", "fence", "wall"
function kind(S, room, x, y) {
  const c = raw(room, x, y);
  if (bridgeAt(S, x, y)) return { k: "ground", lv: 0, bridge: true };
  if (isWallC(c)) return { k: "wall" };
  if (isSoilC(c)) { const p = plantAt(S, x, y); return p && p.t !== "s" ? { k: "ground", lv: levelC(c) } : { k: "bed", lv: levelC(c) }; }
  if (c === "o") return { k: "pit" };
  if (c === "~") return { k: "water" };
  if (c === "f") return { k: "fence" };
  if (c === "h" || c === "H") return lit(S, room, x, y) ? { k: "ground", lv: levelC(c), hidden: true } : { k: "pit", hidden: true };
  return { k: "ground", lv: levelC(c) };
}
const clone = (S) => ({ x: S.x, y: S.y, d: S.d, plants: S.plants.map((p) => ({ ...p, br: p.br.map((b) => b.slice()) })), seeds: { ...S.seeds }, won: S.won });
const isGoal = (room, x, y) => { const c = raw(room, x, y); return c === "G" || c === "g"; };

// Every action returns a new state (or null if nothing happens) plus events for sound and animation.
function act(S, room, a) {
  const N = clone(S), ev = [];
  if ("URDL".includes(a)) {
    const d = "URDL".indexOf(a), [dx, dy] = DIRS[d], tx = S.x + dx, ty = S.y + dy;
    N.d = d;
    const here = kind(S, room, S.x, S.y), t = kind(S, room, tx, ty), p = plantAt(S, tx, ty);
    if (p && p.t === "s") { ev.push({ e: "bump" }); return { S: N, ev }; }
    if (t.k === "pit") { ev.push({ e: "fall", x: tx, y: ty }); return { S: N, ev }; }
    if (t.k !== "ground" || t.lv !== here.lv) { ev.push({ e: "bump" }); return { S: N, ev }; }
    N.x = tx; N.y = ty; ev.push({ e: "step" });
    for (let hops = 0; hops < 4; hops++) {   // mushrooms bounce you on; landing on another mushroom bounces again
      const m = plantAt(N, N.x, N.y);
      if (!m || m.t !== "m") break;
      const mx = N.x + dx, my = N.y + dy, lx = N.x + 2 * dx, ly = N.y + 2 * dy, mid = kind(N, room, mx, my), land = kind(N, room, lx, ly), lp = plantAt(N, lx, ly);
      const lvNow = kind(N, room, N.x, N.y).lv, midPlant = plantAt(N, mx, my);
      if (mid.k === "wall" || (midPlant && midPlant.t === "s") || land.k !== "ground" || land.lv > lvNow + 1 || (lp && lp.t === "s")) { ev.push({ e: "wobble", x: N.x, y: N.y }); break; }
      ev.push({ e: "jump", fx: N.x, fy: N.y, x: lx, y: ly }); N.x = lx; N.y = ly;
    }
    if (isGoal(room, N.x, N.y)) { N.won = true; ev.push({ e: "bloom" }); }
    return { S: N, ev };
  }
  const [dx, dy] = DIRS[S.d], fx = S.x + dx, fy = S.y + dy;
  if (a === "X") {   // pull the plant in front: the seed comes back
    const p = plantAt(S, fx, fy);
    if (!p) return null;
    if (p.t === "v" && p.br.some(([bx, by]) => bx === S.x && by === S.y)) { ev.push({ e: "no", x: fx, y: fy }); return { S: N, ev }; }
    const gone = [p];
    if (p.t === "v") for (const q of S.plants) if (q !== p && p.br.some(([bx, by]) => bx === q.x && by === q.y)) gone.push(q);
    N.plants = N.plants.filter((q) => !gone.some((g) => g.x === q.x && g.y === q.y));
    if (kind(N, room, N.x, N.y).k !== "ground") { ev.push({ e: "no", x: fx, y: fy }); return { S: clone(S), ev }; }   // never pull the floor from under yourself
    gone.forEach((g) => N.seeds[g.t]++); ev.push({ e: "pull", x: fx, y: fy, t: p.t });
    return { S: N, ev };
  }
  const t = a[1];   // "Pv" / "Pm" / "Ps": plant in front
  if (!S.seeds[t]) return null;
  const c = raw(room, fx, fy), onBridge = !!bridgeAt(S, fx, fy);
  if (!(isSoilC(c) || (onBridge && t !== "v")) || plantAt(S, fx, fy)) { ev.push({ e: "no", x: fx, y: fy }); return { S: N, ev }; }
  if (room.R.sprout && !lit(S, room, fx, fy)) { ev.push({ e: "dark", x: fx, y: fy }); return { S: N, ev }; }
  const p = { x: fx, y: fy, t, dir: S.d, br: [] };
  if (t === "v") {
    for (let k = 1; ; k++) {
      const bx = fx + dx * k, by = fy + dy * k, b = kind(S, room, bx, by);
      if (b.k === "pit" || b.k === "water") {
        if (p.br.length === 4) { ev.push({ e: "droop", x: fx, y: fy, d: S.d }); return { S: N, ev }; }
        p.br.push([bx, by]);
      } else break;
    }
  }
  N.plants.push(p); N.seeds[t]--; ev.push({ e: "plant", x: fx, y: fy, t, n: p.br.length });
  return { S: N, ev };
}
const keyOf = (S) => `${S.x},${S.y},${S.d}|${S.plants.map((p) => `${p.x},${p.y},${p.t},${p.dir}`).sort().join(";")}`;

export { DIRS, loadRoom, newState, kind, plantAt, act, keyOf };
