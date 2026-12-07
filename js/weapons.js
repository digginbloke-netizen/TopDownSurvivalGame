// Weapon definitions. `sprite` names an atlas entry built from the WW2 weapon pack.
// rpm: rounds per minute; spread in degrees; pierce = extra bodies a round passes through.
(function () {
  const W = {
    tt33:       { name: 'TT-33',                 sprite: 'w_TT',              slot: 'side', dmg: 28, rpm: 330, auto: false, mag: 8,  reserve: 56,  reload: 1.3, spread: 3.0, speed: 1050, range: 520, sound: 'pistol' },
    luger:      { name: 'Luger P08',             sprite: 'w_LugerP08',        slot: 'side', dmg: 26, rpm: 360, auto: false, mag: 8,  reserve: 56,  reload: 1.3, spread: 2.6, speed: 1050, range: 520, sound: 'pistol' },
    mosin:      { name: 'Mosin-Nagant',          sprite: 'w_MosinNagant_0',   slot: 'main', dmg: 100, rpm: 52, auto: false, mag: 5,  reserve: 45,  reload: 2.6, spread: 0.8, speed: 1500, range: 1100, pierce: 2, sound: 'rifle', bolt: true },
    mosinSniper:{ name: 'Mosin-Nagant PU',       sprite: 'w_MosinNagant_1',   slot: 'main', dmg: 140, rpm: 44, auto: false, mag: 5,  reserve: 35,  reload: 2.8, spread: 0.2, speed: 1800, range: 1500, pierce: 3, sound: 'rifle', bolt: true, scope: true },
    kar98k:     { name: 'Karabiner 98k',         sprite: 'w_Mouser98k_0',     slot: 'main', dmg: 100, rpm: 55, auto: false, mag: 5,  reserve: 45,  reload: 2.5, spread: 0.8, speed: 1500, range: 1100, pierce: 2, sound: 'rifle', bolt: true },
    kar98kSniper:{name: 'Kar98k ZF39',           sprite: 'w_Mouser98k_1',     slot: 'main', dmg: 140, rpm: 46, auto: false, mag: 5,  reserve: 35,  reload: 2.7, spread: 0.2, speed: 1800, range: 1500, pierce: 3, sound: 'rifle', bolt: true, scope: true },
    lee:        { name: 'Lee-Enfield No.4',      sprite: 'w_LeeEnfieldMK2_0', slot: 'main', dmg: 90, rpm: 75,  auto: false, mag: 10, reserve: 60,  reload: 2.8, spread: 0.9, speed: 1500, range: 1100, pierce: 2, sound: 'rifle', bolt: true },
    leeSniper:  { name: 'Lee-Enfield No.4 (T)',  sprite: 'w_LeeEnfieldMK2_1', slot: 'main', dmg: 125, rpm: 62,  auto: false, mag: 10, reserve: 50,  reload: 3.0, spread: 0.2, speed: 1800, range: 1500, pierce: 3, sound: 'rifle', bolt: true, scope: true },
    garand:     { name: 'M1 Garand',             sprite: 'w_M1Garand',        slot: 'main', dmg: 70, rpm: 260, auto: false, mag: 8,  reserve: 64,  reload: 2.1, spread: 1.4, speed: 1450, range: 1000, pierce: 1, sound: 'rifle' },
    ppshBox:    { name: 'PPSh-41 (box)',         sprite: 'w_PPSH41_0',        slot: 'main', dmg: 21, rpm: 900, auto: true,  mag: 35, reserve: 210, reload: 2.0, spread: 6.0, speed: 1050, range: 560, sound: 'smg' },
    ppsh:       { name: 'PPSh-41 (drum)',        sprite: 'w_PPSH41_1',        slot: 'main', dmg: 21, rpm: 950, auto: true,  mag: 71, reserve: 284, reload: 3.2, spread: 6.5, speed: 1050, range: 560, sound: 'smg' },
    mp40:       { name: 'MP 40',                 sprite: 'w_MP40_0',          slot: 'main', dmg: 23, rpm: 520, auto: true,  mag: 32, reserve: 192, reload: 2.2, spread: 4.5, speed: 1050, range: 560, sound: 'smg' },
    mp40Stock:  { name: 'MP 40 (stock out)',     sprite: 'w_MP40_1',          slot: 'main', dmg: 23, rpm: 520, auto: true,  mag: 32, reserve: 192, reload: 2.2, spread: 3.0, speed: 1100, range: 620, sound: 'smg' },
    sten:       { name: 'Sten Mk II',            sprite: 'w_StenMK2',         slot: 'main', dmg: 21, rpm: 550, auto: true,  mag: 32, reserve: 192, reload: 2.0, spread: 5.5, speed: 1050, range: 540, sound: 'smg' },
    thompson:   { name: 'Thompson M1A1',         sprite: 'w_Thompson',        slot: 'main', dmg: 26, rpm: 700, auto: true,  mag: 30, reserve: 180, reload: 2.3, spread: 4.5, speed: 1050, range: 560, sound: 'smg' },
    tommy:      { name: 'Thompson M1928 (drum)', sprite: 'w_TommyGun',        slot: 'main', dmg: 26, rpm: 760, auto: true,  mag: 50, reserve: 200, reload: 3.3, spread: 5.0, speed: 1050, range: 560, sound: 'smg' },
    stg44:      { name: 'StG 44',                sprite: 'w_StG44',           slot: 'main', dmg: 33, rpm: 560, auto: true,  mag: 30, reserve: 180, reload: 2.4, spread: 2.6, speed: 1250, range: 800, pierce: 1, sound: 'assault' },
  };
  for (const k in W) W[k].id = k;
  window.WEAPONS = W;
  // Lend-lease and Soviet arms that show up in supply drops.
  window.SUPPLY_POOL = ['ppsh', 'ppsh', 'ppshBox', 'mosinSniper', 'thompson', 'tommy', 'sten', 'garand', 'lee', 'leeSniper'];
})();
