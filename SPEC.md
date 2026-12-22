# Nightjar: spec

Nightjar is a night crew that finishes the migration a team keeps postponing. It moves a real
codebase's tests from Jest to Vitest, one file per pull request, and merges a file only when it can
prove the new test is as strict as the old one.

First target: a fork of react-hook-form. The crew opens pull requests on the fork only, never upstream.

## Why agents and not find-and-replace

Measured on 22 Dec 2026 at react-hook-form 46e6ccd:

- Jest 30: 143 suites, 2,203 tests, all passing.
- Vitest 5.1.2 with `jest` aliased to `vi`: 131 files, 2,181 tests found, 40 failing across 15 files.

So a blunt swap breaks 40 tests and 22 tests are not found at all.

## The crew

| Who | Runs as | Job | May not |
|---|---|---|---|
| Scout | Omega agent | Reads one Jest file, writes a short brief naming the risky parts, hands it over | edit code |
| Tirion | CLI worker supervised by Omega (`CommandSubagentRunner`) | The only one that edits code | commit, push, merge |
| Sceptic | Omega agent | Reads failed proof or SonarQube issues, writes a repair note for Tirion | edit code, overrule a proof |
| The gate | Omega tool steps, no model | Runs the proof, opens the PR, waits for SonarQube, merges | merge on anything but green |
| Reporter | Plain code, no model | Writes the morning report from the ledger | state a number not in the ledger |

## One file, step by step

Each step is a node in an Omega workflow (`defineWorkflow`, `AgentWorkflowRunner`). A checkpoint is
written atomically (temp file, then rename) after each step, as in Omega cookbook 39. Finished steps also
go into Omega's durable tool journal, in case the process dies before the checkpoint is written.

1. `claim`: take the next file; record the base commit.
2. `baseline`: run Jest on the original file; store every test name and result.
3. `brief`: Scout writes the brief.
4. `migrate`: reset the file to the base commit, then Tirion migrates it.
5. `prove`: see below. On failure, Sceptic writes a note and Tirion retries, at most twice.
6. `publish`: commit, push, open the PR on the fork.
7. `gate`: wait for SonarQube's result on that PR. Issues go back through Sceptic to Tirion within
   the same limit of two repairs, and the proof is run again.
8. `merge`: only if the gate passed for the exact commit that was proved.
9. `record`: append the outcome to the ledger.

A file ends as `merged` or `parked`. Parked files keep a plain reason. The crew never weakens a test
to get a pass.

## The proof

All of these must hold:

1. Same test names as the Jest baseline, with the same results. Nothing skipped, removed or renamed.
2. At least as many `expect` calls as before.
3. The change touches only that test file, its snapshot, and the migrated-files list.
4. Snapshots keep the values Jest recorded, and the project's own lint rules pass.
5. **Same bugs caught.** Put small bugs into the source the file covers, up to 40 or until Jest notices 12:
   flipped comparison, negated condition, changed boolean, removed call. Every bug the Jest version catches, the Vitest
   version must catch too. This finds tests that pass but no longer check anything.

## Restart rules

- Every outside action has a stable key, so repeating it is harmless: the branch name comes from the
  file path; look for an existing PR before opening one; check whether it is merged before merging.
- A finished step is never run again. A step that was in progress is run again from a clean state.
- `npm run plug-test` lets a judge check this without any key: it runs the real workflow with a
  scripted model and a stand-in for Tirion on a small sample, kills it with SIGKILL, restarts it and
  prints which steps ran. It must say that it is a rehearsal with stand-ins.

## Running unattended

- `npm run night` reads nothing from stdin. It logs JSON lines with UTC timestamps to `runs/<id>/`.
- A heartbeat every 5 minutes. Gaps are reported, not hidden.
- SonarQube silent about the exact commit for 90 seconds: close and reopen the PR, at most three times.
- Provider busy or rate limited (Tirion exit code 75): wait with backoff, then retry.
- A spending cap covers Omega's agents and Tirion together. At the cap, finish cleanly and report it.
- Outside evidence: the report links each PR, where GitHub and SonarQube keep their own times.

## Morning report

One HTML page and a Markdown copy, built from the ledger:

- One-sentence summary, then merged, parked and remaining, with a burn-down.
- "Needs you": at most three items.
- "What went wrong": every failure, retry, wait and restart.
- "Tests that were lying": files the same-bugs check rejected, if any.
- Cost, and an estimate of nights left.
- A four-panel strip starring the nightjar, using only events that happened that night.

## Engineering rules

- TypeScript, ES modules, Node 22.18+ running `.ts` directly; `tsc --noEmit` for checks.
- Only `@future-agi/omega-core`, `-sdk` and `-memory` (1.9.0). Never the `@omega` npm scope. Omega's
  recipes import `@omega/core`; use `@future-agi/omega-core` instead.
- Run commands with argument arrays, never through a shell string.
- Secrets come from the environment only. `.env.example` lists names, never values.
- `node:test`, at least 80% coverage, no duplicated blocks, no open SonarQube issues.
- MIT license. The README lists every AI tool used, with Tirion as the main one.

## Milestones, each built by Tirion

1. Project skeleton, config, ledger, checkpoint store, CI with coverage and SonarQube.
2. Proof engine: Jest baseline, Vitest run, comparison, same-bugs check.
3. Omega workflow, Scout and Sceptic, Tirion worker, restart, `plug-test`.
4. GitHub and SonarQube gate, with stable keys.
5. Night runner, spending cap, morning report.
6. In the fork: one setup PR so Jest and Vitest run side by side from a migrated-files list.
