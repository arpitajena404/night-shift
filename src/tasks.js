const ranks = new Map([['high', 0], ['medium', 1], ['low', 2]]);

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export function tomorrow(night) {
  const date = new Date(night);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function normalizeTask(task, index) {
  const label = `Task ${index + 1}`;
  if (typeof task?.title !== 'string' || !task.title.trim()) {
    throw new Error(`${label} needs a non-empty title`);
  }
  const { done = false, priority = 'medium', due } = task;
  if (typeof done !== 'boolean') throw new TypeError(`${label}: done must be a boolean`);
  if (!ranks.has(priority)) throw new Error(`${label}: priority must be high, medium or low`);
  if (due !== undefined && !isDate(due)) throw new Error(`${label}: expected due as YYYY-MM-DD`);
  return { title: task.title.trim().replaceAll(/\s+/g, ' '), done, priority, due };
}

export function parseTasks(text) {
  const tasks = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!Array.isArray(tasks)) throw new TypeError('Expected a JSON array of tasks');
  return tasks.map((task, index) => normalizeTask(task, index));
}

export function prioritize({ date, tasks }) {
  const urgent = task => task.due && task.due <= date ? 1 : 0;
  const open = tasks.filter(task => !task.done);
  open.sort((a, b) => urgent(b) - urgent(a)
    || ranks.get(a.priority) - ranks.get(b.priority)
    || (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31'));
  return JSON.stringify({ date, open });
}

function checklistItem({ title, priority, due }, date) {
  const text = title.replaceAll(/[\\`*_{}[\]<>~&]/g, '\\$&');
  const label = due < date ? 'overdue' : 'due';
  const deadline = due ? `, ${label} ${due}` : '';
  return `- [ ] ${text} (${priority}${deadline})`;
}

export function writePlan({ date, open }) {
  const lines = [`# Plan for ${date}`, ''];
  if (open.length === 0) lines.push('No unfinished tasks.');
  const items = open.map(task => checklistItem(task, date));
  if (items.length) lines.push('## Start here', '', ...items.slice(0, 3));
  if (items.length > 3) lines.push('', '## Next up', '', ...items.slice(3));
  return lines.join('\n') + '\n';
}
