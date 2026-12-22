import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { digest } from '../src/digest.js';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'omega-digest-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runs = join(dir, 'runs');
  const tasksFile = join(dir, 'tasks.json');
  writeFileSync(tasksFile, '[{"title":"Buy milk"},{"title":"Done","done":true}]');
  const now = new Date('2027-01-31T20:00:00Z');
  const log = () => readFileSync(join(runs, '2027-01-31.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const checkpoint = () => JSON.parse(readFileSync(join(runs, 'checkpoint.json'), 'utf8'));
  return { options: { runs, tasksFile, workspaceRoot: dir, now, hour: 20 }, log, checkpoint };
}

function steps(log) {
  return log().filter(row => row.event === 'workflow.step.started').map(row => row.nodeId);
}

test('the CLI loads the configured task file and writes a dated report', t => {
  const { options: { runs, tasksFile } } = fixture(t);
  const config = join(dirname(runs), '.env');
  writeFileSync(config, 'TASKS_FILE=tasks.json\nRUNS_DIR=runs\nNIGHTLY_HOUR_UTC=0\n');
  const env = { ...process.env };
  delete env.TASKS_FILE;
  delete env.RUNS_DIR;
  delete env.NIGHTLY_HOUR_UTC;
  const cli = join(import.meta.dirname, '../src/main.js');
  const child = spawnSync(process.execPath, ['--env-file=.env', cli, '--nightly'], {
    cwd: dirname(tasksFile), env, encoding: 'utf8', timeout: 90_000,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  const report = child.stdout.trim();
  assert.equal(report, join(runs, 'plan-2026-12-23.md'));
  assert.match(readFileSync(report, 'utf8'), /Buy milk/);
});

test('a killed process resumes the original night and snapshot without rerunning the prioritizer', t => {
  const { options, log, checkpoint } = fixture(t);
  const { runs, tasksFile, now } = options;
  const child = spawnSync(process.execPath, [join(import.meta.dirname, 'fixtures/interrupt.js'),
    runs, tasksFile, dirname(runs), now.toISOString()], { timeout: 90_000, encoding: 'utf8' });
  assert.ifError(child.error);
  assert.notEqual(child.status, 0, child.stderr);
  assert.deepEqual(checkpoint().checkpoint.nextNodeIds, ['plan']);
  rmSync(tasksFile);
  return verifyRestart({ options, log, checkpoint });
});

async function verifyRestart({ options, log, checkpoint }) {
  const report = await digest({ ...options, now: new Date('2027-02-01T02:00:00Z') });
  assert.equal(report, join(options.runs, 'plan-2027-02-01.md'));
  assert.match(readFileSync(report, 'utf8'), /Buy milk/);
  assert.deepEqual(steps(log), ['input', 'prioritize', 'plan', 'final']);
  assert.ok(log().some(row => row.event === 'digest.resumed'));
  assert.equal(checkpoint().published, true);
}

test('early, concurrent and repeated ticks run at most once; the next night reads fresh tasks', async t => {
  const { options, log } = fixture(t);
  assert.equal(await digest({ ...options, hour: 21 }), 'No digest due');
  const results = await Promise.all([digest(options), digest(options)]);
  assert.ok(results.includes('No digest due'));
  assert.equal(await digest(options), 'No digest due');
  assert.deepEqual(steps(log), ['input', 'prioritize', 'plan', 'final']);
  for (const row of log()) assert.equal(new Date(row.timestamp).toISOString(), row.timestamp);
  assert.ok(!JSON.stringify(log()).includes('Buy milk'));
  writeFileSync(options.tasksFile, '[]');
  const report = await digest({ ...options, now: new Date('2027-02-01T20:00:00Z') });
  assert.match(readFileSync(report, 'utf8'), /Plan for 2027-02-02\n\nNo unfinished tasks/);
});

test('a failed report rename can be retried without running either agent again', async t => {
  const { options, log, checkpoint } = fixture(t);
  const report = join(options.runs, 'plan-2027-02-01.md');
  mkdirSync(report, { recursive: true });
  await assert.rejects(digest(options), /rename/);
  assert.equal(checkpoint().published, false);
  assert.equal(log().at(-1).event, 'digest.failed');
  rmSync(report, { recursive: true });
  assert.equal(await digest(options), report);
  assert.match(readFileSync(report, 'utf8'), /Buy milk/);
  assert.deepEqual(steps(log), ['input', 'prioritize', 'plan', 'final']);
});

test('invalid config, input and damaged progress fail closed', async t => {
  const { options, log } = fixture(t);
  await assert.rejects(digest({ ...options, hour: 24 }), RangeError);
  writeFileSync(options.tasksFile, '{}');
  await assert.rejects(digest(options), /array/);
  assert.equal(log().at(-1).event, 'digest.failed');
  writeFileSync(join(options.runs, 'checkpoint.json'), '{}');
  await assert.rejects(digest(options), /Invalid digest checkpoint/);
});
