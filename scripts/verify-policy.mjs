import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { policyStatement, detached } from '../dist/packages/config/attestation.js';
import { parseJson } from '../dist/packages/shared/index.js';
try {
  const bundle = z
    .strictObject({ publicKey: z.string(), signature: z.string() })
    .parse(parseJson(readFileSync(process.argv[2], 'utf8'), 8192));
  const message = policyStatement(
    readFileSync('config/policy.testnet.json'),
    readFileSync('config/resources.testnet.json'),
  );
  detached(bundle.publicKey, message, bundle.signature);
  console.log('PASS · detached signature matches both files. Trust and signing remain unchanged.');
} catch {
  console.error('FAIL · invalid public bundle or policy mismatch');
  process.exitCode = 1;
}
