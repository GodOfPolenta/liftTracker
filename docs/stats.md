# Statistics, records and session timing

Version 0.13. The rules behind every aggregate the backend computes
(`backend/src/lifttracker_backend/stats.py`). The web app (`api.md`, "Statistics") and
the assistant (`mcp.md`, `get_stats`) read the same numbers from there.

Without a server (`local-mode.md`) the web app computes them itself, with the same rules written in TypeScript
(`web/src/lib/stats.ts`, `strength.ts`, `held.ts`). The examples in `web/src/lib/stats-examples.json` are checked by the
tests of both sides. After a change to a rule, change both and write the examples again
(from `backend/`: `uv run python tests/stats_examples.py`).

## Which sets count

A set counts when it is `completed` and its `set_type` is not `warmup`. Drop sets and
sets to failure count. Planned sets that were not done never count.

Warm-ups move weight too, but they are written down on some days and not on others, and they do not make a workout
harder: in totals and trends they would look like growth. The page of a workout shows their volume apart, beside that of the sets that count.

- **Reps** are `reps`; for a set logged per side, the lower of `reps_left` and
  `reps_right`.
- **Volume** of a set is `load_kg × reps`, doubled when `load_mode` is `per_hand` or
  `per_side` (the bar of a `per_side` load is unknown and left out). A set without a
  load has no volume. A set logged per side has done `reps_left + reps_right` reps, each
  with one hand's load: its volume is `load_kg × (reps_left + reps_right)`, and a
  `per_hand` load is not doubled.
- **Estimated 1RM** (e1RM) uses Epley, `load_kg × (1 + reps / 30)`, on sets of 1 to 12
  reps with a load; a single rep is its own load. `load_kg` is taken as logged, so a
  per-hand load gives a per-hand e1RM.

## Cardio and weights

An exercise of a workout is **cardio** when its catalog entry has `category` `cardio`, when it is
tracked by distance alone (`tracking_type` `distance`), or when a cardio machine recorded one of
its sets (`cardio_session_id`). Everything else is weights.

- A workout with only cardio is a cardio session, not a weights workout. A workout with both counts
  as both, each with its own part.
- The cardio of a workout has the time and the distance of its completed sets. When they carry no
  time and nothing else was done, the time is the length of the workout.
- Cardio adds no sets, reps, volume or muscles to a workout or a period.
- A recorded cardio session (`data-model.md`) counts on its own, unless a workout already holds it:
  one of its sets is linked to it, or a workout of cardio only was going on at the same time.
- A recorded session linked to a set of a deleted workout leaves lists and statistics with that
  workout, unless another workout holds it too. Its document stays: undoing the deletion brings it back.

## Records

Per exercise, over the whole history, in the order the workouts started:

| Kind | Value |
| --- | --- |
| `max_load` | Heaviest `load_kg` moved for at least one rep |
| `e1rm` | Best estimated 1RM of a set |
| `set_volume` | Best volume of one set |
| `session_volume` | Best total volume of the exercise in one workout |
| `reps_at_load` | Most reps at each `load_kg` |

A record falls only when the new value, rounded to two decimals, is strictly greater. Every time it falls an
event is kept with the `value`, the `previous` one, the workout and its start. The first
time an exercise is done its values are stored with `previous = null`; they are a
baseline, not shown as records. Editing or deleting a workout recomputes everything,
because nothing is stored.

## Where the time went

From the `ended_at` of each completed set (and `started_at`, when the logger knows
it), in the order the sets ended:

- the gap before a set is **rest** when the previous set belongs to the same exercise
  entry, **changeover** when it belongs to another one (it includes moving, loading and
  setting up), and **start** for the first set (time since the workout started);
- rest is compared with the `rest_planned_s` of the previous set; the part above the
  plan adds up in `rest_over_planned_s`;
- per workout: total and median rest, total and median changeover, time before the
  first and after the last set, the five longest gaps, and the totals per exercise.

Workouts without set times (imports, old data) have `timing = null`.

**Pauses.** The time in the `pauses` of a workout is not training. It is left out of the duration, of every gap above
and of the time after the last set; `paused_s` says how much it was. Heart rate readings taken in a pause do not count,
and are not missed in the coverage either.

## How long a workout takes

The home page says how long the next routine should take ("about 1 h 30"). It is computed in the web app only
(`web/src/lib/estimate.ts`), in two steps:

1. **Theory:** for every set 4 s per rep (its own time when it is held or done by time) and 30 s to get into position,
   put the weight back and tick it; the planned rest after each set but the last; 2 min per exercise to set it up.
   Cardio planned without a time or a distance lasts as it did the last time; when it was never done, no length is shown.
