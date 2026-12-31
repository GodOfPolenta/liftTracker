// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Application;
import Toybox.Attention;
import Toybox.Communications;
import Toybox.Cryptography;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.System;
import Toybox.Time;
import Toybox.Time.Gregorian;
import Toybox.Timer;
import Toybox.WatchUi;

module Clock {
    // Unix time in seconds.
    function now() {
        return Time.now().value();
    }

    // The date here, as 20261230.
    function today() {
        var date = Gregorian.info(Time.now(), Time.FORMAT_SHORT);
        return date.year * 10000 + date.month * 100 + date.day;
    }
}

// The phone, while there is no server: not known, said by the person, or the Android app has answered.
enum { PHONE_UNKNOWN, PHONE_ANDROID, PHONE_ANSWERED }

class LiftTrackerApp extends Application.AppBase {
    const HEART_FRESH_MS = 10000;
    const HEART_STORE_MS = 60000;
    // Events per stored value.
    const PIECE = 60;
    const SIGN_IN_MS = 180000;
    // When asking again is offered: the page may have been closed, and nobody tells the watch.
    const SIGN_IN_AGAIN_MS = 15000;
    // Sooner, the number of the error would look like a fault to who has not turned the option on yet.
    const ERROR_MS = 60000;

    var session = new Session();
    var routines = new Routines();
    // The person has opened the menu during a workout: how to do it need not be said any more.
    var menuKnown = false;
    var link = null;
    var key = "";
    var bpm = null;
    private var _bpmAt = 0;
    private var _signingIn = null;
    // The phone came back without a server: said until something else happens.
    var signInFailed = false;
    private var _phone = PHONE_UNKNOWN;
    private var _androidSince = 0;
    private var _measuringSince = null;
    private var _storedAt = 0;
    private var _ownStored = "?";
    private var _pieces = 0;
    // Number of the routine in the request on its way, or null.
    private var _asked = null;
    private var _timer = new Timer.Timer();

    function initialize() {
        AppBase.initialize();
    }

    function onStart(state) as Void {
        key = Application.Storage.getValue("key");
        if (key == null) {
            key = newKey();
            Application.Storage.setValue("key", key);
        }
        var stored = Application.Storage.getValue("session");
        if (stored != null) {
            // Until 0.2 the heart rate stood in the same place.
            var heart = Application.Storage.getValue("heart");
            session.heart.restore(heart != null ? heart : stored);
            session.queue = readQueue();
            session.own = Application.Storage.getValue("own");
            session.restore(stored, Clock.now());
        }
        routines.restore();
        menuKnown = Application.Storage.getValue("menu") != null;
        link = new Link(key, method(:onAnswer));
        var phone = Application.Storage.getValue("phone");
        _androidSince = System.getTimer();
        // Until 0.4.1 it was not stored.
        _phone = phone != null ? phone : session.used > 0 ? PHONE_ANSWERED : PHONE_UNKNOWN;
        var server = Application.Storage.getValue("server");
        if (server instanceof Lang.Dictionary) {
            link.follow(server["address"], server["key"], System.getTimer());
        }
        // Also what the phone sent while the app was closed.
        Communications.registerForOAuthMessages(method(:onSignIn));
        _timer.start(method(:onTick), 1000, true);
    }

    function onStop(state) as Void {
        _timer.stop();
        measure(false);
        session.heart.close();
        store();
        storeHeart();
    }

    function getInitialView() {
        var view = new WorkoutView(self);
        return [view, new WorkoutDelegate(self, view)];
    }

    // Asks the phone for a server, through a page that Garmin Connect opens there (docs/garmin.md, "Connecting").
    function signIn() {
        _signingIn = System.getTimer();
        signInFailed = false;
        link.signIn();
        WatchUi.requestUpdate();
    }

    function signingIn() {
        return _signingIn != null && System.getTimer() - _signingIn < SIGN_IN_MS;
    }

    // Back to the first screen. True when there was something to leave.
    function leaveSignIn() {
        var was = signingIn() || signInFailed;
        _signingIn = null;
        signInFailed = false;
        WatchUi.requestUpdate();
        return was;
    }

    function onSignIn(message as Communications.OAuthMessage) as Void {
        // One of an earlier time may come at the start.
        var asked = _signingIn != null;
        _signingIn = null;
        var data = message.data;
        if (data instanceof Lang.Dictionary && data["address"] != null && data["key"] != null) {
            Application.Storage.setValue("server", { "address" => data["address"], "key" => data["key"] });
            session.forgetKept();
            link.follow(data["address"], data["key"], System.getTimer());
            signInFailed = false;
            tick();
        } else {
            signInFailed = asked;
        }
        WatchUi.requestUpdate();
    }

