import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { ESLint } from 'eslint';

const zones = ['UTC', 'Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Kiritimati'];
const suites = ['test/tasks.test.js', 'test/digest.test.js'];
const files = [...suites, 'test/fixtures/interrupt.js', 'src/tasks.js', 'src/digest.js',
  'src/team.js', 'src/main.js', 'src/probes.js', 'src/shift.js', 'src/watch-team.js', 'src/watch.js',
  'src/handover.js', 'src/evidence.js', 'package.json', 'package-lock.json', 'eslint.config.js'];

export function fingerprint() {
  const hash = createHash('sha256').update(process.version);
  for (const file of files) hash.update(file).update(readFileSync(file));
  return hash.digest('hex');
}

export async function gateStatus(key, request = fetch) {
  if (!key) return { status: 'NOT_CONFIGURED' };
  if (!/^[\w.:-]{1,200}$/.test(key)) return { status: 'INVALID_KEY' };
  const url = new URL('https://sonarcloud.io/api/qualitygates/project_status');
  url.searchParams.set('projectKey', key);
  url.searchParams.set('branch', 'main');
  try {
    const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return { status: 'UNAVAILABLE', http: response.status };
    const { projectStatus } = await response.json();
    const status = projectStatus?.status;
    if (!['OK', 'ERROR', 'WARN', 'NONE'].includes(status)) return { status: 'UNKNOWN' };
    const metrics = (projectStatus.conditions ?? [])
      .filter(item => item.status === 'ERROR' && /^\w{1,60}$/.test(item.metricKey))
      .map(item => item.metricKey);
    return { status, metrics };
  } catch {
    return { status: 'UNAVAILABLE' };
  }
}

export async function scout({ pass, projectKey }, log) {
  const source = fingerprint();
  log('sonar.started');
  const gate = await gateStatus(projectKey);
  log('sonar.finished', { gate });
  log('lint.started');
  const results = await new ESLint().lintFiles(['src', 'test']);
  const issues = results.flatMap(result => result.messages.map(message => ({
    file: relative(process.cwd(), result.filePath).replaceAll('\\', '/'),
    line: message.line, rule: message.ruleId ?? 'parse-error',
  })));
  const lint = { files: results.length, count: issues.length, first: issues.slice(0, 5) };
  log('lint.finished', { lint });
  const zone = zones[(pass - 1) % zones.length];
  const concurrency = Math.floor((pass - 1) / zones.length) % 2 + 1;
  return { source, gate, lint, zone, concurrency };
}

export function testOutcome({ status, stdout, error }) {
  if (error || !stdout) return { status: 'inconclusive', reason: error?.code ?? 'no-output' };
  const rows = [...stdout.matchAll(/^(not ok|ok) (\d+) - (.+)$/gm)];
  const total = Number(/^# tests (\d+)/m.exec(stdout)?.[1]);
  const passed = Number(/^# pass (\d+)/m.exec(stdout)?.[1]);
  const failed = rows.filter(row => row[1] === 'not ok').map(row => row[3].slice(0, 140));
  if (!total || rows.length !== total || passed + failed.length !== total) {
    return { status: 'inconclusive', reason: 'incomplete-tap' };
  }
  if (status === 0 && passed === total) return { status: 'passed', total, passed, failed };
  if (status !== 0 && failed.length) return { status: 'failed', total, passed, failed };
  return { status: 'inconclusive', reason: 'exit-mismatch' };
}

function runTests({ zone, concurrency }) {
  const env = { TZ: zone };
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const result = spawnSync(process.execPath, [
    '--test', '--test-reporter=tap', `--test-concurrency=${concurrency}`, ...suites,
  ], { encoding: 'utf8', timeout: 180_000, env });
  return testOutcome(result);
}

export function investigate(plan, log, run = runTests) {
  const { zone, concurrency, source } = plan;
  function sample(attempt) {
    log('tests.started', { zone, concurrency, attempt });
    const start = performance.now();
    const outcome = run(plan);
    log('tests.finished', { attempt, outcome, durationMs: Math.round(performance.now() - start) });
    return outcome;
  }
  const tests = sample(1);
  const retry = tests.status === 'failed' ? sample(2) : undefined;
  const changed = source !== fingerprint();
  return { ...plan, tests, retry, changed };
}
