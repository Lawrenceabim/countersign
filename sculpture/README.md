# The statue and the android

These scripts make `justice.bin` and `android.bin` in `frontend/src/scene/`. The site only needs those
files, so run the scripts only to change a figure.

| Script | What it does |
| --- | --- |
| `body.py` | Loads the MakeHuman base body and poses it: one arm raised, one hand on the sword |
| `grip.py` | Closes the fingers and thumb around a handle, and turns the wrist to fit |
| `drape.py` | Simulates a robe of 72,000 points that hangs from the shoulders and a belt |
| `sculpt.py` | Models the hair, blindfold, sash and belt. The belt is tied over the sash and pulls it in |
| `export.py` | Reduces the triangles, works out how much light reaches each fold and writes the file |
| `android.py` | Cuts the head of the same body into the plates, frame and neck of a machine |
| `pack.py` | Works out the light on the android and writes its file |
| `view.py` | Draws quick pictures to check the result |

`export.py` prints where the two handles are. Copy these numbers to `justice.ts` if the pose changes.
The scales, sword, documents and hall are made in the browser by `frontend/src/scene/props.ts`.

## Run it

```sh
git clone --depth 1 https://github.com/makehumancommunity/makehuman mh
uv venv && uv pip install numpy scipy numba trimesh scikit-image embreex fast-simplification pillow
uv run --no-project python drape.py 2   # about 80 seconds
uv run --no-project python export.py
uv run --no-project python android.py   # about 30 seconds
```

## Pictures for the other pages

`pictures.mjs` opens the scenes in a browser and saves still pictures of them to `frontend/src/art/`.
It needs the site (`npm run dev` in `frontend/`) and [Playwright](https://playwright.dev). The site uses WebP files:

```sh
node sculpture/pictures.mjs            # or only some: node sculpture/pictures.mjs scales hall
cd frontend/src/art && for f in *.png; do cwebp -q 80 "$f" -o "${f%.png}.webp" && rm "$f"; done
```

If the portrait for the sign-in page gets another shape, change `ASPECT` in `LiveJustice.tsx` too.

## Source and licence

The body comes from [MakeHuman](https://github.com/makehumancommunity/makehuman), whose assets are
released under CC0 1.0, which allows any use. Everything else was made for Countersign.
