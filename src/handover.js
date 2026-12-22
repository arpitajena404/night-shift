import { spawnSync } from 'node:child_process';
import { prioritize, writePlan } from './tasks.js';

export function triage(result) {
  const { changed, tests, retry, gate, lint } = result;
  const tasks = [];
  const add = (title, priority = 'high') => tasks.push({ title, priority });
  if (changed) add('Source changed mid-pass. Reproduce from a clean checkout before comparing.');
  if (gate.status === 'ERROR') add(`Resolve SonarQube main gate failures: ${gate.metrics.join(', ') || 'inspect conditions'}`);
  else if (gate.status !== 'OK') add(`Verify main on SonarQube Cloud: ${gate.status}. Do not assume a pass.`, 'medium');
  for (const issue of lint.first) add(`Review ${issue.file}:${issue.line} (${issue.rule}) in Tirion`);
  if (tests.status === 'inconclusive') add(`Restore test runner: ${tests.reason}`);
  for (const name of tests.failed ?? []) {
    const flaky = !changed && retry?.status === 'passed';
    const kind = flaky ? 'Intermittent on immediate retry' : 'Investigate test failure';
    add(`${kind}: ${name} (${result.zone}, concurrency ${result.concurrency})`);
  }
  return tasks;
}

export function buildBrief(passes) {
  const last = passes.at(-1);
  const distinct = new Map();
  for (const pass of passes) {
    for (const task of pass.tasks) distinct.set(task.title, task);
  }
  const latest = new Set(last.tasks.map(task => task.title));
  const current = [...distinct.values()].filter(task => latest.has(task.title));
  const earlier = [...distinct.keys()].filter(title => !latest.has(title));
  const date = last.at.slice(0, 10);
  const ranked = JSON.parse(prioritize({ date, tasks: current }));
  const actions = writePlan(ranked).split('\n').slice(2).join('\n').replaceAll('## ', '### ');
  return { actions, earlier };
}

export function counts(passes) {
  return {
    passes: passes.length,
    cleanTestRuns: passes.filter(p => p.tests.status === 'passed' && !p.changed).length,
    testFailures: passes.filter(p => p.tests.status === 'failed').length,
    recoveredOnRetry: passes.filter(p => !p.changed && p.retry?.status === 'passed').length,
    inconclusive: passes.filter(p => p.changed || p.tests.status === 'inconclusive').length,
    lintFindingsLast: passes.at(-1).lint.count,
    mainGateLast: passes.at(-1).gate.status,
  };
}

export function review(passes, invoke = spawnSync) {
  const prompt = 'Review these overnight Node test counts. Give a two-sentence diagnosis and the next check. '
    + 'Use only this JSON. Do not use tools or infer a fix or a green release. ' + JSON.stringify(counts(passes));
  const result = invoke('tirion', ['--mode', 'ask', '--deny-tool', '*', '--no-subagents',
    '--no-memory-auto-save', '--ephemeral', '--prompt-permission-mode', 'fail-on-ask',
    '--timeout', '90', '--max-output-tokens', '600', '--prompt', prompt],
  { encoding: 'utf8', timeout: 110_000, stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.status !== 0 || !result.stdout?.trim()) return 'Unavailable. No model verdict recorded.';
  return result.stdout.trim().slice(0, 1400);
}

export function handover(state) {
  const { passes, started, mode, restarts, finished } = state;
  const summary = counts(passes);
  const { earlier, actions } = buildBrief(passes);
  const last = passes.at(-1);
  const lines = [
    '# Night Shift / Morning handover', '',
    `**${mode} · ${finished ? 'finished' : 'in progress'}** | ${started} → ${finished ?? last.at}`,
    '', `**${summary.cleanTestRuns}/${passes.length} clean test runs** · ${summary.testFailures} failed first attempts · ${summary.recoveredOnRetry} cleared on retry · ${summary.inconclusive} inconclusive · ${restarts} restarts`,
    '', `SonarJS: ${last.lint.count} latest findings across ${last.lint.files} files. SonarQube Cloud main: **${last.gate.status}** (branch observation, not proof for the local snapshot).`,
    '', 'Read-only watch: no source changes, merges or claimed fixes.', '',
    '## Needs you now', '', actions, '## Earlier signals not present on the last pass', '',
    earlier.length ? 'Not necessarily fixed — compare environments in the log.' : 'None.',
    ...earlier.map(item => `    ${item}`), '',
    '## Flight recorder', '', '| Pass | UTC end | Zone / workers | Source | Tests | Retry | Lint | Main gate |',
    '|---:|---|---|---|---|---|---:|---|',
  ];
  for (const p of passes) {
    const outcome = p.changed ? 'source changed' : p.tests.status;
    lines.push(`| ${p.pass} | ${p.at} | ${p.zone} / ${p.concurrency} | ${p.source.slice(0, 10)} | ${outcome} | ${p.retry?.status ?? '—'} | ${p.lint.count} | ${p.gate.status} |`);
  }
  const failures = passes.filter(p => p.tests.status !== 'passed');
  if (failures.length) {
    lines.push('', '## Reproduce a failed profile (PowerShell)', '', '```powershell');
    for (const p of failures) {
      lines.push(`# Pass ${p.pass} · ${p.at}`, `$env:TZ='${p.zone}'`,
        `node --test --test-concurrency=${p.concurrency} test/tasks.test.js test/digest.test.js`);
    }
    lines.push('```');
  }
  lines.push('', 'See [step log](events.jsonl) for attempts, failing tests and source fingerprints.', '');
  if (state.review) lines.push('## Tirion advisory (not a gate)', '', ...state.review.split('\n').map(line => `    ${line}`), '');
  return lines.join('\n');
}
