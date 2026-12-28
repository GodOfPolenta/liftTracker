// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;

// What the last request came to.
enum { LINK_NEW, LINK_OK, LINK_NO_PHONE, LINK_NO_APP, LINK_NOT_ALLOWED }

// Asks the phone, one request at a time (docs/garmin.md). `ticks` are the milliseconds of System.getTimer().
class Link {
    const URL = "http://127.0.0.1:28761/garmin/1";
    const WORKOUT_MS = 5000;
    const IDLE_MS = 10000;
    const AGAIN_MS = 2000;
    const LOST_MS = 30000;
    const LONGEST_MS = 30000;

    var state = LINK_NEW;
    // Of the last answer, to tell on the screen what went wrong. 0 without one.
    var lastCode = 0;
    private var _key;
    private var _onAnswer;
    private var _next = 0;
    private var _sentAt = null;
    private var _pause = 0;

    // `onAnswer` gets the data of an answer and says whether it can be read.
    function initialize(key, onAnswer) {
        _key = key;
        _onAnswer = onAnswer;
    }

    function due(ticks) {
        if (_sentAt != null) {
            if (ticks - _sentAt < LOST_MS) {
                return false;
            }
            _sentAt = null;
            lastCode = 0;
            failed(LINK_NO_APP, ticks);
        }
        return ticks - _next >= 0;
    }

    // Something was confirmed: no waiting.
    function hurry(ticks) {
        _next = ticks;
    }

    function send(body, ticks) {
        _sentAt = ticks;
        Communications.makeWebRequest(URL, body, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => {
                "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON,
                "X-LiftTracker-Key" => _key
            },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON,
            // Tells the answer to a request given up on from the one waited for.
            :context => ticks
        }, method(:onResponse));
    }

    function onResponse(code as Number, data as Null or ByteArray or Dictionary or String or PersistedContent.Iterator, context as Object) as Void {
        if (_sentAt == null || context != _sentAt) {
            return;
        }
        _sentAt = null;
        lastCode = code;
        _onAnswer.invoke(code, data);
    }

    // After an answer: when to ask again.
    function answered(hasWorkout, left, ticks) {
        state = LINK_OK;
        _pause = 0;
        plan(ticks + (left ? AGAIN_MS : hasWorkout ? WORKOUT_MS : IDLE_MS));
    }

    function failed(why, ticks) {
        state = why;
        _pause = _pause == 0 ? 5000 : _pause * 2;
        if (_pause > LONGEST_MS || why == LINK_NOT_ALLOWED) {
            // Waiting to be allowed, the person is looking: it goes on asking often.
            _pause = why == LINK_NOT_ALLOWED ? 5000 : LONGEST_MS;
        }
        plan(ticks + _pause);
    }

    private function plan(at) {
        _next = at;
    }

    // What an error of Connect IQ or of HTTP means to the person.
    static function reason(code) {
        if (code == 403) {
            return LINK_NOT_ALLOWED;
        }
        return code == Communications.BLE_CONNECTION_UNAVAILABLE ? LINK_NO_PHONE : LINK_NO_APP;
    }
}
