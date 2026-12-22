import {
  agentStep,
  decisionStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
  workflowEdge,
} from '@future-agi/omega-core';
import type { AgentSpec, AgentWorkflow, JsonObject, JsonValue, ToolRegistry } from '@future-agi/omega-core';
import type { CrewSteps, MigrateInput } from './types.ts';

export interface CreateWorkflowOptions {
  maxRepairs: number;
  scout: AgentSpec;
  sceptic: AgentSpec;
}

/** Wraps every step, so the caller can see results and errors before Omega turns them into text. */
export type AroundStep = (work: () => Promise<unknown>) => Promise<unknown>;

type MigrateArguments = Omit<MigrateInput, 'previous' | 'repairNote'> & {
  previous?: MigrateInput['previous'];
  repairNote?: MigrateInput['repairNote'];
};

/** Omega stores results as JSON; this drops what JSON cannot hold, such as undefined fields. */
function toJson(value: unknown): JsonValue {
  const json: JsonValue = JSON.parse(JSON.stringify(value));
  return json;
}

/** Registers the crew's steps as Omega tools. All are safe to repeat, which a resume relies on. */
export function registerCrewTools(registry: ToolRegistry, steps: CrewSteps, around: AroundStep): void {
  const add = <Input extends object>(name: string, description: string, inputSchema: JsonObject, work: (input: Input) => Promise<unknown>): void => {
    registry.register(tool({
      name,
      description,
      inputSchema,
      annotations: { idempotent: true },
      execute: async (input: JsonObject) => toJson(await around(() => work(input as Input))),
    }));
  };
  const file = 'string';
  add<{ file: string }>('claim', 'Take the file at the newest base commit', { file }, (input) => steps.claim(input.file));
  add<Parameters<CrewSteps['baseline']>[0]>('baseline', 'Measure the Jest test before any change', { file, baseCommit: 'string' }, steps.baseline);
  add<MigrateArguments>(
    'migrate',
    'Let Tirion move the test, or repair its last attempt',
    { file, baseCommit: 'string', previous: 'any', brief: 'string', repairNote: 'any' },
    ({ previous = null, repairNote = null, ...rest }) => steps.migrate({ ...rest, previous, repairNote }),
  );
  add<Parameters<CrewSteps['prove']>[0]>(
    'prove',
    'Prove the moved test is as good as the old one',
    { file, baseCommit: 'string', commit: 'string', baseline: 'object' },
    steps.prove,
  );
  add<Parameters<CrewSteps['publish']>[0]>(
    'publish',
    'Open or update the pull request',
    { file, commit: 'string', baseline: 'object', proof: 'object', attempt: 'number' },
    steps.publish,
  );
  add<Parameters<CrewSteps['gate']>[0]>('gate', 'Ask SonarQube whether it may merge', { file, pull: 'object' }, steps.gate);
  add<Parameters<CrewSteps['merge']>[0]>('merge', 'Merge the pull request', { file, pull: 'object' }, steps.merge);
}

export function createFileWorkflow(options: CreateWorkflowOptions): AgentWorkflow {
  const { maxRepairs, scout, sceptic } = options;

  const file = '{{input.file}}';

  return defineWorkflow({
    id: 'file-migration',
    name: 'File Migration Workflow',
    steps: [
      inputStep(),
      toolStep('claim', 'claim', { arguments: { file } }),
      toolStep('baseline', 'baseline', { arguments: { file, baseCommit: '{{nodes.claim.content.baseCommit}}' } }),
      agentStep('brief', scout, {
        input: 'File: {{input.file}}\n\n{{nodes.claim.content.source}}',
      }),
      decisionStep('instruct', { input: { ok: '{{nodes.verdict.content.ok}}' } }),
      agentStep('sceptic', sceptic, {
        input:
          'File: {{input.file}}\nThese checks failed:\n{{nodes.verdict.content.why}}\nWhat was done:\n{{nodes.migrate.content.summary}}',
      }),
      toolStep('migrate', 'migrate', {
        arguments: {
          file,
          baseCommit: '{{nodes.claim.content.baseCommit}}',
          previous: '{{nodes.migrate.content}}',
          brief: '{{nodes.brief.content}}',
          repairNote: '{{nodes.sceptic.content}}',
        },
      }),
      toolStep('prove', 'prove', {
        arguments: {
          file,
          baseCommit: '{{nodes.claim.content.baseCommit}}',
          commit: '{{nodes.migrate.content.commit}}',
          baseline: '{{nodes.baseline.content}}',
        },
      }),
      toolStep('publish', 'publish', {
        arguments: {
          file,
          commit: '{{nodes.migrate.content.commit}}',
          baseline: '{{nodes.baseline.content}}',
          proof: '{{nodes.prove.content.proof}}',
          attempt: '{{nodes.migrate.content.attempt}}',
        },
      }),
      toolStep('gate', 'gate', { arguments: { file, pull: '{{nodes.publish.content}}' } }),
      decisionStep('verdict', {}),
      toolStep('merge', 'merge', { arguments: { file, pull: '{{nodes.publish.content}}' } }),
      outputStep('final', { inputFrom: 'nodes' }),
    ],
    edges: [
      workflowEdge('input', 'claim'),
      workflowEdge('claim', 'baseline'),
      workflowEdge('baseline', 'brief'),
      workflowEdge('brief', 'instruct'),
      workflowEdge('instruct', 'sceptic', {
        kind: 'branch',
        condition: { path: 'output.ok', equals: false },
      }),
      workflowEdge('instruct', 'migrate', { kind: 'fallback' }),
      workflowEdge('sceptic', 'migrate'),
      workflowEdge('migrate', 'prove'),
      workflowEdge('prove', 'publish', {
        kind: 'branch',
        condition: { path: 'output.content.ok', equals: true },
      }),
      workflowEdge('prove', 'verdict', { kind: 'fallback' }),
      workflowEdge('publish', 'gate'),
      workflowEdge('gate', 'verdict'),
      {
        id: 'repair',
        source: 'verdict',
        target: 'instruct',
        loop: {
          until: { path: 'output.content.ok', equals: true },
          maxPasses: 1 + maxRepairs,
        },
      },
      workflowEdge('verdict', 'merge', {
        kind: 'branch',
        condition: { path: 'output.content.ok', equals: true },
      }),
      workflowEdge('verdict', 'final', { kind: 'fallback' }),
      workflowEdge('merge', 'final'),
    ],
  }).workflow;
}
