// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Lang;

// The rules of docs/watch-protocol.md on the arrays of docs/garmin.md. No screen, storage or clock in here:
// times come in as arguments, so the tests can run all of it. "None" is -1.

// Columns of a set.
enum { S_ID, S_EX, S_LABEL, S_TYPE, S_TARGET, S_LOAD, S_REPS, S_REST, S_DONE, S_FLAGS, S_GOAL, S_START }

// Columns of an exercise.
enum { X_NAME, X_FLAGS, X_LOAD_LABEL, X_REPS_LABEL, X_LOADS, X_GROUP }

// Columns of an event.
enum { E_SEQ, E_TYPE, E_WORKOUT, E_SET, E_AT, E_LOAD, E_REPS, E_HELD }

module Core {
    const X_WEIGHTED = 1;
    const X_NO_REPS = 2;
    const X_TIMED = 4;
    const S_FOLLOW = 1;
    const S_RECORDING = 2;

    // Loads are in thousandths.
    const STEP = 2500;
    const TOP = 1000000;
    const FIRST_REPS = 10;
    const TOP_REPS = 100;
    // From the tap to the start of a timed set, to get into position.
    const LEAD_S = 5;

    // What the watch shows: the workout with the queue applied on top. Null without a workout.
    //   :sets, :cur (index of the set to do, -1 when all are done), :rest (its end, or -1), :restS, :last (set id or "")
    function view(workout, ack, queue) {
        if (workout == null) {
            return null;
        }
        var sets = [];
        var given = workout["s"];
        var restS = 0;
        var last = "";
        for (var i = 0; i < given.size(); i++) {
            sets.add(given[i].slice(0, null));
            if (given[i][S_DONE] == 1) {
                restS = given[i][S_REST];
                last = given[i][S_ID];
            }
        }
        var v = { :sets => sets, :cur => -1, :rest => workout["r"], :restS => restS, :last => last };
        for (var i = 0; i < queue.size(); i++) {
            var e = queue[i];
            if (e[E_SEQ] > ack && e[E_WORKOUT].equals(workout["i"])) {
                apply(v, e);
            }
        }
        v[:cur] = firstToDo(sets);
        // Only the set to do can be running, and then there is no rest.
        for (var i = 0; i < sets.size(); i++) {
            if (i != v[:cur]) {
                sets[i][S_START] = -1;
            }
        }
        if (v[:cur] >= 0 && sets[v[:cur]][S_START] >= 0) {
            v[:rest] = -1;
            v[:restS] = 0;
        }
        return v;
    }

    function firstToDo(sets) {
        for (var i = 0; i < sets.size(); i++) {
            if (sets[i][S_DONE] == 0) {
                return i;
            }
        }
        return -1;
    }

    function indexOf(sets, id) {
        for (var i = 0; i < sets.size(); i++) {
            if (sets[i][S_ID].equals(id)) {
                return i;
            }
        }
        return -1;
    }

    function apply(v, e) {
        var sets = v[:sets];
        var index = indexOf(sets, e[E_SET]);
        if (index < 0) {
            return;
        }
        var set = sets[index];
        if (e[E_TYPE].equals("d")) {
            // The first confirmation wins.
            if (set[S_DONE] == 0) {
                applyDone(v, index, e);
            }
        } else if (e[E_TYPE].equals("u")) {
            set[S_START] = -1;
            if (set[S_DONE] == 1) {
                set[S_DONE] = 0;
                v[:rest] = -1;
                v[:restS] = 0;
                if (set[S_ID].equals(v[:last])) {
                    v[:last] = "";
                }
            }
        } else if (e[E_TYPE].equals("s")) {
            if (set[S_DONE] == 0 && set[S_START] < 0 && index == firstToDo(sets)) {
                set[S_START] = e[E_AT];
                v[:rest] = -1;
                v[:restS] = 0;
            }
        }
    }

