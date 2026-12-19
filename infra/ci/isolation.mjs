import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

assert.equal(process.getuid(), 1000);
assert.deepEqual(Object.keys(networkInterfaces()), ['lo']);
assert.equal(process.env.EXECUTION_MODE, 'dry-run');
for (const key of ['ENABLE_MAINNET', 'ENABLE_LIVE_TESTNET_TESTS', 'ENABLE_EXTERNAL_LLM']) {
  assert.equal(process.env[key], 'false');
}
for (const key of ['WALLET_SECRET_FILE', 'BUYER_PRIVATE_KEY', 'GITHUB_TOKEN', 'GH_TOKEN']) {
  assert(!Object.hasOwn(process.env, key));
}
for (const path of ['.env', '.git', '/var/run/docker.sock', '/vault', '/state', '/seller-state']) {
  assert(!existsSync(path));
}
console.log('Isolated checks only. No payment state or external network.');
