import assert from 'node:assert/strict';
import { read, sha } from './report-safe.mjs';

// Do not forward scanner messages, paths, package names or arbitrary fields into reports.
const jobs = [
  'semgrep-rules',
  'semgrep-planner',
  'osv',
  'hadolint',
  'trivy-runtime',
  'dockle-runtime',
  'trivy-alternative',
  'dockle-alternative',
];
export function severityCounts(name, data) {
  const tool = name.split('-')[0];
  let levels;
  if (tool === 'semgrep') {
    assert(data.paths.scanned.length > 0 && data.errors.length === 0);
    levels = data.results.map((x) => x.extra.severity);
  } else if (tool === 'osv') {
    levels = data.results.flatMap((r) =>
      r.packages.flatMap((p) =>
        p.vulnerabilities.map((v) => v.database_specific?.severity ?? 'unknown'),
      ),
    );
  } else if (tool === 'hadolint') {
    levels = data.map((x) => x.level);
  } else if (tool === 'trivy') {
    assert(data.Results.some((x) => x.Class === 'os-pkgs'));
    levels = data.Results.flatMap((r) => (r.Vulnerabilities ?? []).map((v) => v.Severity));
  } else {
    assert(tool === 'dockle' && data.summary);
    levels = data.details.map((x) => x.level);
  }
  const counts = Object.fromEntries(
    {
      trivy: 'critical high medium low',
      osv: 'critical high moderate medium low',
      semgrep: 'error warning info',
      hadolint: 'error warning info style',
      dockle: 'fatal warn info skip pass',
    }[tool]
      .split(' ')
      .concat('unknown')
      .map((k) => [k, 0]),
  );
  for (const level of levels) {
    const k = String(level).toLowerCase();
    counts[Object.hasOwn(counts, k) ? k : 'unknown']++;
  }
  if (tool === 'dockle') {
    // Dockle omits successful checks from details. Never turn a malformed
    // summary or an incomplete list of findings into a clean scan.
    for (const key of ['fatal', 'warn', 'info', 'skip', 'pass']) {
      const value = data.summary[key];
      assert(Number.isSafeInteger(value) && value >= 0);
      if (key === 'pass') counts.pass = value;
      else assert.equal(counts[key], value);
    }
  }
  return counts;
}
export function currentScans(add, head, dirty, load = read) {
  const root = 'artifacts/' + head + '/';
  let idx;
  try {
    assert(!dirty);
    idx = JSON.parse(load(root + 'index.json'));
  } catch {
    /* Missing or dirty captures remain blocked. */
  }
  for (const name of jobs) {
    const path = root + name + '.json';
    let result = 'BLOCKED · no matching complete export';
    try {
      const item = idx[name],
        tool = name.split('-')[0];
      assert(
        item.head === head &&
          item.status === 'PASS' &&
          item.tool === tool &&
          /@sha256:[0-9a-f]{64}$/.test(item.image),
      );
      if (['trivy', 'dockle'].includes(tool)) assert(/^sha256:[a-f0-9]{64}$/.test(item.subject));
      const raw = load(path);
      assert(sha(raw) === item.digest);
      const counts = severityCounts(name, JSON.parse(raw));
      const findings = Object.entries(counts).some(
        ([k, n]) => !['pass', 'skip'].includes(k) && n > 0,
      );
      result =
        (findings
          ? 'FAIL · triage open'
          : counts.skip
            ? 'BLOCKED · skipped checks'
            : 'PASS · no findings') +
        ' · ' +
        Object.entries(counts)
          .map(([k, n]) => k + ' ' + n)
          .join(', ');
    } catch {
      /* A failed parser never counts as a clean scan. */
    }
    add(9, 'Current ' + name, result, path);
  }
  let status = 'BLOCKED · no matching CycloneDX inventory';
  try {
    assert(!dirty);
    const sbom = JSON.parse(load(root + 'sbom.cdx.json'));
    assert(
      sbom.bomFormat === 'CycloneDX' &&
        Array.isArray(sbom.components) &&
        sbom.components.length &&
        sbom.metadata.properties.some((p) => p.name === 'x402:git:commit' && p.value === head),
    );
    status = 'PASS · ' + sbom.components.length + ' components';
  } catch {
    /* Never borrow a different revision's SBOM. */
  }
  add(9, 'SBOM', status, root + 'sbom.cdx.json');
}