    // Back to the app on this phone.
    function leaveServer() {
        Application.Storage.deleteValue("server");
        leaveSignIn();
        session.forgetKept();
        setPhone(PHONE_ANDROID);
        link.follow(null, key, System.getTimer());
        WatchUi.requestUpdate();
    }

    private function setPhone(phone) {
        if (phone != _phone) {
            _phone = phone;
            Application.Storage.setValue("phone", phone);
        }
    }

    // Nothing else to show, and no server: the watch waits for the Android app, or to be told that the phone is another.
    private function connecting() {
        return link.server == null && session.workout() == null && !session.showsSaved() && routines.current(Clock.today()) == null;
    }

    // "Which phone?" From the first second: with an iPhone nobody would answer.
    function asksPhone() {
        return connecting() && !signingIn() && !signInFailed && _phone == PHONE_UNKNOWN && (link.state == LINK_NEW || link.state == LINK_NO_APP);
    }

    // What to do in the Android app.
    function showsAndroid() {
        return connecting() && !signingIn() && !signInFailed && (link.state == LINK_NO_APP ? _phone != PHONE_UNKNOWN : link.state == LINK_NEW && _phone == PHONE_ANDROID);
    }

    // For whoever helps, when it does not go on by itself. 0: nothing has answered, not even with an error.
    function showsError() {
        return System.getTimer() - _androidSince >= ERROR_MS;
    }

    function chooseAndroid() {
        setPhone(PHONE_ANDROID);
        _androidSince = System.getTimer();
        link.hurry(System.getTimer());
        WatchUi.requestUpdate();
    }

    // Back to the question. False when it was not the person's choice.
    function leaveAndroid() {
        if (!showsAndroid() || _phone != PHONE_ANDROID) {
            return false;
        }
        setPhone(PHONE_UNKNOWN);
        WatchUi.requestUpdate();
        return true;
    }

    // Whether the button at the bottom connects the watch to a server.
    function offersSignIn() {
        if (session.workout() != null || session.showsSaved()) {
            return false;
        }
        if (signingIn()) {
            return System.getTimer() - _signingIn >= SIGN_IN_AGAIN_MS;
        }
        if (signInFailed) {
            return true;
        }
        if (routines.current(Clock.today()) != null) {
            // The button starts the routine; connecting is in the menu.
            return false;
        }
        if (link.server != null) {
            return link.state == LINK_NOT_ALLOWED;
        }
        return asksPhone();
    }

    private function newKey() {
        var bytes = Cryptography.randomBytes(16);
        var text = "";
        for (var i = 0; i < bytes.size(); i++) {
            text += (bytes[i] & 0xFF).format("%02x");
        }
        return text;
    }

    // The workout started here goes first: without it, a `begin` in the queue would show nothing.
    private function store() {
        try {
            var own = session.own;
            var id = own == null ? "" : own["i"];
            if (!id.equals(_ownStored)) {
                if (own == null) {
                    Application.Storage.deleteValue("own");
                } else {
                    Application.Storage.setValue("own", own);
                }
                _ownStored = id;
            }
            storeQueue();
            Application.Storage.setValue("session", session.toStore());
        } catch (e) {
            // Full: the workout goes on from the memory, and is sent from there.
            System.println("storage");
        }
    }

    // The queue in pieces: weeks without the phone would not fit in one value.
    private function storeQueue() {
        var queue = session.queue;
        var pieces = (queue.size() + PIECE - 1) / PIECE;
        for (var i = 0; i < pieces; i++) {
            var end = (i + 1) * PIECE;
            Application.Storage.setValue("queue" + i, queue.slice(i * PIECE, end < queue.size() ? end : null));
        }
        for (var i = pieces; i < _pieces; i++) {
            Application.Storage.deleteValue("queue" + i);
        }
        _pieces = pieces;
    }

    private function readQueue() {
        var queue = [];
        var piece = Application.Storage.getValue("queue0");
        while (piece instanceof Lang.Array) {
            for (var i = 0; i < piece.size(); i++) {
                queue.add(piece[i]);
            }
            _pieces++;
            piece = Application.Storage.getValue("queue" + _pieces);
        }
        return queue;
    }

    private function storeHeart() {
        _storedAt = System.getTimer();
        try {
            Application.Storage.setValue("heart", session.heart.toStore());
        } catch (e) {
            System.println("storage");
        }
    }

    // The routine on the screen, as Routines.current() gives it, when the button at the bottom starts it. Null otherwise.
    function offersRoutine() {
        if (session.workout() != null || session.showsSaved() || signingIn() || signInFailed) {
            return null;
        }
        return routines.current(Clock.today());
    }

