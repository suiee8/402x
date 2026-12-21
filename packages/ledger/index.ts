import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import type { Policy } from '../config/index.js';
import { evaluate, validTask } from '../policy/index.js';
import {
  check,
  GuardError,
  hash32,
  ID,
  nowSec,
  parseJson,
  sha256,
  taskSchema,
  weather,
  type Clock,
  type Task,
  type Weather,
} from '../shared/index.js';
import { append, exposure, utcDay, verifyAccounting, verifyAudit } from '../audit/index.js';
import { approvalBinding } from '../approvals/index.js';

const graph = {
  CREATED: ['CHALLENGE_VALIDATED', 'DENIED'],
  CHALLENGE_VALIDATED: ['APPROVAL_PENDING', 'APPROVED'],
  APPROVAL_PENDING: ['APPROVED', 'EXPIRED', 'CANCELLED'],
  APPROVED: ['RESERVED', 'CANCELLED', 'EXPIRED'],
  RESERVED: ['SIGNING', 'FAILED_BEFORE_SIGNING', 'CANCELLED'],
  SIGNING: ['SIGNED', 'SETTLEMENT_UNKNOWN', 'RECONCILIATION_REQUIRED'],
  SIGNED: ['SUBMITTING', 'SETTLEMENT_UNKNOWN', 'RECONCILIATION_REQUIRED'],
  SUBMITTING: ['SETTLEMENT_PENDING', 'SETTLEMENT_UNKNOWN', 'RECONCILIATION_REQUIRED'],
  SETTLEMENT_PENDING: ['SETTLED', 'SETTLEMENT_UNKNOWN', 'RECONCILIATION_REQUIRED'],
  SETTLEMENT_UNKNOWN: ['RECONCILIATION_REQUIRED', 'SETTLED'],
  RECONCILIATION_REQUIRED: ['SETTLED'],
  SETTLED: ['DELIVERY_VALIDATED', 'PAID_DELIVERY_FAILED'],
  DELIVERY_VALIDATED: ['COMPLETED'],
  COMPLETED: [],
  PAID_DELIVERY_FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
  DENIED: [],
  FAILED_BEFORE_SIGNING: [],
  RELEASED_UNSETTLED: [],
} as const;
export type State = keyof typeof graph;
export function allowedTransition(from: State, to: State) {
  if (to === 'RELEASED_UNSETTLED')
    return [
      'SIGNING',
      'SIGNED',
      'SUBMITTING',
      'SETTLEMENT_PENDING',
      'SETTLEMENT_UNKNOWN',
      'RECONCILIATION_REQUIRED',
    ].includes(from);
  const next: readonly State[] = graph[from];
  return next.includes(to);
}
function isState(s: unknown): s is State {
  return typeof s === 'string' && Object.hasOwn(graph, s);
}
export class Ledger {
  private readonly db: DatabaseSync;
  private degraded: string | undefined;
  private readonly p: Policy;
  private readonly time: Clock;
  constructor(
    file: string,
    policy: Policy,
    clock: Clock = nowSec,
    create = false,
    readOnly = false,
  ) {
    this.p = policy;
    this.time = clock;
    const fresh = file === ':memory:' || !existsSync(file);
    check(!fresh || create || file === ':memory:', 'LEDGER_UNINITIALIZED');
    check(!readOnly || !fresh, 'LEDGER_UNINITIALIZED');
    this.db = new DatabaseSync(file, { allowExtension: false, readOnly });
    if (readOnly) this.degraded = 'LEDGER_READ_ONLY';
    try {
      this.db.exec(
        readOnly
          ? 'PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000;'
          : 'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;',
      );
      if (fresh) {
        this.transaction(() => {
          this.db.exec(readFileSync('migrations/001-buyer.sql', 'utf8'));
          this.writeOne(
            'INSERT INTO control(id,buyer,seller,lastTime,version) VALUES(1,?,?,?,1)',
            policy.buyer,
            policy.recipient,
            this.time(),
          );
          append(this.db, policy, this.time(), 'INITIALIZED');
        }, 'initialize');
      }

      this.integrity();
    } catch (e) {
      this.db.close();
      throw e;
    }
  }
  close() {
    this.db.close();
  }
  private writeOne(sql: string, ...values: SQLInputValue[]) {
    check(this.db.prepare(sql).run(...values).changes === 1, 'LEDGER_CORRUPT');
  }
  auditAt(events: number) {
    return this.transaction(() => {
      const verified = this.integrity();
      if (events > verified.events) return undefined;
      const hash = this.db.prepare('SELECT hash FROM audit WHERE seq=?').get(events)?.hash;
      return typeof hash === 'string' ? hash : undefined;
    }, 'read');
  }
  private transaction<T>(fn: () => T, mode: 'write' | 'read' | 'initialize' = 'write'): T {
    if (mode === 'read' && this.db.isTransaction) return fn();
    check(!this.db.isTransaction, 'NESTED_WRITE');
    if (mode !== 'read' && this.degraded) throw new GuardError(this.degraded);
    try {
      this.db.exec(mode === 'read' ? 'BEGIN' : 'BEGIN IMMEDIATE');
      if (mode === 'write') verifyAccounting(this.db);
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      // SQLITE_FULL can roll back automatically. Never replace the original failure.
      if (
        !(e instanceof GuardError) ||
        ['AUDIT_INTEGRITY', 'ACCOUNTING_MISMATCH', 'LEDGER_CORRUPT', 'CLOCK_ROLLBACK'].includes(
          e.code,
        )
      )
        this.degraded = e instanceof GuardError ? e.code : 'LEDGER_READ_ONLY';
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private control() {
    const c = this.db.prepare('SELECT * FROM control WHERE id=1').get();
    check(
      c?.version === 1 && c.buyer === this.p.buyer && c.seller === this.p.recipient,
      'LEDGER_BINDING',
    );
    return c;
  }
  integrity() {
    return this.transaction(() => {
      check(
        this.db.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok' &&
          !this.db.prepare('PRAGMA foreign_key_check').get(),
        'LEDGER_CORRUPT',
      );
      this.control();
      const audit = verifyAudit(this.db);
      verifyAccounting(this.db);
      return audit;
    }, 'read');
  }
  private checkOpen() {
    const c = this.control(),
      now = this.time();
    check(c.halted === 0, 'HALTED');
    check(typeof c.lastTime === 'number' && now >= c.lastTime, 'CLOCK_ROLLBACK');
    this.persistTime(now);
    return now;
  }
  private persistTime(now: number) {
    const write = this.db.prepare('UPDATE control SET lastTime=? WHERE id=1').run(now);
    check(write.changes === 1 && this.control().lastTime === now, 'LEDGER_CORRUPT');
  }
  private row() {
    return this.db.prepare('SELECT * FROM purchases WHERE id=?').get(this.p.purchaseId);
  }
  state(): State | null {
    const r = this.row();
    if (!r) return this.lastRelease() ? 'RELEASED_UNSETTLED' : null;
    check(isState(r.state), 'CORRUPT_STATE');
    return r.state;
  }
  private task() {
    const raw = this.row()?.task;
    check(typeof raw === 'string', 'TASK_MISSING');
    return taskSchema.parse(parseJson(raw));
  }
  private transition(to: State, tx: string | null = null) {
    const state = this.state();
    check(state && allowedTransition(state, to), 'INVALID_TRANSITION');
    const r = this.db
      .prepare('UPDATE purchases SET state=?,updated=? WHERE id=? AND state=?')
      .run(to, this.time(), this.p.purchaseId, state);
    check(r.changes === 1, 'TRANSITION_CONFLICT');
    append(this.db, this.p, this.time(), to, this.task().taskId, tx);
  }
  record(event: string, t?: Task) {
    this.transaction(() => append(this.db, this.p, this.time(), event, t?.taskId ?? null));
  }
  log() {
    this.integrity();
    return this.db
      .prepare('SELECT body FROM audit ORDER BY seq')
      .all()
      .map((e) => parseJson(String(e.body)));
  }
  alerts() {
    this.integrity();
    // The audit table holds both normal transitions and sanitized denial codes.
    return this.db
      .prepare(
        `
      SELECT json_extract(body,'$.time') AS time, json_extract(body,'$.event') AS event,
        json_extract(body,'$.purchaseId') AS purchaseId
      FROM audit WHERE json_extract(body,'$.event') NOT IN (
        'INITIALIZED','DISCOVERY','UNPAID_REQUEST','DRY_RUN','CREATED','CHALLENGE_VALIDATED','APPROVAL_PENDING',
        'APPROVED','RESERVED','SIGNING','SIGNED','SUBMITTING','SETTLEMENT_PENDING','SETTLED',
        'DELIVERY_VALIDATED','COMPLETED','CACHE_HIT','OPERATOR_RESUME'
      ) OR json_extract(body,'$.remainingAtomic') = '0'
      ORDER BY seq DESC LIMIT 100`,
      )
      .all();
  }
  dashboard() {
    return this.transaction(
      () => ({
        ...this.status(),
        policy: this.p.digest,
        audit: this.integrity(),
        alerts: this.alerts(),
        budgetAtomic: this.p.day.toString(),
        mainnet: false,
      }),
      'read',
    );
  }
  status() {
    return this.transaction(() => this.statusSnapshot(), 'read');
  }
  private statusSnapshot() {
    const now = this.time();
    const p = this.p,
      spent = exposure(this.db, now);
    const r = this.db
      .prepare('SELECT tx,settledDay FROM reservations WHERE id=?')
      .get(p.purchaseId);
    return {
      halted: this.control().halted === 1,
      state: this.state(),
      purchaseId: p.purchaseId,
      tx: r?.tx ?? null,
      exposure: spent.toString(),
      remaining: (p.day - spent).toString(),
      day: utcDay(now),
      unresolved: !!r && !r.settledDay,
      approval: this.pending(),
    };
  }
  private setHalted(value: 0 | 1) {
    const write = this.db.prepare('UPDATE control SET halted=? WHERE id=1').run(value);
    check(write.changes === 1 && this.control().halted === value, 'LEDGER_CORRUPT');
  }
  stop() {
    const cancelled = this.transaction(() => {
      this.setHalted(1);
      // Keep the halt if cleanup fails partway through. Never commit partial
      // cleanup or continue after SQLite has rolled back the outer transaction.
      this.db.exec('SAVEPOINT cancel_unsigned');
      let ok = false;
      try {
        this.cancelUnsigned();
        ok = true;
      } catch (error) {
        if (!this.db.isTransaction) throw error;
        this.db.exec('ROLLBACK TO cancel_unsigned');
      }
      this.db.exec('RELEASE cancel_unsigned');
      append(this.db, this.p, this.time(), 'EMERGENCY_STOP');
      return ok;
    });
    if (!cancelled) {
      this.degraded = 'LEDGER_CORRUPT';
      throw new GuardError('LEDGER_CORRUPT');
    }
  }
  resume() {
    this.transaction(() => {
      // The halt is shared by all purchases, even when the operator's
      // selected purchase has no outstanding work.
      check(
        !this.db.prepare('SELECT 1 FROM reservations WHERE settledDay IS NULL LIMIT 1').get() &&
          (this.control().halted === 0 ||
            !this.db
              .prepare(
                "SELECT 1 FROM purchases WHERE state IN ('APPROVAL_PENDING','APPROVED') LIMIT 1",
              )
              .get()),
        'RECONCILIATION_REQUIRED',
      );
      this.setHalted(0);
      this.checkOpen();
      append(this.db, this.p, this.time(), 'OPERATOR_RESUME');
    });
  }
  private cancelUnsigned() {
    const s = this.state();
    if (s !== 'APPROVAL_PENDING' && s !== 'APPROVED' && s !== 'RESERVED') return;
    // A reservation already consumed its approval, if one was required.
    const sql =
      s === 'RESERVED'
        ? 'DELETE FROM reservations WHERE id=? AND tx IS NULL'
        : 'UPDATE approvals SET consumed=1 WHERE id=? AND consumed=0';
    this.writeOne(sql, this.p.purchaseId);
    this.transition('CANCELLED');
  }
  cancel() {
    this.transaction(() => {
      const s = this.state();
      check(s === 'APPROVAL_PENDING' || s === 'APPROVED' || s === 'RESERVED', 'CANNOT_CANCEL');
      this.cancelUnsigned();
    });
  }
  cached() {
    if (this.state() !== 'COMPLETED') return null;
    const r = this.db
      .prepare('SELECT body,digest FROM deliveries WHERE id=?')
      .get(this.p.purchaseId);
    check(typeof r?.body === 'string' && r.digest === sha256(r.body), 'DELIVERY_INTEGRITY');
    return weather.parse(parseJson(r.body));
  }
  start(task: Task, cacheOnly = false, scenario?: string) {
    return this.transaction(() => {
      const now = this.checkOpen(),
        p = this.p;
      validTask(task, now);
      const state = this.state();
      if (state === 'COMPLETED') {
        const data = this.cached();
        append(this.db, p, now, 'CACHE_HIT', task.taskId);
        return data;
      }
      check(!cacheOnly, 'CACHE_UNAVAILABLE');
      if (state === 'APPROVAL_PENDING' || state === 'APPROVED') {
        const a = this.approvalRecord();
        if (a && now >= a.expires) this.transition('EXPIRED');
        else {
          check(state === 'APPROVED' && task.taskId === this.task().taskId, 'APPROVAL_REQUIRED');
          check(p.mode === 'testnet', 'APPROVAL_MODE_MISMATCH');
          const row = this.row();
          check(row?.policy === p.digest && row.task === JSON.stringify(task), 'INTENT_CHANGED');
          const first = this.db
            .prepare(
              "SELECT json_extract(body,'$.scenario') AS scenario FROM audit WHERE json_extract(body,'$.event')='DISCOVERY' AND json_extract(body,'$.taskId')=? ORDER BY seq LIMIT 1",
            )
            .get(task.taskId);
          check((first?.scenario ?? undefined) === scenario, 'SCENARIO_CHANGED');
        }
      } else
        check(
          !state ||
            [
              'RELEASED_UNSETTLED',
              'EXPIRED',
              'CANCELLED',
              'DENIED',
              'FAILED_BEFORE_SIGNING',
            ].includes(state),
          'DUPLICATE_PURCHASE',
        );
      const count = this.db.prepare('SELECT count(*) n FROM attempts WHERE ts>?').get(now - 60);
      check(typeof count?.n === 'number' && count.n < 5, 'RATE_LIMIT');
      this.writeOne('INSERT INTO attempts(ts,purchase) VALUES(?,?)', now, p.purchaseId);
      append(
        this.db,
        p,
        now,
        'DISCOVERY',
        task.taskId,
        null,
        undefined,
        undefined,
        undefined,
        scenario,
      );
      return null;
    });
  }
  private checkDiscovery(task: Task) {
    check(
      !this.db
        .prepare(
          "SELECT 1 FROM audit WHERE json_extract(body,'$.event')='RELEASED_UNSETTLED' AND json_extract(body,'$.taskId')=?",
        )
        .get(task.taskId),
      'ATTEMPT_RETIRED',
    );
    // A stop and a subsequent resume may both happen during a single network
    // read. The current halt flag alone cannot distinguish that stale task.
    const interrupted = this.db
      .prepare(
        `
        SELECT 1 FROM audit WHERE seq > (
          SELECT min(seq) FROM audit WHERE json_extract(body,'$.taskId') = ?
            AND json_extract(body,'$.event') = 'DISCOVERY'
        ) AND json_extract(body,'$.event') IN ('EMERGENCY_STOP','CANCELLED')
        LIMIT 1
      `,
      )
      .get(task.taskId);
    check(!interrupted, 'TASK_INTERRUPTED');
  }
  claimUnpaidAttempt(task: Task) {
    this.transaction(() => {
      const now = this.checkOpen();
      validTask(task, now);
      this.checkDiscovery(task);
      // Persist the claim before I/O. Retries and approval continuations share
      // the two attempts across restarts and concurrent workers.
      const row = this.db
        .prepare(
          `
        SELECT count(*) AS n FROM audit
        WHERE json_extract(body,'$.taskId') = ? AND json_extract(body,'$.event') = 'UNPAID_REQUEST'
      `,
        )
        .get(task.taskId);
      check(typeof row?.n === 'number' && row.n < 2, 'UNPAID_ATTEMPT_LIMIT');
      append(this.db, this.p, now, 'UNPAID_REQUEST', task.taskId);
    });
  }
  private approvalRecord() {
    const a = this.db
      .prepare('SELECT * FROM approvals WHERE id=? AND consumed=0')
      .get(this.p.purchaseId);
    if (!a) return null;
    return {
      binding: ID.parse(a.binding),
      expires: Number(a.expires),
      authorized: a.authorized === 1,
      task: this.task(),
    };
  }
  pending() {
    // The CLI uses this task for continuation. A stored grant can outlive its
    // deadline before the next discovery persists the EXPIRED transition.
    const a = this.approvalRecord();
    if (!a || this.time() >= a.expires) return null;
    const state = this.state();
    return state === 'APPROVAL_PENDING' || state === 'APPROVED' ? a : null;
  }
  private grantable(binding: string) {
    const a = this.approvalRecord();
    const r = this.row();
    check(
      a && !a.authorized && binding === a.binding && this.state() === 'APPROVAL_PENDING',
      'INVALID_APPROVAL',
    );
    return { a, r };
  }
  replayCheck(binding: string) {
    return this.transaction(() => {
      const active = this.pending();
      check(
        active?.authorized && active.binding === binding && this.state() === 'APPROVED',
        'APPROVAL_REQUIRED',
      );
      try {
        this.grantable(binding);
      } catch (error) {
        if (error instanceof GuardError && error.code === 'INVALID_APPROVAL')
          return { outcome: 'REPLAY_REJECTED', audit: this.integrity() };
        throw error;
      }
      throw new GuardError('REPLAY_ACCEPTED');
    }, 'read');
  }
  approve(binding: string) {
    this.transaction(() => {
      const now = this.checkOpen(),
        { a, r } = this.grantable(binding);
      check(now < a.expires, 'APPROVAL_EXPIRED');
      check(
        typeof r?.challenge === 'string' &&
          approvalBinding(this.p, a.task, r.challenge, a.expires) === binding,
        'APPROVAL_MISMATCH',
      );
      const grant = this.db
        .prepare(
          'UPDATE approvals SET authorized=1 WHERE id=? AND binding=? AND authorized=0 AND consumed=0',
        )
        .run(this.p.purchaseId, binding);
      check(grant.changes === 1, 'INVALID_APPROVAL');
      this.transition('APPROVED');
    });
  }
  reserve(task: Task, challenge: string, amount: bigint, balance: bigint) {
    return this.transaction(() => {
      const now = this.checkOpen(),
        p = this.p,
        id = p.purchaseId;
      check(p.mode === 'testnet', 'DRY_RUN');
      this.checkDiscovery(task);
      ID.parse(challenge);
      const decision = evaluate(p, task, exposure(this.db, now), balance, amount, now);
      const prior = this.state();
      if (
        prior &&
        ![
          'RELEASED_UNSETTLED',
          'APPROVED',
          'EXPIRED',
          'CANCELLED',
          'DENIED',
          'FAILED_BEFORE_SIGNING',
        ].includes(prior)
      )
        throw new GuardError('DUPLICATE_PURCHASE');
      check(
        !this.db.prepare('SELECT id FROM reservations WHERE settledDay IS NULL').get(),
        'ACTIVE_RESERVATION',
      );
      if (prior !== 'APPROVED') {
        if (prior) {
          this.db.prepare('DELETE FROM approvals WHERE id=?').run(id);
          this.db
            .prepare(
              'DELETE FROM purchases WHERE id=? AND NOT EXISTS (SELECT 1 FROM authorizations WHERE id=?)',
            )
            .run(id, id);
        }
        this.writeOne(
          "INSERT INTO purchases VALUES(?,?,?,?,?,'CREATED',?,?)",
          id,
          JSON.stringify(task),
          p.digest,
          challenge,
          amount,
          now,
          now,
        );
        append(this.db, p, now, 'CREATED', task.taskId, null, undefined, this.lastRelease());
        this.transition('CHALLENGE_VALIDATED');
        if (decision.approvalRequired) {
          const expires = Math.min(now + 90, task.deadline);
          this.writeOne(
            'INSERT INTO approvals(id,binding,expires) VALUES(?,?,?)',
            id,
            approvalBinding(p, task, challenge, expires),
            expires,
          );
          this.transition('APPROVAL_PENDING');
          return false;
        }
        this.transition('APPROVED');
      }
      const row = this.row();
      check(
        row?.policy === p.digest &&
          row.challenge === challenge &&
          row.task === JSON.stringify(task),
        'QUOTE_CHANGED',
      );
      if (decision.approvalRequired) {
        const a = this.pending();
        check(
          a?.authorized &&
            a.expires > now &&
            a.binding === approvalBinding(p, task, challenge, a.expires),
          'INVALID_APPROVAL',
        );
        const consumed = this.db
          .prepare(
            'UPDATE approvals SET consumed=1 WHERE id=? AND binding=? AND authorized=1 AND consumed=0',
          )
          .run(id, a.binding);
        check(consumed.changes === 1, 'INVALID_APPROVAL');
      }
      this.writeOne(
        'INSERT INTO reservations(id,amount,reservedAt) VALUES(?,?,?)',
        id,
        amount,
        now,
      );
      this.transition('RESERVED');
      return true;
    });
  }
  private recheck(t: Task) {
    const now = this.checkOpen(),
      p = this.p,
      r = this.row();
    validTask(t, now);
    check(
      p.mode === 'testnet' && r?.policy === p.digest && JSON.stringify(t) === r.task,
      'INTENT_CHANGED',
    );
    const reservation = this.db
      .prepare('SELECT * FROM reservations WHERE id=? AND settledDay IS NULL')
      .get(p.purchaseId);
    check(
      typeof reservation?.amount === 'number' &&
        BigInt(reservation.amount) === p.price &&
        exposure(this.db, now) <= p.day,
      'RESERVATION_LOST',
    );
    if (p.price > p.threshold) {
      const a = this.db.prepare('SELECT * FROM approvals WHERE id=?').get(p.purchaseId);
      check(a?.authorized === 1 && a.consumed === 1 && Number(a.expires) > now, 'APPROVAL_EXPIRED');
    }
    return now;
  }
  beginSigning(t: Task, nonce: string, expiry: number, startBlock: bigint) {
    this.transaction(() => {
      const now = this.recheck(t);
      check(
        !this.db
          .prepare("SELECT 1 FROM audit WHERE json_extract(body,'$.release.nonce')=?")
          .get(nonce.toLowerCase()),
        'NONCE_RETIRED',
      );
      check(expiry > now + 6 && expiry <= now + 60 && startBlock >= 0n, 'INVALID_EXPIRY');
      this.writeOne(
        'INSERT INTO authorizations(nonce,id,expiry,startBlock) VALUES(?,?,?,?)',
        hash32.parse(nonce).toLowerCase(),
        this.p.purchaseId,
        expiry,
        String(startBlock),
      );
      this.transition('SIGNING');
    });
  }
  private lastRelease() {
    const row = this.db
      .prepare(
        "SELECT hash FROM audit WHERE json_extract(body,'$.event')='RELEASED_UNSETTLED' AND json_extract(body,'$.purchaseId')=? ORDER BY seq DESC LIMIT 1",
      )
      .get(this.p.purchaseId);
    return typeof row?.hash === 'string' ? row.hash : undefined;
  }
  releasedApproval() {
    const last = this.lastRelease();
    check(last && this.state() === 'RELEASED_UNSETTLED', 'STALE_RELEASE');
    const row = this.db
      .prepare("SELECT json_extract(body,'$.release.approval') AS approval FROM audit WHERE hash=?")
      .get(last);
    return ID.parse(row?.approval);
  }
  claimRelease(nonce: string, head: string) {
    return this.transaction(() => {
      const now = this.time(),
        s = this.state();
      check(
        s &&
          allowedTransition(s, 'RELEASED_UNSETTLED') &&
          this.authorization().nonce === nonce &&
          this.integrity().head === head,
        'STALE_RELEASE',
      );
      const last = this.control().lastTime;
      check(typeof last === 'number' && now >= last, 'CLOCK_ROLLBACK');
      const recent = this.db
        .prepare(
          "SELECT count(*) n FROM audit WHERE json_extract(body,'$.event')='RELEASE_CHECK' AND unixepoch(json_extract(body,'$.time'))>?",
        )
        .get(now - 60);
      check(recent?.n === 0, 'RELEASE_RATE_LIMIT');
      this.persistTime(now);
      append(this.db, this.p, now, 'RELEASE_CHECK', this.task().taskId);
      return { head: this.integrity().head, approvedHead: head };
    });
  }
  cancellationClaim(nonce: string) {
    return this.transaction(() => {
      this.integrity();
      const row = this.db
        .prepare(
          "SELECT json_extract(body,'$.cancellation') AS data FROM audit WHERE json_extract(body,'$.cancellation.nonce')=? AND json_extract(body,'$.purchaseId')=? ORDER BY seq DESC LIMIT 1",
        )
        .get(nonce, this.p.purchaseId);
      if (!row) return null;
      const data = JSON.parse(String(row.data)) as Record<string, unknown>;
      return {
        nonce,
        operator: ID.parse(data.operator),
        approval: ID.parse(data.approval),
        approvedHead: ID.parse(data.approvedHead),
        tx: hash32.optional().parse(data.tx),
      };
    }, 'read');
  }
  checkCancellation(nonce: string, head: string) {
    const a = this.authorization(),
      now = this.time(),
      last = this.control().lastTime;
    check(
      this.p.mode === 'testnet' &&
        this.p.liveOptIn &&
        this.row()?.policy === this.p.digest &&
        this.control().halted === 1 &&
        this.state() === 'SIGNED' &&
        !a.sent &&
        !a.hint &&
        a.nonce === nonce &&
        typeof last === 'number' &&
        now >= last &&
        now + 6 < a.expiry &&
        this.integrity().head === head,
      'CANCELLATION_UNAVAILABLE',
    );
  }
  claimCancellation(nonce: string, approvedHead: string, operator: string, approval: string) {
    return this.transaction(() => {
      this.checkCancellation(nonce, approvedHead);
      check(!this.cancellationClaim(nonce), 'CANCELLATION_CLAIMED');
      this.persistTime(this.time());
      append(
        this.db,
        this.p,
        this.time(),
        'CANCELLATION_CLAIMED',
        this.task().taskId,
        null,
        undefined,
        undefined,
        { nonce, approvedHead, operator: ID.parse(operator), approval: ID.parse(approval) },
      );
      return this.integrity().head;
    });
  }
  commitCancellation(nonce: string, head: string, tx: string) {
    return this.transaction(() => {
      this.checkCancellation(nonce, head);
      const claim = this.cancellationClaim(nonce);
      check(claim && !claim.tx && BigInt(hash32.parse(tx)) !== 0n, 'CANCELLATION_CLAIMED');
      append(
        this.db,
        this.p,
        this.time(),
        'CANCELLATION_SUBMITTING',
        this.task().taskId,
        null,
        undefined,
        undefined,
        { ...claim, tx },
      );
      return this.integrity().head;
    });
  }
  releaseCancelled(
    nonce: string,
    head: string,
    proof: { tx: string; number: bigint; hash: string; timestamp: bigint },
  ) {
    return this.transaction(() => {
      const c = this.cancellationClaim(nonce),
        a = this.authorization(),
        prior = this.state();
      check(
        c?.tx &&
          c.tx === proof.tx &&
          this.integrity().head === head &&
          this.control().halted === 1 &&
          (prior === 'SIGNED' || prior === 'RECONCILIATION_REQUIRED') &&
          a.nonce === nonce &&
          !a.sent &&
          !a.hint &&
          proof.number >= a.startBlock &&
          proof.timestamp > 0n &&
          proof.timestamp <= BigInt(this.time() + 30) &&
          BigInt(hash32.parse(proof.hash)) !== 0n,
        'CANCELLATION_PROOF_CHANGED',
      );
      return this.retire(
        this.p.purchaseId,
        nonce,
        c.operator,
        proof,
        c,
        c.approval,
        prior,
        a,
        proof.tx,
      );
    });
  }
  releaseExpired(
    id: string,
    nonce: string,
    operator: string,
    proof: { used: boolean; number: bigint; hash: string; timestamp: bigint },
    claim: { head: string; approvedHead: string },
    approval: string,
  ) {
    return this.transaction(() => {
      check(id === this.p.purchaseId && ID.safeParse(operator).success, 'INVALID_RELEASE');
      const prior = this.state();
      if (prior === 'RELEASED_UNSETTLED') return false;
      const latest = this.db
        .prepare(
          "SELECT hash, prev, json_extract(body,'$.event') AS event FROM audit ORDER BY seq DESC LIMIT 1",
        )
        .get();
      check(
        latest?.hash === claim.head &&
          latest.prev === claim.approvedHead &&
          latest.event === 'RELEASE_CHECK',
        'STALE_RELEASE',
      );
      check(prior && allowedTransition(prior, 'RELEASED_UNSETTLED'), 'INVALID_TRANSITION');
      const a = this.authorization();
      check(
        a.nonce === nonce &&
          proof.used === false &&
          proof.number >= a.startBlock &&
          proof.timestamp > BigInt(a.expiry) + 120n &&
          BigInt(hash32.parse(proof.hash)) > 0n,
        'RELEASE_PROOF_CHANGED',
      );
      return this.retire(id, nonce, operator, proof, claim, approval, prior, a);
    });
  }
  private retire(
    id: string,
    nonce: string,
    operator: string,
    proof: { number: bigint; hash: string; timestamp: bigint },
    claim: { approvedHead: string },
    approval: string,
    prior: State,
    a: ReturnType<Ledger['authorization']>,
    cancellationTx?: string,
  ) {
    const t = this.task();
    const row = this.db
      .prepare('SELECT amount FROM reservations WHERE id=? AND settledDay IS NULL AND tx IS NULL')
      .get(id);
    check(
      typeof row?.amount === 'number' && BigInt(row.amount) === this.p.price,
      'RESERVATION_LOST',
    );
    for (const table of ['reservations', 'authorizations', 'approvals', 'purchases']) {
      const removed = this.db.prepare('DELETE FROM ' + table + ' WHERE id=?').run(id);
      // Small purchases can have no approval row.
      check(table === 'approvals' || removed.changes === 1, 'LEDGER_CORRUPT');
    }
    append(this.db, this.p, this.time(), 'RELEASED_UNSETTLED', t.taskId, null, {
      nonce,
      expiry: a.expiry,
      prior,
      sent: a.sent,
      amount: String(row.amount),
      operator,
      approval: ID.parse(approval),
      approvedHead: claim.approvedHead,
      startBlock: String(a.startBlock),
      hint: a.hint,
      unused: !cancellationTx,
      ...(cancellationTx ? { cancellationTx } : {}),
      witnesses: ['rpc', 'witness'],
      hash: proof.hash,
      block: String(proof.number),
      timestamp: String(proof.timestamp),
    });
    return true;
  }
  signed() {
    this.transaction(() => this.transition('SIGNED'));
  }
  submitting(task: Task, nonce: string) {
    this.transaction(() => {
      const now = this.recheck(task);
      const r = this.db
        .prepare('UPDATE authorizations SET sent=1 WHERE id=? AND nonce=? AND sent=0 AND expiry>?')
        .run(this.p.purchaseId, nonce.toLowerCase(), now + 6);
      check(r.changes === 1, 'DUPLICATE_SUBMISSION');
      this.transition('SUBMITTING');
    });
  }
  pendingSettlement(tx: string) {
    this.transaction(() => {
      this.writeOne(
        'UPDATE authorizations SET txHint=? WHERE id=?',
        hash32.parse(tx),
        this.p.purchaseId,
      );
      this.transition('SETTLEMENT_PENDING');
    });
  }
  authorization() {
    const a = this.db.prepare('SELECT * FROM authorizations WHERE id=?').get(this.p.purchaseId);
    check(a && typeof a.startBlock === 'string', 'NO_AUTHORIZATION');
    return {
      nonce: hash32.parse(a.nonce),
      expiry: Number(a.expiry),
      hint: a.txHint ? hash32.parse(a.txHint) : null,
      startBlock: BigInt(a.startBlock),
      sent: a.sent === 1,
    };
  }
  checkSettlement(tx: string, blockTime: number) {
    const row = this.db
      .prepare('SELECT amount,tx,settledDay FROM reservations WHERE id=?')
      .get(this.p.purchaseId);
    check(
      row?.tx === tx &&
        typeof row.amount === 'number' &&
        BigInt(row.amount) === this.p.price &&
        row.settledDay === utcDay(blockTime),
      'ACCOUNTING_MISMATCH',
    );
  }
  failure(task: Task, code: string) {
    this.transaction(() => {
      const s = this.state();
      if (s && this.task().taskId === task.taskId) {
        if (s === 'RESERVED') {
          this.writeOne('DELETE FROM reservations WHERE id=?', this.p.purchaseId);
          this.transition('FAILED_BEFORE_SIGNING');
        } else if (code === 'RPC_DISAGREEMENT' && allowedTransition(s, 'RECONCILIATION_REQUIRED'))
          this.transition('RECONCILIATION_REQUIRED');
        else if (allowedTransition(s, 'SETTLEMENT_UNKNOWN')) this.transition('SETTLEMENT_UNKNOWN');
        else if (s === 'SETTLED') this.transition('PAID_DELIVERY_FAILED');
      }
      append(this.db, this.p, this.time(), code, task.taskId);
    });
  }
  needsReview() {
    this.transaction(() => {
      if (this.state() !== 'RECONCILIATION_REQUIRED') this.transition('RECONCILIATION_REQUIRED');
    });
  }
  settled(tx: string, blockTime: number) {
    this.transaction(() => {
      const id = this.p.purchaseId;
      check(
        Number.isSafeInteger(blockTime) && blockTime > 0 && blockTime <= this.time() + 30,
        'INVALID_BLOCK_TIME',
      );
      const r = this.db
        .prepare('UPDATE reservations SET settledDay=?,tx=? WHERE id=? AND settledDay IS NULL')
        .run(utcDay(blockTime), hash32.parse(tx), id);
      check(r.changes === 1, 'DUPLICATE_RECEIPT');
      this.transition('SETTLED', tx);
    });
  }
  deliver(data: Weather | null) {
    this.transaction(() => {
      if (data === null) {
        this.transition('PAID_DELIVERY_FAILED');
        return;
      }
      const body = JSON.stringify(weather.parse(data));
      this.writeOne('INSERT INTO deliveries VALUES(?,?,?)', this.p.purchaseId, body, sha256(body));
      this.transition('DELIVERY_VALIDATED');
      this.transition('COMPLETED');
    });
  }
  assertHealthy() {
    const c = this.control();
    if (c.halted) throw new GuardError('HALTED');
    this.integrity();
  }
}
