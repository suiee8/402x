import { z } from 'zod';
import { check, nowSec, weather, taskSchema, hash32 } from '../../../packages/shared/index.js';
import { intent, validatedPlan } from './controller.js';
import { facts } from '../../planner/src/summarizer.js';

export type Tools = {
  plan: (request: string) => Promise<unknown>;
  execute: (params: ReturnType<typeof validatedPlan>) => Promise<unknown>;
  summarize: (record: z.infer<typeof weather>) => Promise<unknown>;
};
const outcome = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('DRY_RUN'),
    priceAtomic: z.literal('1000'),
    approvalRequired: z.boolean(),
  }),
  z.object({
    outcome: z.literal('APPROVAL_REQUIRED'),
    status: z.object({
      approval: z.object({ binding: z.string().regex(/^[0-9a-f]{64}$/), expires: z.number() }),
    }),
  }),
  z.object({
    outcome: z.enum(['CONFIRMED', 'CACHE_HIT']),
    data: weather,
    status: z.object({
      tx: hash32,
      remaining: z.string().regex(/^\d+$/),
      state: z.literal('COMPLETED'),
    }),
  }),
]);
export async function executeTask(request: string, tools: Tools, continuation?: unknown) {
  const initial = intent(request);
  const task = continuation === undefined ? initial : taskSchema.parse(continuation);
  check(task.maxAtomic === initial.maxAtomic, 'INTENT_CHANGED');
  const proposal =
    continuation === undefined
      ? await tools.plan(request)
      : { action: 'purchase_registered_resource', resourceId: task.resourceId };
  const input = validatedPlan(task, proposal);
  const result = outcome.parse(await tools.execute(input));
  if (result.outcome === 'APPROVAL_REQUIRED' || result.outcome === 'DRY_RUN') return result;
  // No further planner or payment call exists on this branch.
  check(nowSec() < task.deadline, 'TASK_EXPIRED');
  const summary = facts.parse(await tools.summarize(result.data));
  check(nowSec() < task.deadline, 'TASK_EXPIRED');
  check(
    summary.city === result.data.city &&
      summary.conditions === result.data.conditions &&
      summary.temperatureC === result.data.temperatureC &&
      summary.humidityPercent === result.data.humidityPercent,
    'INACCURATE_SUMMARY',
  );
  return {
    outcome: result.outcome,
    tx: result.status.tx,
    remaining: result.status.remaining,
    summary,
  };
}
