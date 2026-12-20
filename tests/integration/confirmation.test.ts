import { PassThrough } from 'node:stream';
import { expect, it } from 'vitest';
import { config, TOKEN } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import { ENDPOINT, nowSec, RESOURCE_ID } from '../../packages/shared/index.js';
import { confirmControl, confirmRelease } from '../../scripts/operator.js';

it('requires a terminal and the full exact release ID', async () => {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = Object.assign(new PassThrough(), { isTTY: true });
  try {
    await expect(confirmRelease(manual.purchaseId, new PassThrough(), output)).rejects.toThrow(
      'TERMINAL_REQUIRED',
    );
    await expect(confirmRelease(manual.purchaseId, input, new PassThrough())).rejects.toThrow(
      'TERMINAL_REQUIRED',
    );
    const wrong = confirmRelease(manual.purchaseId, input, output);
    input.write(manual.purchaseId.slice(0, 12) + '\n');
    await expect(wrong).rejects.toThrow('CONFIRMATION_REQUIRED');
    const ok = confirmRelease(manual.purchaseId, input, output);
    input.write(manual.purchaseId + '\n');
    await expect(ok).resolves.toBe(manual.purchaseId);
  } finally {
    input.destroy();
    output.destroy();
  }
});
import { demoTask, env } from '../fixtures/data.js';

const manual = config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' });
const quote = 'b'.repeat(64);

// Exercise the CLI's readline prompt against a disposable database. No Docker or wallet.
function fixture() {
  let now = nowSec();
  const db = new Ledger(':memory:', manual, () => now);
  db.reserve(demoTask(now), quote, manual.price, 2000n);
  const binding = db.pending()?.binding;
  if (!binding) throw new Error('Missing approval');
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = Object.assign(new PassThrough(), { isTTY: true });
  let transcript = '';
  output.setEncoding('utf8').on('data', (text: string) => {
    transcript += text;
  });
  function run(action: 'approve' | 'resume' | 'cancel', id = binding) {
    return confirmControl(
      action,
      manual,
      id,
      (cmd, value) => {
        if (cmd === 'approve' && value) db.approve(value);
        if (cmd === 'cancel') db.cancel();
        if (cmd === 'resume') db.resume();
        return db.status();
      },
      input,
      output,
    );
  }
  return {
    db,
    input,
    output,
    binding,
    run,
    transcript: () => transcript,
    expire: () => {
      now += 90;
    },
    close: () => {
      input.destroy();
      output.destroy();
      db.close();
    },
  };
}

it('shows the purchase and budget before accepting only explicit approval', async () => {
  const t = fixture();
  try {
    const answer = t.run('approve');
    const review = t.transcript();
    for (const term of [
      RESOURCE_ID,
      ENDPOINT,
      manual.recipient,
      manual.network,
      TOKEN,
      manual.purchaseId,
      t.binding,
      manual.digest,
      'Above automatic threshold',
      '"amountAtomic": "1000"',
      '"remainingAtomic": "100000"',
      '"expires"',
      'Type APPROVE',
    ])
      expect(review).toContain(term);
    expect(t.db.state()).toBe('APPROVAL_PENDING');
    t.input.write('APPROVE\n');
    await expect(answer).resolves.toMatchObject({ state: 'APPROVED', exposure: '0' });
    await expect(t.run('approve')).rejects.toThrow('INVALID_APPROVAL');
    expect(() => t.db.authorization()).toThrow('NO_AUTHORIZATION');
  } finally {
    t.close();
  }
});

it('refuses redirected controls, the wrong binding and a declined response', async () => {
  const t = fixture();
  try {
    t.input.isTTY = false;
    await expect(t.run('approve')).rejects.toThrow('INTERACTIVE_REQUIRED');
    t.input.isTTY = true;
    t.output.isTTY = false;
    await expect(t.run('cancel')).rejects.toThrow('INTERACTIVE_REQUIRED');
    t.output.isTTY = true;
    await expect(t.run('approve', '0'.repeat(64))).rejects.toThrow('INVALID_APPROVAL');
    expect(t.transcript()).toBe('');
    const answer = t.run('approve');
    t.input.write('yes\n');
    await expect(answer).rejects.toThrow('DECLINED');
    expect(t.db.state()).toBe('APPROVAL_PENDING');
  } finally {
    t.close();
  }
});

it('rejects an approval that expires while the operator reads the prompt', async () => {
  const t = fixture();
  try {
    const answer = t.run('approve');
    t.expire();
    t.input.write('APPROVE\n');
    await expect(answer).rejects.toThrow('APPROVAL_EXPIRED');
    expect(t.db.status()).toMatchObject({ approval: null, unresolved: false, exposure: '0' });
  } finally {
    t.close();
  }
});

it('requires separate explicit confirmations for cancellation and resumption', async () => {
  const t = fixture();
  try {
    const cancel = t.run('cancel');
    t.input.write('CANCEL\n');
    await expect(cancel).resolves.toMatchObject({ state: 'CANCELLED', approval: null });
    t.db.stop();
    const resume = t.run('resume');
    expect(t.db.status().halted).toBe(true);
    t.input.write('RESUME\n');
    await expect(resume).resolves.toMatchObject({ halted: false });
  } finally {
    t.close();
  }
});
