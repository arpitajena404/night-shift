import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspaceDirectory } from './paths.js';
import { interval, totalPasses } from './shift.js';

const opens = Date.parse('2026-12-17T00:01:00+05:30');
const closes = Date.parse('2026-12-24T00:00:00+05:30');
const duration = (totalPasses - 1) * interval;

function checkPass(rows, index) {
  const number = index + 1;
  const matching = rows.filter(row => row.pass === number);
  const names = matching.filter(row => row.event === 'workflow.step.finished').map(row => row.nodeId);
  const last = matching.at(-1);
  if (matching[0]?.event !== 'pass.started' || last?.event !== 'pass.finished'
      || names.join(',') !== 'input,scout,investigate,final') throw new Error(`Missing Omega work for pass ${number}`);
  if (!['passed', 'failed'].includes(last.tests?.status) || !last.tests.total || last.changed) {
    throw new Error(`No conclusive test result for pass ${number}`);
  }
  return Date.parse(matching[0].at);
}

export function verify(rows) {
  const first = rows[0];
  const last = rows.at(-1);
  if (first?.event !== 'shift.started' || last?.event !== 'shift.finished' || last.restarts !== 0) {
    throw new Error('Need one finished, uninterrupted shift. Do not combine runs.');
  }
  const events = rows.filter(row => row.event === 'pass.finished');
  if (events.length !== totalPasses || new Set(events.map(row => row.source)).size !== 1) {
    throw new Error('Expected 25 passes on one source snapshot');
  }
  let previous = opens;
  for (const row of rows) {
    const time = Date.parse(row.at);
    if (row.mode !== 'shift' || row.id !== first.id || row.event === 'shift.resumed'
        || !Number.isFinite(time) || time < previous || time >= closes) {
      throw new Error('Mixed runs, restart or timestamp outside the event window');
    }
    previous = time;
  }
  const starts = events.map((_, i) => checkPass(rows, i));
  const elapsed = Date.parse(last.at) - Date.parse(first.at);
  const gaps = starts.slice(1).map((time, i) => time - starts[i]);
  if (elapsed < duration || gaps.some(gap => gap < interval - 1000 || gap > interval + 120_000)) {
    throw new Error('Short run or irregular cadence. Check sleep and clock settings.');
  }
  return { from: first.at, to: last.at, elapsedMinutes: Math.floor(elapsed / 60_000), passes: events.length };
}

export function evidence(runs, workspaceRoot = process.cwd()) {
  const safeRuns = workspaceDirectory(runs, workspaceRoot);
  const root = join(safeRuns, 'watch', 'shift');
  const pointer = join(root, 'latest.json');
  if (!existsSync(pointer)) throw new Error('No six-hour shift started. Drill logs are not evidence.');
  const { id } = JSON.parse(readFileSync(pointer, 'utf8'));
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid shift pointer');
  const file = join(root, id, 'events.jsonl');
  const rows = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  return { file, ...verify(rows) };
}
