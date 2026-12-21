import {
  encodeFunctionData,
  parseAbi,
  parseSignature,
  recoverTypedDataAddress,
  type Hex,
  type PrivateKeyAccount,
} from 'viem';
import { CHAIN, DOMAIN, TOKEN } from '../../../packages/config/index.js';
import { check, hash32 } from '../../../packages/shared/index.js';

export const gasTerms = Object.freeze({
  type: 'eip1559',
  chainId: CHAIN,
  to: TOKEN,
  nonce: 0,
  value: 0n,
  gas: 120000n,
  maxFeePerGas: 1000000000n,
  maxPriorityFeePerGas: 10000000n,
} as const);
const abi = parseAbi([
  'function cancelAuthorization(address authorizer,bytes32 nonce,uint8 v,bytes32 r,bytes32 s)',
]);
export async function signCancellation(account: PrivateKeyAccount, nonce: Hex, guard: () => void) {
  check(BigInt(hash32.parse(nonce)) !== 0n, 'INVALID_WINDOW_OR_NONCE');
  const typed = {
    domain: DOMAIN,
    primaryType: 'CancelAuthorization',
    types: {
      CancelAuthorization: [
        { name: 'authorizer', type: 'address' },
        { name: 'nonce', type: 'bytes32' },
      ],
    },
    message: { authorizer: account.address, nonce },
  } as const;
  guard();
  const signature = await account.signTypedData(typed);
  check(
    (await recoverTypedDataAddress({ ...typed, signature })) === account.address,
    'SIGNATURE_MISMATCH',
  );
  const { r, s, yParity } = parseSignature(signature);
  const data = encodeFunctionData({
    abi,
    functionName: 'cancelAuthorization',
    args: [account.address, nonce, 27 + yParity, r, s],
  });
  guard();
  return account.signTransaction({ ...gasTerms, data });
}
