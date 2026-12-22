import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withFileLock } from '@future-agi/omega-core';
import { workspaceDirectory, workspaceFile } from './paths.js';
import { isDate, parseTasks, tomorrow } from './tasks.js';
import { runTeam } from './team.js';

export function publish(path, text) {
  const temp = `${path}.tmp`;
  writeFileSync(temp, text, { mode: 0o600, flush: true });
  renameSync(temp, path);
}

function loadProgress(path) {
  if (!existsSync(path)) return undefined;
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  if (!isDate(saved?.night) || typeof saved.checkpoint?.state?.input?.snapshot !== 'string') {
    throw new Error('Invalid digest checkpoint; restore the last good copy before continuing');
  }
  return saved;
}

function recordEvent(event, log, save) {
  const { kind, workflowRunId, nodeId, superstep, attempt, checkpoint } = event;
  log(kind, { workflowRunId, nodeId, superstep, attempt, phase: checkpoint?.phase });
  if (kind === 'workflow.checkpointed') save(checkpoint);
}

async function getPlan({ night, checkpoint, tasksFile, runs, workspaceRoot, log, save }) {
  // A process can die between the last Omega checkpoint and the Markdown rename.
  if (checkpoint?.completedNodeIds.includes('final')) return checkpoint.state.nodes.final;
  let input;
  if (!checkpoint) {
    log('tasks.read.started');
    const tasks = parseTasks(readFileSync(workspaceFile(tasksFile, workspaceRoot), 'utf8'));
    log('tasks.read.finished', { count: tasks.length });
    input = { snapshot: JSON.stringify({ date: tomorrow(night), tasks }) };
  }
  return runTeam({
    input, checkpoint, sessionId: `digest-${night}`, memoryFile: join(runs, `${night}.memory.json`),
    onEvent: event => recordEvent(event, log, save),
  });
}

export async function digest({ runs = 'runs', ...options }) {
  runs = workspaceDirectory(runs, options.workspaceRoot);
  return withFileLock(join(runs, 'digest.lock'), () => runLocked(runs, options), { staleMs: 300_000 });
}

async function runLocked(runs, { tasksFile, workspaceRoot, now = new Date(), hour = 0, onCheckpoint }) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError('NIGHTLY_HOUR_UTC must be an integer from 0 to 23');
  }
  const path = join(runs, 'checkpoint.json');
  const saved = loadProgress(path);
  const today = now.toISOString().slice(0, 10);
  const pending = saved && !saved.published;
  const night = pending ? saved.night : today;
  const log = (event, details = {}) => {
    const line = JSON.stringify({ timestamp: new Date().toISOString(), night, event, ...details });
    appendFileSync(join(runs, `${night}.jsonl`), `${line}\n`, { mode: 0o600, flush: true });
  };
  if (!pending && (saved?.night >= today || now.getUTCHours() < hour)) {
    log('digest.skipped');
    return 'No digest due';
  }

  let checkpoint = pending ? saved.checkpoint : undefined;
  const save = (next, published = false) => {
    publish(path, JSON.stringify({ night, checkpoint: next, published }));
    checkpoint = next;
    if (!published) onCheckpoint?.(next);
  };
  try {
    log(pending ? 'digest.resumed' : 'digest.started');
    const plan = await getPlan({ night, checkpoint, tasksFile, runs, workspaceRoot, log, save });
    const report = join(runs, `plan-${tomorrow(night)}.md`);
    log('report.started');
    publish(report, plan);
    log('report.finished');
    save(checkpoint, true);
    log('digest.finished');
    return report;
  } catch (error) {
    log('digest.failed', { error: error.code ?? error.name });
    throw error;
  }
}
