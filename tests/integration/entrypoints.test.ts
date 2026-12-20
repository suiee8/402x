import { it, expect, vi, afterEach } from 'vitest';
import { env, policy, plan, demoTask } from '../fixtures/data.js';
import { main, dispatch } from '../../apps/payment-service/src/main.js';
import { main as planner } from '../../apps/planner/src/main.js';
import { Ledger } from '../../packages/ledger/index.js';
import { config } from '../../packages/config/index.js';
import { policyGuard } from '../../packages/config/attestation.js';

const calls = vi.hoisted(() => ({
  close: vi.fn(),
  guard: vi.fn(),
  stop: vi.fn(),
  isolated: vi.fn(),
  sign: vi.fn(),
}));
vi.mock('../../packages/shared/index.js', async (load) => ({
  ...(await load<typeof import('../../packages/shared/index.js')>()),
  requireIsolation: calls.isolated,
}));
vi.mock('../../packages/ledger/index.js', () => ({
  Ledger: class {
    close = calls.close;
    status = () => ({ halted: false });
    dashboard = () => ({ mainnet: false });
  },
}));
vi.mock('../../packages/config/attestation.js', () => ({
  policyGuard: vi.fn(() => ({ check: calls.guard, close: calls.stop })),
  trust: () => ({ anchor: null }),
}));
vi.mock('../../apps/payment-service/src/signer.js', () => ({
  loadWallet: () => ({ address: 'synthetic', signTypedData: calls.sign }),
}));
vi.mock('../../apps/payment-service/src/service.js', () => ({
  purchase: async (ctx: { wallet: () => { signTypedData: (input: unknown) => void } }) => {
    ctx.wallet().signTypedData({});
    return { outcome: 'SIMULATED' };
  },
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it('opens, dispatches and closes only after isolation and checks signing suspension', async () => {
  for (const [key, v] of Object.entries(env)) if (v) vi.stubEnv(key, v);
  vi.spyOn(process, 'umask').mockReturnValue(0o077);
  const old = process.argv;
  try {
    process.argv = ['node', 'fixture', 'dashboard'];
    await expect(main()).resolves.toEqual({ mainnet: false });
    expect(calls.close).toHaveBeenCalledOnce();
    process.argv[2] = 'buy';
    await expect(main(() => ({}))).rejects.toThrow();
    expect(policyGuard).toHaveBeenCalledOnce();
    expect(calls.stop).toHaveBeenCalledOnce();
    expect(calls.close).toHaveBeenCalledTimes(2);
    expect(calls.isolated).toHaveBeenCalledTimes(2);
    process.argv[2] = 'release-expired';
    await expect(main()).rejects.toThrow('OPERATOR_ROLE_REQUIRED');
    vi.stubEnv('X402_RELEASE_OPERATOR', '1');
    process.argv[2] = 'buy';
    await expect(main()).rejects.toThrow('OPERATOR_ROLE_REQUIRED');
    expect(calls.close).toHaveBeenCalledTimes(2);
  } finally {
    process.argv = old;
  }
});
it('rechecks immediately before the wallet callback', async () => {
  const run = () =>
    dispatch(
      'buy',
      new Ledger(':memory:', policy),
      policy,
      () => ({ task: demoTask(), plan }),
      () => async () => {
        throw Error('no network');
      },
      calls.guard,
    );
  await run();
  expect(calls.guard).toHaveBeenCalledTimes(2);
  expect(calls.sign).toHaveBeenCalledOnce();
  calls.guard
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => {
      throw Error('SUSPENDED');
    });
  await expect(run()).rejects.toThrow('SUSPENDED');
  expect(calls.sign).toHaveBeenCalledOnce();
  expect(config(env).mode).toBe('testnet');
});
it('planner entry checks isolation before reading input', async () => {
  calls.isolated.mockImplementationOnce(() => {
    throw Error('ISOLATION_REQUIRED');
  });
  await expect(planner()).rejects.toThrow('ISOLATION_REQUIRED');
});
