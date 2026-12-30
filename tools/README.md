# tools

Python tools: reference implementations of the algorithms and what checks them.

| Path | What |
| --- | --- |
| `src/lifttracker_tools/push_speed.py` | Reference of the speed measured by the watch ([`docs/push-speed.md`](../docs/push-speed.md)) |
| `src/lifttracker_tools/push_samples.py` | Measures the clips in `samples/` and writes the expected results of the golden tests |
| `src/lifttracker_tools/google_play.py` | Gives a release to the testers on Google Play, run by the `Google Play` workflow ([`docs/releasing.md`](../docs/releasing.md)) |
| `app-icon/make_icon.py` | Renders the app icon and writes every size of it for web, phone and watch |
| `samples/` | Anonymous recordings only, never real training data |

The rep, set and velocity algorithm for sensors on the bar
([`docs/algorithm.md`](../docs/algorithm.md)) is not written yet.

## Setup on Windows

1. Install [uv](https://docs.astral.sh/uv/): in PowerShell, `winget install astral-sh.uv`,
   then open a new window. It downloads Python by itself.
2. From the repository: `cd tools`, then `uv sync`.

## Tests

```powershell
uv run ruff format --check .
uv run ruff check .
uv run pytest
```

After a change to the measurement, change `PushMeter.kt` in `android/core` the same way, run
`uv run python -m lifttracker_tools.push_samples`, and look at what changed in
`expected.json`: the Kotlin tests read the same file.

## Make the app icon again

The icon is the man of the exercise animations, seen from behind. To change the pose, the
muscles or the colours, edit `app-icon/make_icon.py`, then from the repository:

```powershell
git clone https://github.com/PolentaLabs/exercise-animations ..\exercise-animations
uv venv --python 3.13 ..\icon-venv
..\icon-venv\Scripts\activate
uv pip install -r ..\exercise-animations\source\requirements.txt potracer
python ..\exercise-animations\source\rest.py
python tools\app-icon\make_icon.py ..\exercise-animations
```

It takes about a minute without a graphics card. The background of the Android icon is
`ic_launcher_background.xml`: keep its colours equal to those in the script.
