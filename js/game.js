// Eastern Front: Hold the Line, a top-down wave shooter.
(function () {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const T = TILE;

  const rand = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const store = {
    get(k) { try { return +(localStorage.getItem(k) || 0); } catch (e) { return 0; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

  // ------------------------------------------------------------------ assets
  const img = new Image();
  img.src = 'assets/atlas.png';

  // ------------------------------------------------------------------ input
  const keys = {};
  const mouse = { x: 0, y: 0, down: false, pressed: false, rpressed: false, wx: 0, wy: 0 };
  addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) onKeyPress(e.code);
    keys[e.code] = true;
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  canvas.addEventListener('mousedown', (e) => {
    SFX.init();
    if (e.button === 0) { mouse.down = true; mouse.pressed = true; }
    if (e.button === 2) mouse.rpressed = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { if (game && game.state === 'play') swapWeapon(); e.preventDefault(); }, { passive: false });
  addEventListener('blur', () => { mouse.down = false; for (const k in keys) keys[k] = false; if (game && game.state === 'play') game.state = 'pause'; });

  function onKeyPress(code) {
    SFX.init();
    if (!game) return;
    if (game.state === 'play') {
      if (code === 'KeyR') startReload(game.player);
      if (code === 'KeyQ' || code === 'Digit1' || code === 'Digit2') {
        const want = code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : 1 - game.player.slot;
        if (want !== game.player.slot) swapWeapon();
      }
      if (code === 'KeyE') tryPickup();
      if (code === 'KeyG') throwPlayerGrenade();
      if (code === 'Enter' && game.intermission > 0) game.intermission = 0.01;
      if (code === 'Escape' || code === 'KeyP') game.state = 'pause';
    } else if (game.state === 'pause') {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter') game.state = 'play';
    } else if (game.state === 'title') {
      if (code === 'Enter' || code === 'Space') startGame();
    } else if (game.state === 'dead') {
      if (code === 'Enter' || code === 'KeyR') startGame();
    }
    if (code === 'KeyM') SFX.toggleMute();
  }

  // ------------------------------------------------------------------ view
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }
  addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------------ enemy archetypes
  const ENEMY = {
    rifle:   { hp: 60,  speed: 70,  weapon: 'kar98k',      range: [240, 520], dmg: 30, burst: [1, 1], pause: [2.0, 3.0], err: 3.5, score: 100, label: 'Grenadier' },
    smg:     { hp: 65,  speed: 100, weapon: 'mp40',        range: [90, 240],  dmg: 8,  burst: [4, 7], pause: [0.9, 1.5], err: 6,   score: 120, label: 'MP 40 gunner' },
    smg2:    { hp: 65,  speed: 100, weapon: 'mp40Stock',   range: [100, 280], dmg: 8,  burst: [4, 8], pause: [0.9, 1.4], err: 5,   score: 120, label: 'MP 40 gunner' },
    assault: { hp: 85,  speed: 88,  weapon: 'stg44',       range: [150, 380], dmg: 12, burst: [3, 5], pause: [1.0, 1.6], err: 4,   score: 150, label: 'Sturmgewehr' },
    sniper:  { hp: 50,  speed: 62,  weapon: 'kar98kSniper', range: [420, 760], dmg: 48, burst: [1, 1], pause: [3.5, 4.5], err: 0.8, score: 200, label: 'Scharfschütze', laser: 1.3 },
    officer: { hp: 110, speed: 82,  weapon: 'luger',       range: [140, 320], dmg: 12, burst: [1, 1], pause: [0.7, 1.0], err: 4,   score: 250, label: 'Officer', officer: true },
  };

  // ------------------------------------------------------------------ game state
  let game = null;
  let map = null, groundCanvas = null, decalCanvas = null, decalCtx = null, minimap = null;
  const field = new Uint16Array(60 * 44), tankField = new Uint16Array(60 * 44);
  const snow = [];
  for (let i = 0; i < 220; i++) snow.push({ x: Math.random(), y: Math.random(), z: rand(0.4, 1.4), s: Math.random() * TAU });

  function buildWorld() {
    map = new GameMap(1941);
    groundCanvas = map.renderGround(img);
    decalCanvas = document.createElement('canvas');
    decalCanvas.width = map.pw; decalCanvas.height = map.ph;
    decalCtx = decalCanvas.getContext('2d');
    minimap = map.renderMinimap();
  }

  function newWeapon(id, full) {
    const d = WEAPONS[id];
    return { def: d, mag: d.mag, reserve: full === false ? Math.round(d.reserve * 0.4) : d.reserve };
  }

  function makeSoldier(team, x, y) {
    return {
      team, x, y, vx: 0, vy: 0, aim: 0, moveAng: 0, walk: 0, moving: false, r: 13,
      hp: 100, maxHp: 100, cool: 0, recoil: 0, reload: 0, flash: 0, hurt: 0, alive: true,
    };
  }

  function startGame() {
    if (!map) buildWorld();
    // reset map state that the previous run changed (crushed props, decals)
    if (game && game.dirtyMap) buildWorld();
    decalCtx.clearRect(0, 0, decalCanvas.width, decalCanvas.height);
    const p = makeSoldier('sov', (map.roadX + 0.5) * T, (map.roadY + 0.5) * T);
    p.weapons = [newWeapon('mosin'), newWeapon('tt33')];
    p.slot = 0; p.grenades = 3; p.stamina = 1; p.boltT = 0;
    game = {
      state: 'play', time: 0, player: p,
      enemies: [], bullets: [], grenades: [], particles: [], pickups: [], corpses: [], drops: [], texts: [],
      wave: 0, intermission: 4, queue: [], spawnT: 0, kills: 0, score: 0, shots: 0, hits: 0,
      cam: { x: p.x, y: p.y, shake: 0 }, fieldT: 0, banner: null, ambientT: 6, hitMarker: 0, dirtyMap: false,
      best: store.get('ef_best'),
    };
    banner('HOLD THE CROSSROADS', 'Not one step back!', 3.5);
  }

  function banner(title, sub, t) { game.banner = { title, sub, t: t || 3, max: t || 3 }; }
  function floatText(x, y, text, color) { game.texts.push({ x, y, text, color: color || '#fff', t: 1.2 }); }

  // ------------------------------------------------------------------ waves
  function composeWave(n) {
    const q = [];
    const count = 5 + n * 3;
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      let t = 'rifle';
      if (n >= 2 && r < 0.35) t = Math.random() < 0.5 ? 'smg' : 'smg2';
      if (n >= 3 && r > 0.75) t = 'assault';
      if (n >= 5 && r > 0.93) t = 'sniper';
      if (n === 1 && i > 4) t = 'smg';
      q.push(t);
    }
    if (n >= 4) q.splice(randi(0, q.length - 1), 0, 'officer');
    if (n >= 7) q.splice(randi(0, q.length - 1), 0, 'officer');
    if (n >= 4 && n % 2 === 0) for (let i = 0; i < Math.floor((n - 2) / 2); i++) q.splice(randi(Math.floor(q.length / 3), q.length), 0, 'tank');
    if (n === 3 || n === 5) q.push('tank');
    return q;
  }

  function startWave() {
    game.wave++;
    game.queue = composeWave(game.wave);
    game.spawnT = 1;
    const tanks = game.queue.filter((t) => t === 'tank').length;
    banner('WAVE ' + game.wave, tanks ? `${game.queue.length - tanks} infantry, ${tanks} Panzer${tanks > 1 ? 's' : ''} incoming` : `${game.queue.length} infantry incoming`, 3);
    SFX.play('wave');
  }

  function spawnPoint(isTank) {
    const p = game.player;
    const cands = [];
    if (isTank) {
      cands.push({ x: (map.roadX + 0.5) * T, y: T * 0.6 }, { x: map.pw - T * 0.6, y: (map.roadY + 0.5) * T },
        { x: T * 0.6, y: (map.roadY + 0.5) * T }, { x: (map.roadX + 0.5) * T, y: map.ph - T * 0.6 });
    } else {
      for (let i = 0; i < 40; i++) {
        const side = Math.random();
        let x, y;
        if (side < 0.45) { x = rand(2, map.w - 2) * T; y = T * 0.6; }
        else if (side < 0.7) { x = map.pw - T * 0.6; y = rand(2, map.h - 2) * T; }
        else if (side < 0.9) { x = T * 0.6; y = rand(2, map.h - 2) * T; }
        else { x = rand(2, map.w - 2) * T; y = map.ph - T * 0.6; }
        const tx = (x / T) | 0, ty = (y / T) | 0;
        if (map.blocked[map.idx(tx, ty)]) continue;
        cands.push({ x, y });
      }
    }
    const ok = cands.filter((c) => Math.hypot(c.x - p.x, c.y - p.y) > 650);
    return pick(ok.length ? ok : cands);
  }

  function spawnEnemy(type) {
    const sp = spawnPoint(type === 'tank');
    const scale = 1 + (game.wave - 1) * 0.06;
    if (type === 'tank') {
      const t = {
        kind: 'tank', team: 'ger', x: sp.x, y: sp.y, r: 30, angle: Math.atan2(map.ph / 2 - sp.y, map.pw / 2 - sp.x),
        hp: 1100 * (1 + (game.wave - 3) * 0.08), maxHp: 0, speed: 46, gunT: 3, mgT: 2, mgBurst: 0, alive: true, flash: 0, hurt: 0,
        sprite: pick(['panzer_grey', 'panzer_camo', 'panzer_green']), engineT: 0, smokeT: 0, track: 0,
      };
      t.maxHp = t.hp;
      game.enemies.push(t);
      floatText(sp.x, sp.y, 'PANZER!', '#ff6040');
      return;
    }
    const A = ENEMY[type];
    const e = makeSoldier('ger', sp.x, sp.y);
    Object.assign(e, {
      kind: type, A, hp: A.hp * scale, maxHp: A.hp * scale, weapon: newWeapon(A.weapon), speed: A.speed * rand(0.9, 1.1),
      prefer: rand(A.range[0], A.range[1]), burst: 0, fireT: rand(0.8, 1.8), strafe: Math.random() < 0.5 ? 1 : -1,
      strafeT: rand(1, 3), nadeT: rand(6, 14), aimT: 0, seen: 0, stuckT: 0, lastX: sp.x, lastY: sp.y,
    });
    e.aim = Math.atan2(game.player.y - e.y, game.player.x - e.x);
    game.enemies.push(e);
  }

  function updateWaves(dt) {
    if (game.intermission > 0) {
      game.intermission -= dt;
      if (game.intermission <= 0) startWave();
      return;
    }
    if (game.queue.length) {
      game.spawnT -= dt;
      const alive = game.enemies.filter((e) => e.alive).length;
      if (game.spawnT <= 0 && alive < 7 + game.wave * 1.5) {
        spawnEnemy(game.queue.shift());
        game.spawnT = rand(0.6, 1.6) / (1 + game.wave * 0.05);
      }
    } else if (!game.enemies.some((e) => e.alive)) {
      game.intermission = 14;
      game.score += 500 * game.wave;
      banner('WAVE ' + game.wave + ' REPELLED', 'Supplies inbound. [Enter] to call the next wave early', 4);
      supplyDrop();
      const p = game.player;
      p.hp = Math.min(p.maxHp, p.hp + 20);
    }
  }

  function supplyDrop() {
    const p = game.player;
    let x = p.x, y = p.y;
    for (let i = 0; i < 30; i++) {
      const a = rand(0, TAU), r = rand(110, 220);
      x = clamp(p.x + Math.cos(a) * r, 80, map.pw - 80); y = clamp(p.y + Math.sin(a) * r, 80, map.ph - 80);
      if (!map.blocked[map.idx((x / T) | 0, (y / T) | 0)]) break;
    }
    game.drops.push({ x, y, t: 2.6, max: 2.6 });
    SFX.play('whistle', 0.6);
  }

  function landDrop(d) {
    dust(d.x, d.y, 18);
    SFX.play('clank', 1);
    const pool = SUPPLY_POOL.filter((id) => !game.player.weapons.some((w) => w.def.id === id));
    const wid = pick(pool.length ? pool : SUPPLY_POOL);
    game.pickups.push({ type: 'weapon', x: d.x, y: d.y, w: newWeapon(wid), t: 60, crate: true });
    game.pickups.push({ type: 'ammo', x: d.x + 34, y: d.y + 10, t: 60 });
    game.pickups.push({ type: 'medkit', x: d.x - 32, y: d.y + 8, t: 60 });
    game.pickups.push({ type: 'grenades', x: d.x + 4, y: d.y + 36, t: 60 });
    floatText(d.x, d.y - 30, 'Lend-Lease: ' + WEAPONS[wid].name, '#ffe08a');
  }

  // ------------------------------------------------------------------ weapons
  function curWeapon(p) { return p.weapons[p.slot]; }

  function swapWeapon() {
    const p = game.player;
    if (!p.weapons[1 - p.slot]) return;
    p.slot = 1 - p.slot; p.reload = 0; p.cool = Math.max(p.cool, 0.25); p.boltT = 0;
    SFX.play('reload', 0.5);
  }

  function startReload(s) {
    const w = s === game.player ? curWeapon(s) : s.weapon;
    if (!w || s.reload > 0 || w.mag >= w.def.mag || w.reserve <= 0) return;
    s.reload = w.def.reload;
    if (s === game.player) SFX.play('reload');
  }

  function finishReload(s, w) {
    const need = w.def.mag - w.mag, take = Math.min(need, w.reserve);
    w.mag += take; w.reserve -= take;
    if (s === game.player) SFX.play('reloadDone');
  }

  // geometry of the gun in a soldier's hands
  const GUN_SCALE = 0.8;
  function muzzle(s, w) {
    const a = ATLAS[w.def.sprite];
    const len = a[2] * GUN_SCALE - 4 - (s.recoil || 0);
    const c = Math.cos(s.aim), sn = Math.sin(s.aim);
    const side = 4;
    return { x: s.x + c * len - sn * side, y: s.y + sn * len + c * side };
  }

  function fire(s, w, opts) {
    const d = w.def;
    const isP = s === game.player;
    const m = muzzle(s, w);
    // don't shoot from inside a wall
    const blocked = map.raycast(s.x, s.y, m.x, m.y, true);
    const ox = blocked ? s.x : m.x, oy = blocked ? s.y : m.y;
    const spread = (isP ? d.spread * (s.moving ? 1.6 : 1) : d.spread + opts.err) * Math.PI / 180;
    const a = s.aim + gauss() * spread;
    const speed = isP ? d.speed : d.speed * 0.62;
    game.bullets.push({
      x: ox, y: oy, ox, oy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, team: s.team,
      dmg: isP ? d.dmg : opts.dmg, range: d.range * (isP ? 1 : 1.1), traveled: 0, pierce: isP ? (d.pierce || 0) : 0,
      hit: [], big: d.sound === 'rifle', owner: s, wdef: d,
    });
    w.mag--;
    s.cool = 60 / d.rpm;
    s.recoil = d.sound === 'rifle' ? 7 : 3.5;
    s.flash = 0.06;
    // shell casing
    const c = Math.cos(s.aim), sn = Math.sin(s.aim);
    game.particles.push({ type: 'casing', x: s.x + c * 10, y: s.y + sn * 10, vx: -sn * rand(60, 120) + rand(-20, 20), vy: c * rand(60, 120) + rand(-20, 20), life: 1.6, max: 1.6, rot: rand(0, TAU), vr: rand(-15, 15) });
    smokePuff(m.x, m.y, d.sound === 'rifle' ? 3 : 1, 0.35);
    playAt(d.sound, s.x, s.y);
    if (isP) {
      game.shots++;
      game.cam.shake = Math.max(game.cam.shake, d.sound === 'rifle' ? 5 : 2.2);
      if (d.bolt && w.mag > 0) { s.boltT = 0.55; setTimeout(() => SFX.play('bolt', 0.8), 260); }
    }
  }

  function playAt(name, x, y, boost) {
    const p = game.player;
    const d = Math.hypot(x - p.x, y - p.y);
    const v = clamp(1 - d / 1600, 0, 1) * (boost || 1);
    SFX.play(name, v * v, clamp((x - p.x) / 700, -0.8, 0.8));
  }

  // ------------------------------------------------------------------ player
  function updatePlayer(dt) {
    const p = game.player;
    let mx = 0, my = 0;
    if (keys.KeyW || keys.ArrowUp) my -= 1;
    if (keys.KeyS || keys.ArrowDown) my += 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
    const len = Math.hypot(mx, my);
    const w = curWeapon(p);
    let sprint = (keys.ShiftLeft || keys.ShiftRight) && len > 0 && p.stamina > 0.05 && !mouse.down;
    if (sprint) p.stamina = Math.max(0, p.stamina - dt * 0.35); else p.stamina = Math.min(1, p.stamina + dt * 0.22);
    let speed = sprint ? 225 : 150;
    if (w.def.scope && !sprint) speed *= 0.85;
    if (len > 0) { mx /= len; my /= len; p.moveAng = Math.atan2(my, mx); }
    p.vx += (mx * speed - p.vx) * Math.min(1, dt * 14);
    p.vy += (my * speed - p.vy) * Math.min(1, dt * 14);
    p.slowF = p.slowF || 1;
    p.x += p.vx * dt * p.slowF; p.y += p.vy * dt * p.slowF;
    p.slowF = map.collide(p, p.r);
    p.moving = len > 0;
    if (p.moving) p.walk += dt * (sprint ? 14 : 10);
    p.aim = Math.atan2(mouse.wy - p.y, mouse.wx - p.x);

    p.cool -= dt; p.recoil = Math.max(0, p.recoil - dt * 40); p.flash -= dt; p.hurt -= dt; p.boltT -= dt;
    if (p.reload > 0) {
      p.reload -= dt;
      if (p.reload <= 0) { p.reload = 0; finishReload(p, w); }
    }
    const trigger = w.def.auto ? mouse.down : mouse.pressed;
    if (trigger && p.cool <= 0 && p.reload <= 0 && !sprint) {
      if (w.mag > 0) fire(p, w, {});
      else if (w.reserve > 0) startReload(p);
      else if (mouse.pressed) { SFX.play('empty'); if (p.weapons[1 - p.slot] && (p.weapons[1 - p.slot].mag + p.weapons[1 - p.slot].reserve) > 0) swapWeapon(); }
    }
    if (mouse.rpressed) throwPlayerGrenade();
    // auto-collect consumables
    for (const k of game.pickups) {
      if (k.type === 'weapon' || k.dead) continue;
      if (Math.hypot(k.x - p.x, k.y - p.y) < 30) collect(k);
    }
  }

  function collect(k) {
    const p = game.player;
    if (k.type === 'ammo') {
      for (const w of p.weapons) if (w) w.reserve = Math.min(w.def.reserve * 1.5, w.reserve + Math.ceil(w.def.reserve * 0.5));
      floatText(k.x, k.y, '+AMMO', '#e8d27a');
    } else if (k.type === 'medkit') {
      if (p.hp >= p.maxHp) return;
      p.hp = Math.min(p.maxHp, p.hp + 40);
      floatText(k.x, k.y, '+40 HP', '#7cff8a');
    } else if (k.type === 'grenades') {
      if (p.grenades >= 6) return;
      p.grenades = Math.min(6, p.grenades + 2);
      floatText(k.x, k.y, '+2 GRENADES', '#b4d47a');
    }
    k.dead = true;
    SFX.play('pickup');
  }

  function nearestWeaponPickup() {
    const p = game.player;
    let best = null, bd = 56;
    for (const k of game.pickups) {
      if (k.type !== 'weapon' || k.dead) continue;
      const d = Math.hypot(k.x - p.x, k.y - p.y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  function tryPickup() {
    const p = game.player, k = nearestWeaponPickup();
    if (!k) return;
    const slotIdx = k.w.def.slot === 'side' ? 1 : 0;
    const cur = p.weapons[slotIdx];
    if (cur && cur.def.id === k.w.def.id) {
      cur.reserve = Math.min(cur.def.reserve * 1.5, cur.reserve + k.w.mag + k.w.reserve);
      k.dead = true;
      floatText(k.x, k.y, '+AMMO', '#e8d27a');
    } else {
      if (cur) game.pickups.push({ type: 'weapon', x: p.x + rand(-8, 8), y: p.y + rand(-8, 8), w: cur, t: 60 });
      p.weapons[slotIdx] = k.w; k.dead = true;
      p.slot = slotIdx; p.reload = 0; p.cool = 0.3;
      floatText(p.x, p.y - 30, k.w.def.name, '#ffe08a');
    }
    SFX.play('pickup');
  }

  function throwPlayerGrenade() {
    const p = game.player;
    if (p.grenades <= 0 || (p.nadeCd || 0) > game.time) return;
    p.grenades--; p.nadeCd = game.time + 0.7;
    const d = Math.min(380, Math.hypot(mouse.wx - p.x, mouse.wy - p.y));
    throwGrenade(p, p.x + Math.cos(p.aim) * d, p.y + Math.sin(p.aim) * d, 'rgd');
    SFX.play('throw');
  }

  function throwGrenade(s, tx, ty, kind) {
    const d = Math.hypot(tx - s.x, ty - s.y);
    const flight = clamp(d / 420, 0.35, 0.95);
    game.grenades.push({ x: s.x, y: s.y, vx: (tx - s.x) / flight, vy: (ty - s.y) / flight, z: 0, vz: 260 * flight, fuse: kind === 'stick' ? 2.1 : 1.7, team: s.team, kind, rot: 0, landed: false });
  }

  // ------------------------------------------------------------------ enemies
  function updateEnemies(dt) {
    const p = game.player;
    game.fieldT -= dt;
    if (game.fieldT <= 0) {
      game.fieldT = 0.3;
      map.flowField((p.x / T) | 0, (p.y / T) | 0, map.blocked, field);
      map.flowField((p.x / T) | 0, (p.y / T) | 0, map.tankBlocked, tankField);
    }
    const officers = game.enemies.filter((e) => e.alive && e.A && e.A.officer);
    for (const e of game.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'tank') { updateTank(e, dt); continue; }
      updateInfantry(e, dt, officers);
    }
    // separation
    const list = game.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]; if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.01) {
          const d = Math.sqrt(d2), push = (rr - d) / 2, nx = dx / d, ny = dy / d;
          const wa = a.kind === 'tank' ? 0.1 : 1, wb = b.kind === 'tank' ? 0.1 : 1;
          a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * wb; b.y += ny * push * wb;
        }
      }
      // enemies vs player
      const dx = p.x - a.x, dy = p.y - a.y, rr = a.r + p.r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) {
        const d = Math.sqrt(d2), push = rr - d;
        if (a.kind === 'tank') { p.x += dx / d * push; p.y += dy / d * push; if (a.speedNow > 15) damagePlayer(dt * 60, a); }
        else { a.x -= dx / d * push * 0.6; a.y -= dy / d * push * 0.6; p.x += dx / d * push * 0.4; p.y += dy / d * push * 0.4; }
      }
    }
  }

  function updateInfantry(e, dt, officers) {
    const p = game.player, A = e.A, w = e.weapon;
    const d = dist(e, p);
    e.cool -= dt; e.recoil = Math.max(0, e.recoil - dt * 40); e.flash -= dt; e.hurt -= dt;
    e.seenT = (e.seenT || 0) - dt;
    if (e.seenT <= 0) { e.seenT = 0.2 + Math.random() * 0.1; e.canSee = d < 900 && map.los(e.x, e.y, p.x, p.y, true); }
    const inspired = officers.some((o) => o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 260);
    const rate = inspired ? 1.35 : 1;

    // movement
    let tx = 0, ty = 0;
    if (e.canSee && d < e.prefer) {
      // engage: strafe around, back off if too close
      e.strafeT -= dt;
      if (e.strafeT <= 0) { e.strafe *= -1; e.strafeT = rand(1.2, 3); }
      const a = Math.atan2(p.y - e.y, p.x - e.x);
      tx = -Math.sin(a) * e.strafe * 0.55; ty = Math.cos(a) * e.strafe * 0.55;
      if (d < e.prefer * 0.55) { tx -= Math.cos(a) * 0.8; ty -= Math.sin(a) * 0.8; }
      if (A.laser && e.aimT > 0) { tx = 0; ty = 0; }
    } else {
      const s = map.nextStep(field, map.blocked, e.x, e.y);
      let gx = s.x, gy = s.y;
      if (e.canSee && d < 900) { gx = p.x; gy = p.y; }
      const a = Math.atan2(gy - e.y, gx - e.x);
      tx = Math.cos(a); ty = Math.sin(a);
    }
    // unstick: if a moving soldier hasn't covered ground in a while, sidestep for a moment
    e.stuckT += dt;
    if (e.stuckT > 1.2) {
      if (Math.hypot(e.x - e.lastX, e.y - e.lastY) < 10 && !(e.canSee && d < e.prefer)) e.dodgeT = 0.7;
      e.stuckT = 0; e.lastX = e.x; e.lastY = e.y;
    }
    if (e.dodgeT > 0) { e.dodgeT -= dt; const a = Math.atan2(ty, tx) + 1.57 * e.strafe; tx = Math.cos(a); ty = Math.sin(a); }
    const tl = Math.hypot(tx, ty);
    const sp = e.speed * (inspired ? 1.12 : 1);
    if (tl > 0.01) {
      e.vx += (tx / tl * sp * Math.min(1, tl) - e.vx) * Math.min(1, dt * 6);
      e.vy += (ty / tl * sp * Math.min(1, tl) - e.vy) * Math.min(1, dt * 6);
      e.moveAng = Math.atan2(e.vy, e.vx);
    } else { e.vx *= 0.8; e.vy *= 0.8; }
    e.slowF = e.slowF || 1;
    e.x += e.vx * dt * e.slowF; e.y += e.vy * dt * e.slowF;
    e.slowF = map.collide(e, e.r);
    const spd = Math.hypot(e.vx, e.vy);
    e.moving = spd > 15;
    if (e.moving) e.walk += dt * spd / 14;

    // aim
    const want = Math.atan2(p.y + p.vy * 0.15 - e.y, p.x + p.vx * 0.15 - e.x);
    const turn = (e.canSee ? 5 : 3) * dt;
    const da = angDiff(e.aim, e.canSee ? want : e.moveAng);
    e.aim += clamp(da, -turn, turn);

    // reload
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { w.mag = w.def.mag; } return; }
    if (w.mag <= 0) { e.reload = w.def.reload * 1.2; return; }

    // shooting
    e.fireT -= dt * rate;
    if (e.canSee && d < A.range[1] * 1.25 && Math.abs(angDiff(e.aim, want)) < 0.25) {
      if (A.laser) {
        if (e.fireT <= 0 && e.aimT <= 0) { e.aimT = A.laser; }
        if (e.aimT > 0) {
          e.aimT -= dt;
          if (e.aimT <= 0) { fire(e, w, { err: A.err, dmg: A.dmg }); e.fireT = rand(A.pause[0], A.pause[1]); }
        }
      } else if (e.fireT <= 0 && e.burst <= 0) {
        e.burst = randi(A.burst[0], A.burst[1]);
      }
      if (e.burst > 0 && e.cool <= 0) {
        fire(e, w, { err: A.err + (p.moving ? 2 : 0), dmg: A.dmg });
        e.burst--;
        if (e.burst <= 0) e.fireT = rand(A.pause[0], A.pause[1]);
      }
    } else {
      e.burst = 0;
      if (A.laser) e.aimT = 0;
    }

    // stick grenades
    e.nadeT -= dt;
    if (game.wave >= 3 && e.nadeT <= 0 && e.canSee && d > 140 && d < 400 && (e.kind === 'rifle' || e.kind === 'assault' || e.kind === 'officer')) {
      e.nadeT = rand(10, 18);
      throwGrenade(e, p.x + rand(-40, 40), p.y + rand(-40, 40), 'stick');
      playAt('throw', e.x, e.y);
    }
  }

  function updateTank(t, dt) {
    const p = game.player;
    const d = dist(t, p);
    t.flash -= dt; t.hurt -= dt;
    t.seenT = (t.seenT || 0) - dt;
    if (t.seenT <= 0) { t.seenT = 0.25; t.canSee = d < 1000 && map.los(t.x, t.y, p.x, p.y, true); }
    let targetAng, move = true;
    if (t.canSee && d < 430) {
      targetAng = Math.atan2(p.y - t.y, p.x - t.x); move = d > 260;
    } else {
      const s = map.nextStep(tankField, map.tankBlocked, t.x, t.y);
      targetAng = Math.atan2(s.y - t.y, s.x - t.x);
      if (t.canSee && d < 650) targetAng = Math.atan2(p.y - t.y, p.x - t.x);
    }
    const da = angDiff(t.angle, targetAng);
    t.angle += clamp(da, -1.1 * dt, 1.1 * dt);
    const sp = move && Math.abs(da) < 0.9 ? t.speed : 0;
    t.speedNow = sp;
    t.x += Math.cos(t.angle) * sp * dt; t.y += Math.sin(t.angle) * sp * dt;
    map.collide(t, t.r * 0.8, true);
    if (sp > 0) {
      t.track += sp * dt;
      if (t.track > 18) {
        t.track = 0;
        // track marks on the ground
        decalCtx.save(); decalCtx.translate(t.x, t.y); decalCtx.rotate(t.angle);
        decalCtx.fillStyle = 'rgba(40,28,18,0.16)';
        decalCtx.fillRect(-30, -24, 8, 9); decalCtx.fillRect(-30, 15, 8, 9);
        decalCtx.restore();
      }
      // crush light obstacles
      for (const pr of map.propsNear(t.x, t.y, 40)) {
        if (!pr.def.crush || !pr.box) continue;
        const b = pr.box;
        if (t.x + 34 > b.x && t.x - 34 < b.x + b.w && t.y + 34 > b.y && t.y - 34 < b.y + b.h) {
          map.removeProp(pr); game.dirtyMap = true;
          dust(pr.x, pr.y - 10, 10); playAt('clank', pr.x, pr.y);
        }
      }
    }
    t.engineT -= dt;
    if (t.engineT <= 0) { t.engineT = 0.45; playAt('engine', t.x, t.y, 0.8); }
    t.smokeT -= dt;
    if (t.smokeT <= 0) {
      t.smokeT = t.hp < t.maxHp * 0.4 ? 0.08 : 0.35;
      const bx = t.x - Math.cos(t.angle) * 40, by = t.y - Math.sin(t.angle) * 40;
      game.particles.push({ type: 'smoke', x: bx, y: by, vx: rand(-10, 10), vy: rand(-30, -15), life: 1.6, max: 1.6, size: rand(6, 10), grow: 14, c: t.hp < t.maxHp * 0.4 ? 30 : 90 });
    }
    // main gun
    t.gunT -= dt;
    const facing = Math.abs(angDiff(t.angle, Math.atan2(p.y - t.y, p.x - t.x))) < 0.2;
    if (t.canSee && facing && t.gunT <= 0 && d < 750) {
      t.gunT = rand(3.2, 4.4);
      const mx = t.x + Math.cos(t.angle) * 58, my = t.y + Math.sin(t.angle) * 58;
      const a = t.angle + gauss() * 0.04;
      game.bullets.push({ x: mx, y: my, ox: mx, oy: my, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, team: 'ger', dmg: 0, shell: true, range: Math.min(d + 60, 800), traveled: 0, pierce: 0, hit: [], owner: t });
      t.flash = 0.12;
      smokePuff(mx, my, 6, 1);
      playAt('tankgun', t.x, t.y, 1.2);
      game.cam.shake = Math.max(game.cam.shake, 6);
    }
    // hull machine gun
    t.mgT -= dt;
    if (t.canSee && d < 520 && t.mgT <= 0) {
      if (t.mgBurst <= 0) t.mgBurst = randi(5, 9);
      t.mgT = 0.09; t.mgBurst--;
      if (t.mgBurst <= 0) t.mgT = rand(1.2, 2);
      const a = Math.atan2(p.y - t.y, p.x - t.x) + gauss() * 0.09;
      const mx = t.x + Math.cos(t.angle) * 36 + Math.cos(t.angle + 1.57) * 10, my = t.y + Math.sin(t.angle) * 36 + Math.sin(t.angle + 1.57) * 10;
      game.bullets.push({ x: mx, y: my, ox: mx, oy: my, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, team: 'ger', dmg: 7, range: 640, traveled: 0, pierce: 0, hit: [], owner: t });
      playAt('smg', t.x, t.y, 0.8);
    }
  }

  // ------------------------------------------------------------------ damage
  function damagePlayer(amount, src) {
    const p = game.player;
    if (!p.alive || amount <= 0) return;
    p.hp -= amount; p.hurt = 0.3;
    game.cam.shake = Math.max(game.cam.shake, 4 + amount * 0.15);
    if (amount > 3) SFX.play('hurt', Math.min(1, 0.4 + amount / 40));
    bloodSplat(p.x, p.y, 3);
    if (p.hp <= 0) {
      p.alive = false; p.hp = 0;
      game.corpses.push({ x: p.x, y: p.y, aim: p.aim, team: 'sov', t: 0 });
      bloodPool(p.x, p.y, 1.3);
      game.state = 'dead'; game.deadT = 0;
      if (game.score > game.best) { game.best = game.score; store.set('ef_best', game.score); }
    }
  }

  function damageEnemy(e, amount, dirX, dirY, isExplosion) {
    if (!e.alive) return;
    if (e.kind === 'tank') {
      e.hp -= amount; e.hurt = 0.1;
      if (e.hp <= 0) killTank(e);
      return;
    }
    e.hp -= amount; e.hurt = 0.15;
    e.x += dirX * 4; e.y += dirY * 4;
    bloodSplat(e.x, e.y, isExplosion ? 6 : 3, dirX, dirY);
    if (e.hp <= 0) {
      e.alive = false;
      game.kills++; game.score += e.A.score;
      floatText(e.x, e.y - 20, '+' + e.A.score, '#ffd36a');
      game.corpses.push({ x: e.x, y: e.y, aim: Math.atan2(dirY, dirX), team: 'ger', t: 0, officer: e.A.officer });
      bloodPool(e.x + dirX * 10, e.y + dirY * 10, 1);
      const r = Math.random();
      if (r < 0.22) game.pickups.push({ type: 'weapon', x: e.x + rand(-10, 10), y: e.y + rand(-10, 10), w: { def: e.weapon.def, mag: e.weapon.def.mag, reserve: Math.round(e.weapon.def.reserve * 0.35) }, t: 40 });
      else if (r < 0.5) game.pickups.push({ type: 'ammo', x: e.x, y: e.y, t: 30 });
      else if (r < 0.56) game.pickups.push({ type: 'medkit', x: e.x, y: e.y, t: 30 });
      else if (r < 0.62) game.pickups.push({ type: 'grenades', x: e.x, y: e.y, t: 30 });
      if (e.A.officer) game.pickups.push({ type: 'medkit', x: e.x + 18, y: e.y, t: 30 });
    }
  }

  function killTank(t) {
    t.alive = false;
    game.kills++; game.score += 1000;
    floatText(t.x, t.y - 40, 'PANZER DESTROYED +1000', '#ff9a4a');
    explode(t.x, t.y, 'tank', 120, 0);
    const wreck = map.addProp('wreck', t.x, t.y, { sprite: pick(['panzer_wreck', 'panzer_wreck2']), rot: t.angle + Math.PI / 2 });
    if (wreck) { map.registerProp(wreck); game.dirtyMap = true; wreck.burn = 25; }
    game.pickups.push({ type: 'ammo', x: t.x + 50, y: t.y, t: 40 }, { type: 'grenades', x: t.x - 50, y: t.y, t: 40 });
  }

  function explode(x, y, team, radius, dmg) {
    const p = game.player;
    playAt('explosion', x, y, 1.3);
    game.cam.shake = Math.max(game.cam.shake, clamp(26 - dist({ x, y }, p) / 40, 4, 22));
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), s = rand(40, 260);
      game.particles.push({ type: 'fire', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.55), max: 0.55, size: rand(8, 18) * radius / 90 });
    }
    for (let i = 0; i < 16; i++) {
      const a = rand(0, TAU), s = rand(10, 80);
      game.particles.push({ type: 'smoke', x: x + rand(-20, 20), y: y + rand(-20, 20), vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: rand(1.5, 3), max: 3, size: rand(10, 20), grow: 22, c: randi(40, 80) });
    }
    for (let i = 0; i < 14; i++) {
      const a = rand(0, TAU), s = rand(150, 420);
      game.particles.push({ type: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.4, 0.8), max: 0.8, rot: rand(0, TAU), vr: rand(-20, 20) });
    }
    game.particles.push({ type: 'flash', x, y, life: 0.12, max: 0.12, size: radius * 1.6 });
    // scorch
    const g = decalCtx.createRadialGradient(x, y, 4, x, y, radius * 0.6);
    g.addColorStop(0, 'rgba(15,10,8,0.42)'); g.addColorStop(0.6, 'rgba(25,18,12,0.2)'); g.addColorStop(1, 'rgba(25,18,12,0)');
    decalCtx.fillStyle = g; decalCtx.beginPath(); decalCtx.arc(x, y, radius * 0.6, 0, TAU); decalCtx.fill();
    for (let i = 0; i < 10; i++) { decalCtx.fillStyle = 'rgba(20,14,10,0.35)'; const a = rand(0, TAU), r = rand(radius * 0.3, radius * 0.75); decalCtx.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, rand(2, 5), rand(2, 5)); }
    if (!dmg) return;
    // damage
    const hitTest = (tx, ty) => map.los(x, y, tx, ty, true);
    for (const e of game.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      const r = radius + e.r;
      if (d < r && hitTest(e.x, e.y)) {
        const f = 1 - d / r;
        const dd = (e.kind === 'tank' ? dmg * 3.2 : dmg) * (0.35 + 0.65 * f);
        damageEnemy(e, team === 'ger' && e.kind !== 'tank' ? dd * 0.5 : dd, (e.x - x) / (d || 1), (e.y - y) / (d || 1), true);
      }
    }
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < radius + p.r && hitTest(p.x, p.y)) {
      const f = 1 - d / (radius + p.r);
      damagePlayer((team === 'sov' ? 0.5 : 1) * dmg * 0.75 * (0.3 + 0.7 * f), null);
    }
  }

  // ------------------------------------------------------------------ projectiles
  function updateBullets(dt) {
    const p = game.player;
    for (const b of game.bullets) {
      if (b.dead) continue;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      const step = Math.hypot(nx - b.x, ny - b.y);
      // world collision
      const hit = map.raycast(b.x, b.y, nx, ny, b.traveled < 90);
      let tHit = hit ? hit.t : 1;
      // target collision
      let target = null;
      const dx = nx - b.x, dy = ny - b.y;
      const cands = b.team === 'sov' ? game.enemies : [p];
      for (const e of cands) {
        if (!e.alive || b.hit.includes(e)) continue;
        const r = e.kind === 'tank' ? 34 : e.r + 2;
        const fx = b.x - e.x, fy = b.y - e.y;
        const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - r * r;
        const disc = B * B - 4 * A * C;
        if (disc < 0) continue;
        const t = (-B - Math.sqrt(disc)) / (2 * A);
        if (t >= 0 && t <= tHit) { tHit = t; target = e; }
        else if (C < 0) { tHit = 0; target = e; }
      }
      const hx = b.x + dx * tHit, hy = b.y + dy * tHit;
      b.px = b.x; b.py = b.y;
      if (target) {
        b.hit.push(target);
        if (b.shell) { b.dead = true; b.x = hx; b.y = hy; explode(hx, hy, 'ger', 85, 65); continue; }
        const len = Math.hypot(b.vx, b.vy);
        if (b.team === 'sov') {
          let dmg = b.dmg;
          if (target.kind === 'tank') {
            dmg *= b.wdef.sound === 'rifle' ? 0.32 : 0.1;
            sparks(hx, hy, 4); playAt('ricochet', hx, hy);
          } else playAt('hit', hx, hy);
          damageEnemy(target, dmg, b.vx / len, b.vy / len);
          game.hits++; game.hitMarker = 0.15;
          if (b.pierce > 0 && target.kind !== 'tank') { b.pierce--; b.dmg *= 0.7; b.x = hx + b.vx / len * 2; b.y = hy + b.vy / len * 2; continue; }
        } else {
          damagePlayer(b.dmg, b.owner);
        }
        b.dead = true; b.x = hx; b.y = hy;
        continue;
      }
      if (hit) {
        b.dead = true; b.x = hit.x; b.y = hit.y;
        if (b.shell) { explode(hit.x, hit.y, 'ger', 85, 65); continue; }
        sparks(hit.x, hit.y, 3);
        dust(hit.x, hit.y, 2);
        if (Math.random() < 0.15) playAt('ricochet', hit.x, hit.y, 0.7);
        continue;
      }
      b.x = nx; b.y = ny; b.traveled += step;
      if (b.traveled > b.range) {
        b.dead = true;
        if (b.shell) explode(b.x, b.y, 'ger', 85, 65);
        else dust(b.x, b.y, 1);
      }
    }
    game.bullets = game.bullets.filter((b) => !b.dead);
  }

  function updateGrenades(dt) {
    for (const g of game.grenades) {
      g.fuse -= dt;
      if (!g.landed) {
        g.vz -= 700 * dt; g.z += g.vz * dt;
        const ox = g.x, oy = g.y;
        g.x += g.vx * dt; g.y += g.vy * dt;
        g.rot += dt * 12;
        if (g.z < 18) {
          const hit = map.raycast(ox, oy, g.x, g.y, true);
          if (hit) { g.x = ox; g.y = oy; g.vx *= -0.35; g.vy *= -0.35; }
        }
        if (g.z <= 0) { g.z = 0; g.landed = true; g.vx *= 0.3; g.vy *= 0.3; playAt('clank', g.x, g.y, 0.6); }
      } else {
        g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= 0.9; g.vy *= 0.9;
        map.collide(g, 4, false);
      }
      if (g.fuse <= 0) { g.dead = true; explode(g.x, g.y, g.team, 110, g.team === 'sov' ? 150 : 55); }
    }
    game.grenades = game.grenades.filter((g) => !g.dead);
    for (const d of game.drops) {
      d.t -= dt;
      if (d.t <= 0 && !d.dead) { d.dead = true; landDrop(d); }
    }
    game.drops = game.drops.filter((d) => !d.dead);
  }

  // ------------------------------------------------------------------ particles
  function sparks(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(80, 260);
      game.particles.push({ type: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.08, 0.2), max: 0.2 });
    }
  }
  function dust(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(10, 60);
      game.particles.push({ type: 'smoke', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.4, 0.9), max: 0.9, size: rand(3, 7), grow: 10, c: 120, tint: true });
    }
  }
  function smokePuff(x, y, n, life) {
    for (let i = 0; i < n; i++) game.particles.push({ type: 'smoke', x, y, vx: rand(-15, 15), vy: rand(-25, -5), life: life * rand(0.6, 1), max: life, size: rand(2, 4), grow: 8, c: 170 });
  }
  function bloodSplat(x, y, n, dx, dy) {
    dx = dx || 0; dy = dy || 0;
    for (let i = 0; i < n; i++) {
      game.particles.push({ type: 'blood', x, y, vx: dx * rand(40, 140) + rand(-50, 50), vy: dy * rand(40, 140) + rand(-50, 50), life: rand(0.2, 0.4), max: 0.4, size: rand(1.5, 3) });
    }
  }
  function bloodPool(x, y, s) {
    decalCtx.fillStyle = 'rgba(80,10,10,0.45)';
    for (let i = 0; i < 5; i++) { decalCtx.beginPath(); decalCtx.ellipse(x + rand(-10, 10) * s, y + rand(-8, 8) * s, rand(5, 11) * s, rand(4, 8) * s, rand(0, 3), 0, TAU); decalCtx.fill(); }
  }

  function updateParticles(dt) {
    for (const q of game.particles) {
      q.life -= dt;
      q.x += q.vx * dt || 0; q.y += q.vy * dt || 0;
      if (q.type === 'casing') {
        q.vx *= 0.9; q.vy *= 0.9; q.rot += q.vr * dt; q.vr *= 0.9;
      } else if (q.type === 'smoke') { q.vx *= 0.97; q.vy *= 0.97; q.size += q.grow * dt; }
      else if (q.type === 'fire') { q.vx *= 0.9; q.vy *= 0.9; }
      else if (q.type === 'debris') { q.vx *= 0.93; q.vy *= 0.93; q.rot += q.vr * dt; }
      else if (q.type === 'blood') {
        q.vx *= 0.85; q.vy *= 0.85;
        if (q.life <= 0) { decalCtx.fillStyle = 'rgba(90,12,12,0.55)'; decalCtx.fillRect(q.x, q.y, q.size, q.size); }
      }
    }
    game.particles = game.particles.filter((q) => q.life > 0);
    if (game.particles.length > 1400) game.particles.splice(0, game.particles.length - 1400);
    for (const c of game.corpses) c.t += dt;
    if (game.corpses.length > 70) game.corpses.shift();
    for (const k of game.pickups) { k.t -= dt; if (k.t <= 0) k.dead = true; }
    game.pickups = game.pickups.filter((k) => !k.dead);
    for (const t of game.texts) { t.t -= dt; t.y -= dt * 30; }
    game.texts = game.texts.filter((t) => t.t > 0);
    game.enemies = game.enemies.filter((e) => e.alive);
    // burning wrecks
    for (const pr of map.props) {
      if (pr.burn > 0 && pr.alive) {
        pr.burn -= dt;
        if (Math.random() < dt * 9) game.particles.push({ type: 'smoke', x: pr.x + rand(-12, 12), y: pr.y + rand(-12, 12), vx: rand(-8, 8), vy: rand(-40, -20), life: 2.2, max: 2.2, size: rand(6, 10), grow: 16, c: 35 });
        if (Math.random() < dt * 12) game.particles.push({ type: 'fire', x: pr.x + rand(-14, 14), y: pr.y + rand(-14, 14), vx: rand(-10, 10), vy: rand(-40, -10), life: 0.4, max: 0.4, size: rand(4, 8) });
      }
    }
  }

  // ------------------------------------------------------------------ main update
  function update(dt) {
    game.time += dt;
    const p = game.player;
    // camera: follow player with a lead toward the cursor
    const zoom = viewZoom();
    mouse.wx = (mouse.x - W / 2) / zoom + game.cam.x;
    mouse.wy = (mouse.y - H / 2) / zoom + game.cam.y;
    if (game.state === 'play') {
      updatePlayer(dt);
      updateEnemies(dt);
      updateWaves(dt);
      game.ambientT -= dt;
      if (game.ambientT <= 0) { game.ambientT = rand(5, 14); SFX.play('distant', rand(0.4, 1), rand(-0.8, 0.8)); game.horizonFlash = 0.25; }
    }
    if (game.state === 'play' || game.state === 'dead') {
      updateBullets(dt);
      updateGrenades(dt);
      updateParticles(dt);
    }
    if (game.state === 'dead') game.deadT += dt;
    const lead = curWeapon(p).def.scope ? 0.45 : 0.22;
    const tx = p.x + (mouse.wx - p.x) * lead, ty = p.y + (mouse.wy - p.y) * lead;
    game.cam.x += (tx - game.cam.x) * Math.min(1, dt * 8);
    game.cam.y += (ty - game.cam.y) * Math.min(1, dt * 8);
    const hw = W / 2 / zoom, hh = H / 2 / zoom;
    game.cam.x = clamp(game.cam.x, Math.min(hw, map.pw / 2), Math.max(map.pw - hw, map.pw / 2));
    game.cam.y = clamp(game.cam.y, Math.min(hh, map.ph / 2), Math.max(map.ph - hh, map.ph / 2));
    game.cam.shake = Math.max(0, game.cam.shake - dt * 30);
    game.hitMarker -= dt;
    game.horizonFlash = Math.max(0, (game.horizonFlash || 0) - dt);
    if (game.banner) { game.banner.t -= dt; if (game.banner.t <= 0) game.banner = null; }
    mouse.pressed = false; mouse.rpressed = false;
  }

  function viewZoom() { return clamp(Math.min(W / 980, H / 590), 0.8, 2.6); }

  // ------------------------------------------------------------------ rendering
  const COL = {
    sov: { coat: '#6d6644', coatDark: '#4a4530', helmet: '#4e5a34', helmetHi: '#6b7a48', pack: '#5a4a32', skin: '#d9a37c' },
    ger: { coat: '#5d655f', coatDark: '#3d4440', helmet: '#4b524e', helmetHi: '#6f7873', pack: '#4a3c2c', skin: '#d6a07a' },
  };

  function spr(g, name, x, y, w, h) {
    const a = ATLAS[name];
    g.drawImage(img, a[0], a[1], a[2], a[3], x, y, w === undefined ? a[2] : w, h === undefined ? a[3] : h);
  }

  function drawSoldier(g, s, wdef) {
    const C = COL[s.team];
    g.save();
    g.translate(s.x, s.y);
    // shadow
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath(); g.ellipse(3, 5, 15, 12, 0, 0, TAU); g.fill();
    // legs / boots
    g.save();
    g.rotate(s.moveAng || s.aim);
    const st = s.moving ? Math.sin(s.walk) * 7 : 0;
    g.fillStyle = '#2b241c';
    g.beginPath(); g.ellipse(st, -5, 6, 3.6, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(-st, 5, 6, 3.6, 0, 0, TAU); g.fill();
    g.restore();
    g.rotate(s.aim);
    const hurt = s.hurt > 0;
    // pack / bedroll
    g.fillStyle = C.pack;
    g.fillRect(-13, -7, 6, 14);
    if (s.team === 'sov') { g.fillStyle = '#7a6a4a'; g.beginPath(); g.ellipse(-6, 0, 4, 13, 0, 0, TAU); g.fill(); }
    // body
    g.fillStyle = hurt ? '#c0504a' : C.coat;
    g.strokeStyle = C.coatDark; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, 0, 9, 14, 0, 0, TAU); g.fill(); g.stroke();
    // belt line
    g.strokeStyle = 'rgba(30,22,14,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(2, -12); g.lineTo(2, 12); g.stroke();
    // weapon
    if (wdef) {
      const a = ATLAS[wdef.sprite];
      const k = GUN_SCALE, w = a[2] * k, h = a[3] * k;
      const back = s.recoil || 0;
      g.save();
      g.translate(-4 - back, 4);
      if (Math.cos(s.aim) < 0) g.scale(1, -1);
      g.drawImage(img, a[0], a[1], a[2], a[3], 0, -h * 0.4, w, h);
      g.restore();
      // arms
      g.strokeStyle = C.coat; g.lineWidth = 5; g.lineCap = 'round';
      const fore = Math.min(w * 0.55, 22) - back;
      g.beginPath(); g.moveTo(0, -10); g.lineTo(fore, 3); g.stroke();
      g.beginPath(); g.moveTo(0, 11); g.lineTo(8 - back, 6); g.stroke();
      g.fillStyle = C.skin;
      g.beginPath(); g.arc(fore, 3, 2.6, 0, TAU); g.fill();
      g.beginPath(); g.arc(8 - back, 6, 2.6, 0, TAU); g.fill();
      if (s.flash > 0) {
        const mx = w - 4 - back;
        g.fillStyle = 'rgba(255,220,120,0.95)';
        g.beginPath(); g.moveTo(mx, 4 - 4); g.lineTo(mx + rand(12, 20), 4); g.lineTo(mx, 4 + 4); g.fill();
        g.fillStyle = 'rgba(255,255,220,0.9)';
        g.beginPath(); g.arc(mx + 2, 4, 3.5, 0, TAU); g.fill();
      }
    }
    // helmet
    if (s.team === 'ger') {
      g.fillStyle = '#353a37';
      g.beginPath(); g.ellipse(-1, 0, 10.5, 10, 0, 0, TAU); g.fill();
    }
    g.fillStyle = s.kind === 'officer' ? '#4a4f4a' : C.helmet;
    g.beginPath(); g.arc(0, 0, s.team === 'ger' ? 8.2 : 8.6, 0, TAU); g.fill();
    g.fillStyle = C.helmetHi;
    g.beginPath(); g.arc(-2, -2.5, 3.6, 0, TAU); g.fill();
    if (s.kind === 'officer') { g.fillStyle = '#b5a36a'; g.fillRect(4, -4, 3, 8); }
    if (s.team === 'sov') { g.fillStyle = '#b8322a'; g.beginPath(); g.arc(5.5, 0, 1.8, 0, TAU); g.fill(); }
    g.restore();
  }

  function drawCorpse(g, c) {
    const C = COL[c.team];
    const alpha = clamp(1 - (c.t - 30) / 6, 0, 1);
    if (alpha <= 0) return;
    g.save(); g.globalAlpha = alpha * 0.95;
    g.translate(c.x, c.y); g.rotate(c.aim);
    g.fillStyle = C.coatDark;
    g.beginPath(); g.ellipse(4, 0, 17, 10, 0, 0, TAU); g.fill();
    g.fillStyle = C.coat;
    g.beginPath(); g.ellipse(2, 0, 13, 8.5, 0, 0, TAU); g.fill();
    g.fillStyle = '#2b241c';
    g.fillRect(14, -6, 9, 4); g.fillRect(14, 2, 9, 4);
    g.fillStyle = c.officer ? '#4a4f4a' : C.helmet;
    g.beginPath(); g.arc(-13, 2, 7.5, 0, TAU); g.fill();
    g.restore();
  }

  function drawTank(g, t) {
    const a = ATLAS[t.sprite];
    const s = 1.4, w = a[2] * s, h = a[3] * s;
    g.save(); g.translate(t.x, t.y); g.rotate(t.angle + Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-w / 2 + 6, -h / 2 + 8, w, h);
    g.drawImage(img, a[0], a[1], a[2], a[3], -w / 2, -h / 2, w, h);
    if (t.hurt > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25; g.drawImage(img, a[0], a[1], a[2], a[3], -w / 2, -h / 2, w, h); }
    g.restore();
    if (t.flash > 0) {
      const mx = t.x + Math.cos(t.angle) * 62, my = t.y + Math.sin(t.angle) * 62;
      g.fillStyle = 'rgba(255,210,120,0.9)'; g.beginPath(); g.arc(mx, my, 14, 0, TAU); g.fill();
    }
    // hp bar
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(t.x - 36, t.y - 70, 72, 6);
    g.fillStyle = '#d0402c'; g.fillRect(t.x - 35, t.y - 69, 70 * Math.max(0, t.hp / t.maxHp), 4);
  }

  function drawPickup(g, k) {
    const bob = Math.sin(game.time * 4 + k.x) * 2;
    const blink = k.t < 5 && Math.sin(game.time * 20) > 0;
    if (blink) return;
    g.save(); g.translate(k.x, k.y);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(0, 6, 16, 5, 0, 0, TAU); g.fill();
    if (k.type === 'weapon') {
      if (k.crate) spr(g, 'crate5', -22, -26);
      const a = ATLAS[k.w.def.sprite];
      g.shadowColor = 'rgba(255,230,140,0.9)'; g.shadowBlur = 8;
      g.drawImage(img, a[0], a[1], a[2], a[3], -a[2] / 2, -a[3] / 2 + bob - (k.crate ? 14 : 0), a[2], a[3]);
    } else if (k.type === 'ammo') spr(g, 'ammobox_open', -17, -26 + bob);
    else if (k.type === 'grenades') spr(g, 'greencrate', -13, -16 + bob);
    else if (k.type === 'medkit') {
      g.fillStyle = '#e8e2d0'; g.fillRect(-11, -16 + bob, 22, 16);
      g.strokeStyle = '#5a5040'; g.lineWidth = 1.5; g.strokeRect(-11, -16 + bob, 22, 16);
      g.fillStyle = '#c0281e'; g.fillRect(-2.5, -14 + bob, 5, 12); g.fillRect(-7, -10.5 + bob, 14, 5);
    }
    g.restore();
  }

  function drawGrenade(g, gr) {
    g.save(); g.translate(gr.x, gr.y);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(0, 3, 5, 3, 0, 0, TAU); g.fill();
    g.translate(0, -gr.z * 0.5); g.rotate(gr.rot);
    const s = 1 + gr.z / 160;
    g.scale(s, s);
    if (gr.kind === 'stick') { g.fillStyle = '#8a6a40'; g.fillRect(-8, -1.5, 10, 3); g.fillStyle = '#4b524e'; g.fillRect(2, -3.5, 7, 7); }
    else { g.fillStyle = '#4e5a34'; g.fillRect(-4, -4, 8, 8); g.fillStyle = '#6b5a3a'; g.fillRect(-9, -1.5, 6, 3); }
    g.restore();
    if (gr.landed && Math.sin(game.time * 25) > 0) {
      g.strokeStyle = gr.team === 'ger' ? 'rgba(255,60,40,0.8)' : 'rgba(255,220,120,0.6)';
      g.lineWidth = 2; g.beginPath(); g.arc(gr.x, gr.y, 16, 0, TAU); g.stroke();
    }
  }

  function render() {
    const g = ctx;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#1a1612'; g.fillRect(0, 0, W, H);
    if (!map || !game) { drawLoading(g); return; }
    const zoom = viewZoom();
    const sh = game.cam.shake;
    const cx = game.cam.x + rand(-sh, sh) * 0.5, cy = game.cam.y + rand(-sh, sh) * 0.5;
    g.setTransform(DPR * zoom, 0, 0, DPR * zoom, DPR * (W / 2 - cx * zoom), DPR * (H / 2 - cy * zoom));
    g.imageSmoothingEnabled = false;
    const vx0 = cx - W / 2 / zoom, vy0 = cy - H / 2 / zoom, vw = W / zoom, vh = H / zoom;
    const sx = Math.max(0, Math.floor(vx0)), sy = Math.max(0, Math.floor(vy0));
    const sw = Math.min(map.pw - sx, Math.ceil(vw) + 2), shh = Math.min(map.ph - sy, Math.ceil(vh) + 2);
    if (sw > 0 && shh > 0) {
      g.drawImage(groundCanvas, sx, sy, sw, shh, sx, sy, sw, shh);
      g.drawImage(decalCanvas, sx, sy, sw, shh, sx, sy, sw, shh);
    }
    const inView = (x, y, m) => x > vx0 - m && x < vx0 + vw + m && y > vy0 - m && y < vy0 + vh + m;

    for (const c of game.corpses) if (inView(c.x, c.y, 40)) drawCorpse(g, c);
    for (const q of game.particles) if (q.type === 'casing') {
      g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.fillStyle = '#c9a24a'; g.fillRect(-2, -1, 4, 2); g.restore();
    }
    for (const k of game.pickups) if (inView(k.x, k.y, 40)) drawPickup(g, k);

    // depth-sorted: tall props, soldiers, tanks
    const list = [];
    for (const pr of map.props) if (pr.alive && pr.def.tall && inView(pr.x, pr.y, 160)) list.push({ y: pr.y, prop: pr });
    for (const e of game.enemies) if (e.alive && inView(e.x, e.y, 120)) list.push({ y: e.y + (e.kind === 'tank' ? 30 : 0), e });
    if (game.player.alive) list.push({ y: game.player.y, e: game.player });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.prop) drawProp(g, img, it.prop);
      else if (it.e.kind === 'tank') drawTank(g, it.e);
      else if (it.e === game.player) drawSoldier(g, it.e, curWeapon(it.e).def);
      else drawSoldier(g, it.e, it.e.weapon.def);
    }
    // sniper lasers
    for (const e of game.enemies) {
      if (e.alive && e.A && e.A.laser && e.aimT > 0) {
        const m = muzzle(e, e.weapon);
        const hit = map.raycast(m.x, m.y, m.x + Math.cos(e.aim) * 900, m.y + Math.sin(e.aim) * 900, true);
        const ex = hit ? hit.x : m.x + Math.cos(e.aim) * 900, ey = hit ? hit.y : m.y + Math.sin(e.aim) * 900;
        g.strokeStyle = `rgba(255,40,30,${0.25 + 0.5 * (1 - e.aimT / e.A.laser)})`; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(ex, ey); g.stroke();
      }
    }
    for (const gr of game.grenades) drawGrenade(g, gr);
    // bullets as tracers
    g.lineCap = 'round';
    for (const b of game.bullets) {
      const len = Math.hypot(b.vx, b.vy);
      const tl = b.shell ? 18 : b.big ? 26 : 16;
      const tx = b.x - b.vx / len * tl, ty = b.y - b.vy / len * tl;
      g.strokeStyle = b.shell ? 'rgba(255,170,60,0.95)' : b.team === 'sov' ? 'rgba(255,236,170,0.9)' : 'rgba(255,170,110,0.85)';
      g.lineWidth = b.shell ? 4 : b.big ? 2 : 1.6;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(b.x, b.y); g.stroke();
    }
    // particles
    for (const q of game.particles) {
      if (q.type === 'casing') continue;
      const f = q.life / q.max;
      if (q.type === 'smoke') {
        const c = q.c;
        g.fillStyle = q.tint ? `rgba(${c + 20},${c + 5},${c - 15},${0.35 * f})` : `rgba(${c},${c},${c},${0.45 * f})`;
        g.beginPath(); g.arc(q.x, q.y, q.size, 0, TAU); g.fill();
      } else if (q.type === 'fire') {
        g.fillStyle = `rgba(255,${(120 + 120 * f) | 0},${(40 * f) | 0},${f})`;
        g.beginPath(); g.arc(q.x, q.y, q.size * (0.5 + f * 0.6), 0, TAU); g.fill();
      } else if (q.type === 'spark') {
        g.strokeStyle = `rgba(255,220,140,${f})`; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03); g.stroke();
      } else if (q.type === 'blood') {
        g.fillStyle = 'rgba(140,20,20,0.9)'; g.fillRect(q.x, q.y, q.size, q.size);
      } else if (q.type === 'debris') {
        g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.fillStyle = '#3a2c20'; g.fillRect(-3, -2, 6, 4); g.restore();
      } else if (q.type === 'flash') {
        const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.size);
        gr.addColorStop(0, `rgba(255,240,200,${f})`); gr.addColorStop(1, 'rgba(255,160,60,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, q.size, 0, TAU); g.fill();
      }
    }
    // supply drop parachutes
    for (const d of game.drops) {
      const f = d.t / d.max;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(d.x, d.y, 18 * (1 - f * 0.5), 8 * (1 - f * 0.5), 0, 0, TAU); g.fill();
      const yy = d.y - f * 260;
      g.strokeStyle = '#ddd'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(d.x - 20, yy - 50); g.lineTo(d.x, yy - 10); g.lineTo(d.x + 20, yy - 50); g.stroke();
      g.fillStyle = '#e6e0cc'; g.beginPath(); g.ellipse(d.x, yy - 52, 26, 12, 0, Math.PI, TAU); g.fill();
      spr(g, 'crate5', d.x - 22, yy - 20);
    }
    // floating text
    g.textAlign = 'center'; g.font = 'bold 13px "Courier New", monospace';
    for (const t of game.texts) {
      g.globalAlpha = clamp(t.t / 0.4, 0, 1);
      g.fillStyle = '#000'; g.fillText(t.text, t.x + 1, t.y + 1);
      g.fillStyle = t.color; g.fillText(t.text, t.x, t.y);
    }
    g.globalAlpha = 1;
    // weapon pickup prompt
    if (game.state === 'play') {
      const k = nearestWeaponPickup();
      if (k) {
        const txt = '[E] ' + k.w.def.name;
        g.font = 'bold 12px "Courier New", monospace';
        const tw = g.measureText(txt).width + 12;
        g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(k.x - tw / 2, k.y - 46, tw, 18);
        g.fillStyle = '#ffe08a'; g.fillText(txt, k.x, k.y - 33);
      }
    }

    // ---------- screen space ----------
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawAtmosphere(g, zoom);
    if (game.state === 'title') { drawTitle(g); return; }
    drawHUD(g);
    if (game.state === 'pause') drawPause(g);
    if (game.state === 'dead') drawDead(g);
  }

  function drawAtmosphere(g, zoom) {
    // cold grade
    g.fillStyle = 'rgba(60,80,110,0.12)'; g.fillRect(0, 0, W, H);
    // falling snow
    const t = game.time;
    g.fillStyle = 'rgba(240,244,255,0.8)';
    for (const f of snow) {
      const x = ((f.x * W + t * 18 * f.z + Math.sin(t + f.s) * 12 - game.cam.x * zoom * f.z * 0.3) % W + W) % W;
      const y = ((f.y * H + t * 45 * f.z - game.cam.y * zoom * f.z * 0.3) % H + H) % H;
      g.fillRect(x, y, 1.4 * f.z + 0.4, 1.4 * f.z + 0.4);
    }
    if (game.horizonFlash > 0) { g.fillStyle = `rgba(255,190,120,${game.horizonFlash * 0.12})`; g.fillRect(0, 0, W, H); }
    // vignette
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    const p = game.player;
    if (p && game.state !== 'title') {
      const low = 1 - p.hp / p.maxHp;
      const a = (p.hurt > 0 ? 0.35 : 0) + (p.hp < 40 ? low * 0.35 * (0.7 + 0.3 * Math.sin(game.time * 6)) : 0);
      if (a > 0) {
        const r = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
        r.addColorStop(0, 'rgba(120,0,0,0)'); r.addColorStop(1, `rgba(140,0,0,${a})`);
        g.fillStyle = r; g.fillRect(0, 0, W, H);
      }
    }
  }

  function txt(g, s, x, y, size, color, align, bold) {
    g.font = `${bold === false ? '' : 'bold '}${size}px "Courier New", monospace`;
    g.textAlign = align || 'left';
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillText(s, x + 2, y + 2);
    g.fillStyle = color; g.fillText(s, x, y);
  }

  function panel(g, x, y, w, h) {
    g.fillStyle = 'rgba(20,16,12,0.72)'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(180,150,100,0.5)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function drawHUD(g) {
    const p = game.player;
    // health / stamina / grenades
    panel(g, 16, H - 92, 260, 76);
    txt(g, 'HEALTH', 28, H - 70, 12, '#c9b48a');
    g.fillStyle = '#2a1a14'; g.fillRect(28, H - 64, 236, 14);
    g.fillStyle = p.hp > 40 ? '#7da04a' : '#c0402c'; g.fillRect(28, H - 64, 236 * Math.max(0, p.hp / p.maxHp), 14);
    txt(g, Math.ceil(p.hp) + '', 258, H - 53, 12, '#fff', 'right');
    g.fillStyle = '#2a2418'; g.fillRect(28, H - 45, 236, 5);
    g.fillStyle = '#d8c880'; g.fillRect(28, H - 45, 236 * p.stamina, 5);
    for (let i = 0; i < p.grenades; i++) {
      g.fillStyle = '#4e5a34'; g.fillRect(30 + i * 20, H - 34, 10, 10);
      g.fillStyle = '#6b5a3a'; g.fillRect(24 + i * 20, H - 31, 6, 4);
    }
    txt(g, 'GRENADES [G]', 264, H - 25, 11, '#c9b48a', 'right', false);

    // weapons
    const pw = 330;
    panel(g, W - pw - 16, H - 112, pw, 96);
    const w = curWeapon(p), other = p.weapons[1 - p.slot];
    const a = ATLAS[w.def.sprite];
    const sc = Math.min(3, 150 / a[2]);
    g.drawImage(img, a[0], a[1], a[2], a[3], W - pw, H - 88 - a[3] * sc / 2 + 6, a[2] * sc, a[3] * sc);
    txt(g, w.def.name, W - 28, H - 88, 14, '#f0e2c0', 'right');
    txt(g, `${w.mag}`, W - 76, H - 50, 30, w.mag === 0 ? '#e05040' : '#fff', 'right');
    txt(g, `/ ${w.reserve}`, W - 28, H - 50, 16, '#c9b48a', 'right');
    if (p.reload > 0) {
      const f = 1 - p.reload / w.def.reload;
      g.fillStyle = '#2a2418'; g.fillRect(W - 180, H - 40, 152, 5);
      g.fillStyle = '#e8d27a'; g.fillRect(W - 180, H - 40, 152 * f, 5);
      txt(g, 'RELOADING', W - 28, H - 24, 11, '#e8d27a', 'right');
    } else if (w.mag === 0 && w.reserve === 0) txt(g, 'NO AMMO', W - 28, H - 24, 11, '#e05040', 'right');
    else if (w.mag <= Math.ceil(w.def.mag * 0.25)) txt(g, 'LOW [R]', W - 28, H - 24, 11, '#e0a040', 'right');
    if (other) {
      const b = ATLAS[other.def.sprite];
      g.globalAlpha = 0.6;
      g.drawImage(img, b[0], b[1], b[2], b[3], W - pw, H - 40, b[2], b[3]);
      g.globalAlpha = 1;
      txt(g, `[Q] ${other.def.name}  ${other.mag}/${other.reserve}`, W - pw + b[2] + 8, H - 27, 11, '#9a8a6a', 'left', false);
    }

    // score / wave
    panel(g, 16, 16, 230, 70);
    txt(g, 'SCORE ' + game.score, 28, 40, 16, '#f0e2c0');
    txt(g, `KILLS ${game.kills}   BEST ${Math.max(game.best, game.score)}`, 28, 62, 11, '#c9b48a', 'left', false);
    const acc = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    txt(g, `ACCURACY ${acc}%`, 28, 77, 11, '#9a8a6a', 'left', false);

    const left = game.queue.length + game.enemies.filter((e) => e.alive).length;
    if (game.intermission > 0) {
      txt(g, game.wave ? `NEXT WAVE IN ${Math.ceil(game.intermission)}` : `GET READY ${Math.ceil(game.intermission)}`, W / 2, 34, 18, '#e8d27a', 'center');
    } else {
      txt(g, `WAVE ${game.wave}`, W / 2, 34, 20, '#f0e2c0', 'center');
      txt(g, `${left} enemies remaining`, W / 2, 54, 12, '#c9b48a', 'center', false);
    }

    // minimap
    const ms = Math.min(1.2, (W * 0.18) / minimap.width);
    const mw = minimap.width * ms, mh = minimap.height * ms, mx = W - mw - 16, my = 16;
    g.globalAlpha = 0.85; g.drawImage(minimap, mx, my, mw, mh); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(180,150,100,0.6)'; g.strokeRect(mx + 0.5, my + 0.5, mw, mh);
    const k = mw / map.pw;
    for (const e of game.enemies) {
      if (!e.alive) continue;
      g.fillStyle = e.kind === 'tank' ? '#ff8030' : '#e04030';
      const s = e.kind === 'tank' ? 5 : 3;
      g.fillRect(mx + e.x * k - s / 2, my + e.y * k - s / 2, s, s);
    }
    for (const kk of game.pickups) if (kk.type === 'weapon' && kk.crate) { g.fillStyle = '#ffe08a'; g.fillRect(mx + kk.x * k - 2, my + kk.y * k - 2, 4, 4); }
    g.fillStyle = '#7cff6a'; g.fillRect(mx + p.x * k - 2.5, my + p.y * k - 2.5, 5, 5);
    const zoom = viewZoom();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.strokeRect(mx + (game.cam.x - W / 2 / zoom) * k, my + (game.cam.y - H / 2 / zoom) * k, W / zoom * k, H / zoom * k);

    // banner
    if (game.banner) {
      const b = game.banner;
      const a = clamp(Math.min(b.t, b.max - b.t) / 0.4, 0, 1);
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, H * 0.24 - 46, W, 82);
      txt(g, b.title, W / 2, H * 0.24, 38, '#e8c070', 'center');
      txt(g, b.sub, W / 2, H * 0.24 + 26, 14, '#e8dcc0', 'center', false);
      g.globalAlpha = 1;
    }

    // crosshair
    const mx2 = mouse.x, my2 = mouse.y;
    const spread = w.def.spread * (p.moving ? 1.6 : 1);
    const gap = 6 + spread * 2.5 + p.recoil * 0.8;
    g.strokeStyle = game.hitMarker > 0 ? '#ff5040' : 'rgba(255,245,220,0.95)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(mx2 - gap - 7, my2); g.lineTo(mx2 - gap, my2);
    g.moveTo(mx2 + gap, my2); g.lineTo(mx2 + gap + 7, my2);
    g.moveTo(mx2, my2 - gap - 7); g.lineTo(mx2, my2 - gap);
    g.moveTo(mx2, my2 + gap); g.lineTo(mx2, my2 + gap + 7);
    g.stroke();
    if (game.hitMarker > 0) {
      g.beginPath();
      g.moveTo(mx2 - 6, my2 - 6); g.lineTo(mx2 - 3, my2 - 3); g.moveTo(mx2 + 6, my2 - 6); g.lineTo(mx2 + 3, my2 - 3);
      g.moveTo(mx2 - 6, my2 + 6); g.lineTo(mx2 - 3, my2 + 3); g.moveTo(mx2 + 6, my2 + 6); g.lineTo(mx2 + 3, my2 + 3);
      g.stroke();
    }
    if (p.reload > 0) {
      g.strokeStyle = '#e8d27a'; g.lineWidth = 3;
      g.beginPath(); g.arc(mx2, my2, gap + 12, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.reload / w.def.reload)); g.stroke();
    }
    g.fillStyle = '#fff'; g.fillRect(mx2 - 1, my2 - 1, 2, 2);
    if (SFX.muted) txt(g, 'MUTED [M]', W / 2, H - 20, 11, '#9a8a6a', 'center', false);
  }

  function drawPause(g) {
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, W, H);
    txt(g, 'PAUSED', W / 2, H / 2 - 40, 40, '#e8c070', 'center');
    drawControls(g, H / 2);
    txt(g, '[Esc] resume', W / 2, H / 2 + 150, 14, '#c9b48a', 'center', false);
  }

  function drawControls(g, y) {
    const lines = [
      'WASD move   SHIFT sprint   MOUSE aim   LMB fire',
      'R reload   Q / 1 / 2 / wheel swap   E pick up weapon',
      'G or RMB throw grenade   ENTER skip break   M mute   ESC pause',
    ];
    lines.forEach((l, i) => txt(g, l, W / 2, y + i * 22, 14, '#e8dcc0', 'center', false));
  }

  function drawDead(g) {
    const a = clamp(game.deadT / 1.2, 0, 1);
    g.fillStyle = `rgba(30,0,0,${0.65 * a})`; g.fillRect(0, 0, W, H);
    g.globalAlpha = a;
    txt(g, 'KILLED IN ACTION', W / 2, H / 2 - 60, 44, '#e05040', 'center');
    txt(g, `Held out until wave ${game.wave}`, W / 2, H / 2 - 18, 18, '#f0e2c0', 'center');
    const acc = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    txt(g, `Score ${game.score}    Kills ${game.kills}    Accuracy ${acc}%`, W / 2, H / 2 + 14, 16, '#e8dcc0', 'center', false);
    txt(g, game.score >= game.best && game.score > 0 ? 'NEW BEST!' : `Best ${game.best}`, W / 2, H / 2 + 42, 14, '#e8c070', 'center');
    if (game.deadT > 1.2) txt(g, 'Click or press [Enter] to fight again', W / 2, H / 2 + 92, 16, '#fff', 'center');
    g.globalAlpha = 1;
  }

  function drawTitle(g) {
    g.fillStyle = 'rgba(10,8,6,0.55)'; g.fillRect(0, 0, W, H);
    txt(g, 'EASTERN FRONT', W / 2, H * 0.3, Math.min(72, W / 11), '#e8c070', 'center');
    txt(g, 'HOLD THE LINE', W / 2, H * 0.3 + 46, 26, '#c0402c', 'center');
    txt(g, 'Winter 1942. A crossroads outside the city. Reinforcements are coming,', W / 2, H * 0.3 + 96, 15, '#e8dcc0', 'center', false);
    txt(g, 'until then the line is yours. Survive the waves of infantry and Panzers.', W / 2, H * 0.3 + 118, 15, '#e8dcc0', 'center', false);
    drawControls(g, H * 0.3 + 170);
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 300);
    g.globalAlpha = pulse;
    txt(g, 'CLICK OR PRESS ENTER TO DEPLOY', W / 2, H * 0.3 + 270, 20, '#fff', 'center');
    g.globalAlpha = 1;
    const best = store.get('ef_best');
    if (best) txt(g, 'Best score ' + best, W / 2, H * 0.3 + 300, 13, '#c9b48a', 'center', false);
  }

  function drawLoading(g) {
    txt(g, 'Loading…', W / 2, H / 2, 20, '#e8dcc0', 'center');
  }

  // ------------------------------------------------------------------ boot
  function titleScene() {
    buildWorld();
    const p = makeSoldier('sov', (map.roadX + 0.5) * T, (map.roadY + 0.5) * T);
    p.weapons = [newWeapon('ppsh'), newWeapon('tt33')]; p.slot = 0; p.grenades = 3; p.stamina = 1;
    game = { state: 'title', time: 0, player: p, enemies: [], bullets: [], grenades: [], particles: [], pickups: [], corpses: [], drops: [], texts: [],
      wave: 0, intermission: 0, queue: [], kills: 0, score: 0, shots: 0, hits: 0, cam: { x: p.x, y: p.y, shake: 0 }, hitMarker: 0, best: 0 };
  }

  canvas.addEventListener('mousedown', (e) => {
    if (!game) return;
    if (game.state === 'title' && e.button === 0) { startGame(); mouse.pressed = false; mouse.down = false; }
    else if (game.state === 'dead' && game.deadT > 1.2) { startGame(); mouse.pressed = false; mouse.down = false; }
    else if (game.state === 'pause') { game.state = 'play'; mouse.pressed = false; mouse.down = false; }
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game) {
      if (game.state === 'title') {
        game.time += dt;
        game.cam.x = map.pw / 2 + Math.sin(game.time * 0.08) * 500;
        game.cam.y = map.ph / 2 + Math.cos(game.time * 0.06) * 260;
      } else if (game.state !== 'pause') update(dt);
    }
    render();
    requestAnimationFrame(frame);
  }

  img.onload = () => { titleScene(); };
  requestAnimationFrame(frame);

  // debug/test hook
  window.__game = () => ({ game, map, startGame, spawnEnemy, mouse, keys });
})();
