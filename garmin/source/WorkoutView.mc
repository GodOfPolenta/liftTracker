// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.WatchUi;

// The screen of docs/design.md for the watch: one set, everything centred, one button at the bottom.
class WorkoutView extends WatchUi.View {
    // Places for the taps, set while drawing.
    var width = 0;
    var numbersTop = 0;
    var numbersMiddle = 0;
    var buttonTop = 0;

    private var _app;
    private var _height = 0;
    private var _round = true;
    // The dark column of docs/design.md, or its nearest in 64 colours.
    private var _text = 0xFFFFFF;
    private var _muted = 0xAAAAAA;
    private var _line = 0x555555;
    private var _panel = 0x555555;
    private var _onAction = 0x000000;
    private var _over = 0xFF5555;
    private var _warm = 0xFFAA00;
    private var _danger = 0xFFFFFF;
    private var _lost = 0xFF5555;
    private var _ok = 0x55AA55;
    // Behind white words.
    private var _remove = 0xAA0000;
    // The set on the screen, and since when: a long name begins with its beginning.
    private var _shown = "";
    private var _shownSince = 0;
    private var _workout = "";
    private var _workoutSince = 0;
    // The heart rate stands large in the middle, so not at the top.
    private var _largeHeart = false;

    function initialize(app) {
        View.initialize();
        _app = app;
        var settings = System.getDeviceSettings();
        _round = settings.screenShape == System.SCREEN_SHAPE_ROUND;
        if ((settings has :requiresBurnInProtection) && settings.requiresBurnInProtection) {
            _text = 0xF3F4F5;
            _muted = 0xA3A9B1;
            _line = 0x30343A;
            _panel = 0x212428;
            _onAction = 0x121315;
            _over = 0xFF7A60;
            _warm = 0xE0B341;
            _danger = 0xFF8A80;
            _lost = 0xFF8A80;
            _ok = 0x4CC38A;
        }
    }

    function onUpdate(dc) as Void {
        width = dc.getWidth();
        _height = dc.getHeight();
        buttonTop = _height * 77 / 100;
        numbersTop = _height * 38 / 100;
        numbersMiddle = _height * 60 / 100;
        dc.setColor(_text, 0x000000);
        dc.clear();
        if (dc has :setAntiAlias) {
            dc.setAntiAlias(true);
        }
        var session = _app.session;
        var now = Clock.now();
        var ticks = System.getTimer();
        _largeHeart = false;
        if (session.workout() == null) {
            noWorkout(dc);
        } else if (session.asking(ticks)) {
            question(dc);
        } else if (session.listAt() != null) {
            rest(dc, session.restLeft(now));
            list(dc);
            button(dc, DO_CLOSE);
            startMark(dc);
        } else if (session.current() == null) {
            complete(dc, now);
            button(dc, session.action(now, ticks));
        } else if (session.cardio()) {
            cardio(dc, now);
            button(dc, session.action(now, ticks));
        } else {
            rest(dc, session.restLeft(now));
            header(dc, now);
            if (session.timed()) {
                time(dc, now);
            } else {
                numbers(dc);
            }
            button(dc, session.action(now, ticks));
            if (session.restLeft(now) < 0) {
                startMark(dc);
            }
        }
        topLine(dc);
    }

    private function text(id) {
        return WatchUi.loadResource(id);
    }

    // Half of the width the screen has at `y`, with a margin for the ring.
    private function halfAt(y) {
        if (!_round) {
            return width / 2 - width / 30;
        }
        var r = width / 2 - width / 18;
        var d = y - _height / 2;
        return d * d >= r * r ? 0 : Math.sqrt(r * r - d * d).toNumber();
    }

    // The room of a line of `font` whose middle is at `y`.
    private function room(dc, y, font) {
        var half = dc.getFontHeight(font) * 35 / 100;
        var above = halfAt(y - half);
        var below = halfAt(y + half);
        return (above < below ? above : below) * 2;
    }

