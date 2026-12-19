import type { Policy } from '../config/index.js';
import { sha256, ENDPOINT, type Task } from '../shared/index.js';
export function approvalBinding(p: Policy, t: Task, challenge: string, expires: number) {
  return sha256(
    JSON.stringify([
      p.purchaseId,
      t.taskId,
      t.deadline,
      t.maxAtomic,
      ENDPOINT,
      challenge,
      p.buyer,
      p.recipient,
      p.price.toString(),
      p.network,
      p.digest,
      expires,
    ]),
  );
}
