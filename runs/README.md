# Logs of real shifts

Everything here comes from the real crew: Tirion editing, pull requests on
[the fork](https://github.com/souvikDevloper/react-hook-form/pulls?q=is%3Apr), SonarQube deciding. The
logs were not edited afterwards. Times are UTC. To read a log in plain words:

```sh
NIGHTJAR_RUNS_DIR=runs/2026-12-23 node src/cli.ts log
```

| Folder | What happened |
|---|---|
| `2026-12-23` | **The long run.** 6 hours and 6 minutes with nobody at the keyboard, one start. 69 files merged, 6 refused. |
| `2026-12-22-rehearsal` | Four starts with a few chosen files. At 14:21 the process was killed with `kill -9` while Tirion was editing, then started again. `replace.test.tsx` was refused three times and parked. |
| `2026-12-22-rehearsal-2` | Two starts with one file each. `replace.test.tsx` moves after the fix. |
| `2026-12-22` | The first start with the whole list. Stopped by hand after two files, because the long run was moved to the next day. |
| `2026-12-22-plug-pulled` | One file. Killed with `kill -9` while SonarQube was deciding, then started again. |

`ledger.jsonl` is the log itself, one event per line. `console.log` is what the terminal showed.

After the long run we changed the wording of the report: it repeated the same reason three times. The one in
`2026-12-23` was written again from the same log, with `node src/cli.ts report`. The version the shift wrote
is in [this commit](https://github.com/souvikDevloper/nightjar/tree/1beb11da/runs/2026-12-23).
