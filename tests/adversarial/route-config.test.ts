import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('../../packages/config/index.js');
  vi.resetModules();
});

it.each([
  'http://sepolia.base.org',
  'https://name@sepolia.base.org',
  'https://:password@sepolia.base.org',
  'https://sepolia.base.org?query=1',
  'https://sepolia.base.org#fragment',
  'https://sepolia.base.org:8443',
])('rejects an unsafe RPC URL even when pinned by configuration %#', async (rpc) => {
  vi.doMock('../../packages/config/index.js', async (original) => ({
    ...(await original<typeof import('../../packages/config/index.js')>()),
    RPC: rpc,
  }));
  const { destination, ROUTES } = await import('../../packages/network/index.js');
  expect(ROUTES.rpc).toBe(rpc + '/');
  expect(() => destination(ROUTES.rpc, 'rpc')).toThrow('INVALID_URL');
});
