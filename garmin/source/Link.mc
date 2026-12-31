// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;

// What the last request came to.
enum { LINK_NEW, LINK_OK, LINK_NO_PHONE, LINK_NO_APP, LINK_NOT_ALLOWED }

// Asks the phone or the server, one request at a time (docs/garmin.md). `ticks` are the milliseconds of System.getTimer().
class Link {
    const PHONE = "http://127.0.0.1:28761/garmin/1";
    // Garmin Connect opens it on the phone, to be told a server: a page of the project, the same for all of them.
    const SIGN_IN = "https://polentalabs.github.io/liftTracker/garmin/";
    // What the server sends that page to, with the address and the key.
    const SIGNED_IN = "https://localhost";
    const WORKOUT_MS = 5000;
    const IDLE_MS = 10000;
    const AGAIN_MS = 2000;
    const OFTEN_MS = 5000;
    const LOST_MS = 30000;
    const LONGEST_MS = 30000;

    var state = LINK_NEW;
    // Of the last answer, to tell on the screen what went wrong. 0 without one.
    var lastCode = 0;
    // Null for the app on the phone, or the address of a server without https://.
    var server = null;
    // Somebody is connecting the watch and looks at it: it goes on asking often.
    var often = false;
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

    // From now on asks there. An answer still on its way from elsewhere is ignored.
    function follow(address, key, ticks) {
        server = address;
        _key = key;
        state = LINK_NEW;
        lastCode = 0;
        _sentAt = null;
        _pause = 0;
        plan(ticks);
    }

    function signIn() {
        Communications.makeOAuthRequest(SIGN_IN, {}, SIGNED_IN, Communications.OAUTH_RESULT_TYPE_URL, { "address" => "address", "key" => "key" });
    }

    function due(ticks) {
        if (_sentAt != null) {
            if (ticks - _sentAt < LOST_MS) {
                return false;
            }
            _sentAt = null;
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
        Communications.makeWebRequest(server == null ? PHONE : "https://" + server + "/garmin/1", body, {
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
            if (state == LINK_NO_APP && code != 200) {
                // Too late to count, but it tells why nothing answered.
                lastCode = code;
            }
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
        _pause = _pause == 0 ? OFTEN_MS : _pause * 2;
        if (often || why == LINK_NOT_ALLOWED) {
            _pause = OFTEN_MS;
        } else if (_pause > LONGEST_MS) {
            _pause = LONGEST_MS;
        }
        plan(ticks + _pause);
    }

    private function plan(at) {
        _next = at;
    }

    // The answer was too long for the watch, or for its memory.
    static function tooLarge(code) {
        return code == Communications.NETWORK_RESPONSE_TOO_LARGE || code == Communications.NETWORK_RESPONSE_OUT_OF_MEMORY;
    }

    // What an error of Connect IQ or of HTTP means to the person.
    static function reason(code) {
        if (code == 403) {
            return LINK_NOT_ALLOWED;
        }
        return code == Communications.BLE_CONNECTION_UNAVAILABLE ? LINK_NO_PHONE : LINK_NO_APP;
    }
}
