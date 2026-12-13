# rat-frames

Builds the reading rat's animation (`src/components/ReadingRat.tsx`) from the three drawings in
`drawings/`: 1 = glasses on, 2 = glasses slipped, 3 = paw pushing them back up (and back to 1).
(`drawings/orig/` are the drawings before the receipt's third line was added.)

The drawings are line art. `engine.py` works out the fills (rat, receipt, eye, the see-through gaps),
splits each drawing into what's fixed, the glasses (they slide as one piece) and the arm (it swings
rigidly about the shoulder, about -50.75 degrees around (447.5, 433)), and composes any pose in between,
with the arm hiding what's behind it. `timeline.py` has the easing of each move. `vgen.py` traces the
parts into vector paths and writes `src/components/ratVector.ts`: the back once, the arm once in each
pose (the app rotates it), and the glasses once per frame. Pauses between moves are in `ReadingRat.tsx`.

    python3 -m venv .venv && .venv/bin/pip install numpy scipy opencv-python-headless pillow potracer
    .venv/bin/python vgen.py ../../src/components/ratVector.ts

Colours are the app's own (`C.homeBg`, `C.tripBg`, white), set in `ReadingRat.tsx`; `engine.py` only
decides which region gets which of the three. Redrawing a drawing at the same 960px framing is enough
to update the animation, unless it moves the arm's pivot or the fill seeds (`SEEDS` in `engine.py`;
`body` seeds are the back arm). `to-color/` holds the line art as transparent PNGs for colouring by hand.
