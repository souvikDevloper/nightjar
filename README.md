# Nightjar

A night crew that finishes the migration your team keeps postponing. It moves a codebase's tests from
Jest to Vitest, one file per pull request, and merges a file only when it can prove the new test is as
strict as the old one.

Built for the WeMakeDevs Night Shift hackathon (17 to 23 December 2026). Work in progress: see
[SPEC.md](SPEC.md) for the design.

## AI tools used

- **Tirion** (Sonar): the main tool, writes the code.
- **Omega** (Future AGI): the framework the crew runs on.
- **Claude Code** (Anthropic): planning, the spec, prompts for Tirion, review, and small corrections
  found in review, such as the ledger's last-line repair.
