// A stage set: another map of the game laid over the map one stands on, cell on cell - its ground, its walls, its
// heights - and brought in or taken away in a circle that spreads over the floor (theater.js: 그랑・기뇰's middle acts are
// played in rooms of Wonderland - the user's design, 2026-12). While it lies there it IS the ground: one walks, is
// stopped, stands as high and shoots as that map has it (gamemap.js walkable / passableFor / playerEdgePassable,
// collision.js, main.js G.floorAt / G.solidTopAt ask terrain.setAt for each cell), and whoever stands where the ground
// that comes has a wall - or none - is put on the nearest floor (settle).
//  - the set is built as the game builds that map's own view (mapbuild.js, its hints with it) but for its events: none is
//    shown, none blocks, no way out of it works;
//  - it lies where it is put (place: a cell of it on a cell of the map; level: its floor on a cell at a given height -
//    theater.js lays an act's room by where the player stands); where it reaches past the map's own edges it ends
//    (drawn no farther, walked no farther - a map's edge, as any);
//  - the circle: the set's side of it is drawn and counts as ground on that side only (worldfx.js bsRing, cell by cell
//    here by each cell's middle);
//  - a map that goes round (RPG Maker's looping maps - 아이 방 １'s space, endless to either side) goes round as a set too
//    (the user, 2026-12-11: "원래 무한히 펼쳐진 공간 아니었어? 왜 이렇게 좁아?" - it ended at the theatre's side walls): it is
//    made as wide as the map it lies over, and while it covers that map the map itself goes round with it (terrain.loop):
//    one walks on past the map's edge and the set's picture stands again each way as far as one sees;
//  - it lies turned by quarter turns (rot: its own north to the map's north, east, south or west - the user, 2026-12-12:
//    a room is laid by the way the player looks too, theater.js roomTurn). Quarter turns only: its cells lie on the
//    map's cells whichever way, so its ground is its picture's exactly - a cell of the one for a cell of the other.
import * as THREE from 'three';
import { G } from './globals.js';
import { $data, loadMap } from './data.js';
import { MapGrid, render2D, T } from './mapmesh.js';
import { buildMapView } from './mapbuild.js';
import { loadImage } from './assets.js';
import { FX, worldSide } from './worldfx.js';
import { clearEdgeCache } from './collision.js';
import { TS } from './tiles.js';

// how far a body in a wall looks for floor (cells)
const SETTLE_REACH = 16;
const mod = (a, n) => ((a % n) + n) % n;
// (x, y) turned by k quarter turns, clockwise seen from above (x east, y south): north to east, east to south
const TURN = [(x, y) => [x, y], (x, y) => [-y, x], (x, y) => [-x, -y], (x, y) => [y, -x]];
export const quarter = (x, y, k) => TURN[mod(k, 4)](x, y);
// a direction (2 south, 4 west, 6 east, 8 north) turned by k quarter turns
const DIRS = [8, 6, 2, 4];
export const quarterDir = (d, k) => DIRS[mod(DIRS.indexOf(d) + k, 4)];
const tmpHead = new THREE.Vector3();