    private function draw(dc, x, y, font, words, colour) {
        dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, words, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    // The largest of `fonts` in which `words` fit `most`, the smallest when none does.
    private function fitting(dc, words, fonts, most) {
        for (var i = 0; i < fonts.size(); i++) {
            if (dc.getTextWidthInPixels(words, fonts[i]) <= most) {
                return fonts[i];
            }
        }
        return fonts[fonts.size() - 1];
    }

    private function cut(dc, words, font, most) {
        if (dc.getTextWidthInPixels(words, font) <= most) {
            return words;
        }
        var length = words.length();
        while (length > 1 && dc.getTextWidthInPixels(words.substring(0, length) + "...", font) > most) {
            length--;
        }
        return words.substring(0, length) + "...";
    }

    private function lineOf(dc, y, words, fonts, colour) {
        var most = room(dc, y, fonts[fonts.size() - 1]);
        var font = fitting(dc, words, fonts, most);
        draw(dc, width / 2, y, font, cut(dc, words, font, most), colour);
    }

    // `words` broken between words into lines that fit the middle of the screen, or `most`.
    private function lines(dc, words, font) {
        return broken(dc, words, font, width * 78 / 100);
    }

    private function broken(dc, words, font, most) {
        var all = [];
        var line = "";
        var left = words;
        while (left.length() > 0) {
            var space = left.find(" ");
            var word = space == null ? left : left.substring(0, space);
            left = space == null ? "" : left.substring(space + 1, left.length());
            var longer = line.length() == 0 ? word : line + " " + word;
            if (line.length() > 0 && dc.getTextWidthInPixels(longer, font) > most) {
                all.add(line);
                line = word;
            } else {
                line = longer;
            }
        }
        all.add(line);
        return all;
    }

    // Draws them from `y`, the middle of the first one; returns the middle of the next.
    private function paragraph(dc, y, all, font, colour) {
        for (var i = 0; i < all.size(); i++) {
            draw(dc, width / 2, y, font, all[i], colour);
            y += dc.getFontHeight(font) * 9 / 10;
        }
        return y;
    }

    // What to do, and below it in small why or where, together in the middle of the screen.
    // `middle` is in hundredths of the height.
    private function message(dc, title, words, middle) {
        var large = Graphics.FONT_TINY;
        var small = Graphics.FONT_XTINY;
        var first = lines(dc, title, large);
        var second = lines(dc, words, small);
        var gap = _height / 30;
        var tall = (first.size() * dc.getFontHeight(large) + second.size() * dc.getFontHeight(small)) * 9 / 10 + gap;
        var y = paragraph(dc, _height * middle / 100 - tall / 2 + dc.getFontHeight(large) / 2, first, large, _text);
        paragraph(dc, y + gap, second, small, _muted);
    }

    private function complete(dc, now) {
        var session = _app.session;
        if (!session.canEnd()) {
            message(dc, text(Rez.Strings.complete), text(Rez.Strings.complete_desc), 53);
            return;
        }
        var minutes = session.minutes(now);
        var done = session.setsDone();
        message(dc, text(Rez.Strings.all_done), minutes < 0 ? ofSets(done, done) : Lang.format(text(Rez.Strings.time), [minutes]), 46);
        startMark(dc);
    }

    // "3 of 4 done".
    private function ofDone(done, all) {
        return Lang.format(text(done == 1 ? Rez.Strings.one_done : Rez.Strings.some_done), [done, all]);
    }

    private function ofSets(done, all) {
        return Lang.format(text(Rez.Strings.sets_done), [done, all]);
    }

    // Finished here: where the workout is, and what brings it to the phone.
    private function saved(dc) {
        var session = _app.session;
        var words = Rez.Strings.saved_waiting;
        if (session.unsent().size() == 0) {
            words = Rez.Strings.saved_server;
        } else if (session.sending(System.getTimer())) {
            words = Rez.Strings.saved_sending;
        }
        message(dc, text(Rez.Strings.saved), text(words), 45);
        button(dc, DO_DISMISS);
        startMark(dc);
    }

    // The routine to start: its name, why this one, its length; along the left edge, one dot for each routine.
    private function routine(dc, shown) {
        var row = shown[0];
        var small = Graphics.FONT_XTINY;
        var font = Graphics.FONT_SMALL;
        var name = lines(dc, row[R_NAME], font);
        if (name.size() > 1) {
            font = Graphics.FONT_TINY;
            name = lines(dc, row[R_NAME], font);
        }
        if (name.size() > 2) {
            name = [name[0], name[1] + "..."];
        }
        var below = shown[1].equals("") ? [] : lines(dc, shown[1], small);
        var why = below.size();
        var about = row[R_ABOUT];
        var comma = about.find(", ");
        if (comma != null && dc.getTextWidthInPixels(about, small) > width * 78 / 100) {
            // "about 55 min" stays in one piece.
            below.add(about.substring(0, comma));
            about = about.substring(comma + 2, about.length());
        }
        below.add(about);
        if (name.size() + below.size() > 5) {
            below = below.slice(0, 5 - name.size());
        }
        var tall = dc.getFontHeight(font) * 9 / 10;
        var gap = _height / 50;
        var under = below.size() * dc.getFontHeight(small) * 9 / 10;
        var y = _height * 46 / 100 - (name.size() * tall + gap + under) / 2 + tall / 2;
        for (var i = 0; i < name.size(); i++) {
            lineOf(dc, y, name[i], [font, Graphics.FONT_TINY, small], _text);
            y += tall;
        }
        y = y - tall / 2 + gap + dc.getFontHeight(small) / 2;
        for (var i = 0; i < below.size(); i++) {
            y = paragraph(dc, y, [below[i]], small, i < why ? _text : _muted);
        }
        if (shown[3] > 1) {
            places(dc, shown[2], shown[3]);
        }
        button(dc, DO_BEGIN);
        startMark(dc);
    }

    // Which of `all` is on the screen, between the arrows of UP and DOWN.
    private function places(dc, at, all) {
        var gap = _height / 22;
        var dots = all > 8 ? 0 : all;
        for (var i = 0; i < dots; i++) {
            dc.setColor(i == at ? _text : _line, Graphics.COLOR_TRANSPARENT);
            var y = _height / 2 + gap * (i * 2 - dots + 1) / 2;
            dc.fillCircle(edgeAt(y), y, i == at ? width / 65 : width / 100 + 1);
        }
        var far = gap * (dots + 1) / 2 + gap / 4;
        triangle(dc, edgeAt(_height / 2 - far), _height / 2 - far, _height / 60, true, at > 0 ? _text : _line);
        triangle(dc, edgeAt(_height / 2 + far), _height / 2 + far, _height / 60, false, at < all - 1 ? _text : _line);
    }

    // Just inside the left edge of the screen at `y`.
    private function edgeAt(y) {
        return _round ? width / 2 - halfAt(y) - width / 70 : width / 22;
    }

    private function noWorkout(dc) {
        var state = _app.link.state;
        var server = _app.link.server != null;
        if (_app.signingIn() || _app.signInFailed) {
            var failed = !_app.signingIn();
            message(dc, text(failed ? Rez.Strings.not_connected : Rez.Strings.sign_in), text(failed ? Rez.Strings.not_connected_desc : Rez.Strings.sign_in_desc), 46);
            if (_app.offersSignIn()) {
                button(dc, DO_CONNECT);
                startMark(dc);
            }
            return;
        }
        if (_app.session.showsSaved()) {
            saved(dc);
            return;
        }
        var shown = _app.offersRoutine();
        if (shown != null) {
            routine(dc, shown);
            return;
        }
        if (state == LINK_NOT_ALLOWED && !server) {
            var font = Graphics.FONT_XTINY;
            paragraph(dc, _height * 24 / 100, lines(dc, text(Rez.Strings.allow), font), font, _text);
            draw(dc, width / 2, _height * 52 / 100, Graphics.FONT_NUMBER_MEDIUM, Core.code(_app.key), _text);
            paragraph(dc, _height * 72 / 100, lines(dc, text(Rez.Strings.allow_desc), font), font, _muted);
            return;
        }
        if (_app.asksPhone()) {
            choice(dc, text(Rez.Strings.which_phone), text(Rez.Strings.android), _panel, false);
            button(dc, DO_CONNECT);
            startMark(dc);
            return;
        }
        if (_app.showsAndroid()) {
            var code = _app.showsError() ? " (" + Lang.format(text(Rez.Strings.error), [_app.link.lastCode]) + ")" : "";
            message(dc, text(Rez.Strings.no_app), text(Rez.Strings.no_app_desc) + code, 53);
            return;
        }
        if (_app.offersSignIn()) {
            message(dc, text(Rez.Strings.ended), text(Rez.Strings.ended_desc), 46);
            button(dc, DO_CONNECT);
            startMark(dc);
            return;
        }
        if (state == LINK_NO_APP) {
            message(dc, text(Rez.Strings.no_server), text(Rez.Strings.no_server_desc) + " (" + _app.link.lastCode + ")", 53);
            return;
        }
        if (state == LINK_NO_PHONE && server) {
            message(dc, text(Rez.Strings.no_phone), text(Rez.Strings.no_phone_desc), 53);
            return;
        }
        var coming = _app.routines.progress();
        if (state == LINK_OK && coming != null) {
            message(dc, text(Rez.Strings.loading), coming[0].toString() + " / " + coming[1], 53);
            return;
        }
        var words = Rez.Strings.waiting;
        if (state == LINK_OK) {
            words = server ? Rez.Strings.connected_server : Rez.Strings.connected;
        } else if (state == LINK_NO_PHONE) {
            words = Rez.Strings.no_phone;
        }
        message(dc, text(Rez.Strings.none), text(words), 53);
    }

    private function question(dc) {
        var session = _app.session;
        var ask = Rez.Strings.stop_recording;
        var yes = Rez.Strings.stop;
        if (session.finishing()) {
            var done = session.setsDone();
            ask = done == 0 ? Rez.Strings.delete_question : Rez.Strings.finish_question;
            yes = done == 0 ? Rez.Strings.delete : Rez.Strings.finish_save;
            lineOf(dc, _height * 42 / 100, done == 0 ? text(Rez.Strings.no_sets) : ofSets(done, session.view[:sets].size()), [Graphics.FONT_XTINY], _muted);
        }
        var deletes = session.finishing() && session.setsDone() == 0;
        choice(dc, text(ask), text(yes), deletes ? _remove : _panel, session.finishing());
        button(dc, DO_GO_ON);
    }

    // A question, and the answer of UP. The other is the button at the bottom. `more`: a line stands between the two.
    private function choice(dc, ask, yes, colour, more) {
        var asked = lines(dc, ask, Graphics.FONT_TINY);
        var top = more ? _height * 21 / 100 : _height * 33 / 100 - (asked.size() - 1) * dc.getFontHeight(Graphics.FONT_TINY) * 45 / 100;
        paragraph(dc, top, asked, Graphics.FONT_TINY, _text);
        var half = _height / 10;
        dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
        var side = width / 9;
        dc.fillRoundedRectangle(side, numbersMiddle - half, width - side * 2, half * 2, half);
        var x = width / 2;
        if (hasUpButton()) {
            // The key that does it: UP, on the left.
            triangle(dc, side + half * 9 / 10, numbersMiddle, _height / 40, true, _text);
            x += half / 2;
            keyMark(dc, 188, 172);
        }
        draw(dc, x, numbersMiddle, fitting(dc, yes, [Graphics.FONT_TINY, Graphics.FONT_XTINY], width - side * 2 - half * 5 / 2), yes, _text);
    }

    private function hasUpButton() {
        return (System.getDeviceSettings().inputButtons & System.BUTTON_INPUT_UP) != 0;
    }

    // A short arc beside the START key, which does what the button at the bottom says. The ring of a rest takes its place.
    private function startMark(dc) {
        keyMark(dc, 38, 22);
    }

    private function keyMark(dc, from, to) {
        if (_round && hasUpButton()) {
            dc.setPenWidth(width / 52 + 1);
            dc.setColor(_text, Graphics.COLOR_TRANSPARENT);
            dc.drawArc(width / 2, _height / 2, width / 2 - width / 26, Graphics.ARC_CLOCKWISE, from, to);
        }
    }

    // The rest empties along the edge, open at the bottom where the button is.
    private function rest(dc, left) {
        var total = _app.session.view[:restS];
        if (left < 0) {
            return;
        }
        if (total < left) {
            total = left;
        }
        ring(dc, left == 0 ? _over : _line, total > 0 ? left * 1000 / total : 0, _text);
    }

    // Along the edge from the left of the button to its right, `full` thousandths of it in `colour`.
    private function ring(dc, track, full, colour) {
        var pen = width / 52 + 1;
        dc.setPenWidth(pen);
        if (!_round) {
            dc.setColor(track, Graphics.COLOR_TRANSPARENT);
            dc.fillRectangle(0, 0, width, pen);
            if (full > 0) {
                dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
                dc.fillRectangle(0, 0, width * full / 1000, pen);
            }
            return;
        }
        var r = width / 2 - pen;
        dc.setColor(track, Graphics.COLOR_TRANSPARENT);
        dc.drawArc(width / 2, _height / 2, r, Graphics.ARC_CLOCKWISE, 214, 326);
        var sweep = 248 * full / 1000;
        if (sweep > 0) {
            dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
            dc.drawArc(width / 2, _height / 2, r, Graphics.ARC_CLOCKWISE, 214, (574 - sweep) % 360);
        }
    }

    // Set, target and countdown; then group and exercise.
    private function header(dc, now) {
        var session = _app.session;
        var set = session.current();
        var x = session.exercise();
        var words = groupLine();
        var y = _height * (words.equals("") ? 200 : 185) / 1000;
        var parts = [[set[S_LABEL], set[S_TYPE].equals("warmup") ? _warm : _text]];
        var target = set[S_TARGET];
        if (session.timed()) {
            // The goal stands large below until the time runs.
            target = session.running() && set[S_GOAL] > 0 ? Core.clock(set[S_GOAL]) : "";
        }
        var left = session.restLeft(now);
        // During a rest its time has the room, to be read from the bench: the reps stand below anyway.
        if (!target.equals("") && left < 0) {
            parts.add([target, _text]);
        }
        if (left == 0) {
            parts.add([text(Rez.Strings.rest_over), _over]);
        } else if (left > 0) {
            parts.add([Core.clock(left), _text]);
        }
        colours(dc, y, parts, words.equals("") ? Graphics.FONT_SMALL : Graphics.FONT_TINY);
        if (!words.equals("")) {
            group(dc, _height * 265 / 1000, words);
        }
        name(dc, _height * (words.equals("") ? 315 : 345) / 1000, now);
    }

    // Its place goes before the name of the next one is cut.
    private function group(dc, y, words) {
        var font = Graphics.FONT_XTINY;
        var at = words.find(" · ");
        if (at != null && dc.getTextWidthInPixels(words, font) > room(dc, y, font)) {
            words = words.substring(at + 3, words.length());
        }
        lineOf(dc, y, words, [font], _muted);
    }

    // "Superset A1"; "A1 · then A2 Pull-up" when the next set is of another exercise; "" when there is nothing to say.
    private function groupLine() {
        var session = _app.session;
        var group = session.exercise()[X_GROUP];
        var next = Core.next(session.workout(), session.view);
        if (next == null) {
            return group;
        }
        var then = Lang.format(text(Rez.Strings.then), [(next[0].equals("") ? "" : next[0] + " ") + next[1]]);
        return group.equals("") ? then : Core.place(group) + " · " + then;
    }

    // The exercises of the workout from the first one shown, as many as there is room for.
    private function list(dc) {
        var session = _app.session;
        var at = session.listAt();
        var rows = Core.rows(session.workout(), session.view, text(Rez.Strings.decimal_mark));
        if (at >= rows.size()) {
            at = rows.size() - 1;
        }
        var small = Graphics.FONT_XTINY;
        var line = dc.getFontHeight(small) * 9 / 10;
        var gap = _height / 45;
        var y = _height * 20 / 100;
        var end = buttonTop - gap;
        if (at == 0) {
            lineOf(dc, y, ofDone(session.setsDone(), session.view[:sets].size()), [small], _muted);
            y += line + gap;
        }
        for (var i = at; i < rows.size(); i++) {
            var row = rows[i];
            var below = [];
            var said = detail(dc, row);
            for (var j = 0; j < said.size(); j++) {
                below.addAll(broken(dc, said[j], small, listWidth()));
            }
            var name = broken(dc, (row[:place].equals("") ? "" : row[:place] + " ") + row[:name], small, width * 66 / 100);
            if (name.size() > 2) {
                name = [name[0], name[1] + "..."];
            }
            var headed = !row[:heading].equals("");
            var tall = (below.size() + name.size() + (headed ? 1 : 0)) * line;
            // What does not fit is reached by scrolling, except in the first one.
            if (i > at && y - line / 2 + tall > end) {
                break;
            }
            if (headed) {
                lineOf(dc, y, row[:heading], [small], _muted);
                y += line;
            }
            var top = y - line / 2;
            for (var j = 0; j < name.size(); j++) {
                exerciseName(dc, y, name[j], j == 0 && row[:done] == row[:total]);
                y += line;
            }
            for (var j = 0; j < below.size() && y + line / 2 <= end + gap; j++) {
                lineOf(dc, y, below[j], [small], row[:done] > 0 && row[:done] < row[:total] ? _text : _muted);
                y += line;
            }
            if (row[:current]) {
                frame(dc, top, y - line / 2);
            }
            y += gap;
        }
        places(dc, at, rows.size());
    }

    private function exerciseName(dc, y, words, done) {
        var font = Graphics.FONT_XTINY;
        var size = done ? _height / 40 : 0;
        words = cut(dc, words, font, room(dc, y, font) - size * 4);
        var x = (width - dc.getTextWidthInPixels(words, font) - size * 3) / 2;
        if (done) {
            check(dc, x + size, y, size, _ok);
        }
        part(dc, x + size * 3, y, font, words, _text);
    }

    // Clear of the arrows at the left.
    private function listWidth() {
        return width * (_round ? 72 : 80) / 100;
    }

    // Around the exercise to do.
    private function frame(dc, top, bottom) {
        var above = halfAt(top);
        var below = halfAt(bottom);
        var half = (above < below ? above : below) + width / 50;
        if (half > width * 40 / 100) {
            // Clear of the arrows at the left.
            half = width * 40 / 100;
        }
        dc.setColor(_line, Graphics.COLOR_TRANSPARENT);
        dc.setPenWidth(2);
        dc.drawRoundedRectangle(width / 2 - half, top, half * 2, bottom - top, _height / 24);
    }

    // What stands under the name (docs/watch-protocol.md): each load on its own line, and so the count when there are more or no room.
    private function detail(dc, row) {
        var runs = row[:runs];
        var total = row[:total];
        var done = row[:done];
        if (done == total && runs.size() > 0) {
            return runs;
        }
        var count = total == 1 ? text(Rez.Strings.one_set) : Lang.format(text(Rez.Strings.some_sets), [total]);
        if (done > 0 && done < total) {
            count = ofDone(done, total);
        }
        if (runs.size() == 0) {
            return [count];
        }
        if (runs.size() == 1) {
            var one = count + (done > 0 ? ": " : " · ") + runs[0];
            if (dc.getTextWidthInPixels(one, Graphics.FONT_XTINY) <= listWidth()) {
                return [one];
            }
        }
        var all = [count + ":"];
        for (var i = 0; i < runs.size(); i++) {
            all.add(runs[i]);
        }
        return all;
    }

    private function name(dc, y, now) {
        var set = _app.session.current();
        if (!_shown.equals(set[S_ID])) {
            _shown = set[S_ID];
            _shownSince = now;
        }
        var fonts = [Graphics.FONT_SMALL, Graphics.FONT_TINY, Graphics.FONT_XTINY];
        lineOf(dc, y, turning(dc, _app.session.exercise()[X_NAME], room(dc, y, Graphics.FONT_XTINY), now - _shownSince), fonts, _text);
    }

    // A name longer than its line shows its beginning for 4 s and its last words for 2.
    private function turning(dc, name, most, since) {
        var font = Graphics.FONT_XTINY;
        if (since % 6 < 4 || dc.getTextWidthInPixels(name, font) <= most) {
            return name;
        }
        var left = name;
        while (dc.getTextWidthInPixels("..." + left, font) > most) {
            var space = left.find(" ");
            if (space == null) {
                return name;
            }
            left = left.substring(space + 1, left.length());
        }
        return "..." + left;
    }

    // One line of parts in their own colours, with dots between them.
    private function colours(dc, y, parts, largest) {
        var whole = "";
        for (var i = 0; i < parts.size(); i++) {
            whole += (i > 0 ? " · " : "") + parts[i][0];
        }
        var font = fitting(dc, whole, [largest, Graphics.FONT_TINY, Graphics.FONT_XTINY], room(dc, y, Graphics.FONT_XTINY));
        var x = (width - dc.getTextWidthInPixels(whole, font)) / 2;
        for (var i = 0; i < parts.size(); i++) {
            if (i > 0) {
                x = part(dc, x, y, font, " · ", _muted);
            }
            x = part(dc, x, y, font, parts[i][0], parts[i][1]);
        }
    }

    private function part(dc, x, y, font, words, colour) {
        dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, words, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        return x + dc.getTextWidthInPixels(words, font);
    }

    private function loadText() {
        return Core.loadText(_app.session.load(), text(Rez.Strings.decimal_mark));
    }

    private function numbers(dc) {
        var session = _app.session;
        var x = session.exercise();
        var reps = session.reps() < 0 ? "-" : session.reps().toString();
        if (session.twoNumbers()) {
            number(dc, width * 28 / 100, loadText(), x[X_LOAD_LABEL], !session.repsChosen);
            number(dc, listWidth(), reps, x[X_REPS_LABEL], session.repsChosen);
        } else if (session.weighted()) {
            number(dc, width / 2, loadText(), x[X_LOAD_LABEL], true);
        } else if (session.hasReps()) {
            number(dc, width / 2, reps, x[X_REPS_LABEL], true);
        }
    }

    // A label and its number, in a frame with arrows when it is the one to change.
    private function number(dc, x, value, label, chosen) {
        // The name of an exercise done in turns stands lower.
        var low = groupLine().equals("") ? 0 : _height / 100;
        var y = _height * 60 / 100 + low;
        numbersMiddle = y;
        draw(dc, x, _height * 417 / 1000 + low, Graphics.FONT_XTINY, short(dc, label), _muted);
        // The number fonts have a point but no comma: an empty box stands in its place.
        var font = value.find(",") != null ? Graphics.FONT_MEDIUM
            : fitting(dc, value, [Graphics.FONT_NUMBER_MEDIUM, Graphics.FONT_NUMBER_MILD, Graphics.FONT_MEDIUM], width * 34 / 100);
        draw(dc, x, y, font, value, chosen ? _text : _muted);
        if (chosen) {
            var half = _height * 125 / 1000;
            dc.setPenWidth(2);
            dc.drawRoundedRectangle(x - width * 19 / 100, y - half, width * 38 / 100, half * 2, _height / 24);
            triangle(dc, x, y - _height * 95 / 1000, _height / 50, true, _text);
            triangle(dc, x, y + _height * 95 / 1000, _height / 50, false, _text);
        }
    }

    // "kg per hand" and "reps each side" where there is room, else "kg/hand" and "reps/side".
    private function short(dc, label) {
        var most = width * 42 / 100;
        var font = Graphics.FONT_XTINY;
        var words = [" per ", " each "];
        for (var i = 0; i < words.size() && dc.getTextWidthInPixels(label, font) > most; i++) {
            var at = label.find(words[i]);
            if (at != null) {
                var one = label.substring(at + words[i].length(), label.length());
                var space = one.find(" ");
                label = label.substring(0, at) + "/" + (space == null ? one : one.substring(0, space));
            }
        }
        return cut(dc, label, font, most);
    }

    private function triangle(dc, x, y, size, up, colour) {
        dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
        var tip = up ? -size : size;
        dc.fillPolygon([[x - size * 3 / 2, y - tip / 2], [x + size * 3 / 2, y - tip / 2], [x, y + tip]]);
    }

    // Cardio (docs/watch-protocol.md): the heart rate large, how long or how far below it, and the ring that fills up to the goal.
    private function cardio(dc, now) {
        var session = _app.session;
        var set = session.current();
        var left = session.restLeft(now);
        var running = session.running();
        var reached = session.reached(now);
        var full = session.progress(now);
        var since = running ? session.elapsed(now) : -1;
        var bpm = _app.freshBpm();
        if (left >= 0) {
            rest(dc, left);
        } else if (full >= 0) {
            ring(dc, _line, full, reached ? _ok : _text);
        } else {
            startMark(dc);
        }

        var far = running && set[S_GOAL] <= 0 && set[S_GOAL_M] > 0 && set[S_METRES] >= 0;
        var parts = [];
        if (!set[S_LABEL].equals("1/1")) {
            parts.add([set[S_LABEL], set[S_TYPE].equals("warmup") ? _warm : _text]);
        }
        if (reached) {
            parts = [[text(Rez.Strings.goal_reached), _ok]];
        } else if (left > 0) {
            parts.add([text(Rez.Strings.rest), _text]);
        } else if (left == 0) {
            parts.add([text(Rez.Strings.rest_over), _over]);
        }
        if (parts.size() == 0 && !session.exercise()[X_GROUP].equals("")) {
            parts.add([session.exercise()[X_GROUP], _muted]);
        }
        if (parts.size() > 0) {
            colours(dc, _height * 200 / 1000, parts, Graphics.FONT_TINY);
        }
        name(dc, _height * 305 / 1000, now);

        var y = _height * 50 / 100;
        var below = _height * 69 / 100;
        var time = since < 0 ? "" : Core.clock(since);
        var goal = goalText(set);
        if (left > 0) {
            large(dc, y, Core.clock(left), false);
            return;
        }
        if (bpm != null) {
            _largeHeart = true;
            large(dc, y, bpm.toString(), true);
        } else {
            large(dc, y, time.equals("") ? "0:00" : time, false);
        }
        if (!running) {
            if (!goal.equals("")) {
                lineOf(dc, below, Lang.format(text(Rez.Strings.goal), [goal]), [Graphics.FONT_TINY, Graphics.FONT_XTINY], _text);
            }
            return;
        }
        if (far) {
            // The time after it, on the same line: above the name it would read as a second clock.
            pair(dc, below, distance(set[S_METRES], 100), " / " + goal + (since >= 0 && bpm != null ? " · " + time : ""));
        } else if (goal.equals("") || set[S_GOAL] <= 0) {
            if (bpm != null) {
                // Started without a phone nobody measures the distance: the goal is only a reminder.
                pair(dc, below, time, goal.equals("") ? "" : " · " + goal);
            }
        } else if (bpm != null && !time.equals("")) {
            pair(dc, below, time, " / " + goal);
        } else {
            lineOf(dc, below, Lang.format(text(Rez.Strings.of_goal), [goal]), [Graphics.FONT_TINY, Graphics.FONT_XTINY], _muted);
        }
    }

    // "30:00", "3 km", or "" without a goal.
    private function goalText(set) {
        if (set[S_GOAL] > 0) {
            return Core.clock(set[S_GOAL]);
        }
        return set[S_GOAL_M] > 0 ? distance(set[S_GOAL_M], 10) + " " + _app.session.exercise()[X_FAR_LABEL] : "";
    }

    // Metres in the unit of the exercise.
    private function distance(metres, step) {
        return Core.distance(metres, _app.session.exercise()[X_FAR_M], step, text(Rez.Strings.decimal_mark));
    }

    // What is done, and in grey what is aimed at.
    private function pair(dc, y, done, rest) {
        var font = fitting(dc, done + rest, [Graphics.FONT_TINY, Graphics.FONT_XTINY], room(dc, y, Graphics.FONT_XTINY));
        var x = part(dc, (width - dc.getTextWidthInPixels(done + rest, font)) / 2, y, font, done, _text);
        part(dc, x, y, font, rest, _muted);
    }

    // The number in the middle, with a heart beside it when it is the heart rate.
    private function large(dc, y, words, heart) {
        var size = heart ? width / 20 : 0;
        var gap = heart ? width / 40 : 0;
        var font = fitting(dc, words, [Graphics.FONT_NUMBER_HOT, Graphics.FONT_NUMBER_MEDIUM, Graphics.FONT_NUMBER_MILD], width * 80 / 100 - size * 2 - gap);
        var x = (width - dc.getTextWidthInPixels(words, font) - size * 2 - gap) / 2;
        if (heart) {
            heartShape(dc, x, y, size);
        }
        part(dc, x + size * 2 + gap, y, font, words, _text);
    }

    // `size` is half of its width; `y` its middle.
    private function heartShape(dc, x, y, size) {
        dc.setColor(_muted, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(x + size / 2, y - size / 3, size * 6 / 10);
        dc.fillCircle(x + size * 3 / 2, y - size / 3, size * 6 / 10);
        dc.fillPolygon([[x - size / 10, y], [x + size * 21 / 10, y], [x + size, y + size]]);
    }

    // The goal, the seconds to get into position, then the time counting up.
    private function time(dc, now) {
        var session = _app.session;
        var set = session.current();
        var goal = set[S_GOAL] > 0 ? Core.clock(set[S_GOAL]) : "-";
        if (!session.running()) {
            if (session.weighted()) {
                number(dc, width * 28 / 100, loadText(), session.exercise()[X_LOAD_LABEL], true);
                draw(dc, listWidth(), numbersMiddle, fitting(dc, goal,
                    [Graphics.FONT_NUMBER_MEDIUM, Graphics.FONT_NUMBER_MILD, Graphics.FONT_MEDIUM], width * 38 / 100), goal, _text);
            } else {
                draw(dc, width / 2, numbersMiddle, Graphics.FONT_NUMBER_HOT, goal, _text);
            }
            return;
        }
        var since = now - set[S_START];
        draw(dc, width / 2, numbersMiddle, Graphics.FONT_NUMBER_HOT, since < 0 ? (-since).toString() : Core.clock(since), _text);
    }

    private function button(dc, action) {
        if (action == DO_NOTHING) {
            return;
        }
        var quiet = action == DO_UNDO || action == DO_CANCEL;
        dc.setColor(quiet ? _panel : _text, Graphics.COLOR_TRANSPARENT);
        var y = (buttonTop + _height) / 2;
        if (_round) {
            // The bottom of the screen itself, as on the other round watch.
            dc.setClip(0, buttonTop, width, _height - buttonTop);
            dc.fillCircle(width / 2, _height / 2, width / 2 - width / 60);
            dc.clearClip();
            y -= _height / 60;
        } else {
            var edge = width / 30;
            dc.fillRoundedRectangle(edge, buttonTop, width - edge * 2, _height - buttonTop - edge, (_height - buttonTop) / 3);
        }
        var ink = quiet ? _danger : _onAction;
        if (action == DO_CONFIRM) {
            check(dc, width / 2, y, _height / 18, ink);
            return;
        }
        var words = Rez.Strings.undo;
        if (action == DO_START) {
            words = Rez.Strings.start;
        } else if (action == DO_CANCEL) {
            words = Rez.Strings.cancel;
        } else if (action == DO_STOP) {
            words = Rez.Strings.stop;
        } else if (action == DO_GO_ON) {
            words = _app.session.finishing() ? Rez.Strings.not_now : Rez.Strings.go_on;
        } else if (action == DO_FINISH) {
            words = Rez.Strings.finish;
        } else if (action == DO_DISMISS) {
            words = Rez.Strings.ok;
        } else if (action == DO_CLOSE) {
            words = Rez.Strings.close;
        } else if (action == DO_BEGIN) {
            words = Rez.Strings.begin;
        } else if (action == DO_CONNECT) {
            words = _app.signingIn() || _app.signInFailed ? Rez.Strings.again : _app.link.server == null ? Rez.Strings.iphone : Rez.Strings.connect;
        }
        var label = text(words);
        var font = fitting(dc, label, [Graphics.FONT_TINY, Graphics.FONT_XTINY], room(dc, y, Graphics.FONT_TINY));
        draw(dc, width / 2, y, font, label, ink);
    }

    private function check(dc, x, y, size, colour) {
        dc.setColor(colour, Graphics.COLOR_TRANSPARENT);
        dc.setPenWidth(size / 3 + 1);
        dc.drawLine(x - size, y, x - size / 4, y + size * 3 / 4);
        dc.drawLine(x - size / 4, y + size * 3 / 4, x + size, y - size * 3 / 4);
    }

    // Small and grey at the very top: a dot when the phone is gone, the heart rate, the time of day.
    private function topLine(dc) {
        var font = Graphics.FONT_XTINY;
        var clock = System.getClockTime();
        var hour = clock.hour;
        if (!System.getDeviceSettings().is24Hour) {
            hour = (hour + 11) % 12 + 1;
        }
        var time = hour.format("%d") + ":" + clock.min.format("%02d");
        var bpm = _app.freshBpm();
        var heart = bpm != null ? bpm.toString() : _app.heartMissing() ? "--" : "";
        if (_largeHeart) {
            heart = "";
        }
        var workout = _app.session.workout();
        if (workout != null && !workout["i"].equals(_workout)) {
            _workout = workout["i"];
            _workoutSince = Clock.now();
        }
        var y = _height * 10 / 100;
        if (_app.session.canEnd() && _app.session.current() != null && !_app.session.finishing() && !_app.menuKnown && Clock.now() - _workoutSince < 6) {
            heart = "";
            // A longer line, so a little lower where the screen is wider.
            y = _height * 115 / 1000;
            time = text(hasUpButton() ? Rez.Strings.menu_hint : Rez.Strings.menu_hint_touch);
        }
        if ((workout != null || _app.offersRoutine() != null) && _app.link.state == LINK_NOT_ALLOWED) {
            // The phone forgot the watch during a workout: the code to allow it again, and the sets go on.
            heart = "";
            time = _app.link.server != null ? text(Rez.Strings.ended_short) : text(Rez.Strings.code) + " " + Core.code(_app.key);
        }
        var gap = width / 40;
        var size = width / 50;
        var lost = workout != null && _app.link.state > LINK_OK;
        var most = dc.getTextWidthInPixels(time, font);
        if (!heart.equals("")) {
            most += dc.getTextWidthInPixels(heart, font) + size * 2 + gap * 2;
        }
        if (lost) {
            most += size * 2 + gap;
        }
        var x = (width - most) / 2;
        if (lost) {
            dc.setColor(_lost, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(x + size, y, size);
            x += size * 2 + gap;
        }
        if (!heart.equals("")) {
            heartShape(dc, x, y, size);
            x = part(dc, x + size * 2 + gap, y, font, heart, _muted) + gap;
        }
        part(dc, x, y, font, time, _muted);
    }
}
