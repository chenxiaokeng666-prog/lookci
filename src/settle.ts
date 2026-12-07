// Settle (docs/05-spec.md §2 rule 5): shoot until two consecutive frames match.

export type SettleResult = { png: Buffer; stable: boolean; shots: number };

export async function settle(opts: {
  shoot: () => Promise<Buffer>;
  same: (a: Buffer, b: Buffer) => boolean;
  wait?: (ms: number) => Promise<void>;
  intervalMs?: number;
  maxShots?: number;
}): Promise<SettleResult> {
  const { shoot, same, intervalMs = 250, maxShots = 8 } = opts;
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let prev = await shoot();
  for (let shots = 2; shots <= maxShots; shots++) {
    await wait(intervalMs);
    const next = await shoot();
    if (same(prev, next)) return { png: next, stable: true, shots };
    prev = next;
  }
  return { png: prev, stable: false, shots: maxShots };
}
