// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Application;
import Toybox.Lang;

// Columns of a routine in the list.
enum { R_FROM, R_NUMBER, R_NAME, R_ABOUT }

// The routines on the watch (docs/garmin.md, "Routines"): the list in use, and a newer one until all of it is here.
// Each routine is stored by itself, under its number: only the one that is started is read back.
class Routines {
    // The list in use as it came, or null.
    var list = null;
    // Which one is on the screen, in the order of the day.
    var at = 0;
    private var _coming = null;
    // Prepared workouts started since the list came: they go to the end of it.
    private var _begun = [];
    // Numbers of the routines stored.
    private var _stored = [];
    // A list that could not be kept is not asked for again.
    private var _refused = null;

    // Numbers are stored after what they name: a stop in between leaves nothing that is counted and missing.
    function restore() {
        var stored = Application.Storage.getValue("routines");
        if (stored instanceof Lang.Dictionary) {
            list = stored["list"];
            _begun = stored["begun"];
            _stored = stored["stored"];
        }
    }

    private function save() {
        Application.Storage.setValue("routines", { "list" => list, "begun" => _begun, "stored" => _stored });
    }

    // Without room only the order of the routines is lost at the next start.
    private function trySave() {
        try {
            save();
        } catch (e) {
            _refused = received();
        }
    }

    private function place(number) {
        return "r" + number;
    }

    // `made_ms` of the list in use, and of the last one received. "" without one.
    function inUse() {
        return list == null ? "" : list["m"];
    }

    function received() {
        return _coming != null ? _coming["m"] : _refused != null ? _refused : inUse();
    }

    // The number of a routine still to be asked for, or null.
    function missing() {
        if (_coming != null) {
            var rows = _coming["i"];
            for (var i = 0; i < rows.size(); i++) {
                if (!keeps(rows[i][R_NUMBER])) {
                    return rows[i][R_NUMBER];
                }
            }
        }
        return null;
    }

    // How many of the coming list are here, and how many there are; null when none is coming.
    function progress() {
        if (_coming == null) {
            return null;
        }
        var rows = _coming["i"];
        var here = 0;
        for (var i = 0; i < rows.size(); i++) {
            if (keeps(rows[i][R_NUMBER])) {
                here++;
            }
        }
        return [here, rows.size()];
    }

    private function keeps(number) {
        for (var i = 0; i < _stored.size(); i++) {
            if (_stored[i] == number) {
                return true;
            }
        }
        return false;
    }

    // What an answer says of the routines. `free`: no workout started here is still to be sent, so the list can change.
    // True when it brought something: the rest is asked for at once.
    function take(data, free, today) {
        var news = false;
        if (data["r"] instanceof Lang.Dictionary) {
            _coming = data["r"];
            _refused = null;
            news = true;
        }
        var one = data["g"];
        if (one != null && _coming != null && !keeps(one[0])) {
            try {
                Application.Storage.setValue(place(one[0]), one[1]);
                _stored.add(one[0]);
                save();
            } catch (e) {
                refuse();
                return false;
            }
            news = true;
        }
        if (_coming != null && free && missing() == null) {
            change(today);
        }
        return news;
    }

    // The coming list does not fit in the storage, or in an answer.
    function refuse() {
        if (_coming != null) {
            _refused = _coming["m"];
            _coming = null;
            clean();
        }
    }

    // Drops what is stored of routines that are not in the list in use.
    private function clean() {
        var rows = list == null ? [] : list["i"];
        var kept = [];
        for (var i = 0; i < _stored.size(); i++) {
            var wanted = false;
            for (var j = 0; j < rows.size(); j++) {
                wanted = wanted || rows[j][R_NUMBER] == _stored[i];
            }
            if (wanted) {
                kept.add(_stored[i]);
            } else {
                Application.Storage.deleteValue(place(_stored[i]));
            }
        }
        _stored = kept;
        save();
    }

    private function change(today) {
        var shown = current(today);
        list = _coming;
        _coming = null;
        _begun = [];
        clean();
        // The one the person is looking at stays on the screen.
        var moved = at > 0;
        at = 0;
        var order = ordered(today);
        for (var i = 0; moved && i < order.size(); i++) {
            if (list["i"][order[i][0]][R_NAME].equals(shown[0][R_NAME])) {
                at = i;
                return;
            }
        }
    }

    // The routines in the order of `today` (20261230): index into the list, and the line on why or "".
    function ordered(today) {
        if (list == null) {
            return [];
        }
        var days = list["d"];
        var order = [];
        var lines = false;
        for (var i = 0; i < days.size(); i++) {
            var day = dayOf(days[i][0]);
            // Before the first day its order holds; after the last, the order of the last without the lines.
            if (i == 0 || day <= today) {
                order = days[i][1];
                lines = i == 0 ? day >= today : day == today;
            }
        }
        var fresh = [];
        var again = [];
        var named = [];
        for (var i = 0; i < order.size(); i++) {
            named.add(order[i][0]);
            sort(order[i][0], lines ? order[i][1] : "", fresh, again);
        }
        for (var i = 0; i < list["i"].size(); i++) {
            if (!holds(named, i)) {
                sort(i, "", fresh, again);
            }
        }
        for (var i = 0; i < again.size(); i++) {
            fresh.add(again[i]);
        }
        return fresh;
    }

    private function sort(index, line, fresh, again) {
        if (holds(_begun, list["i"][index][R_FROM])) {
            again.add([index, ""]);
        } else {
            fresh.add([index, line]);
        }
    }

    private function holds(all, one) {
        for (var i = 0; i < all.size(); i++) {
            if (all[i].equals(one)) {
                return true;
            }
        }
        return false;
    }

    private function dayOf(date) {
        return date.substring(0, 4).toNumber() * 10000 + date.substring(5, 7).toNumber() * 100 + date.substring(8, 10).toNumber();
    }

    // The routine on the screen: its row, the line, its place from 0 and how many there are. Null without routines.
    function current(today) {
        var order = ordered(today);
        if (order.size() == 0) {
            return null;
        }
        if (at >= order.size()) {
            at = 0;
        }
        return [list["i"][order[at][0]], order[at][1], at, order.size()];
    }

    // The next one (`way` 1) or the one before (-1). False at the ends.
    function step(way, today) {
        var next = at + way;
        if (next < 0 || next >= ordered(today).size()) {
            return false;
        }
        at = next;
        return true;
    }

    // The routine as it was sent, or null.
    function read(row) {
        return Application.Storage.getValue(place(row[R_NUMBER]));
    }

    function begun(from) {
        _begun.add(from);
        at = 0;
        trySave();
    }

    // The workout started last was thrown away: its routine takes its place again.
    function forgetLastBegun() {
        if (_begun.size() > 0) {
            _begun = _begun.slice(0, _begun.size() - 1);
            trySave();
        }
    }
}
