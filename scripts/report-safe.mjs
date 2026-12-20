import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  unlinkSync,
  renameSync,
  mkdtempSync,
  rmSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, userInfo, hostname } from 'node:os';
import { z } from 'zod';

export const titles = [
  'Executive summary',
  'Metadata',
  'Toolchain',
  'Dependencies',
  'Architecture',
  'Configuration',
  'Test evidence',
  'Security controls',
  'Scan results',
  'Runtime and ledger',
  'Live testnet evidence',
  'Code health',
  'Documentation',
  'Mainnet readiness',
  'Residual risks and questions',
  'Reviewer checklist',
  'Appendix · collection commands',
];
const field = z
  .string()
  .min(1)
  .max(4000)
  .regex(/^[^\r\n\0]+$/);
const row = z.tuple([field, field, field]);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const schema = z
  .strictObject({
    version: z.literal(1),
    generated: z.iso.datetime(),
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    mainnet: z.literal('DISABLED'),
    codeSha256: digest.nullable(),
    sections: z
      .array(z.strictObject({ title: field, rows: z.array(row).min(1) }))
      .length(titles.length),
  })
  .superRefine((r, c) => {
    for (const [i, s] of r.sections.entries()) {
      if (s.title !== titles[i] || (i === 15 && s.rows.length !== 10))
        c.addIssue({ code: 'custom', message: 'section mismatch' });
    }
  });