2. **How it really goes:** each of the last 4 times this routine was done (without pauses) is divided by the theory
   of what was done that time, within 0.5 and 2. The theory is multiplied by `(n × median + 1) / (n + 1)`, `n` being how many
   times there are: the theory weighs as much as one time.

The last time alone is a bad guide: one long chat or a phone call and it is wrong by an hour. A ratio, unlike a
duration, still holds when an exercise is added or taken away. The median forgives one odd day. A workout whose rests are not known (imported)
is left out. The result is shown to the nearest 5 minutes. On 21 past workouts of four routines the typical error was
about 9 minutes, against 18 for the last time alone; the constants were chosen on the same workouts, so expect a little more.

## Periods

Totals per day, calendar week (starting on Monday) or month, in the workout's own
`time_zone`. Weights: workouts, duration (without the time of their cardio), counted sets, reps, volume, and **sets per muscle**,
where a counted set adds 1 to each primary muscle of its exercise and 0.5 to each
secondary one. Cardio: sessions, time and distance.

## Consistency

How regular the training is (`backend/src/lifttracker_backend/progress.py`). A **training day** is a
local date with at least one workout or cardio session.

- `recent` are the last 28 days, today included, and `previous` the 28 before them: training days,
  workouts, cardio sessions, time (weights and cardio together), volume and **strength records**.
  `previous` is `null` when the history does not cover all of it: a newcomer has nothing to be compared with.
- A strength record is a `max_load` or an `e1rm` that beats an earlier one, counted once per
  exercise and workout. Records of volume and of reps at a load are not counted: there would be one in almost every workout.
- `streak_weeks` counts the calendar weeks in a row with at least 2 training days (`streak_min_days`).
  The current week counts once it has them, and does not break the row before. `longest_streak_weeks` is
  the longest ever.

There is no score of effort: time, volume and days are facts, one number made of them is not.

## Strength compared

How much stronger someone is than some weeks ago, or than at the start.

- **Windows:** the best set of the last 28 days against the best of the 28 days that ended `weeks` weeks ago.
  With `weeks` 0, against the 28 days that begin with the third session of each exercise: the first two go
  into learning it and finding the load. The two never overlap, and an exercise is compared only when it was
  done on at least 2 days of both.
- **Measure**, one per exercise, the first that both windows have: estimated 1RM, else the heaviest load (sets
  above 12 reps), else the most reps without a load. An exercise done with the body (`tracking_type`
  `reps_only`) is always compared by reps without a load: a weight hung on the belt says little about the
  whole. Of two equal sets the one with more reps is shown. Cardio is left out.
- **Change** of an exercise: `now / before - 1`. It is `null` for the same heaviest load done for another
  number of reps: better or worse, but nobody can say by how much; it stays out of the totals too. **On the
  whole** it is the median over the exercises compared with a load, so that one new exercise, or one that went
  from a small plate to a large one, does not carry it; those compared by reps are listed but left out,
  because one more rep out of five is not 20% of strength.
- **Per muscle:** the same median over the exercises with that primary muscle.
- **Trend:** one point a week, from the end of the first window to today, with the same median over the same
  exercises. Each one counts with its best of the 28 days up to that point, or with its last known value when
  it was not done in them. The last point is therefore the change on the whole.
- **Break:** `break_days` is the longest stretch without weights that ends in the last 28 days, when it is of
  21 days or more, else `null`. After one the numbers read lower than the strength is, and the app says so.

A change of less than about 5% in one exercise is within the error of the estimate.

## Held load

Whether a lift moves, like with like (`lifts.py`). The e1RM of a day of eights reads several percent below that of a
day of fives with the same strength, so a lift trained both ways seems to go up and down. Here every range of reps is a line of its own.

- **Held** at `R` reps: the heaviest load done for 3 sets of at least `R` reps in a day, which is the third heaviest load among
  the counted sets with `R` reps or more; `reps` is what all three reached. Drop sets are left out. It needs no plan, so it works
  on imported workouts too.
- **Lines** are kept at 3, 5, 8 and 12 reps (`reps_from`). A day belongs to the line of its heaviest held load, the highest `R` if
  several have it. A line whose best is not heavier than that of a line with more reps is left out.
- `best`: the heaviest, then the most reps, on the first day it was reached. `before`: the best up to 12 weeks ago, `null` when there was none.
  `latest`: the last day of the line. `sessions_since_best` counts the days of that line after the best.
- `unchanged`: at least 5 sessions and 42 days since the best, with the line trained in the last 28 days. It is a fact and
  not a verdict: on a real history half of such alarms were followed by progress, and shorter rules were wrong more often.
