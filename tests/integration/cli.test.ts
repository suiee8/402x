import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runOperator } from '../../scripts/operator.js';
import { DEMO_TASK } from '../../apps/buyer/src/controller.js';
import { dataset } from '../../apps/seller/src/resources.js';
import { plan, policy, tx } from '../fixtures/data.js';

// Exercise the host command routing without ever invoking Docker or reading .env.
const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({ spawnSync: spawn }));
const local = readFileSync('.env.example', 'utf8')
  .replace('BUYER_PUBLIC_ADDRESS=', 'BUYER_PUBLIC_ADDRESS=' + policy.buyer)
  .replace('SELLER_PAY_TO_ADDRESS=', 'SELLER_PAY_TO_ADDRESS=' + policy.recipient);
const live = { EXECUTION_MODE: 'testnet', ENABLE_LIVE_TESTNET_TESTS: 'true' };
const script = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
const calls: string[] = [];
const status = {
  state: 'COMPLETED',
  tx,
  remaining: '99000',
  halted: false,
  unresolved: false,
  approval: null,
};
let completed = false;
let cachedTx = tx;
const invoke = (name: string, env: NodeJS.ProcessEnv = {}) => {
  const args = script[name]?.replace(/^npm run build && /, '').split(' ');
  expect(args?.slice(0, 2)).toEqual(['node', 'dist/scripts/operator.js']);
  if (!args) throw Error('Missing script');
  return runOperator(args.slice(2), local, env);
};
beforeEach(() => {
  completed = false;
  cachedTx = tx;
  calls.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  spawn.mockImplementation((program: string, args: string[]) => {
    expect(program).toBe('docker');
    expect(args.slice(0, 5)).toEqual(['compose', '--env-file', '.env', '-f', 'infra/compose.yaml']);
    const cmd = args.at(-1);
    if (args[5] !== 'run') {
      calls.push(args.slice(5).join(' '));
      return { status: 0 };
    }
    calls.push(args.at(-3) + '/' + cmd);
    const current = completed ? status : { ...status, state: null, tx: null };
    function response() {
      switch (cmd) {
        case 'status':
          return current;
        case 'doctor':
          return { balance: completed ? '19000' : '20000', status: current };
        case 'plan':
          return plan;
        case 'summarize': {
          const { city, conditions, temperatureC, humidityPercent } = dataset;
          return { city, conditions, temperatureC, humidityPercent };
        }
        case 'dry-run':
          return { outcome: 'DRY_RUN', priceAtomic: '1000', approvalRequired: false };
        case 'buy':
        case 'e2e':
          expect(completed).toBe(false);
          completed = true;
          return { outcome: 'CONFIRMED', data: dataset, status };
        case 'cache':
          expect(completed).toBe(true);
          return { outcome: 'CACHE_HIT', data: dataset, status: { ...status, tx: cachedTx } };
        case 'audit-payment':
          return { tx, signed: 1, submitted: 1, settled: 1, confirmed: true };
        default:
          return {};
      }
    }
    return { status: 0, stdout: JSON.stringify(response()) };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  spawn.mockReset();
});

it.each([
  ['buy', DEMO_TASK, '--dry-run'],
  ['scenario', '10', '--dry-run'],
  ['cancel-signed', '--dry-run'],
  ['reconcile', '--inspect'],
  ['verify', '--anchors'],
  ['anchor', '--requests'],
])('rejects unexpected arguments to %s before starting Docker', async (...args) => {
  await expect(runOperator(args, local, live)).rejects.toThrow('UNEXPECTED_ARGUMENT');
  expect(spawn).not.toHaveBeenCalled();
});

it('shows help without operator configuration or Docker', async () => {
  await runOperator(['buy', '--help'], 'invalid config', {});
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining('node scripts/quickstart.mjs'));
  expect(spawn).not.toHaveBeenCalled();
});

it.each([
  ['DOCKER_HOST', 'tcp://example.invalid:2376'],
  ['Docker_Context', 'other'],
  ['DOCKER_CONFIG', 'unreviewed'],
  ['COMPOSE_PROJECT_NAME', 'other'],
  ['compose_file', 'other.yml'],
  ['COMPOSE_PROFILES', 'cli'],
  ['BUILDX_BUILDER', 'other'],
  ['DOCKER_CUSTOM_HEADERS', 'other'],
])('refuses %s overrides before starting a child', async (name, value) => {
  await expect(invoke('payments:status', { [name]: value })).rejects.toThrow('UNSAFE_ENV');
  expect(spawn).not.toHaveBeenCalled();
});

it('passes only public configuration and local runtime settings to Docker', async () => {
  await invoke('payments:status', {
    PATH: 'local-bin',
    CLOUD_TOKEN: 'private',
    NODE_OPTIONS: 'unexpected',
    HTTPS_PROXY: 'unexpected',
    X402_ANCHOR_DIR: 'private',
  });
  expect(spawn).toHaveBeenCalledTimes(1);
  const options = spawn.mock.calls[0]?.[2] as { env: NodeJS.ProcessEnv };
  expect(options.env).toEqual({
    ...Object.fromEntries(
      local
        .split(/\r?\n/)
        .filter((line) => /^[A-Z_0-9]+=/.test(line))
        .map((line) => line.split('=')),
    ),
    PATH: 'local-bin',
    DOCKER_HOST:
      process.platform === 'win32'
        ? 'npipe:////./pipe/dockerDesktopLinuxEngine'
        : 'unix:///var/run/docker.sock',
  });
});

it.each([
  ['payments:status', 'ops/status'],
  ['budget:status', 'ops/status'],
  ['emergency:status', 'ops/status'],
  ['emergency:stop', 'ops/stop'],
  ['audit:verify', 'ops/verify'],
  ['audit:alerts', 'ops/alerts'],
  ['audit:log', 'ops/log'],
  ['payments:reconcile', 'inspector/reconcile'],
  ['payments:release-statement', 'release/release-statement'],
  ['payments:verify', 'inspector/audit-payment'],
])('routes %s without a signing role', async (name, role) => {
  await invoke(name);
  expect(calls).toEqual([role]);
});

it('uses only the seller services for seller:start, and retains volumes on shutdown', async () => {
  await invoke('seller:start');
  expect(calls.at(-1)).toMatch(/rpc-relay facilitator-relay seller$/);
  await invoke('sandbox:up');
  expect(calls.at(-1)).toMatch(/seller ollama$/);
  await invoke('sandbox:down');
  expect(calls.at(-1)).toBe('down');
});

it('blocks a missing opt-in before loading a model and keeps dry-run keyless', async () => {
  await expect(invoke('test:e2e:testnet', { EXECUTION_MODE: 'testnet' })).rejects.toThrow(
    'LIVE_TEST_DISABLED',
  );
  await expect(invoke('buyer:testnet')).rejects.toThrow('MODE_MISMATCH');
  expect(calls).toEqual([]);
  await invoke('buyer:dry-run', live);
  expect(calls.at(-1)).toBe('inspector/dry-run');
  expect(calls.some((c) => c.startsWith('payment/'))).toBe(false);
});

it('uses only the offline cache role for the E2E duplicate and completed buyer requests', async () => {
  await invoke('test:e2e:testnet', live);
  expect(calls.filter((c) => c.startsWith('payment/'))).toEqual(['payment/e2e']);
  expect(calls.filter((c) => c === 'ops/cache')).toHaveLength(1);
  expect(calls.slice(-2)).toEqual(['inspector/audit-payment', 'inspector/doctor']);
  calls.length = 0;
  await invoke('buyer:testnet', live);
  await invoke('buyer:dry-run');
  expect(calls.filter((c) => c === 'ops/cache')).toHaveLength(2);
  expect(calls.some((c) => c.startsWith('payment/'))).toBe(false);
});

it.each([
  { ...status, tx: null },
  { ...status, state: null },
])(
  'stops before warming the model on inconsistent receipt metadata (state: $state)',
  async (snapshot) => {
    spawn.mockReturnValueOnce({ status: 0, stdout: JSON.stringify(snapshot) });
    await expect(invoke('buyer:testnet', live)).rejects.toThrow('CACHED_RECEIPT_CHANGED');
    expect(calls).toEqual([]);
  },
);

it.each([false, true])(
  'stops if a completed receipt changes during preload (still complete: %s)',
  async (stillComplete) => {
    completed = stillComplete;
    spawn.mockReturnValueOnce({
      status: 0,
      stdout: JSON.stringify({ ...status, tx: '0x' + '7'.repeat(64) }),
    });
    await expect(invoke('buyer:testnet', live)).rejects.toThrow('CACHED_RECEIPT_CHANGED');
    expect(calls).toEqual(['planner/warm', 'ops/status']);
  },
);

it('rejects a different receipt from the offline role before summarization', async () => {
  completed = true;
  cachedTx = `0x${'7'.repeat(64)}`;
  await expect(invoke('buyer:dry-run')).rejects.toThrow('CACHED_RECEIPT_CHANGED');
  expect(calls.at(-1)).toBe('ops/cache');
});

it('emits one JSON result without changing the offline buyer routing', async () => {
  await runOperator(['--json', 'dry-run'], local, {});
  expect(console.log).toHaveBeenCalledTimes(1);
  const output = JSON.parse(String(vi.mocked(console.log).mock.calls[0]?.[0]));
  expect(output).toMatchObject({
    version: 1,
    command: 'dry-run',
    results: [{ outcome: 'DRY_RUN' }],
  });
  expect(calls.at(-1)).toBe('inspector/dry-run');
});

it('does not route confirmation controls through a formatted command', async () => {
  await expect(runOperator(['--json', 'approve'], local, {})).rejects.toThrow(
    'UNEXPECTED_ARGUMENT',
  );
  expect(calls).toEqual([]);
});

it('leads with the receipt status and keeps a cached result on the offline role', async () => {
  completed = true;
  await runOperator(['--human', 'dry-run'], local, {});
  expect(console.log).toHaveBeenCalledTimes(1);
  expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/^CACHE_HIT/));
  expect(calls.filter((call) => call.startsWith('payment/'))).toEqual([]);
  expect(calls).toContain('ops/cache');
});
