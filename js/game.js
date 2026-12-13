// Erdania: a top-down trench-defence shooter in a world inspired by the Second World War.
(function () {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const T = TILE;
  const PT = 'ger'; // the player's side
  const ET = 'sov'; // the attackers
  const CARD_FONT = '"IM Fell English SC", "IM Fell English", Georgia, serif';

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
  if (document.fonts && document.fonts.load) document.fonts.load('48px "IM Fell English SC"').catch(() => {});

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
    if (!game) return;
    if (game.state === 'title' && e.button === 0) { startGame(true); clearMouse(); }
    else if (game.state === 'intro') { skipIntro(); clearMouse(); }
    else if (game.state === 'outro') { endOutro(); clearMouse(); }
    else if (game.state === 'demo' && game.demoT > 3) { backToTitle(); clearMouse(); }
    else if (game.state === 'dead' && game.deadT > 1.2) { startGame(false); clearMouse(); }
    else if (game.state === 'pause') { game.state = 'play'; clearMouse(); }
  });
  function clearMouse() { mouse.pressed = false; mouse.down = false; mouse.rpressed = false; }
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
      if (code === 'Enter' && game.intermission > 0 && game.wave > 0) game.intermission = 0.01;
      if (code === 'Escape' || code === 'KeyP') game.state = 'pause';
    } else if (game.state === 'pause') {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter') game.state = 'play';
    } else if (game.state === 'title') {
      if (code === 'Enter' || code === 'Space') startGame(true);
    } else if (game.state === 'intro') {
      if (code === 'Enter' || code === 'Space' || code === 'Escape') skipIntro();
    } else if (game.state === 'outro') {
      if (code === 'Enter' || code === 'Space' || code === 'Escape') endOutro();
    } else if (game.state === 'demo') {
      if ((code === 'Enter' || code === 'Space') && game.demoT > 3) backToTitle();
    } else if (game.state === 'dead') {
      if ((code === 'Enter' || code === 'KeyR') && game.deadT > 1.2) startGame(false);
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
  function viewZoom() { return clamp(Math.min(W / 980, H / 590), 0.8, 2.6); }
  function curZoom() { return viewZoom() * (game && (game.state === 'intro' || game.state === 'outro') ? game.zoomMul : 1); }

  // ------------------------------------------------------------------ archetypes
  // attackers
  const ENEMY = {
    rifle:   { hp: 60,  speed: 72,  weapon: 'mosin',       range: [240, 520], dmg: 28, burst: [1, 1], pause: [2.0, 3.0], err: 3.5, score: 100 },
    smg:     { hp: 65,  speed: 102, weapon: 'ppsh',        range: [90, 240],  dmg: 7,  burst: [5, 9], pause: [0.9, 1.5], err: 7,   score: 120 },
    smg2:    { hp: 65,  speed: 102, weapon: 'ppshBox',     range: [100, 260], dmg: 7,  burst: [4, 7], pause: [0.9, 1.4], err: 6,   score: 120 },
    assault: { hp: 85,  speed: 90,  weapon: 'ppsh',        range: [130, 320], dmg: 9,  burst: [4, 7], pause: [1.0, 1.6], err: 5,   score: 150 },
    sniper:  { hp: 50,  speed: 62,  weapon: 'mosinSniper', range: [420, 760], dmg: 46, burst: [1, 1], pause: [3.5, 4.5], err: 0.8, score: 200, laser: 1.3 },
    officer: { hp: 110, speed: 84,  weapon: 'tt33',        range: [140, 320], dmg: 11, burst: [1, 1], pause: [0.7, 1.0], err: 4,   score: 250, officer: true },
  };
  // the player's comrades in the trench
  const ALLY = {
    rifle:   { weapon: 'kar98k', dmg: 40, burst: [1, 1], pause: [1.8, 2.8], err: 3.5, range: 760 },
    smg:     { weapon: 'mp40',   dmg: 11, burst: [3, 6], pause: [1.0, 1.6], err: 6,   range: 330 },
    assault: { weapon: 'stg44',  dmg: 14, burst: [3, 5], pause: [0.9, 1.4], err: 4,   range: 480 },
    officer: { weapon: 'luger',  dmg: 12, burst: [1, 1], pause: [0.8, 1.2], err: 4,   range: 280, officer: true },
    mg:      { weapon: 'luger',  dmg: 10, burst: [8, 14], pause: [0.9, 1.6], err: 6,   range: 780, mg: true },
  };
  // the MG 42 on its mount: belt-fed, very fast, traverses about 65 degrees either side of north
  const MG = { rpm: 1150, belt: 75, reload: 4.2, speed: 1150, range: 950, arc: 1.15 };
  const POST_TYPES = ['rifle', 'mg', 'smg', 'rifle', 'mg', 'rifle', 'mg', 'rifle', 'mg', 'smg'];
  const SHOUTS = ['Stand your ground!', 'Hold the line!', 'Here they come!', 'Fire at will!', 'Steady, lads!', 'Not one step back!'];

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
      team, x, y, vx: 0, vy: 0, aim: -Math.PI / 2, moveAng: 0, walk: Math.random() * 6, moving: false, r: 13,
      hp: 100, maxHp: 100, cool: 0, recoil: 0, reload: 0, flash: 0, hurt: 0, alive: true,
    };
  }

  function makeAlly(type, post) {
    const A = ALLY[type];
    const a = makeSoldier(PT, post.x, post.y);
    Object.assign(a, {
      kind: type === 'officer' ? 'officer' : 'ally', A, weapon: newWeapon(A.weapon), post, path: [],
      hp: type === 'officer' ? 120 : 80, maxHp: type === 'officer' ? 120 : 80,
      burst: 0, fireT: rand(0.5, 2), seenT: 0, tgt: null,
    });
    if (type === 'mg') { a.mg = game.mgs.find((m) => m.post === post); if (a.mg) a.mg.gunner = a; }
    return a;
  }

  function blankGame(state) {
    return {
      state, time: 0, player: null, allies: [], enemies: [], bullets: [], grenades: [], particles: [], pickups: [], corpses: [],
      drops: [], texts: [], speech: [], strikes: [], panzers: [], mgs: [],
      wave: 0, intermission: 5, queue: [], spawnT: 0, kills: 0, score: 0, shots: 0, hits: 0,
      cam: { x: map.pw / 2, y: map.ph / 2, shake: 0 }, camTarget: null, zoomMul: 1, fieldT: 0, banner: null,
      ambientT: 4, artyT: 3, strikeT: 25, hitMarker: 0, helpT: 0, dirtyMap: false, best: store.get('ef_best'),
    };
  }

  function startGame(withIntro) {
    if (!map || (game && game.dirtyMap)) buildWorld();
    decalCtx.clearRect(0, 0, decalCanvas.width, decalCanvas.height);
    game = blankGame(withIntro ? 'intro' : 'play');
    const p = makeSoldier(PT, map.playerPost.x, map.playerPost.y);
    p.weapons = [newWeapon('kar98k'), newWeapon('luger')];
    p.slot = 0; p.grenades = 3; p.stamina = 1; p.boltT = 0; p.kind = 'player';
    game.player = p;
    map.posts.forEach((post, i) => {
      if (POST_TYPES[i % POST_TYPES.length] === 'mg') {
        game.mgs.push({ post, x: post.x, y: post.y - 26, aim: -Math.PI / 2, belt: MG.belt, reload: 0, cool: 0, burst: 0, fireT: rand(0.5, 1.5), flash: 0, recoil: 0, gunner: null, shot: 0 });
      }
    });
    map.posts.forEach((post, i) => game.allies.push(makeAlly(POST_TYPES[i % POST_TYPES.length], post)));
    game.officer = makeAlly('officer', map.officerPost);
    game.allies.push(game.officer);
    game.panzers = map.panzerPosts.map((pp, i) => ({
      kind: 'panzer', team: PT, x: pp.x, y: pp.y, r: 30, angle: -Math.PI / 2, turret: -Math.PI / 2, alive: true,
      sprite: ['panzer_grey', 'panzer_camo', 'panzer_green', 'panzer_grey'][i % 4], gunT: rand(2, 5), flash: 0, seenT: 0, tgt: null,
    }));
    game.cam.x = p.x; game.cam.y = p.y;
    if (withIntro) { game.intro = { i: -1, t: 0 }; nextScene(); }
    else beginDefence();
  }

  function beginDefence() {
    const p = game.player;
    game.state = 'play';
    p.x = map.playerPost.x; p.y = map.playerPost.y; p.vx = p.vy = 0; p.moving = false; p.aim = -Math.PI / 2;
    for (const a of game.allies) { a.x = a.post.x; a.y = a.post.y; a.vx = a.vy = 0; a.moving = false; a.aim = -Math.PI / 2; a.path = []; }
    game.cam.x = p.x; game.cam.y = p.y - 60;
    game.intermission = 6; game.helpT = 10; game.zoomMul = 1;
    game.bullets = []; game.speech = [];
    banner('HOLD THE LINE', 'Defend the trench alongside your comrades. The enemy attacks from the north.', 4.5);
    SFX.play('trenchwhistle', 0.7);
  }

  function banner(title, sub, t) { game.banner = { title, sub, t: t || 3, max: t || 3 }; }
  function floatText(x, y, text, color) { game.texts.push({ x, y, text, color: color || '#fff', t: 1.2 }); }
  function shout(who, text, t) {
    if (!who || !who.alive) return;
    game.speech = game.speech.filter((s) => s.who !== who);
    game.speech.push({ who, text, t: t || 2.6, max: t || 2.6 });
  }

  // ------------------------------------------------------------------ intro
  // Each scene fades in from black and back out; cards are black with a line of text.
  const INTRO = [
    { k: 'run', d: 7.5 },
    { k: 'card', d: 3.6, text: 'Digginbloke presents' },
    { k: 'line', d: 6.5 },
    { k: 'card', d: 4.2, text: 'A world inspired by the Second World War' },
    { k: 'officer', d: 5.2 },
    { k: 'title', d: 5, text: 'Erdania' },
  ];

  function nextScene() {
    const I = game.intro;
    I.i++; I.t = 0; I.said = false;
    if (I.i >= INTRO.length) { beginDefence(); return; }
    const sc = INTRO[I.i];
    const p = game.player, TY = map.TY;
    if (sc.k === 'run') {
      // the squad doubles along the trench toward the line
      const squad = [p, ...game.allies.slice(0, 5)];
      squad.forEach((s, i) => {
        s.x = (1.5 + i * 1.25 + rand(-0.2, 0.2)) * T; s.y = (TY + 2.35 + (i % 3) * 0.85) * T;
        s.introSpeed = rand(128, 142); s.aim = 0; s.moveAng = 0;
      });
      game.introSquad = squad;
      game.zoomMul = 1.35;
      game.camTarget = { x: 5 * T, y: (TY + 1.2) * T };
      game.cam.x = game.camTarget.x; game.cam.y = game.camTarget.y;
      game.artyT = 0.3;
    } else if (sc.k === 'line') {
      for (const a of game.allies) { a.x = a.post.x; a.y = a.post.y; a.aim = -Math.PI / 2 + rand(-0.15, 0.15); a.moving = false; a.introFire = rand(0.8, 4); }
      p.x = map.playerPost.x; p.y = map.playerPost.y; p.aim = -Math.PI / 2; p.moving = false;
      game.zoomMul = 1.2;
      game.cam.x = 6 * T; game.cam.y = (TY + 0.6) * T;
      game.camTarget = { x: 6 * T, y: (TY + 0.6) * T, panTo: 25 * T };
    } else if (sc.k === 'officer') {
      const o = game.officer;
      o.x = o.post.x; o.y = o.post.y; o.aim = -Math.PI / 2; o.moving = false;
      game.zoomMul = 2.3;
      game.camTarget = { x: o.x, y: o.y - 18 };
      game.cam.x = o.x; game.cam.y = o.y - 18;
    }
  }

  function skipIntro() {
    game.particles = [];
    beginDefence();
  }

  function introFade() {
    // 1 = fully black
    const I = game.intro, sc = INTRO[I.i];
    if (!sc) return 1;
    if (sc.k === 'card' || sc.k === 'title') return 1;
    const fin = sc.k === 'run' ? 1.6 : 0.9;
    return clamp(Math.max(1 - I.t / fin, (I.t - (sc.d - 1.0)) / 1.0), 0, 1);
  }

  function backgroundShell(nearX, spreadX, yMin, yMax) {
    const x = clamp(nearX + rand(-spreadX, spreadX), 40, map.pw - 40);
    const y = rand(yMin, yMax);
    explode(x, y, ET, rand(70, 110), 0);
  }

  function updateIntro(dt) {
    const I = game.intro, sc = INTRO[I.i];
    I.t += dt;
    const TY = map.TY;
    if (sc.k === 'run') {
      let mx = 0;
      for (const s of game.introSquad) {
        s.vx = s.introSpeed; s.vy = Math.sin(game.time * 2 + s.walk) * 6;
        s.x += s.vx * dt; s.y += s.vy * dt;
        map.collide(s, s.r);
        s.moving = true; s.walk += dt * 10; s.moveAng = 0; s.aim = 0.05 * Math.sin(game.time * 3 + s.walk);
        mx += s.x;
      }
      mx /= game.introSquad.length;
      game.camTarget = { x: mx + 140, y: (TY + 1.4) * T };
      game.artyT -= dt;
      if (game.artyT <= 0) {
        game.artyT = rand(0.35, 0.8);
        backgroundShell(game.cam.x + 160, 560, (TY - 7) * T, (TY - 0.9) * T);
      }
      if (Math.random() < dt * 0.8) SFX.play('distant', rand(0.5, 1), rand(-0.8, 0.8));
    } else if (sc.k === 'line') {
      const c = game.camTarget;
      c.x += (c.panTo - c.x) * Math.min(1, dt * 0.35);
      for (const a of game.allies) {
        if (a.kind === 'officer') continue;
        a.introFire -= dt;
        if (a.mg) {
          const m = a.mg;
          m.cool -= dt; m.flash -= dt; m.recoil = Math.max(0, m.recoil - dt * 40);
          if (a.introFire <= 0 && m.burst <= 0) { m.burst = randi(6, 11); m.aim = -Math.PI / 2 + rand(-0.4, 0.4); a.introFire = rand(2, 4); }
          if (m.burst > 0 && m.cool <= 0) { mgShoot(m, 0, 3); m.burst--; m.belt = MG.belt; }
          a.aim = m.aim;
          continue;
        }
        if (a.introFire <= 0) {
          a.introFire = rand(1.5, 4.5);
          a.aim = -Math.PI / 2 + rand(-0.3, 0.3);
          fire(a, a.weapon, { err: 2, dmg: 0 });
          a.weapon.mag = a.weapon.def.mag;
        }
        a.cool -= dt; a.recoil = Math.max(0, a.recoil - dt * 40); a.flash -= dt;
      }
      game.artyT -= dt;
      if (game.artyT <= 0) {
        game.artyT = rand(0.6, 1.3);
        backgroundShell(game.cam.x, 600, (TY - 9) * T, (TY - 1.5) * T);
      }
    } else if (sc.k === 'officer') {
      const o = game.officer;
      if (!I.said && I.t > 0.9) {
        I.said = true;
        shout(o, 'Stand your ground!', 3.6);
        SFX.play('trenchwhistle', 0.9);
      }
      o.aim = -Math.PI / 2 + (I.t > 0.9 ? Math.sin(I.t * 2) * 0.12 : 0);
      game.artyT -= dt;
      if (game.artyT <= 0) { game.artyT = rand(1.2, 2); SFX.play('distant', rand(0.4, 0.9), rand(-0.8, 0.8)); game.horizonFlash = 0.3; }
    }
    if (I.t >= sc.d) nextScene();
  }

  // ------------------------------------------------------------------ outro
  // After wave 6: while the line is busy firing, an enemy infiltrator slips into the trench
  // and knifes the officer; the player turns and drops him with the pistol. Then the demo card.
  function startOutro() {
    const TY = map.TY, p = game.player;
    if (game.score > game.best) { game.best = game.score; store.set('ef_best', game.score); }
    game.state = 'outro';
    game.bullets = []; game.grenades = []; game.strikes = []; game.drops = []; game.speech = []; game.banner = null;
    game.pickups = game.pickups.filter((k) => k.type !== 'weapon');
    if (!game.officer.alive) { game.officer = makeAlly('officer', map.officerPost); game.allies.push(game.officer); }
    for (const a of game.allies) {
      a.path = []; a.x = a.post.x; a.y = a.post.y; a.moving = false; a.vx = a.vy = 0;
      a.aim = -Math.PI / 2 + (a.x < game.officer.x ? -0.45 : 0.45) + rand(-0.2, 0.2);
      a.outroFire = rand(0.2, 1.5);
    }
    for (const m of game.mgs) if (m.gunner && m.gunner.alive) { m.gunner.x = m.x - Math.cos(m.aim) * 26; m.gunner.y = m.y - Math.sin(m.aim) * 26; }
    p.x = map.playerPost.x; p.y = map.playerPost.y; p.vx = p.vy = 0; p.moving = false; p.slot = 0; p.reload = 0;
    p.aim = -Math.PI / 2 - 0.3; p.hp = Math.max(p.hp, 1);
    const o = game.officer;
    o.aim = -Math.PI / 2; o.x = o.post.x; o.y = o.post.y;
    const sx = o.x + 4.5 * T;
    game.infil = makeSoldier(ET, sx, (TY - 0.7) * T);
    Object.assign(game.infil, { kind: 'infiltrator', knife: true, lunge: 0, aim: Math.PI / 2,
      path: [{ x: sx, y: (TY + 3.1) * T, v: 55 }, { x: o.x + 40, y: o.y + 6, v: 70 }] });
    game.outro = { t: 0, phase: 'busy', pt: 0, shots: 0, statShots: game.shots };
    game.zoomMul = 1.75;
    game.camTarget = { x: o.x + 1.6 * T, y: (TY + 2.6) * T };
    game.cam.x = game.camTarget.x; game.cam.y = game.camTarget.y;
    game.artyT = 0.4;
    SFX.play('wave');
  }

  function endOutro() {
    game.shots = game.outro.statShots; // scripted shots don't count against accuracy
    game.state = 'demo'; game.demoT = 0;
  }

  function backToTitle() {
    game = blankGame('title');
    game.dirtyMap = true; // the battle left wrecks and craters: rebuild before the next run
  }

  function outroFade() {
    const O = game.outro;
    const fin = clamp(1 - O.t / 1.2, 0, 1);
    const fout = O.phase === 'fade' ? clamp(O.pt / 1.4, 0, 1) : 0;
    return Math.max(fin, fout);
  }

  function updateOutro(dt) {
    const O = game.outro, TY = map.TY, p = game.player, o = game.officer, k = game.infil;
    O.t += dt; O.pt += dt;
    // the line keeps up its fire to the north-west and north-east
    const busy = O.phase === 'busy' || O.phase === 'stab';
    for (const a of game.allies) {
      if (!a.alive || a === o) continue;
      a.cool -= dt; a.recoil = Math.max(0, a.recoil - dt * 40); a.flash -= dt;
      if (a.mg) {
        const m = a.mg;
        m.cool -= dt; m.flash -= dt; m.recoil = Math.max(0, m.recoil - dt * 40);
        a.outroFire -= dt;
        if (a.outroFire <= 0 && m.burst <= 0) { m.burst = randi(7, 12); m.aim = -Math.PI / 2 + (m.x < o.x ? -0.5 : 0.5) + rand(-0.2, 0.2); a.outroFire = rand(1.4, 2.6); }
        if (m.burst > 0 && m.cool <= 0) { mgShoot(m, 0, 3); m.burst--; m.belt = MG.belt; }
        a.aim = m.aim; a.x = m.x - Math.cos(m.aim) * 26; a.y = m.y - Math.sin(m.aim) * 26;
        continue;
      }
      a.outroFire -= dt;
      if (a.outroFire <= 0) {
        a.outroFire = rand(0.9, 2.4);
        a.aim = -Math.PI / 2 + (a.x < o.x ? -0.45 : 0.45) + rand(-0.25, 0.25);
        fire(a, a.weapon, { err: 2, dmg: 0 });
        a.weapon.mag = a.weapon.def.mag;
      }
    }
    p.cool -= dt; p.recoil = Math.max(0, p.recoil - dt * 40); p.flash -= dt;
    if (busy && O.phase === 'busy') {
      O.pFire = (O.pFire === undefined ? 1.2 : O.pFire) - dt;
      if (O.pFire <= 0) { O.pFire = rand(1.8, 2.6); p.aim = -Math.PI / 2 - 0.3 + rand(-0.15, 0.15); fire(p, curWeapon(p), {}); curWeapon(p).mag = curWeapon(p).def.mag; }
    }
    game.artyT -= dt;
    if (game.artyT <= 0) { game.artyT = rand(0.9, 1.8); backgroundShell(game.cam.x, 700, (TY - 12) * T, (TY - 5) * T); }
    if (!busy) game.artyT = Math.max(game.artyT, 0.5);
    if (O.t > 0.6 && !O.ordered) { O.ordered = true; shout(o, 'Keep firing! Left and right!', 2.6); }

    // the infiltrator creeps in over the parapet, then along the trench to the officer's back
    if (O.phase === 'busy' && O.t > 1.8 && k.alive) {
      const wp = k.path[0];
      if (wp) {
        const dx = wp.x - k.x, dy = wp.y - k.y, d = Math.hypot(dx, dy);
        if (d < 4) k.path.shift();
        else { k.x += dx / d * wp.v * dt; k.y += dy / d * wp.v * dt; k.moveAng = Math.atan2(dy, dx); k.moving = true; k.walk += dt * wp.v / 14; }
        k.aim += clamp(angDiff(k.aim, Math.atan2(o.y - k.y, o.x - k.x)), -3 * dt, 3 * dt);
      } else { O.phase = 'stab'; O.pt = 0; k.moving = false; }
    }
    if (O.phase === 'stab') {
      k.aim = Math.atan2(o.y - k.y, o.x - k.x);
      k.lunge = O.pt < 0.25 ? O.pt * 48 : Math.max(0, 12 - (O.pt - 0.25) * 30);
      if (!O.stabbed && O.pt > 0.2) {
        O.stabbed = true;
        o.hurt = 0.4; bloodSplat(o.x, o.y, 8, Math.cos(k.aim), Math.sin(k.aim));
        SFX.play('hit', 1); SFX.play('hurt', 0.8);
        shout(o, 'Ngh-!', 1.2);
      }
      if (O.stabbed && o.alive && O.pt > 0.9) {
        o.alive = false;
        game.corpses.push({ x: o.x, y: o.y, aim: k.aim, team: PT, t: -60, officer: true });
        bloodPool(o.x, o.y, 1.1);
      }
      // the player hears it, turns and draws the Luger
      if (O.pt > 1.1) {
        if (p.slot !== 1) { p.slot = 1; SFX.play('reload', 0.6); }
        const want = Math.atan2(k.y - p.y, k.x - p.x);
        p.aim += clamp(angDiff(p.aim, want), -7 * dt, 7 * dt);
        k.aim += clamp(angDiff(k.aim, Math.atan2(p.y - k.y, p.x - k.x)), -2 * dt, 2 * dt);
        const shotAt = [1.75, 2.2];
        if (O.shots < 2 && O.pt > shotAt[O.shots]) {
          p.aim = want;
          fire(p, curWeapon(p), {});
          const b = game.bullets[game.bullets.length - 1];
          if (b) b.range = Math.max(10, Math.hypot(k.x - b.x, k.y - b.y));
          O.shots++;
          k.hurt = 0.2; bloodSplat(k.x, k.y, 5, Math.cos(want), Math.sin(want)); SFX.play('hit', 0.9);
          k.x += Math.cos(want) * 6; k.y += Math.sin(want) * 6;
          if (O.shots === 2) {
            k.alive = false;
            game.corpses.push({ x: k.x, y: k.y, aim: want, team: ET, t: -60 });
            bloodPool(k.x, k.y, 1);
          }
        }
      }
      if (O.pt > 4.4) { O.phase = 'fade'; O.pt = 0; }
    }
    k.hurt -= dt;
    if (O.phase === 'fade' && O.pt > 1.6) endOutro();
  }

  function drawOutroOverlay(g) {
    const bar = Math.round(H * 0.1);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, bar); g.fillRect(0, H - bar, W, bar);
    const f = outroFade();
    if (f > 0) { g.fillStyle = `rgba(0,0,0,${f})`; g.fillRect(0, 0, W, H); }
    g.globalAlpha = 0.55;
    txt(g, 'Space / click to skip', W - 20, H - bar / 2 + 5, 12, '#bba98a', 'right', false);
    g.globalAlpha = 1;
  }

  function drawDemoEnd(g) {
    const t = game.demoT;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.globalAlpha = clamp((t - 0.4) / 1.2, 0, 1);
    const size = Math.min(64, W / 14);
    g.font = `${size}px ${CARD_FONT}`; g.fillStyle = '#e9dcbc';
    g.fillText('Demo in Progress', W / 2, H / 2 + size * 0.3);
    g.fillStyle = 'rgba(200,170,110,0.8)';
    g.fillRect(W / 2 - size * 3, H / 2 + size * 0.6, size * 6, 1.5);
    g.globalAlpha = clamp((t - 2.2) / 1, 0, 1);
    const acc = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    txt(g, `Score ${game.score}    Kills ${game.kills}    Accuracy ${acc}%`, W / 2, H / 2 + size + 30, 14, '#bba98a', 'center', false);
    if (t > 3) txt(g, 'Click to return to the title', W / 2, H / 2 + size + 60, 13, '#8a7c62', 'center', false);
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ waves
  function composeWave(n) {
    const q = [];
    const count = 6 + n * 3;
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      let t = 'rifle';
      if (n >= 2 && r < 0.35) t = Math.random() < 0.5 ? 'smg' : 'smg2';
      if (n >= 3 && r > 0.75) t = 'assault';
      if (n >= 4 && r > 0.93) t = 'sniper';
      if (n === 1 && i > 5) t = 'smg';
      q.push(t);
    }
    if (n >= 3) q.splice(randi(0, q.length - 1), 0, 'officer');
    if (n >= 6) q.splice(randi(0, q.length - 1), 0, 'officer');
    const tanks = n >= 3 ? Math.floor((n - 1) / 2) : 0;
    for (let i = 0; i < tanks; i++) q.splice(randi(Math.floor(q.length / 3), q.length), 0, 'tank');
    return q;
  }

  function startWave() {
    game.wave++;
    game.queue = composeWave(game.wave);
    game.spawnT = 1;
    const tanks = game.queue.filter((t) => t === 'tank').length;
    banner('WAVE ' + game.wave, tanks ? `${game.queue.length - tanks} infantry and ${tanks} tank${tanks > 1 ? 's' : ''} attacking` : `${game.queue.length} infantry attacking`, 3);
    SFX.play('wave');
    SFX.play('trenchwhistle', 0.5);
    shout(game.officer, game.wave === 1 ? 'Stand your ground!' : pick(SHOUTS));
  }

  function spawnPoint(isTank) {
    const p = game.player, TY = map.TY;
    const cands = [];
    if (isTank) {
      for (const x of [map.roadX + 0.5, 9, 22, 37, 50]) cands.push({ x: x * T, y: T * 0.6 });
    } else {
      for (let i = 0; i < 40; i++) {
        const side = Math.random();
        let x, y;
        if (side < 0.7) { x = rand(2, map.w - 2) * T; y = T * 0.6; }
        else if (side < 0.85) { x = map.pw - T * 0.6; y = rand(1, TY - 6) * T; }
        else { x = T * 0.6; y = rand(1, TY - 6) * T; }
        const tx = (x / T) | 0, ty = (y / T) | 0;
        if (map.blocked[map.idx(tx, ty)]) continue;
        cands.push({ x, y });
      }
    }
    const ok = cands.filter((c) => Math.hypot(c.x - p.x, c.y - p.y) > 600);
    return pick(ok.length ? ok : cands);
  }

  function spawnEnemy(type) {
    const sp = spawnPoint(type === 'tank');
    const scale = 1 + (game.wave - 1) * 0.06;
    if (type === 'tank') {
      const big = game.wave >= 7 && Math.random() < 0.4;
      const t = {
        kind: 'tank', team: ET, x: sp.x, y: sp.y, r: big ? 34 : 30, angle: Math.PI / 2,
        hp: (big ? 1600 : 1100) * (1 + (game.wave - 3) * 0.08), maxHp: 0, speed: big ? 36 : 46, gunT: 3, mgT: 2, mgBurst: 0,
        alive: true, flash: 0, hurt: 0, sprite: big ? 'kv1' : pick(['t34', 't34b', 't34c']), engineT: 0, smokeT: 0, track: 0, big,
        holdY: rand(map.TY - 8, map.TY - 5) * T, holdX: rand(3, map.w - 3) * T,
      };
      t.maxHp = t.hp;
      game.enemies.push(t);
      floatText(sp.x, sp.y + 40, 'TANK!', '#ff6040');
      shout(game.officer, 'Tank! Get the grenades ready!');
      return;
    }
    const A = ENEMY[type];
    const e = makeSoldier(ET, sp.x, sp.y);
    Object.assign(e, {
      kind: type, A, hp: A.hp * scale, maxHp: A.hp * scale, weapon: newWeapon(A.weapon), speed: A.speed * rand(0.9, 1.1),
      prefer: rand(A.range[0], A.range[1]), burst: 0, fireT: rand(0.8, 1.8), strafe: Math.random() < 0.5 ? 1 : -1,
      strafeT: rand(1, 3), nadeT: rand(6, 14), aimT: 0, stuckT: 0, lastX: sp.x, lastY: sp.y, aim: Math.PI / 2,
    });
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
      const alive = game.enemies.length;
      if (game.spawnT <= 0 && alive < 8 + game.wave * 1.5) {
        spawnEnemy(game.queue.shift());
        game.spawnT = rand(0.6, 1.5) / (1 + game.wave * 0.05);
      }
    } else if (!game.enemies.length) {
      if (game.wave === 6) { startOutro(); return; }
      game.intermission = 15;
      game.score += 500 * game.wave;
      banner('WAVE ' + game.wave + ' REPELLED', 'Reinforcements and supplies on the way. [Enter] to face the next wave early', 4);
      supplyDrop();
      reinforce();
      const p = game.player;
      p.hp = Math.min(p.maxHp, p.hp + 20);
      shout(game.officer, pick(['Well done, men!', 'They will be back. Reload!', 'Good shooting!']));
    }
  }

  function reinforce() {
    const TY = map.TY;
    const held = new Set(game.allies.map((a) => a.post));
    const free = map.posts.map((post, i) => ({ post, i })).filter((o) => !held.has(o.post));
    if (!game.officer.alive) free.push({ post: map.officerPost, i: -1 });
    free.forEach((o, k) => {
      const a = makeAlly(o.i < 0 ? 'officer' : POST_TYPES[o.i % POST_TYPES.length], o.post);
      const cx = map.commX.reduce((b, c) => (Math.abs(c * T - o.post.x) < Math.abs(b * T - o.post.x) ? c : b));
      a.x = (cx + 0.5) * T; a.y = (map.h - 5 + k * 0.9) * T;
      a.path = [{ x: (cx + 0.5) * T, y: (TY + 3.2) * T }, { x: o.post.x, y: o.post.y }];
      game.allies.push(a);
      if (o.i < 0) game.officer = a;
    });
    if (free.length) floatText(game.player.x, game.player.y - 40, `${free.length} reinforcement${free.length > 1 ? 's' : ''} moving up`, '#c8d8a0');
  }

  function supplyDrop() {
    const p = game.player, TY = map.TY;
    let x = p.x, y = p.y;
    const inTrench = p.y > (TY + 1.5) * T && p.y < (TY + 5) * T;
    for (let i = 0; i < 30; i++) {
      if (inTrench) { x = clamp(p.x + rand(-200, 200), 80, map.pw - 80); y = (TY + 3.3) * T; }
      else {
        const a = rand(0, TAU), r = rand(110, 220);
        x = clamp(p.x + Math.cos(a) * r, 80, map.pw - 80); y = clamp(p.y + Math.sin(a) * r, 80, map.ph - 80);
      }
      if (Math.abs(x - p.x) > 70 && !map.blocked[map.idx((x / T) | 0, (y / T) | 0)]) break;
    }
    game.drops.push({ x, y, t: 2.6, max: 2.6 });
  }

  function landDrop(d) {
    dust(d.x, d.y, 18);
    SFX.play('clank', 1);
    const pool = SUPPLY_POOL.filter((id) => !game.player.weapons.some((w) => w.def.id === id));
    const wid = pick(pool.length ? pool : SUPPLY_POOL);
    game.pickups.push({ type: 'weapon', x: d.x, y: d.y, w: newWeapon(wid), t: 60, crate: true });
    game.pickups.push({ type: 'ammo', x: d.x + 36, y: d.y + 4, t: 60 });
    game.pickups.push({ type: 'medkit', x: d.x - 34, y: d.y + 4, t: 60 });
    game.pickups.push({ type: 'grenades', x: d.x + 70, y: d.y + 6, t: 60 });
    floatText(d.x, d.y - 30, 'Supplies: ' + WEAPONS[wid].name, '#ffe08a');
  }

  // ------------------------------------------------------------------ artillery
  function updateArtillery(dt) {
    const TY = map.TY;
    // the wider battle: shells falling far out in no-man's land
    game.artyT -= dt;
    if (game.artyT <= 0) {
      game.artyT = rand(3, 7);
      backgroundShell(game.cam.x, 700, T, (TY - 11) * T);
    }
    // from wave 3 enemy guns range on the trench, with a whistle and a marker as warning
    if (game.wave >= 3 && game.intermission <= 0) {
      game.strikeT -= dt;
      if (game.strikeT <= 0) {
        game.strikeT = rand(13, 22) / (1 + game.wave * 0.04);
        const victims = [game.player, ...game.allies].filter((s) => s.alive);
        const v = pick(victims);
        const x = clamp(v.x + rand(-70, 70), 40, map.pw - 40), y = clamp(v.y + rand(-50, 50), 40, map.ph - 40);
        game.strikes.push({ x, y, t: 1.7, max: 1.7 });
        playAt('whistle', x, y, 1.4);
      }
    }
    for (const s of game.strikes) {
      s.t -= dt;
      if (s.t <= 0) { s.dead = true; explode(s.x, s.y, ET, 95, 70); }
    }
    game.strikes = game.strikes.filter((s) => !s.dead);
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
    const w = curWeapon(s);
    if (!w || s.reload > 0 || w.mag >= w.def.mag || w.reserve <= 0) return;
    s.reload = w.def.reload;
    SFX.play('reload');
  }

  function finishReload(s, w) {
    const need = w.def.mag - w.mag, take = Math.min(need, w.reserve);
    w.mag += take; w.reserve -= take;
    SFX.play('reloadDone');
  }

  // geometry of the gun in a soldier's hands
  const GUN_SCALE = 0.8;
  function muzzle(s, w) {
    const a = ATLAS[w.def.sprite];
    const len = a[2] * GUN_SCALE - 4 - (s.recoil || 0);
    const c = Math.cos(s.aim), sn = Math.sin(s.aim);
    return { x: s.x + c * len - sn * 4, y: s.y + sn * len + c * 4 };
  }

  function fire(s, w, opts) {
    const d = w.def;
    const isP = s === game.player;
    const m = muzzle(s, w);
    const blocked = map.raycast(s.x, s.y, m.x, m.y, true);
    const ox = blocked ? s.x : m.x, oy = blocked ? s.y : m.y;
    const spread = (isP ? d.spread * (s.moving ? 1.6 : 1) : d.spread + opts.err) * Math.PI / 180;
    const a = s.aim + gauss() * spread;
    const speed = isP ? d.speed : d.speed * (s.team === PT ? 0.85 : 0.62);
    game.bullets.push({
      x: ox, y: oy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, team: s.team,
      dmg: isP ? d.dmg : opts.dmg, range: d.range * (isP ? 1 : 1.1), traveled: 0, pierce: isP ? (d.pierce || 0) : 0,
      hit: [], big: d.sound === 'rifle', owner: s, wdef: d, byPlayer: isP, lucky: s.team === ET && Math.random() < 0.22,
    });
    w.mag--;
    s.cool = 60 / d.rpm;
    s.recoil = d.sound === 'rifle' ? 7 : 3.5;
    s.flash = 0.06;
    const c = Math.cos(s.aim), sn = Math.sin(s.aim);
    game.particles.push({ type: 'casing', x: s.x + c * 10, y: s.y + sn * 10, vx: -sn * rand(60, 120) + rand(-20, 20), vy: c * rand(60, 120) + rand(-20, 20), life: 1.6, max: 1.6, rot: rand(0, TAU), vr: rand(-15, 15) });
    smokePuff(m.x, m.y, d.sound === 'rifle' ? 3 : 1, 0.35);
    playAt(d.sound, s.x, s.y, isP ? 1 : 0.75);
    if (isP) {
      game.shots++;
      game.cam.shake = Math.max(game.cam.shake, d.sound === 'rifle' ? 5 : 2.2);
      if (d.bolt && w.mag > 0) { s.boltT = 0.55; setTimeout(() => SFX.play('bolt', 0.8), 260); }
    }
  }

  function playAt(name, x, y, boost) {
    const c = (game.state === 'intro' || game.state === 'outro') ? game.cam : game.player;
    const d = Math.hypot(x - c.x, y - c.y);
    const v = clamp(1 - d / 1600, 0, 1) * (boost || 1);
    SFX.play(name, v * v, clamp((x - c.x) / 700, -0.8, 0.8));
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
    const sprint = (keys.ShiftLeft || keys.ShiftRight) && len > 0 && p.stamina > 0.05 && !mouse.down;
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
      else if (mouse.pressed) {
        SFX.play('empty');
        const o = p.weapons[1 - p.slot];
        if (o && o.mag + o.reserve > 0) swapWeapon();
      }
    }
    if (mouse.rpressed) throwPlayerGrenade();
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
    const d = Math.min(400, Math.hypot(mouse.wx - p.x, mouse.wy - p.y));
    throwGrenade(p, p.x + Math.cos(p.aim) * d, p.y + Math.sin(p.aim) * d, 'stick');
    SFX.play('throw');
  }

  function throwGrenade(s, tx, ty, kind) {
    const d = Math.hypot(tx - s.x, ty - s.y);
    const flight = clamp(d / 420, 0.35, 0.95);
    game.grenades.push({ x: s.x, y: s.y, vx: (tx - s.x) / flight, vy: (ty - s.y) / flight, z: 0, vz: 260 * flight, fuse: s.team === PT ? 1.9 : 2.1, team: s.team, kind, rot: 0, landed: false });
  }

  // nearest living, visible member of a list
  function nearestVisible(from, list, range) {
    const cands = [];
    for (const t of list) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - from.x, t.y - from.y);
      if (d < range) cands.push({ t, d });
    }
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands.slice(0, 5)) if (map.los(from.x, from.y, c.t.x, c.t.y, true)) return c;
    return null;
  }

  function defenders() { return game.player.alive ? [game.player, ...game.allies] : game.allies; }

  // ------------------------------------------------------------------ allies
  function updateAllies(dt) {
    for (const a of game.allies) {
      if (!a.alive) continue;
      const A = a.A, w = a.weapon;
      a.cool -= dt; a.recoil = Math.max(0, a.recoil - dt * 40); a.flash -= dt; a.hurt -= dt;
      if (a.mg && !a.path.length && Math.hypot(a.post.x - a.x, a.post.y - a.y) < 40) { updateMG(a.mg, a, dt); continue; }
      // move along the reinforcement path, then hold the post
      let goal = a.path.length ? a.path[0] : a.post;
      let gd = Math.hypot(goal.x - a.x, goal.y - a.y);
      if (a.path.length && gd < 14) { a.path.shift(); goal = a.path.length ? a.path[0] : a.post; gd = Math.hypot(goal.x - a.x, goal.y - a.y); }
      if (gd > 8) {
        const sp = a.path.length ? 130 : 90;
        a.vx = (goal.x - a.x) / gd * sp; a.vy = (goal.y - a.y) / gd * sp;
        a.moveAng = Math.atan2(a.vy, a.vx);
      } else { a.vx *= 0.7; a.vy *= 0.7; }
      a.slowF = a.slowF || 1;
      a.x += a.vx * dt * a.slowF; a.y += a.vy * dt * a.slowF;
      a.slowF = map.collide(a, a.r);
      const spd = Math.hypot(a.vx, a.vy);
      a.moving = spd > 15;
      if (a.moving) a.walk += dt * spd / 14;

      a.seenT -= dt;
      if (a.seenT <= 0) { a.seenT = rand(0.25, 0.4); const r = nearestVisible(a, game.enemies, A.range * 1.15); a.tgt = r ? r.t : null; a.tgtD = r ? r.d : 0; }
      const t = a.tgt && a.tgt.alive ? a.tgt : null;
      const want = t ? Math.atan2(t.y - a.y, t.x - a.x) : (a.path.length && a.moving ? a.moveAng : -Math.PI / 2);
      a.aim += clamp(angDiff(a.aim, want), -4 * dt, 4 * dt);
      if (a.reload > 0) { a.reload -= dt; if (a.reload <= 0) w.mag = w.def.mag; continue; }
      if (w.mag <= 0) { a.reload = w.def.reload * 1.2; continue; }
      a.fireT -= dt;
      if (t && !a.path.length && Math.abs(angDiff(a.aim, want)) < 0.2 && a.tgtD < A.range) {
        if (a.fireT <= 0 && a.burst <= 0) a.burst = randi(A.burst[0], A.burst[1]);
        if (a.burst > 0 && a.cool <= 0) {
          fire(a, w, { err: A.err, dmg: A.dmg });
          a.burst--;
          if (a.burst <= 0) a.fireT = rand(A.pause[0], A.pause[1]);
        }
      } else a.burst = 0;
    }
  }

  function mgShoot(m, dmg, err) {
    const c = Math.cos(m.aim), sn = Math.sin(m.aim);
    const mx = m.x + c * 40, my = m.y + sn * 40;
    const a = m.aim + gauss() * err * Math.PI / 180;
    game.bullets.push({
      x: mx, y: my, vx: Math.cos(a) * MG.speed, vy: Math.sin(a) * MG.speed, team: PT, dmg, range: MG.range, traveled: 0, pierce: 1,
      hit: [], big: true, owner: m.gunner, wdef: { sound: 'smg' }, byPlayer: false, lucky: false,
    });
    m.belt--; m.cool = 60 / MG.rpm; m.flash = 0.05; m.recoil = 3;
    m.shot++;
    game.particles.push({ type: 'casing', x: m.x + c * 4, y: m.y + sn * 4, vx: -sn * rand(50, 100) + rand(-20, 20), vy: c * rand(50, 100) + rand(-20, 20), life: 1.4, max: 1.4, rot: rand(0, TAU), vr: rand(-15, 15) });
    if (m.shot % 2 === 0) smokePuff(mx, my, 1, 0.4);
    playAt('assault', m.x, m.y, 0.65);
  }

  function updateMG(m, a, dt) {
    const A = a.A;
    m.cool -= dt; m.flash -= dt; m.recoil = Math.max(0, m.recoil - dt * 40);
    // the gunner sits behind the gun and moves with it
    const c = Math.cos(m.aim), sn = Math.sin(m.aim);
    a.x += (m.x - c * 26 - a.x) * Math.min(1, dt * 8); a.y += (m.y - sn * 26 - a.y) * Math.min(1, dt * 8);
    a.aim = m.aim; a.moving = false;
    if (m.reload > 0) { m.reload -= dt; if (m.reload <= 0) m.belt = MG.belt; return; }
    if (m.belt <= 0) { m.reload = MG.reload; playAt('reload', m.x, m.y, 0.6); return; }
    a.seenT -= dt;
    if (a.seenT <= 0) {
      a.seenT = rand(0.2, 0.35);
      const inArc = game.enemies.filter((e) => e.alive && e.kind !== 'tank' && Math.abs(angDiff(-Math.PI / 2, Math.atan2(e.y - m.y, e.x - m.x))) < MG.arc);
      const r = nearestVisible(m, inArc, A.range);
      a.tgt = r ? r.t : null;
    }
    const t = a.tgt && a.tgt.alive ? a.tgt : null;
    const want = t ? Math.atan2(t.y - m.y, t.x - m.x) : -Math.PI / 2;
    m.aim += clamp(angDiff(m.aim, want), -2.4 * dt, 2.4 * dt);
    m.fireT -= dt;
    if (t && Math.abs(angDiff(m.aim, want)) < 0.12) {
      if (m.fireT <= 0 && m.burst <= 0) m.burst = randi(A.burst[0], A.burst[1]);
    } else if (!t) m.burst = 0;
    if (m.burst > 0 && m.cool <= 0) {
      mgShoot(m, A.dmg, A.err);
      m.burst--;
      if (m.burst <= 0) m.fireT = rand(A.pause[0], A.pause[1]);
    }
  }

  // MG 42 on its bipod, resting on the parapet; seen from above
  function drawMG(g, m) {
    g.save();
    g.translate(m.x, m.y);
    // the gunner's seat: an ammunition crate on the duckboards
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-11, 20, 24, 14);
    g.fillStyle = '#6a5034'; g.fillRect(-12, 18, 24, 13);
    g.fillStyle = '#4a3624'; g.fillRect(-12, 18, 24, 2); g.fillRect(-1, 18, 2, 13);
    // sandbag horseshoe built up on the parapet around the gun
    const bags = [[-34, 2, 0.5], [-30, -12, 0.9], [-19, -23, 0.35], [-6, -28, 0], [7, -28, 0], [20, -23, -0.35], [31, -12, -0.9], [35, 2, -0.5]];
    for (const [bx, by, r] of bags) {
      g.save(); g.translate(bx, by); g.rotate(r);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(2, 3, 11, 6.5, 0, 0, TAU); g.fill();
      g.fillStyle = '#c4ab7e'; g.strokeStyle = '#7d6847'; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(0, 0, 11, 6.5, 0, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,240,200,0.25)'; g.beginPath(); g.ellipse(-2, -2, 6, 2.5, 0, 0, TAU); g.fill();
      g.restore();
    }
    // ammunition box beside the gun
    g.fillStyle = '#4b5240'; g.fillRect(-26, 4, 12, 9);
    g.fillStyle = '#2f3428'; g.fillRect(-26, 4, 12, 2);
    g.rotate(m.aim);
    g.scale(1.3, 1.3);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-14, -1, 50, 6);
    g.translate(-m.recoil, 0);
    // bipod legs
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(24, 0); g.lineTo(30, -7); g.moveTo(24, 0); g.lineTo(30, 7); g.stroke();
    // belt feeding in from the left
    g.fillStyle = '#c9a24a';
    for (let i = 0; i < 5; i++) g.fillRect(-2 + i * 0.5, -6 - i * 2.2, 2.2, 1.6);
    // stock, receiver, perforated barrel jacket, muzzle
    g.fillStyle = '#26231f'; g.fillRect(-16, -2.5, 11, 5);
    g.fillStyle = '#3a3c3a'; g.fillRect(-6, -3.5, 16, 7);
    g.fillStyle = '#555a56'; g.fillRect(-4, -2.5, 8, 2);
    g.fillStyle = '#323432'; g.fillRect(10, -2.6, 22, 5.2);
    g.fillStyle = '#121212'; for (let x = 12; x < 30; x += 4) g.fillRect(x, -1.2, 2, 2.4);
    g.fillStyle = '#1a1a1a'; g.fillRect(32, -1.8, 6, 3.6);
    if (m.flash > 0) {
      g.fillStyle = 'rgba(255,220,120,0.95)';
      g.beginPath(); g.moveTo(38, -4); g.lineTo(38 + rand(10, 18), 0); g.lineTo(38, 4); g.fill();
      g.fillStyle = 'rgba(255,255,220,0.9)'; g.beginPath(); g.arc(40, 0, 3.5, 0, TAU); g.fill();
    }
    g.restore();
  }

  // Friendly armour stays dug in behind the rear wall and lobs shells over the trench,
  // preferring enemy tanks. Shells are aimed at a point, so they clear the earthworks.
  function updatePanzers(dt) {
    const TY = map.TY;
    for (const z of game.panzers) {
      z.flash -= dt;
      z.seenT -= dt;
      if (z.seenT <= 0) {
        z.seenT = rand(0.4, 0.7);
        // sitting on higher ground with spotters, they see over wrecks and cover
        const nearest = (list, range) => {
          let best = null, bd = range;
          for (const e of list) { const d = Math.hypot(e.x - z.x, e.y - z.y); if (d < bd) { bd = d; best = e; } }
          return best;
        };
        const far = game.enemies.filter((e) => e.alive && e.y < (TY - 3) * T);
        z.tgt = nearest(far.filter((e) => e.kind === 'tank'), 1200) || nearest(far, 900);
      }
      const t = z.tgt && z.tgt.alive ? z.tgt : null;
      const want = t ? Math.atan2(t.y - z.y, t.x - z.x) : -Math.PI / 2;
      z.angle += clamp(angDiff(z.angle, want), -0.6 * dt, 0.6 * dt);
      z.gunT -= dt;
      if (t && z.gunT <= 0 && Math.abs(angDiff(z.angle, want)) < 0.06) {
        z.gunT = rand(5, 7.5);
        const mx = z.x + Math.cos(z.angle) * 62, my = z.y + Math.sin(z.angle) * 62;
        const lead = t.kind === 'tank' ? 0.4 : 0;
        const ax = t.x + Math.cos(t.angle || 0) * (t.speedNow || 0) * lead + rand(-18, 18), ay = t.y + Math.sin(t.angle || 0) * (t.speedNow || 0) * lead + rand(-18, 18);
        const a = Math.atan2(ay - my, ax - mx);
        game.bullets.push({ x: mx, y: my, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, team: PT, dmg: 0, shell: true, lob: true, range: Math.hypot(ax - mx, ay - my), traveled: 0, pierce: 0, hit: [], owner: z });
        z.flash = 0.12;
        smokePuff(mx, my, 6, 1);
        playAt('tankgun', z.x, z.y, 1.1);
        game.cam.shake = Math.max(game.cam.shake, 3);
      }
    }
  }

  function damageAlly(a, amount) {
    if (!a.alive || amount <= 0) return;
    a.hp -= amount; a.hurt = 0.2;
    bloodSplat(a.x, a.y, 2);
    if (a.hp <= 0) {
      a.alive = false;
      game.corpses.push({ x: a.x, y: a.y, aim: rand(0, TAU), team: PT, t: 0, officer: a.kind === 'officer' });
      bloodPool(a.x, a.y, 1);
      floatText(a.x, a.y - 24, a.kind === 'officer' ? 'Officer down!' : 'Comrade down', '#e0a080');
      if (a.kind !== 'officer' && game.officer.alive && Math.random() < 0.5) shout(game.officer, pick(['Close the gap!', 'Man down! Keep firing!', 'Hold them!']));
    }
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
    for (const z of game.panzers) {
      const dx = p.x - z.x, dy = p.y - z.y, rr = p.r + z.r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.y += dy / d * (rr - d); }
    }
    for (const e of game.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'tank') updateTank(e, dt); else updateInfantry(e, dt, officers);
    }
    // separation between everyone on the field
    const list = game.enemies.concat(game.allies);
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]; if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.01) {
          const d = Math.sqrt(d2), push = (rr - d) / 2, nx = dx / d, ny = dy / d;
          const wa = a.kind === 'tank' ? 0.1 : 1, wb = b.kind === 'tank' ? 0.1 : 1;
          a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * wb; b.y += ny * push * wb;
          if (a.kind === 'tank' && b.team === PT && a.speedNow > 15) damageAlly(b, dt * 60);
          if (b.kind === 'tank' && a.team === PT && b.speedNow > 15) damageAlly(a, dt * 60);
        }
      }
      for (const z of game.panzers) {
        const dx = a.x - z.x, dy = a.y - z.y, rr = a.r + z.r, d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.01) { const d = Math.sqrt(d2); a.x += dx / d * (rr - d); a.y += dy / d * (rr - d); }
      }
      if (!p.alive) continue;
      const dx = p.x - a.x, dy = p.y - a.y, rr = a.r + p.r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) {
        const d = Math.sqrt(d2), push = rr - d;
        if (a.kind === 'tank') { p.x += dx / d * push; p.y += dy / d * push; if (a.speedNow > 15) damagePlayer(dt * 60); }
        else { a.x -= dx / d * push * 0.6; a.y -= dy / d * push * 0.6; p.x += dx / d * push * 0.4; p.y += dy / d * push * 0.4; }
      }
    }
  }

  function updateInfantry(e, dt, officers) {
    const p = game.player, A = e.A, w = e.weapon;
    e.cool -= dt; e.recoil = Math.max(0, e.recoil - dt * 40); e.flash -= dt; e.hurt -= dt;
    e.seenT = (e.seenT || 0) - dt;
    if (e.seenT <= 0) {
      e.seenT = 0.2 + Math.random() * 0.12;
      const r = nearestVisible(e, defenders(), 900);
      e.tgt = r ? r.t : null; e.canSee = !!r;
    }
    const tgt = e.tgt && e.tgt.alive ? e.tgt : p;
    const d = dist(e, tgt);
    const inspired = officers.some((o) => o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 260);
    const rate = inspired ? 1.35 : 1;

    // movement: close on the trench, then fight from the preferred range
    let tx = 0, ty = 0;
    if (e.canSee && d < e.prefer) {
      e.strafeT -= dt;
      if (e.strafeT <= 0) { e.strafe *= -1; e.strafeT = rand(1.2, 3); }
      const a = Math.atan2(tgt.y - e.y, tgt.x - e.x);
      tx = -Math.sin(a) * e.strafe * 0.55; ty = Math.cos(a) * e.strafe * 0.55;
      if (d < e.prefer * 0.55) { tx -= Math.cos(a) * 0.8; ty -= Math.sin(a) * 0.8; }
      if (A.laser && e.aimT > 0) { tx = 0; ty = 0; }
    } else {
      const s = map.nextStep(field, map.blocked, e.x, e.y);
      let gx = s.x, gy = s.y;
      if (e.canSee && d < 700) { gx = tgt.x; gy = tgt.y; }
      const a = Math.atan2(gy - e.y, gx - e.x);
      tx = Math.cos(a); ty = Math.sin(a);
    }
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

    const want = Math.atan2(tgt.y + tgt.vy * 0.15 - e.y, tgt.x + tgt.vx * 0.15 - e.x);
    const turn = (e.canSee ? 5 : 3) * dt;
    e.aim += clamp(angDiff(e.aim, e.canSee ? want : e.moveAng), -turn, turn);

    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) w.mag = w.def.mag; return; }
    if (w.mag <= 0) { e.reload = w.def.reload * 1.2; return; }

    e.fireT -= dt * rate;
    if (e.canSee && d < A.range[1] * 1.25 && Math.abs(angDiff(e.aim, want)) < 0.25) {
      if (A.laser) {
        if (e.fireT <= 0 && e.aimT <= 0) e.aimT = A.laser;
        if (e.aimT > 0) {
          e.aimT -= dt;
          if (e.aimT <= 0) { fire(e, w, { err: A.err, dmg: A.dmg }); e.fireT = rand(A.pause[0], A.pause[1]); }
        }
      } else if (e.fireT <= 0 && e.burst <= 0) e.burst = randi(A.burst[0], A.burst[1]);
      if (e.burst > 0 && e.cool <= 0) {
        fire(e, w, { err: A.err + (tgt.moving ? 2 : 0), dmg: A.dmg });
        e.burst--;
        if (e.burst <= 0) e.fireT = rand(A.pause[0], A.pause[1]);
      }
    } else {
      e.burst = 0;
      if (A.laser) e.aimT = 0;
    }

    e.nadeT -= dt;
    if (game.wave >= 3 && e.nadeT <= 0 && e.canSee && d > 140 && d < 400 && (e.kind === 'rifle' || e.kind === 'assault' || e.kind === 'officer')) {
      e.nadeT = rand(10, 18);
      throwGrenade(e, tgt.x + rand(-40, 40), tgt.y + rand(-40, 40), 'rgd');
      playAt('throw', e.x, e.y);
    }
  }

  function updateTank(t, dt) {
    const p = game.player;
    t.flash -= dt; t.hurt -= dt;
    t.seenT = (t.seenT || 0) - dt;
    if (t.seenT <= 0) { t.seenT = 0.3; const r = nearestVisible(t, defenders(), 1000); t.tgt = r ? r.t : null; t.canSee = !!r; }
    const tgt = t.tgt && t.tgt.alive ? t.tgt : p;
    const d = dist(t, tgt);
    let targetAng, move = true;
    if (t.y >= t.holdY - 4) {
      // on the firing line: stop, face the trench and shoot it out
      move = false;
      targetAng = t.canSee ? Math.atan2(tgt.y - t.y, tgt.x - t.x) : Math.PI / 2;
    } else if (t.canSee && d < 430) { targetAng = Math.atan2(tgt.y - t.y, tgt.x - t.x); move = d > 260; }
    else if (t.y > t.holdY - 4 * T) {
      // last stretch: roll straight toward its chosen spot on the line
      targetAng = Math.atan2(t.holdY - t.y, clamp(t.holdX, t.x - 2 * T, t.x + 2 * T) - t.x);
    } else {
      const s = map.nextStep(tankField, map.tankBlocked, t.x, t.y);
      targetAng = Math.atan2(s.y - t.y, s.x - t.x);
      if (t.canSee && d < 650) targetAng = Math.atan2(tgt.y - t.y, tgt.x - t.x);
    }
    const da = angDiff(t.angle, targetAng);
    t.angle += clamp(da, -1.1 * dt, 1.1 * dt);
    const sp = move && Math.abs(da) < 0.9 ? t.speed : 0;
    t.speedNow = sp;
    t.slowF = t.slowF || 1;
    t.x += Math.cos(t.angle) * sp * dt * t.slowF; t.y += Math.sin(t.angle) * sp * dt * t.slowF;
    map.collide(t, t.r * 0.8, true);
    if (t.y > t.holdY) t.y = t.holdY;
    t.slowF = map.isParapet((t.x / T) | 0, (t.y / T) | 0) ? 0.6 : 1;
    if (sp > 0) {
      t.track += sp * dt;
      if (t.track > 18) {
        t.track = 0;
        decalCtx.save(); decalCtx.translate(t.x, t.y); decalCtx.rotate(t.angle);
        decalCtx.fillStyle = 'rgba(40,28,18,0.16)';
        decalCtx.fillRect(-30, -24, 8, 9); decalCtx.fillRect(-30, 15, 8, 9);
        decalCtx.restore();
      }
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
    t.gunT -= dt;
    const facing = Math.abs(angDiff(t.angle, Math.atan2(tgt.y - t.y, tgt.x - t.x))) < 0.2;
    if (t.canSee && facing && t.gunT <= 0 && d < 750) {
      t.gunT = rand(3.2, 4.4);
      const mx = t.x + Math.cos(t.angle) * 58, my = t.y + Math.sin(t.angle) * 58;
      const a = t.angle + gauss() * 0.04;
      game.bullets.push({ x: mx, y: my, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, team: ET, dmg: 0, shell: true, range: Math.min(d + 60, 800), traveled: 0, pierce: 0, hit: [], owner: t, lucky: true });
      t.flash = 0.12;
      smokePuff(mx, my, 6, 1);
      playAt('tankgun', t.x, t.y, 1.2);
      game.cam.shake = Math.max(game.cam.shake, 6);
    }
    t.mgT -= dt;
    if (t.canSee && d < 520 && t.mgT <= 0) {
      if (t.mgBurst <= 0) t.mgBurst = randi(5, 9);
      t.mgT = 0.09; t.mgBurst--;
      if (t.mgBurst <= 0) t.mgT = rand(1.2, 2);
      const a = Math.atan2(tgt.y - t.y, tgt.x - t.x) + gauss() * 0.09;
      const mx = t.x + Math.cos(t.angle) * 36 + Math.cos(t.angle + 1.57) * 10, my = t.y + Math.sin(t.angle) * 36 + Math.sin(t.angle + 1.57) * 10;
      game.bullets.push({ x: mx, y: my, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, team: ET, dmg: 7, range: 640, traveled: 0, pierce: 0, hit: [], owner: t, lucky: Math.random() < 0.22 });
      playAt('smg', t.x, t.y, 0.8);
    }
  }

  // ------------------------------------------------------------------ damage
  function damagePlayer(amount) {
    const p = game.player;
    if (!p.alive || amount <= 0 || game.state !== 'play') return;
    p.hp -= amount; p.hurt = 0.3;
    game.cam.shake = Math.max(game.cam.shake, 4 + amount * 0.15);
    if (amount > 3) SFX.play('hurt', Math.min(1, 0.4 + amount / 40));
    bloodSplat(p.x, p.y, 3);
    if (p.hp <= 0) {
      p.alive = false; p.hp = 0;
      game.corpses.push({ x: p.x, y: p.y, aim: p.aim, team: PT, t: 0 });
      bloodPool(p.x, p.y, 1.3);
      game.state = 'dead'; game.deadT = 0;
      if (game.score > game.best) { game.best = game.score; store.set('ef_best', game.score); }
    }
  }

  function damageEnemy(e, amount, dirX, dirY, isExplosion, byPlayer) {
    if (!e.alive) return;
    if (e.kind === 'tank') {
      e.hp -= amount; e.hurt = 0.1;
      if (e.hp <= 0) killTank(e, byPlayer);
      return;
    }
    e.hp -= amount; e.hurt = 0.15;
    e.x += dirX * 4; e.y += dirY * 4;
    bloodSplat(e.x, e.y, isExplosion ? 6 : 3, dirX, dirY);
    if (e.hp <= 0) {
      e.alive = false;
      if (byPlayer) {
        game.kills++; game.score += e.A.score;
        floatText(e.x, e.y - 20, '+' + e.A.score, '#ffd36a');
      }
      game.corpses.push({ x: e.x, y: e.y, aim: Math.atan2(dirY, dirX), team: ET, t: 0, officer: e.A.officer });
      bloodPool(e.x + dirX * 10, e.y + dirY * 10, 1);
      const r = Math.random();
      if (r < 0.22) game.pickups.push({ type: 'weapon', x: e.x + rand(-10, 10), y: e.y + rand(-10, 10), w: { def: e.weapon.def, mag: e.weapon.def.mag, reserve: Math.round(e.weapon.def.reserve * 0.35) }, t: 40 });
      else if (r < 0.4) game.pickups.push({ type: 'ammo', x: e.x, y: e.y, t: 30 });
      else if (r < 0.46) game.pickups.push({ type: 'medkit', x: e.x, y: e.y, t: 30 });
      else if (r < 0.52) game.pickups.push({ type: 'grenades', x: e.x, y: e.y, t: 30 });
      if (e.A.officer) game.pickups.push({ type: 'medkit', x: e.x + 18, y: e.y, t: 30 });
    }
  }

  function killTank(t, byPlayer) {
    t.alive = false;
    if (byPlayer) { game.kills++; game.score += 1000; floatText(t.x, t.y - 40, 'TANK DESTROYED +1000', '#ff9a4a'); }
    else floatText(t.x, t.y - 40, 'TANK DESTROYED', '#ff9a4a');
    explode(t.x, t.y, PT, 120, 0);
    const wreck = map.addProp('wreck', t.x, t.y, { sprite: pick(['t34_wreck', 't34_burnt']), rot: t.angle + Math.PI / 2 });
    if (wreck) { map.registerProp(wreck); game.dirtyMap = true; wreck.burn = 25; }
    game.pickups.push({ type: 'ammo', x: t.x + 50, y: t.y, t: 40 }, { type: 'grenades', x: t.x - 50, y: t.y, t: 40 });
    shout(game.officer, 'Tank down! Well done!');
  }

  function explode(x, y, team, radius, dmg, byPlayer, fromAbove) {
    const p = game.player;
    playAt('explosion', x, y, 1.3);
    const ref = (game.state === 'intro' || game.state === 'outro') ? game.cam : p;
    game.cam.shake = Math.max(game.cam.shake, clamp(26 - dist({ x, y }, ref) / 40, dmg ? 4 : 1, 22));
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
    const g = decalCtx.createRadialGradient(x, y, 4, x, y, radius * 0.6);
    g.addColorStop(0, 'rgba(15,10,8,0.42)'); g.addColorStop(0.6, 'rgba(25,18,12,0.2)'); g.addColorStop(1, 'rgba(25,18,12,0)');
    decalCtx.fillStyle = g; decalCtx.beginPath(); decalCtx.arc(x, y, radius * 0.6, 0, TAU); decalCtx.fill();
    for (let i = 0; i < 10; i++) { decalCtx.fillStyle = 'rgba(20,14,10,0.35)'; const a = rand(0, TAU), r = rand(radius * 0.3, radius * 0.75); decalCtx.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, rand(2, 5), rand(2, 5)); }
    if (!dmg) return;
    const reach = (tx, ty) => fromAbove || map.los(x, y, tx, ty, true);
    for (const e of game.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - x, e.y - y), r = radius + e.r;
      if (d < r && reach(e.x, e.y)) {
        const f = 1 - d / r;
        const dd = (e.kind === 'tank' ? dmg * 3.2 : dmg) * (0.35 + 0.65 * f);
        damageEnemy(e, team === ET && e.kind !== 'tank' ? dd * 0.5 : dd, (e.x - x) / (d || 1), (e.y - y) / (d || 1), true, byPlayer);
      }
    }
    for (const a of game.allies) {
      const d = Math.hypot(a.x - x, a.y - y), r = radius + a.r;
      if (a.alive && d < r && reach(a.x, a.y)) damageAlly(a, (team === PT ? 0.4 : 1) * dmg * 0.75 * (0.3 + 0.7 * (1 - d / r)));
    }
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < radius + p.r && reach(p.x, p.y)) {
      const f = 1 - d / (radius + p.r);
      damagePlayer((team === PT ? 0.5 : 1) * dmg * 0.75 * (0.3 + 0.7 * f));
    }
  }

  // ------------------------------------------------------------------ projectiles
  function updateBullets(dt) {
    const p = game.player;
    for (const b of game.bullets) {
      if (b.dead) continue;
      if (b.lob) {
        const st = Math.hypot(b.vx, b.vy) * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.traveled += st;
        if (b.traveled >= b.range) { b.dead = true; explode(b.x, b.y, PT, 90, 110, false, true); }
        continue;
      }
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      const step = Math.hypot(nx - b.x, ny - b.y);
      // firing over the parapet from right behind it is fine; from further back the parapet stops most rounds
      const hit = map.raycast(b.x, b.y, nx, ny, b.traveled < 90, b.traveled < 170 || b.lucky);
      let tHit = hit ? hit.t : 1;
      let target = null;
      const dx = nx - b.x, dy = ny - b.y;
      const cands = b.team === PT ? game.enemies : defenders();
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
      if (target) {
        b.hit.push(target);
        if (b.shell) { b.dead = true; b.x = hx; b.y = hy; explode(hx, hy, ET, 85, 65); continue; }
        const len = Math.hypot(b.vx, b.vy);
        if (b.team === PT) {
          let dmg = b.dmg;
          if (target.kind === 'tank') {
            dmg *= b.wdef.sound === 'rifle' ? 0.32 : 0.1;
            sparks(hx, hy, 4); playAt('ricochet', hx, hy);
          } else playAt('hit', hx, hy);
          damageEnemy(target, dmg, b.vx / len, b.vy / len, false, b.byPlayer);
          if (b.byPlayer) { game.hits++; game.hitMarker = 0.15; }
          if (b.pierce > 0 && target.kind !== 'tank') { b.pierce--; b.dmg *= 0.7; b.x = hx + b.vx / len * 2; b.y = hy + b.vy / len * 2; continue; }
        } else if (target === p) damagePlayer(b.dmg);
        else damageAlly(target, b.dmg);
        b.dead = true; b.x = hx; b.y = hy;
        continue;
      }
      if (hit) {
        b.dead = true; b.x = hit.x; b.y = hit.y;
        if (b.shell) { explode(hit.x, hit.y, ET, 85, 65); continue; }
        sparks(hit.x, hit.y, hit.parapet ? 1 : 3);
        dust(hit.x, hit.y, hit.parapet ? 3 : 2);
        if (Math.random() < 0.12) playAt('ricochet', hit.x, hit.y, 0.7);
        continue;
      }
      b.x = nx; b.y = ny; b.traveled += step;
      if (b.traveled > b.range) {
        b.dead = true;
        if (b.shell) explode(b.x, b.y, ET, 85, 65);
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
      if (g.fuse <= 0) { g.dead = true; explode(g.x, g.y, g.team, 110, g.team === PT ? 150 : 55, g.team === PT); }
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
      if (q.type === 'casing') { q.vx *= 0.9; q.vy *= 0.9; q.rot += q.vr * dt; q.vr *= 0.9; }
      else if (q.type === 'smoke') { q.vx *= 0.97; q.vy *= 0.97; q.size += q.grow * dt; }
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
    if (game.corpses.length > 80) game.corpses.shift();
    for (const k of game.pickups) { k.t -= dt; if (k.t <= 0) k.dead = true; }
    game.pickups = game.pickups.filter((k) => !k.dead);
    for (const t of game.texts) { t.t -= dt; t.y -= dt * 30; }
    game.texts = game.texts.filter((t) => t.t > 0);
    for (const s of game.speech) s.t -= dt;
    game.speech = game.speech.filter((s) => s.t > 0 && s.who.alive);
    game.enemies = game.enemies.filter((e) => e.alive);
    game.allies = game.allies.filter((a) => a.alive);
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
    const zoom = curZoom();
    mouse.wx = (mouse.x - W / 2) / zoom + game.cam.x;
    mouse.wy = (mouse.y - H / 2) / zoom + game.cam.y;
    if (game.state === 'intro') updateIntro(dt);
    if (game.state === 'outro') updateOutro(dt);
    if (game.state === 'demo') game.demoT += dt;
    if (game.state === 'play') {
      updatePlayer(dt);
      updateAllies(dt);
      updatePanzers(dt);
      updateEnemies(dt);
      updateWaves(dt);
      updateArtillery(dt);
      game.ambientT -= dt;
      if (game.ambientT <= 0) { game.ambientT = rand(5, 14); SFX.play('distant', rand(0.4, 1), rand(-0.8, 0.8)); game.horizonFlash = 0.25; }
      game.helpT -= dt;
    }
    if (game.state === 'dead') { updateAllies(dt); updateEnemies(dt); game.deadT += dt; }
    if (game.state === 'play' || game.state === 'dead' || (game.state === 'intro' || game.state === 'outro')) {
      updateBullets(dt);
      updateGrenades(dt);
      updateParticles(dt);
    }
    let tx, ty, rate = 8;
    if ((game.state === 'intro' || game.state === 'outro') && game.camTarget) { tx = game.camTarget.x; ty = game.camTarget.y; rate = 3; }
    else {
      const lead = curWeapon(p).def.scope ? 0.45 : 0.22;
      tx = p.x + (mouse.wx - p.x) * lead; ty = p.y + (mouse.wy - p.y) * lead;
    }
    game.cam.x += (tx - game.cam.x) * Math.min(1, dt * rate);
    game.cam.y += (ty - game.cam.y) * Math.min(1, dt * rate);
    const hw = W / 2 / zoom, hh = H / 2 / zoom;
    game.cam.x = clamp(game.cam.x, Math.min(hw, map.pw / 2), Math.max(map.pw - hw, map.pw / 2));
    game.cam.y = clamp(game.cam.y, Math.min(hh, map.ph / 2), Math.max(map.ph - hh, map.ph / 2));
    game.cam.shake = Math.max(0, game.cam.shake - dt * 30);
    game.hitMarker -= dt;
    game.horizonFlash = Math.max(0, (game.horizonFlash || 0) - dt);
    if (game.banner) { game.banner.t -= dt; if (game.banner.t <= 0) game.banner = null; }
    mouse.pressed = false; mouse.rpressed = false;
  }

  // ------------------------------------------------------------------ rendering
  const COL = {
    ger: { coat: '#5d655f', coatDark: '#3d4440', helmet: '#4b524e', helmetHi: '#6f7873', pack: '#4a3c2c', skin: '#d6a07a', cap: '#454b47', band: '#c8c8c0' },
    sov: { coat: '#6d6644', coatDark: '#4a4530', helmet: '#4e5a34', helmetHi: '#6b7a48', pack: '#5a4a32', skin: '#d9a37c', cap: '#5a5838', band: '#b8322a' },
  };

  function spr(g, name, x, y, w, h) {
    const a = ATLAS[name];
    g.drawImage(img, a[0], a[1], a[2], a[3], x, y, w === undefined ? a[2] : w, h === undefined ? a[3] : h);
  }

  function drawSoldier(g, s, wdef) {
    const C = COL[s.team];
    g.save();
    g.translate(s.x, s.y);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath(); g.ellipse(3, 5, 15, 12, 0, 0, TAU); g.fill();
    g.save();
    g.rotate(s.moving ? s.moveAng : s.aim);
    const st = s.moving ? Math.sin(s.walk) * 7 : 0;
    g.fillStyle = '#2b241c';
    g.beginPath(); g.ellipse(st, -5, 6, 3.6, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(-st, 5, 6, 3.6, 0, 0, TAU); g.fill();
    g.restore();
    g.rotate(s.aim);
    const hurt = s.hurt > 0;
    g.fillStyle = C.pack;
    g.fillRect(-13, -7, 6, 14);
    if (s.team === 'sov') { g.fillStyle = '#7a6a4a'; g.beginPath(); g.ellipse(-6, 0, 4, 13, 0, 0, TAU); g.fill(); }
    else { g.fillStyle = '#5a5e52'; g.beginPath(); g.arc(-9, 8, 3.2, 0, TAU); g.fill(); } // gas-mask canister
    g.fillStyle = hurt ? '#c0504a' : C.coat;
    g.strokeStyle = C.coatDark; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, 0, 9, 14, 0, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(30,22,14,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(2, -12); g.lineTo(2, 12); g.stroke();
    if (wdef) {
      const a = ATLAS[wdef.sprite];
      const k = GUN_SCALE, w = a[2] * k, h = a[3] * k;
      const back = s.recoil || 0;
      g.save();
      g.translate(-4 - back, 4);
      if (Math.cos(s.aim) < 0) g.scale(1, -1);
      g.drawImage(img, a[0], a[1], a[2], a[3], 0, -h * 0.4, w, h);
      g.restore();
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
        g.beginPath(); g.moveTo(mx, 0); g.lineTo(mx + rand(12, 20), 4); g.lineTo(mx, 8); g.fill();
        g.fillStyle = 'rgba(255,255,220,0.9)';
        g.beginPath(); g.arc(mx + 2, 4, 3.5, 0, TAU); g.fill();
      }
    }
    if (s.knife) {
      const l = s.lunge || 0;
      g.strokeStyle = C.coat; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 10); g.lineTo(10 + l, 7); g.stroke();
      g.fillStyle = '#3a2a1c'; g.fillRect(8 + l, 5.5, 5, 3);
      g.fillStyle = '#cfd3d6'; g.fillRect(13 + l, 5.8, 10, 2.4);
      g.fillStyle = C.skin; g.beginPath(); g.arc(10 + l, 7, 2.6, 0, TAU); g.fill();
    }
    if (s.kind === 'officer') {
      // peaked cap
      g.fillStyle = '#1e1e1c'; g.fillRect(5, -6, 5, 12);
      g.fillStyle = C.cap; g.beginPath(); g.ellipse(-1, 0, 9.5, 9, 0, 0, TAU); g.fill();
      g.strokeStyle = C.band; g.lineWidth = 1.6; g.beginPath(); g.ellipse(-1, 0, 7, 6.5, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.arc(-3, -3, 3, 0, TAU); g.fill();
    } else {
      if (s.team === 'ger') { g.fillStyle = '#353a37'; g.beginPath(); g.ellipse(-1, 0, 10.5, 10, 0, 0, TAU); g.fill(); }
      g.fillStyle = C.helmet;
      g.beginPath(); g.arc(0, 0, s.team === 'ger' ? 8.2 : 8.6, 0, TAU); g.fill();
      g.fillStyle = C.helmetHi;
      g.beginPath(); g.arc(-2, -2.5, 3.6, 0, TAU); g.fill();
      if (s.team === 'sov') { g.fillStyle = '#b8322a'; g.beginPath(); g.arc(5.5, 0, 1.8, 0, TAU); g.fill(); }
    }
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
    g.fillStyle = c.officer ? C.cap : C.helmet;
    g.beginPath(); g.arc(-13, 2, 7.5, 0, TAU); g.fill();
    g.restore();
  }

  function drawTank(g, t) {
    const a = ATLAS[t.sprite];
    const s = t.big ? 1.2 : t.kind === 'panzer' ? 1.45 : 1.4, w = a[2] * s, h = a[3] * s;
    g.save(); g.translate(t.x, t.y); g.rotate(t.angle + Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-w / 2 + 6, -h / 2 + 8, w, h);
    g.drawImage(img, a[0], a[1], a[2], a[3], -w / 2, -h / 2, w, h);
    if (t.hurt > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25; g.drawImage(img, a[0], a[1], a[2], a[3], -w / 2, -h / 2, w, h); }
    g.restore();
    if (t.flash > 0) {
      const mx = t.x + Math.cos(t.angle) * 62, my = t.y + Math.sin(t.angle) * 62;
      g.fillStyle = 'rgba(255,210,120,0.9)'; g.beginPath(); g.arc(mx, my, 14, 0, TAU); g.fill();
    }
    if (t.kind === 'panzer') return;
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(t.x - 36, t.y - 74, 72, 6);
    g.fillStyle = '#d0402c'; g.fillRect(t.x - 35, t.y - 73, 70 * Math.max(0, t.hp / t.maxHp), 4);
  }

  function drawPickup(g, k) {
    const bob = Math.sin(game.time * 4 + k.x) * 2;
    if (k.t < 5 && Math.sin(game.time * 20) > 0) return;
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
      g.strokeStyle = gr.team === ET ? 'rgba(255,60,40,0.8)' : 'rgba(255,220,120,0.6)';
      g.lineWidth = 2; g.beginPath(); g.arc(gr.x, gr.y, 16, 0, TAU); g.stroke();
    }
  }

  function drawSpeech(g, s, zoom) {
    const a = clamp(Math.min(s.t, s.max - s.t) / 0.25, 0, 1);
    const fs = Math.max(9, Math.round(15 / Math.max(1, zoom / viewZoom())));
    g.font = `bold ${fs}px "Courier New", monospace`;
    const tw = g.measureText(s.text).width + 16, th = fs + 12;
    const x = s.who.x - tw / 2, y = s.who.y - 46 - th;
    g.globalAlpha = a;
    g.fillStyle = 'rgba(245,238,220,0.95)'; g.strokeStyle = '#2a2018'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + 6, y); g.lineTo(x + tw - 6, y); g.quadraticCurveTo(x + tw, y, x + tw, y + 6);
    g.lineTo(x + tw, y + th - 6); g.quadraticCurveTo(x + tw, y + th, x + tw - 6, y + th);
    g.lineTo(s.who.x + 8, y + th); g.lineTo(s.who.x, y + th + 10); g.lineTo(s.who.x - 2, y + th);
    g.lineTo(x + 6, y + th); g.quadraticCurveTo(x, y + th, x, y + th - 6);
    g.lineTo(x, y + 6); g.quadraticCurveTo(x, y, x + 6, y);
    g.fill(); g.stroke();
    g.fillStyle = '#2a2018'; g.textAlign = 'center';
    g.fillText(s.text, s.who.x, y + th - 8);
    g.globalAlpha = 1;
  }

  function render() {
    const g = ctx;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0d0b09'; g.fillRect(0, 0, W, H);
    if (!map || !game) { txt(g, 'Loading…', W / 2, H / 2, 20, '#e8dcc0', 'center'); return; }
    if (game.state === 'title') { drawStart(g); return; }
    if (game.state === 'demo') { drawDemoEnd(g); return; }
    const zoom = curZoom();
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
    // artillery target markers
    for (const s of game.strikes) {
      const f = s.t / s.max;
      g.strokeStyle = `rgba(255,70,40,${0.5 + 0.4 * Math.sin(game.time * 20)})`; g.lineWidth = 2;
      g.beginPath(); g.arc(s.x, s.y, 30 + 60 * f, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(s.x - 8, s.y); g.lineTo(s.x + 8, s.y); g.moveTo(s.x, s.y - 8); g.lineTo(s.x, s.y + 8); g.stroke();
    }

    const list = [];
    for (const pr of map.props) if (pr.alive && pr.def.tall && inView(pr.x, pr.y, 160)) list.push({ y: pr.y, prop: pr });
    for (const e of game.enemies) if (e.alive && inView(e.x, e.y, 120)) list.push({ y: e.y + (e.kind === 'tank' ? 30 : 0), e });
    for (const z of game.panzers) if (inView(z.x, z.y, 120)) list.push({ y: z.y - 30, e: z });
    for (const a of game.allies) if (a.alive && inView(a.x, a.y, 60)) list.push({ y: a.y, e: a });
    for (const m of game.mgs) if (inView(m.x, m.y, 60)) list.push({ y: m.y, mg: m });
    if (game.player.alive) list.push({ y: game.player.y, e: game.player });
    if (game.state === 'outro' && game.infil && game.infil.alive) list.push({ y: game.infil.y, e: game.infil });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.prop) drawProp(g, img, it.prop);
      else if (it.mg) drawMG(g, it.mg);
      else if (it.e.kind === 'tank' || it.e.kind === 'panzer') drawTank(g, it.e);
      else if (it.e === game.player) drawSoldier(g, it.e, curWeapon(it.e).def);
      else drawSoldier(g, it.e, it.e.knife || (it.e.mg && !it.e.moving) ? null : it.e.weapon.def);
    }
    // marker over the player so they stand out among their comrades
    if (game.state === 'play' && game.player.alive) {
      const p = game.player, bob = Math.sin(game.time * 4) * 2;
      g.fillStyle = 'rgba(255,220,110,0.9)'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(p.x - 6, p.y - 30 + bob); g.lineTo(p.x + 6, p.y - 30 + bob); g.lineTo(p.x, p.y - 23 + bob); g.closePath(); g.fill(); g.stroke();
    }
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
    g.lineCap = 'round';
    for (const b of game.bullets) {
      const len = Math.hypot(b.vx, b.vy);
      const tl = b.shell ? 18 : b.big ? 26 : 16;
      g.strokeStyle = b.shell ? 'rgba(255,170,60,0.95)' : b.team === PT ? 'rgba(255,236,170,0.9)' : 'rgba(255,170,110,0.85)';
      g.lineWidth = b.shell ? 4 : b.big ? 2 : 1.6;
      g.beginPath(); g.moveTo(b.x - b.vx / len * tl, b.y - b.vy / len * tl); g.lineTo(b.x, b.y); g.stroke();
    }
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
    for (const d of game.drops) {
      const f = d.t / d.max;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(d.x, d.y, 18 * (1 - f * 0.5), 8 * (1 - f * 0.5), 0, 0, TAU); g.fill();
      const yy = d.y - f * 260;
      g.strokeStyle = '#ddd'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(d.x - 20, yy - 50); g.lineTo(d.x, yy - 10); g.lineTo(d.x + 20, yy - 50); g.stroke();
      g.fillStyle = '#e6e0cc'; g.beginPath(); g.ellipse(d.x, yy - 52, 26, 12, 0, Math.PI, TAU); g.fill();
      spr(g, 'crate5', d.x - 22, yy - 20);
    }
    for (const s of game.speech) if (s.who.alive) drawSpeech(g, s, zoom);
    g.textAlign = 'center'; g.font = 'bold 13px "Courier New", monospace';
    for (const t of game.texts) {
      g.globalAlpha = clamp(t.t / 0.4, 0, 1);
      g.fillStyle = '#000'; g.fillText(t.text, t.x + 1, t.y + 1);
      g.fillStyle = t.color; g.fillText(t.text, t.x, t.y);
    }
    g.globalAlpha = 1;
    if (game.state === 'play') {
      const k = nearestWeaponPickup();
      if (k) {
        const s = '[E] ' + k.w.def.name;
        g.font = 'bold 12px "Courier New", monospace';
        const tw = g.measureText(s).width + 12;
        g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(k.x - tw / 2, k.y - 46, tw, 18);
        g.fillStyle = '#ffe08a'; g.fillText(s, k.x, k.y - 33);
      }
    }

    // ---------- screen space ----------
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawAtmosphere(g, zoom);
    if (game.state === 'intro') { drawIntroOverlay(g); return; }
    if (game.state === 'outro') { drawOutroOverlay(g); return; }
    drawHUD(g);
    if (game.state === 'pause') drawPause(g);
    if (game.state === 'dead') drawDead(g);
  }

  function drawAtmosphere(g, zoom) {
    g.fillStyle = 'rgba(60,80,110,0.12)'; g.fillRect(0, 0, W, H);
    const t = game.time;
    g.fillStyle = 'rgba(240,244,255,0.8)';
    for (const f of snow) {
      const x = ((f.x * W + t * 18 * f.z + Math.sin(t + f.s) * 12 - game.cam.x * zoom * f.z * 0.3) % W + W) % W;
      const y = ((f.y * H + t * 45 * f.z - game.cam.y * zoom * f.z * 0.3) % H + H) % H;
      g.fillRect(x, y, 1.4 * f.z + 0.4, 1.4 * f.z + 0.4);
    }
    if (game.horizonFlash > 0) { g.fillStyle = `rgba(255,190,120,${game.horizonFlash * 0.12})`; g.fillRect(0, 0, W, H); }
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    const p = game.player;
    if (p && game.state !== 'intro') {
      const low = 1 - p.hp / p.maxHp;
      const a = (p.hurt > 0 ? 0.35 : 0) + (p.hp < 40 ? low * 0.35 * (0.7 + 0.3 * Math.sin(game.time * 6)) : 0);
      if (a > 0) {
        const r = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
        r.addColorStop(0, 'rgba(120,0,0,0)'); r.addColorStop(1, `rgba(140,0,0,${a})`);
        g.fillStyle = r; g.fillRect(0, 0, W, H);
      }
    }
  }

  function drawIntroOverlay(g) {
    const I = game.intro, sc = INTRO[I.i];
    if (!sc) return;
    const bar = Math.round(H * 0.1);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, bar); g.fillRect(0, H - bar, W, bar);
    const fade = introFade();
    if (fade > 0) { g.fillStyle = `rgba(0,0,0,${fade})`; g.fillRect(0, 0, W, H); }
    if (sc.k === 'card' || sc.k === 'title') {
      const a = clamp(Math.min((I.t - 0.4) / 0.9, (sc.d - I.t - 0.3) / 0.9), 0, 1);
      g.globalAlpha = a;
      g.textAlign = 'center';
      if (sc.k === 'title') {
        const size = Math.min(140, W / 5.5);
        g.font = `${size}px ${CARD_FONT}`;
        g.fillStyle = '#e9dcbc';
        g.fillText(sc.text, W / 2, H / 2 + size * 0.3);
        g.fillStyle = 'rgba(200,170,110,0.8)';
        g.fillRect(W / 2 - size * 1.4, H / 2 + size * 0.55, size * 2.8, 1.5);
      } else {
        const size = Math.min(42, W / 22);
        g.font = `${size}px ${CARD_FONT}`;
        g.fillStyle = '#ddd0b2';
        g.fillText(sc.text, W / 2, H / 2 + size * 0.3);
      }
      g.globalAlpha = 1;
    }
    if (sc.k === 'officer' && I.said && I.t < sc.d - 0.6) {
      g.textAlign = 'center';
      g.font = `italic ${Math.min(26, W / 32)}px Georgia, serif`;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillText('"Stand your ground!"', W / 2 + 2, H - bar - 26 + 2);
      g.fillStyle = '#f3e6c8'; g.fillText('"Stand your ground!"', W / 2, H - bar - 26);
    }
    g.globalAlpha = 0.55;
    txt(g, 'Space / click to skip', W - 20, H - bar / 2 + 5, 12, '#bba98a', 'right', false);
    g.globalAlpha = 1;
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
    panel(g, 16, H - 92, 260, 76);
    txt(g, 'HEALTH', 28, H - 70, 12, '#c9b48a');
    g.fillStyle = '#2a1a14'; g.fillRect(28, H - 64, 236, 14);
    g.fillStyle = p.hp > 40 ? '#7da04a' : '#c0402c'; g.fillRect(28, H - 64, 236 * Math.max(0, p.hp / p.maxHp), 14);
    txt(g, Math.ceil(p.hp) + '', 258, H - 53, 12, '#fff', 'right');
    g.fillStyle = '#2a2418'; g.fillRect(28, H - 45, 236, 5);
    g.fillStyle = '#d8c880'; g.fillRect(28, H - 45, 236 * p.stamina, 5);
    for (let i = 0; i < p.grenades; i++) {
      g.fillStyle = '#4b524e'; g.fillRect(34 + i * 20, H - 35, 8, 8);
      g.fillStyle = '#8a6a40'; g.fillRect(26 + i * 20, H - 32.5, 9, 3);
    }
    txt(g, 'GRENADES [G]', 264, H - 25, 11, '#c9b48a', 'right', false);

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

    panel(g, 16, 16, 250, 86);
    txt(g, 'SCORE ' + game.score, 28, 40, 16, '#f0e2c0');
    txt(g, `KILLS ${game.kills}   BEST ${Math.max(game.best, game.score)}`, 28, 60, 11, '#c9b48a', 'left', false);
    const acc = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    txt(g, `ACCURACY ${acc}%`, 28, 75, 11, '#9a8a6a', 'left', false);
    const nAllies = game.allies.length;
    txt(g, `COMRADES IN THE LINE ${nAllies}/${map.posts.length + 1}`, 28, 91, 11, nAllies < 5 ? '#e0a040' : '#a8c080', 'left', false);

    const left = game.queue.length + game.enemies.length;
    if (game.intermission > 0) {
      txt(g, game.wave ? `NEXT WAVE IN ${Math.ceil(game.intermission)}` : `ENEMY ATTACK IN ${Math.ceil(game.intermission)}`, W / 2, 34, 18, '#e8d27a', 'center');
    } else {
      txt(g, `WAVE ${game.wave}`, W / 2, 34, 20, '#f0e2c0', 'center');
      txt(g, `${left} enemies remaining`, W / 2, 54, 12, '#c9b48a', 'center', false);
    }

    const ms = Math.min(1.2, (W * 0.18) / minimap.width);
    const mw = minimap.width * ms, mh = minimap.height * ms, mx = W - mw - 16, my = 16;
    g.globalAlpha = 0.85; g.drawImage(minimap, mx, my, mw, mh); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(180,150,100,0.6)'; g.strokeRect(mx + 0.5, my + 0.5, mw, mh);
    const k = mw / map.pw;
    for (const z of game.panzers) { g.fillStyle = '#7aa8d8'; g.fillRect(mx + z.x * k - 2.5, my + z.y * k - 2.5, 5, 5); }
    for (const a2 of game.allies) { g.fillStyle = '#a8c8e8'; g.fillRect(mx + a2.x * k - 1.5, my + a2.y * k - 1.5, 3, 3); }
    for (const e of game.enemies) {
      g.fillStyle = e.kind === 'tank' ? '#ff8030' : '#e04030';
      const s = e.kind === 'tank' ? 5 : 3;
      g.fillRect(mx + e.x * k - s / 2, my + e.y * k - s / 2, s, s);
    }
    for (const kk of game.pickups) if (kk.type === 'weapon' && kk.crate) { g.fillStyle = '#ffe08a'; g.fillRect(mx + kk.x * k - 2, my + kk.y * k - 2, 4, 4); }
    g.fillStyle = '#ffe070'; g.fillRect(mx + p.x * k - 2.5, my + p.y * k - 2.5, 5, 5);
    const zoom = viewZoom();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.strokeRect(mx + (game.cam.x - W / 2 / zoom) * k, my + (game.cam.y - H / 2 / zoom) * k, W / zoom * k, H / zoom * k);

    if (game.banner) {
      const b = game.banner;
      const a3 = clamp(Math.min(b.t, b.max - b.t) / 0.4, 0, 1);
      g.globalAlpha = a3;
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, H * 0.24 - 46, W, 82);
      txt(g, b.title, W / 2, H * 0.24, 38, '#e8c070', 'center');
      txt(g, b.sub, W / 2, H * 0.24 + 26, 14, '#e8dcc0', 'center', false);
      g.globalAlpha = 1;
    }
    if (game.helpT > 0) {
      g.globalAlpha = clamp(game.helpT / 1.2, 0, 1);
      panel(g, W / 2 - 330, H - 196, 660, 82);
      drawControls(g, H - 170, 12);
      g.globalAlpha = 1;
    }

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

  function drawControls(g, y, size) {
    const lines = [
      'WASD move   SHIFT sprint   MOUSE aim   LMB fire   R reload',
      'Q / 1 / 2 / wheel swap   E pick up weapon   G or RMB grenade',
      'Fire over the parapet from the trench; climb it to go over the top.   M mute   ESC pause',
    ];
    lines.forEach((l, i) => txt(g, l, W / 2, y + i * (size + 8), size || 14, '#e8dcc0', 'center', false));
  }

  function drawPause(g) {
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.font = `64px ${CARD_FONT}`; g.fillStyle = '#e9dcbc';
    g.fillText('Erdania', W / 2, H / 2 - 60);
    txt(g, 'PAUSED', W / 2, H / 2 - 20, 18, '#e8c070', 'center');
    drawControls(g, H / 2 + 20, 14);
    txt(g, '[Esc] resume', W / 2, H / 2 + 120, 14, '#c9b48a', 'center', false);
  }

  function drawDead(g) {
    const a = clamp(game.deadT / 1.2, 0, 1);
    g.fillStyle = `rgba(30,0,0,${0.65 * a})`; g.fillRect(0, 0, W, H);
    g.globalAlpha = a;
    txt(g, 'KILLED IN ACTION', W / 2, H / 2 - 60, 44, '#e05040', 'center');
    txt(g, `You held the line until wave ${game.wave}`, W / 2, H / 2 - 18, 18, '#f0e2c0', 'center');
    const acc = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    txt(g, `Score ${game.score}    Kills ${game.kills}    Accuracy ${acc}%`, W / 2, H / 2 + 14, 16, '#e8dcc0', 'center', false);
    txt(g, game.score >= game.best && game.score > 0 ? 'NEW BEST!' : `Best ${game.best}`, W / 2, H / 2 + 42, 14, '#e8c070', 'center');
    if (game.deadT > 1.2) txt(g, 'Click or press [Enter] to fight again', W / 2, H / 2 + 92, 16, '#fff', 'center');
    g.globalAlpha = 1;
  }

  function drawStart(g) {
    const t = performance.now() / 1000;
    g.fillStyle = '#0d0b09'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(220,225,235,0.5)';
    for (const f of snow) {
      const x = ((f.x * W + t * 18 * f.z + Math.sin(t + f.s) * 12) % W + W) % W;
      const y = ((f.y * H + t * 40 * f.z) % H + H) % H;
      g.fillRect(x, y, 1.4 * f.z, 1.4 * f.z);
    }
    g.globalAlpha = 0.65 + 0.35 * Math.sin(t * 2.4);
    g.textAlign = 'center';
    g.font = `${Math.min(30, W / 24)}px ${CARD_FONT}`;
    g.fillStyle = '#ddd0b2';
    g.fillText('Click to begin', W / 2, H / 2);
    g.globalAlpha = 1;
    txt(g, 'Sound on recommended', W / 2, H / 2 + 34, 12, '#8a7c62', 'center', false);
    const best = store.get('ef_best');
    if (best) txt(g, 'Best score ' + best, W / 2, H / 2 + 54, 12, '#8a7c62', 'center', false);
  }

  // ------------------------------------------------------------------ boot
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game && game.state !== 'title' && game.state !== 'pause') update(dt);
    render();
    requestAnimationFrame(frame);
  }

  img.onload = () => { buildWorld(); game = blankGame('title'); };
  requestAnimationFrame(frame);

  // debug/test hook
  window.__game = () => ({ game, map, startGame, spawnEnemy, mouse, keys, skipIntro });
})();
