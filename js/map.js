// World map: generation, RPG-Maker style autotile rendering, collision, pathing, line of sight.
(function () {
  const T = 48;
  const MW = 60, MH = 44;
  const G = { DIRT: 0, DIRT2: 1, GRASS: 2, MUD: 3, COBBLE: 4, FLOOR: 5, FLOOR2: 6 };
  const GROUND_SPRITE = ['at_dirt', 'at_dirt2', 'at_grass', 'at_mud', 'at_cobble', 'at_planks', 'at_planks2'];
  // draw order: later layers overlap earlier ones with their borders
  const LAYER_ORDER = [G.GRASS, G.MUD, G.COBBLE, G.FLOOR, G.FLOOR2];

  // Prop catalogue. box = collision box at the sprite's base (w,h in px); cover = stops bullets.
  // tall = depth-sorted with soldiers; slow = movement multiplier when overlapping (wire).
  const PROPS = {
    tree:     { sprites: ['tree1', 'tree2', 'tree3', 'tree4', 'tree5', 'tree6'], box: [14, 10], cover: true, tall: true },
    stump:    { sprites: ['stump1', 'stump2', 'stump3', 'stump4'], box: [26, 14], cover: true, tall: true },
    log:      { sprites: ['log1', 'log2'], box: [70, 18], cover: true, tall: true },
    hedgehog: { sprites: ['hedgehog1', 'hedgehog2', 'hedgehog3', 'hedgehog4', 'hedgehog5', 'hedgehog6'], box: [28, 16], cover: false, tall: true, crush: true },
    wire:     { sprites: ['wire1', 'wire2', 'wire3', 'wire4'], box: [84, 22], cover: false, tall: true, slow: 0.4, passable: true, crush: true },
    sandbag:  { sprites: ['sandbag_h', 'sandbag_h2', 'sandbag_h3'], box: [84, 22], cover: true, tall: true, low: true },
    sandbagV: { sprites: ['sandbag_v'], box: [26, 30], cover: true, tall: true, low: true },
    mgnest:   { sprites: ['mgnest', 'mgnest2'], box: [70, 18], cover: true, tall: true, low: true },
    crate:    { sprites: ['crate1', 'crate2', 'crate3', 'crate4', 'crate5', 'ammocrate2', 'shellbox'], box: [36, 22], cover: true, tall: true, crush: true },
    smallprop:{ sprites: ['barrels', 'greencrate', 'ammocrate', 'shellbox2', 'backpack', 'helmet_ger', 'shells', 'supplies', 'planks', 'stones1', 'stones2', 'rubble3', 'rubble5'], tall: false },
    rubble:   { sprites: ['rubble1', 'rubble2', 'rubble4', 'rubble6', 'rubble7'], box: [34, 16], cover: true, tall: true, low: true },
    rubbleBig:{ sprites: ['rubble_big', 'rubble6'], box: [110, 22], cover: true, tall: true, low: true },
    ruinwall: { sprites: ['ruinwall1', 'ruinwall2', 'ruinwall3', 'ruinwall4'], box: [64, 18], cover: true, tall: true },
    barrel:   { sprites: ['barrel'], box: [18, 12], cover: true, tall: true, crush: true },
    wreck:    { sprites: ['panzer_wreck', 'panzer_wreck2', 't34_wreck', 't34_burnt'], cover: true, tall: true, rotated: true, scale: 1.35 },
    parapetBag: { sprites: ['sandbag_h'], tall: true },
    fencepit: { sprites: ['fencepit'], box: [70, 22], cover: true, tall: true, low: true },
  };

  // ---------- seeded RNG ----------
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s += 0x6D2B79F5; let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // value noise for terrain blobs
  function makeNoise(R) {
    const N = 16, g = [];
    for (let i = 0; i < N * N; i++) g.push(R());
    const at = (x, y) => g[((y % N + N) % N) * N + ((x % N + N) % N)];
    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
      const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
  }

  class GameMap {
    constructor(seed) {
      this.T = T; this.w = MW; this.h = MH;
      this.pw = MW * T; this.ph = MH * T;
      this.R = rng(seed || 1941);
      this.ground = new Uint8Array(MW * MH);
      this.wall = new Uint8Array(MW * MH);
      this.reserved = new Uint8Array(MW * MH); // cells kept clear of random props
      this.props = [];
      this.decals = [];
      this.generate();
      this.buildCollision();
    }

    idx(x, y) { return y * MW + x; }
    inb(x, y) { return x >= 0 && y >= 0 && x < MW && y < MH; }
    isWall(x, y) { return !this.inb(x, y) || this.wall[y * MW + x] === 1; }
    isParapet(x, y) { return this.inb(x, y) && this.wall[y * MW + x] === 2; }
    groundAt(x, y) { return this.inb(x, y) ? this.ground[y * MW + x] : G.DIRT; }

    // ---------------- generation ----------------
    generate() {
      const R = this.R, n1 = makeNoise(R), n2 = makeNoise(R), n3 = makeNoise(R);
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        let g = G.DIRT;
        const v = n1(x / 6 + 30, y / 6) * 0.8 + n2(x / 2, y / 2) * 0.2;
        if (v > 0.57) g = G.GRASS;
        this.ground[this.idx(x, y)] = g;
      }
      // cellular smoothing so patches read as organic blobs rather than noise
      for (let it = 0; it < 2; it++) {
        const next = this.ground.slice();
        for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
          const counts = {};
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const v = this.groundAt(x + dx, y + dy); counts[v] = (counts[v] || 0) + 1;
          }
          let best = this.ground[this.idx(x, y)], bc = 0;
          for (const k in counts) if (counts[k] > bc) { bc = counts[k]; best = +k; }
          if (bc >= 5) next[this.idx(x, y)] = best;
        }
        this.ground = next;
      }
      // ---- the trench line ----
      // rows: TY parapet (earth + sandbags), TY+1 timber revetment, TY+2..TY+4 duckboards, TY+5 rear wall
      const TY = this.TY = 22;
      this.roadX = 29;
      this.wstyle = new Uint8Array(MW * MH); // 0 = house, 1 = earthwork
      const earth = (x, y) => { if (this.inb(x, y)) { this.wall[this.idx(x, y)] = 1; this.wstyle[this.idx(x, y)] = 1; this.setG(x, y, G.MUD); } };
      for (let y = 0; y < TY; y++) for (let x = this.roadX - 1; x <= this.roadX + 1; x++) this.setG(x, y, G.COBBLE);
      for (let y = 0; y < TY; y++) for (let x = this.roadX - 2; x <= this.roadX + 2; x++) this.reserve(x, y);
      for (let x = 0; x < MW; x++) {
        for (let y = TY - 2; y <= TY + 6; y++) this.reserve(x, y);
        this.setG(x, TY, G.MUD); this.wall[this.idx(x, TY)] = 2;
        this.setG(x, TY + 1, G.MUD); this.wall[this.idx(x, TY + 1)] = 2;
        for (let y = TY + 2; y <= TY + 4; y++) this.setG(x, y, G.FLOOR2);
        earth(x, TY + 5);
      }
      // communication trenches running back to the rear
      this.commX = [13, 46];
      for (const cx of this.commX) {
        for (let y = TY + 5; y < MH - 4; y++) {
          this.setG(cx, y, G.FLOOR2); this.wall[this.idx(cx, y)] = 0;
          earth(cx - 1, y); earth(cx + 1, y);
          for (let x = cx - 2; x <= cx + 2; x++) this.reserve(x, y);
        }
        this.wall[this.idx(cx, TY + 5)] = 0; this.setG(cx, TY + 5, G.FLOOR2);
      }
      // firing posts along the parapet (allies), the player's post and the officer's spot
      this.posts = [4, 8, 17, 21, 25, 34, 38, 42, 51, 55].map((x) => ({ x: (x + 0.5) * T, y: (TY + 2) * T + 18 }));
      this.playerPost = { x: (this.roadX + 0.5) * T, y: (TY + 2) * T + 18 };
      this.officerPost = { x: (this.roadX + 2.5) * T, y: (TY + 4) * T + 12 };
      // friendly armour dug in behind the rear wall, firing north over the trench
      this.panzerPosts = [6.5, 21.5, 36.5, 53.5].map((x) => ({ x: x * T, y: (TY + 7.4) * T }));
      for (const pp of this.panzerPosts) {
        for (let y = TY + 5; y <= TY + 9; y++) for (let x = Math.floor(pp.x / T) - 2; x <= Math.floor(pp.x / T) + 2; x++) this.reserve(x, y);
      }

      // ruined village in the rear
      this.building(3, 31, 10, 39, [[6, 31], [7, 31], [10, 35]], 'FLOOR');
      this.building(20, 33, 27, 40, [[23, 33], [24, 33], [20, 37]], 'FLOOR');
      this.building(50, 31, 57, 39, [[53, 31], [54, 31], [50, 35]], 'FLOOR');
      // a ruined farmstead out in no-man's land
      this.building(43, 3, 52, 10, [[47, 10], [48, 10], [43, 6]], 'FLOOR');

      const P = (type, x, y, opt) => this.addProp(type, x, y, opt);
      // sandbags along the parapet
      for (let x = 0.9; x < MW; x += 1.85 + R() * 0.15) P('parapetBag', x * T, (TY + 1) * T - 3, { sprite: ['sandbag_h', 'sandbag_h2', 'sandbag_h3'][(R() * 3) | 0] });
      // ammunition along the rear wall of the trench
      for (let i = 0; i < 12; i++) {
        const x = 1 + R() * (MW - 2);
        if (this.commX.some((c) => Math.abs(c + 0.5 - x) < 1.6)) continue;
        P('smallprop', x * T, (TY + 4.65) * T, { sprite: ['ammocrate', 'shellbox2', 'greencrate', 'shells', 'backpack', 'helmet_ger'][(R() * 6) | 0] });
      }
      // command post behind the line
      P('crate', 22 * T, 30.6 * T, { sprite: 'ammocrate2' });
      P('mgnest', 34 * T, 31 * T, { sprite: 'mgnest2' });
      P('sandbag', 31 * T, 29.4 * T, { sprite: 'sandbag_h' });

      // wrecks and obstacle belts in no-man's land
      P('wreck', 19 * T, 13 * T, { sprite: 'panzer_wreck', rot: 0.5 });
      P('wreck', 38 * T, 7 * T, { sprite: 't34_burnt', rot: 2.8 });
      P('wreck', 52 * T, 16 * T, { sprite: 'panzer_wreck2', rot: -0.9 });
      P('wreck', 7 * T, 6 * T, { sprite: 't34_wreck', rot: 1.9 });
      for (let x = 2.5; x < MW - 2; x += 4.7) if (R() > 0.22 && Math.abs(x - this.roadX) > 3) P('wire', x * T, (TY - 3.4 + R() * 0.6) * T);
      for (let x = 4; x < MW - 2; x += 5.2) if (R() > 0.3 && Math.abs(x - this.roadX) > 3) P('wire', x * T, (TY - 9 + R() * 1.5) * T);
      for (let i = 0; i < 14; i++) P('hedgehog', (2 + R() * (MW - 4)) * T, (TY - 6.5 + R() * 2.5) * T, { random: true });

      // trees: scorched stragglers out front, woods behind the line
      let placed = 0, tries = 0;
      while (placed < 60 && tries++ < 3000) {
        const x = R() * MW, y = R() * MH;
        const forest = y > 40 || (y > 28 && (x < 2.5 || x > 57.5));
        if (!forest && R() > 0.07) continue;
        if (this.addProp(R() < 0.8 ? 'tree' : 'stump', x * T, y * T, { random: true })) placed++;
      }
      this.scatter('log', 7); this.scatter('crate', 6); this.scatter('rubble', 12);
      this.scatter('smallprop', 26); this.scatter('barrel', 4);
      this.scatter('ruinwall', 6); this.scatter('fencepit', 2); this.scatter('stump', 10);

      // shell craters, thickest in no-man's land
      const D = (sprite, x, y, rot, alpha) => this.decals.push({ sprite, x, y, rot: rot || 0, alpha: alpha || 1 });
      for (let i = 0; i < 60; i++) {
        const x = R() * this.pw, y = (i < 45 ? R() * (TY - 1) : R() * MH) * T;
        const g = this.groundAt((x / T) | 0, (y / T) | 0);
        if (g === G.FLOOR || g === G.FLOOR2 || this.wall[this.idx((x / T) | 0, (y / T) | 0)]) continue;
        if (g === G.COBBLE) D(R() < 0.5 ? 'cobblehole' : 'cobblehole2', x, y, 0, 0.95);
        else D(['crater1', 'crater2', 'crater3', 'crater4', 'crater5'][(R() * 5) | 0], x, y, R() * 6.28, 0.95);
      }
      D('dugout', 36 * T, 33 * T, 0, 1);
    }

    setG(x, y, g) { if (this.inb(x, y)) this.ground[this.idx(x, y)] = g; }
    reserve(x, y) { if (this.inb(x, y)) this.reserved[this.idx(x, y)] = 1; }

    building(x0, y0, x1, y1, doors, floor) {
      const R = this.R;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        this.setG(x, y, G[floor]); this.reserve(x, y);
        const edge = y === y0 || y === y0 + 1 || y === y1 || x === x0 || x === x1;
        if (edge) this.wall[this.idx(x, y)] = 1;
      }
      for (const [dx, dy] of doors) this.wall[this.idx(dx, dy)] = 0;
      // blast holes in the walls
      const holes = 1 + ((R() * 2) | 0);
      for (let i = 0; i < holes; i++) {
        if (R() < 0.5) {
          const x = x0 + 2 + ((R() * (x1 - x0 - 4)) | 0);
          const y = R() < 0.5 ? y1 : y0;
          for (let k = 0; k < 2; k++) {
            this.wall[this.idx(x + k, y)] = 0;
            if (y === y0) this.wall[this.idx(x + k, y0 + 1)] = 0;
          }
          this.addProp('rubble', (x + 1) * T, (y + (y === y0 ? 2.6 : 1.5)) * T, { force: true });
        } else {
          const y = y0 + 3 + ((R() * (y1 - y0 - 4)) | 0);
          const x = R() < 0.5 ? x0 : x1;
          this.wall[this.idx(x, y)] = 0;
          this.addProp('rubble', (x + 0.5 + (x === x0 ? 1.2 : -1.2)) * T, (y + 0.9) * T, { force: true });
        }
      }
      // furniture-ish clutter inside
      for (let i = 0; i < 3; i++) {
        const x = (x0 + 1.6 + R() * (x1 - x0 - 2.2)) * T, y = (y0 + 2.9 + R() * (y1 - y0 - 3.4)) * T;
        this.addProp(R() < 0.5 ? 'crate' : 'smallprop', x, y, { force: true });
      }
      if (R() < 0.7) this.addProp('rubble', (x0 + 2 + R() * (x1 - x0 - 3)) * T, (y0 + 3.5 + R() * (y1 - y0 - 4)) * T, { force: true });
    }

    scatter(type, count) {
      let n = 0, tries = 0;
      while (n < count && tries++ < 500) {
        if (this.addProp(type, this.R() * this.pw, this.R() * this.ph, { random: true })) n++;
      }
    }

    addProp(type, x, y, opt) {
      opt = opt || {};
      const def = PROPS[type];
      const R = this.R;
      const sprite = opt.sprite || def.sprites[(R() * def.sprites.length) | 0];
      const tx = (x / T) | 0, ty = (y / T) | 0;
      if (!this.inb(tx, ty)) return null;
      if (opt.random) {
        if (this.reserved[this.idx(tx, ty)] || this.isWall(tx, ty)) return null;
        // keep some spacing between random props
        for (const p of this.props) if (Math.abs(p.x - x) < 56 && Math.abs(p.y - y) < 40) return null;
      }
      const a = ATLAS[sprite];
      const p = { type, def, sprite, x, y, rot: opt.rot || 0, scale: def.scale || 1, flip: !def.rotated && R() < 0.5, alive: true };
      if (def.rotated) {
        // wrecks: collision box from rotated sprite, approximated as an axis-aligned box
        const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot));
        const w = a[2] * p.scale, h = a[3] * p.scale;
        const bw = (w * c + h * s) * 0.8, bh = (w * s + h * c) * 0.8;
        p.box = { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
      } else if (def.box) {
        const bw = Math.min(def.box[0], a[2] * 0.95), bh = def.box[1];
        p.box = { x: x - bw / 2, y: y - bh, w: bw, h: bh };
      }
      this.props.push(p);
      return p;
    }

    // ---------------- collision ----------------
    buildCollision() {
      this.blocked = new Uint8Array(MW * MH);
      this.tankBlocked = new Uint8Array(MW * MH);
      this.propGrid = [];
      for (let i = 0; i < MW * MH; i++) this.propGrid.push([]);
      for (let i = 0; i < MW * MH; i++) if (this.wall[i] === 1) this.blocked[i] = 1;
      for (const p of this.props) this.registerProp(p);
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        let b = 0;
        for (let dy = -1; dy <= 1 && !b; dy++) for (let dx = -1; dx <= 1; dx++)
          if (this.inb(x + dx, y + dy) && this.wall[this.idx(x + dx, y + dy)] === 1) { b = 1; break; }
        this.tankBlocked[this.idx(x, y)] = b;
      }
      for (const p of this.props) if (p.def.rotated && p.box) this.markTiles(p.box, this.tankBlocked, 0);
    }

    registerProp(p) {
      if (!p.box) return;
      const b = p.box;
      const x0 = Math.max(0, ((b.x) / T) | 0), x1 = Math.min(MW - 1, ((b.x + b.w) / T) | 0);
      const y0 = Math.max(0, ((b.y) / T) | 0), y1 = Math.min(MH - 1, ((b.y + b.h) / T) | 0);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.propGrid[this.idx(x, y)].push(p);
      if (!p.def.passable) this.markTiles(b, this.blocked, 6);
    }

    markTiles(b, arr, pad) {
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        const cx = x * T + T / 2, cy = y * T + T / 2;
        if (cx > b.x - pad && cx < b.x + b.w + pad && cy > b.y - pad && cy < b.y + b.h + pad) arr[this.idx(x, y)] = 1;
      }
    }

    removeProp(p) {
      p.alive = false; p.box = null;
      for (const list of this.propGrid) { const i = list.indexOf(p); if (i >= 0) list.splice(i, 1); }
      // rebuild infantry blocking grid from walls + remaining props
      this.blocked.fill(0);
      for (let i = 0; i < MW * MH; i++) if (this.wall[i] === 1) this.blocked[i] = 1;
      for (const q of this.props) if (q.alive && q.box && !q.def.passable) this.markTiles(q.box, this.blocked, 6);
    }

    propsNear(x, y, r) {
      const out = [];
      const x0 = Math.max(0, ((x - r) / T) | 0), x1 = Math.min(MW - 1, ((x + r) / T) | 0);
      const y0 = Math.max(0, ((y - r) / T) | 0), y1 = Math.min(MH - 1, ((y + r) / T) | 0);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
        for (const p of this.propGrid[this.idx(tx, ty)]) if (p.alive && out.indexOf(p) < 0) out.push(p);
      return out;
    }

    // push a circle out of walls and solid props. Returns movement slow factor.
    collide(e, r, ignoreProps) {
      let slow = 1;
      for (let pass = 0; pass < 2; pass++) {
        const tx0 = ((e.x - r) / T) | 0, tx1 = ((e.x + r) / T) | 0;
        const ty0 = ((e.y - r) / T) | 0, ty1 = ((e.y + r) / T) | 0;
        for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
          if (!this.isWall(tx, ty)) continue;
          this.pushOutBox(e, r, tx * T, ty * T, T, T);
        }
        if (!ignoreProps) {
          for (const p of this.propsNear(e.x, e.y, r + 4)) {
            if (!p.box) continue;
            if (p.def.passable) {
              const b = p.box;
              if (e.x > b.x && e.x < b.x + b.w && e.y > b.y - 6 && e.y < b.y + b.h + 6) slow = Math.min(slow, p.def.slow);
              continue;
            }
            this.pushOutBox(e, r, p.box.x, p.box.y, p.box.w, p.box.h);
          }
        }
      }
      e.x = Math.max(r, Math.min(this.pw - r, e.x));
      e.y = Math.max(r, Math.min(this.ph - r, e.y));
      if (this.isParapet((e.x / T) | 0, (e.y / T) | 0)) slow = Math.min(slow, 0.45); // clambering over the parapet
      return slow;
    }

    pushOutBox(e, r, bx, by, bw, bh) {
      const cx = Math.max(bx, Math.min(e.x, bx + bw)), cy = Math.max(by, Math.min(e.y, by + bh));
      let dx = e.x - cx, dy = e.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) return false;
      if (d2 > 0.0001) {
        const d = Math.sqrt(d2), k = (r - d) / d;
        e.x += dx * k; e.y += dy * k;
      } else {
        // centre inside the box: push along the shallowest axis
        const l = e.x - bx, rr = bx + bw - e.x, t = e.y - by, b = by + bh - e.y;
        const m = Math.min(l, rr, t, b);
        if (m === l) e.x = bx - r; else if (m === rr) e.x = bx + bw + r;
        else if (m === t) e.y = by - r; else e.y = by + bh + r;
      }
      return true;
    }

    // segment vs walls/cover; returns {x,y,t,prop} of first hit or null
    // ignoreLow: shooter is firing over low cover (sandbags, parapet) right in front of them.
    // ignoreParapet: this round clears the parapet anyway.
    raycast(x0, y0, x1, y1, ignoreLow, ignoreParapet) {
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
      if (len < 0.001) return null;
      let best = null;
      // walls: DDA
      let tx = (x0 / T) | 0, ty = (y0 / T) | 0;
      const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
      const tDX = Math.abs(T / dx), tDY = Math.abs(T / dy);
      let tMX = dx !== 0 ? ((dx > 0 ? (tx + 1) * T - x0 : x0 - tx * T) / Math.abs(dx)) : Infinity;
      let tMY = dy !== 0 ? ((dy > 0 ? (ty + 1) * T - y0 : y0 - ty * T) / Math.abs(dy)) : Infinity;
      let t = 0;
      for (let i = 0; i < 200 && t <= 1; i++) {
        if (this.isWall(tx, ty)) { best = { x: x0 + dx * t, y: y0 + dy * t, t, wall: true }; break; }
        if (!ignoreLow && !ignoreParapet && this.isParapet(tx, ty) && t > 0) { best = { x: x0 + dx * t, y: y0 + dy * t, t, wall: true, parapet: true }; break; }
        if (tMX < tMY) { t = tMX; tMX += tDX; tx += stepX; } else { t = tMY; tMY += tDY; ty += stepY; }
      }
      // props
      const minx = Math.min(x0, x1), maxx = Math.max(x0, x1), miny = Math.min(y0, y1), maxy = Math.max(y0, y1);
      const seen = new Set();
      const gx0 = Math.max(0, (minx / T) | 0), gx1 = Math.min(MW - 1, (maxx / T) | 0);
      const gy0 = Math.max(0, (miny / T) | 0), gy1 = Math.min(MH - 1, (maxy / T) | 0);
      if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) < 400) {
        for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
          for (const p of this.propGrid[this.idx(gx, gy)]) {
            if (seen.has(p) || !p.alive || !p.box || !p.def.cover) continue;
            seen.add(p);
            if (ignoreLow && p.def.low) continue;
            const ht = segBox(x0, y0, dx, dy, p.box);
            if (ht !== null && ht >= 0 && ht <= 1 && (!best || ht < best.t)) best = { x: x0 + dx * ht, y: y0 + dy * ht, t: ht, prop: p };
          }
        }
      }
      return best;
    }

    los(x0, y0, x1, y1, ignoreLow) { return this.raycast(x0, y0, x1, y1, ignoreLow) === null; }

    // ---------------- pathing: BFS distance field to a target ----------------
    flowField(tx, ty, blockedArr, out) {
      out.fill(65535);
      tx = Math.max(0, Math.min(MW - 1, tx)); ty = Math.max(0, Math.min(MH - 1, ty));
      const q = new Int32Array(MW * MH);
      let qh = 0, qt = 0;
      const start = this.idx(tx, ty);
      out[start] = 0; q[qt++] = start;
      while (qh < qt) {
        const i = q[qh++], x = i % MW, y = (i / MW) | 0, d = out[i] + 1;
        if (x > 0 && !blockedArr[i - 1] && out[i - 1] > d) { out[i - 1] = d; q[qt++] = i - 1; }
        if (x < MW - 1 && !blockedArr[i + 1] && out[i + 1] > d) { out[i + 1] = d; q[qt++] = i + 1; }
        if (y > 0 && !blockedArr[i - MW] && out[i - MW] > d) { out[i - MW] = d; q[qt++] = i - MW; }
        if (y < MH - 1 && !blockedArr[i + MW] && out[i + MW] > d) { out[i + MW] = d; q[qt++] = i + MW; }
      }
      return out;
    }

    // world-space waypoint that moves downhill on the field from (x,y)
    nextStep(field, blockedArr, x, y) {
      const tx = (x / T) | 0, ty = (y / T) | 0;
      if (!this.inb(tx, ty)) return { x: this.pw / 2, y: this.ph / 2 };
      let best = field[this.idx(tx, ty)], bx = tx, by = ty;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = tx + dx, ny = ty + dy;
        if (!this.inb(nx, ny)) continue;
        if (dx && dy && (blockedArr[this.idx(tx + dx, ty)] || blockedArr[this.idx(tx, ty + dy)])) continue;
        const v = field[this.idx(nx, ny)];
        if (v < best) { best = v; bx = nx; by = ny; }
      }
      return { x: bx * T + T / 2, y: by * T + T / 2, d: best };
    }

    // ---------------- rendering ----------------
    renderGround(img) {
      const c = document.createElement('canvas');
      c.width = this.pw; c.height = this.ph;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      // base fill
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) this.drawAuto(g, img, 'at_dirt', x, y, () => true);
      for (const layer of LAYER_ORDER) {
        const spr = GROUND_SPRITE[layer];
        const inLayer = (x, y) => {
          if (!this.inb(x, y)) return true;
          const v = this.ground[this.idx(x, y)];
          if (layer === G.DIRT2 || layer === G.GRASS || layer === G.MUD) return v === layer;
          return v === layer;
        };
        for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
          if (this.ground[this.idx(x, y)] !== layer) continue;
          this.drawAuto(g, img, spr, x, y, (dx, dy) => inLayer(x + dx, y + dy));
        }
      }
      // snow drifts: painted soft on a 1/3-scale canvas, posterised into crisp pixel-art bands
      const R = rng(77), S = 3;
      const sc = document.createElement('canvas');
      sc.width = Math.ceil(this.pw / S); sc.height = Math.ceil(this.ph / S);
      const sg = sc.getContext('2d');
      for (let i = 0; i < 130; i++) {
        const cx = R() * this.pw, cy = R() * this.ph;
        const gv = this.groundAt((cx / T) | 0, (cy / T) | 0);
        const indoor = gv === G.FLOOR || gv === G.FLOOR2;
        const big = (R() * 60 + 30) * (indoor ? 0.5 : 1);
        for (let k = 0; k < 7; k++) {
          const x = (cx + (R() - 0.5) * big * 1.8) / S, y = (cy + (R() - 0.5) * big) / S;
          const r = big * (0.3 + R() * 0.5) / S;
          const gr = sg.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          sg.fillStyle = gr; sg.beginPath(); sg.ellipse(x, y, r * 1.5, r, 0, 0, Math.PI * 2); sg.fill();
        }
      }
      const id = sg.getImageData(0, 0, sc.width, sc.height), px = id.data;
      for (let i = 0; i < px.length; i += 4) {
        const v = px[i + 3] / 255 + (R() - 0.5) * 0.12;
        const gx = ((i / 4) % sc.width) * S, gy = (((i / 4) / sc.width) | 0) * S;
        const gv = this.groundAt((gx / T) | 0, (gy / T) | 0);
        const k = gv === G.COBBLE ? 0.6 : (gv === G.FLOOR || gv === G.FLOOR2) ? 0.5 : 1;
        let r = 0, gg = 0, bb = 0, al = 0;
        if (v > 0.62) { r = 238; gg = 242; bb = 248; al = 235 * k; }
        else if (v > 0.42) { r = 214; gg = 222; bb = 232; al = 190 * k; }
        else if (v > 0.28) { r = 196; gg = 204; bb = 214; al = 95 * k; }
        px[i] = r; px[i + 1] = gg; px[i + 2] = bb; px[i + 3] = al;
      }
      // scattered frost specks
      for (let i = 0; i < 12000; i++) {
        const j = ((R() * sc.width) | 0) + ((R() * sc.height) | 0) * sc.width;
        if (px[j * 4 + 3] === 0) { px[j * 4] = 232; px[j * 4 + 1] = 238; px[j * 4 + 2] = 246; px[j * 4 + 3] = 70 + R() * 90; }
      }
      sg.putImageData(id, 0, 0);
      g.drawImage(sc, 0, 0, this.pw, this.ph);
      // scorch / crater decals
      for (const d of this.decals) {
        const a = ATLAS[d.sprite];
        g.save(); g.globalAlpha = d.alpha; g.translate(d.x, d.y); g.rotate(d.rot);
        g.drawImage(img, a[0], a[1], a[2], a[3], -a[2] / 2, -a[3] / 2, a[2], a[3]);
        g.restore();
      }
      // walls: top autotile + face strip on cells with open ground beneath
      const isW = (x, y) => this.isWall(x, y);
      const isFace = (x, y) => this.inb(x, y) && isW(x, y) && this.wstyle[this.idx(x, y)] === 0 && !isW(x, y + 1) && this.inb(x, y + 1);
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        // trench parapet: timber revetment facing into the trench
        if (this.isParapet(x, y) && !this.isParapet(x, y + 1)) {
          this.drawFace(g, img, 'wf_timber', x, y, (dx) => this.isParapet(x + dx, y) || !this.inb(x + dx, y));
          g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x * T, (y + 1) * T, T, 12);
          continue;
        }
        if (!isW(x, y)) continue;
        if (this.wstyle[this.idx(x, y)] === 1) {
          // earthwork: mud already drawn by the ground pass, add a little depth
          g.fillStyle = 'rgba(0,0,0,0.25)';
          if (!isW(x, y + 1)) g.fillRect(x * T, (y + 1) * T, T, 8);
          if (!isW(x + 1, y)) g.fillRect((x + 1) * T, y * T, 6, T);
          g.fillStyle = 'rgba(255,240,220,0.06)'; g.fillRect(x * T, y * T, T, 4);
          continue;
        }
        // drop shadow of the wall onto the floor
        g.fillStyle = 'rgba(0,0,0,0.28)';
        if (!isW(x, y + 1)) g.fillRect(x * T, (y + 1) * T, T, 10);
        if (!isW(x + 1, y)) g.fillRect((x + 1) * T, y * T + 8, 8, T);
        if (isFace(x, y)) this.drawFace(g, img, 'wf_brick', x, y, (dx) => isFace(x + dx, y));
        else this.drawAuto(g, img, 'wt_stone', x, y, (dx, dy) => isW(x + dx, y + dy) && !isFace(x + dx, y + dy) || !this.inb(x + dx, y + dy));
      }
      // flat props baked into the ground
      for (const p of this.props) if (!p.def.tall) drawProp(g, img, p);
      return c;
    }

    drawAuto(g, img, sprite, x, y, same) {
      const a = ATLAS[sprite];
      for (let q = 0; q < 4; q++) {
        const qx = q & 1, qy = q >> 1;
        const sx = qx ? 1 : -1, sy = qy ? 1 : -1;
        const h = same(sx, 0), v = same(0, sy), d = same(sx, sy);
        let cx, cy;
        if (h && v && d) { cx = qx ? 1 : 2; cy = qy ? 3 : 4; }
        else if (h && v) { cx = 2 + qx; cy = qy; }
        else if (!h && !v) { cx = qx ? 3 : 0; cy = qy ? 5 : 2; }
        else if (!h) { cx = qx ? 3 : 0; cy = qy ? 3 : 4; }
        else { cx = qx ? 1 : 2; cy = qy ? 5 : 2; }
        g.drawImage(img, a[0] + cx * 24, a[1] + cy * 24, 24, 24, x * T + qx * 24, y * T + qy * 24, 24, 24);
      }
    }

    drawFace(g, img, sprite, x, y, same) {
      const a = ATLAS[sprite];
      for (let q = 0; q < 4; q++) {
        const qx = q & 1, qy = q >> 1;
        const h = same(qx ? 1 : -1);
        const cx = qx ? (h ? 1 : 3) : (h ? 2 : 0);
        const cy = qy ? 3 : 0;
        g.drawImage(img, a[0] + cx * 24, a[1] + cy * 24, 24, 24, x * T + qx * 24, y * T + qy * 24, 24, 24);
      }
    }

    renderMinimap() {
      const s = 3, c = document.createElement('canvas');
      c.width = MW * s; c.height = MH * s;
      const g = c.getContext('2d');
      const col = ['#5b4630', '#6e5536', '#3f5a2c', '#4b3422', '#5a5a5a', '#7a5236', '#6a5a48'];
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        const wv = this.wall[this.idx(x, y)];
        g.fillStyle = wv === 2 ? '#b8a070' : wv === 1 ? (this.wstyle[this.idx(x, y)] ? '#3a2a1c' : '#c9b9a0') : col[this.ground[this.idx(x, y)]];
        g.fillRect(x * s, y * s, s, s);
      }
      return c;
    }
  }

  function segBox(x0, y0, dx, dy, b) {
    let tmin = 0, tmax = 1;
    if (Math.abs(dx) < 1e-9) { if (x0 < b.x || x0 > b.x + b.w) return null; }
    else {
      let t1 = (b.x - x0) / dx, t2 = (b.x + b.w - x0) / dx;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    if (Math.abs(dy) < 1e-9) { if (y0 < b.y || y0 > b.y + b.h) return null; }
    else {
      let t1 = (b.y - y0) / dy, t2 = (b.y + b.h - y0) / dy;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    return tmin;
  }

  function drawProp(g, img, p) {
    const a = ATLAS[p.sprite];
    const w = a[2] * p.scale, h = a[3] * p.scale;
    g.save();
    g.translate(p.x, p.y);
    if (p.def.rotated) {
      g.rotate(p.rot);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(-w / 2 + 5, -h / 2 + 6, w, h);
      g.drawImage(img, a[0], a[1], a[2], a[3], -w / 2, -h / 2, w, h);
    } else {
      if (p.def.tall) {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath(); g.ellipse(0, -2, w * 0.42, 6, 0, 0, Math.PI * 2); g.fill();
      }
      if (p.flip) g.scale(-1, 1);
      g.drawImage(img, a[0], a[1], a[2], a[3], -w / 2, p.def.tall ? -h : -h / 2, w, h);
    }
    g.restore();
  }

  window.GameMap = GameMap;
  window.drawProp = drawProp;
  window.TILE = T;
})();
