# Offline policy signing request

**BLOCKED for signing.** Check both files independently and approve the intended bytes before signing. This request does not authorize transactions or install trust. Keep all private material offline.

| File                            | SHA-256 of raw bytes including final LF                            |
| ------------------------------- | ------------------------------------------------------------------ |
| `config/policy.testnet.json`    | `f907433ccaa0e1ce406330cbaeb782e0cf6605bb165a204bcc61683778c15c66` |
| `config/resources.testnet.json` | `3bf7ee460384af0194f5669be7c49337ce50cd1ebd4ed26d4ed15aa1b1116666` |

Use Ed25519 directly on the following single ASCII line, encoded as UTF-8 without BOM, spaces or trailing newline. The fixed prefix is `["x402-policy-v1",84532,`. The ordered lower-case hex digests bind the rules first and the registry second. Do not sign a prehash, pretty-printed JSON or the surrounding Markdown.

```text
["x402-policy-v1",84532,"f907433ccaa0e1ce406330cbaeb782e0cf6605bb165a204bcc61683778c15c66","3bf7ee460384af0194f5669be7c49337ce50cd1ebd4ed26d4ed15aa1b1116666"]
```

The message is 158 bytes. Its SHA-256 is `8d9da452c12dd0c54bc71857344ea8e9d836b4c4397fee9ad98e5e2468cbea45` for comparing the offline copy. Sign the message itself.

Return only a JSON object with exactly these fields in `artifacts/policy-public.json`. Use a PEM SubjectPublicKeyInfo Ed25519 public key with JSON-escaped line breaks. Encode the detached 64-byte signature as 128 lower-case hexadecimal characters. Never include a private key, recovery material or wallet information.

```json
{
  "publicKey": "-----BEGIN PUBLIC KEY-----\n<base64 SPKI>\n-----END PUBLIC KEY-----\n",
  "signature": "<128 lowercase hex digits>"
}
```

From a trusted checkout run `npm run build` and `npm run policy:verify -- artifacts/policy-public.json`. A PASS verifies the bundle against both current files. Authenticate the public key independently before any separate trust change. The command does not enroll keys. The runtime refuses signing with the empty trust manifest. An altered file requires a new request and independent review.
