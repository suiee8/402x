import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
// The scanner can read only these source directories and the local rule file.
for (const [rules, ...targets] of [
  ['rules.yaml', 'apps', 'packages', 'scripts', 'infra/containers'],
  ['planner.yaml', 'apps/planner', 'apps/buyer'],
])
  execFileSync(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      'none',
      '--cap-drop',
      'ALL',
      '--read-only',
      '--security-opt',
      'no-new-privileges',
      '--tmpfs',
      '/tmp:rw,nosuid,nodev,size=192m',
      '-e',
      'HOME=/tmp',
      '-e',
      'SEMGREP_SEND_METRICS=off',
      '-w',
      '/src',
      ...['apps', 'packages', 'scripts', 'infra'].flatMap((d) => [
        '--mount',
        'type=bind,src=' + resolve(d) + ',dst=/src/' + d + ',readonly',
      ]),
      'semgrep/semgrep@sha256:2408c330d17e5454690bb878ecbe48161ca20dca131c763128f0dc4b01e27d40',
      'semgrep',
      'scan',
      '--oss-only',
      '--metrics=off',
      '--disable-version-check',
      '--error',
      '--config',
      'infra/ci/' + rules,
      ...targets,
    ],
    { stdio: 'inherit', windowsHide: true },
  );
