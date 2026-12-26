// SPDX-License-Identifier: AGPL-3.0-or-later
// One page at a time writes the data of the device (docs/local-mode.md, "Where the data are").

const NAME = "lifttracker";

/** Whether this page is now the one in use. When another takes its place it starts again, and finds itself second. */
export function hold(steal = false): Promise<boolean> {
  // Without locks, on old browsers, there is no way to know.
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    const ask = (last: boolean) => {
      let held = false;
      navigator.locks
        .request(NAME, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
          if (!lock) return undefined;
          held = true;
          resolve(true);
          return new Promise(() => {});
        })
        .then(
          () => {
            // The page before a reload may still be leaving.
            if (last) resolve(false);
            else setTimeout(() => ask(true), 500);
          },
          () => (held ? location.reload() : resolve(true)),
        );
    };
    ask(steal);
  });
}
