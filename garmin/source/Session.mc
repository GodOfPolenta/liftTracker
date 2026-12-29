// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Lang;

// What the main button does now.
enum { DO_NOTHING, DO_CONFIRM, DO_UNDO, DO_START, DO_CANCEL, DO_STOP, DO_GO_ON, DO_CONNECT }

// The workout on the watch: the last answer of the phone, the queue, and what the person is choosing.
// `now` is Unix time in seconds, `ticks` the milliseconds of System.getTimer().
class Session {
    const UNDO_MS = 4000;
    const GUARD_MS = 800;
    const QUESTION_MS = 6000;
    const ABANDONED_S = 10800;
    const LATE_S = 5;
    const PER_REQUEST = 20;

    // The last answer with a workout or without; null before the first one.
    var answer = null;
    var queue = [];
    var seq = 1;
    var view = null;
    var heart = new Heart();
    // Last time the phone answered or something was pressed.
    var used = 0;
    var repsChosen = false;
    // Set by what has to be stored or sent; the app takes it back.
    var changed = false;

    // Numbers chosen for the set to do, kept while the planned ones stay the same: [set id, planned, chosen].
    private var _load = null;
    private var _reps = null;
    // [set id, ticks] of the last confirmation, and of the open question.
    private var _confirmed = null;
    private var _question = null;
    private var _signalled = 0;
    // What a server keeps for the page need not be sent again: the highest number it has (docs/garmin.md, "q").
    private var _kept = 0;

    function workout() {
        return answer == null ? null : answer["w"];
    }

    function restore(stored, now) {
        answer = stored["answer"];
        queue = stored["queue"];
        seq = stored["seq"];
        used = stored["used"];
        heart.workout = stored["hw"];
        heart.samples = stored["h"];
        heart.lastTime = stored["ht"];
        // An old workout comes back only with the phone. Its queue stays.
        if (now - used > ABANDONED_S && answer != null) {
            answer = null;
        }
        refresh();
    }

    function toStore() {
        return {
            "answer" => answer, "queue" => queue, "seq" => seq, "used" => used,
            "hw" => heart.workout, "h" => heart.samples, "ht" => heart.lastTime
        };
    }

    // Events that nobody has yet.
    function unsent() {
        return Core.waiting(queue, _kept);
    }

    function request(bpm) {
        var left = unsent();
        var body = {
            "v" => answer == null ? 0 : answer["v"],
            "e" => left.size() > PER_REQUEST ? left.slice(0, PER_REQUEST) : left,
            "hw" => heart.workout,
            "h" => heart.batch()
        };
        if (bpm != null) {
            body["b"] = bpm;
        }
        return body;
    }

    // False when it is not an answer of docs/garmin.md.
    function take(data, now) {
        if (!(data instanceof Lang.Dictionary) || data["v"] == null) {
            return false;
        }
        used = now;
        _kept = data["q"] == null ? 0 : data["q"];
        if (seq <= _kept) {
            seq = _kept + 1;
        }
        if (data["t"] != null) {
            heart.acknowledge(data["t"]);
        }
        if (data["a"] == null) {
            // Nothing new.
            return true;
        }
        answer = data;
        queue = Core.waiting(queue, data["a"]);
        // Never reuse a number the web app has already seen: it would skip the event.
        if (seq <= data["a"]) {
            seq = data["a"] + 1;
        }
        heart.acknowledge(data["h"]);
        changed = true;
        refresh();
        return true;
    }

    function refresh() {
        var before = current();
        var id = before == null ? "" : before[S_ID];
        view = Core.view(workout(), answer == null ? 0 : answer["a"], queue);
        var set = current();
        if (set == null || !set[S_ID].equals(id)) {
            repsChosen = false;
            _question = null;
        } else if ((set[S_FLAGS] & Core.S_RECORDING) == 0) {
            _question = null;
        }
        if (set != null && !weighted()) {
            repsChosen = true;
        }
    }

    // The set to do, or null.
    function current() {
        return view == null || view[:cur] < 0 ? null : view[:sets][view[:cur]];
    }

    function exercise() {
        var set = current();
        return set == null ? null : workout()["x"][set[S_EX]];
    }

    private function flag(bit) {
        var x = exercise();
        return x != null && (x[X_FLAGS] & bit) != 0;
    }

    function weighted() {
        return flag(Core.X_WEIGHTED);
    }

    function timed() {
        return flag(Core.X_TIMED);
    }

    function hasReps() {
        return current() != null && !timed() && !flag(Core.X_NO_REPS);
    }

    // A load and reps, so there is one to choose.
    function twoNumbers() {
        return weighted() && hasReps();
    }

    private function chosen(pick, planned) {
        return pick != null && pick[0].equals(current()[S_ID]) && pick[1] == planned ? pick[2] : planned;
    }

    function load() {
        return chosen(_load, current()[S_LOAD]);
    }

    function reps() {
        return chosen(_reps, current()[S_REPS]);
    }

