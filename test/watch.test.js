import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { gateStatus, investigate, testOutcome, fingerprint } from '../src/probes.js';
import { runShift } from '../src/shift.js';
import { watchPass } from '../src/watch-team.js';
import { counts, handover, review, triage } from '../src/handover.js';
import { evidence } from '../src/evidence.js';

const clean = { status: 'passed', passed: 1, total: 1, failed: [] };
const fail = { status: 'failed', passed: 0, total: 1, failed: ['calendar rollover'] };
const plan = { zone: 'UTC', concurrency: 1, source: fingerprint(), gate: { status: 'OK' }, lint: { files: 2, count: 0, first: [] } };
const quiet = () => undefined;

function sandbox(t) {
  const runs = mkdtempSync(join(tmpdir(), 'watch-'));
  t.after(() => rmSync(runs, { recursive: true, force: true }));
  return runs;
}

test('real kill in investigator resumes saved scout without rerunning lint or gate', async t => {
  const runs = sandbox(t);
  const child = spawnSync(process.execPath, [join(import.meta.dirname, 'fixtures/stop-watch.js'), runs, dirname(runs)],
    { timeout: 120_000, encoding: 'utf8' });
  assert.ifError(child.error);
  assert.notEqual(child.status, 0, child.stderr);
  const dir = await runShift({ runs, workspaceRoot: dirname(runs), mode: 'drill' }, {
    display: quiet,
    execute: options => watchPass(options, {
      inspect: () => assert.fail('Scout ran twice'),
      check: saved => ({ ...saved, tests: clean, changed: false }),
    }),
  });
  const records = readFileSync(join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const starts = records.filter(row => row.event === 'workflow.step.started');
  assert.deepEqual(starts.map(row => row.nodeId), ['input', 'scout', 'investigate', 'investigate', 'final']);
  assert.equal(records.filter(row => row.event === 'lint.finished').length, 1);
  assert.equal(records.at(-1).restarts, 1);
  assert.match(readFileSync(join(dir, 'morning.md'), 'utf8'), /NOT_CONFIGURED/);
  assert.throws(() => evidence(runs, dirname(runs)), /Drill logs/);
});

test('an interrupted check is retriable, with optional review isolated from the source', async t => {
  const runs = sandbox(t);
  const opts = { runs, workspaceRoot: dirname(runs), mode: 'drill', useTirion: true };
  const execute = async () => ({ ...plan, tests: clean, tasks: [] });
  await assert.rejects(runShift(opts, { display: quiet, execute: () => { throw new Error('test interruption'); } }), /interruption/);
  const dir = await runShift(opts, { display: quiet, execute, advise: () => 'No changes recommended' });
  const saved = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  assert.equal(saved.review, 'No changes recommended');
  const next = await runShift({ runs, workspaceRoot: dirname(runs), mode: 'drill' }, { display: quiet, execute });
  assert.notEqual(next, dir);
  await assert.rejects(runShift({ runs, mode: 'other' }), /shift or drill/);
});

test('SonarQube requests main only; API errors and absent configuration never imply success', async () => {
  assert.equal((await gateStatus('')).status, 'NOT_CONFIGURED');
  assert.equal((await gateStatus('../other')).status, 'INVALID_KEY');
  const response = projectStatus => async () => ({ ok: true, json: async () => ({ projectStatus }) });
  const gate = await gateStatus('project', async url => {
    assert.equal(url.hostname, 'sonarcloud.io');
    assert.equal(url.searchParams.get('branch'), 'main');
    return response({ status: 'ERROR', conditions: [{ status: 'ERROR', metricKey: 'coverage' }] })();
  });
  assert.deepEqual(gate, { status: 'ERROR', metrics: ['coverage'] });
  assert.equal((await gateStatus('p', response({ status: 'OK' }))).status, 'OK');
  assert.equal((await gateStatus('p', response({}))).status, 'UNKNOWN');
  assert.equal((await gateStatus('p', async () => ({ ok: false, status: 404 }))).http, 404);
  assert.equal((await gateStatus('p', async () => { throw new Error('offline'); })).status, 'UNAVAILABLE');
});

test('TAP: skips, crashes and truncated output cannot count as green', () => {
  const ok = 'ok 1 - calendar rollover\n# tests 1\n# pass 1\n';
  assert.deepEqual(testOutcome({ status: 0, stdout: ok }), clean);
  assert.deepEqual(testOutcome({ status: 1, stdout: 'not ' + ok.replace('pass 1', 'pass 0') }), fail);
  for (const stdout of ['', ok.replace('pass 1', 'pass 0'), 'ok 1 - incomplete']) {
    assert.equal(testOutcome({ status: 0, stdout }).status, 'inconclusive');
  }
  assert.equal(testOutcome({ status: 1, stdout: ok }).reason, 'exit-mismatch');
});

test('retry keeps the first failure; distinct owners see actionable, qualified results', () => {
  const samples = [fail, clean];
  const row = investigate(plan, quiet, () => samples.shift());
  assert.equal(row.tests.status, 'failed');
  assert.equal(row.retry.status, 'passed');
  assert.match(triage(row)[0].title, /Intermittent/);
  const unstable = { ...row, changed: true, gate: { status: 'ERROR', metrics: ['coverage'] },
    lint: { count: 1, first: [{ file: 'src/tasks.js', line: 2, rule: 'example' }] } };
  assert.match(triage(unstable).at(-1).title, /Investigate/);
  const passes = [unstable, row, { ...plan, tests: clean }].map((p, i) => ({
    ...p, pass: i + 1, at: new Date().toISOString(), tasks: triage(p),
  }));
  const report = handover({ passes, mode: 'drill', started: passes[0].at, restarts: 0 });
  assert.match(report, /Not necessarily fixed/);
  assert.match(report, /--test-concurrency=1/);
  assert.match(report, /coverage/);
  assert.equal(counts(passes).recoveredOnRetry, 1);
  assert.equal(review(passes, (command, args) => {
    assert.equal(command, 'tirion');
    assert.ok(args.includes('fail-on-ask'));
    assert.ok(!args.at(-1).includes('calendar rollover'));
    return { status: 0, stdout: 'Check the environment' };
  }), 'Check the environment');
  assert.match(review(passes, () => ({ status: 1 })), /Unavailable/);
});
