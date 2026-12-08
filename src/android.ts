// Android emulator: device discovery and the `adb` / `emulator` argv for determinism rules 1–3 (docs/05-spec.md §2, D21). Pure.
// Every command here was run against Journaly_Dev (API 36); see docs/09-spike-s2-android.md.

/** Serials of emulators that are online (`adb devices` also lists phones and offline emulators). */
export function emulatorSerials(adbDevices: string): string[] {
  return adbDevices.split("\n").flatMap((l) => {
    const [serial, state] = l.trim().split(/\s+/);
    return serial?.startsWith("emulator-") && state === "device" ? [serial] : [];
  });
}

/** `adb -s <serial> emu avd name` prints the AVD name, then `OK`. */
export function parseAvdName(out: string): string | undefined {
  const first = out.split(/\r?\n/)[0]?.trim();
  return first && !/^(error|OK)\b/i.test(first) ? first : undefined;
}

/** D25: the largeText variant. Settings > Font size "Largest" is 1.3 on stock Android. */
export const LARGE_FONT_SCALE = 1.3;

/** Headless boot for the owner's Mac: no window, no audio, no boot animation, timezone pinned at boot (a real flag, unlike iOS). */
export const bootArgs = (avd: string, timezone: string): string[] =>
  ["-avd", avd, "-no-window", "-no-audio", "-no-boot-anim", "-timezone", timezone];

/** `wm density` prints `Physical density: 420`, plus `Override density: N` when changed; the override is what renders. */
export function parseDensity(out: string): number {
  const m = /Override density:\s*(\d+)/.exec(out) ?? /Physical density:\s*(\d+)/.exec(out);
  if (!m) throw new Error(`Could not read the screen density from \`wm density\`: ${out.slice(0, 100)}`);
  return Number(m[1]);
}

/** `adb shell getprop` lines: `[key]: [value]`. */
export function parseGetprop(out: string): Record<string, string> {
  return Object.fromEntries([...out.matchAll(/^\[([^\]]+)\]: \[(.*)\]$/gm)].map((m) => [m[1]!, m[2]!]));
}

export type AndroidSettings = {
  appearance: "light" | "dark";
  locale: string;
  timezone: string;
  fontScale: number;
  reduceMotion: boolean;
  package: string;
};

const DEMO = ["shell", "am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command"];

/**
 * argv for `adb`, one command per entry. Appearance first: a night-mode change makes SystemUI drop demo mode (spike S2), so demo mode goes last.
 * shortcut: only the app's locale is pinned; the system locale needs root (spike S2), so the AVD's own locale is the baseline. Upgrade with a rooted `setprop persist.sys.locale` if a team needs it.
 * The app locale applies on next launch, like iOS; `cmd alarm set-timezone` works on a running emulator without root.
 */
export function determinismCommands(serial: string, s: AndroidSettings): string[][] {
  const anim = s.reduceMotion ? "0" : "1";
  return [
    ["shell", "cmd", "uimode", "night", s.appearance === "dark" ? "yes" : "no"],
    ...["window_animation_scale", "transition_animation_scale", "animator_duration_scale"].map((k) => ["shell", "settings", "put", "global", k, anim]),
    ["shell", "settings", "put", "system", "font_scale", String(s.fontScale)],
    ["shell", "cmd", "alarm", "set-timezone", s.timezone],
    ["shell", "cmd", "locale", "set-app-locales", s.package, "--locales", s.locale.replace("_", "-")],
    ["shell", "settings", "put", "global", "sysui_demo_allowed", "1"],
    [...DEMO, "enter"],
    [...DEMO, "clock", "-e", "hhmm", "0941"],
    [...DEMO, "battery", "-e", "level", "100", "-e", "plugged", "false"],
    [...DEMO, "network", "-e", "wifi", "show", "-e", "level", "4", "-e", "fully", "true"],
    [...DEMO, "network", "-e", "mobile", "show", "-e", "datatype", "none", "-e", "level", "4", "-e", "fully", "true"],
    [...DEMO, "notifications", "-e", "visible", "false"],
  ].map((argv) => ["-s", serial, ...argv]);
}

export const installCommand = (serial: string, apk: string): string[] => ["-s", serial, "install", "-r", apk];

const REMOTE_SHOT = "/data/local/tmp/lookci-shot.png";
/** Exec returns text, so the PNG is written on the device and pulled (`exec-out screencap -p` would be mangled as UTF-8). */
export const screenshotCommands = (serial: string, localFile: string): string[][] => [
  ["-s", serial, "shell", "screencap", "-p", REMOTE_SHOT],
  ["-s", serial, "pull", REMOTE_SHOT, localFile],
];
