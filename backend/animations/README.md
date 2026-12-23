# Exercise animations

The project's own drawings of the exercises, front and back, shipped inside the backend
image and shown by the web app when an exercise has no clip of the user's own and no
media set is installed on the instance (`docs/api.md`, "Exercise media"). They are
licensed like the rest of the repository (AGPL-3.0-or-later).

The files are not on this branch: they are in the folder `animations/` of the branch
[`media`](https://github.com/GodOfPolenta/liftTracker/tree/media), which shares no
history with `main`, so that cloning the code stays light. `backend/Dockerfile` names
the exact commit of `media` the image is built from (`ANIMATIONS_COMMIT`).

- `<animation>-front.webp`, `<animation>-back.webp`: animated WebP, 560 px, transparent
  background, drawn for a light panel.
- `index.json`: for each animation, the side to show first (`main`), the catalog
  exercises it belongs to (`exercise_ids`) and the names of custom exercises it also
  fits (`names`, lower case).
- `3d/`: the same animations rendered from a 3D model, with the same file names, for the
  same light panel. Optional: with at least one file there, the app lets each user choose
  the style (`drawn` unless they do), and an exercise present in one style only is shown in that one.

## Add or replace one animation

Each animation is two files and one entry in `index.json`; nothing else refers to it.

```powershell
git worktree add ..\liftTracker-media media
uv run backend/animations/build.py <folder with the sheets> <animation>
move backend\animations\<animation>-*.webp ..\liftTracker-media\animations\
```

`build.py` explains the sheet format it reads. Then add or correct the entry in
`index.json` on `media`, commit and push there, and put the new commit in
`ANIMATIONS_COMMIT` in `backend/Dockerfile` with a pull request on `main`. The image
build checks that every id of the index is in the catalog and every file is there.

## Animations for your own gym

The bundled animations show the equipment of one home gym (see the main README). If yours
is different, for example a leg press of another shape, you can replace or add single
exercises on your own server, without changing the code.

**One exercise, for one person.** Upload an image or a short clip with
`PUT /api/v1/exercises/{exercise_id}/media` (`docs/api.md`, "Exercise media"). It is
private to that user and wins over the bundled animation.

**A set for the whole server.** Give the backend your own copy of the animations folder:

1. Download the folder `animations/` of the branch `media` and put it next to your
   `compose.yaml`.
2. Draw the exercise with any tool that can export frames: a 3D program, a drawing
   program, a script. Show the start position, the end position and your real equipment,
   from the front and from the back.
3. Save each side as `<animation>-front.webp` and `<animation>-back.webp`, animated, with
   a transparent background. If your tool exports still frames, put them in one sheet per
   side and let `build.py` make the animated files; it writes them next to itself.
4. Add or correct the entry in `index.json`: `main` is the side to show first,
   `exercise_ids` the catalog exercises, `names` your custom exercises in lower case.
5. Mount the folder over the bundled one and restart:

   ```yaml
   services:
     backend:
       volumes:
         - ./animations:/app/animations:ro
   ```

For `build.py`, the folder of an animation holds `front-dark.webp`, `back-dark.webp` (the
sheets) and an `anim.json` like this one: 32 frames of 560 px, 8 per row, still for half a
second, down in about two, a short pause, back up.

```json
{
  "frame": 560,
  "cols": 8,
  "frames": 32,
  "timeline": [[0, 0], [0.5, 0], [2.4, 1], [2.65, 1], [3.85, 0]]
}
```

The scripts that draw the bundled animations are not published yet: the drawing style is
still changing. Only share artwork you made yourself or that its licence lets you share.
