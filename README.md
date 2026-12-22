# Nightjar

A night crew that finishes the migration your team keeps postponing. It moves a codebase's tests from
Jest to Vitest, one file per pull request, and merges a file only when it can prove the new test is as
strict as the old one.

Built for the WeMakeDevs Night Shift hackathon (17 to 23 December 2026). Work in progress: see
[SPEC.md](SPEC.md) for the design.

## AI tools used

- **Tirion** (Sonar) is the main coding tool. It wrote the proof engine, the SonarQube and git parts, the
  morning report and most tests, and it writes every edit the crew makes on its shift.
- **Omega** (Future AGI) is the framework the crew runs on: the workflow, the two agents, the checkpoints.
- **Claude Code** (Anthropic) did the planning, the prompts for Tirion and the review. It also wrote or
  rewrote the parts where Tirion's version did not hold up: `run-file.ts`, `connect.ts`, `recipes.ts`,
  `night.ts`, `lock.ts`, `leftovers.ts`, `automatic.ts`, `github.ts`, `snapshots.ts`, `rewrites.ts`, `cli.ts`, `status.ts`, the plug test,
  the comic strip and the timeline of the report, with their tests.
