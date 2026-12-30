// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What the page can ask for, given to it in advance: WebKit's message handlers cannot answer at once.
public struct HostValues: Encodable, Equatable, Sendable {
    let token: String
    /// What `treadmillTake` answers.
    let result: String
    /// What `treadmillRecording` answers.
    let recording: String
    /// What `copyRead` answers; empty for a server's page until the person agrees to upload it.
    let copy: String
    /// What `phoneState` answers; empty for the page inside the app.
    let phone: String
    /// What `handRead` answers; empty for a server's page.
    let hand: String

    public init(token: String, result: String, recording: String, copy: String, phone: String = "", hand: String = "") {
        self.token = token
        self.result = result
        self.recording = recording
        self.copy = copy
        self.phone = phone
        self.hand = hand
    }
}

/// JSON is also a value of JavaScript.
func literal(_ value: some Encodable) -> String {
    guard let data = try? JSONEncoder().encode(value) else { return "null" }
    return String(decoding: data, as: UTF8.self)
}

/// Defines `window.LiftTrackerHost` (docs/app-host.md) on top of the message handler `HostCall.handlerName`. Inject it at
/// the start of the document, in the main frame only; it also refuses to install itself in a subframe. A page of
/// another origin finds no values.
public func hostScript(for page: WebOrigin, values: HostValues) -> String {
    hostScriptBody
        .replacingOccurrences(of: "HOST_ORIGIN", with: literal(["\(page.scheme):", page.host, String(page.port)]))
        .replacingOccurrences(of: "HOST_HANDLER", with: literal(HostCall.handlerName))
        .replacingOccurrences(of: "SETTINGS_SUBJECTS", with: literal(SettingsSubject.ids))
        // Last: it holds text of the page, which may hold anything.
        .replacingOccurrences(of: "HOST_VALUES", with: literal(values))
}

/// Tells the page already open that these two changed, then that it can read them.
public func treadmillChangedScript(result: String, recording: String) -> String {
    """
    (function () {
      if (window.LiftTrackerHostValues) window.LiftTrackerHostValues(\(literal(result)), \(literal(recording)));
      var page = window.LiftTrackerTreadmill;
      if (page && page.changed) page.changed();
      return true;
    })()
    """
}

private let hostScriptBody = #"""
(function () {
  "use strict";
  if (window.top !== window) return;
  if (Object.prototype.hasOwnProperty.call(window, "LiftTrackerHost")) return;
  var ports = { "http:": "80", "https:": "443" };
  var here = [location.protocol, location.hostname, location.port || ports[location.protocol] || "0"];
  if (here.join(" ") !== HOST_ORIGIN.join(" ")) return;
  var handler = window.webkit.messageHandlers[HOST_HANDLER];
  var values = HOST_VALUES;
  var taken = "";
  var encode = JSON.stringify;
  var toText = String;
  var toNumber = Number;

  function call(method, args) {
    try {
      handler.postMessage(encode({ m: method, a: args }));
    } catch (e) {
      // The page goes on without the app.
    }
  }
  function text(value) {
    try {
      return value === undefined || value === null ? "" : toText(value);
    } catch (e) {
      return "";
    }
  }
  function number(value) {
    try {
      return toNumber(value);
    } catch (e) {
      return null;
    }
  }
  function ids(method) {
    return function (workoutId, setId) {
      call(method, [text(workoutId), text(setId)]);
    };
  }
  function plain(method) {
    return function () {
      call(method, []);
    };
  }
  function read(name) {
    return function () {
      return values[name];
    };
  }

  Object.defineProperty(window, "LiftTrackerHostValues", {
    value: function (result, recording) {
      // The app may not have heard yet that this one was taken.
      values.result = result === taken ? "" : result;
      values.recording = recording;
    }
  });
  Object.defineProperty(window, "LiftTrackerHostCopy", {
    value: function (copy) {
      values.copy = copy;
    }
  });

  Object.defineProperty(window, "LiftTrackerHost", {
    enumerable: true,
    configurable: false,
    writable: false,
    value: Object.freeze({
      token: read("token"),
      restSince: function (startEpochMs) {
        call("restSince", [number(startEpochMs)]);
      },
      restStart: function (endEpochMs, title, body) {
        call("restStart", [number(endEpochMs), text(title), text(body)]);
      },
      restStop: plain("restStop"),
      watchPublish: function (json) {
        call("watchPublish", [text(json)]);
      },
      watchRoutines: function (json) {
        call("watchRoutines", [text(json)]);
      },
      treadmillOpen: ids("treadmillOpen"),
      machineOpen: function (workoutId, setId, kind) {
        call("machineOpen", [text(workoutId), text(setId), text(kind)]);
      },
      treadmillTake: function () {
        var result = values.result;
        values.result = "";
        if (result !== "") {
          taken = result;
          call("treadmillTaken", [result]);
        }
        return result;
      },
      treadmillRecording: read("recording"),
      treadmillDone: ids("treadmillDone"),
      treadmillUndone: ids("treadmillUndone"),
      ownTabs: plain("ownTabs"),
      settingsOpen: plain("settingsOpen"),
      settingsSubjects: function () {
        return SETTINGS_SUBJECTS;
      },
      settingsShow: function (subject) {
        call("settingsShow", [text(subject)]);
      },
      serverOpen: plain("serverOpen"),
      units: function (system) {
        call("units", [text(system)]);
      },
      unsent: function (count) {
        call("unsent", [number(count)]);
      },
      saveFile: function (name, json) {
        call("saveFile", [text(name), text(json)]);
      },
      shareText: function (shared) {
        call("shareText", [text(shared)]);
      },
      copyKeep: function (json) {
        values.copy = text(json);
        call("copyKeep", [values.copy]);
      },
      copyRead: read("copy"),
      phoneState: read("phone"),
      phoneAsk: function (name, again) {
        call("phoneAsk", [text(name), text(again)]);
      },
      copyTaken: function () {
        if (values.phone !== "") values.phone = "empty";
        call("copyTaken", []);
      },
      leaveServer: function (json, complete) {
        call("leaveServer", [text(json), text(complete)]);
      },
      handRead: read("hand"),
      handDone: function () {
        values.hand = "";
        call("handDone", []);
      }
    })
  });
})();
"""#
