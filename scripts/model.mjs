import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
const model = parseEnv(readFileSync('.env', 'utf8')).OLLAMA_MODEL;
if (!['qwen2.5:1.5b', 'qwen2.5:0.5b'].includes(model)) throw new Error('UNAPPROVED_MODEL');
const image = 'x402-phase1-downloader:local';
const build = spawnSync(
  'docker',
  ['build', '-f', 'infra/containers/Dockerfile', '--target', 'node-only', '-t', image, '.'],
  { stdio: 'inherit', windowsHide: true },
);
if (build.status !== 0) process.exit(1);
// Pre-populate the model volume through a non-root directory in the approved bootstrap image.
const init = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '--network',
    'none',
    '--read-only',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '-v',
    'x402-phase1_models:/state',
    'x402-phase1-bootstrap:local',
    '--version',
  ],
  { stdio: 'inherit', windowsHide: true },
);
if (init.status !== 0) process.exit(1);
const r = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '-i',
    '--read-only',
    '--user',
    '65532:65532',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--pids-limit',
    '40',
    '--memory',
    '256m',
    '-e',
    'OLLAMA_MODEL=' + model,
    '-v',
    'x402-phase1_models:/state',
    image,
    '--input-type=module',
    '-',
  ],
  {
    input: readFileSync('infra/containers/model.mjs'),
    stdio: ['pipe', 'inherit', 'inherit'],
    windowsHide: true,
    timeout: 3600000,
  },
);
process.exitCode = r.status ?? 1;