export class StageSet {
  // mapId: the map it is; seeds: cells of its floor (its floor is as far as one can walk from them); side: one that goes
  // round, made to lie a quarter turn round (rot 1 or 3 - its own across along the map's up and down)
  // open: a plain with no end (theater.js SETS) - it goes round both ways whatever its own map does, made of the rows
  // (columns) its floor has, one after another: nothing of what lies beside its floor, no edge to it
  static async build(mapId, seeds, side = false, open = false) {
    const raw = await loadMap(mapId);
    // a map that goes round (scroll type 1: up and down - 2: across - 3: both): made as wide (as high) as the map it lies
    // over, its own columns (rows) one after another as often as that takes - so the two go round together, a cell of
    // the one for every cell of the other
    const host = G.map.grid, scroll = raw.scroll_type || 0, ownX = scroll === 2 || scroll === 3, ownY = scroll === 1 || scroll === 3;
    const loopX = open || ownX, loopY = open || ownY;
    // (the columns and rows it is made of: all of them - open, the way its own map does not go round: those of its floor,
    // as far as one can walk straight from its first seed)
    let x0 = 0, xn = raw.width, y0 = 0, yn = raw.height;
    if (open && !(ownX && ownY)) {
      const rg = new MapGrid(raw, $data.tilesets[raw.tileset_id]), [sx, sy] = seeds[0], ok = (x, y) => rg.valid(x, y) && rg.anyPassable(x, y);
      if (!ownX) { let a = sx, b = sx; while (ok(a - 1, sy)) a--; while (ok(b + 1, sy)) b++; x0 = a; xn = b - a + 1; }
      if (!ownY) { let a = sy, b = sy; while (ok(sx, a - 1)) a--; while (ok(sx, b + 1)) b++; y0 = a; yn = b - a + 1; }
    }
    const w = loopX ? (side ? host.h : host.w) : raw.width, h = loopY ? (side ? host.w : host.h) : raw.height;
    let data = raw.data;
    if (w !== raw.width || h !== raw.height) {
      const src = raw.data.data, rw = raw.width, rh = raw.height, zs = Math.round(src.length / (rw * rh)), out = new src.constructor(w * h * zs);
      for (let z = 0; z < zs; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x + y * w + z * w * h] = src[(x0 + x % xn) + (y0 + y % yn) * rw + z * rw * rh];
      data = Object.assign(Object.create(Object.getPrototypeOf(raw.data)), raw.data, { xsize: w, ysize: h, data: out });
      seeds = seeds.map(([x, y]) => [loopX ? mod(x - x0, w) : x, loopY ? mod(y - y0, h) : y]);
    }
    // (without its events: no door, fall or way out of theirs shapes it)
    const map = Object.assign(Object.create(Object.getPrototypeOf(raw)), raw, { events: new Map(), width: w, height: h, data });
    const grid = new MapGrid(map, $data.tilesets[map.tileset_id]);
    const { mesh, walk } = await buildMapView({ map, grid, mapId, events: [], pageOf: null, seeds });
    worldSide(mesh.group, 'set');
    const s = new StageSet();
    Object.assign(s, { mapId, map, grid, mesh, loopX, loopY, side: !!side, open: !!open, rot: 0, copies: [], ox: 0, oy: 0, lift: 0, floor: new Set(), w: 0, reach: walk?.reach || null, blocked: new Set([...(walk?.blocked || []), ...(mesh.lyingCells || [])]) });
    // how far its floor reaches, in its own cells: [[first column, last], [first row, last]]
    s.span = [[Infinity, -Infinity], [Infinity, -Infinity]];
    for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
      if (!s.ownFloor(x, y)) continue;
      s.span[0] = [Math.min(s.span[0][0], x), Math.max(s.span[0][1], x)]; s.span[1] = [Math.min(s.span[1][0], y), Math.max(s.span[1][1], y)];
    }
    // its picture for the map in the corner: what the original draws under its characters (over its floor picture, if
    // it has one) and over them - as minimap.js makes the map's own
    const scale = Math.max(8, Math.min(16, Math.floor(2048 / Math.max(grid.w, grid.h)))) / TS;
    const under = await render2D(grid, scale, 'under');
    s.over = await render2D(grid, scale, 'over');
    const name = map.parallax_show ? map.parallax_name || '' : '';
    const back = name ? await loadImage('Graphics/Parallaxes', name).catch(() => null) : null;
    const c = document.createElement('canvas');
    c.width = under.width; c.height = under.height;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    if (back) { const w = back.width * scale, h = back.height * scale; for (let y = 0; y < c.height; y += h) for (let x = 0; x < c.width; x += w) g.drawImage(back, x, y, w, h); }
    g.drawImage(under, 0, 0);
    s.picture = c; s.scale = scale;
    // (one that goes round, its floor picture running on from copy to copy - roll: the two apart, for the map in the corner)
    s.back = back; s.tiles = under;
    return s;
  }
  // (its own cell x, y) floor of its own: as far as one can walk from its seeds
  ownFloor(x, y) { const k = x + y * this.grid.w; return !this.blocked.has(k) && !!(this.reach ? this.reach[k] : this.grid.anyPassable(x, y)); }
  // which way it lies: k quarter turns (its own north to the map's 0 north - 1 east - 2 south - 3 west). Before it is
  // placed. (One that goes round lies the way it was made for - build's side: 1 or 3 - or the other two)
  turn(k) { this.rot = mod(Math.round(k) || 0, 4); }
  // does it go round along the map's x / y, as it lies
  get roundX() { return this.rot & 1 ? this.loopY : this.loopX; }
  get roundY() { return this.rot & 1 ? this.loopX : this.loopY; }
  // its own (x, y) - a cell, a place, a step - as it lies turned (nothing of where it lies: its first cell at 0, 0)
  turned(x, y) { return TURN[this.rot](x, y); }
  // the map's cell (place) its own cell (place) lies on
  out(x, y) { const [a, b] = TURN[this.rot](x, y); return [a + this.ox, b + this.oy]; }
  // its own cell (place) on the map's cell (place) (x, y) - whole numbers for cells, anything between for places; round:
  // the way it goes round, the one of its copies' that is its own
  loc(x, y, round = true) {
    if (round && this.wide) [x, y] = this.within(x, y);
    let [a, b] = TURN[(4 - this.rot) % 4](x - this.ox, y - this.oy);
    if (round && this.loopX) a = mod(a + 0.5, this.grid.w) - 0.5;
    if (round && this.loopY) b = mod(b + 0.5, this.grid.h) - 0.5;
    return [a, b];
  }
  // One with walls can reach past the edges of the map it lies over (the map is 35 by 22 cells, some rooms are longer that
  // way, and it is laid by where the player stands). ends: the first column and row of what of it is there - as many as
  // the map has, taken where the least of it is cut off (leastCut); null: just what lies on the map. While it comes only
  // what lies on the map too can be stood on; once it has come (wide - terrain.loop) all of it: the map's cells are taken
  // round, a cell past the map's edge being the one at its other side, which nothing else of the room is on
  within(x, y) {
    const [ex, ey] = this.ends;
    return [ex ? mod(x - ex + 0.5, this.w) + ex - 0.5 : x, ey ? mod(y - ey + 0.5, this.hh) + ey - 0.5 : y];
  }
  // laid with its cell `cell` on the map's cell `at` (whole cells), turned as it is (turn)
  place(cell, at) {
    const m = G.map, W = m.grid.w, H = m.grid.h;
    const [cx, cy] = this.turned(cell[0], cell[1]);
    this.ox = Math.round(at[0]) - cx; this.oy = Math.round(at[1]) - cy;
    this.put();
    // the cells of the map one can stand on while it lies there: its own floor that falls inside the map (the way it goes
    // round: every cell of the map has one of its cells)
    this.floor = new Set();
    const g = this.grid, rx = this.roundX, ry = this.roundY, E = this.ends;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      if (!this.ownFloor(x, y)) continue;
      let [X, Y] = this.out(x, y);
      if (rx) X = mod(X, W);
      if (ry) Y = mod(Y, H);
      if (E) {
        if (X < E[0] || Y < E[1] || X >= E[0] + W || Y >= E[1] + H) continue;
        if (this.wide) { X = mod(X, W); Y = mod(Y, H); }
      }
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      this.floor.add(X + Y * W);
    }
    this.w = W; this.hh = H;
  }
  // raised or lowered so that its floor on the map's cell (x, y) is at the height h (m)
  level(x, y, h) {
    this.lift = h - this.mesh.floorAt(...this.loc(x, y)) * T;
    this.put();
  }
  // Which columns and rows of it to have, as many as the map has, for the least of its floor to be cut off - the nearer to
  // the map's cell (px, py) the more a cell counts -, that cell among them: by how many cells it would have to be moved
  // for them to be the map's own [dx, dy]; nothing gained: [0, 0]. (One that goes round has no end)
  leastCut(px, py) {
    if (this.loopX || this.loopY) return [0, 0];
    const { w: W, h: H } = G.map.grid, g = this.grid, at = [];
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (this.ownFloor(x, y)) { const [X, Y] = this.out(x, y); at.push([X, Y, 1 / ((X - px) ** 2 + (Y - py) ** 2 + 1)]); }
    let best = [0, 0], least = Infinity;
    for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
      if (px + dx < 0 || py + dy < 0 || px + dx >= W || py + dy >= H) continue;
      let cut = 0;
      for (const [X, Y, weight] of at) if (X + dx < 0 || Y + dy < 0 || X + dx >= W || Y + dy >= H) cut += weight;
      if (cut < least - 1e-9 || (cut < least + 1e-9 && Math.abs(dx) + Math.abs(dy) < Math.abs(best[0]) + Math.abs(best[1]))) { least = cut; best = [dx, dy]; }
    }
    return best;
  }
  // moved as it lies, by whole cells and up by dh (m) - with whoever stands in it (terrain.carry)
  shift(dx, dy, dh = 0) { this.lift += dh; this.place([0, 0], [this.ox + dx, this.oy + dy]); }
  // its picture at its place - and, going round, about the viewer (head: world; none: at its own place): the one they
  // stand in, and one more each way for as far as one sees
  // (turned: about the middle of its first cell, which stays on the map's cell (ox, oy) - its picture's own corner comes
  // to lie a cell aside for it)
  put(head = null) {
    const g = this.mesh.group, W = this.grid.w * T, H = this.grid.h * T, k = this.rot;
    const [hx, hy] = TURN[k](0.5, 0.5), x0 = (this.ox + 0.5 - hx) * T, z0 = (this.oy + 0.5 - hy) * T;
    // (the copy the viewer stands in: counted along its own across and up-and-down)
    let kx = 0, kz = 0;
    if (head && (this.loopX || this.loopY)) {
      const [lx, lz] = TURN[(4 - k) % 4](head.x - x0, head.z - z0);
      if (this.loopX) kx = Math.floor(lx / W);
      if (this.loopY) kz = Math.floor(lz / H);
    }
    const lay = (o, i, j) => { const [dx, dz] = TURN[k](i * W, j * H); o.position.set(x0 + dx, this.lift, z0 + dz); o.rotation.set(0, -k * Math.PI / 2, 0); o.updateMatrixWorld(true); };
    lay(g, kx, kz);
    for (const c of this.copies) lay(c.obj, kx + c.i, kz + c.j);
    this.roll(kx, kz);
  }
  // Going round, the picture under its floor (the map's background picture, laid as its ground - mapgen/meshes.js) is one
  // sheet under all its copies (show), the picture going on at its own size whatever the width the set was made to go
  // round in (as wide as the map it lies over, or as that map is high: cut off there and begun again it showed as a
  // straight line across the floor, a bright band against a dark one - seen 2026-12-12). The sheet goes with the copy
  // the viewer stands in - (kx, kz) - and shows the piece of the picture that falls there
  roll(kx, kz) {
    const f = this.floorSheet;
    if (!f || this.rolled === kx + ',' + kz) return;
    this.rolled = kx + ',' + kz;
    const uv = f.geometry.attributes.uv, du = this.loopX ? kx * this.floorStep[0] : 0, dv = this.loopY ? -kz * this.floorStep[1] : 0;
    for (let n = 0; n < uv.count; n++) uv.setXY(n, this.floorUv[n * 2] + du, this.floorUv[n * 2 + 1] + dv);
    uv.needsUpdate = true;
  }
  // into the scene / out of it (going round: with its copies - they share its geometry, as a looping map's own do, main.js)
  show(scene) {
    scene.add(this.mesh.group);
    if ((this.loopX || this.loopY) && !this.copies.length) {
      const far = scene.fog?.far ?? 300;
      const ring = (on, size) => { if (!on) return [0]; const k = Math.max(1, Math.ceil(far / size)); return Array.from({ length: 2 * k + 1 }, (_, n) => n - k); };
      const W = this.grid.w * T, H = this.grid.h * T, is = ring(this.loopX, W), js = ring(this.loopY, H);
      // (the picture under its floor: one sheet as far as its copies go - roll -, its copies without one of their own)
      const floorOf = o => { let f = null; o.traverse(x => { if (x.userData?.floorPicture) f = x; }); return f; };
      const own = floorOf(this.mesh.group);
      if (own) {
        const p = own.geometry.parameters, w = this.loopX ? is.length * W : p.width, h = this.loopY ? js.length * H : p.height;
        const sheet = new THREE.PlaneGeometry(w, h), uv = sheet.attributes.uv;
        for (let n = 0; n < uv.count; n++) uv.setXY(n, 0.5 + (uv.getX(n) - 0.5) * w / p.width, 0.5 + (uv.getY(n) - 0.5) * h / p.height);
        own.geometry.dispose(); own.geometry = sheet;
        this.floorSheet = own; this.floorUv = Float32Array.from(uv.array); this.floorStep = [W / p.width, H / p.height]; this.rolled = null;
      }
      // (as far as one sees: none wholly past it - and none at all of a room that draws nothing but that sheet)
      const reach = far + Math.hypot(W, H);
      let drawn = 0;
      this.mesh.group.traverse(o => { if (o.isMesh && o !== own) drawn += o.geometry?.attributes?.position?.count || 0; });
      for (const i of is) for (const j of js) {
        if ((!i && !j) || !drawn || Math.hypot(i * W, j * H) > reach) continue;
        const obj = this.mesh.group.clone(), f = floorOf(obj);
        f?.parent.remove(f);
        this.copies.push({ obj, i, j });
      }
    }
    for (const c of this.copies) scene.add(c.obj);
    this.put();
  }
  hide() { for (const o of [this.mesh.group, ...this.copies.map(c => c.obj)]) o.parent?.remove(o); }
  // (cells of the map it lies over; where that map goes round with it - terrain.loop - any cell past its edge too)
  cell(x, y) { const m = G.map; x = m.wrapX(x); y = m.wrapY(y); return x >= 0 && y >= 0 && x < this.w && y < this.hh ? x + y * this.w : -1; }
  walkable(x, y) { return this.floor.has(this.cell(x, y)); }
  // (d: the way out of the cell on the map - its own way that is, turned back)
  passable(x, y, d) {
    if (!this.floor.has(this.cell(x, y))) return false;
    if (this.wide) {
      // (at an end of it: the map's next cell round is the other end)
      const [X, Y] = this.within(x, y), [ex, ey] = this.ends;
      if (d === 4 ? X === ex : d === 6 ? X === ex + this.w - 1 : d === 8 ? Y === ey : Y === ey + this.hh - 1) return false;
    }
    const [u, v] = this.loc(x, y);
    return this.grid.passable(Math.round(u), Math.round(v), quarterDir(d, -this.rot));
  }
  inside(x, y) { const [u, v] = this.loc(x, y); return this.grid.valid(Math.round(u), Math.round(v)); }
  // the floor's height there (m), a block's top (tiles; none: -Infinity) - past its own edges: its own ground level
  floorAt(fx, fy) { const [u, v] = this.loc(fx, fy); return this.grid.valid(Math.round(u), Math.round(v)) ? this.mesh.floorAt(u, v) * T + this.lift : this.lift; }
  solidTopAt(x, y) { const [u, v] = this.loc(x, y), i = Math.round(u), j = Math.round(v); return this.grid.valid(i, j) ? this.mesh.solidTopAt(i, j) + this.lift / T : -Infinity; }
  dispose() { this.hide(); this.floorSheet = null; this.copies = []; this.mesh.dispose(); }
}

