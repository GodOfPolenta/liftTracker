// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Lang;

// What the main button does now.
enum { DO_NOTHING, DO_CONFIRM, DO_UNDO, DO_START, DO_CANCEL, DO_STOP, DO_GO_ON, DO_CONNECT, DO_FINISH, DO_DISMISS, DO_BEGIN, DO_CLOSE }

// The workout on the watch: the last answer of the phone, the queue, and what the person is choosing.
// `now` is Unix time in seconds, `ticks` the milliseconds of System.getTimer().
class Session {
    const UNDO_MS = 4000;
    const GUARD_MS = 800;
    const QUESTION_MS = 6000;
    const ABANDONED_S = 10800;
    const LATE_S = 5;
    const SENDING_MS = 10000;
    // "Workout saved" can be read also when the phone answers at once.
    const SAVED_MS = 4000;
    const PER_REQUEST = 20;

    // The last answer with a workout or without; null before the first one.
    var answer = null;
    // The workout started here, shown until the page has made its own of it.
    var own = null;
    var queue = [];
    var seq = 1;
    var view = null;
    var heart = new Heart();
    // Last time the phone answered or something was pressed.
    var used = 0;
    var repsChosen = false;
    // Set by what has to be stored or sent; the app takes it back.
    var changed = false;
    // Id of the last workout finished here with sets in it, until the page has it; null without one.
    var saved = null;

    // Numbers chosen for the set to do, kept while the planned ones stay the same: [set id, planned, chosen].
    private var _load = null;
    private var _reps = null;
    // [set id, ticks] of the last confirmation, and of the open question.
    private var _confirmed = null;
    private var _question = null;
    // Ticks since which "Finish the workout?" is open, or null.
    private var _finishing = null;
    // Ticks of the last change of screen: a second press at once does nothing.
    private var _turned = null;
    // When the workout of `saved` was finished, for SAVED_MS.
    private var _savedAt = null;
    private var _dismissed = false;
    // The first row shown of the list of the exercises, or null while it is closed; and whether a rest was going on.
    private var _listAt = null;
    private var _resting = false;
    private var _workout = null;
    private var _signalled = 0;
    // Id of the set whose distance goal has vibrated.
    private var _covered = "";
    // What a server keeps for the page need not be sent again: the highest number it has (docs/garmin.md, "q").
    private var _kept = 0;

    function workout() {
        return _workout;
    }

    private function acknowledged() {
        return answer == null ? 0 : answer["a"];
    }

    // The one started here last while its `begin` is not acknowledged, else that of the phone; none once it is finished here.
    private function pick() {
        var left = Core.waiting(queue, acknowledged());
        var begins = Core.holds(left, "b", null);
        var found = begins ? own : answer == null ? null : answer["w"];
        if (!begins && own != null) {
            own = null;
            changed = true;
        }
        return found == null || Core.holds(left, "e", found["i"]) ? null : found;
    }

    function restore(stored, now) {
        answer = stored["answer"];
        if (stored["queue"] != null) {
            // Until 0.2 it stood here; now it comes before, in pieces.
            queue = stored["queue"];
        }
        seq = stored["seq"];
        used = stored["used"];
        saved = stored["saved"];
        // An old workout comes back only with the phone. Its queue stays.
        if (now - used > ABANDONED_S) {
            answer = null;
            own = null;
        }
        refresh();
    }

    function toStore() {
        return {
            "answer" => answer, "seq" => seq, "used" => used, "saved" => saved
        };
    }

    // Another server, or the phone again: it has nothing of what waits here.
    function forgetKept() {
        _kept = 0;
    }

    // Events that nobody has yet.
    function unsent() {
        return Core.waiting(queue, _kept);
    }

