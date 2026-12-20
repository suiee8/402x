import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { check, parseJson, reason, requireIsolation } from '../../../packages/shared/index.js';
import { plan } from './planner.js';
import { summarize } from './summarizer.js';
import { infer, localModel, warmModel } from './ollama.js';

export async function main() {
  requireIsolation();
  return runPlanner(process.argv[2], () => readFileSync(0, 'utf8'));
}
export async function runPlanner(command: string | undefined, read: () => string) {
  if (command === 'model') return { model: await localModel() };
  if (command === 'warm') return warmModel();
  const input = parseJson(read(), 2048);
  if (command === 'plan') return await plan(z.string().max(256).parse(input), infer);
  check(command === 'summarize', 'INVALID_OPERATION');
  return await summarize(input, infer);
}
if (import.meta.main)
  main()
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((e) => {
      const code = e instanceof Error && e.name === 'TimeoutError' ? 'MODEL_TIMEOUT' : reason(e);
      process.stderr.write('ALERT ' + code + '\n');
      process.exitCode = 1;
    });
