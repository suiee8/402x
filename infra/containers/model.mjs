// One-shot acquisition. Only this empty container and the public registry see each other.
// On subsequent runs a verified local artifact is enough.
import {
  mkdirSync,
  existsSync,
  renameSync,
  statSync,
  createReadStream,
  createWriteStream,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
const base = 'https://registry.ollama.ai/v2/library/qwen2.5/';
const model = process.env.OLLAMA_MODEL;
ensure(model === 'qwen2.5:1.5b' || model === 'qwen2.5:0.5b');
const tag = model.split(':')[1];
const expected =
  tag === '0.5b'
    ? 'a8b0c51577010a279d933d14c2a8ab4b268079d44c5c8830c0a93900f1827c67'
    : '65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b';
const root = '/state';
const manifests = root + '/manifests/registry.ollama.ai/library/qwen2.5';
const blobs = root + '/blobs';
const path = manifests + '/' + tag;
function ensure(v) {
  if (!v) throw new Error('ARTIFACT_REJECTED');
}
async function contentHash(file) {
  const h = createHash('sha256');
  for await (const buf of createReadStream(file)) h.update(buf);
  return h.digest('hex');
}
async function acquire(layer) {
  const [algorithm, hash] = layer.digest.split(':');
  ensure(algorithm === 'sha256' && /^[0-9a-f]{64}$/.test(hash));
  const file = blobs + '/sha256-' + hash;
  if (existsSync(file)) {
    ensure((await contentHash(file)) === hash);
    return;
  }
  const part = file + '.part';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const offset = existsSync(part) ? statSync(part).size : 0;
      if (offset === layer.size) break;
      const opts = {
        redirect: 'manual',
        signal: AbortSignal.timeout(1800000),
        headers: offset ? { Range: 'bytes=' + offset + '-' } : {},
      };
      let r = await fetch(base + 'blobs/' + layer.digest, opts);
      if (r.status === 307 || r.status === 302) {
        const location = new URL(r.headers.get('location'));
        await r.body?.cancel();
        ensure(
          location.origin === 'https://dd20bb891979d25aebc8bec07b2b3bbc.r2.cloudflarestorage.com' &&
            !location.username &&
            !location.password,
        );
        r = await fetch(location, opts);
      }
      ensure(r.status === (offset ? 206 : 200) && r.body);
      let bytes = offset;
      const limit = new Transform({
        transform(c, _encoding, cb) {
          bytes += c.length;
          if (bytes > layer.size) {
            cb(new Error('INVALID_SIZE'));
            return;
          }
          cb(null, c);
        },
      });
      await pipeline(
        Readable.fromWeb(r.body),
        limit,
        createWriteStream(part, { flags: offset ? 'a' : 'wx' }),
      );
      ensure(bytes === layer.size);
      break;
    } catch {
      if (attempt === 3) throw new Error('DOWNLOAD_FAILED');
      console.log('Retrying bounded public model download');
    }
  }
  ensure(statSync(part).size === layer.size && (await contentHash(part)) === hash);
  renameSync(part, file);
  console.log('Verified', layer.size, 'bytes');
}
try {
  mkdirSync(blobs, { recursive: true });
  mkdirSync(manifests, { recursive: true });
  // Ollama checks both manifest directories even when listing a v1 model on read-only storage.
  mkdirSync(root + '/manifests-v2', { recursive: true });
  let text;
  if (existsSync(path)) text = readFileSync(path, 'utf8');
  else {
    const r = await fetch(base + 'manifests/' + tag, {
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    ensure(r.ok);
    text = await r.text();
  }
  ensure(createHash('sha256').update(text).digest('hex') === expected);
  const m = JSON.parse(text);
  for (const layer of [...m.layers, m.config]) await acquire(layer);
  if (!existsSync(path)) writeFileSync(path, text, { flag: 'wx' });
  console.log('Verified', model, 'manifest and every layer');
} catch {
  console.error('Model unavailable or integrity check failed. No model activated.');
  process.exitCode = 1;
}
