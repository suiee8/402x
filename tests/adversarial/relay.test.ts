import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';

// Exercise the real relay connection callback without opening a socket.
function socket(remoteAddress?: string) {
  return Object.assign(new EventEmitter(), {
    remoteAddress,
    destroyed: false,
    destroy: vi.fn(),
    setTimeout: vi.fn(),
    pipe: vi.fn((next: unknown) => next),
  });
}
const stub = vi.hoisted(() => ({
  lookup: vi.fn(),
  connect: vi.fn(),
  listen: vi.fn(),
  accept: vi.fn<(incoming: ReturnType<typeof socket>) => Promise<void>>(),
}));
vi.mock('node:dns/promises', () => ({ lookup: stub.lookup }));
vi.mock('node:net', async (original) => ({
  ...(await original<typeof import('node:net')>()),
  connect: stub.connect,
  createServer: (receive: typeof stub.accept) => {
    stub.accept = receive;
    return { listen: stub.listen };
  },
}));
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  existsSync: () => false,
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('pins the first DNS result, checks the peer before piping, and rejects a rebound address', async () => {
  const proc = Object.create(process, {
    argv: { value: ['node', 'relay.js', 'rpc'] },
    once: { value: vi.fn() },
  });
  vi.stubGlobal('process', proc);
  await import('../../infra/containers/relay.js');
  expect(stub.listen).toHaveBeenCalledWith('/rpc/upstream.sock', expect.any(Function));
  stub.lookup
    .mockResolvedValueOnce([{ address: '1.1.1.1' }])
    .mockResolvedValueOnce([{ address: '127.0.0.1' }])
    .mockResolvedValueOnce([{ address: '1.1.1.1' }]);
  const changed = socket('127.0.0.1'),
    client = socket();
  stub.connect.mockReturnValueOnce(changed);
  await stub.accept(client);
  expect(stub.lookup).toHaveBeenCalledExactlyOnceWith('sepolia.base.org', {
    all: true,
    verbatim: true,
  });
  expect(stub.connect).toHaveBeenCalledExactlyOnceWith({ host: '1.1.1.1', port: 443 });
  changed.emit('connect');
  expect(changed.destroy).toHaveBeenCalledOnce();
  expect(client.pipe).not.toHaveBeenCalled();
  const rebound = socket();
  await stub.accept(rebound);
  expect(rebound.destroy).toHaveBeenCalledOnce();
  expect(stub.connect).toHaveBeenCalledOnce();
  const trusted = socket('1.1.1.1'),
    second = socket();
  stub.connect.mockReturnValueOnce(trusted);
  await stub.accept(second);
  trusted.emit('connect');
  expect(second.pipe).toHaveBeenCalledWith(trusted);
  expect(trusted.pipe).toHaveBeenCalledWith(second);
});
