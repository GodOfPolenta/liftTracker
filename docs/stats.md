# Statistics, records and session timing

Version 0.15. The rules behind every aggregate the backend computes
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
  `reps_right`. In the same way the time of a set held on each side is the lower of the two.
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

1. **Theory:** for every set 4 s per rep (its own time when it is held or done by time, that of both sides when it has two) and 30 s to get into position,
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

## Cardio fitness

Whether the same effort costs fewer beats, in one result for all the cardio (`fitness.py`). Sessions of different
activities are never compared with each other: each is compared with those of its own kind, and the changes are put together.
Oxygen per heartbeat was tried first and dropped: part of the pulse is there at rest, so at the same
fitness it is higher the harder the walk. Here the resting pulse is taken off before any proportion is made.

**One session.** Only minutes 10 to 20, the time with movement, averaged minute by minute. The minutes are the same for all, because the pulse
drifts upwards during a session and a longer one would look worse. *Effort* above rest:

| Session | Effort | Compared with, always on the same machine |
| --- | --- | --- |
| Treadmill, median speed under 2 m/s | `v × (0.1 + 1.8 × incline)`, v in m/min (ACSM, walking) | Walks within 0.1 m/s |
| Treadmill, from 2 m/s | `v × (0.2 + 0.9 × incline)` (ACSM, running) | Runs within 0.2 m/s |
| Bike, elliptical, rower with power | `W + 25`, on the rower `W + 65` | The same activity |
| Rower without power | W is `2.8 × speed³` | The same |
| Bike, elliptical, stepper with cadence and resistance | The cadence, in the minutes at the median resistance | The same resistance, cadence within 10 % |
| Stepper with step rate only | The step rate | Within 10 % |

The watts added are what moving the body costs with no load; they are indicative and matter little, since only efforts close to each other are compared.
The formulas are right about small differences of incline and less about speed, hence the narrow limits on it. Two machines rarely measure alike.

A session is left out, with its `reason`:

- `short`: ended before minute 20, or fewer than 8 minutes of movement from minute 10;
- `no_heart_rate`: no reading there; `gaps`: readings in less than 80 % of it;
- `no_effort`: the machine did not send what the table asks for;
- `uneven`: fewer than 8 minutes within 20 % of the median effort;
- `lost`: a minute is more than 15 bpm away from one of the 3 before it while the effort did not change (10 %) and nobody stopped; from minute 5 to 10 only
  downwards. Or the whole session is more than 20 bpm below the median of the two before and the two after in its group. The watch read a wrong pulse;
- `not_recorded`: only a workout logged by hand, or outdoors. Hills, wind and stops are not known.

**Groups.** Sessions of the last 180 days (counted from the latest) that are compared with each other as in the table, both or neither *after weights* (started
after the first set with weights of a workout and within 60 minutes from its end), and with an effort within 25 % of the latest one; then the same with those left.
`same_effort_bpm` brings each to the effort of the latest of its group: `rest + (bpm − rest) × latest effort / its effort`, because above rest the pulse
grows about in proportion to the effort. `rest` is the median of the last 30 daily resting heart rates, 60 without any.

**Result.** In each group, the median of the last n sessions minus the median of the n before, n being half of the sessions and 4 at most.
`change_bpm` is the mean of the groups, weighted by the sessions `compared` (2n). With 2 sessions there is a first number, provisional: `changed` stays `null` below 8 in all.

From 8, `changed` says whether it is more than the normal swings of this person, the larger of 5 bpm and `2 × s × √(8 / compared)`, where `s` is the standard deviation
of the sessions around the mean of their half, all groups together, with a usual 3.5 bpm counted as 4 more degrees of freedom.
When the median effort differs between the halves, 0.2 bpm are added for every percent (0.4 without a known resting pulse), for what the correction may get wrong.
Simulated without any real change, with sessions that swing by 3 to 5 bpm, this says "better" by mistake in 0.5 to 2.5 % of the cases.

`left_out` holds the latest 10 sessions left out.

The trend lists, oldest first: per workout average and highest bpm and recovery; per cardio
session heart rate and `after_weights`, workouts of cardio only included; and per day the resting heart rate and VO₂ max of the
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

