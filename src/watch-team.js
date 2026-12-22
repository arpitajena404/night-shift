import { agent } from '@future-agi/omega-sdk';
import { agentStep, defineWorkflow, inputStep, outputStep } from '@future-agi/omega-core';
import { runPair } from './team.js';
import { investigate, scout } from './probes.js';
import { triage } from './handover.js';

const inspector = agent({
  name: 'Quality scout', model: 'repo-scout', tools: [], memory: 'session',
  instructions: 'Inspect local SonarJS results and the main gate. Select a repeatable timezone and worker count.',
}).spec;
const investigator = agent({
  name: 'Reliability investigator', model: 'test-triage', tools: [], memory: 'session',
  instructions: 'Run the selected test profile. Retry failures once and turn evidence into maintainer tasks.',
}).spec;
const graph = defineWorkflow({
  id: 'reliability-watch', name: 'Reliability watch', steps: [
    inputStep(),
    agentStep('scout', inspector, { inputFrom: 'input.snapshot' }),
    agentStep('investigate', investigator, { inputFrom: 'nodes.scout.content' }),
    outputStep('final', { inputFrom: 'nodes.investigate.content' }),
  ],
}).workflow;

export async function watchPass({ input, checkpoint, log, save, memoryFile, sessionId },
  { inspect = scout, check = investigate } = {}) {
  if (checkpoint?.completedNodeIds.includes('final')) return JSON.parse(checkpoint.state.nodes.final);
  const handlers = [
    async request => JSON.stringify(await inspect(request, log)),
    async plan => {
      const result = await check(plan, log);
      return JSON.stringify({ ...result, tasks: triage(result) });
    },
  ];
  const output = await runPair(graph, [inspector, investigator], handlers, {
    input: { snapshot: JSON.stringify(input) }, checkpoint, memoryFile, sessionId,
    onEvent({ kind, nodeId, workflowRunId, checkpoint: next }) {
      if (next) save(next);
      log(kind, { nodeId, workflowRunId, phase: next?.phase, next: next?.nextNodeIds });
    },
  });
  return JSON.parse(output);
}