export const sha = (data) => createHash('sha256').update(data).digest('hex');
export const read = (p) => readFileSync(p, 'utf8');
export function scannerPath() {
  const local = resolve('.runtime/report-tools/gitleaks.exe');
  if (process.platform !== 'win32' || !existsSync(local)) return 'gitleaks';
  assert.equal(
    sha(readFileSync(local)),
    '17157e2ee8b76fc8b1d8bee607a250e34b8a8023c8bc81822d4b5ee4d78fcb7c',
  );
  return local;
}
export const childEnv = () =>
  Object.fromEntries(
    [
      'PATH',
      'SystemRoot',
      'WINDIR',
      'COMSPEC',
      'PATHEXT',
      'TMP',
      'TEMP',
      'HOME',
      'USERPROFILE',
      'LOCALAPPDATA',
      'APPDATA',
    ]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
export function safe(text, env = process.env) {
  // A 32-byte hex value could be a private key. Only the published receipt may use this form.
  for (const [value] of text.matchAll(/0x[a-f0-9]{64}\b/gi))
    assert.equal(value, '0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9');
  const plain = text.replaceAll('\\\\', '\\');
  assert(
    !/-----BEGIN .*PRIVATE KEY|(?:0x[a-f0-9]{64})(?:[a-f0-9]{2,})\b|\b(?:(?:10|127)\.\d+|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b|(?:^|[\s"[])(?:::1\b|f[cd][\da-f]{2}:|fe[89ab][a-f\d]:)|\b[a-z]:[\\/]|\/(?:home|Users|root)\/|(?:https?:\/\/)[^/\s"]+@|Bearer\s+\S+|(?:payment-(?:signature|response|required)|api[_-]?key|private[_-]?key|passphrase|mnemonic|seed[_-]?phrase|access[_-]?token|password|signature)["']?\s*[:=]\s*["']?[a-z0-9+/_.-]{6,}|REPORT[_-]CANARY[_-]|(?:gh[pousr]_|github_pat_|sk-proj-|AKIA)[\w-]{12,}/im.test(
      plain,
    ),
  );
  const forbidden = [
    hostname(),
    userInfo().username,
    env.REPORT_CANARY,
    ...Object.entries(env)
      .filter(
        ([k, v]) =>
          /secret|token|pass(word|phrase)|private.key|mnemonic|seed|canary|api.key|signature/i.test(
            k,
          ) && v?.length >= 8,
      )
      .map(([, v]) => v),
  ];
  for (const s of forbidden)
    if (s && s.length >= 4) assert(!plain.toLowerCase().includes(s.toLowerCase()));
}
const base = 'PROJECT_STATE_REPORT';
const json = 'project-state.json',
  code = 'CODE_EXCERPTS.md';
const known = /^(?:project-state\.json|CODE_EXCERPTS\.md|PROJECT_STATE_REPORT(?:\.part-\d+)?\.md)$/;
export function render(report, excerpt) {
  schema.parse(report);
  assert.equal(report.codeSha256, excerpt == null ? null : sha(excerpt));
  if (excerpt != null) assert(excerpt.trimEnd().split('\n').length <= 400);
  const header = '# Project state · ' + report.generated + ' · ' + report.commit + '\n';
  const parts = [header];
  const esc = (s) => s.replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  for (const [i, s] of report.sections.entries()) {
    const heading =
      '\n## ' + (i + 1) + '. ' + s.title + '\n\n| Item | Observation | Evidence |\n|---|---|---|\n';
    let next = heading;
    for (const row of s.rows) {
      const line = '| ' + row.map(esc).join(' | ') + ' |\n';
      if (parts.at(-1).length + next.length + line.length > 49500) {
        parts.push(header);
        next = heading;
      }
      parts[parts.length - 1] += next + line;
      next = '';
    }
  }
  const files = { [json]: JSON.stringify(report, null, 2) + '\n' };
  if (excerpt != null) files[code] = excerpt;
  parts.forEach((body, i) => {
    files[base + (parts.length > 1 ? '.part-' + (i + 1) : '') + '.md'] = body;
  });
  return files;
}
function checkDir(dir) {
  const st = lstatSync(dir);
  assert(st.isDirectory() && !st.isSymbolicLink());
  for (const f of readdirSync(dir)) {
    assert(known.test(f));
    const item = lstatSync(join(dir, f));
    assert(item.isFile() && item.nlink === 1 && item.size < 3000000);
  }
}
export function scan(dir) {
  const tmp = mkdtempSync(join(tmpdir(), 'report-check-'));
  try {
    const config = join(tmp, 'defaults.toml'),
      ignore = join(tmp, 'empty.ignore');
    writeFileSync(config, '[extend]\nuseDefault = true\n');
    writeFileSync(ignore, '');
    const result = spawnSync(
      scannerPath(),
      [
        'dir',
        '--config',
        config,
        '--gitleaks-ignore-path',
        ignore,
        '--ignore-gitleaks-allow',
        '--redact=100',
        '--no-banner',
        dir,
      ],
      { env: childEnv(), windowsHide: true, timeout: 60000 },
    );
    if (result.status !== 0) throw Error('GITLEAKS_FAILED');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
export function verify(dir, scanner = scan) {
  checkDir(dir);
  const files = Object.fromEntries(readdirSync(dir).map((f) => [f, read(join(dir, f))]));
  try {
    scanner(dir);
    for (const content of Object.values(files)) safe(content);
  } catch (error) {
    checkDir(dir);
    for (const f of Object.keys(files)) unlinkSync(join(dir, f));
    throw error;
  }
  const report = JSON.parse(files[json]);
  assert.deepEqual(files, render(report, files[code]));
  return Object.entries(files).map(([key, s]) => [key, Buffer.byteLength(s)]);
}
// Only generated filenames in a private directory are ever removed. Refuse links and unknown files.
export function publish(dir, build, scanner = scan) {
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 });
  checkDir(dir);
  const clear = () => {
    checkDir(dir);
    for (const f of readdirSync(dir)) unlinkSync(join(dir, f));
  };
  const stage = mkdtempSync(dir + '-stage-');
  try {
    for (const [f, s] of Object.entries(build())) {
      assert(known.test(f));
      writeFileSync(join(stage, f), s, { mode: 0o600, flag: 'wx' });
    }
    const sizes = verify(stage, scanner);
    clear();
    for (const [f] of sizes) renameSync(join(stage, f), join(dir, f));
    return sizes;
  } catch (e) {
    clear();
    throw e;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
