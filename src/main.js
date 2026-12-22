import { digest } from './digest.js';

try {
  const result = await digest({
    tasksFile: process.env.TASKS_FILE || 'tasks.json',
    runs: process.env.RUNS_DIR || 'runs',
    hour: process.argv.includes('--nightly') ? Number(process.env.NIGHTLY_HOUR_UTC || 20) : 0,
  });
  console.log(result);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
