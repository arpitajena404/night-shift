import { digest } from '../../src/digest.js';

const [, , runs, tasksFile, time] = process.argv;
await digest({
  runs, tasksFile, now: new Date(time),
  onCheckpoint(checkpoint) {
    if (checkpoint.nextNodeIds.includes('plan')) process.kill(process.pid, 'SIGKILL');
  },
});
