#!/usr/bin/env python3
"""Pack the sprites the game uses into assets/atlas.png + js/atlas_data.js.

Run from the repo root:  python3 tools/build_atlas.py
Source art lives in assets/source/ (Eastern Front tileset + WW2 weapon pack).
"""
import json
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EF = os.path.join(ROOT, 'assets', 'source', 'eastern_front')
WP = os.path.join(ROOT, 'assets', 'source', 'weapons')

# name: (file, x, y, w, h)
SPRITES = {
    # --- ground autotiles (RPG-Maker A2 layout, 96x144 blocks) ---
    'at_dirt':   ('Tile_A2-1.png', 0, 0, 96, 144),
    'at_dirt2':  ('Tile_A2-1.png', 96, 0, 96, 144),
    'at_grass':  ('Tile_A2-1.png', 0, 432, 96, 144),
    'at_grass2': ('Tile_A2-1.png', 0, 144, 96, 144),
    'at_mud':    ('Tile_A2-1.png', 96, 432, 96, 144),
    'at_cobble': ('Tile_A2-1.png', 192, 432, 96, 144),
    'at_planks': ('Tile_A2-0.png', 0, 0, 96, 144),
    'at_planks2': ('Tile_A2-1.png', 576, 288, 96, 144),
    'at_stonefloor': ('Tile_A2-0.png', 576, 288, 96, 144),
    # --- walls (RPG-Maker A4: top autotile 96x144 + face 96x96) ---
    'wt_brick':  ('Auto-tile-A4-walls-2.png', 480, 240, 96, 144),
    'wf_brick':  ('Auto-tile-A4-walls-2.png', 480, 384, 96, 96),
    'wt_stone':  ('Auto-tile-A4-Walls-1.png', 672, 0, 96, 144),
    'wf_stone':  ('Auto-tile-A4-walls-2.png', 288, 144, 96, 96),
    'wf_timber': ('Auto-tile-A4-walls-2.png', 384, 144, 96, 96),
    'wt_rubble': ('Auto-tile-A4-Walls-1.png', 672, 480, 96, 144),
    # --- top-down vehicles ---
    'panzer_grey':  ('tile-B-04.png', 3, 11, 42, 79),
    'panzer_camo':  ('tile-B-04.png', 194, 4, 44, 86),
    'panzer_green': ('tile-B-04.png', 386, 4, 44, 86),
    'panzer_wreck': ('tile-B-04.png', 723, 9, 43, 81),
    'panzer_wreck2': ('tile-B-04.png', 723, 107, 42, 75),
    't34':          ('tile-B-05.png', 195, 2, 42, 90),
    't34b':         ('tile-B-05.png', 482, 2, 44, 92),
    't34c':         ('tile-B-05.png', 339, 98, 42, 89),
    'kv1':          ('tile-B-05.png', 3, 3, 54, 125),
    't34_wreck':    ('tile-B-05.png', 626, 98, 44, 90),
    't34_burnt':    ('tile-B-05.png', 339, 387, 43, 88),
    # --- flat decals ---
    'crater1':   ('tile-B-01.png', 675, 8, 89, 79),
    'crater2':   ('tile-B-01.png', 291, 583, 89, 84),
    'crater3':   ('tile-B-05.png', 582, 12, 83, 74),
    'crater4':   ('tile-B-05.png', 680, 9, 81, 79),
    'crater5':   ('tile-B-05.png', 582, 587, 84, 76),
    'dugout':    ('tile-B-01.png', 676, 102, 89, 90),
    'snow1':     ('tile-B-01.png', 4, 676, 88, 89),
    'snowmud1':  ('tile-B-01.png', 100, 676, 88, 88),
    'snowmud2':  ('tile-B-01.png', 196, 676, 88, 88),
    'cobblehole': ('tile-B-07.png', 196, 196, 88, 88),
    'cobblehole2': ('tile-B-07.png', 292, 196, 88, 88),
    'cobblepatch': ('tile-B-07.png', 388, 196, 88, 88),
    'pit':       ('tile-B-05.png', 482, 674, 92, 91),
    'rubble_flat': ('tile-B-07.png', 289, 529, 81, 48),
    # --- props (3/4 view, anchored bottom-centre) ---
    'tree1':     ('tile-B-03.png', 725, 4, 39, 91),
    'tree2':     ('tile-B-03.png', 580, 388, 39, 91),
    'tree3':     ('tile-B-03.png', 633, 388, 29, 88),
    'tree4':     ('tile-B-03.png', 582, 585, 38, 85),
    'tree5':     ('tile-B-03.png', 725, 578, 39, 94),
    'tree6':     ('tile-B-03.png', 536, 580, 30, 89),
    'stump1':    ('tile-B-03.png', 725, 388, 40, 43),
    'stump2':    ('tile-B-03.png', 726, 450, 39, 29),
    'stump3':    ('tile-B-03.png', 676, 633, 40, 38),
    'stump4':    ('tile-B-03.png', 580, 676, 41, 44),
    'log1':      ('tile-B-03.png', 485, 719, 89, 49),
    'log2':      ('tile-B-03.png', 674, 508, 92, 67),
    'mgnest':    ('tile-B-03.png', 388, 8, 90, 82),
    'mgnest2':   ('tile-B-03.png', 297, 493, 77, 79),
    'wire1':     ('tile-B-03.png', 486, 3, 87, 44),
    'wire2':     ('tile-B-03.png', 486, 50, 87, 44),
    'wire3':     ('tile-B-03.png', 581, 50, 88, 44),
    'wire4':     ('tile-B-01.png', 97, 389, 92, 39),
    'hedgehog1': ('tile-B-03.png', 582, 3, 40, 43),
    'hedgehog2': ('tile-B-03.png', 629, 2, 39, 44),
    'hedgehog3': ('tile-B-01.png', 6, 343, 36, 38),
    'hedgehog4': ('tile-B-01.png', 53, 343, 35, 38),
    'hedgehog5': ('tile-B-07.png', 678, 338, 39, 44),
    'hedgehog6': ('tile-B-07.png', 724, 338, 41, 43),
    'sandbag_h': ('tile-B-03.png', 3, 488, 90, 31),
    'sandbag_h2': ('tile-B-05.png', 581, 484, 86, 41),
    'sandbag_h3': ('tile-B-05.png', 581, 534, 87, 39),
    'sandbag_v': ('tile-B-01.png', 544, 390, 30, 37),
    'dirtmound': ('tile-B-03.png', 674, 295, 92, 41),
    'rubble1':   ('tile-B-07.png', 482, 2, 44, 43),
    'rubble2':   ('tile-B-07.png', 482, 51, 44, 40),
    'rubble3':   ('tile-B-07.png', 386, 196, 44, 42),
    'rubble4':   ('tile-B-07.png', 194, 531, 44, 44),
    'rubble5':   ('tile-B-07.png', 242, 539, 44, 36),
    'rubble6':   ('tile-B-01.png', 387, 28, 91, 65),
    'rubble7':   ('tile-B-01.png', 21, 484, 71, 43),
    'rubble_big': ('tile-B-07.png', 434, 240, 141, 47),
    'stones1':   ('tile-B-07.png', 6, 490, 35, 31),
    'stones2':   ('tile-B-07.png', 104, 490, 36, 31),
    'ruinwall1': ('tile-B-07.png', 585, 20, 77, 75),
    'ruinwall2': ('tile-B-01.png', 481, 340, 95, 41),
    'ruinwall3': ('tile-B-01.png', 196, 339, 80, 43),
    'ruinwall4': ('tile-B-01.png', 579, 150, 78, 40),
    'fencepit':  ('tile-B-01.png', 387, 124, 92, 67),
    'crate1':    ('tile-B-04.png', 530, 627, 44, 42),
    'crate2':    ('tile-B-04.png', 580, 626, 41, 44),
    'crate3':    ('tile-B-04.png', 629, 632, 38, 32),
    'crate4':    ('tile-B-04.png', 676, 630, 41, 36),
    'crate5':    ('tile-B-04.png', 530, 676, 44, 40),
    'planks':    ('tile-B-04.png', 577, 680, 45, 32),
    'barrels':   ('tile-B-04.png', 679, 584, 14, 19),
    'ammocrate': ('tile-B-05.png', 677, 683, 38, 28),
    'ammocrate2': ('tile-B-05.png', 724, 678, 41, 38),
    'shellbox':  ('tile-B-05.png', 630, 723, 38, 43),
    'shellbox2': ('tile-B-05.png', 680, 729, 36, 30),
    'greencrate': ('tile-B-01.png', 683, 207, 26, 23),
    'ammobox_open': ('tile-B-01.png', 679, 340, 35, 39),
    'supplies':  ('tile-B-01.png', 195, 530, 43, 43),
    'backpack':  ('tile-B-01.png', 252, 538, 23, 29),
    'helmet_ger': ('tile-B-01.png', 679, 302, 22, 17),
    'helmet_dirt': ('tile-B-01.png', 486, 731, 35, 27),
    'shells':    ('tile-B-01.png', 727, 297, 27, 28),
    'barrel':    ('tile-B-01.png', 446, 630, 20, 37),
    'turret_ger': ('tile-B-05.png', 674, 391, 42, 34),
    'turret_t34': ('tile-B-05.png', 674, 440, 44, 35),
}

