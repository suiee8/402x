import { afterEach, expect, it, vi } from 'vitest';
import { warmModel } from '../../apps/planner/src/ollama.js';
import { MODEL, SMALL_MODEL } from '../../packages/config/index.js';

const digest = '65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b';
function mockOllama(hash: string, done: boolean, model: string = MODEL) {
  vi.stubEnv('OLLAMA_MODEL', model);
  const local = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ models: [{ name: model, digest: hash }] }))
    .mockResolvedValueOnce(Response.json({ model, done, done_reason: 'load' }));
  vi.stubGlobal('fetch', local);
  return local;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('loads only pinned weights with no operator data or tools', async () => {
  const local = mockOllama(digest, true);
  await expect(warmModel()).resolves.toEqual({ model: MODEL, ready: true });
  expect(local).toHaveBeenCalledTimes(2);
  expect(local.mock.calls[1]?.[0]).toBe('http://127.0.0.1:11434/api/chat');
  expect(JSON.parse(String(local.mock.calls[1]?.[1]?.body))).toEqual({
    model: MODEL,
    messages: [],
    stream: false,
    keep_alive: '5m',
    options: { num_ctx: 1024, num_thread: 2 },
  });
});
it('refuses a different model digest before loading', async () => {
  const local = mockOllama('a'.repeat(64), true);
  await expect(warmModel()).rejects.toThrow('MODEL_MISMATCH');
  expect(local).toHaveBeenCalledTimes(1);
});
it('rejects an incomplete load', async () => {
  mockOllama(digest, false);
  await expect(warmModel()).rejects.toThrow('MODEL_LOAD_FAILED');
});
it('rejects a digest from the other approved model', async () => {
  mockOllama(digest, true, SMALL_MODEL);
  await expect(warmModel()).rejects.toThrow('MODEL_MISMATCH');
});
it('does not contact a model outside the list', async () => {
  const local = mockOllama(digest, true, 'untrusted:latest');
  await expect(warmModel()).rejects.toThrow('UNAPPROVED_MODEL');
  expect(local).not.toHaveBeenCalled();
});
