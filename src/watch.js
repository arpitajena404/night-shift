import { runShift } from './shift.js';
import { evidence } from './evidence.js';

const [mode, ...flags] = process.argv.slice(2);
const runs = process.env.RUNS_DIR || 'runs';
function display({ at, event, pass, nodeId, next, tests, gate, zone, id }) {
  const details = [nodeId, zone, tests?.status, gate?.status, next?.join(','), pass ? '' : id];
  console.log(`${at}  ${pass ?? '-'}  ${event}  ${details.filter(Boolean).join(' ')}`);
}

try {
  if (mode === 'evidence') {
    console.log(evidence(runs));
  } else {
    if (flags.some(flag => !['--fresh', '--tirion'].includes(flag))) throw new Error('Unexpected option');
    const dir = await runShift({ mode, runs, projectKey: process.env.SONAR_PROJECT_KEY,
      useTirion: flags.includes('--tirion'), fresh: flags.includes('--fresh') }, { display });
    console.log(`Open morning.md and events.jsonl in ${dir}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
