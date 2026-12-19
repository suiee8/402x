import { privateKeyToAccount } from 'viem/accounts';
import { isAddress } from 'viem';

function invalid() {
  throw new Error('INVALID_SECRET_SOURCE');
}

// Host side. Consume the one-shot process variables before spawning any child.
// The fixed-size record travels only on the fresh wallet initializer's stdin.
export function takeDevelopmentInput(action, env) {
  const key = env.BUYER_PRIVATE_KEY;
  const expected = env.X402_DEV_BUYER_ADDRESS;
  delete env.BUYER_PRIVATE_KEY;
  delete env.X402_DEV_BUYER_ADDRESS;
  if (env.WALLET_SECRET_FILE) invalid();
  if (action !== 'dev') {
    if (key || expected) invalid();
    return undefined;
  }
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key) || !expected || !isAddress(expected)) invalid();
  return Buffer.from(expected + key, 'ascii');
}

// Container side. Check the independently supplied public identity before writing anything.
export function developmentBuyer(input) {
  try {
    if (input.length !== 108) invalid();
    const expected = input.toString('utf8', 0, 42);
    const key = input.toString('utf8', 42);
    if (!isAddress(expected) || !/^0x[0-9a-fA-F]{64}$/.test(key)) invalid();
    if (privateKeyToAccount(key).address.toLowerCase() !== expected.toLowerCase()) invalid();
    return key;
  } catch {
    // Never propagate a parser or key-library error containing the input.
    invalid();
  } finally {
    input.fill(0);
  }
}
