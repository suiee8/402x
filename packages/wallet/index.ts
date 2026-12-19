import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import type { Hex } from 'viem';

// Fixed binary v1: version, salt, GCM IV, ciphertext, tag. No input controls KDF cost.
export const sealedLength = 77;
type Purpose = 'buyer' | 'receiver';
function derive(secret: Buffer, salt: Buffer) {
  if (secret.length !== 32) throw Error('KEYSTORE_UNAVAILABLE');
  return scryptSync(secret, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}
const aad = (role: Purpose) => Buffer.from('402x/eip155:84532/v1/' + role);
export function sealKey(key: Hex, secret: Buffer, role: Purpose) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw Error('KEYSTORE_UNAVAILABLE');
  const salt = randomBytes(16),
    iv = randomBytes(12),
    plain = Buffer.from(key.slice(2), 'hex');
  let k: Buffer | undefined;
  try {
    k = derive(secret, salt);
    const cipher = createCipheriv('aes-256-gcm', k, iv);
    cipher.setAAD(aad(role));
    return Buffer.concat([
      Buffer.from([1]),
      salt,
      iv,
      cipher.update(plain),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
  } catch {
    throw Error('KEYSTORE_UNAVAILABLE');
  } finally {
    plain.fill(0);
    k?.fill(0);
  }
}
export function openKey(box: Buffer, secret: Buffer, role: Purpose): Hex {
  let k: Buffer | undefined, plain: Buffer | undefined;
  try {
    if (box.length !== sealedLength || box[0] !== 1) throw Error();
    k = derive(secret, box.subarray(1, 17));
    const cipher = createDecipheriv('aes-256-gcm', k, box.subarray(17, 29));
    cipher.setAAD(aad(role));
    cipher.setAuthTag(box.subarray(61));
    plain = cipher.update(box.subarray(29, 61));
    cipher.final();
    return `0x${plain.toString('hex')}`;
  } catch {
    throw Error('KEYSTORE_UNAVAILABLE');
  } finally {
    k?.fill(0);
    plain?.fill(0);
  }
}
