# Push speed samples

Short wrist and forearm clips for the golden tests of `docs/push-speed.md`.

- `*.csv`: time (s), acceleration (m/s²) and angular velocity (rad/s) at 25 Hz.
- `labels.json`: the reps done, and the name of the exercise in the source. `rest` has none: its
  number is only what the test asks for.
- `expected.json`: start (s), duration (s) and stroke (m) of every push the reference finds. Rewrite it with
  `uv run python -m lifttracker_tools.push_samples`, never by hand.

Source: [Microsoft Exercise Recognition from Wearable Sensors dataset](https://github.com/microsoft/Exercise-Recognition-from-Wearable-Sensors)
(Morris, Saponas, Guillory, Kelner, "RecoFit", CHI 2014), under the
[Community Data License Agreement - Permissive 2.0](LICENSE-CDLA-Permissive-2.0.txt),
cut, averaged to 25 Hz, converted to SI units and rounded.
