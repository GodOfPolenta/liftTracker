# Exercise animations

The project's own drawings of the exercises, front and back, shipped inside the backend
image and shown by the web app when an exercise has no clip of the user's own and no
media set is installed on the instance (`docs/api.md`, "Exercise media"). They are
licensed like the rest of the repository (AGPL-3.0-or-later).

- `<animation>-front.webp`, `<animation>-back.webp`: animated WebP, 560 px, transparent
  background, drawn for a dark page.
- `index.json`: for each animation, the side to show first (`main`), the catalog
  exercises it belongs to (`exercise_ids`) and the names of custom exercises it also
  fits (`names`, lower case).

## Add or replace one animation

Each animation is two files and one entry in `index.json`; nothing else refers to it.

```powershell
uv run backend/animations/build.py <folder with the sheets> <animation>
```

`build.py` explains the sheet format it reads. Then add or correct the entry in
`index.json` (the tests check that every id is in the catalog and every file is there)
and commit the two files.
