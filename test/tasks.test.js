import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTasks, prioritize, tomorrow, writePlan } from '../src/tasks.js';

test('orders open tasks by urgency, priority, then deadline; ties preserve input order', () => {
  const tasks = parseTasks(JSON.stringify([
    { title: 'Later', priority: 'high', due: '2027-03-11' },
    { title: 'Soon', priority: 'high', due: '2027-03-10' },
    { title: 'Done', done: true },
    { title: 'Overdue', priority: 'low', due: '2027-02-28' },
    { title: 'Due tomorrow', due: '2027-03-01' },
    { title: 'Unscheduled' },
    { title: 'Another one' },
  ]));
  const result = JSON.parse(prioritize({ date: '2027-03-01', tasks }));
  assert.deepEqual(result.open.map(task => task.title),
    ['Due tomorrow', 'Overdue', 'Soon', 'Later', 'Unscheduled', 'Another one']);
  const markdown = writePlan(result);
  assert.match(markdown, /medium, due 2027-03-01/);
  assert.match(markdown, /low, overdue 2027-02-28/);
  assert.match(markdown, /Soon.*\n\n## Next up\n\n- \[ \] Later/);
  assert.ok(!markdown.includes('Done'));
});

test('handles empty plans, calendar boundaries, BOM, and Markdown in titles', () => {
  assert.equal(tomorrow('2028-02-28'), '2028-02-29');
  assert.equal(tomorrow('2027-12-31'), '2028-01-01');
  const date = '2027-03-01';
  assert.match(writePlan({ date, open: [] }), /No unfinished tasks/);
  const open = parseTasks('\uFEFF[{"title":" **Call**\\n[home](link) "}]');
  assert.ok(writePlan({ date, open }).includes('\\*\\*Call\\*\\* \\[home\\](link)'));
});

test('rejects malformed lists and invalid task fields', () => {
  assert.throws(() => parseTasks('['), SyntaxError);
  assert.throws(() => parseTasks('{}'), /array/);
  for (const task of [null, {}, { title: ' ' }, { title: 1 }, { title: 'X', done: 'false' },
    { title: 'X', priority: 'urgent' }, { title: 'X', due: '2027-02-29' }, { title: 'X', due: 'today' }]) {
    assert.throws(() => parseTasks(JSON.stringify([task])), /Task 1/);
  }
});
