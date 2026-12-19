// Invoked only in a non-networked one-shot container. Never return a credential.
import {
  readFileSync,
  writeFileSync,
  existsSync,
  chmodSync,
  statSync,
  fsyncSync,
  openSync,
  closeSync,
} from 'node:fs';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { developmentBuyer } from './dev-key.mjs';

function ensure(value) {
  if (!value) throw new Error('BOOTSTRAP_GUARD');
}
function writeNew(file, content) {
  const fd = openSync(file, 'wx', 0o400);
  try {
    writeFileSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function ensurePrivate(file) {
  const stat = statSync(file);
  ensure(stat.uid === process.getuid() && (stat.mode & 0o777) === 0o400 && stat.isFile());
}
function wallet(development) {
  chmodSync('/vault', 0o700);
  const file = '/vault/buyer.key',
    recipient = '/vault/seller.address';
  const fresh =
    !existsSync(file) && !existsSync(recipient) && !existsSync('/seller-state/receiver.key');
  if (development) ensure(fresh);
  if (fresh) {
    const buyer = development ? developmentBuyer(readFileSync(0)) : generatePrivateKey();
    // Keep the demo receiving key outside the payment service in a separate offline archive.
    const receiver = generatePrivateKey();
    chmodSync('/seller-state', 0o700);
    writeNew('/seller-state/receiver.key', receiver);
    writeNew(recipient, privateKeyToAccount(receiver).address);
    writeNew(file, buyer);
  }
  ensurePrivate(file);
  ensurePrivate(recipient);
  ensurePrivate('/seller-state/receiver.key');
  const buyer = privateKeyToAccount(readFileSync(file, 'utf8')).address;
  const seller = privateKeyToAccount(readFileSync('/seller-state/receiver.key', 'utf8')).address;
  ensure(buyer !== seller && seller === readFileSync(recipient, 'utf8'));
  return { buyer, seller };
}
function tls() {
  chmodSync('/tls', 0o700);
  const c = '/trust/seller.pem',
    k = '/tls/key.pem';
  if (!existsSync(c) && !existsSync(k)) {
    const data = JSON.parse(readFileSync(0, 'utf8'));
    const cert = new X509Certificate(data.cert);
    ensure(
      cert.checkPrivateKey(createPrivateKey(data.key)) &&
        cert.checkHost('seller.test') === 'seller.test',
    );
    writeNew(k, data.key);
    writeNew(c, data.cert);
  }
  ensurePrivate(k);
  const cert = new X509Certificate(readFileSync(c));
  ensure(
    cert.checkPrivateKey(createPrivateKey(readFileSync(k))) &&
      Date.parse(cert.validTo) > Date.now(),
  );
  return { certificate: cert.fingerprint256, expires: cert.validTo };
}
try {
  process.umask(0o077);
  ensure(process.getuid() === 65532 && Object.keys(networkInterfaces()).every((n) => n === 'lo'));
  const op = process.argv[2];
  ensure(op === 'wallet' || op === 'dev-wallet' || op === 'certs');
  process.stdout.write(JSON.stringify(op === 'certs' ? tls() : wallet(op === 'dev-wallet')) + '\n');
} catch {
  process.stderr.write(
    'Secure initialization failed. Check volume permissions and existing state. No secrets returned.\n',
  );
  process.exitCode = 1;
}
