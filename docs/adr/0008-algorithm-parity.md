# 0008. Algorithm parity between Kotlin and Python

Date: 2026-11-30 · Status: Accepted

## Context

The rep/set detection algorithm has a Python reference implementation (for tuning and
plots) and a Kotlin implementation in `:core` (for the app). They must give the same
results on the same dumps.

## Decision

- `docs/algorithm.md` specifies the algorithm as **causal and sample-by-sample**
  (streaming), so both implementations can be ported line by line. No zero-phase
  filters (`filtfilt`) or whole-signal operations.
- All computations in double precision.
- Golden tests in CI run both implementations on the shared dumps with declared
  tolerances: identical rep counts and set boundaries, rep boundaries within ±1 sample,
  metrics within 0.1% relative. Intermediate stages are compared too, to make
  failures easy to locate.

## Consequences

Python tooling may use NumPy for analysis and plots, but the reference algorithm itself
is written as a plain streaming loop.
