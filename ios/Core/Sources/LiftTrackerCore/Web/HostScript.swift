// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Defines `window.LiftTrackerHost` (docs/app-host.md) on top of `window.prompt`. Inject it at the start of
/// the document, in the main frame only; it also refuses to install itself in a subframe.
public let hostScript = #"""
(function () {
  "use strict";
  if (window.top !== window) return;
  if (Object.prototype.hasOwnProperty.call(window, "LiftTrackerHost")) return;
  var ask = window.prompt.bind(window);
  var encode = JSON.stringify;
  var toText = String;
  var toNumber = Number;

  function call(method, args) {
    try {
      var answer = ask("lifttracker-host", encode({ m: method, a: args }));
      return typeof answer === "string" ? answer : "";
    } catch (e) {
      return "";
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
  function read(method) {
    return function () {
      return call(method, []);
    };
  }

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
      treadmillOpen: ids("treadmillOpen"),
      machineOpen: function (workoutId, setId, kind) {
        call("machineOpen", [text(workoutId), text(setId), text(kind)]);
      },
      treadmillTake: read("treadmillTake"),
      treadmillRecording: read("treadmillRecording"),
      treadmillDone: ids("treadmillDone"),
      treadmillUndone: ids("treadmillUndone"),
      ownTabs: plain("ownTabs"),
      settingsOpen: plain("settingsOpen"),
      units: function (system) {
        call("units", [text(system)]);
      },
      unsent: function (count) {
        call("unsent", [number(count)]);
      },
      saveFile: function (name, json) {
        call("saveFile", [text(name), text(json)]);
      },
      copyKeep: function (json) {
        call("copyKeep", [text(json)]);
      },
      copyRead: read("copyRead")
    })
  });
})();
"""#
