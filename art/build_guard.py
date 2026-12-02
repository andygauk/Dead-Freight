"""Build and export the shared Blackwater guard with Blender 4.3.

Run from the repository root with blender -b -t 2 -P art/build_guard.py.
Coordinate system: +Z up, +Y forward. Heights are in metres.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
TAU = math.tau
role = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'guard'
names = {
    'guard': 'Blackwater Mercenary', 'operative': 'Blackwater Operative',
    'deckhand': 'Blackwater Deckhand', 'engineer': 'Blackwater Engineer',
    'vale': 'Captain Vale', 'response': 'Blackwater Response',
    'lookout': 'Blackwater Lookout',
}
if role not in names:
    raise SystemExit(f"Unknown character role: {role}")
civilian = role in ('deckhand', 'engineer', 'vale')
bpy.ops.wm.read_factory_settings(use_empty=True)

vertices, faces, colors, groups = [], [], [], {}
palette = {
    "skin": "966c53", "skin_light": "b38566", "skin_red": "985e50", "skin_shadow": "624c42",
    "knit": "273136", "knit_rim": "363d3e", "hair": "302725",
    "jacket": "686d54", "jacket_seam": "575e4d", "pants": "4b5342", "pants_seam": "5b6451",
    "rig": "3b4841", "rig_trim": "515d50", "webbing": "7e7c60", "pouch": "59634e",
    "boot": "2b3537", "sole": "202a2b", "glove": "454743", "rubber": "555b55",
    "red_patch": "9b4636", "patch_thread": "bb8e72", "metal": "7e8b84",
    "eye": "a39c8d", "iris": "5b4a37", "pupil": "201c1a", "lid": "795645",
}

# Colours are baked as vertex tints. Each export uses a single draw material.
wardrobe = {
    'operative': dict(jacket='364955', jacket_seam='60737c', pants='303b42',
                      pants_seam='48565c', rig='263741', rig_trim='596e77',
                      webbing='626d65', pouch='465a61', red_patch='ba7042',
                      patch_thread='e0bea0', skin_light='b58c76', hair='392a23'),
    'deckhand': dict(jacket='ab6443', jacket_seam='db9564', pants='263f50',
                     pants_seam='3d6976', rig_trim='efad66', webbing='657075',
                     skin='754c3d', skin_light='9d6a51', skin_shadow='463330'),
    'engineer': dict(jacket='7a8479', jacket_seam='5b6a68', pants='555d58',
                     pants_seam='929086', rig_trim='b79864', webbing='787467',
                     skin_light='b68362', hair='4b4540'),
    'vale': dict(jacket='304b61', jacket_seam='58788c', pants='273b4c',
                 pants_seam='405465', rig_trim='dad8cd', webbing='303a44',
                 skin_light='be9984', hair='a5a9a0', knit='23303d', knit_rim='353e4a'),
    'response': dict(jacket='4b5159', jacket_seam='656e70', pants='343d46',
                     pants_seam='59666d', rig='242e35', rig_trim='657077',
                     webbing='5b646a', pouch='414e56', knit='3c494e', knit_rim='293239'),
    'lookout': dict(jacket='7d6653', jacket_seam='9c7f65', pants='433e3e',
                    pants_seam='6a5c56', rig='4c4943', rig_trim='6f6555', webbing='847052',
                    pouch='6b6252', knit='64544c', knit_rim='82715e',
                    skin='5f4638', skin_light='92705a', skin_shadow='403330'),
}
palette.update(wardrobe.get(role, {}))


def clamp(value, low=0, high=1):
    return max(low, min(value, high))


def rgba(key, variance=1.0):
    rgb = palette.get(key, key)
    output = []
    for i in (0, 2, 4):
        channel = clamp(int(rgb[i:i+2], 16) / 255 * variance)
        output.append(channel / 12.92 if channel < .04045 else ((channel + .055) / 1.055) ** 2.4)
    return (*output, 1.0)


def add_vertex(point, tint, joint, variance=1):
    index = len(vertices)
    vertices.append(point)
    colors.append(rgba(tint, variance))
    assignments = [(joint, 1.0)] if isinstance(joint, str) else joint
    for name, weight in assignments:
        if weight > 0:
            groups.setdefault(name, []).append((index, weight))
    return index


def rings(profile, tint, joint, sides=14, warp=None, tint_at=None, exp=1):
    """Loft horizontal rings. Each ring is (z, x, y, x radius, front radius, back radius)."""
    sections = []
    for i, (z, cx, cy, rx, rf, rb) in enumerate(profile):
        section = []
        for j in range(sides):
            a = TAU * j / sides
            cosine, sine = math.cos(a), math.sin(a)
            x_dir = math.copysign(abs(cosine) ** exp, cosine)
            y_dir = math.copysign(abs(sine) ** exp, sine)
            x = cx + x_dir * rx
            y = cy + y_dir * (rf if sine > 0 else rb)
            if warp:
                x, y, z1 = warp(x, y, z, sine, i)
            else:
                z1 = z
            variance = .97 + .035 * math.sin(j * 13.2 + i * 5.9)
            shade = tint_at(x, y, z1, sine, variance) if tint_at else (tint, variance)
            bone = joint(z) if callable(joint) else joint
            section.append(add_vertex((x, y, z1), shade[0], bone, shade[1]))
        sections.append(section)
    for lower, upper in zip(sections, sections[1:]):
        for j in range(sides):
            k = (j + 1) % sides
            faces.append((lower[j], lower[k], upper[k], upper[j]))
    faces.extend((tuple(reversed(sections[0])), tuple(sections[-1])))


def rounded(cx, cy, cz, rx, ry, rz, tint, joint, sides=12, levels=8, exp=.65, tilt=0):
    profile = []
    for i in range(1, levels):
        latitude = -math.pi / 2 + math.pi * i / levels
        radius = math.cos(latitude) ** exp
        height = math.copysign(abs(math.sin(latitude)) ** exp, latitude) * rz
        profile.append((cz + height, cx + tilt * height, cy, rx * radius, ry * radius, ry * radius))
    rings(profile, tint, joint, sides, exp=exp)


def series(rows, tint, bone, sides=14, exp=1):
    rings(rows, tint, bone, sides, exp=exp)


def pelvis_weight(z):
    waist = clamp((z - .87) / .12)
    return [('hips', 1 - waist), ('chest', waist)]


# Quilted jacket and trousers with a natural waist, shoulders and collar line.
series([
    (.79, 0, 0, .171, .093, .099), (.84, 0, 0, .176, .099, .105), (.89, 0, .003, .159, .102, .104),
    (.96, 0, .003, .156, .101, .103), (1.02, 0, 0, .168, .105, .103),
], "pants", pelvis_weight, 20)
series([
    (.92, 0, .005, .158, .103, .112), (.98, 0, .009, .160, .109, .117),
    (1.05, 0, .012, .162, .107, .118), (1.13, 0, .01, .176, .113, .117),
    (1.23, 0, .018, .196, .118, .121), (1.34, 0, .012, .213, .107, .119),
    (1.40, 0, .002, .211, .103, .104), (1.44, 0, -.009, .151, .076, .076),
    (1.47, 0, -.008, .076, .058, .056),
], "jacket", pelvis_weight, 24, .86)
series([
    (.929, 0, 0, .160, .113, .115), (.95, 0, 0, .164, .116, .115),
    (.97, 0, 0, .162, .114, .115),
], "webbing", "hips", 20, .84)
rounded(0, .122, .95, .032, .015, .018, "metal", "hips", 10, 6)
if not civilian:
    rounded(0, .115, 1.20, .153, .047, .183, "rig", "chest", 16, 10, .49)
    rounded(0, -.105, 1.22, .16, .044, .167, "rig", "chest", 16, 10, .51)
    rounded(0, -.142, 1.30, .086, .041, .103, "pouch", "chest", 12, 8, .48)
    for side in (-1, 1):
        x = side * .10
        rounded(x, .064, 1.382, .041, .064, .036, "webbing", "chest", 12, 8, .53, side * -.25)
        rounded(side * .148, .113, 1.09, .025, .058, .101, "rig_trim", "chest", 10, 7, .51)
        rounded(side * .159, .053, .945, .037, .049, .068, "pouch", "hips", 10, 7, .5)
        for offset in (-.006, .006):
            rounded(x + offset, .155, 1.309, .004, .004, .031, "jacket_seam", "chest", 6, 5)
    for x in (-.092, 0, .092):
        rounded(x, .158, 1.145, .036, .035, .076, "pouch", "chest", 12, 8, .5)
        rounded(x, .181, 1.178, .036, .015, .021, "webbing", "chest", 10, 7, .48)
        rounded(x, .197, 1.171, .008, .006, .012, "rig_trim", "chest", 6, 6)
    rounded(.115, -.164, 1.325, .036, .031, .075, "boot", "chest", 12, 7, .5)
    rounded(.125, -.176, 1.418, .007, .007, .050, "knit", "chest", 8, 6)

if role == 'operative':
    # Close-fitting storm hood folded below the nape and over the harness.
    rounded(0, -.092, 1.405, .137, .092, .077, "jacket_seam", "chest", 18, 9, .73)
    rounded(0, -.141, 1.407, .101, .050, .041, "jacket", "chest", 16, 8)
    for side in (-1, 1):
        rounded(side * .132, -.139, 1.263, .025, .037, .142, "webbing", "chest", tilt=-side * .22)
        rounded(side * .129, -.172, 1.235, .022, .010, .022, "metal", "chest", 8, 6)
    rounded(0, -.191, 1.284, .066, .008, .016, "red_patch", "chest", 14, 7, .5)
    rounded(.186, -.015, .872, .054, .077, .114, "rig", "thigh_r", 12, 9, .52, -.14)
    rounded(-.070, -.170, 1.140, .062, .037, .074, "pouch", "chest", 12, 8, .57)
    rounded(-.108, .006, 1.631, .015, .022, .022, "rig", "head", 12, 8)
elif role == 'response':
    for side in (-1, 1):
        rounded(side * .234, .001, 1.347, .091, .086, .067, "rig", "arm_" + ('l' if side < 0 else 'r'))
    rounded(0, .125, 1.324, .149, .047, .058, "rig_trim", "chest", exp=.47)
elif civilian:
    for side in (-1, 1):
        rounded(side * .092, .111, 1.239, .063, .016, .058, "jacket_seam", "chest", exp=.46)
        rounded(side * .092, .128, 1.257, .064, .010, .013, "rig_trim", "chest", exp=.45)
    rounded(0, .123, 1.183, .009, .010, .226, "jacket_seam", "chest", 8, 7, .55)
    if role == 'vale':
        for side in (-1, 1):
            for i in range(3):
                rounded(side * .196, .026, 1.421 - i * .008, .049, .055, .004, "cfa36b", "chest", 8, 5)
    elif role == 'deckhand':
        for z in (1.275, 1.311):
            rounded(0, -.120, z, .157, .018, .008, "e1cb8a", "chest", 14, 6, .47)
    else:
        rounded(-.089, .133, 1.286, .007, .007, .029, "d4ae77", "chest", 8, 5)

# Legs with independently weighted knees, trouser pockets and laced boots.
for side, suffix in [(-1, 'l'), (1, 'r')]:
    hip, knee, foot = 'thigh_' + suffix, 'shin_' + suffix, 'foot_' + suffix
    x = side * .111
    def leg_weight(z):
        t = clamp((z - .445) / .115)
        return [(hip, t), (knee, 1 - t)]
    series([
        (.13, x, -.01, .047, .053, .050), (.19, x, -.012, .057, .060, .068),
        (.28, x, -.018, .062, .061, .076), (.38, x, -.009, .065, .069, .074),
        (.47, x, .005, .069, .076, .069), (.54, x, .004, .071, .079, .084),
        (.62, x, -.007, .079, .082, .084), (.72, x, -.015, .089, .087, .085),
        (.81, x * .91, -.006, .091, .088, .093), (.86, x * .90, -.005, .082, .084, .093),
    ], "pants", leg_weight, 16, .89)
    rounded(x + side * .065, .01, .661, .035, .062, .094, "pants_seam", hip, 10, 8, .53)
    rounded(x + side * .072, .011, .703, .032, .063, .027, "pants", hip, 10, 7, .56)
    rounded(x, .067, .457, .056, .025, .067, "jacket_seam", knee, 12, 8, .58)
    rounded(x, .028, .060, .060, .131, .061, "boot", foot, 16, 10, .69)
    rounded(x, .028, .025, .063, .134, .024, "sole", foot, 16, 8, .62)
    rounded(x, -.025, .118, .055, .072, .079, "boot", foot, 12, 8, .63)
    for i in range(4):
        rounded(x, .052 + .01 * i, .112 - .010 * i, .034, .004, .004, "rubber", foot, 8, 5)

# Sleeves, fitted elbows, and gloves with molded knuckles and a thumb.
for side, suffix in [(-1, 'l'), (1, 'r')]:
    arm, fore, hand = 'arm_' + suffix, 'fore_' + suffix, 'hand_' + suffix
    def sleeve_weight(z):
        t = clamp((z - 1.15) / .13)
        return [(arm, t), (fore, 1 - t)]
    series([
        (.99, side * .267, .029, .046, .047, .042), (1.04, side * .277, .012, .052, .051, .054),
        (1.12, side * .279, .002, .059, .057, .063), (1.19, side * .273, -.008, .064, .063, .063),
        (1.27, side * .263, -.005, .075, .072, .072), (1.34, side * .242, .003, .079, .078, .078),
        (1.40, side * .219, .002, .072, .074, .070), (1.425, side * .205, .001, .046, .048, .048),
    ], "jacket", sleeve_weight, 14, .9)
    rounded(side * .268, -.062, 1.188, .040, .015, .056, "jacket_seam", fore, 10, 8)
    rounded(side * .277, .026, 1.012, .051, .049, .026, "jacket_seam", fore, 12, 7, .68)
    rounded(side * .271, .039, .953, .045, .035, .060, "skin_light" if civilian else "glove", hand, 14, 8)
    for i in range(4):
        rounded(side * .274 + (i - 1.5) * .017, .061, .928 + abs(i - 1.5)*.007,
                .010, .014, .024, "skin" if civilian else "rubber", hand, 8, 6)
    rounded(side * .236, .059, .955, .017, .020, .029, "skin" if civilian else "glove", hand, 8, 6, .83, -side*.24)
    if civilian:
        continue
    rounded(side * .301, .011, 1.316, .012, .034, .037, "red_patch", arm, 8, 6, .49)
    rounded(side * .309, .011, 1.324, .006, .023, .004, "patch_thread", arm, 8, 6, .49)

# Neck, raised collar, and a modeled face with cheekbones, brows and visible eyes.
series([
    (1.423, 0, -.007, .061, .054, .056), (1.468, 0, -.005, .052, .056, .056),
    (1.521, 0, -.003, .048, .052, .054), (1.552, 0, -.005, .065, .052, .061),
], "skin", "head", 18)
series([
    (1.427, 0, -.005, .077, .067, .067), (1.456, 0, -.004, .066, .059, .060),
    (1.487, 0, -.004, .063, .058, .056),
], "rig_trim", "chest", 20)
face_profile = [
    (1.521, 0, .019, .028, .041, .044), (1.536, 0, .013, .048, .063, .059),
    (1.549, 0, .008, .063, .072, .067), (1.565, 0, .001, .076, .082, .082),
    (1.582, 0, -.001, .086, .084, .084), (1.598, 0, -.002, .091, .085, .088),
    (1.617, 0, -.006, .098, .085, .096), (1.632, 0, -.007, .101, .091, .098),
    (1.647, 0, -.006, .102, .094, .099), (1.661, 0, -.007, .103, .091, .102),
    (1.677, 0, -.008, .100, .090, .105), (1.692, 0, -.009, .101, .093, .106),
    (1.707, 0, -.008, .104, .093, .106), (1.726, 0, -.011, .104, .095, .105),
    (1.748, 0, -.015, .103, .088, .100), (1.770, 0, -.016, .093, .077, .087),
    (1.792, 0, -.019, .073, .055, .064), (1.811, 0, -.023, .036, .028, .034),
]
def ridge(x, z, center_x, center_z, w, h):
    return math.exp(-((x - center_x) / w) ** 2 - ((z - center_z) / h) ** 2)


def shape_face(x, y, z, front, _):
    if front > 0:
        nose = .028 * ridge(x,z,0,1.629,.016,.016) + .017 * ridge(x,z,0,1.659,.013,.036)
        nose += .012 * ridge(abs(x),z,.014,1.622,.013,.011)
        cheek = .008 * ridge(abs(x),z,.056,1.644,.029,.022)
        socket = .012 * ridge(abs(x),z,.041,1.679,.027,.016)
        brow = .006 * ridge(abs(x),z,.039,1.702,.041,.014)
        chin = .004 * ridge(x,z,0,1.555,.037,.017)
        y += (nose + cheek - socket + brow + chin) * front
    return x, y, z


def face_shade(x, _y, z, front, variance):
    amber = .99 + .09 * ridge(abs(x),z,.052,1.648,.033,.025)
    stubble = .20 * ridge(x,z,0,1.558,.059,.029) + .09 * ridge(abs(x),z,.045,1.579,.050,.079)
    eye_shadow = .18 * ridge(abs(x),z,.041,1.682,.027,.014)
    shadow = stubble + eye_shadow
    if front > 0 and z < 1.611:
        shadow += .10 * ridge(x,z,0,1.561,.058,.035) * (1 + math.sin(x * 2121 + z * 942)) / 2
    return "skin_light", variance * (amber - shadow * max(0, front))


face_width = {'operative': .94, 'deckhand': 1.07, 'vale': .98, 'engineer': 1.07}.get(role, 1)
face_profile = [(z, x, y, rx * face_width, rf, rb) for z, x, y, rx, rf, rb in face_profile]
rings(face_profile, "skin_light", "head", 48 if role != 'guard' else 64, shape_face, face_shade)
for side in (-1, 1):
    x = side * .0415
    rounded(side * .100, -.008, 1.645, .016, .021, .032, "skin", "head", 14, 10, .85, side * -.1)
    rounded(side * .111, .004, 1.645, .009, .009, .021, "skin_shadow", "head", 10, 7)
    rounded(x, .061, 1.680, .028, .008, .010, "skin_shadow", "head", 12, 8, .84)
    rounded(x, .064, 1.679, .022, .009, .0073, "eye", "head", 18, 8, .79)
    rounded(x, .0714, 1.679, .009, .0027, .0075, "iris", "head", 14, 8, .86)
    rounded(x, .0734, 1.679, .0045, .0012, .0046, "pupil", "head", 12, 7, .9)
    rounded(x - .002, .0744, 1.681, .0018, .0007, .0018, "eye", "head", 8, 6)
    rounded(x, .068, 1.686, .024, .007, .0034, "lid", "head", 16, 8)
    rounded(x - side*.004, .074, 1.701, .028, .006, .0037, "hair", "head", 16, 7, .57, -side * 1.3)
    rounded(side * .012, .105, 1.621, .0043, .0015, .0023, "skin_shadow", "head", 9, 6)
rounded(0, .0835, 1.588, .025, .004, .0044, "skin_red", "head", 16, 8, .79)
rounded(0, .0871, 1.589, .021, .0013, .0012, "skin_shadow", "head", 14, 7, .86)
# Knit cap sits above the eyes and leaves the ears and nose silhouette readable.
cap = [
    (1.714, 0, -.015, .108, .104, .107), (1.726, 0, -.016, .113, .107, .109),
    (1.755, 0, -.018, .111, .102, .111), (1.782, 0, -.023, .103, .092, .095),
    (1.806, 0, -.027, .091, .077, .076), (1.831, 0, -.030, .061, .046, .047),
    (1.846, 0, -.030, .012, .012, .012),
]
def knit_tint(x, y, z, front, variance):
    stripe = .93 + .115 * math.sin(math.atan2(y + .017, x) * 28)
    return ("knit_rim" if z < 1.755 else "knit", variance * stripe)
if role in ('operative', 'engineer', 'deckhand'):
    def hairline(x, y, z, front, row):
        if row < 3:
            z += max(0, front) * (.043 if role == 'operative' else .027) + .010 * math.sin(x * 21) * front
            z -= max(0, -front) * .077
        return x, y, z - .019

    def hair_tint(x, y, z, front, variance):
        return ("hair", variance * (.97 + .15 * math.sin(x * 222 + y * 34)))
    rings(cap, "hair", "head", 32, warp=hairline, tint_at=hair_tint)
    if role == 'operative':
        rounded(-.029, .018, 1.787, .067, .069, .033, "hair", "head", 16, 7, .88, -.45)
elif role == 'vale':
    rounded(0, -.013, 1.775, .112, .109, .039, "knit", "head", 22, 8, .49)
    rounded(0, .077, 1.755, .102, .083, .013, "knit_rim", "head", 20, 7, .48)
    rounded(0, .092, 1.78, .023, .007, .014, "cfa36b", "head", 12, 7)
elif role == 'response':
    for side in (-1, 1):
        rounded(side * .105, .008, 1.657, .025, .036, .055, "knit_rim", "head", 12, 8, .52)
    rounded(0, -.019, 1.771, .124, .115, .064, "knit", "head", 24, 10, .78)
else:
    rings(cap, "knit", "head", 36, tint_at=knit_tint, exp=.9)

# Each joint points up in the bind pose so exported local axes match the runtime.
bpy.ops.object.armature_add(location=(0, 0, 0))
rig = bpy.context.object
rig.name = "Blackwater Guard Rig"
rig.data.name = "Blackwater Skeleton"
rig.show_in_front = True
bpy.ops.object.mode_set(mode='EDIT')
bones = rig.data.edit_bones
bones.remove(bones[0])
def joint(name, point, parent=None):
    bone = bones.new(name)
    bone.head = point
    bone.tail = Vector(point) + Vector((0, 0, .11))
    if parent:
        bone.parent = bones[parent]

joint('hips', (0, 0, .85))
joint('chest', (0, 0, 1.11), 'hips')
joint('head', (0, 0, 1.49), 'chest')
for side, suffix in [(-1, 'l'), (1, 'r')]:
    joint('arm_' + suffix, (side * .208, .001, 1.372), 'chest')
    joint('fore_' + suffix, (side * .273, -.007, 1.187), 'arm_' + suffix)
    joint('hand_' + suffix, (side * .27, .028, 1.00), 'fore_' + suffix)
    joint('thigh_' + suffix, (side * .111, 0, .842), 'hips')
    joint('shin_' + suffix, (side * .111, .004, .488), 'thigh_' + suffix)
    joint('foot_' + suffix, (side * .111, -.009, .128), 'shin_' + suffix)
bpy.ops.object.mode_set(mode='OBJECT')

mesh = bpy.data.meshes.new("Guard | fitted uniform and portrait")
mesh.from_pydata(vertices, [], faces)
mesh.update()
guard = bpy.data.objects.new(names[role], mesh)
bpy.context.collection.objects.link(guard)
guard.parent = rig
attribute = mesh.color_attributes.new(name="Tint", type='FLOAT_COLOR', domain='POINT')
for vertex, shade in zip(attribute.data, colors):
    vertex.color = shade
mesh.color_attributes.active_color = attribute
for face in mesh.polygons:
    face.use_smooth = True
for name, points in groups.items():
    vg = guard.vertex_groups.new(name=name)
    for index, weight in points:
        vg.add([index], weight, 'REPLACE')
modifier = guard.modifiers.new("Blackwater Skin", 'ARMATURE')
modifier.object = rig
material = bpy.data.materials.new("Uniform and Skin")
material.use_nodes = True
bsdf = material.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Roughness"].default_value = .77
bsdf.inputs["Specular IOR Level"].default_value = .33
vertex_color = material.node_tree.nodes.new('ShaderNodeVertexColor')
vertex_color.layer_name = 'Tint'
material.node_tree.links.new(vertex_color.outputs['Color'], bsdf.inputs['Base Color'])
guard.data.materials.append(material)
bpy.context.scene.unit_settings.system = 'METRIC'
bpy.context.view_layer.objects.active = guard
bpy.ops.object.select_all(action='DESELECT')
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.shading.color_type = 'VERTEX'
            space.region_3d.view_location = (0, 0, .92)
            space.region_3d.view_rotation = Vector((.42, -.89, -.12)).to_track_quat('-Z', 'Y')
            space.region_3d.view_distance = 3.3

# Save the editable mesh and armature, then export the single-material model for WebGL.
bpy.context.preferences.filepaths.save_version = 0
if role == 'guard':
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'art/blackwater-guard.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=str(ROOT / 'src/assets' / f'blackwater-{role}.glb'), export_format='GLB',
                          export_yup=True, export_animations=False, export_vertex_color='MATERIAL')
mesh.calc_loop_triangles()
print(f'{role.upper()} {len(vertices):,} vertices, {len(mesh.loop_triangles):,} triangles, {len(rig.data.bones)} bones')
