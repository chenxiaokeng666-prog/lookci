import { test } from "node:test";
import assert from "node:assert/strict";
import { determinismCommands, pickDevice } from "../src/ios.ts";

const list = {
  devices: {
    "com.apple.CoreSimulator.SimRuntime.iOS-17-5": [{ udid: "OLD", name: "iPhone 16", state: "Shutdown", isAvailable: true }],
    "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [
      { udid: "BROKEN", name: "iPhone 16", state: "Shutdown", isAvailable: false },
      { udid: "NEW", name: "iPhone 16", state: "Shutdown", isAvailable: true },
      { udid: "PRO", name: "iPhone 16 Pro", state: "Booted", isAvailable: true },
    ],
  },
};

test("pickDevice: exact name, available, newest runtime by default", () => {
  assert.deepEqual(pickDevice(list, { name: "iPhone 16" }), { udid: "NEW", name: "iPhone 16", runtime: "iOS 18.2", booted: false });
});

test("pickDevice: pinned runtime", () => {
  assert.equal(pickDevice(list, { name: "iPhone 16", runtime: "iOS 17.5" }).udid, "OLD");
});

test("pickDevice: helpful error listing what exists", () => {
  assert.throws(() => pickDevice(list, { name: "iPhone 99" }), /iPhone 16 Pro/);
});

test("determinism commands pin status bar, appearance, locale and reduce motion", () => {
  const cmds = determinismCommands("U", { appearance: "dark", locale: "fr_FR", reduceMotion: true });
  assert.deepEqual(cmds, [
    ["status_bar", "U", "override", "--time", "9:41", "--dataNetwork", "wifi", "--wifiMode", "active", "--wifiBars", "3",
      "--cellularMode", "active", "--cellularBars", "4", "--batteryState", "charged", "--batteryLevel", "100"],
    ["ui", "U", "appearance", "dark"],
    ["spawn", "U", "defaults", "write", "-g", "AppleLanguages", "-array", "fr"],
    ["spawn", "U", "defaults", "write", "-g", "AppleLocale", "-string", "fr_FR"],
    ["spawn", "U", "defaults", "write", "com.apple.Accessibility", "ReduceMotionEnabled", "-bool", "true"],
  ]);
});
