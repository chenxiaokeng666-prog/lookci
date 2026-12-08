// Environment fingerprint (docs/05-spec.md §2 rule 6): baselines are stored per id,
// so a compare across Xcode / runtime / device / platform changes cannot happen.
import { createHash } from "node:crypto";

// `variant` (D25) is present only on variant runs, so plain runs keep the ids they always had.
export type Fingerprint = (
  | { platform: "ios"; device: string; runtime: string; xcode: string; macos: string; arch: string }
  // image = ro.build.fingerprint (system image build); fontScale and tz are what lookci pinned (D21).
  | { platform: "android"; device: string; api: string; image: string; abi: string; density: number; fontScale: number; tz: string }
) & { variant?: string };

export function fingerprintId(fp: Fingerprint): string {
  const canonical = JSON.stringify(Object.entries(fp).sort(([a], [b]) => a.localeCompare(b)));
  return createHash("sha256").update(canonical).digest("hex").slice(0, 12);
}
