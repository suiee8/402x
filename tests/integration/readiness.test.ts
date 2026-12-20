import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { config } from '../../packages/config/index.js';
import { loadWallet } from '../../apps/payment-service/src/signer.js';
import { env } from '../fixtures/data.js';
import { gates, locked } from '../../scripts/readiness.js';
import { simulateProductionAdapter } from '../fixtures/production-facilitator.js';
it('rejects single switches and combined mainnet settings before opening any test key', () => {
  expect(locked()).toBe(true);
  const sign = vi.fn(loadWallet);
  expect(() =>
    sign(
      config({
        ...env,
        ENABLE_MAINNET: 'true',
        CHAIN_ID: '8453',
        NETWORK: 'eip155:8453',
        ENABLE_LIVE_TESTNET_TESTS: 'true',
      }),
    ),
  ).toThrow();
  expect(sign).not.toHaveBeenCalled();
});
it('reports every item, ignores stale reviews and refuses self-approved checkboxes', () => {
  const text = readFileSync('docs/MAINNET_CHECKLIST.md', 'utf8');
  const commit = '0'.repeat(40),
    list = gates(text, commit, { commit, items: [] }, []);
  expect(list).toHaveLength(17);
  expect(list.filter((g) => g.item?.includes('RELEASED_UNSETTLED'))).toHaveLength(1);
  expect(list.every((row) => row.status === 'BLOCKED')).toBe(true);
  const gate = list[0]?.id ?? '';
  const data = {
    commit,
    items: [{ gate, date: '2026-12-20', reviewer: 'fixture', decision: 'PASS' }],
  };
  expect(gates(text, commit, data, [gate])[0]?.status).toBe('PASS');
  expect(gates(text, commit, data, [])[0]?.status).toBe('BLOCKED');
  expect(gates(text, '1'.repeat(40), data, [gate])[0]?.status).toBe('BLOCKED');
  expect(gates(text.replace('[ ]', '[x]'), commit, data, [])[0]?.status).toBe('FAIL');
});
it('uses only an offline facilitator port and stops on ambiguity before mock settlement', async () => {
  const terms = { x402Version: 2, network: 'eip155:8453', scheme: 'exact' };
  const example = { ...terms, synthetic: true };
  const port = {
    kind: 'offline-fixture' as const,
    getSupported: async () => ({ kinds: [terms] }),
    verify: vi.fn(async (): Promise<unknown> => ({ isValid: true })),
    settle: vi.fn(async () => ({ success: true, network: terms.network, synthetic: true })),
  };
  const factory = () => port;
  await expect(
    simulateProductionAdapter(factory, { ...example, signature: 'forbidden' }),
  ).rejects.toThrow();
  port.verify.mockResolvedValueOnce({ isValid: true, error: 'ambiguous' });
  await expect(simulateProductionAdapter(factory, example)).rejects.toThrow();
  expect(port.settle).not.toHaveBeenCalled();
  await expect(simulateProductionAdapter(factory, example)).resolves.toMatchObject({
    success: true,
  });
  expect(port.settle).toHaveBeenCalledOnce();
  expect(port.settle).toHaveBeenCalledWith(example, {
    scheme: 'exact',
    network: terms.network,
    synthetic: true,
  });
  expect(port.verify).toHaveBeenLastCalledWith(...(port.settle.mock.calls[0] ?? []));
});
