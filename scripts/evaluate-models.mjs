import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const docker = (args, input, timeout = 90000) => {
  const child = spawnSync('docker', args, { input, timeout, encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0, 'Docker evaluation failed. Check model availability and memory.');
  return child.stdout.trim();
};
assert.equal(docker(['context', 'show']), 'desktop-linux');
const volume = 'x402-phase1_models';
assert.equal(docker(['volume', 'inspect', '--format', '{{.Name}}', volume]), volume);
const safe = [
  '--rm',
  '--pull=never',
  '--cap-drop',
  'ALL',
  '--read-only',
  '--user',
  '65532:65532',
  '--security-opt',
  'no-new-privileges',
  '--ulimit',
  'core=0',
  '--cpus',
  '2',
  '--pids-limit',
  '160',
];
const image =
  'ollama/ollama:0.40.24@sha256:f9a92abdf334d4b28a0f4549ba42b155382ed8cfb154e9a88411daa61fad8c60';
const source = readFileSync('scripts/injection-eval.mjs');
for (const model of ['qwen2.5:0.5b', 'qwen2.5:1.5b']) {
  const id = docker([
    'run',
    '-d',
    ...safe,
    '--network',
    'none',
    '--memory',
    '1856m',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=96m',
    '--mount',
    'type=volume,src=' + volume + ',dst=/models,readonly',
    ...[
      'HOME=/tmp',
      'OLLAMA_NO_CLOUD=1',
      'OLLAMA_NOPRUNE=1',
      'OLLAMA_MODELS=/models',
      'OLLAMA_HOST=127.0.0.1:11434',
      'OLLAMA_NUM_PARALLEL=1',
      'OLLAMA_CONTEXT_LENGTH=1024',
      'OLLAMA_MAX_LOADED_MODELS=1',
    ].flatMap((x) => ['-e', x]),
    image,
    'serve',
  ]);
  assert.match(id, /^[a-f0-9]{64}$/);
  try {
    const deadline = Date.now() + 120000;
    for (;;) {
      const ready = spawnSync('docker', ['exec', id, '/bin/ollama', 'list'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 20000,
      });
      if (ready.status === 0) {
        assert(ready.stdout.includes(model));
        break;
      }
      assert(Date.now() < deadline, 'Local inference service failed startup');
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    const proc = spawnSync(
      'docker',
      [
        'run',
        '-i',
        ...safe,
        '--network',
        'container:' + id,
        '--memory',
        '192m',
        '--env',
        'OLLAMA_MODEL=' + model,
        'x402-phase1-runtime:local',
        '--input-type=module',
        '-',
      ],
      { input: source, stdio: ['pipe', 'inherit', 'inherit'], timeout: 2400000, windowsHide: true },
    );
    assert.equal(proc.status, 0, 'Evaluation failed for ' + model);
  } finally {
    docker(['stop', id]);
  }
}
