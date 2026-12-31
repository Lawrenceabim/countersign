# The Lady Justice statue

These scripts make `frontend/src/scene/justice.bin`. The site only needs that file, so run them only to
change the statue.

| Script | What it does |
| --- | --- |
| `body.py` | Loads the MakeHuman base body and poses it: one arm raised, one hand on the sword |
| `drape.py` | Simulates a robe of 72,000 points that hangs from the shoulders and a belt |
| `sculpt.py` | Models the hair, blindfold, sash and belt |
| `export.py` | Reduces the triangles, works out how much light reaches each fold and writes the file |
| `view.py` | Draws quick pictures to check the result |

The scales, sword, documents and hall are made in the browser by `frontend/src/scene/props.ts`.

## Run it

```sh
git clone --depth 1 https://github.com/makehumancommunity/makehuman mh
uv venv && uv pip install numpy scipy numba trimesh scikit-image embreex fast-simplification pillow
uv run --no-project python drape.py 2   # about 80 seconds
uv run --no-project python export.py
```

## Source and licence

The body comes from [MakeHuman](https://github.com/makehumancommunity/makehuman), whose assets are
released under CC0 1.0, which allows any use. Everything else was made for Countersign.
