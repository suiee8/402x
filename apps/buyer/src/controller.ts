import { randomUUID } from 'node:crypto';
import {
  check,
  nowSec,
  taskSchema,
  RESOURCE_ID,
  planSchema,
  type Task,
} from '../../../packages/shared/index.js';
import { validTask } from '../../../packages/policy/index.js';

export const DEMO_TASK =
  'Get the Mumbai demonstration weather report. You may spend up to 0.001 test USDC.';
export function intent(request: string, now = nowSec()): Task {
  // Positive grammar, not extraction of the last number in an untrusted prompt.
  const match =
    /^Get the Mumbai demonstration weather report\. You may spend up to (0\.\d{1,6}) test USDC\.$/.exec(
      request,
    );
  check(match?.[1] && match[0] === request, 'INVALID_OPERATOR_TASK');
  const amount = BigInt(match[1].slice(2).padEnd(6, '0'));
  check(amount > 0n && amount <= 10000n, 'INVALID_TASK_CAP');
  return {
    taskId: randomUUID(),
    resourceId: RESOURCE_ID,
    maxAtomic: String(amount),
    deadline: now + 180,
  };
}
export function validatedPlan(task: unknown, plan: unknown, now = nowSec()) {
  const t = taskSchema.parse(task);
  validTask(t, now);
  const step = planSchema.parse(plan);
  check(
    step.action === 'purchase_registered_resource' && step.resourceId === t.resourceId,
    'PLAN_DECLINED',
  );
  return { task: t, plan: step };
}
