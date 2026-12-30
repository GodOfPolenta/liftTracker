# Exercise animations

Animations of the exercises, front and back, shipped inside the backend image and shown by
the web app when an exercise has no clip of the user's own and no media set is installed on
the instance (`docs/api.md`, "Exercise media").

The files are not here. They have their own repository,
[exercise-animations](https://github.com/PolentaLabs/exercise-animations), with the scripts that make
them and a guide to change them. `backend/Dockerfile` names the exact commit of that
repository the image is built from (`ANIMATIONS_COMMIT`), and copies its `animations/` folder:

- `<animation>-front.webp`, `<animation>-back.webp`: animated WebP, 560 px, transparent
  background, drawn for a light panel.
- `3d/`: the same animations rendered from a 3D model, with the same file names. Optional:
  with at least one file there, the app lets each user choose the style (`drawn` unless they
  do), and an exercise present in one style only is shown in that one.
- `index.json`: for each animation, the side to show first (`main`), the catalog exercises
  it belongs to by their free-exercise-db id (`free_exercise_db`), and the names of custom
  exercises it also fits (`names`, lower case).

## Ship a changed or new animation

1. Merge the change in `exercise-animations`.
2. Put the new commit in `ANIMATIONS_COMMIT` in `backend/Dockerfile`, with a pull request here.

The image build checks that every exercise the index names is in the catalog and that every
file is there. The icons in `web/public/exercise-icons/` are copies of that repository's
`icons/`: when one changes, copy it too. Those in `exercise-icons/drawn/` have the same names and are
a frame of the drawn animation from its main side, half way through, cropped to the man (288 × 288).

## Animations for your own gym

The bundled animations show the equipment of one home gym ([the example](../../docs/example-home-gym.md)). If yours
is different, for example a leg press of another shape, you can replace or add single
exercises on your own server, without changing the code.

**One exercise, for one person.** Upload an image or a short clip with
`PUT /api/v1/exercises/{exercise_id}/media` (`docs/api.md`, "Exercise media"). It is
private to that user and wins over the bundled animation.

**A set for the whole server.** Give the backend your own copy of the animations folder:

1. Download the folder `animations/` of [exercise-animations](https://github.com/PolentaLabs/exercise-animations)
   and put it next to your `compose.yaml`.
2. Draw the exercise with any tool that can export frames, or change the scripts of that
   repository: its guide explains how. Show the start position, the end position and your
   real equipment, from the front and from the back.
3. Save each side as `<animation>-front.webp` and `<animation>-back.webp`, animated, with
   a transparent background.
4. Add or correct the entry in `index.json`: `main` is the side to show first,
   `free_exercise_db` the catalog exercises, `names` your custom exercises in lower case.
5. Mount the folder over the bundled one and restart:

   ```yaml
   services:
     backend:
       volumes:
         - ./animations:/app/animations:ro
   ```

Only share artwork you made yourself or that its licence lets you share.
