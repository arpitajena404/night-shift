import { digest } from '../../src/digest.js';

const [, , runs, tasksFile, workspaceRoot, time] = process.argv;
await digest({
  runs, tasksFile, workspaceRoot, now: new Date(time),
  onCheckpoint(checkpoint) {
    if (checkpoint.nextNodeIds.includes('plan')) process.kill(process.pid, 'SIGKILL');
  },
});
