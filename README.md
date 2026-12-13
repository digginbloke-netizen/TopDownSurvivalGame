# Erdania

A top-down trench-defence shooter in a world inspired by the Second World War. You and your
comrades hold a frozen trench line while the enemy throws wave after wave of infantry and
tanks at you from the north.

The game opens with a short cinematic: your squad running down the trench under artillery
fire, the line manning the parapet, and the officer's order to stand your ground. Press
Space or click to skip it. After a death you restart straight into the fight.

This is a demo: holding out through wave 6 plays a closing cutscene and ends on a
"Demo in Progress" card.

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

- **The trench.** You start in the middle of a sandbagged trench with ten riflemen, gunners and
  an officer at their posts. Everyone fires over the parapet when standing right behind it; from
  further back it stops most bullets. You can climb the parapet to go over the top, but you are
  slowed while crossing it and exposed beyond it.
- **MG 42 nests.** Four of the posts are sandbagged MG 42 emplacements. Their gunners sit behind the
  guns and sweep the ground in front of the trench in long bursts, pausing to change belts.
- **Friendly Panzers** sit dug in behind the rear wall and shell attackers, preferring tanks.
  Enemy tanks stop on a firing line short of the trench instead of driving into it.
- **Your comrades** pick targets and fight on their own. Fallen soldiers are replaced between
  waves by reinforcements who come up the communication trenches.
- **Waves.** Each wave brings more infantry. Riflemen arrive first, then PPSh gunners, assault
  troops, snipers with a red aiming laser, and officers who make nearby soldiers fire faster.
  Tanks join from wave 3, and heavy tanks from wave 7. From wave 3 on, the enemy also throws
  grenades and ranges artillery onto the trench: run when you hear the whistle and see the red marker.
- **Tanks** shrug off small-arms fire. Rifles do some damage, but grenades are your real
  anti-tank weapon. Tanks crush wire, hedgehogs and crates in their path and leave burning wrecks.
- **Weapons.** The 11 Eastern Front guns from the weapon pack are in the game (the British and
  American guns are left out). You start with a Kar98k and a
  Luger. Enemy weapons drop from the dead. Between waves a supply crate lands in the trench with a
  new weapon (MP 40, StG 44, scoped Kar98k…) plus ammo, a medkit and grenades.
- **Cover.** Walls, sandbags, crates, logs and wrecks stop bullets. Barbed wire slows you down.

## Project layout

```
index.html              entry point
js/atlas_data.js        sprite rectangles (generated)
js/weapons.js           weapon stats
js/audio.js             procedural WebAudio sound effects
js/map.js               map generation, autotiling, collision, pathfinding, line of sight
js/game.js              intro, game loop, player, allies, enemy AI, tanks, combat, HUD
assets/atlas.png        packed sprite atlas (generated)
assets/source/          original art: Eastern Front tileset + WW2 weapons pack
tools/build_atlas.py    rebuilds the atlas from assets/source
```

To add or change sprites, edit the `SPRITES` table in `tools/build_atlas.py` and run
`python3 tools/build_atlas.py` (needs Pillow).

## Art

- `assets/source/eastern_front/`: WWII Eastern Front tileset (RPG-Maker style A2/A4 autotiles and B object sheets).
- `assets/source/weapons/`: WW2 Weapons Pack 1 (side-view pixel-art guns).

Soldiers, effects and all sound are generated in code. The officer's line uses the browser's
speech synthesis. Title cards use the IM Fell English SC font from Google Fonts (falls back to Georgia).
