// Trusted local CLI. Container roles exchange typed JSON through separate stdin/stdout pipes.
import { spawnSync } from 'node:child_process';
import { localRuntime } from './local-runtime.js';
import { readFileSync } from 'node:fs';
import { realpathSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { anchored, requestCheckpoint } from '../packages/audit/anchor.js';
import { parseEnv } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { formatUnits } from 'viem';
import { testAmount, humanResult } from './operator-output.js';
import { z } from 'zod';
import { executeTask } from '../apps/buyer/src/executor.js';
import { DEMO_TASK, intent, validatedPlan } from '../apps/buyer/src/controller.js';
import {
  config,
  keys,
  NETWORK,
  TOKEN,
  PRICE,
  EXPLORER,
  type Policy,
} from '../packages/config/index.js';
import {
  check,
  GuardError,
  parseJson,
  reason,
  ENDPOINT,
  ID,
  nowSec,
  taskSchema,
  hash32,
} from '../packages/shared/index.js';

function raw() {
  try {
    return readFileSync('.env', 'utf8');
  } catch {
    throw new GuardError('CONFIG_UNAVAILABLE');
  }
}
const app = 'dist/apps/payment-service/src/main.js';
const ai = 'dist/apps/planner/src/main.js';
const file = 'infra/compose.yaml';
const compose = ['compose', '--env-file', '.env', '-f', file];
const approval = z.object({
  approval: z.object({
    binding: ID,
    task: taskSchema,
    expires: z.number().int().positive(),
    authorized: z.boolean(),
  }),
});
const before = z.object({
  balance: z.string().regex(/^\d+$/),
  status: z.object({ state: z.string().nullable() }),
});
const proof = z.object({
  tx: hash32,
  signed: z.literal(1),
  submitted: z.literal(1),
  settled: z.literal(1),
  confirmed: z.literal(true),
});
const ops = new Set([
  'replay-check',
  'anchor-head',
  'anchor-verify',
  'dashboard',
  'status',
  'verify',
  'log',
  'alerts',
  'stop',
  'resume',
  'cancel',
  'approve',
]);
export function publicFields(content: string) {
  const parsed = parseEnv(content);
  const seen = new Set<string>();
  for (const line of content.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const key = /^([A-Z_0-9]+)=/.exec(line)?.[1];
    check(key && keys.includes(key) && !seen.has(key), 'INVALID_ENV');
    seen.add(key);
  }
  return parsed;
}
export function publicConfig(content: string, env: NodeJS.ProcessEnv, forceDry = false) {
  const parsed = publicFields(content);
  check(
    !env.BUYER_PRIVATE_KEY && !env.WALLET_SECRET_FILE && !env.NODE_TLS_REJECT_UNAUTHORIZED,
    'UNSAFE_ENV',
  );
  const local = config(parsed);
  check(local.mode === 'dry-run' && !local.liveOptIn, 'PERSISTENT_LIVE_MODE');
  for (const k of keys) if (env[k] !== undefined) parsed[k] = env[k];
  if (forceDry) parsed.EXECUTION_MODE = 'dry-run';
  const p = config(parsed);
  check(p.buyer === local.buyer && p.recipient === local.recipient, 'WALLET_MISMATCH');
  check(
    p.request <= local.request && p.day <= local.day && p.threshold <= local.threshold,
    'POLICY_WIDENING',
  );
  return { p, parsed };
}

export async function confirmControl(
  action: 'approve' | 'resume' | 'cancel',
  p: Policy,
  binding: string | undefined,
  control: (cmd: 'status' | 'approve' | 'resume' | 'cancel', input?: string) => unknown,
  input: NodeJS.ReadableStream & { isTTY?: boolean },
  terminal: NodeJS.WritableStream & { isTTY?: boolean },
) {
  check(input.isTTY && terminal.isTTY, 'INTERACTIVE_REQUIRED');
  const current = control('status');
  let approvedBinding: string | undefined;
  let review = current;
  if (action === 'approve') {
    const status = approval
      .extend({ purchaseId: ID, remaining: z.string().regex(/^\d+$/) })
      .parse(current);
    const a = status.approval;
    check(
      p.mode === 'testnet' &&
        status.purchaseId === p.purchaseId &&
        !a.authorized &&
        a.binding === ID.parse(binding),
      'INVALID_APPROVAL',
    );
    check(a.expires > nowSec(), 'APPROVAL_EXPIRED');
    review = {
      reason: 'Above automatic threshold',
      resourceId: a.task.resourceId,
      purchaseId: status.purchaseId,
      expires: new Date(a.expires * 1000).toISOString(),
      approval: a.binding,
      recipient: p.recipient,
      token: TOKEN,
      network: NETWORK,
      amountAtomic: PRICE.toString(),
      remainingAtomic: status.remaining,
      endpoint: ENDPOINT,
      policy: p.digest,
      current,
    };
    approvedBinding = a.binding;
  }
  terminal.write(JSON.stringify(review, null, 2) + '\n');
  const line = createInterface({ input, output: terminal });
  try {
    const expected = action.toUpperCase();
    check((await line.question('Type ' + expected + ' to continue > ')) === expected, 'DECLINED');
  } finally {
    line.close();
  }
  // The ledger checks the binding, expiry and policy again inside its write transaction.
  return control(action, approvedBinding);
}

type BuyerControl = (cmd: 'status' | 'inspect-repeat') => unknown;
export function repeatStatus(control: BuyerControl, status = control('status')) {
  const current = z.object({ state: z.string().nullable(), unresolved: z.boolean() }).parse(status);
  if (
    !current.unresolved &&
    current.state !== 'SETTLED' &&
    current.state !== 'PAID_DELIVERY_FAILED'
  )
    return null;
  try {
    return {
      outcome: 'REVIEW_REQUIRED',
      ...z
        .object({
          status: z.object({
            state: z.string(),
            unresolved: z.boolean(),
            exposure: z.string(),
            remaining: z.string(),
          }),
          confirmed: z.boolean(),
          tx: hash32.optional(),
          reason: z
            .string()
            .regex(/^[A-Z][A-Z0-9_]{1,63}$/)
            .optional(),
        })
        .parse(control('inspect-repeat')),
    };
  } catch (error) {
    return { outcome: 'REVIEW_REQUIRED', status: current, confirmed: false, reason: reason(error) };
  }
}

const buyerStatus = z.object({
  state: z.string().nullable(),
  tx: hash32.nullable(),
  halted: z.boolean(),
  approval: approval.shape.approval.nullable(),
});

function readyStatus(status: unknown) {
  const snapshot = buyerStatus.parse(status);
  // repeatStatus has already routed unresolved and undelivered purchases to review.
  check((snapshot.state === 'COMPLETED') === (snapshot.tx !== null), 'CACHED_RECEIPT_CHANGED');
  return snapshot;
}

// Preloading can outlast an approval. A cancelled or expired continuation must
// never silently turn into a new task, even if the resource is unchanged.
export function prepareBuyer(mode: Policy['mode'], control: BuyerControl, warm: () => void) {
  const current = control('status');
  const review = repeatStatus(control, current);
  if (review) return { review };
  const { halted, approval: active, tx } = readyStatus(current);
  check(!halted, 'HALTED');
  if (active) {
    check(active.authorized, 'APPROVAL_REQUIRED');
    check(mode === 'testnet', 'APPROVAL_MODE_MISMATCH');
  }
  warm();
  const refreshed = control('status');
  const changed = repeatStatus(control, refreshed);
  if (changed) return { review: changed };
  const next = readyStatus(refreshed);
  check(!next.halted, 'HALTED');
  // A completed purchase cannot revert to a fresh task during model startup.
  check(!tx || tx === next.tx, 'CACHED_RECEIPT_CHANGED');
  check(
    active?.binding === next.approval?.binding && active?.authorized === next.approval?.authorized,
    'APPROVAL_CHANGED',
  );
  return { previous: active?.task, cachedTx: next.tx };
}

export async function confirmRelease(
  id: string,
  input: NodeJS.ReadableStream & { isTTY?: boolean },
  output: NodeJS.WritableStream & { isTTY?: boolean },
  prompt = 'Type the entire purchase ID to check for release: ',
) {
  check(input.isTTY && output.isTTY, 'TERMINAL_REQUIRED');
  const terminal = createInterface({ input, output });
  try {
    const typed = await terminal.question(prompt);
    check(typed === id, 'CONFIRMATION_REQUIRED');
    return typed;
  } finally {
    terminal.close();
  }
}
const help = [
  'Use --human or --json before status, verify, doctor, audit-payment, dry-run, buy or e2e.',
  'Offline simulation (after npm run build): node scripts/quickstart.mjs',
  'Configured sandbox: npm run buyer:dry-run, npm run payments:status, npm run audit:verify',
  'See docs/TESTNET_SETUP.md for prerequisites and docs/INCIDENT_RESPONSE.md for recovery.',
  'Never run setup to recover an existing installation.',
].join('\n');

export async function runOperator(
  args = process.argv.slice(2),
  content?: string,
  env: NodeJS.ProcessEnv = process.env,
) {
  const format = args[0] === '--json' || args[0] === '--human' ? args[0] : undefined;
  if (format) {
    args = args.slice(1);
    check(
      ['status', 'verify', 'doctor', 'audit-payment', 'dry-run', 'buy', 'e2e'].includes(
        args[0] ?? '',
      ),
      'UNEXPECTED_ARGUMENT',
    );
  }
  const records: unknown[] = [];
  const output = (value: unknown) => {
    if (format === '--json') records.push(value);
    else console.log(format === '--human' ? humanResult(value) : JSON.stringify(value, null, 2));
  };
  try {
    await execute(args, content, env, output, format);
    if (format === '--json')
      console.log(JSON.stringify({ version: 1, command: args[0], results: records }));
  } catch (error) {
    if (format === '--json')
      console.log(JSON.stringify({ version: 1, command: args[0], error: reason(error) }));
    throw error;
  }
}

async function execute(
  args: string[],
  content: string | undefined,
  env: NodeJS.ProcessEnv,
  output: (record: unknown) => void,
  format: string | undefined,
) {
  const [op, argument] = args;
  if (args.length <= 2 && ['--help', '-h'].includes(args.at(-1) ?? '')) {
    if (format) output({ help });
    else console.log(help);
    return;
  }
  // Never silently drop a qualifier on an operation that can change accounting.
  check(
    args.length <= 2 &&
      (argument === undefined ||
        ['buy', 'dry-run', 'e2e', 'approve', 'scenario'].includes(op ?? '') ||
        (op === 'verify' && argument === '--anchor') ||
        (op === 'anchor' && argument === '--request')),
    'UNEXPECTED_ARGUMENT',
  );
  const { p, parsed } = publicConfig(content ?? raw(), env, op === 'dry-run');
  const cliEnv = { ...localRuntime(env), ...parsed };
  function docker(args: string[], input?: unknown, display = false, timeout = 150000) {
    const r = spawnSync('docker', [...compose, ...args], {
      env: cliEnv,
      windowsHide: true,
      encoding: 'utf8',
      timeout,
      maxBuffer: 2097152,
      ...(display
        ? { stdio: 'inherit' as const }
        : { input: input === undefined ? '' : JSON.stringify(input) }),
    });
    if (r.status !== 0) {
      const code = r.stderr?.match(/^ALERT ([A-Z_0-9]{2,64})$/m)?.[1];
      throw new GuardError(code ?? (r.error ? 'DOCKER_TIMEOUT' : 'CONTAINER_FAILED'));
    }
    return display ? null : parseJson(r.stdout, 2097152);
  }
  const run = (role: string, entry: string, command: string, input?: unknown) =>
    docker(['run', '--rm', '-T', '--no-deps', role, entry, command], input);
  const warm = () =>
    docker(['run', '--rm', '-T', '--no-deps', 'planner', ai, 'warm'], undefined, false, 360000);
  const control = (cmd: string, input?: unknown) =>
    run(ops.has(cmd) ? 'ops' : 'inspector', app, cmd, input);
  if (op === 'anchor' || (op === 'verify' && argument === '--anchor')) {
    const path = env.X402_ANCHOR_DIR;
    check(path, 'ANCHOR_MOUNT_REQUIRED');
    const dir = realpathSync(path);
    check(
      statSync(dir).dev !== statSync('.').dev && statSync(dir).isDirectory(),
      'ANCHOR_MOUNT_REQUIRED',
    );
    if (op === 'verify') {
      const value = parseJson(readFileSync(join(dir, 'trusted-checkpoint.json'), 'utf8'), 8192);
      return output(control('anchor-verify', value));
    }
    if (argument === '--request')
      return output(requestCheckpoint(control('anchor-head'), p.purchaseId));
    const record = anchored.parse(
      parseJson(readFileSync(join(dir, 'incoming.json'), 'utf8'), 8192),
    );
    control('anchor-verify', record);
    writeFileSync(join(dir, record.checkpoint.head + '.json'), JSON.stringify(record), {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    return output({ anchored: true, events: record.checkpoint.events });
  }
  if (op === 'cancel-statement') return output(run('ops', app, op));
  if (op === 'cancel-inspect') return output(run('inspector', app, op));
  if (op === 'cancel-reconcile') {
    await confirmRelease(
      p.purchaseId,
      process.stdin,
      process.stdout,
      'Type the purchase ID to reconcile finalized cancellation and release the hold: ',
    );
    return output(run('release', app, op));
  }
  if (op === 'cancel-signed') {
    check(p.liveOptIn && p.mode === 'testnet', 'LIVE_TEST_DISABLED');
    const statement = z.string().parse(run('ops', app, 'cancel-statement'));
    output({ statement });
    const purchaseId = await confirmRelease(
      p.purchaseId,
      process.stdin,
      process.stdout,
      'Review the cancellation and faucet ETH gas terms above. Type the purchase ID to sign and broadcast once: ',
    );
    const signature = z
      .string()
      .regex(/^[0-9a-f]{128}$/)
      .parse(readFileSync('artifacts/cancel-approval.sig', 'utf8').trim());
    return output(run('payment', app, op, { purchaseId, signature }));
  }
  if (op === 'scenario') {
    check(p.liveOptIn && p.mode === 'testnet', 'LIVE_TEST_DISABLED');
    const id = z.enum(['3', '4', '5', '6', '7', '8', '9', '10']).parse(argument);
    if (id === '4') {
      const active = approval.parse(control('status')).approval;
      check(active.authorized, 'APPROVAL_REQUIRED');
      return output(control('replay-check', active.binding));
    }
    const { previous, review, cachedTx } = prepareBuyer(p.mode, control, warm);
    if (review) return output(review);
    check(!cachedTx, 'DUPLICATE_PURCHASE');
    await confirmRelease(
      p.purchaseId,
      process.stdin,
      process.stdout,
      `Case ${id}, Base Sepolia, up to 0.001 test USDC to ${p.recipient}. Type the purchase ID to proceed: `,
    );
    const task = previous ?? intent(DEMO_TASK);
    const proposal = previous
      ? { action: 'purchase_registered_resource', resourceId: task.resourceId }
      : run('planner', ai, 'plan', DEMO_TASK);
    return output(run('payment', app, 'case-' + id, validatedPlan(task, proposal)));
  }
  if (op === 'release-statement') return output(run('release', app, op));
  if (op === 'release-expired') {
    const purchaseId = await confirmRelease(p.purchaseId, process.stdin, process.stdout);
    const signature = z
      .string()
      .regex(/^[0-9a-f]{128}$/)
      .parse(readFileSync('artifacts/release-approval.sig', 'utf8').trim());
    return output(run('release', app, op, { purchaseId, signature }));
  }
  if (op === 'config') {
    output({
      profile: p.network,
      mode: p.mode,
      policy: p.digest,
      request: p.request.toString(),
      daily: p.day.toString(),
      mainnet: false,
    });
    return;
  }
  if (op === 'up' || op === 'seller') {
    docker(['--profile', 'cli', 'config', '--quiet'], undefined, true);
    docker(['build', 'seller'], undefined, true, 600000);
    output(control('status'));
    docker(
      [
        'up',
        '--wait',
        '--wait-timeout',
        '150',
        '-d',
        'witness-relay',
        'rpc-relay',
        'facilitator-relay',
        'seller',
        ...(op === 'up' ? ['ollama'] : []),
      ],
      undefined,
      true,
      1200000,
    );
    return;
  }
  if (op === 'down') {
    docker(['down'], undefined, true);
    return;
  }
  if (op === 'doctor') {
    try {
      output(control('doctor'));
      output(warm());
    } catch (e) {
      console.error(
        'Doctor failed. Verify the original Docker engine and volumes, inspect payments:status and audit:verify, then check relay health and the pinned local model. Never rerun setup as recovery.',
      );
      throw e;
    }
    return;
  }
  if (op === 'audit-payment') {
    output(proof.parse(control('audit-payment')));
    return;
  }
  if (op === 'approve' || op === 'resume' || op === 'cancel') {
    output(await confirmControl(op, p, argument, control, process.stdin, process.stdout));
    return;
  }
  if (op && (ops.has(op) || op === 'reconcile')) {
    output(control(op));
    return;
  }
  check(op === 'buy' || op === 'dry-run' || op === 'e2e', 'UNKNOWN_COMMAND');
  check((op === 'dry-run') === (p.mode === 'dry-run'), 'MODE_MISMATCH');
  if (op === 'e2e') check(p.liveOptIn, 'LIVE_TEST_DISABLED');
  const request = argument ?? DEMO_TASK;
  check(op !== 'e2e' || request === DEMO_TASK, 'FIXED_E2E_TASK');
  intent(request);
  const { previous, review, cachedTx } = prepareBuyer(p.mode, control, warm);
  if (review) {
    output(review);
    process.exitCode = 2;
    return;
  }
  const initial = op === 'e2e' ? before.parse(control('doctor')) : undefined;
  // A completed purchase and the E2E duplicate check require only the offline
  // ledger role. A missing record cannot fall through to a fresh purchase.
  const cache = (expected: string) => async (args: unknown) => {
    const result = run('ops', app, 'cache', args);
    const hit = z.object({ outcome: z.literal('CACHE_HIT'), status: z.object({ tx: hash32 }) });
    check(hit.parse(result).status.tx === expected, 'CACHED_RECEIPT_CHANGED');
    return result;
  };
  const tools = {
    plan: async (text: string) => run('planner', ai, 'plan', text),
    execute: cachedTx
      ? cache(cachedTx)
      : async (args: unknown) => run(op === 'dry-run' ? 'inspector' : 'payment', app, op, args),
    summarize: async (record: unknown) => run('planner', ai, 'summarize', record),
  };
  const out = await executeTask(request, tools, previous);
  if (out.outcome === 'DRY_RUN') {
    output(out);
    return;
  }
  if (out.outcome === 'APPROVAL_REQUIRED') {
    output({
      ...out,
      endpoint: ENDPOINT,
      asset: TOKEN,
      recipient: p.recipient,
      network: NETWORK,
      priceAtomic: PRICE.toString(),
      remaining: control('status'),
    });
    process.exitCode = 2;
    return;
  }
  const w = out.summary;
  if (!format)
    console.log(
      'Mumbai demonstration weather (' +
        w.temperatureC +
        ' °C, ' +
        w.humidityPercent +
        '% humidity, ' +
        w.conditions +
        ')',
    );
  output({
    status: out.outcome,
    network: NETWORK,
    chargedThisRun: out.outcome === 'CONFIRMED' ? testAmount(PRICE) : '0',
    receipt: EXPLORER + '/tx/' + out.tx,
    remainingTestUSDC: formatUnits(BigInt(out.remaining), 6),
    ...(format ? { weather: w } : {}),
  });
  if (initial) {
    const duplicate = await executeTask(request, { ...tools, execute: cache(out.tx) });
    check(duplicate.outcome === 'CACHE_HIT' && duplicate.tx === out.tx, 'DUPLICATE_TEST_FAILED');
    const evidence = proof.parse(control('audit-payment'));
    const final = before.parse(control('doctor'));
    check(
      evidence.tx === out.tx &&
        BigInt(initial.balance) - BigInt(final.balance) ===
          (out.outcome === 'CONFIRMED' ? PRICE : 0n),
      'BALANCE_MISMATCH',
    );
    output({
      evidence,
      duplicate: duplicate.outcome,
      initialBalance: initial.balance,
      finalBalance: final.balance,
      verification:
        out.outcome === 'CACHE_HIT'
          ? 'Existing settlement reverified. No new live transfer.'
          : 'Fresh testnet settlement verified.',
    });
  }
}
if (import.meta.main)
  runOperator().catch((e) => {
    const code = reason(e);
    if (code === 'CONFIG_UNAVAILABLE')
      console.error('Cannot read .env. Check the installation directory.\n' + help);
    else if (code === 'UNEXPECTED_ARGUMENT')
      console.error('Unexpected argument. Run node dist/scripts/operator.js --help for usage.');
    else
      console.error(
        'Stopped safely. ' + code + '. Inspect payments:status before another request.',
      );
    process.exitCode = 1;
  });