- **Without a load** (`bodyweight`): the same with the reps held for 3 sets.
- Only sets logged with the `load_mode` of the last session are compared.

## Strength level

How strong a lift is among people of the same sex and body weight. Only the web app computes it, on the device
(`web/src/lib/level.ts`), with or without a server.

- **Data:** the table by sex and body weight of the *GymStreak Training Data Study* (2026), <https://www.gymstreak.com/research/strength-standards>,
  licence CC BY 4.0. It gives the estimated 1RM that 25, 50, 75 and 90 people out of 100 stay below, for each 10 kg of body weight.
  They are people who log their workouts in a gym app: stronger than the general public, weaker than those who compete. Age is not taken into account.
- **Lifts:** the four that were measured, with a barbell: bench press, squat, deadlift, standing press. Every other exercise has no level,
  and none is guessed from another lift. The women's press is left out: one weight band, held up by the 20 kg of the bar.
- **Measure:** the best estimated 1RM of the last 12 months, on sets of 1 to 10 reps with `load_mode` `total`, as in the study.
  A single rep is its own load here, while the study counts it 3% higher.
- **Limits** at a body weight are on the line between the middles of the two nearest bands. Outside the bands there is no level.
- **Levels:** beginner below the first limit, then novice, intermediate, advanced, and very advanced above the fourth. The names are ours;
  the share of people is what the data say, so it is always shown with the name.
- **Body weight** is the last one known: typed in the app (`body_measurement`) or read from a scale (`health_record`), shown with its date. Sex is the `sex` of the profile. Whoever has not
  given them is asked for them there. A friend who looks does not see the level, because it tells the body weight.

## Activity

Cardio minutes and training outside the app (`activity.py`).

- **Minutes** per calendar week: recorded cardio sessions and the cardio of workouts, plus the phone's activities
  that are not one of them (`health-summary.md`, "Workouts": an overlap of half is the same session). Each at least 10 minutes long. Walks of the phone
  only from 4.5 km/h, so a walk without a distance is left out. Strength, stretching and snow sports add no minutes:
  a day on the snow holds lifts and breaks.
- `goal_min` is 150, the lower end of what the WHO recommends for moderate activity (150 to 300). It is a reference, not a target of the person.
- **Days:** the phone's activities of at least 20 minutes that are neither a walk nor already logged, such as snow sports, hiking or cycling. They are training days
  for a calendar. Walks never are.

## Heart rate of a workout

From the workout's own `heart_rate`; without it, from the `heart_rate` health records that
fall between its start and end, when they give at least one reading every 2 minutes on
average (`source` is then `health`). Fewer than 12 readings give `null`.

- **Whole workout:** average, highest and lowest bpm.
- **Coverage:** the share of the workout with readings. A gap between two readings over 30 s, the start
  and the end of the workout included, counts as lost: a watch on the wrist can lose the pulse for minutes
  during weights. `null` when the source is `health`, whose readings are sparse by nature. Below 70 %
  `enough` is false: the workout has no recovery, stays out of the averages over time, and the app
  says that average and highest are only indicative.
- **Set window:** from 60 s before the set ended, or from its start when it lasted longer (its
  `started_at`, else its end minus its `duration_s`), but not before the previous set ended, to
  20 s after, because the pulse at the wrist follows the effort with a delay. **Peak** is
  the highest reading in it. Only completed sets with an end time; warm-ups included and
  marked.
- **Recovery** of a set: its peak minus the mean of the readings from 50 to 70 s after its
  end. Only when the next set ended at least 100 s after it, or it was the last. The higher,
  the faster the heart slows down.
- **Low** of a set: the lowest reading between its end and the end of the next set.
- **Per exercise:** mean bpm over its set windows, highest peak, median recovery.
- **Recovery of the workout:** the median over its sets, when at least 3 have one and the coverage is enough.
- **Series:** the readings averaged into at most 240 points, for the chart.

## The same walk over time

Whether the same work costs fewer beats (`heart.py`). A number that mixes speed, incline and
heart rate was tried first (oxygen per heartbeat) and dropped: part of the pulse is there at rest, so at the same
fitness it is higher the harder the walk.

- **Steady** part of a treadmill session (never of another machine): from minute 10, with the belt moving (0.5 m/s or more), over at least 10 minutes.
  Speed and incline are their medians there. It counts when at least 80 % of the rows stay within 0.2 km/h and
  0.5 % of them, and at least 80 % of those rows have a heart rate; `avg_bpm` is the mean of the minutes.
