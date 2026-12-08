// iOS simulator: device pick from `simctl list devices available -j`, and the
// `xcrun simctl` argv for determinism rules 1–3 (docs/05-spec.md §2). Pure.

type SimDevice = { udid: string; name: string; state: string; isAvailable: boolean };
export type SimList = { devices: Record<string, SimDevice[]> };
export type PickedDevice = { udid: string; name: string; runtime: string; booted: boolean };

/** "com.apple.CoreSimulator.SimRuntime.iOS-18-2" → "iOS 18.2" */
export function runtimeName(key: string): string | undefined {
  const m = /SimRuntime\.iOS-([\d-]+)$/.exec(key);
  return m ? `iOS ${m[1]!.replaceAll("-", ".")}` : undefined;
}

const versionOf = (runtime: string) => runtime.replace(/^iOS /, "").split(".").map(Number);
const newerFirst = (a: string, b: string) => {
  const [va, vb] = [versionOf(a), versionOf(b)];
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (vb[i] ?? 0) - (va[i] ?? 0);
    if (d) return d;
  }
  return 0;
};

export function pickDevice(list: SimList, want: { name: string; runtime?: string }): PickedDevice {
  const all = Object.entries(list.devices).flatMap(([key, devices]) => {
    const runtime = runtimeName(key);
    return runtime ? devices.filter((d) => d.isAvailable).map((d) => ({ ...d, runtime })) : [];
  });
  const match = all
    .filter((d) => d.name === want.name && (!want.runtime || d.runtime === want.runtime))
    .sort((a, b) => newerFirst(a.runtime, b.runtime))[0];
  if (!match) {
    const have = [...new Set(all.map((d) => `${d.name} (${d.runtime})`))].join(", ") || "none";
    const wanted = want.runtime ? `${want.name} (${want.runtime})` : want.name;
    throw new Error(`No available simulator "${wanted}". Available: ${have}`);
  }
  return { udid: match.udid, name: match.name, runtime: match.runtime, booted: match.state === "Booted" };
}

/** D25: `simctl ui content_size` categories. `large` is the simulator default; the biggest is Accessibility XXXL (AX5). */
export const DEFAULT_TEXT = "large";
export const LARGE_TEXT = "accessibility-extra-extra-extra-large";

/** `textSize` is set only when a run varies it, so ordinary runs touch nothing. */
export type DeviceSettings = { appearance: "light" | "dark"; locale: string; reduceMotion: boolean; textSize?: string };

/** argv for `xcrun simctl …`, one command per entry. Locale and Reduce Motion apply on next app launch. */
export function determinismCommands(udid: string, s: DeviceSettings): string[][] {
  const lang = s.locale.split("_")[0]!;
  return [
    ["status_bar", udid, "override", "--time", "9:41", "--dataNetwork", "wifi", "--wifiMode", "active", "--wifiBars", "3",
      "--cellularMode", "active", "--cellularBars", "4", "--batteryState", "charged", "--batteryLevel", "100"],
    ["ui", udid, "appearance", s.appearance],
    ...(s.textSize ? [["ui", udid, "content_size", s.textSize]] : []),
    ["spawn", udid, "defaults", "write", "-g", "AppleLanguages", "-array", lang],
    ["spawn", udid, "defaults", "write", "-g", "AppleLocale", "-string", s.locale],
    ["spawn", udid, "defaults", "write", "com.apple.Accessibility", "ReduceMotionEnabled", "-bool", String(s.reduceMotion)],
  ];
}
