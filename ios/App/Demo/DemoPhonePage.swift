// SPDX-License-Identifier: AGPL-3.0-or-later
#if DEBUG
/// What `-demo phone-local` does in the page inside the app: begins as a person would, checks what the page needs from
/// WebKit, loads the page again and looks for the data. It speaks through a message handler of its own, printed in the log that
/// scripts/screenshots.sh reads: "ok", or "failed" and why.
enum DemoPhonePage {
    static let handlerName = "lifttrackerDemo"

    static let script = #"""
    (async () => {
      const say = (text) => window.webkit.messageHandlers.lifttrackerDemo.postMessage(text);
      const until = async (what, test) => {
        for (let i = 0; i < 100; i++) {
          const found = test();
          if (found) return found;
          await new Promise((done) => setTimeout(done, 200));
        }
        throw new Error("no " + what);
      };
      const nameField = () => document.querySelector('input[autocomplete="given-name"]');
      try {
        const app = window.LiftTrackerHost;
        // Before the page writes it again.
        const kept = app.copyRead();
        await until("page", () => document.querySelector("#root main, #root .app"));
        const again = sessionStorage.getItem("demo-pass") !== null;
        const begin = nameField() !== null;
        if (begin && again) throw new Error("the data did not survive a reload");
        if (begin) {
          nameField().form.querySelector("button.primary").click();
          await until("person", () => !nameField());
        }
        localStorage.setItem("demo", "1");
        // The copy the page itself makes, a little after its first data; the one of the test must come back from the app.
        const own = await until("copy", () => app.copyRead());
        const mark = '{"demo":"\u00e8 \\n"}';
        if (again) app.copyKeep(sessionStorage.getItem("demo-copy"));
        const needed = {
          secure: window.isSecureContext,
          localStorage: localStorage.getItem("demo") === "1",
          indexedDB: (await indexedDB.databases()).length > 0,
          subtle: (await crypto.subtle.digest("SHA-256", new Uint8Array(1))).byteLength === 32,
          randomUUID: crypto.randomUUID().length === 36,
          catalog: (await fetch("catalog.json")).status === 200,
          missing: (await fetch("no-such-file.json")).status === 404,
          noToken: app.token() === "",
          copy: !again || kept === mark,
        };
        // The page has another way without these.
        const optional = {
          caches: typeof caches === "undefined" ? false : await caches.open("demo").then(() => caches.delete("demo"), (e) => String(e)),
          locks: Boolean(navigator.locks),
          persisted: navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null,
          pageCopy: kept.length,
        };
        say(JSON.stringify({ begin, again, ...needed, ...optional }));
        const wrong = Object.keys(needed).filter((name) => !needed[name]);
        if (wrong.length) throw new Error(wrong.join(" "));
        if (again) return say("ok");
        sessionStorage.setItem("demo-pass", "1");
        sessionStorage.setItem("demo-copy", own);
        app.copyKeep(mark);
        location.reload();
      } catch (e) {
        say("failed: " + e);
      }
    })();
    """#
}
#endif
