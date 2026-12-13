"""
Traces the reading rat into vector paths (src/components/ratVector.ts), so it stays sharp at any size.

    python3 vgen.py ../../src/components/ratVector.ts

Not frames: the rat is a few shapes that move. The back (fills + line work) never changes; the arm is its
outline traced once in each pose and swung about the shoulder; only the glasses are traced per frame, since
they warp as they slip. ratVector.ts holds the shapes and, per frame, how to place them. Same timeline as
gen.py (the PNG version). Needs the same libraries plus `potracer`.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import potrace
from engine import *
from timeline import *

TS = sys.argv[1]
FPS = 30
NA, NB, NC = 15, 19, 19
UP = 2   # coordinates in the file are in half-pixels of the drawing, cropped to the rat

frames = [(0, 0)]
droop, raise_, drop = [], [], []
for k in range(1, NA + 1):
    a, g = (0, 1) if k == NA else A_params(k / NA)
    frames.append((a, g)); droop.append(len(frames) - 1)
for k in range(1, NB + 1):
    a, g = (1, 0) if k == NB else B_params(k / NB)
    frames.append((a, g)); raise_.append(len(frames) - 1)
for k in range(1, NC):
    frames.append(C_params(k / NC)); drop.append(len(frames) - 1)

full0 = compose(*frames[0], COLS)
ys, xs = np.where(full0[..., 3] > 0.02)
X0, X1, Y0, Y1 = xs.min() - 4, xs.max() + 5, ys.min() - 4, ys.max() + 5

def trace(img, thr=0.5, turd=10):
    m = img[Y0:Y1, X0:X1].astype(np.float32)
    m = cv2.resize(m, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC) > thr
    path = potrace.Bitmap(~m).trace(turdsize=turd, alphamax=1.2, opticurve=True, opttolerance=1.0)
    f = lambda p: f'{round(p.x):d} {round(p.y):d}'
    d = []
    for curve in path:
        d.append('M' + f(curve.start_point))
        for s in curve.segments:
            if s.is_corner: d.append('L' + f(s.c) + 'L' + f(s.end_point))
            else: d.append('C' + f(s.c1) + ' ' + f(s.c2) + ' ' + f(s.end_point))
        d.append('Z')
    return ''.join(d)

q = lambda s: "'" + s + "'"
fills = {c: trace((BACK_CLS == c).astype(np.float32)) for c in (BODY, PAPER, EYE)}
back_ink = trace(BACK_INK)
ad, au = trace(Ad), trace(Au)
sil2, sil3 = trace(MSK2), trace(MSK3)
cov2, cov3 = trace(MSK2d), trace(MSK3d)

# glasses: per frame, the first drawing's strokes (warped toward the second) and the second's (warped back)
gl = []
for a, g in frames:
    gw = float(np.clip(g, 0, 1)); gx = float(smooth((gw - 0.38) / 0.24))
    items = []
    if gx < 1: items.append((trace(warp_disp(Hh, DFx, DFy, g), turd=4), 1 - gx))
    if gx > 0: items.append((trace(warp_disp(Ll, DGx, DGy, 1 - g), turd=4), gx))
    gl.append(items)
    print('glasses', len(gl) - 1, [len(d) for d, _ in items], flush=True)

# cv2 angles are counter-clockwise on screen, svg's are clockwise: the svg angle is the negative
rows = []
for (a, g), items in zip(frames, gl):
    aw = float(np.clip(a, 0, 1)); ax = float(smooth((aw - 0.45) / 0.10))
    al2 = float(np.clip(1.6 * (1 - aw), 0, 1)); al3 = float(np.clip(1.6 * aw, 0, 1))
    rows.append(dict(
        rot2=round(-(a * THETA), 3), rot3=round(-(-(1 - a) * THETA), 3),
        al2=round(al2, 3), al3=round(al3, 3), ink2=round(1 - ax, 3), ink3=round(ax, 3),
        glasses=[[d, round(o, 3)] for d, o in items]))

def jsrow(r):
    gs = ','.join(f"[{q(d)},{o:g}]" for d, o in r['glasses'])
    return (f"{{ rot2: {r['rot2']:g}, rot3: {r['rot3']:g}, cover2: {r['al2']:g}, cover3: {r['al3']:g}, "
            f"ink2: {r['ink2']:g}, ink3: {r['ink3']:g}, glasses: [{gs}] }}")

rng = lambda l: f'range({l[0]}, {l[-1]})'
px, py = (PIVOT[0] - X0) * UP, (PIVOT[1] - Y0) * UP
open(TS, 'w').write(f"""// The reading rat as vector shapes (generated, not drawn by hand: see tools/rat-frames/vgen.py).
// Paths are in half-pixels of the original drawing, cropped to the rat: RAT_SIZE is the whole picture.
// The back never changes; the arm is its outline in each pose, swung about RAT_PIVOT; only the glasses are
// a different shape every frame. RAT_FRAMES says, for each frame, how to place them.
export const RAT_SIZE = {{ width: {(X1 - X0) * UP}, height: {(Y1 - Y0) * UP} }};
export const RAT_PIVOT = {{ x: {px:g}, y: {py:g} }};
export const RAT_FPS = {FPS};
export const RAT_PATHS = {{
  body: {q(fills[BODY])},
  paper: {q(fills[PAPER])},
  eye: {q(fills[EYE])},
  backInk: {q(back_ink)},
  /** the arm down (on the receipt) and up (at the glasses): its outline, and the area it hides of the back */
  armDown: {{ ink: {q(ad)}, fill: {q(sil2)}, hides: {q(cov2)} }},
  armUp: {{ ink: {q(au)}, fill: {q(sil3)}, hides: {q(cov3)} }},
}} as const;

export type RatFrame = {{
  /** degrees clockwise the down / up arm is swung about the pivot */
  rot2: number; rot3: number;
  /** how much of the back each arm hides, and how much of its own fill shows (0..1) */
  cover2: number; cover3: number;
  /** opacity of each arm's line work */
  ink2: number; ink3: number;
  /** the glasses' line work as [path, opacity] (two while one drawing hands over to the other) */
  glasses: readonly (readonly [string, number])[];
}};
export const RAT_FRAMES: readonly RatFrame[] = [
{chr(10).join('  ' + jsrow(r) + ',' for r in rows)}
];

const range = (from: number, to: number) => Array.from({{ length: to - from + 1 }}, (_, i) => from + i);
/** Frame indexes for each move, in order. `rest` is the first drawing: glasses on, both paws on the receipt. */
export const RAT_MOVES = {{
  rest: 0,
  /** the glasses slide down; ends on the second drawing */
  droop: {rng(droop)},
  /** the paw comes up and pushes them back; ends on the third drawing */
  raise: {rng(raise_)},
  /** the paw drops back onto the receipt; ends one frame short of `rest` */
  drop: {rng(drop)},
}} as const;
""")
print('wrote', TS, os.path.getsize(TS))
