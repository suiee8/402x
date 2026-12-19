// Exercise the opt-in handoff using only disposable in-memory material. No Docker or vault.
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { takeDevelopmentInput, developmentBuyer } from '../infra/containers/dev-key.mjs';

const temporary = generatePrivateKey();
const address = privateKeyToAccount(temporary).address;
const source = () => ({ BUYER_PRIVATE_KEY: temporary, X402_DEV_BUYER_ADDRESS: address });
for (const action of ['all', 'wallet', 'certs']) {
  assert.equal(takeDevelopmentInput(action, {}), undefined);
  assert.throws(() => takeDevelopmentInput(action, source()), /INVALID_SECRET_SOURCE/);
}
for (const env of [
  {},
  { ...source(), WALLET_SECRET_FILE: 'conflict' },
  { ...source(), BUYER_PRIVATE_KEY: 'invalid' },
  { ...source(), X402_DEV_BUYER_ADDRESS: '' },
]) {
  assert.throws(() => takeDevelopmentInput('dev', env), /INVALID_SECRET_SOURCE/);
}
const env = source();
const input = takeDevelopmentInput('dev', env);
assert(!Object.hasOwn(env, 'BUYER_PRIVATE_KEY'));
assert(!Object.hasOwn(env, 'X402_DEV_BUYER_ADDRESS'));
assert(developmentBuyer(input) === temporary);
assert.throws(() => developmentBuyer(Buffer.alloc(108)), /INVALID_SECRET_SOURCE/);
const mismatch = takeDevelopmentInput('dev', {
  ...source(),
  X402_DEV_BUYER_ADDRESS: privateKeyToAccount(generatePrivateKey()).address,
});
assert.throws(() => developmentBuyer(mismatch), /INVALID_SECRET_SOURCE/);
console.log('Development provisioning checks passed with ephemeral inputs.');