- **Not trusted:** when the mean of a minute is more than 15 bpm below the one before and speed and incline did not change, the
  watch lost the pulse: the session has no `steady`.
- **After weights** (started within 60 minutes from the end of a weights workout): left out of the comparison.
- **Groups:** sessions within 0.2 km/h and 0.5 % of the latest one, then the same with those left.
- **Change:** median of the last 4 sessions of the group minus the median of the 4 before; `null` below 8.
  It is a real change from 5 bpm (`changed`): less is within what sleep, heat and coffee do. The 5 bpm are provisional,
  from a few walks of one person.

The trend lists, oldest first: per workout average and highest bpm and recovery; per cardio
session heart rate, `steady` and `after_weights`, workouts of cardio only included (without `steady`); and per day the resting heart rate and VO₂ max of the
health records (the last of the day).

There is no automatic heart rate range. Formulas from the age miss a single person by about 20 bpm either way, more than the
ranges differ from one another, and body weight and height do not change them. The person sets the range.

## Progression

Whether an exercise of a routine is ready for more load (`coach.py`; `mcp.md`,
`get_progression`). It is double progression, the rule a rep range already implies:
add reps up to the top of the range, then add load.

The sets compared are the working sets: counted, and neither `drop` sets nor extra sets
beyond the planned ones. The n-th working set done is compared with the n-th planned
one. The sessions are those started from the same routine; when there is none, every
session with the exercise.

| `status` | When, on the latest session |
| --- | --- |
| `increase` | Every planned set was done and each reached the top of its range (`reps_max`, else `reps_min`) |
| `too_heavy` | In the last two sessions at least half of the planned sets were done below the bottom of their range (`reps_min`, else `reps_max`) |
| `continue` | Anything else, also when the load was lowered during the session more than the plan does |
| `no_history` | The exercise was never done |
| `no_target` | The routine gives no reps for it (time or distance) |

`load_kg` is the heaviest working load of the latest session and `next_load_kg` the next
one the gym can make: bar and plates, dumbbells, plates per side, or the step of the
machine or cable when all those that fit the exercise share one. It is `null` when
unknown; it is never invented. The status describes what happened; the decision stays
with the person and their coach, who also know about pain, sleep and deload weeks.

`misses_at_load` counts the latest sessions in a row, all at that same `load_kg`, that
did not reach `increase`: 2 means the same load was missed twice. `increases_in_a_row`
counts the latest sessions that each used more load than the one before: a lift that
goes up every time, without a pause, deserves a second look even when every set was done.

### Lighter load during a workout

`lighterLoad` in `web/src/lib/workout.ts`. During the rest the app offers less load for the sets left of the exercise when the last
normal set was 2 reps or more under `reps_min` (else `reps_max`), or when it and the one before it, at the same load, were both under it.

- **How much**: the reps done say what could be lifted for the reps asked, with Epley as in the e1RM: `load × (30 + done) / (30 + asked)`,
  never under 80% of the load. 72.5 kg for 4 reps instead of 6 gives 68.5 kg.
- **Rounded** to the nearest load that the gym in use (`default_gym_id`) can make with its bars, plates and dumbbells, or with the
  `increment_kg` of its machines, one step lower at least. A gym that does not say: steps of 2.5 kg or 5 lb. A workout and a routine belong to no gym.
- Nothing is offered when the nearest lighter load is more than a quarter lighter.

The sets left at the old load take it, with the reps of their minimum. It is only an offer. Never for warm-ups, drop sets and sets to
failure, without a load, or on machines that help ("assisted"), where the number is the help. Load added to the body counts alone, so there
the step is small. The plan does not change: a session with a lowered load is never an `increase`.

## Later

Velocity records and load-velocity profiles (with sensor data), adherence to a
program, body measurements.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version: counted sets, records, session timing, periods |
| 0.3 | Heart rate of a workout, cardio efficiency, heart trend |
| 0.4 | Progression: status per routine exercise, next load, sessions since the best e1RM |
| 0.5 | Cardio and weights are counted apart |
| 0.6 | A deleted workout takes the cardio sessions linked to it along |
| 0.7 | The heart rate of a set longer than 60 s covers the whole set |
| 0.8 | Totals per day; consistency; strength compared with an earlier time |
| 0.9 | Held load; activity; the same walk over time in place of the efficiency; no `increase` after lowering the load |
| 0.10 | Coverage of the heart rate of a workout; below 70 % no recovery and no place in the trend |
| 0.11 | Rules also in the web app, for use without a server; no rule changed |
| 0.13 | Pauses of a workout are not training; how long a workout takes |