    function applyDone(v, index, e) {
        var sets = v[:sets];
        var set = sets[index];
        var load = set[S_LOAD];
        var reps = set[S_REPS];
        var follow = (set[S_FLAGS] & S_FOLLOW) != 0;
        for (var i = index + 1; i < sets.size(); i++) {
            var later = sets[i];
            if (later[S_DONE] == 1 || later[S_EX] != set[S_EX] || !later[S_TYPE].equals(set[S_TYPE])) {
                continue;
            }
            var sameLoad = later[S_LOAD] == load;
            var fills = reps < 0 && later[S_REPS] < 0;
            if (fills || (follow && sameLoad && later[S_REPS] == reps)) {
                later[S_REPS] = e[E_REPS];
            }
            if (sameLoad) {
                later[S_LOAD] = e[E_LOAD];
            }
        }
        set[S_LOAD] = e[E_LOAD];
        set[S_REPS] = e[E_REPS];
        set[S_DONE] = 1;
        set[S_START] = -1;
        v[:restS] = set[S_REST];
        v[:rest] = set[S_REST] > 0 ? e[E_AT] + set[S_REST] : -1;
        v[:last] = set[S_ID];
    }

    // The queue without the events up to `ack`.
    function waiting(queue, ack) {
        var left = [];
        for (var i = 0; i < queue.size(); i++) {
            if (queue[i][E_SEQ] > ack) {
                left.add(queue[i]);
            }
        }
        return left;
    }

    // The next load up (`way` 1) or down (-1) from `load`.
    function nextLoad(loads, load, way) {
        if (loads == null || loads.size() == 0) {
            if (load < 0) {
                return way > 0 ? 0 : load;
            }
            var next = way > 0 ? (load / STEP + 1) * STEP : (load + STEP - 1) / STEP * STEP - STEP;
            return next < 0 || next > TOP ? load : next;
        }
        if (load < 0) {
            return way > 0 ? loads[0] : load;
        }
        // Ascending: the first one above, or the last one below.
        var found = load;
        for (var i = 0; i < loads.size(); i++) {
            if (way > 0 && loads[i] > load) {
                return loads[i];
            }
            if (way < 0 && loads[i] < load) {
                found = loads[i];
            }
        }
        return found;
    }

    function nextReps(reps, way) {
        if (reps < 0) {
            return way > 0 ? FIRST_REPS : reps;
        }
        var next = reps + way;
        return next < 0 || next > TOP_REPS ? reps : next;
    }

    // 22500 is "22.5"; `mark` is the decimal mark of the language.
    function loadText(load, mark) {
        if (load < 0) {
            return "-";
        }
        var text = (load / 1000).toString();
        var rest = load % 1000;
        if (rest == 0) {
            return text;
        }
        var decimals = rest.format("%03d");
        while (decimals.substring(decimals.length() - 1, decimals.length()).equals("0")) {
            decimals = decimals.substring(0, decimals.length() - 1);
        }
        return text + mark + decimals;
    }

    function clock(seconds) {
        return (seconds / 60).toString() + ":" + (seconds % 60).format("%02d");
    }

    // The code both screens show while a new watch is allowed.
    function code(key) {
        return (key.substring(0, 4).toNumberWithBase(16) % 10000).format("%04d");
    }
}

// The mean heart rate of windows of 5 s aligned to Unix time, and the samples not yet acknowledged.
class Heart {
    const WINDOW = 5;
    const LIMIT = 720;
    const PER_REQUEST = 60;

    var workout = "";
    // time, bpm, time, bpm…
    var samples = [];
    var lastTime = 0;
    private var _window = 0;
    private var _sum = 0;
    private var _count = 0;

    function add(id, now, bpm) {
        if (!id.equals(workout)) {
            // Samples of one workout only.
            workout = id;
            samples = [];
            _count = 0;
            _sum = 0;
        }
        var start = now - now % WINDOW;
        if (start != _window) {
            close();
            _window = start;
        }
        _sum += bpm;
        _count++;
    }

    function close() {
        if (_count > 0 && _window > lastTime) {
            samples.add(_window);
            samples.add((_sum + _count / 2) / _count);
            lastTime = _window;
            if (samples.size() > LIMIT * 2) {
                samples = samples.slice(samples.size() - LIMIT * 2, null);
            }
        }
        _sum = 0;
        _count = 0;
    }

    function acknowledge(time) {
        var from = 0;
        while (from < samples.size() && samples[from] <= time) {
            from += 2;
        }
        if (from > 0) {
            samples = samples.slice(from, null);
        }
        if (time > lastTime) {
            lastTime = time;
        }
    }

    function batch() {
        return samples.size() > PER_REQUEST * 2 ? samples.slice(0, PER_REQUEST * 2) : samples;
    }
}
