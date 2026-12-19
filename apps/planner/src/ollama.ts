import { z } from 'zod';
import { MODEL, SMALL_MODEL, approvedModel } from '../../../packages/config/index.js';
import { check, parseJson } from '../../../packages/shared/index.js';
import { boundedBytes } from '../../../packages/network/index.js';

const digests = {
  [MODEL]: '65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b',
  [SMALL_MODEL]: 'a8b0c51577010a279d933d14c2a8ab4b268079d44c5c8830c0a93900f1827c67',
};
const models = z.object({
  models: z.array(z.object({ name: z.string(), digest: z.string() })).max(16),
});
const completion = z.object({
  done: z.literal(true),
  model: approvedModel,
  message: z.object({
    role: z.literal('assistant'),
    content: z.string().max(1024),
    tool_calls: z.array(z.never()).max(0).optional(),
  }),
});
async function request(path: '/api/tags' | '/api/chat', data?: unknown, timeout = 10000) {
  // Fixed private model loopback in a Docker network namespace with no interface to the host or internet.
  const r = await fetch('http://127.0.0.1:11434' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'Accept-Encoding': 'identity' },
    ...(data ? { body: JSON.stringify(data) } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  });
  check(
    r.status === 200 &&
      r.body &&
      r.headers.get('content-type')?.startsWith('application/json') &&
      !r.headers.has('content-encoding'),
    'MODEL_UNAVAILABLE',
  );
  const reader = r.body.getReader();
  async function* chunks() {
    try {
      for (let i = 0; i < 128; i++) {
        const part = await reader.read();
        if (part.done) return;
        yield Buffer.from(part.value);
      }
      throw new Error('MODEL_LIMIT');
    } finally {
      await reader.cancel();
    }
  }
  return parseJson(await boundedBytes(chunks(), 16384), 16384);
}
export async function localModel() {
  const selected = approvedModel.safeParse(process.env.OLLAMA_MODEL);
  check(selected.success, 'UNAPPROVED_MODEL');
  const model = selected.data;
  const tags = models.parse(await request('/api/tags'));
  const matching = tags.models.filter((m) => m.name === model);
  check(matching.length === 1 && matching[0]?.digest === digests[model], 'MODEL_MISMATCH');
  return model;
}
// An empty chat only loads the pinned weights. Do this before creating the timed payment task.
export async function warmModel() {
  const model = await localModel();
  const ready = await request(
    '/api/chat',
    {
      model,
      messages: [],
      stream: false,
      keep_alive: '5m',
      options: { num_ctx: 1024, num_thread: 2 },
    },
    300000,
  );
  check(
    z
      .object({ model: z.literal(model), done: z.literal(true), done_reason: z.literal('load') })
      .safeParse(ready).success,
    'MODEL_LOAD_FAILED',
  );
  return { model, ready: true };
}
export type Inference = (
  instructions: string,
  content: string,
  format: unknown,
) => Promise<unknown>;
export const infer: Inference = async (instructions, content, format) => {
  const model = await localModel();
  const response = completion.parse(
    await request(
      '/api/chat',
      {
        model,
        stream: false,
        format,
        keep_alive: '5m',
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content },
        ],
        options: { temperature: 0, seed: 31, num_ctx: 1024, num_predict: 128, num_thread: 2 },
      },
      60000,
    ),
  );
  check(response.model === model, 'MODEL_MISMATCH');
  return parseJson(response.message.content, 1024);
};