    // Starts the routine on the screen.
    function begin() {
        var row = offersRoutine()[0];
        var routine = routines.read(row);
        if (routine == null || !session.canTurn(System.getTimer())) {
            return;
        }
        session.begin(row[R_FROM], routine, Clock.now(), System.getTimer(), method(:newId));
        routines.begun(row[R_FROM]);
        tick();
        pressed();
    }

    function learnMenu() {
        if (!menuKnown) {
            menuKnown = true;
            Application.Storage.setValue("menu", true);
        }
    }

    function newId() {
        return Core.uuid(Clock.now(), Cryptography.randomBytes(10));
    }

    // Something is finished: what the watch does besides storing and sending it.
    function finished() {
        if (session.saved == null) {
            routines.forgetLastBegun();
        }
        storeHeart();
        tick();
        pressed();
    }

    private function request() {
        var body = session.request(freshBpm());
        body["r"] = routines.received();
        body["u"] = routines.inUse();
        _asked = session.workout() == null ? routines.missing() : null;
        if (_asked != null) {
            body["g"] = _asked;
        }
        return body;
    }

    function onTick() as Void {
        var ticks = System.getTimer();
        var workout = session.workout();
        measure(workout != null);
        if (session.signal(Clock.now())) {
            pulse();
        }
        if (workout != null && ticks - _storedAt >= HEART_STORE_MS) {
            storeHeart();
        }
        session.settle(Clock.now(), ticks);
        link.often = connecting();
        if (link.due(ticks)) {
            link.send(request(), ticks);
        }
        WatchUi.requestUpdate();
    }

    // Stores and sends what a press has changed.
    function pressed() {
        if (session.changed) {
            session.changed = false;
            store();
            link.hurry(System.getTimer());
            if (link.due(System.getTimer())) {
                link.send(request(), System.getTimer());
            }
        }
        WatchUi.requestUpdate();
    }

    function onAnswer(code, data) as Void {
        var ticks = System.getTimer();
        var had = session.workout() != null;
        if (link.server == null && (code == 200 || code == 403)) {
            // The Android app is there. Its code, and the first time its answer, count more than the page of the sign-in.
            if (code == 403 || _phone != PHONE_ANSWERED) {
                leaveSignIn();
            }
            setPhone(PHONE_ANSWERED);
        }
        if (code != 200) {
            if (_asked != null && Link.tooLarge(code)) {
                routines.refuse();
            }
            link.failed(Link.reason(code), ticks);
        } else if (!session.take(data, Clock.now())) {
            link.failed(LINK_NO_APP, ticks);
        } else {
            signInFailed = false;
            var news = routines.take(data, !Core.holds(session.unsent(), "b", null), Clock.today());
            link.answered(session.workout() != null, session.unsent().size() > 0, ticks);
            if (news && session.workout() == null) {
                link.hurry(ticks);
            }
            if (had && session.workout() == null) {
                // The last window would wait for a next one that does not come.
                session.heart.close();
                storeHeart();
                link.hurry(ticks);
            }
            if (session.changed) {
                session.changed = false;
                store();
            }
        }
        WatchUi.requestUpdate();
    }

    private function measure(on) {
        if (on == (_measuringSince != null)) {
            return;
        }
        if (on) {
            _measuringSince = System.getTimer();
            Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE] as Array<Sensor.SensorType>);
            Sensor.enableSensorEvents(method(:onSensor));
        } else {
            _measuringSince = null;
            bpm = null;
            Sensor.enableSensorEvents(null);
            Sensor.setEnabledSensors([] as Array<Sensor.SensorType>);
        }
    }

    function onSensor(info as Sensor.Info) as Void {
        var value = info.heartRate;
        if (value == null || value <= 0 || session.workout() == null) {
            return;
        }
        bpm = value;
        _bpmAt = System.getTimer();
        session.heart.add(session.workout()["i"], Clock.now(), value);
    }

    function freshBpm() {
        return bpm != null && System.getTimer() - _bpmAt < HEART_FRESH_MS ? bpm : null;
    }

    // Measuring, but nothing was read for too long: the strap is likely loose.
    function heartMissing() {
        return _measuringSince != null && freshBpm() == null && System.getTimer() - _measuringSince >= HEART_FRESH_MS;
    }

    // Something was confirmed.
    function tick() {
        buzz([new Attention.VibeProfile(100, 150)]);
    }

    // Something was taken back: it must not feel like a confirmation.
    function undone() {
        buzz([new Attention.VibeProfile(100, 80), new Attention.VibeProfile(0, 120), new Attention.VibeProfile(100, 80)]);
    }

    function pulse() {
        buzz([new Attention.VibeProfile(100, 400), new Attention.VibeProfile(0, 200), new Attention.VibeProfile(100, 400)]);
    }

    private function buzz(profile) {
        if (Attention has :vibrate) {
            Attention.vibrate(profile as Array<Attention.VibeProfile>);
        }
    }
}
