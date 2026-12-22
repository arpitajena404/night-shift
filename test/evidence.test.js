import assert from 'node:assert/strict';
import test from 'node:test';
import { verify } from '../src/evidence.js';

// Unit-test rows exist only in memory. The runner never accepts timestamps from a caller.
function fixture() {
  const rows = [];
  const start = Date.UTC(2026, 11, 20);
  function put(minute, event, data) {
    const at = new Date(start + minute * 60_000).toISOString();
    rows.push({ id: 'unit-test-only', mode: 'shift', at, event, ...data });
  }
  put(0, 'shift.started');
  for (let i = 0; i < 25; i++) {
    const pass = i + 1;
    put(i * 15, 'pass.started', { pass });
    for (const nodeId of ['input', 'scout', 'investigate', 'final']) {
      put(i * 15, 'workflow.step.finished', { pass, nodeId });
    }
    put(i * 15, 'pass.finished', { pass, source: 'test-only', tests: { status: 'passed', total: 1 } });
  }
  put(360, 'shift.finished', { restarts: 0 });
  return rows;
}

test('six-hour boundary and evidence failure modes', () => {
  assert.equal(verify(fixture()).elapsedMinutes, 360);
  assert.throws(() => verify([]), /uninterrupted/);
  assert.throws(() => verify(fixture().slice(1)), /uninterrupted/);
  for (const edit of [
    rows => { rows[1].mode = 'drill'; },
    rows => { rows[2].event = 'shift.resumed'; },
    rows => { rows.at(-1).restarts = 1; },
    rows => { rows.at(-1).at = '2026-12-23T18:30:00Z'; },
    rows => { rows[0].at = 'invalid'; },
    rows => { rows[6].source = 'changed'; },
    rows => { rows[6].tests.status = 'inconclusive'; },
    rows => { rows[7].at = rows[6].at; },
    rows => rows.splice(3, 1),
    rows => rows.splice(6, 1),
  ]) {
    const rows = fixture();
    edit(rows);
    assert.throws(() => verify(rows));
  }
});