    function request(bpm) {
        var left = unsent();
        var events = left.size() > PER_REQUEST ? left.slice(0, PER_REQUEST) : left;
        // The page takes samples only for a workout it knows: they wait for the `begin` before them.
        var early = Core.holds(left, "b", heart.workout) && !Core.holds(events, "b", heart.workout);
        var body = {
            "v" => answer == null ? 0 : answer["v"],
            "e" => events,
            "hw" => heart.workout,
            "h" => early ? [] : heart.batch()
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
        var was = _workout;
        _workout = pick();
        if (_workout == null || was == null || !was["i"].equals(_workout["i"])) {
            _listAt = null;
        }
        view = Core.view(_workout, acknowledged(), queue);
        if (_workout == null) {
            _finishing = null;
        }
        dropSaved();
        var set = current();
        if (set == null || !set[S_ID].equals(id)) {
            repsChosen = false;
            _question = null;
        } else if (!recording() && !(cardio() && running())) {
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

    // Walking, running, a machine: the heart rate and the time instead of numbers to choose.
    function cardio() {
        return flag(Core.X_CARDIO);
    }

    // A machine is recorded for the set to do.
    function recording() {
        var set = current();
        return set != null && (set[S_FLAGS] & Core.S_RECORDING) != 0;
    }

    function hasReps() {
        return current() != null && !timed() && !cardio() && !flag(Core.X_NO_REPS);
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

    // The time of a timed set runs, or is about to; or a set of cardio goes on, on a machine perhaps with a time nobody told.
    function running() {
        var set = current();
        return set != null && ((timed() && set[S_START] >= 0) || (cardio() && (set[S_START] >= 0 || recording())));
    }

    // Seconds since the start of a set of cardio, or -1.
    function elapsed(now) {
        var since = current()[S_START];
        return since < 0 ? -1 : now < since ? 0 : now - since;
    }

    // How far along the goal a set of cardio is, 0 to 1000, or -1 when there is nothing to tell. The time counts before the distance.
    function progress(now) {
        var set = current();
        var goal = set[S_GOAL] > 0 ? set[S_GOAL] : set[S_GOAL_M];
        var done = set[S_GOAL] > 0 ? (running() ? elapsed(now) : 0) : set[S_METRES];
        return goal <= 0 || done < 0 ? -1 : done >= goal ? 1000 : done * 1000 / goal;
    }

    function reached(now) {
        return running() && progress(now) == 1000;
    }

    // One of the two questions is open.
    function asking(ticks) {
        return _finishing != null || askingToStop(ticks);
    }

    function finishing() {
        return _finishing != null;
    }

    private function askingToStop(ticks) {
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
            return showsSaved() ? DO_DISMISS : DO_NOTHING;
        }
        if (asking(ticks)) {
            return DO_GO_ON;
        }
        if (_listAt != null) {
            return DO_CLOSE;
        }
        if (sinceConfirmed(ticks) >= 0) {
            return DO_UNDO;
        }
        var set = current();
        if (set == null) {
            return canEnd() ? DO_FINISH : DO_NOTHING;
        }
        if (!timed() && !cardio()) {
            return DO_CONFIRM;
        }
        if (!running()) {
            return DO_START;
        }
        return !cardio() && now < set[S_START] ? DO_CANCEL : DO_STOP;
    }

    // The main button. Returns what was done, DO_NOTHING when the press was too early or something is missing.
    function press(now, ticks) {
        var what = action(now, ticks);
        used = now;
        if (!canTurn(ticks)) {
            return DO_NOTHING;
        }
        if (what == DO_GO_ON) {
            goOn();
            return what;
        }
        if (what == DO_CLOSE) {
            closeList(ticks);
            return what;
        }
        if (what == DO_DISMISS) {
            _dismissed = true;
            _turned = ticks;
            return what;
        }
        if (what == DO_FINISH) {
            // The button was "Undo" until a moment ago.
            if (_confirmed != null && ticks - _confirmed[1] < UNDO_MS + GUARD_MS) {
                return DO_NOTHING;
            }
            end(now, ticks);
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
            put("s", set[S_ID], now + (cardio() ? 0 : Core.LEAD_S), -1, -1, -1);
            _signalled = 0;
            return what;
        }
        if (what == DO_STOP && cardio()) {
            _question = ticks;
            return DO_NOTHING;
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
        if (recording()) {
            _question = ticks;
            return DO_NOTHING;
        }
        confirm(set, now, ticks, -1);
        return DO_CONFIRM;
    }

    // A workout of a stored routine: `from` is the prepared one, `newId` gives ids. No answer is awaited.
    function begin(from, routine, now, ticks, newId) {
        own = Core.begun(routine, now, newId);
        var ids = [];
        for (var i = 0; i < own["s"].size(); i++) {
            ids.add(own["s"][i][S_ID]);
        }
        queue.add([seq, "b", own["i"], from, now, -1, -1, -1, ids]);
        seq++;
        used = now;
        changed = true;
        _confirmed = null;
        _turned = ticks;
        _signalled = 0;
        refresh();
    }

    // Not right after the last change of screen.
    function canTurn(ticks) {
        return _turned == null || ticks - _turned < 0 || ticks - _turned >= GUARD_MS;
    }

    // The page knows how to finish it from here.
    function canEnd() {
        return workout() != null && workout()["e"] == 1;
    }

    function setsDone() {
        var done = 0;
        for (var i = 0; i < view[:sets].size(); i++) {
            done += view[:sets][i][S_DONE];
        }
        return done;
    }

    // Minutes trained, or -1.
    function minutes(now) {
        var began = workout()["b"];
        return began == null || now < began ? -1 : (now - began + 30) / 60;
    }

    function askToFinish(ticks) {
        if (canEnd()) {
            _question = null;
            _listAt = null;
            _finishing = ticks;
        }
    }

    // The list of the exercises, from the one to do.
    function openList() {
        if (workout() == null) {
            return;
        }
        _listAt = 0;
        var all = Core.rows(workout(), view, "");
        for (var i = 0; i < all.size(); i++) {
            if (all[i][:current]) {
                _listAt = i;
            }
        }
    }

    // The press that closes it, or one right after it closed by itself, confirms nothing.
    function closeList(ticks) {
        _listAt = null;
        _turned = ticks;
    }

    // The first row shown, or null while the list is closed.
    function listAt() {
        return _listAt;
    }

    function scrollList(way) {
        var next = _listAt + way;
        if (next >= 0 && next < Core.rows(workout(), view, "").size()) {
            _listAt = next;
        }
    }

    // Closes the question and changes nothing.
    function goOn() {
        _question = null;
        _finishing = null;
    }

    private function end(now, ticks) {
        var id = workout()["i"];
        var done = setsDone() > 0;
        // The last window would wait for a next one that does not come.
        heart.close();
        _turned = ticks;
        _dismissed = false;
        _confirmed = null;
        put("e", "", now, -1, -1, -1);
        saved = done ? id : null;
        _savedAt = ticks;
    }

    // Called every second.
    function settle(now, ticks) {
        var left = restLeft(now);
        // With every set done there is no rest to end.
        if (_listAt != null && _resting && left == 0) {
            closeList(ticks);
        }
        _resting = left > 0;
        if (_savedAt != null && (ticks < _savedAt || ticks - _savedAt >= SAVED_MS)) {
            _savedAt = null;
            dropSaved();
        }
    }

    private function dropSaved() {
        if (_savedAt == null && saved != null && !Core.holds(queue, "e", saved)) {
            saved = null;
        }
    }

    // "Workout saved", until the page has it (for SAVED_MS at least) or the person goes on.
    function showsSaved() {
        return workout() == null && saved != null && !_dismissed;
    }

    // Just finished: the phone may be about to answer.
    function sending(ticks) {
        return _turned != null && ticks - _turned >= 0 && ticks - _turned < SENDING_MS;
    }

    // "Yes" to the open question: DO_STOP, DO_FINISH, or DO_NOTHING when there is none or right after it came up.
    function agree(now, ticks) {
        if (_finishing != null) {
            if (ticks - _finishing < GUARD_MS) {
                return DO_NOTHING;
            }
            end(now, ticks);
            return DO_FINISH;
        }
        if (!askingToStop(ticks) || ticks - _question < GUARD_MS) {
            return DO_NOTHING;
        }
        _question = null;
        var set = current();
        // On a machine the values come from there.
        var held = recording() ? -1 : elapsed(now);
        if (held == 0) {
            put("u", set[S_ID], now, -1, -1, -1);
            return DO_CANCEL;
        }
        confirm(set, now, ticks, held);
        return DO_STOP;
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

    // True once for every moment that vibrates: the end of a rest, the start and the goal of a timed set, the goal of cardio.
    function signal(now) {
        var at = -1;
        if (cardio() && running()) {
            var set = current();
            if (set[S_GOAL] <= 0) {
                if (!reached(now) || _covered.equals(set[S_ID])) {
                    return false;
                }
                _covered = set[S_ID];
                return true;
            }
            at = set[S_START] < 0 ? -1 : set[S_START] + set[S_GOAL];
        } else if (running()) {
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