    // One step of the chosen number; false when nothing can change.
    function step(way) {
        var set = current();
        if (set == null || running() || (!weighted() && !hasReps())) {
            return false;
        }
        if (hasReps() && repsChosen) {
            _reps = [set[S_ID], set[S_REPS], Core.nextReps(reps(), way)];
        } else {
            var index = exercise()[X_LOADS];
            var loads = index < 0 ? null : workout()["l"][index];
            _load = [set[S_ID], set[S_LOAD], Core.nextLoad(loads, load(), way)];
        }
        return true;
    }

    function choose(reps) {
        if (twoNumbers()) {
            repsChosen = reps;
        }
    }

    // The time of a timed set runs, or is about to.
    function running() {
        var set = current();
        return set != null && timed() && set[S_START] >= 0;
    }

    function asking(ticks) {
        return _question != null && ticks - _question < QUESTION_MS;
    }

    // Since the last confirmation, or -1 when it cannot be undone any more.
    private function sinceConfirmed(ticks) {
        if (_confirmed == null || view == null || running()) {
            return -1;
        }
        var index = Core.indexOf(view[:sets], _confirmed[0]);
        if (index < 0 || view[:sets][index][S_DONE] == 0) {
            return -1;
        }
        var since = ticks - _confirmed[1];
        return since >= 0 && since < UNDO_MS ? since : -1;
    }

    function action(now, ticks) {
        if (view == null) {
            return DO_NOTHING;
        }
        if (asking(ticks)) {
            return DO_GO_ON;
        }
        if (sinceConfirmed(ticks) >= 0) {
            return DO_UNDO;
        }
        var set = current();
        if (set == null) {
            return DO_NOTHING;
        }
        if (!timed()) {
            return DO_CONFIRM;
        }
        if (!running()) {
            return DO_START;
        }
        return now < set[S_START] ? DO_CANCEL : DO_STOP;
    }

    // The main button. Returns what was done, DO_NOTHING when the press was too early or something is missing.
    function press(now, ticks) {
        var what = action(now, ticks);
        used = now;
        if (what == DO_GO_ON) {
            _question = null;
            return what;
        }
        if (what == DO_UNDO) {
            if (sinceConfirmed(ticks) < GUARD_MS) {
                return DO_NOTHING;
            }
            undoLast(now);
            return what;
        }
        if (what == DO_NOTHING) {
            return what;
        }
        var set = current();
        if (what == DO_START) {
            put("s", set[S_ID], now + Core.LEAD_S, -1, -1, -1);
            _signalled = 0;
            return what;
        }
        if (what == DO_CANCEL || what == DO_STOP) {
            // The start itself: a second touch in the same place changes nothing.
            if (now <= set[S_START] - Core.LEAD_S) {
                return DO_NOTHING;
            }
            var held = now - set[S_START];
            if (held < 1) {
                put("u", set[S_ID], now, -1, -1, -1);
                return DO_CANCEL;
            }
            confirm(set, now, ticks, held);
            return DO_STOP;
        }
        if (hasReps() && reps() < 0) {
            // Without reps the set would be empty.
            repsChosen = true;
            return DO_NOTHING;
        }
        if ((set[S_FLAGS] & Core.S_RECORDING) != 0) {
            _question = ticks;
            return DO_NOTHING;
        }
        confirm(set, now, ticks, -1);
        return DO_CONFIRM;
    }

    // "Stop" of the question. False when there is none, or right after it came up.
    function stopRecording(now, ticks) {
        if (!asking(ticks) || ticks - _question < GUARD_MS) {
            return false;
        }
        _question = null;
        confirm(current(), now, ticks, -1);
        return true;
    }

    private function confirm(set, now, ticks, held) {
        var id = set[S_ID];
        _confirmed = [id, ticks];
        put("d", id, now, load(), reps(), held);
        repsChosen = !weighted();
    }

    function canUndo() {
        return view != null && !view[:last].equals("");
    }

    function undoLast(now) {
        if (canUndo()) {
            _confirmed = null;
            put("u", view[:last], now, -1, -1, -1);
        }
    }

    private function put(type, set, at, load, reps, held) {
        queue.add([seq, type, workout()["i"], set, at, load, reps, held]);
        seq++;
        changed = true;
        refresh();
    }

    // Seconds left of the rest, 0 when it is over, -1 without one.
    function restLeft(now) {
        if (view == null || current() == null || view[:rest] < 0) {
            return -1;
        }
        var left = view[:rest] - now;
        return left > 0 ? left : 0;
    }

    // True once for every moment that vibrates: the end of a rest, the start and the goal of a timed set.
    function signal(now) {
        var at = -1;
        if (running()) {
            var set = current();
            var goal = set[S_GOAL] > 0 ? set[S_START] + set[S_GOAL] : -1;
            at = goal > 0 && now >= goal ? goal : set[S_START];
        } else if (restLeft(now) == 0) {
            at = view[:rest];
        }
        if (at < 0 || now < at || now - at >= LATE_S || at == _signalled) {
            return false;
        }
        if (!running() && at - _signalled < LATE_S && _signalled - at < LATE_S) {
            // The phone moved the end of a rest a little: once is enough.
            return false;
        }
        _signalled = at;
        return true;
    }
}