// which ground counts where now (one for the game: G.terrain)
export const terrain = {
  set: null,          // the set lying over the map (StageSet), or null
  cx: 0, cy: 0,       // the circle's middle (tiles - a cell's middle is a whole number)
  r: 0, to: 0,        // its radius now and when it is done (tiles); speed: tiles a second
  speed: 0,
  dir: 0,             // 1: the set inside the circle (coming) - -1: the map inside it (the set going) - 0: no set
  moving: false,
  stamp: 0,           // goes up whenever cells change sides (what keeps heights of the floor looks at it - telegraph.js)
  home: null,         // the map's own cells one can stand on (as far as one can walk from the middle), kept while a set is up
  done: null,
  seen: 0,            // a set come: how far its circle has gone on past the map's corners (what is drawn; tiles)
  looped: null,       // the map going round with a set that does: { map, x, y: whether the map itself goes round }
  box: [0, 0],        // where the set is cut off: the map's own edges, moved by this (cells) - moved with the set (move)
  // the set whose ground the map's cell (x, y) is now - or null: the map's own
  setAt(x, y) {
    const s = this.set;
    if (!s || !this.dir) return null;
    return (Math.hypot(x - this.cx, y - this.cy) < this.r) === (this.dir > 0) ? s : null;
  },
  // can one stand on the map's cell (x, y) as the ground is now
  standable(x, y) {
    const m = G.map;
    x = m.wrapX(x); y = m.wrapY(y);
    if (!m.grid.valid(x, y)) return false;
    const s = this.setAt(x, y);
    return s ? s.walkable(x, y) : this.home ? this.home.has(x + y * m.grid.w) : m.walkable(x, y);
  },
  // can one stand on the map's cell (x, y) once the ground that is coming has come everywhere (the set's floor as it
  // comes, the map's own as it comes back)
  lasting(x, y) {
    const m = G.map;
    x = m.wrapX(x); y = m.wrapY(y);
    if (!m.grid.valid(x, y)) return false;
    return this.set && this.dir > 0 ? this.set.walkable(x, y) : this.home ? this.home.has(x + y * m.grid.w) : m.walkable(x, y);
  },
  // a set comes: from (cx, cy), covering the map in `seconds`. from: a cell of the map's own floor (where the player
  // stands) - the map's floor to come back to is as far as one can walk from it
  raise(set, cx, cy, seconds, done = null, from = null) {
    if (this.set && this.set !== set) this.drop();
    this.home ||= this.walkFrom(...(from || [Math.round(cx), Math.round(cy)]));
    // (one with walls: what of it is there - told from the circle's middle, the act's lead's place, which every player on
    // the map knows: the same for all of them. What is drawn of it is that)
    const g = G.map.grid, [dx, dy] = set.leastCut(cx, cy);
    set.wide = false; set.ends = dx || dy ? [-dx, -dy] : null;
    set.place([0, 0], [set.ox, set.oy]);
    this.set = set; this.box = [-dx, -dy, g.w, g.h];
    set.show(G.three.scene);
    this.begin(cx, cy, 1, seconds, done);
    // (its sky is part of it: turned as it lies)
    if (G.sky) { G.sky.turn = set.rot; G.sky.setMap(set.map); }
  },
  // it goes: the map's own ground back from (cx, cy)
  strike(cx, cy, seconds, done = null) {
    if (!this.set) { done?.(); return; }
    this.loop(false);
    this.begin(cx, cy, -1, seconds, () => { this.drop(); done?.(); });
    // (whoever was past the map's edges, in a room with walls: on the map again)
    this.settle();
  },
  // The map goes round with a set that does, for as long as that set covers all of it: on once it has come, off as it
  // begins to go (or is taken away). The set is as wide as the map the way it goes round (StageSet.build), so the game's
  // own looping-map ways (gamemap.js wrapX / nearX, the player walking on past the edge) hold for the two together. Off:
  // everyone is brought back onto the map itself first - the player to the cell they stand on, the rest beside them
  // A set with walls that reaches past the map's edges (StageSet ends): the same ways hold for its ground there, only
  // that it does not go round - it is shut at its ends (StageSet.passable), and a place in it is one place, not the
  // nearest of many (gamemap.js midX). Off: just what lies on the map again; nobody brought anywhere here (the player
  // goes with the room - theater.js toTheHouse -, who is left past the edges is put on the map's floor - settle)
  loop(on) {
    const s = this.set;
    if (on) {
      const m = G.map;
      if (this.looped || !s || !(s.loopX || s.loopY || s.ends)) return;
      this.looped = { map: m, x: m.loopX, y: m.loopY };
      m.loopX = m.loopX || s.roundX; m.loopY = m.loopY || s.roundY;
      if (s.ends) {
        const [ex, ey] = s.ends, g = m.grid;
        s.wide = true; s.place([0, 0], [s.ox, s.oy]);
        if (ex) { m.loopX = true; m.midX = ex + (g.w - 1) / 2; }
        if (ey) { m.loopY = true; m.midY = ey + (g.h - 1) / 2; }
      }
    } else if (s?.ends) {
      const L = this.looped;
      this.looped = null;
      s.wide = false; s.ends = null; s.place([0, 0], [s.ox, s.oy]);
      if (L) { L.map.loopX = L.x; L.map.loopY = L.y; L.map.midX = L.map.midY = undefined; }
    } else {
      const L = this.looped, m = L?.map;
      if (!L) return;
      this.looped = null;
      if (G.map === m) {
        const pc = m.playerChar;
        this.carry(m.wrapFX(pc.fx) - pc.fx, m.wrapFY(pc.fy) - pc.fy, 0, true);
        for (const b of this.bodies(true)) { b.fx = m.wrapFX(b.fx); b.fy = m.wrapFY(b.fy); }
      }
      m.loopX = L.x; m.loopY = L.y;
    }
    this.changed();
  },
  // The set moved as it lies, with the player and their companions in it: by whole cells and dh m up, in one frame -
  // of the set nothing is seen to change (what is drawn of it stays the same piece: its edges move with it), the map
  // under it is another place (theater.js: the stage coming back finds the player before it)
  move(dx, dy, dh = 0) {
    const s = this.set;
    if (!s || (!dx && !dy && !dh)) return;
    s.shift(dx, dy, dh);
    this.box = [this.box[0] + dx, this.box[1] + dy, this.box[2], this.box[3]];
    this.carry(dx, dy, dh);
    this.changed();
  },
  // The set turned as it lies, with the player and their companions in it: by q quarter turns (clockwise seen from
  // above) about the middle of the cell the player stands on, in one frame - the player's view turned with it, so of the
  // set nothing is seen to change; the map under it lies another way to them (theater.js: the stage coming back finds the
  // player looking at it). Gives how a place (cells) was turned, for whatever else lies in the set; nothing turned: null
  turn(q) {
    const s = this.set;
    q = mod(Math.round(q) || 0, 4);
    if (!s || !q) return null;
    const pc = G.map.playerChar, P = G.player, cx = Math.round(pc.fx), cy = Math.round(pc.fy);
    const about = (x, y) => { const [a, b] = TURN[q](x - cx, y - cy); return [cx + a, cy + b]; };
    s.turn(s.rot + q);
    s.place([0, 0], about(s.ox, s.oy));
    // (the piece of it that is drawn - the map's own shape where it first lay: turned with it)
    const b = this.box, [ax, ay] = about(b[0] - 0.5, b[1] - 0.5), [bx, by] = about(b[0] + b[2] - 0.5, b[1] + b[3] - 0.5);
    this.box = [Math.min(ax, bx) + 0.5, Math.min(ay, by) + 0.5, Math.abs(ax - bx), Math.abs(ay - by)];
    const [nx, ny] = about(pc.fx, pc.fy);
    if (P?.rig) {
      P.turnView(-q * Math.PI / 2);
      P.rig.position.x += (nx - pc.fx) * T; P.rig.position.z += (ny - pc.fy) * T;
      P.knock = null;
    }
    pc.fx = nx; pc.fy = ny; pc.syncFromContinuous?.();
    if (P?.lastTile) P.lastTile = { x: pc.x, y: pc.y };
    for (const a of this.bodies(false)) {
      [a.fx, a.fy] = about(a.fx, a.fy);
      if ('lastFx' in a) a.lastFx = undefined;
      for (const key of ['dir', 'direction']) if (DIRS.includes(a[key])) a[key] = quarterDir(a[key], q);
    }
    // (its sky is part of it)
    if (G.sky) G.sky.turn = s.rot;
    this.changed();
    return about;
  },
  // who walks the ground beside the player: the companions - and (all) the fights' enemies, the map's monsters
  bodies(all) {
    const C = G.combat, out = [];
    if (all) for (const e of [...(C?.enemies || []), ...[...(C?.symbols?.values() || [])].map(s => s.enemy).filter(Boolean)]) if (!e.puppet && e.state !== 'dead' && Number.isFinite(e.fx)) out.push(e);
    for (const a of C?.allies?.list || []) if (Number.isFinite(a.fx) && Number.isFinite(a.fy)) out.push(a);
    return out;
  },
  // the player and their companions (all: the enemies too) moved together, by (dx, dy) cells and dh m up - the player's
  // rig with them, nothing of it counting as a step or a fall
  carry(dx, dy, dh = 0, all = false) {
    if (!dx && !dy && !dh) return;
    const pc = G.map.playerChar, P = G.player;
    if (P?.rig) {
      P.rig.position.x += dx * T; P.rig.position.z += dy * T; P.rig.position.y += dh;
      if (P.floorY !== undefined) P.floorY += dh;
      P.knock = null;
    }
    pc.fx += dx; pc.fy += dy; pc.syncFromContinuous?.();
    if (P?.lastTile) P.lastTile = { x: pc.x, y: pc.y };
    for (const b of this.bodies(all)) { b.fx += dx; b.fy += dy; if ('lastFx' in b) b.lastFx = undefined; }
  },
  begin(cx, cy, dir, seconds, done) {
    const g = G.map.grid;
    this.cx = cx; this.cy = cy; this.dir = dir; this.r = 0; this.seen = 0; this.done = done; this.moving = true;
    // (to the map's farthest corner, and the set's)
    this.to = Math.max(...[[0, 0], [g.w, 0], [0, g.h], [g.w, g.h]].map(([x, y]) => Math.hypot(x - 0.5 - cx, y - 0.5 - cy))) + 1;
    this.speed = this.to / Math.max(0.05, seconds);
    this.changed();
  },
  // taken away at once (the fight over, the map left)
  drop() {
    this.loop(false);
    const s = this.set;
    this.set = null; this.dir = 0; this.moving = false; this.done = null;
    if (s) {
      s.hide();
      const own = G.view?.mesh?.group;
      if (own) own.visible = true;
      if (G.sky) G.sky.turn = 0;
      if (G.map?.map) G.sky?.setMap(G.map.map);
    }
    FX.bsRing.value.set(0, 0, 0, 0);
    this.changed();
    if (s && this.home) this.settle();
    this.home = null;
  },
  update(dt) {
    const s = this.set;
    if (!s) return;
    s.mesh.update?.(G.time);
    // (the map's own view: put away while the set covers all of it - whichever view of it is there now, built again or not)
    const own = G.view?.mesh?.group;
    if (own) own.visible = !(this.dir > 0 && !this.moving);
    if (this.moving) {
      this.r += this.speed * dt;
      if (this.r >= this.to) {
        this.moving = false;
        const done = this.done; this.done = null;
        // (come: all of the map is its ground now - and the map goes round with it if it does)
        if (this.dir > 0) { this.seen = this.r; this.r = Infinity; this.loop(true); }
        this.changed(); this.settle();
        done?.();
        if (!this.set) return;
      } else { this.changed(); this.settle(); }
    } else if (this.dir > 0 && Number.isFinite(this.seen)) {
      // (come: what is drawn of it goes on spreading at the circle's pace, past the map's corners to the end of the view
      // - a set that goes round reaches that far)
      this.seen += this.speed * dt;
      if (this.seen * T > (G.three.scene.fog?.far ?? 300) + 10) this.seen = Infinity;
    }
    const g = G.map.grid, shown = this.dir > 0 && !this.moving ? this.seen : this.r;
    FX.bsRing.value.set((this.cx + 0.5) * T, (this.cy + 0.5) * T, Number.isFinite(shown) ? shown * T : 1e6, this.dir);
    // (the set ends where the map it lies over ends - but one that goes round: that one as far as its own map goes)
    if (s.loopX || s.loopY) FX.bsRingBox.value.set(-1e9, -1e9, 1e9, 1e9);
    else FX.bsRingBox.value.set(this.box[0] * T, this.box[1] * T, (this.box[0] + this.box[2]) * T, (this.box[1] + this.box[3]) * T);
    if (s.loopX || s.loopY) s.put(G.player?.headWorld?.(tmpHead) || null);
  },
  changed() { this.stamp++; clearEdgeCache(); },
  // the map's own floor as far as the player can walk from a cell (the ways a boss fight opened with it)
  walkFrom(sx, sy) {
    const m = G.map, g = m.grid, seen = new Set(), q = [];
    const start = this.near(sx, sy, (x, y) => g.valid(x, y) && m.walkable(x, y));
    if (!start) return seen;
    seen.add(start[0] + start[1] * g.w); q.push(start);
    while (q.length) {
      const [x, y] = q.pop();
      for (const [dx, dy, d] of [[0, 1, 2], [-1, 0, 4], [1, 0, 6], [0, -1, 8]]) {
        const nx = x + dx, ny = y + dy, k = nx + ny * g.w;
        if (seen.has(k) || !g.valid(nx, ny) || !m.playerEdgePassable(x, y, d)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    return seen;
  },
  // the nearest cell to (x, y) that ok() holds for, itself first; null: none within reach
  near(x, y, ok, reach = SETTLE_REACH) {
    const cx = Math.round(x), cy = Math.round(y);
    if (ok(cx, cy)) return [cx, cy];
    let best = null, bd = Infinity;
    for (let r = 1; r <= reach && (!best || r - 1 <= bd); r++) {
      for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) {
        if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r || !ok(i, j)) continue;
        const d = Math.hypot(i - x, j - y);
        if (d < bd) { bd = d; best = [i, j]; }
      }
    }
    return best;
  },
  // everyone the ground that comes has reached and who stands where it has no floor - in a wall of what came, outside
  // the walls of what came back - is put on its nearest floor: the player, the fights' enemies, the map's monsters, the
  // companions. Once, onto floor of the ground that is coming, wherever the circle is (lasting) - until 2026-12-11 it was
  // the nearest floor as the ground lay that moment, which was the old ground just outside the circle: one was carried
  // along with the circle's edge across the map (the user: "원이랑 같이 움직이는 게 아니라"). Where the ground that comes
  // has floor, nobody is moved: it is higher or lower, and one is raised to it (player.js updateHeight) or drops
  settle() {
    // (off the map altogether - the room that reached there going: at once)
    const reached = (x, y) => !this.moving || !G.map.validW(x, y) || Math.hypot(x - this.cx, y - this.cy) < this.r;
    const ok = (x, y) => this.lasting(x, y);
    // (no floor within reach - a player of a co-op far from where the room was laid, by another: anywhere on the map)
    const off = (fx, fy) => { const x = Math.round(fx), y = Math.round(fy); return !reached(x, y) || ok(x, y) ? null : this.near(fx, fy, ok) || this.near(fx, fy, ok, 64); };
    const pc = G.map.playerChar, P = G.player;
    const to = off(pc.fx, pc.fy);
    if (to && P?.rig) {
      P.rig.position.x += (to[0] - pc.fx) * T; P.rig.position.z += (to[1] - pc.fy) * T;
      pc.fx = to[0]; pc.fy = to[1]; pc.syncFromContinuous?.();
      P.knock = null;
      this.moved = (this.moved || 0) + 1;
    }
    const C = G.combat;
    const bodies = [...(C?.enemies || []), ...[...(C?.symbols?.values() || [])].map(s => s.enemy).filter(Boolean)];
    for (const e of bodies) {
      if (e.puppet || e.state === 'dead') continue;
      const t = off(e.fx, e.fy);
      if (t) { e.fx = t[0]; e.fy = t[1]; e.lastFx = undefined; if (e.knock) { e.knock.x = 0; e.knock.y = 0; } }
    }
    for (const a of C?.allies?.list || []) {
      if (!Number.isFinite(a.fx) || !Number.isFinite(a.fy)) continue;
      const t = off(a.fx, a.fy);
      if (t) { a.fx = t[0]; a.fy = t[1]; }
    }
  },
};
G.terrain = terrain;
