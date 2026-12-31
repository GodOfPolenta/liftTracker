// SPDX-License-Identifier: AGPL-3.0-or-later
import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

// Buttons and touch (docs/garmin.md, "Watch"). Plain keys and taps, not behaviours: those give a tap anywhere the
// meaning of START, which would confirm a set by mistake.
class WorkoutDelegate extends WatchUi.InputDelegate {
    private var _app;
    private var _view;

    function initialize(app, view) {
        InputDelegate.initialize();
        _app = app;
        _view = view;
    }

    function onKey(event) as Boolean {
        var key = event.getKey();
        if (key == WatchUi.KEY_ENTER) {
            press();
            return true;
        }
        if (key == WatchUi.KEY_UP) {
            up();
            return true;
        }
        if (key == WatchUi.KEY_DOWN) {
            if (!turn(1)) {
                step(-1);
            }
            return true;
        }
        if (key == WatchUi.KEY_MENU) {
            return menu();
        }
        return key == WatchUi.KEY_ESC && back();
    }

    function onTap(event) as Boolean {
        var at = event.getCoordinates();
        var session = _app.session;
        if (at[1] >= _view.buttonTop) {
            press();
        } else if (session.listAt() != null) {
            // The list is only looked at.
            return true;
        } else if (session.asking(System.getTimer())) {
            if (at[1] >= _view.numbersTop) {
                agree();
            }
        } else if (_app.asksPhone()) {
            if (at[1] >= _view.numbersTop) {
                _app.chooseAndroid();
            }
        } else if (at[1] >= _view.numbersTop && session.current() != null) {
            var right = at[0] >= _view.width / 2;
            if (session.twoNumbers() && right != session.repsChosen) {
                session.choose(right);
                WatchUi.requestUpdate();
            } else {
                step(at[1] < _view.numbersMiddle ? 1 : -1);
            }
        }
        return true;
    }

    function onSwipe(event) as Boolean {
        var way = event.getDirection();
        if (way == WatchUi.SWIPE_UP) {
            if (!turn(1)) {
                step(1);
            }
            return true;
        }
        if (way == WatchUi.SWIPE_DOWN) {
            if (!turn(-1)) {
                step(-1);
            }
            return true;
        }
        return way == WatchUi.SWIPE_RIGHT && closeList();
    }

    function onHold(event) as Boolean {
        return menu();
    }

    private function press() {
        if (_app.offersSignIn()) {
            _app.signIn();
            return;
        }
        if (_app.offersRoutine() != null) {
            _app.begin();
            return;
        }
        var done = _app.session.press(Clock.now(), System.getTimer());
        if (done == DO_FINISH) {
            _app.finished();
            return;
        }
        if (done == DO_UNDO || done == DO_CANCEL) {
            _app.undone();
        } else if (done != DO_NOTHING && done != DO_GO_ON && done != DO_DISMISS && done != DO_CLOSE) {
            _app.tick();
        }
        _app.pressed();
    }

    private function up() {
        if (_app.session.asking(System.getTimer())) {
            agree();
        } else if (_app.asksPhone()) {
            _app.chooseAndroid();
        } else if (!turn(-1)) {
            step(1);
        }
    }

    // "Yes" to the question on the screen.
    private function agree() {
        var done = _app.session.agree(Clock.now(), System.getTimer());
        if (done == DO_FINISH) {
            _app.finished();
        } else if (done == DO_STOP) {
            _app.tick();
            _app.pressed();
        } else if (done == DO_CANCEL) {
            _app.undone();
            _app.pressed();
        }
    }

    private function closeList() {
        if (_app.session.listAt() == null) {
            return false;
        }
        _app.session.closeList(System.getTimer());
        WatchUi.requestUpdate();
        return true;
    }

    // The next routine or exercise of the list (1) or the one before (-1). False when neither is on the screen.
    private function turn(way) {
        if (_app.session.listAt() != null) {
            _app.session.scrollList(way);
            WatchUi.requestUpdate();
            return true;
        }
        if (_app.offersRoutine() == null) {
            return false;
        }
        _app.routines.step(way, Clock.today());
        WatchUi.requestUpdate();
        return true;
    }

    private function step(way) {
        if (!_app.session.asking(System.getTimer()) && _app.session.step(way)) {
            WatchUi.requestUpdate();
        }
    }

    // False lets the system close the app.
    private function back() {
        var session = _app.session;
        if (session.finishing()) {
            session.goOn();
            WatchUi.requestUpdate();
            return true;
        }
        if (closeList()) {
            return true;
        }
        if (session.workout() == null && (_app.leaveSignIn() || _app.leaveAndroid())) {
            return true;
        }
        if (session.showsSaved()) {
            press();
            return true;
        }
        if (_app.offersRoutine() != null && _app.routines.at > 0) {
            _app.routines.at = 0;
            WatchUi.requestUpdate();
            return true;
        }
        var buttons = System.getDeviceSettings().inputButtons;
        if (session.workout() == null || (buttons & System.BUTTON_INPUT_UP) == 0) {
            return false;
        }
        // With nothing to choose a stray press changes nothing; the menu has its own key.
        session.choose(!session.repsChosen);
        WatchUi.requestUpdate();
        return true;
    }

    private function menu() {
        var menu = new WatchUi.Menu2({ :title => Rez.Strings.app_name });
        if (_app.session.canUndo()) {
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.undo_last, null, :undo, null));
        }
        var goes = _app.session.workout() != null;
        if (goes) {
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.exercises, null, :exercises, null));
        }
        if (_app.session.canEnd()) {
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.finish_workout, null, :finish, null));
            _app.learnMenu();
        }
        var server = _app.link.server != null;
        if (!goes || (server && _app.link.state == LINK_NOT_ALLOWED)) {
            menu.addItem(new WatchUi.MenuItem(server ? Rez.Strings.connect_again : Rez.Strings.with_iphone, null, :sign_in, null));
        }
        if (!goes && server) {
            menu.addItem(new WatchUi.MenuItem(Rez.Strings.with_android, null, :leave, null));
        }
        menu.addItem(new WatchUi.MenuItem(goes ? Rez.Strings.close_app : Rez.Strings.close, null, :close, null));
        WatchUi.pushView(menu, new WorkoutMenuDelegate(_app), WatchUi.SLIDE_IMMEDIATE);
        return true;
    }
}

class WorkoutMenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _app;

    function initialize(app) {
        Menu2InputDelegate.initialize();
        _app = app;
    }

    function onSelect(item) as Void {
        var id = item.getId();
        if (id == :close) {
            System.exit();
        } else if (id == :sign_in) {
            _app.signIn();
        } else if (id == :leave) {
            _app.leaveServer();
        } else if (id == :exercises) {
            _app.session.openList();
        } else if (id == :finish) {
            _app.session.askToFinish(System.getTimer());
        } else {
            _app.session.undoLast(Clock.now());
            _app.undone();
            _app.pressed();
        }
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}
