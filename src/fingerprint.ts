// Environment fingerprint (docs/05-spec.md §2 rule 6): baselines are stored per id,
// so a compare across Xcode / runtime / device changes cannot happen.
import { createHash } from "node:crypto";

export type Fingerprint = {
  platform: "ios";
  device: string;
  runtime: string;
  xcode: string;
  macos: string;
  arch: string;
};

export function fingerprintId(fp: Fingerprint): string {
  const canonical = JSON.stringify(Object.entries(fp).sort(([a], [b]) => a.localeCompare(b)));
  return createHash("sha256").update(canonical).digest("hex").slice(0, 12);
}
