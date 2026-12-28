// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Application;
import Toybox.Attention;
import Toybox.Cryptography;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

module Clock {
    // Unix time in seconds.
    function now() {
        return Time.now().value();
    }
}

class LiftTrackerApp extends Application.AppBase {
    const HEART_FRESH_MS = 10000;
    const HEART_STORE_MS = 60000;

    var session = new Session();
    var link = null;
    var key = "";
    var bpm = null;
    private var _bpmAt = 0;
    private var _measuringSince = null;
    private var _storedAt = 0;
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
            session.restore(stored, Clock.now());
        }
        link = new Link(key, method(:onAnswer));
        _timer.start(method(:onTick), 1000, true);
    }

    function onStop(state) as Void {
        _timer.stop();
        measure(false);
        session.heart.close();
        store();
    }

    function getInitialView() {
        var view = new WorkoutView(self);
        return [view, new WorkoutDelegate(self, view)];
    }

    private function newKey() {
        var bytes = Cryptography.randomBytes(16);
        var text = "";
        for (var i = 0; i < bytes.size(); i++) {
            text += (bytes[i] & 0xFF).format("%02x");
        }
        return text;
    }

    private function store() {
        _storedAt = System.getTimer();
        Application.Storage.setValue("session", session.toStore());
    }

    function onTick() as Void {
        var ticks = System.getTimer();
        var workout = session.workout();
        measure(workout != null);
        if (session.signal(Clock.now())) {
            pulse();
        }
        if (workout != null && ticks - _storedAt >= HEART_STORE_MS) {
            store();
        }
        if (link.due(ticks)) {
            link.send(session.request(freshBpm()), ticks);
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
                link.send(session.request(freshBpm()), System.getTimer());
            }
        }
        WatchUi.requestUpdate();
    }

    function onAnswer(code, data) as Void {
        var ticks = System.getTimer();
        var had = session.workout() != null;
        if (code != 200) {
            link.failed(Link.reason(code), ticks);
        } else if (!session.take(data, Clock.now())) {
            link.failed(LINK_NO_APP, ticks);
        } else {
            link.answered(session.workout() != null, session.queue.size() > 0, ticks);
            if (had && session.workout() == null) {
                // The last window would wait for a next one that does not come.
                session.heart.close();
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
        vibrate([new Attention.VibeProfile(100, 150)]);
    }

    // Something was taken back: it must not feel like a confirmation.
    function undone() {
        vibrate([new Attention.VibeProfile(100, 80), new Attention.VibeProfile(0, 120), new Attention.VibeProfile(100, 80)]);
    }

    function pulse() {
        vibrate([new Attention.VibeProfile(100, 400), new Attention.VibeProfile(0, 200), new Attention.VibeProfile(100, 400)]);
    }

    private function vibrate(profile) {
        if (Attention has :vibrate) {
            Attention.vibrate(profile as Array<Attention.VibeProfile>);
        }
    }
}
