import { x402HTTPClient } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import { ExactEvmScheme } from '@x402/evm/exact/client';
import type { Hex } from 'viem';
import { NETWORK, type Policy } from '../../../packages/config/index.js';
import type { Ledger } from '../../../packages/ledger/index.js';
import { check, type Task, type Clock } from '../../../packages/shared/index.js';
import { type Quote, checkPaidHeader, paidExtensions } from './challenge.js';
import { restrictedSigner, verifyAuthorization, type Wallet } from './signer.js';

export async function authorize(
  p: Policy,
  t: Task,
  ledger: Ledger,
  clock: Clock,
  block: bigint,
  wallet: Wallet,
  quote: Quote,
  unused: (nonce: Hex) => Promise<boolean>,
) {
  const signer = restrictedSigner(p, t, ledger, clock, block, wallet, quote.receivedAt, unused);
  const core = new x402Client().register(NETWORK, new ExactEvmScheme(signer));
  const http = new x402HTTPClient(core);
  const signed = await http.createPaymentPayload(structuredClone(quote.required));
  signed.extensions = paidExtensions(p);
  const header = http.encodePaymentSignatureHeader(signed)['PAYMENT-SIGNATURE'];
  check(header, 'MISSING_AUTHORIZATION');
  const { auth, signature } = checkPaidHeader(header, p, clock());
  await verifyAuthorization(auth, signature);
  const record = ledger.authorization();
  check(
    record.nonce === auth.nonce && record.expiry === Number(auth.validBefore),
    'NONCE_MISMATCH',
  );
  return { header, nonce: auth.nonce };
}
