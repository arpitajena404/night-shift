import { runShift } from '../../src/shift.js';

await runShift({ runs: process.argv[2], workspaceRoot: process.argv[3], mode: 'drill' }, {
  display(entry) {
    if (entry.event === 'tests.started') process.kill(process.pid, 'SIGKILL');
  },
});
