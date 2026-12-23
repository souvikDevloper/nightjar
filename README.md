# Nightjar

A night crew that finishes the migration your team keeps postponing. It moves a codebase's tests from
Jest to Vitest, one file per pull request, and merges a file only when it can prove the new test is as
strict as the old one.

- **Tirion makes every edit.** The other agents can read and advise, nothing more.
- **SonarQube decides every merge**, for the exact commit that was proved.
- **Omega keeps it going.** Kill the process at any moment and it carries on with the step it was in.

**[Watch the demo video](https://youtu.be/EGfL44aMGwg)** (2:27). The pull-the-plug test with the real crew starts at 1:20.

Try the pull-the-plug test now. It needs Node.js 22.18 or later, no keys and about 30 seconds:

```sh
git clone https://github.com/souvikDevloper/nightjar && cd nightjar
npm ci
npm run plug-test
```

The crew works on [a fork of react-hook-form](https://github.com/souvikDevloper/react-hook-form/pulls?q=is%3Apr),
where you can read every pull request it opened. It never touches the original project. Its logs are in
[`runs/`](runs).

## The long run

On 23 December 2026 the crew worked alone from 09:46 to 15:53 IST: 6 hours and 6 minutes, one start, no
restart. Read the [report](runs/2026-12-23/report.md) or the [log](runs/2026-12-23/ledger.jsonl).

| | |
|---|---|
| Test files moved and merged | 69, with 258 tests |
| Refused and left on Jest | 6 |
| Planted bugs that Jest caught, and Vitest caught too | 259 |
| Cost | $3.43 |

It takes one file every five minutes, so that the money lasts for the whole shift; 205 minutes were such
pauses. SonarQube passed all 69 files, so in this run every refusal came from the proof. For 17 small files
Jest itself noticed none of the planted bugs, and the report says so.

**The six refusals had one cause, and it was our mistake.** Jest runs the `*.server.test.tsx` files twice, in
Node and in a simulated browser. Our Vitest setup ran them once. All tests were green, but the crew saw that
half of the runs were missing and merged none of the six.

After the run we ran the whole suite. Every moved file has as many tests as before, and the total is still
2,211. It also showed that Jest did not skip the moved files when it ran all of them at once. Both mistakes
were in the setup, and [one pull request](https://github.com/souvikDevloper/react-hook-form/pull/79) corrected
them. Since then the crew has moved two of the six
([80](https://github.com/souvikDevloper/react-hook-form/pull/80),
[81](https://github.com/souvikDevloper/react-hook-form/pull/81)).

## Why this needs a crew

Replacing `jest` with `vi` looks like the whole job. We tried that first on react-hook-form: 40 tests
broke in 15 files, and 22 tests were no longer found at all.

The failures you can see are the easy part. The worse ones pass. While moving `replace.test.tsx`, the
crew put a small bug into the library to see whether the moved test would notice:

```
Jest caught 4 of 8, Vitest missed:
src/utils/deepEqual.ts:62 'visitedPairs' -> '!(visitedPairs)'
```

All 8 tests were green in Vitest with that bug in place. An error thrown inside a React event handler
fails a Jest test, but Vitest reports the test as passed and only ends with a bad exit code. The crew
refused the file. The cause was in our own check, which read the report and not the exit code;
[we fixed it](https://github.com/souvikDevloper/nightjar/pull/4), and
[the file was merged](https://github.com/souvikDevloper/react-hook-form/pull/5) on the next attempt.

## How one file moves

```mermaid
flowchart TB
  start["Run the old test in Jest<br>and plant bugs"] --> brief["Name the risks<br>(Scout)"]
  brief --> edit["Make the edit<br>(Tirion)"]
  edit --> prove{"Does the proof hold?"}
  prove -- yes --> gate{"Pull request:<br>does SonarQube pass it?"}
  gate -- yes --> merge["Merge"]
  prove -- no --> note["Write a repair note<br>(Sceptic)"]
  gate -- no --> note
  note -- at most twice --> edit
```

| Who | What it is | Job | May not |
|---|---|---|---|
| Scout | Omega agent | Reads the Jest file and names the risky parts | edit |
| Tirion | coding agent, run by Omega as a command-line worker | Makes every change, also the repairs | commit, push, merge |
| Sceptic | Omega agent | Reads why a file was refused and writes a note for Tirion | edit, overrule a check |
| The gate | plain code | Runs the proof, opens the pull request, asks SonarQube, merges | merge on anything but green |

A file ends as merged or parked. A parked file stays on Jest, and the report says why.

## The proof

A file goes to SonarQube only when all of these hold:

1. **Only this file changed**, with its snapshot and the list of moved files. No new `skip`, `only` or
   lint suppression.
2. **No assertion lost.** There are at least as many `expect` checks as before. Lines that changed beyond
   imports and `jest` to `vi` are counted, and the report lists those files to read first.
3. **Same tests**, by name and by result.
4. **Same snapshots.** The recorded values are the ones Jest had. Vitest would otherwise write new ones
   and pass.
5. **Clean lint** by the project's own rules.
6. **Same bugs caught.** The crew puts small bugs into the code the test covers, one at a time, until
   Jest notices 12 of them or 40 were tried. Vitest must notice each bug that Jest noticed.

## Carrying on after a crash

Omega saves a checkpoint after every step, and the crew keeps it on disk. Finished steps also go into
Omega's tool journal, which covers the moment between a step being done and its checkpoint being saved.
Steps that reach outside can be repeated safely: a branch has a fixed name, an open pull request is found
again, and a merged one is not merged twice.

`npm run plug-test` runs the real workflow, log and checkpoints with made-up steps, and kills the process
with `SIGKILL` at four moments. It passes only when no finished step ran again. To see it with the real
crew, close the terminal during a shift and start it again. We killed it with `kill -9` while Tirion was
editing and while SonarQube was deciding, and closed the window on it twice, once for the demo video. All
four logs are in [`runs/`](runs).

After a kill, Tirion can still be running and editing. The next start ends it first and puts back any bug
that was planted at that moment.

## SonarQube

It is used in two places:

- **On every file the crew moves.** The merge waits for the quality gate of that exact commit, and the
  file must have no open issue. A refusal goes to the Sceptic and back to Tirion.
- **On Nightjar itself.** After the first two commits, every change went through a pull request with the
  same gate. [The first one](https://github.com/souvikDevloper/nightjar/pull/1) was
  [refused](https://github.com/souvikDevloper/nightjar/commit/55b3988): seven issues, and repeated code in
  the test files. [Tirion fixed the issues](https://github.com/souvikDevloper/nightjar/commit/e291649), and
  `.sonarcloud.properties` now tells SonarQube which folder holds the tests.

While we built this, SonarQube Cloud had [an incident](https://status.sonarqube.com): it judged older commits,
or none. The crew never accepts a verdict for another commit. After 90 seconds of silence it closes and
reopens the pull request, which makes SonarQube look again. Projects that run their own scans work too.

## Running a night

You need `git`, the GitHub CLI (signed in), [Tirion](https://github.com/tirioncode/tirion) with a model
provider, and a SonarQube Cloud project for the repository.

1. In the target repository, let Jest and Vitest run side by side from a list of moved files. For
   react-hook-form that was [one pull request](https://github.com/souvikDevloper/react-hook-form/pull/1) and
   [a correction](https://github.com/souvikDevloper/react-hook-form/pull/79).
2. `cp .env.example .env` and fill it in. `NIGHTJAR_MAX_USD` is the most the night may cost.
3. `scripts/keep-going.sh`

| Command | What it does |
|---|---|
| `scripts/keep-going.sh` | runs the shift, and starts it again if the process dies |
| `npm run night` | runs the shift once, or carries on with the one that was cut off |
| `node src/cli.ts status` | shows one screen about the shift; works while it runs |
| `node src/cli.ts log` | prints the whole log in plain words |
| `node src/cli.ts report` | writes the morning report; a shift also does this when it ends |

A shift stops by itself when the list is done or the money is spent. It waits when a model or SonarQube
is busy, and after half an hour it parks that file and takes the next one. The first Ctrl+C lets the
current file finish.

## What it does not do

- It moves tests. It does not remove Jest at the end; that stays a decision for a person.
- "Same bugs caught" is strong evidence, not a guarantee. Bugs of a kind it does not plant can slip by.
- It counts assertions, but does not understand them. That is what the planted bugs are for.
- It was built and tested on one codebase.

## AI tools used

- **Tirion** (Sonar) is the main coding tool. It wrote the proof engine, the SonarQube and git parts, the
  morning report and most tests, and it makes every edit the crew does on its shift.
- **Omega** (Future AGI) is the framework the crew runs on: the workflow, the two agents, the
  checkpoints and the tool journal.
- **Claude Code** (Anthropic) did the planning, the prompts for Tirion, the review and this README. It
  also wrote or rewrote the parts where Tirion's version did not hold up: `run-file.ts`, `connect.ts`,
  `recipes.ts`, `night.ts`, `lock.ts`, `leftovers.ts`, `automatic.ts`, `github.ts`, `snapshots.ts`,
  `rewrites.ts`, `cli.ts`, `status.ts`, the plug test, the comic strip and the timeline of the report,
  with their tests. It made smaller corrections in most other files, and it recorded and cut the demo video.
- **Amazon Polly** is the voice in the video.

The models ran on Amazon Bedrock: almost all of it GLM-5, with some building done by Qwen3 Coder Next.

Built for the WeMakeDevs Night Shift hackathon, 17 to 23 December 2026. The design is in
[SPEC.md](SPEC.md). [MIT licence](LICENSE).
