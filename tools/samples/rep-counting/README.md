# Rep counting samples

Short wrist and forearm clips for the golden tests of `docs/rep-counting.md`.

- `*.csv`: time (s), acceleration (m/s²) and angular velocity (rad/s) at 25 Hz.
- `labels.json`: the reps done, and the name of the exercise in the source.
- `expected.json`: what the reference counts; `short.json`: the same for the first reps of a
  clip (up to `until_s`), with the movement learned from the whole clip. Rewrite them with
  `uv run python -m lifttracker_tools.rep_samples`, never by hand.

Source: [Microsoft Exercise Recognition from Wearable Sensors dataset](https://github.com/microsoft/Exercise-Recognition-from-Wearable-Sensors)
(Morris, Saponas, Guillory, Kelner, "RecoFit", CHI 2014), under the
[Community Data License Agreement - Permissive 2.0](LICENSE-CDLA-Permissive-2.0.txt),
cut, averaged to 25 Hz, converted to SI units and rounded.