# winter grade: desaturate and blend toward a pale frost colour
FROST = {'at_grass': 0.45, 'at_grass2': 0.45, 'at_mud': 0.15}


def frost(im, k):
    from PIL import ImageEnhance
    a = im.getchannel('A')
    rgb = ImageEnhance.Color(im.convert('RGB')).enhance(1 - k)
    tint = Image.new('RGB', im.size, (176, 184, 178))
    out = Image.blend(rgb, tint, k * 0.55).convert('RGBA')
    out.putalpha(a)
    return out


WEAPON_FILES = [
    'TT', 'LugerP08', 'MosinNagant_0', 'MosinNagant_1', 'Mouser98k_0', 'Mouser98k_1',
    'LeeEnfieldMK2_0', 'LeeEnfieldMK2_1', 'M1Garand', 'PPSH41_0', 'PPSH41_1',
    'MP40_0', 'MP40_1', 'StenMK2', 'Thompson', 'TommyGun', 'StG44',
]


def main():
    cache = {}
    items = []
    for name, (f, x, y, w, h) in SPRITES.items():
        if f not in cache:
            cache[f] = Image.open(os.path.join(EF, f)).convert('RGBA')
        im = cache[f].crop((x, y, x + w, y + h))
        if name in FROST:
            im = frost(im, FROST[name])
        items.append((name, im))
    for wf in WEAPON_FILES:
        im = Image.open(os.path.join(WP, wf + '.png')).convert('RGBA')
        bb = im.getbbox()
        items.append(('w_' + wf, im.crop(bb)))

    # shelf packer, tallest first; 1px gutter
    items.sort(key=lambda it: (-it[1].height, -it[1].width))
    W = 1024
    x = y = shelf_h = 0
    placed = {}
    for name, im in items:
        if x + im.width > W:
            x, y, shelf_h = 0, y + shelf_h + 2, 0
        placed[name] = (x, y, im.width, im.height)
        x += im.width + 2
        shelf_h = max(shelf_h, im.height)
    H = y + shelf_h
    atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for name, im in items:
        px, py, _, _ = placed[name]
        atlas.paste(im, (px, py))
    atlas.save(os.path.join(ROOT, 'assets', 'atlas.png'), optimize=True)
    with open(os.path.join(ROOT, 'js', 'atlas_data.js'), 'w') as fh:
        fh.write('// Generated by tools/build_atlas.py, do not edit by hand.\n')
        fh.write('window.ATLAS = ' + json.dumps(placed, separators=(',', ':')) + ';\n')
    print('atlas %dx%d, %d sprites' % (W, H, len(placed)))


if __name__ == '__main__':
    main()
