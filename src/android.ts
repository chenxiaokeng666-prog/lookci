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

/** What lookci is about to change on the device, read first so it can be put back (D25). Unset means "not set before". */
export type AndroidPrior = { fontScale?: string; night: "yes" | "no" | "auto"; locales: string; demoAllowed?: string };

/** `settings get` prints `null` when the key was never set. */
export const parseSetting = (out: string): string | undefined => (/^(|null)$/.test(out.trim()) ? undefined : out.trim());
/** `cmd uimode night` prints `Night mode: yes|no|auto`. */
export const parseNight = (out: string): AndroidPrior["night"] => (/\b(yes|no|auto)\b/i.exec(out)?.[1]?.toLowerCase() as AndroidPrior["night"] | undefined) ?? "auto";
/** `cmd locale get-app-locales <pkg>` prints `Locales for <pkg> for user 0 are [en-US,fr-FR]`. */
export const parseAppLocales = (out: string): string => /\[([^\]]*)\]/.exec(out)?.[1]?.trim() ?? "";

/** The reads that fill an `AndroidPrior`, in this order: font scale, night mode, app locales, demo allowed. */
export const priorCommands = (serial: string, pkg: string): string[][] =>
  [
    ["shell", "settings", "get", "system", "font_scale"],
    ["shell", "cmd", "uimode", "night"],
    ["shell", "cmd", "locale", "get-app-locales", pkg],
    ["shell", "settings", "get", "global", "sysui_demo_allowed"],
  ].map((argv) => ["-s", serial, ...argv]);

/** Undo `determinismCommands`' device-wide changes. Night mode first (it drops demo mode anyway), then demo `exit`, then `sysui_demo_allowed`. */
export function restoreCommands(serial: string, pkg: string, prior: AndroidPrior): string[][] {
  const put = (table: string, key: string, value: string | undefined) => (value === undefined ? ["shell", "settings", "delete", table, key] : ["shell", "settings", "put", table, key, value]);
  return [
    ["shell", "cmd", "uimode", "night", prior.night],
    put("system", "font_scale", prior.fontScale),
    ["shell", "cmd", "locale", "set-app-locales", pkg, ...(prior.locales ? ["--locales", prior.locales] : [])],
    [...DEMO, "exit"],
    put("global", "sysui_demo_allowed", prior.demoAllowed),
  ].map((argv) => ["-s", serial, ...argv]);
}

export const installCommand = (serial: string, apk: string): string[] => ["-s", serial, "install", "-r", apk];

const REMOTE_SHOT = "/data/local/tmp/lookci-shot.png";
/** Exec returns text, so the PNG is written on the device and pulled (`exec-out screencap -p` would be mangled as UTF-8). */
export const screenshotCommands = (serial: string, localFile: string): string[][] => [
  ["-s", serial, "shell", "screencap", "-p", REMOTE_SHOT],
  ["-s", serial, "pull", REMOTE_SHOT, localFile],
];
