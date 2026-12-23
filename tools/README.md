# tools

Python tools: reference implementations of the algorithms and what checks them.

| Path | What |
| --- | --- |
| `src/lifttracker_tools/rep_counter.py` | Reference of the rep counter of the watch ([`docs/rep-counting.md`](../docs/rep-counting.md)) |
| `src/lifttracker_tools/rep_samples.py` | Counts the clips in `samples/` and writes the expected results of the golden tests |
| `src/lifttracker_tools/rep_evaluation.py` | Measures the counter on public recordings |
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

After a change to the counter, change `RepCounter.kt` in `android/core` the same way, run
`uv run python -m lifttracker_tools.rep_samples`, and look at what changed in
`expected.json`: the Kotlin tests read the same file.

## Measure the counter on public recordings

The recordings are large and stay out of the repository.

1. Download `exercise_data.50.0000_multionly.mat` (1.6 GB) from the
   [RecoFit repository](https://github.com/microsoft/Exercise-Recognition-from-Wearable-Sensors),
   or MM-Fit (1.7 GB) from [its page](https://mmfit.github.io/) and unpack it.
2. Run one of these; `--every 10` takes one set out of ten and is quicker:

```powershell
uv run --group evaluation python -m lifttracker_tools.rep_evaluation recofit C:\path\exercise_data.50.0000_multionly.mat
uv run --group evaluation python -m lifttracker_tools.rep_evaluation mmfit C:\path\mm-fit
```
