// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { appLink, coachAddress, coachLink, deviceLabel, garminLine, invitationOf, isToken, onlyHere, pairAddress, platformOf } from "./pairing";

const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0";

test("addresses keep the code after the #", () => {
  expect(pairAddress("http://192.168.1.5:8000", "ABCD-EFGH")).toBe("http://192.168.1.5:8000/#/pair/ABCD-EFGH");
  expect(appLink("android", "http://192.168.1.5:8000", "ABCD-EFGH")).toMatch(/^intent:\/\/pair\?server=http%3A%2F%2F192\.168\.1\.5%3A8000&code=ABCD-EFGH#Intent;scheme=lifttracker;.*;end$/);
  expect(appLink("ios", "https://lift.example.org:8443", "ABCD-EFGH")).toBe("lifttracker://pair?server=https%3A%2F%2Flift.example.org%3A8443&code=ABCD-EFGH");
});

test("devices are told apart and named", () => {
  expect([platformOf(PIXEL), platformOf(IPHONE), platformOf(MAC), platformOf(MAC, 5), platformOf(EDGE)]).toEqual(["android", "ios", "other", "ios", "other"]);
  expect([deviceLabel(PIXEL), deviceLabel(IPHONE), deviceLabel(MAC), deviceLabel(MAC, 5), deviceLabel(EDGE), deviceLabel("")]).toEqual([
    "Android, Chrome", "iPhone, Safari", "Mac, Safari", "iPad, Safari", "Windows, Edge", "Web",
  ]);
});

test("a token is not a code", () => {
  expect(isToken(" lt_abc")).toBe(true);
  expect(isToken("ABCD-EFGH")).toBe(false);
});

test("an address that only this device can open", () => {
  expect(["localhost", "127.0.0.1", "[::1]"].every(onlyHere)).toBe(true);
  expect(["192.168.1.5", "gym.example.org"].some(onlyHere)).toBe(false);
});

test("the line for a Garmin watch is what its page reads", () => {
  const page = readFileSync("demo/garmin/index.html", "utf8");
  const script = /<script>([\s\S]*)<\/script>/.exec(page)![1]!;
  const parts = new Function(`${/function parts[\s\S]*?\n {4}}\n/.exec(script)![0]}; return parts;`)() as (text: string) => string[] | null;
  expect(parts(garminLine("https://gym.example.org:8001", "ABCD-EFGH"))).toEqual(["https://gym.example.org:8001", "ABCD-EFGH"]);
  expect(parts("  https://gym.example.org/lift/\n abcd efgh ")).toEqual(["https://gym.example.org/lift", "abcdefgh"]);
  for (const wrong of ["", "ABCD-EFGH", "http://gym.example.org ABCD-EFGH", "https://gym.example.org", "https://a@b ABCD-EFGH", "https://gym.example.org?x ABCD-EFGH"]) expect(parts(wrong)).toBeNull();
});

test("an invitation to be coached is read from the code, the link and what the app is given", () => {
  const server = "https://lift.example.org:8443";
  const code = "7KQ4-M2XD";
  expect(invitationOf(` ${code} `)).toEqual({ code, server: null });
  expect(invitationOf(`I would like to be your coach\n${coachAddress(server, code)}`)).toEqual({ code, server });
  const link = coachLink("ios", server, code);
  expect(link).toMatch(/^lifttracker:\/\/coach\/7KQ4-M2XD-[\w-]+$/);
  expect(invitationOf(link.replace("lifttracker://coach/", ""))).toEqual({ code, server });
  expect(coachLink("android", server, code)).toContain("intent://coach/7KQ4-M2XD-");
  // Not an address: only the code is used.
  for (const odd of [`${code}-zzz`, `${code}-${btoa("javascript:alert(1)").replace(/=/g, "")}`, `https://[/#/coach/${code}`]) expect(invitationOf(odd)).toEqual({ code, server: null });
  expect(invitationOf(" 7kq4 m2xd").code).toBe("7kq4m2xd");
  // Not a code: the page would show it as one.
  for (const odd of ["Call 555 0100", "x#Intent;end", "", "https://evil.example"]) expect(invitationOf(odd).code).toBe("");
});
