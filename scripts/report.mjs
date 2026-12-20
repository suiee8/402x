import { spawnSync } from 'node:child_process';
import { lstatSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {
  titles,
  read,
  sha,
  childEnv,
  render,
  publish,
  verify,
  scannerPath,
} from './report-safe.mjs';
import { reviewed, excerpts, settings, tests, missing, snapshot } from './report-sources.mjs';
import { documents } from './report-docs.mjs';
import { currentScans } from './report-scans.mjs';

function inventory(add, files) {
  const langs = {},
    loc = {},
    sizes = [],
    findings = new Map();
  for (const file of files) {
    const language = {
      ts: 'TypeScript',
      mjs: 'JavaScript',
      js: 'JavaScript',
      sql: 'SQL',
      sh: 'Shell',
    }[file.split('.').at(-1)];
    if (typeof language !== 'string') continue;
    const src = read(file),
      lines = src.split(/\r?\n/);
    const count = lines.filter((l) => l.trim()).length;
    langs[language] = (langs[language] ?? 0) + count;
    const key = file
      .split('/')
      .slice(0, /^(apps|packages)\//.test(file) ? 2 : 1)
      .join('/');
    loc[key] = (loc[key] ?? 0) + count;
    let decisions = 0;
    const tree = ts.createSourceFile(file, src, ts.ScriptTarget.Latest);
    function visit(node) {
      if (
        ts.isIfStatement(node) ||
        ts.isConditionalExpression(node) ||
        ts.isCaseClause(node) ||
        ts.isIterationStatement(node, false) ||
        ts.isCatchClause(node)
      )
        decisions++;
      ts.forEachChild(node, visit);
    }
    visit(tree);
    sizes.push({ file, count, decisions });
    lines.forEach((s, i) => {
      for (const match of /^scripts\/report[^/]*\.mjs$/.test(file)
        ? []
        : s.matchAll(/\b(TODO|FIXME|HACK)\b/g)) {
        if (!findings.has(match[0])) findings.set(match[0], []);
        findings.get(match[0]).push(file + '#L' + (i + 1));
      }
      if (!/^(apps|packages|infra\/containers)\//.test(file)) return;
      for (const [label, re] of [
        ['eval', /\beval\s*\(/],
        ['child_process', /\bchild_process\b/],
        ['Math.random', /Math\.random\s*\(/],
        [
          'possible floating money',
          /(?=.*(?:amount|price|atomic|budget|balance))(?=.*(?:parseFloat|Number\(|\b\d+\.\d+\b))/i,
        ],
      ]) {
        if (!re.test(s)) continue;
        if (!findings.has(label)) findings.set(label, []);
        findings.get(label).push(file + '#L' + (i + 1));
      }
    });
  }
  for (const [k, v] of Object.entries({ Languages: langs, 'Package / tree': loc }))
    add(
      2,
      k,
      Object.entries(v)
        .map(([a, b]) => a + ' ' + b)
        .join(', '),
      'Nonblank physical lines · scripts/report.mjs',
    );
  for (const metric of ['count', 'decisions'])
    add(
      12,
      metric === 'count'
        ? 'Largest · nonblank lines'
        : 'Branch points · if, loops, case, catch, ternary',
      sizes
        .sort((a, b) => b[metric] - a[metric])
        .slice(0, 5)
        .map((x) => x.file + ' ' + x[metric])
        .join(', '),
      'TypeScript AST and line counter',
    );
  for (const k of [
    'TODO',
    'FIXME',
    'HACK',
    'eval',
    'child_process',
    'Math.random',
    'possible floating money',
  ]) {
    const hits = findings.get(k) ?? [];
    add(
      12,
      k,
      hits.length + ' ' + hits.join(', '),
      'Line heuristic · markers across code, APIs in apps, packages and containers',
    );
  }
  add(
    12,
    'Dead code',
    'Knip review covers externally invoked entrypoints and module exports. Dynamic loading limits reachability analysis.',
    'docs/TEST_RESULTS.md',
  );
}

export function collect(withCode) {
  const commands = [];
  const run = (bin, args, input, accepted = [0]) => {
    const cli = bin === 'npm';
    const cmd =
      [bin, ...args.map((a) => (a.includes(' ') ? '"' + a + '"' : a))].join(' ') +
      (input ? ' < ' + input : '');
    const r = spawnSync(
      cli ? process.execPath : bin === 'gitleaks' ? scannerPath() : bin,
      cli ? [process.env.npm_execpath, ...args] : args,
      {
        input: input ? read(input) : undefined,
        env: {
          ...childEnv(),
          GIT_OPTIONAL_LOCKS: '0',
          GIT_TERMINAL_PROMPT: '0',
          npm_config_offline: 'true',
          SEMGREP_ENABLE_VERSION_CHECK: '0',
          SEMGREP_SEND_METRICS: 'off',
          TRIVY_OFFLINE_SCAN: 'true',
          npm_config_ignore_scripts: 'true',
          ENABLE_MAINNET: 'false',
          EXECUTION_MODE: 'dry-run',
          ENABLE_LIVE_TESTNET_TESTS: 'false',
        },
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 16000000,
        timeout: 90000,
      },
    );
    commands.push([cmd, String(r.status ?? 'unavailable')]);
    return accepted.includes(r.status) ? r.stdout.trimEnd() : null;
  };
  const git = (...args) => run('git', args);
  const commit = git('rev-parse', 'HEAD'),
    generated = new Date().toISOString();
  const sections = titles.map((title) => ({ title, rows: [] }));
  const add = (i, key, v, p) => sections[i - 1].rows.push([key, String(v).trim(), p]);
  const manifest = git('ls-tree', '-rl', 'HEAD')
    .split('\n')
    .map((s) => s.split('\t'));
  const paths = manifest.map(([, f]) => f);
  // Never echo arbitrary untracked names, personal branch names, paths outside source roots or raw diagnostic output.
  const files = paths.filter(
    (f) =>
      /^(?:(?:apps|packages|infra|tests|scripts|config|docs|migrations|\.github)\/)?[a-zA-Z0-9_./-]+$/.test(
        f,
      ) &&
      !/(?:^|\/)(?:data|node_modules|\.git|logs|\.env)(?:\/|$)/.test(f) &&
      existsSync(f) &&
      lstatSync(f).isFile(),
  );
  const changed = git('status', '--porcelain=v1', '--no-renames', '-z');
  assert(changed !== null);
  const dirty = !!changed;
  const names = changed
    .split('\0')
    .filter(Boolean)
    .map((x) => x.slice(3));
  const branch = git('branch', '--show-current');
  const tag = git('tag', '--list');
  const pkg = JSON.parse(read('package.json'));
  const lockfile = 'package-lock.json',
    raw = read(lockfile);
  const lock = JSON.parse(reviewed(lockfile, 'f6fbbf4eab45efd4ac452bccfaf7f3d3ed60ef54')).packages;
  const { dependencies, devDependencies } = lock[''];
  const all = Object.entries(lock).filter(([k]) => !!k);
  assert.deepEqual(pkg.dependencies, dependencies);
  assert.deepEqual(pkg.devDependencies, devDependencies);
  assert.equal(pkg.scripts['mainnet:readiness'], 'node dist/scripts/readiness.js');
  assert.equal(pkg.description, 'Local bounded x402 v2 buyer and seller for Base Sepolia');
  add(1, 'Purpose', pkg.description, 'package.json');
  add(
    1,
    'Phase 1',
    'Self-assessment · testnet only, mainnet DISABLED. Independent review and live scenarios outstanding.',
    'docs/PROGRESS.md and docs/TEST_RESULTS.md',
  );
  add(2, 'UTC', generated, 'Date.toISOString');
  add(
    2,
    'Revision',
    commit +
      ' · ' +
      (/^(main|codex\/testnet-release)$/.test(branch)
        ? branch
        : missing('unreviewed or detached branch')),
    'git rev-parse and branch',
  );
  add(
    2,
    'Working tree',
    dirty
      ? 'DIRTY · ' +
          names.map((f) => (files.includes(f) ? f : '[unreviewed path withheld]')).join(', ')
      : 'CLEAN',
    'git status',
  );
  add(
    2,
    'Tags',
    tag
      ?.split('\n')
      .filter((t) => /^v\d+\.\d+\.\d+(?:-testnet)?$/.test(t))
      .join(', ') || 'No release tags',
    'git tag',
  );
  add(
    2,
    'Repository size',
    manifest.reduce((n, [s]) => n + Number(s.trim().split(/\s+/).at(-1)), 0) +
      ' bytes, tracked blobs',
    'git ls-tree -rl HEAD',
  );
  inventory(add, files);
  const tool = (bin, args) =>
    run(bin, args)?.match(/\b\d+\.\d+\.\d+\b/)?.[0] ?? missing('CLI absent or unavailable');
  add(
    3,
    'Node / npm / TypeScript',
    [process.version, tool('npm', ['--version']), ts.version].join(' / '),
    'process.version, npm --version and loaded TypeScript',
  );
  for (const bin of [
    'docker',
    'podman',
    'gitleaks',
    'semgrep',
    'osv-scanner',
    'trivy',
    'hadolint',
    'dockle',
    'codeql',
  ])
    add(3, bin, tool(bin, bin === 'gitleaks' ? ['version'] : ['--version']), 'Local CLI');
  const local = existsSync('.env') && lstatSync('.env').isFile() ? read('.env') : '';
  const policyFile = 'config/policy.testnet.json',
    registry = 'config/resources.testnet.json';
  const profile = JSON.parse(reviewed(policyFile, 'c9cedcc57ee49d057fcece043f333d2d48db2d74'));
  const cfg = settings(
    reviewed('.env.example', '15a1a8aa4f53c6b00fc1807009f31c30ff39f92f'),
    local,
    process.env,
    profile,
    JSON.parse(reviewed(registry, '2982b2a380783c16791d02b3bb2fb28aa7b835a3')),
  );
  const compose = reviewed('infra/compose.yaml', '807faff710d64ab960d27571ecd6782b8ea91c49');
  const model = reviewed('infra/containers/model.mjs', '739702cf89de71b198cff8d5525b302873b96c87');
  const pin = [...model.matchAll(/'([0-9a-f]{64})'/g)][cfg.model.endsWith('0.5b') ? 0 : 1][1];
  add(
    3,
    'Ollama image / model pins',
    compose.match(/ollama:([\d.]+)@/)[1] +
      ' · ' +
      cfg.model +
      (cfg.model.startsWith('qwen') ? ' · expected ' + pin : '') +
      ' · installed digest ' +
      missing('no model volume access'),
    'infra/compose.yaml and infra/containers/model.mjs',
  );
  const direct = Object.entries({ ...dependencies, ...devDependencies });
  add(
    4,
    'Counts',
    direct.length + ' direct including dev, ' + all.length + ' total lock entries excluding root',
    lockfile,
  );
  add(4, 'SHA-256', sha(raw), lockfile);
  add(4, 'Exact direct pins', direct.map(([k, v]) => k + '@' + v).join(', '), lockfile);
  add(
    4,
    'Install hooks',
    all
      .filter(([, v]) => v.hasInstallScript)
      .map(([p]) => p)
      .join(', ') || 'None',
    lockfile,
  );
  const licenses = Object.entries(Object.groupBy(all, ([, v]) => v.license ?? 'undeclared'));
  add(4, 'Declared licenses', licenses.map(([k, v]) => k + ' ' + v.length).join(', '), lockfile);
  const tree = new Set();
  for (const f of files) {
    const dirs = f.split('/').slice(0, -1);
    for (let i = 1; i <= Math.min(3, dirs.length); i++) tree.add(dirs.slice(0, i).join('/'));
  }
  add(5, 'Directories through depth 3', [...tree].join(', '), 'git ls-tree');
  for (const [, name, body] of compose
    .split('\nservices:\n')[1]
    .split('\nvolumes:\n')[0]
    .concat('\n  end:')
    .matchAll(/^  ([a-z-]+):\n([\s\S]*?)(?=^  [a-z-]+:)/gm))
    add(
      5,
      name,
      'network ' +
        (body.match(/network_mode: (.+)|networks: (.+)/)?.[0] ?? 'inherited') +
        ' · mounts ' +
        (body.match(/[\w-]+:\/[\w-]+(?::ro)?/g)?.join(', ') ?? 'none'),
      'infra/compose.yaml · read-only root',
    );
  add(
    5,
    'Access',
    'Among running roles only payment sees vault and unlock. Seller sees TLS, relays own outbound sockets. Planner shares isolated Ollama networking. Bootstrap is offline and provisioning only.',
    'infra/compose.yaml and infra/bootstrap.yaml',
  );
  const endpoints = reviewed(
    'packages/config/index.ts',
    '86e7b6c45b01212b473aba8ef7c14a6657d4dd91',
  );
  add(
    5,
    'Egress',
    [...endpoints.matchAll(/export const (?:RPC|WITNESS|FACILITATOR) = '([^']+)'/g)]
      .map((m) => m[1])
      .join(', ') +
      ' · RPC POST, facilitator supported GET, verify and settle POST. Seller via socket only.',
    'packages/network/index.ts and packages/config/index.ts',
  );
  add(
    6,
    'Configured environment / execution',
    cfg.app + ' / ' + cfg.mode + ' · ' + cfg.flags,
    'Public settings, process overrides file. No active service inference.',
  );
  add(6, 'Environment keys', cfg.status, '.env.example names only');
  add(
    6,
    'Mainnet',
    'DISABLED · ' +
      profile.network +
      ' · chain ' +
      profile.chainId +
      ' · USDC ' +
      profile.asset.address,
    policyFile,
  );
  add(
    6,
    'Policy ceilings',
    Object.entries(profile.limits)
      .map(([k, v]) => k + ' ' + v)
      .join(', '),
    policyFile,
  );
  add(
    6,
    'Policy SHA-256',
    sha(read(policyFile)) + ' · signature UNPROVEN · no detached signature verified',
    policyFile,
  );
  for (const [k, v] of cfg.registry) add(6, k, v, registry);
  tests(add, commit, dirty, files);
  for (const file of files.filter((f) => /^\.github\/workflows\/\w+\.yml$/.test(f))) {
    const y = read(file);
    const actions = [...y.matchAll(/uses:\s*(\S+)/g)];
    const perms = [
      ...y.matchAll(/^\s*(contents|attestations|id-token|security-events): (read|write|none)/gm),
    ].map((m) => m[1] + ' ' + m[2]);
    const jobs = [...y.split('\njobs:\n')[1].matchAll(/^  ([a-z-]+):$/gm)].map((m) => m[1]);
    assert([...jobs, ...perms].every((s) => /^[a-z -]{1,32}$/.test(s)));
    add(
      9,
      basename(file),
      'Jobs ' +
        jobs.join(', ') +
        ' · permissions ' +
        [...new Set(perms)].join(', ') +
        ' · SHA pinned ' +
        (actions.every((m) => /@[a-f0-9]{40}$/.test(m[1])) ? 'yes' : 'no'),
      file,
    );
  }
  currentScans(add, commit, dirty);
  for (const [target, args] of [
    ['History', ['git', '--log-opts=--all']],
    ['Working tree', ['dir', '.']],
  ]) {
    const result = run(
      'gitleaks',
      [...args, '--ignore-gitleaks-allow', '--redact=100', '--no-banner', '--exit-code', '23'],
      null,
      [0],
    );
    add(
      9,
      target,
      result !== null
        ? 'PASS · no findings'
        : commands.at(-1)[1] === '23'
          ? 'FAIL · findings withheld'
          : missing('scan failed'),
      'Gitleaks',
    );
  }
  const db = process.env.X402_REPORT_SKIP_STORES === '1' ? null : snapshot(run);
  const why = missing(
    'store probe omitted, unavailable, active writers, missing store or failed integrity check',
  );
  const runtime = (k, v) => add(10, k, db ? v : why, 'scripts/report-ledger.mjs');
  runtime('SQLite integrity / foreign keys / audit chain', 'PASS · ' + db?.events + ' events');
  runtime('Purchases', db?.states.map((r) => r.state + ' ' + r.n).join(', ') || 'None');
  runtime('Unresolved', 'Reservations ' + db?.reserved + ', authorizations ' + db?.pending);
  runtime(
    'Daily exposure · atomic',
    db?.day +
      ' · used including pending ' +
      db?.used +
      ' · remaining ' +
      (cfg.budget === null ? missing('configured daily limit unavailable') : cfg.budget - db?.used),
  );
  runtime(
    'Kill switch / clock vs persisted time',
    (db?.halted ? 'HALTED' : 'not halted') + ' / ' + (db?.clock ? 'PASS' : 'FAIL'),
  );
  runtime('Last audited policy digest', db?.policy);
  add(
    10,
    'Last externally anchored checkpoint',
    missing('no independent anchor supplied'),
    'packages/audit/index.ts',
  );
  if (db) add(6, 'Ledger-bound recipient', db.seller, 'control.seller · scripts/report-ledger.mjs');
  for (const name of [
    'README',
    'SECURITY',
    'THREAT_MODEL',
    'SECURITY_CASE',
    'SPEC_COMPLIANCE',
    'TEST_RESULTS',
    'INCIDENT_RESPONSE',
    'MAINNET_CHECKLIST',
    'RESIDUAL_RISKS',
    'INTEROP',
    'INJECTION_EVAL',
    'CASE_STUDY',
  ]) {
    const file = (['README', 'SECURITY'].includes(name) ? '' : 'docs/') + name + '.md';
    const date = paths.includes(file) ? git('log', '-1', '--format=%cs', '--', file) : null;
    add(
      13,
      file,
      date ? 'Present · ' + date : 'Absent · ' + missing('no tracked document'),
      'Last Git commit date',
    );
  }
  add(
    13,
    'README commands',
    'PASS at eeb06aa for the offline build, quickstart, verify, targeted mutation, chaos and drills group. See the separate container and report evidence.',
    'docs/TEST_RESULTS.md',
  );
  const rawReady = run('npm', ['run', '--silent', 'mainnet:readiness'], null, [2]);
  assert(rawReady, 'READINESS_FAILED');
  const ready = JSON.parse(rawReady);
  assert.equal(ready.head, commit);
  documents(add, db, ready);
  assert.equal(git('rev-parse', 'HEAD'), commit);
  for (const [cmd, exit] of commands) add(17, 'Exit ' + exit, cmd, 'Offline collector');
  add(
    17,
    'Local reads',
    'node scripts/report.mjs generate' +
      (withCode ? ' --with-code' : '') +
      ' · file references above are direct reads or static counts. No public endpoint calls.',
    'scripts/report.mjs',
  );
  add(
    17,
    'Release guard',
    'gitleaks dir --config <defaults> --gitleaks-ignore-path <empty> --ignore-gitleaks-allow --redact=100 --no-banner <staging>',
    'scripts/report-safe.mjs · temporary paths withheld',
  );
  const excerpt = withCode ? excerpts() : null;
  return render(
    {
      version: 1,
      generated,
      commit,
      mainnet: 'DISABLED',
      sections,
      codeSha256: excerpt ? sha(excerpt) : null,
    },
    excerpt,
  );
}
if (import.meta.main) {
  try {
    const [action, ...args] = process.argv.slice(2);
    assert(
      ['verify', 'generate'].includes(action) &&
        args.every((a) => action === 'generate' && ['--with-code', '--online'].includes(a)),
    );
    const dir = resolve('reports');
    const sizes =
      action === 'generate'
        ? publish(dir, () => collect(args.includes('--with-code')))
        : verify(dir);
    console.log('PASS · schema, redaction, canary and Gitleaks', sizes);
  } catch (error) {
    console.error(
      'FAIL · report withheld. Check reviewed sources, build, readiness and Gitleaks.',
      error.stack
        ?.split('\n')
        .filter((s) => s.includes('scripts/report'))
        .map((s) => s.match(/report[\w-]*\.mjs:\d+/)?.[0])
        .filter(Boolean)
        .join(' '),
    );
    process.exitCode = 1;
  }
}
