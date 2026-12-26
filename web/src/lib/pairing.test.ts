// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { appLink, deviceLabel, isToken, onlyHere, pairAddress, platformOf } from "./pairing";

const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0";

test("addresses keep the code after the #", () => {
  expect(pairAddress("http://192.168.1.5:8000", "ABCD-EFGH")).toBe("http://192.168.1.5:8000/#/pair/ABCD-EFGH");
  expect(appLink("http://192.168.1.5:8000", "ABCD-EFGH")).toMatch(/^intent:\/\/pair\?server=http%3A%2F%2F192\.168\.1\.5%3A8000&code=ABCD-EFGH#Intent;scheme=lifttracker;.*;end$/);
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
