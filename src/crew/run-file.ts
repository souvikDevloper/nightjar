import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry } from '@future-agi/omega-core';
import type {
  AgentSpec,
  AgentWorkflowCheckpoint,
  AgentWorkflowRunOutput,
  AgentWorkflowStreamEvent,
  ModelProvider,
  OmegaDurableTaskJournalStore,
} from '@future-agi/omega-core';
import type { CheckpointStore } from '../checkpoint.ts';
import type { BaseEntry } from '../ledger.ts';
import { RetryableError } from './types.ts';
import type { CrewSteps, FileOutcome, Verdict } from './types.ts';
import { createFileWorkflow, registerCrewTools } from './workflow.ts';

export interface RunFileOptions {
  file: string;
  steps: CrewSteps;
  model: ModelProvider;
  agents: { scout: AgentSpec; sceptic: AgentSpec };
  checkpoints: CheckpointStore;
  /** Remembers finished steps, also when the process dies before their checkpoint is saved. */
  journal: OmegaDurableTaskJournalStore;
  record: (entry: BaseEntry) => void;
  maxRepairs: number;
}

/** The steps a reader of the log cares about; routing nodes are left out. */
const LOGGED_STEPS = new Set([
  'claim', 'baseline', 'brief', 'sceptic', 'migrate', 'prove', 'publish', 'gate', 'merge',
]);
const TEMPORARY_FAULT = /throttl|rate.?limit|too many requests|time.?out|timed out|connection|ECONN|EAI_AGAIN|\b(429|502|503|504)\b/i;

/** What one run remembers in memory; everything that must survive a crash is in the checkpoint. */
interface RunNotes {
  error: Error | null;
  failedVerdict: Verdict | null;
}

function firstLine(text: string): string {
  return text.split('\n', 1)[0];
}

/** A failed check says what is wrong only a few lines down, so the log keeps the start of all of them. */
function gist(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim();
  return words.length > 240 ? `${words.slice(0, 239)}…` : words;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isVerdict(value: unknown): value is Verdict {
  return isObject(value) && typeof value.ok === 'boolean'
    && (value.source === 'proof' || value.source === 'sonarqube') && typeof value.why === 'string';
}

/** A tool step's value; Omega wraps it as {name, ok, content}. */
function contentOf(output: unknown, node: string): Record<string, unknown> | null {
  const step = isObject(output) ? output[node] : null;
  return isObject(step) && isObject(step.content) ? step.content : null;
}

function numberIn(value: Record<string, unknown> | null, key: string): number {
  const found = value?.[key];
  return typeof found === 'number' ? found : 0;
}

function textIn(value: Record<string, unknown> | null, key: string): string {
  const found = value?.[key];
  return typeof found === 'string' ? found : '';
}

function testCount(output: unknown): number {
  const run = contentOf(output, 'baseline')?.run;
  return isObject(run) && Array.isArray(run.tests) ? run.tests.length : 0;
}

function logStep(event: AgentWorkflowStreamEvent, options: RunFileOptions, notes: RunNotes): void {
  const { file, record } = options;
  const step = event.nodeId;
  if (step === undefined || !LOGGED_STEPS.has(step)) return;
  if (event.kind === 'workflow.step.started') {
    if (step === 'sceptic') {
      const source = notes.failedVerdict?.source ?? 'proof';
      const reason = gist(notes.failedVerdict?.why ?? 'a check failed before the restart');
      record({ type: 'repair.requested', file, source, reason });
    }
    record({ type: 'step.started', file, step });
  } else if (event.kind === 'workflow.step.finished') {
    record({ type: 'step.finished', file, step });
  }
}

function createRunner(options: RunFileOptions, notes: RunNotes): AgentWorkflowRunner {
  const { file, steps, model, agents, checkpoints, journal } = options;
  const tools = new ToolRegistry();
  registerCrewTools(tools, steps, async (work) => {
    try {
      const result = await work();
      if (isVerdict(result) && !result.ok) notes.failedVerdict = result;
      return result;
    } catch (error) {
      notes.error = error instanceof Error ? error : new Error(String(error));
      throw error;
    }
  });
  return new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) }),
    agents: [agents.scout, agents.sceptic],
    journal: { store: journal, runId: file },
    onEvent: (event) => {
      if (event.kind === 'workflow.checkpointed' && event.checkpoint) checkpoints.save(file, event.checkpoint);
      logStep(event, options, notes);
    },
  });
}

function parkedForError(result: AgentWorkflowRunOutput, file: string, notes: RunNotes): FileOutcome {
  if (notes.error instanceof RetryableError) throw notes.error;
  const output: unknown = result.output;
  const reported = isObject(output) && typeof output.error === 'string' ? output.error : 'the workflow failed';
  const reason = notes.error?.message ?? reported;
  if (TEMPORARY_FAULT.test(reason)) throw new RetryableError(reason);
  return { status: 'parked', file, cause: 'error', reason: firstLine(reason), repairs: 0 };
}

function outcomeOf(output: unknown, file: string): FileOutcome {
  const repairs = Math.max(0, numberIn(contentOf(output, 'migrate'), 'attempt') - 1);
  const commit = textIn(contentOf(output, 'merge'), 'commit');
  if (commit !== '') {
    const prUrl = textIn(contentOf(output, 'publish'), 'url');
    const bugsCaught = numberIn(contentOf(output, 'prove'), 'bugsCaught');
    const rewrittenLines = numberIn(contentOf(output, 'prove'), 'rewrittenLines');
    return { status: 'merged', file, prUrl, commit, tests: testCount(output), bugsCaught, rewrittenLines, repairs };
  }
  const verdict = contentOf(output, 'verdict');
  if (!isVerdict(verdict)) {
    return { status: 'parked', file, cause: 'error', reason: 'the workflow ended without a verdict', repairs };
  }
  return { status: 'parked', file, cause: verdict.source, reason: gist(verdict.why), repairs };
}

/**
 * Takes one file through the crew. Omega saves its state after every step, so a second call after a
 * crash repeats only the step that was running. A RetryableError leaves that state in place.
 */
export async function runFile(options: RunFileOptions): Promise<FileOutcome> {
  const { file, agents, checkpoints, maxRepairs } = options;
  const notes: RunNotes = { error: null, failedVerdict: null };
  const workflow = createFileWorkflow({ maxRepairs, ...agents });
  const runner = createRunner(options, notes);
  const checkpoint = checkpoints.load<AgentWorkflowCheckpoint>(file);
  const input = { file };
  const result = checkpoint === null
    ? await runner.run(workflow, { input })
    : await runner.resume(workflow, { input }, { checkpoint });
  return result.status === 'succeeded' ? outcomeOf(result.output, file) : parkedForError(result, file, notes);
}

export function clearCheckpoint(checkpoints: CheckpointStore, file: string): void {
  checkpoints.remove(file);
}
