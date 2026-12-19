import {check, type Task, RESOURCE_ID} from '../shared/index.js';
import type {Policy} from '../config/index.js';

export function validTask(task:Task, now:number){
 check(task.resourceId===RESOURCE_ID,'RESOURCE_DENIED');
 check(task.deadline>now && task.deadline<=now+180,'TASK_EXPIRED');
}
export function evaluate(policy:Policy, task:Task, exposure:bigint, balance:bigint, amount:bigint, now:number){
 validTask(task,now);
 check(exposure>=0n && balance>=0n && amount>0n,'INVALID_AMOUNT');
 check(amount<=policy.request,'REQUEST_CAP');
 check(amount<=BigInt(task.maxAtomic),'TASK_CAP');
 check(amount<=policy.price && amount===policy.price,'PRICE_MISMATCH');
 check(exposure+amount<=policy.day,'DAILY_CAP');
 check(balance>=amount,'INSUFFICIENT_BALANCE');
 return {approvalRequired:amount>policy.threshold, amount};
}
