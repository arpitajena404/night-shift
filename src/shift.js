import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { withFileLock } from '@future-agi/omega-core';
import { workspaceDirectory } from './paths.js';
import { publish } from './digest.js';
import { handover, review } from './handover.js';
import { watchPass } from './watch-team.js';

export const interval = 15 * 60_000;
export const totalPasses = 25; // Initial observation plus 24 real fifteen-minute intervals.
const timestamp = () => new Date().toISOString();
const read = path => JSON.parse(readFileSync(path, 'utf8'));

function openShift(root, { mode, fresh, projectKey, useTirion }) {
  const pointer = join(root, 'latest.json');
  if (!fresh && existsSync(pointer)) {
    const { id } = read(pointer);
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid shift pointer');
    const dir = join(root, id);
    const state = read(join(dir, 'state.json'));
    if (!state.finished) return { dir, state, resuming: true };
  }
  const id = randomUUID();
  const dir = join(root, id);
  mkdirSync(dir, { mode: 0o700 });
  const state = { id, mode, started: timestamp(), restarts: 0, passes: [], projectKey, useTirion };
  publish(join(dir, 'state.json'), JSON.stringify(state));
  publish(pointer, JSON.stringify({ id }));
  return { dir, state, resuming: false };
}

function eventWriter(dir, state, display) {
  const path = join(dir, 'events.jsonl');
  return (event, details = {}) => {
    const entry = { at: timestamp(), id: state.id, mode: state.mode, event, ...details };
    appendFileSync(path, JSON.stringify(entry) + '\n', { mode: 0o600, flush: true });
    display(entry);
  };
}

async function onePass(session, execute) {
  const { dir, state, save, log } = session;
  const pass = state.passes.length + 1;
  const record = (event, data) => log(event, { pass, ...data });
  const checkpoint = state.checkpoint;
  record(checkpoint ? 'pass.resumed' : 'pass.started', { next: checkpoint?.nextNodeIds });
  const result = await execute({
    input: { pass, projectKey: state.projectKey }, checkpoint, log: record,
    sessionId: `${state.id}-${pass}`, memoryFile: join(dir, `pass-${pass}.memory.json`),
    save: next => {
      state.checkpoint = next;
      save();
    },
  });
  const row = { pass, at: timestamp(), ...result };
  state.passes.push(row);
  delete state.checkpoint;
  save();
  const { source, zone, concurrency, tests, retry, gate, lint, changed } = result;
  record('pass.finished', { source, zone, concurrency, tests, retry, gate, lint, changed });
  publish(join(dir, 'morning.md'), handover(state));
}

function finish({ dir, state, save, log }, advise) {
  if (state.useTirion && !state.reviewAttempted) {
    state.reviewAttempted = true;
    save(); // At most one request, even if the provider never returns.
    log('tirion.started');
    state.review = advise(state.passes);
    save();
    log('tirion.finished', { available: !state.review.startsWith('Unavailable') });
  }
  state.finished = timestamp();
  publish(join(dir, 'morning.md'), handover(state));
  log('shift.finished', { passes: state.passes.length, restarts: state.restarts });
  save();
}

async function monitor(session, { execute = watchPass, advise = review }) {
  const { dir, state, save, log, resuming } = session;
  if (resuming) state.restarts++;
  save();
  log(resuming ? 'shift.resumed' : 'shift.started', {
    node: process.version, projectKey: state.projectKey, next: state.checkpoint?.nextNodeIds,
  });
  const target = state.mode === 'shift' ? totalPasses : 1;
  try {
    while (state.passes.length < target) {
      const start = performance.now();
      await onePass(session, execute);
      if (state.passes.length < target) {
        log('shift.waiting', { nextPass: state.passes.length + 1 });
        while (performance.now() - start < interval) await sleep(interval - (performance.now() - start));
      }
    }
    finish(session, advise);
    return dir;
  } catch (error) {
    log('shift.failed', { code: error.code ?? error.name });
    throw error;
  }
}

export async function runShift(options, services = {}) {
  const { runs: requestedRuns, mode } = options;
  if (!['shift', 'drill'].includes(mode)) throw new Error('Expected shift or drill');
  const runs = workspaceDirectory(requestedRuns, options.workspaceRoot);
  const root = workspaceDirectory(join(runs, 'watch', mode), options.workspaceRoot);
  return withFileLock(join(root, 'watch.lock'), async () => {
    const session = openShift(root, options);
    const { dir, state } = session;
    const save = () => publish(join(dir, 'state.json'), JSON.stringify(state));
    const log = eventWriter(dir, state, services.display ?? console.log);
    return monitor({ ...session, log, save }, services);
  }, { timeoutMs: 1500, staleMs: 24 * 60 * 60_000 });
}