`next_load_kg` keeps to the `increase_kg` of the exercise (`data-model.md`, "Routine content"): at least that much more, and none
at all when it is 0. Where the gym does not say its loads, a written `increase_kg` is added as it is. A machine that helps (assisted
pull-ups) has no next load, because more of it is easier.

## Next load after a workout

The app offers to write new loads in the routine, for the exercises that are ready (`web/src/lib/nextload.ts`). It is needed because
the load of a routine wins over the one used last time. It never writes by itself.

Nothing is offered for a routine made for one workout, for an exercise by time or on a machine that helps, with an `increase_kg` of 0,
when the last workout with the routine is older than 28 days or has any pain in its feedback, or while a proposal for that routine waits for an answer.

Only the last workout with the routine counts, and only the exercises whose planned sets are still those of that day: a load
changed since, by hand or by an assistant, is a decision. Compared are the working sets as in "Progression"; a last set to failure without
reps is not asked for anything. An exercise is ready when every planned set was done with the planned load at least, no recorded reps in reserve
(`rir`) are fewer than planned, and:

- **every set reached the top of its range:** the next load the gym can make, at least `increase_kg` more. When the loads were
  above the routine's, the next one after the lowest of them;
- **more was lifted than the routine says,** with at least the bottom of the range in every set: the lowest load used. Only for
  exercises with the same load in every set.

With different loads in the sets, the heaviest rises and the others by the same proportion, down to what the gym can make and never below what they were.

An increase that is too big is not offered: the reps to expect are `load × (30 + reps + rir) / next − 30`, with the reps done, the lowest `rir`
recorded, or planned, or else 2; one rep under the bottom of the range is the limit. For a load added to the body both loads count 80 kg more.
With no gym in use, or one without equipment, the increase is 2.5 kg (5 lb for who uses pounds), the step of the buttons of a set, and the app says so;
not for kettlebells, which are further apart. `next_load_kg` of the server stays `null` there. In a gym with equipment but no loads or steps for that exercise,
and without `increase_kg`, no number is known and none is offered.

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

### Loads from one's own history

`ownLoads` in `web/src/lib/ownloads.ts`: for a routine that comes from somebody else, or from a workout of the past "for today" (`shared-routine.md`).

- **From what**: the working sets, drop sets aside, of the last three days with that exercise, within 90 days of the newest one, all with the same load mode.
- **How much**: the best of `load × (30 + done) / (30 + asked)` (Epley, as in the e1RM), where `asked` are the most reps of the range plus the `rir` planned. When fewer reps are asked than were done,
  at most 12 done reps count, and when more are asked, 1.5% less for each beyond five more: at both ends the formula promises too much. Reps kept in reserve that day count as
  done: the `rir` written, else the planned one if the planned reps were reached.
- **With the body** (exercises whose equipment is only `other` or `band`) the load is added to a weight nobody wrote down: 80 kg are counted with it when more reps are asked, and the
  result can be 0.
- **Kept back**: 2.5%, because the best set of that day was one and the plan asks for several. Without the exercise for more than
  28 days 10% more, 90 days 20%, 180 days 35%.
- **Rounded down** to a load the gym can make: the gym of the invitation, else the one in use, else steps of 2.5 kg or 5 lb and the loads already lifted. Where that takes away more than 5%, because the loads are far apart, the next load
  up is taken if it is within what was possible before the 2.5%.
- A set without reps to aim at, as the last one to failure, takes the load of the set before.
- A drop set gets 80% of the set before. Warm-up sets stay without a load and follow the first working set.
- **Left empty**: exercises never done, machines that help ("assisted"), and what was done with the body weight alone the last time. An exercise whose only equipment is a band or
  nothing is not named among those without a load.
- Loads estimated by an assistant (`estimated`) hold only for exercises never done, and are rounded down in the same way; on a machine that helps, up.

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
| 0.14 | Cardio fitness, one result for all the machines, in place of the same walk over time |
| 0.15 | Loads from one's own history, for routines received and from past workouts |
| 0.16 | Next load after a workout; `increase_kg` in the progression |
