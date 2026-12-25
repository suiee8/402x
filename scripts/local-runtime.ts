import { check } from '../packages/shared/index.js';

// The reviewed installation lives on Docker Desktop for Windows. Linux CI
// uses the standard local socket. Never fall back to a network context.
export function localRuntime(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const windows = process.platform === 'win32';
  const endpoint = windows
    ? 'npipe:////./pipe/dockerDesktopLinuxEngine'
    : 'unix:///var/run/docker.sock';
  const child: NodeJS.ProcessEnv = { DOCKER_HOST: endpoint };
  const allowed = new Set([
    'PATH',
    'HOME',
    'USERPROFILE',
    'SYSTEMROOT',
    'WINDIR',
    'PATHEXT',
    'LOCALAPPDATA',
    'APPDATA',
    'PROGRAMDATA',
    'PROGRAMFILES',
    'TEMP',
    'TMP',
    'TMPDIR',
    'XDG_RUNTIME_DIR',
  ]);
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    const name = key.toUpperCase();
    if (name === 'DOCKER_HOST') check(value === endpoint, 'UNSAFE_ENV');
    if (name === 'DOCKER_CONTEXT') {
      check(value === (windows ? 'desktop-linux' : 'default'), 'UNSAFE_ENV');
    }
    check(
      !/^(COMPOSE_|BUILDX_|DOCKER_(CONFIG|TLS|CERT|CUSTOM_HEADERS|API_VERSION))/.test(name),
      'UNSAFE_ENV',
    );
    if (allowed.has(windows ? name : key)) child[key] = value;
  }
  return child;
}
