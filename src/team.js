import { agent } from '@future-agi/omega-sdk';
import { FileMemoryStore } from '@future-agi/omega-memory';
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, agentStep, defineWorkflow, inputStep, outputStep,
} from '@future-agi/omega-core';
import { prioritize, writePlan } from './tasks.js';

// These providers compute a fresh response from the current user message, entirely offline.
function localModel(id, respond) {
  return {
    id,
    supports: ['text'],
    async generate({ messages }) {
      const message = messages.findLast(entry => entry.role === 'user');
      return { content: await respond(JSON.parse(message.content)) };
    },
  };
}

const sorter = agent({
  name: 'Prioritizer', model: 'local-sort', tools: [], memory: 'session',
  instructions: 'Drop finished tasks. Rank deadlines through tomorrow first, then priority and due date.',
}).spec;
const planner = agent({
  name: 'Planner', model: 'local-plan', tools: [], memory: 'session',
  instructions: 'Make a Markdown checklist for the given date, highlighting the first three open tasks.',
}).spec;

const workflow = defineWorkflow({
  id: 'nightly-digest', name: 'Nightly task digest',
  steps: [
    inputStep(),
    agentStep('prioritize', sorter, { inputFrom: 'input.snapshot' }),
    agentStep('plan', planner, { inputFrom: 'nodes.prioritize.content' }),
    outputStep('final', { inputFrom: 'nodes.plan.content' }),
  ],
}).workflow;

export function runTeam(options) {
  return runPair(workflow, [sorter, planner], [prioritize, writePlan], options);
}

export async function runPair(graph, agents, handlers, { input, checkpoint, memoryFile, sessionId, onEvent }) {
  const providers = new ProviderRegistry();
  agents.forEach((spec, index) => providers.register(localModel(spec.model, handlers[index])));
  const runtime = new OmegaRuntime({ providers, memory: new FileMemoryStore(memoryFile) });
  const runner = new AgentWorkflowRunner({ runtime, agents, onEvent });
  const request = { input: checkpoint?.state.input ?? input, sessionId };
  const result = checkpoint
    ? await runner.resume(graph, request, { checkpoint })
    : await runner.run(graph, request);
  if (result.status !== 'succeeded') {
    const failed = result.steps.find(step => step.status === 'failed');
    throw new Error(`${graph.name} ${result.status}: ${failed?.error ?? result.statusReason ?? 'no result'}`);
  }
  return result.output;
}
