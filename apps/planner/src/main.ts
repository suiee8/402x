import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { check, parseJson, reason } from '../../../packages/shared/index.js';
import { plan } from './planner.js';
import { summarize } from './summarizer.js';
import { infer, localModel, warmModel } from './ollama.js';

async function main() {
  check(
    process.getuid?.() === 65532 && Object.keys(networkInterfaces()).every((i) => i === 'lo'),
    'ISOLATION_REQUIRED',
  );
  const command = process.argv[2];
  if (command === 'model') return { model: await localModel() };
  if (command === 'warm') return warmModel();
  const input = parseJson(readFileSync(0, 'utf8'), 2048);
  if (command === 'plan') return await plan(z.string().max(256).parse(input), infer);
  check(command === 'summarize', 'INVALID_OPERATION');
  return await summarize(input, infer);
}
main()
  .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
  .catch((e) => {
    const code = e instanceof Error && e.name === 'TimeoutError' ? 'MODEL_TIMEOUT' : reason(e);
    process.stderr.write('ALERT ' + code + '\n');
    process.exitCode = 1;
  });
