# Eastern Front: Hold the Line

A top-down wave-survival shooter set on the Eastern Front, winter 1942. You are a lone Red Army
rifleman holding a crossroads among ruined houses, trenches and burnt-out tanks against
waves of German infantry and Panzers.

Plain HTML5 canvas and JavaScript: no build step, no dependencies.

## Play

Serve the folder with any static web server and open `index.html`:

```bash
python3 -m http.server 8000
```

Then browse to http://localhost:8000. Opening the file directly (`file://`) also works in most browsers.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Shift | Sprint (uses stamina) |
| Mouse | Aim |
| Left mouse | Fire (hold for automatic weapons) |
| R | Reload |
| Q / 1 / 2 / mouse wheel | Swap primary / sidearm |
| E | Pick up the weapon you're standing on |
| G / right mouse | Throw a grenade |
| Enter | Call the next wave early during a break |
| Esc / P | Pause |
| M | Mute |

## Gameplay

- **Waves.** Each wave brings more infantry. Riflemen (Kar98k) arrive first, then MP 40 gunners,
  StG 44 assault troops, snipers with a red aiming laser, and officers who make nearby soldiers
  fire faster. Panzers join from wave 3. From wave 3 on, enemies also throw stick grenades.
- **Panzers** shrug off small-arms fire. Rifles do some damage, but grenades are your real
  anti-tank weapon. Tanks crush wire, hedgehogs and crates in their path and leave burning wrecks.
- **Weapons.** All 17 guns from the weapon pack are in the game. You start with a Mosin-Nagant and
  a TT-33. German weapons drop from the dead. Between waves a Lend-Lease supply crate parachutes
  in with a new weapon (PPSh-41, Thompson, Sten, M1 Garand, Lee-Enfield, scoped rifles…) plus
  ammo, a medkit and grenades.
- **Cover.** Walls, sandbags, crates, logs and wrecks stop bullets. You can fire over sandbags you
  stand right behind. Barbed wire slows you down.

## Project layout

```
index.html              entry point
js/atlas_data.js        sprite rectangles (generated)
js/weapons.js           weapon stats
js/audio.js             procedural WebAudio sound effects
js/map.js               map generation, autotiling, collision, pathfinding, line of sight
js/game.js              game loop, player, enemy AI, tanks, combat, HUD
assets/atlas.png        packed sprite atlas (generated)
assets/source/          original art: Eastern Front tileset + WW2 weapons pack
tools/build_atlas.py    rebuilds the atlas from assets/source
```

To add or change sprites, edit the `SPRITES` table in `tools/build_atlas.py` and run
`python3 tools/build_atlas.py` (needs Pillow).

## Art

- `assets/source/eastern_front/`: WWII Eastern Front tileset (RPG-Maker style A2/A4 autotiles and B object sheets).
- `assets/source/weapons/`: WW2 Weapons Pack 1 (side-view pixel-art guns).

Soldiers, effects and all sound are generated in code.
