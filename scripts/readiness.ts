// No wallet, RPC, transaction construction, signer, activation flag or writes.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { sha256, check } from '../packages/shared/index.js';
import { config } from '../packages/config/index.js';
import { parseEnv } from 'node:util';
const revision = z.string().regex(/^[a-f0-9]{40}$/);
const record = z.strictObject({
  commit: revision,
  items: z
    .array(
      z.strictObject({
        gate: z.string().regex(/^[a-f0-9]{64}$/),
        reviewer: z.string().min(1).max(120),
        date: z.iso.date(),
        decision: z.enum(['PASS', 'FAIL']),
      }),
    )
    .max(64),
});
const read = (path: string) => readFileSync(path, 'utf8');
export function locked() {
  const profile = JSON.parse(read('config/mainnet.disabled.example.json'));
  if (profile.enabled !== false || profile.executable !== false || profile.chainId !== 8453)
    return false;
  const base = {
    ...parseEnv(read('.env.example')),
    BUYER_PUBLIC_ADDRESS: '0x' + '11'.repeat(20),
    SELLER_PAY_TO_ADDRESS: '0x' + '22'.repeat(20),
  };
  config(base);
  const overrides = [
    { ENABLE_MAINNET: 'true' },
    { APP_ENV: 'mainnet' },
    { CHAIN_ID: '8453' },
    { NETWORK: 'eip155:8453' },
    { EXECUTION_MODE: 'mainnet' },
    { USDC_ADDRESS: profile.asset },
  ];
  return [...overrides, Object.assign({}, ...overrides)].every((change) => {
    try {
      config({ ...base, ...change });
      return false;
    } catch {
      return true;
    }
  });
}
export function gates(checklist: string, commit: string, raw: unknown, verified: string[]) {
  const entries = record.parse(raw);
  const items = [...checklist.matchAll(/^- \[([ xX])\] (.+)$/gm)];
  check(items.length > 0, 'EMPTY_CHECKLIST');
  return items.map(([, mark, text]) => {
    const id = sha256(text?.trim() ?? '');
    const votes = entries.items.filter((x) => x.gate === id);
    const reviewed = entries.commit === commit && votes.length === 1;
    const decision = reviewed ? votes[0]?.decision : undefined;
    const automatic = verified.includes(id);
    // A text checkbox or an unverified JSON claim can never authorize a release.
    const status =
      decision === 'FAIL' || (mark !== ' ' && (!automatic || decision !== 'PASS'))
        ? 'FAIL'
        : automatic && decision === 'PASS'
          ? 'PASS'
          : 'BLOCKED';
    return { id, item: text?.trim(), status, automatic, review: decision ?? 'NOT RUN' };
  });
}
if (import.meta.main) {
  process.exitCode = 2;
  try {
    const git = (args: string[]) =>
      execFileSync('git', args, { encoding: 'utf8', windowsHide: true }).trim();
    const head = revision.parse(git(['rev-parse', 'HEAD']));
    const clean = git(['status', '--porcelain']) === '';
    const reviews = 'artifacts/manual-review.json';
    const evidence = 'artifacts/release-checks.json';
    const proof = existsSync(evidence)
      ? z
          .strictObject({ commit: revision, verified: z.array(z.string().regex(/^[0-9a-f]{64}$/)) })
          .parse(JSON.parse(read(evidence)))
      : null;
    const checked = clean && proof?.commit === head ? proof.verified : [];
    const items = gates(
      read('docs/MAINNET_CHECKLIST.md'),
      head,
      existsSync(reviews) ? JSON.parse(read(reviews)) : { commit: head, items: [] },
      checked,
    );
    console.log(
      JSON.stringify(
        { mainnet: 'DISABLED', lock: locked() ? 'PASS' : 'FAIL', head, clean, items },
        null,
        2,
      ),
    );
  } catch {
    console.error('FAIL Evidence unavailable or invalid. Mainnet remains DISABLED.');
  }
}
