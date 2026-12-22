# Omega Night Shift

**A passing retry shouldn't erase a failed test.** Two Omega agents run this repository's task-digest tests across four time zones and two worker settings. The morning report shows what failed, what passed on retry, and how to reproduce the failure. The watch writes reports and checkpoints, never edits source or merges changes.

Built with **Tirion** for the [Night Shift hackathon](https://www.wemakedevs.org/hackathons/nightshift). Both agents use deterministic local providers. You can opt into a model-generated review from Tirion at the end of a shift.

[How it works](#what-each-pass-does) · [Crash recovery](#crash-recovery-drill) · [Reports](#read-the-results) · [CI and submission](SUBMISSION.md) · [MIT license](LICENSE)

## Quick start

Install Git, Node.js 24 (or Node.js 22.18+ on the 22.x line) and npm. No API key or `.env` is needed for the local drill.

```sh
git clone https://github.com/arpitajena404/night-shift
cd night-shift
npm ci --ignore-scripts
npm run check
npm run drill
```

The drill runs one pass and prints the output directory. Open `morning.md` there to review the results. Tests use temporary data, not your personal `tasks.json`.

| Command | Purpose |
| --- | --- |
| `npm run check` | Run SonarJS lint and the full test suite with coverage. |
| `npm run drill` | Run one pass or resume an interrupted drill. |
| `npm run shift` | Run 25 observations over at least six hours. |
| `npm run shift:tirion` | Run the same shift with one optional Tirion review. |
| `npm run evidence` | Validate the latest shift log against the December 2026 event window. |

**Optional SonarQube Cloud check:** `.env.example` contains this imported public project's exact key. The watch reads its EU `main` gate anonymously; it sends no code or token. The [GitHub Actions workflow](.github/workflows/quality.yml) uses the checked-in public organization and project keys and a separate `SONAR_TOKEN` Actions secret. Automatic analysis is disabled to avoid double scans. See [setup instructions](SUBMISSION.md).

## Run an overnight watch

```powershell
npm run shift
```

Or **instead** use `npm run shift:tirion` for one optional end-of-shift advisory. It runs the installed `tirion` executable with `--deny-tool '*'`, `--prompt-permission-mode fail-on-ask` and a 90-second timeout. The prompt contains aggregate counts only. Your existing provider, workspace context and billing settings still apply. No approval fallback or edits; a missing CLI or failed call is reported. This is advisory, never a gate override. Choose the option before starting; a restart retains the original settings.

Leave the machine plugged in, awake, and the terminal open. Do not interact with the job, change the checkout, or run another command against it for the entire shift. The first observation is immediate; another starts every 15 minutes, **25 passes** total, so the last starts at least six hours later. Budget extra time for its tests and optional review. Scheduling uses elapsed time; UTC timestamps record actual observations. No simulated time or missed-pass backfill. This command exits on completion. `npm start` and `npm run nightly` are not six-hour runs.

### What each pass does

1. **Quality Scout** fingerprints the tested files, runs SonarJS on source and tests, records the current public main gate and failing metric names if available, and picks one of eight profiles: UTC, Kolkata, Los Angeles or Kiritimati, each with one or two test workers. The profiles repeat so you can compare multiple observations under the same conditions.
2. **Reliability Investigator** receives the saved profile and results via Omega. It runs `test/tasks.test.js` and `test/digest.test.js` in a child process against temporary data, including the digest's process-kill and atomic recovery tests. It retries a failed suite once on the same profile. A pass on retry is a signal to investigate, not a claim of a fix. A changed fingerprint or incomplete TAP is inconclusive. Gate failures and local findings become ranked tasks. The watch's own orchestration tests run in `npm run check`, not recursively in each pass.

The watch never publishes code. Review findings in Tirion, rerun checks, and require a passing Cloud gate for the code you actually merge. `main` observations are **not** proof that your local snapshot was scanned.

### Crash recovery drill

Use a separate drill, not the unattended shift. Omega saves each completed step before starting the next one.

1. In a terminal, start `npm run drill`. Wait for `workflow.checkpointed  investigate`, then `tests.started` while the real tests are running.
2. Close that terminal in mid-job. Open another in the same directory and run `npm run drill` again. Look for `shift.resumed`, `pass.resumed` and `investigate` with the same run directory. `scout` should finish only once in the JSONL log. The unfinished test step can repeat.
3. Each later completed drill gets its own directory. For a clean retake after an interruption, `npm run drill -- --fresh` leaves the previous files intact. Never present a drill as six-hour evidence.

### Read the results

`runs/watch/{drill,shift}/latest.json` points to a unique run folder.

| File | What to look for |
| --- | --- |
| `morning.md` | Priority actions, earlier signals, pass history and reproduction commands for failures. |
| `events.jsonl` | UTC timestamps, agent handoffs, profiles, first results and retries. |
| `state.json` | Private checkpoint and completed summaries. Keep this and any Omega memory and key files local. |

Rerunning the same command resumes an incomplete job, even if the machine restarted. Recovery preserves work, **not** contest continuity. After an interruption, start a separate uninterrupted attempt with `npm run shift -- --fresh`.

After the full run exits, use `npm run evidence` to check the latest shift's UTC interval, contest dates, cadence, source consistency, all 25 Omega handoffs and absence of restarts. It prints the real log path or fails. This is a consistency check, not proof of attendance or a Cloud verdict. Review only `events.jsonl` and `morning.md` for sharing; never publish the whole run folder. See [SUBMISSION.md](SUBMISSION.md).

## Optional standalone task digest

<details>
<summary>Run the application under test and configure its nightly schedule</summary>

The application under test turns a local JSON task list into a Markdown checklist for **tomorrow (UTC)**. No key or network is needed for the digest.

### Setup

Use Node.js 22.18+ on the 22.x line or Node.js 24+ and npm. From this folder in PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
Copy-Item tasks.example.json tasks.json
npm start
```

On macOS or Linux, use `cp` instead of `Copy-Item`. Only copy the example files during initial setup. Edit `tasks.json` **before** running if you want the first plan to use your own list. `npm start` prints the path to the plan, or `No digest due` if today's digest is already complete.

The npm lockfile pins `@future-agi/omega-core`, `@future-agi/omega-sdk` and `@future-agi/omega-memory` at 1.9.0. The SDK defines the agents, core runs and resumes their workflow, and `FileMemoryStore` backs session memory. The workflow checkpoint, not conversation recall, determines what to run next.

### Task format and handoff

```json
[
  { "title": "Book the inspection", "priority": "high", "due": "2027-04-02" },
  { "title": "Buy milk" },
  { "title": "Return the keys", "done": true }
]
```

Only a nonblank `title` is required. `priority` is `high`, `medium` (default), or `low`. `done` is a boolean, default `false`. Optional `due` must be a valid `YYYY-MM-DD` date. An empty list is valid. The team never edits the input file.

1. **Prioritizer** drops completed tasks. Items overdue or due by the plan date come first. Within each group it sorts by priority, then earlier deadlines, keeping input order for ties.
2. **Planner** reads the ranked JSON from the first agent. It puts the first three items under **Start here**, the remainder under **Next up**, and labels deadlines. With no open items, it writes an all-clear message.

### Run the standalone digest nightly

`npm run nightly` checks the UTC hour, performs at most one due run, then exits. It does **not** install a scheduler. Set these values in `.env` (shell variables take precedence). Paths must remain inside the project folder: this restriction protects files from traversal and symlink escapes.

| Setting | Default | Meaning |
| --- | --- | --- |
| `TASKS_FILE` | `tasks.json` | Existing input file inside the project folder |
| `RUNS_DIR` | `runs` | Logs, checkpoint, memory and Markdown output inside the project folder |
| `NIGHTLY_HOUR_UTC` | `20` | First eligible hour, 0–23, for `npm run nightly` |

For Windows Task Scheduler, run `npm.cmd` with arguments `run nightly` and set **Start in** to this folder. Repeat hourly so the next invocation can retry after an interruption. For cron, replace the path below and make sure Node and npm are on the scheduler's `PATH`:

```cron
0 * * * * cd "/absolute/path/to/project" && npm run nightly
```

`npm start` bypasses the hour check but not the once-per-UTC-date rule. Both commands use the same Omega file lock. An unfinished night always takes precedence, even after midnight. The next invocation can process the current night; nights that never started are not backfilled. For an independent same-day trial, set `RUNS_DIR` to a fresh directory.

### Digest recovery and logs

- `runs/YYYY-MM-DD.jsonl` is an append-only log named for the run night. Each event has an ISO UTC timestamp. It includes input reads, workflow steps and checkpoint phases, report publication, skips, resumes and failures, without logging the task text.
- `runs/checkpoint.json` holds the latest night, Omega checkpoint and publication flag. Each checkpoint is flushed to a temporary file and renamed before execution continues. A failed save stops progress. Don't edit the checkpoint or share a runs directory between different task lists.
- `runs/plan-YYYY-MM-DD.md` is named for **tomorrow**, not the run night. Publication uses the same temporary-file-and-rename pattern. Only after publication is the night marked complete.

After a crash, rerun the same command. Omega restores the saved input snapshot and step outputs. An interrupted step can repeat; completed, checkpointed agents do not. A failed report write can be retried without running the agents again. Input changes after a checkpoint apply to the next new run. If the checkpoint is corrupt, restore a backup rather than silently discarding progress.

Keep `runs/` private: the checkpoint and report include task text in plaintext. Keep any Omega memory files and their key files together. Git ignores private run data, `tasks.json` and `.env`. Only `runs/public/events.jsonl` and `runs/public/morning.md` are allowed through the run-directory ignore rules. Review them before sharing and protect custom paths separately.

</details>

## Verification

- `npm test` runs the Node test suite, including a child process killed after prioritization, recovery after midnight without the original input file, overlapping ticks, and a failed report rename.
- `npm run check` runs ESLint with the recommended SonarJS rules and zero warnings allowed, then tests with coverage and writes `lcov.info`.
- `npm run sonar` is for a separately configured server with project key `omega-night-shift`. Set `SONAR_HOST_URL` and `SONAR_TOKEN` in the shell only. The contest Cloud workflow instead overrides the project key with the imported project's key, includes LCOV and waits for the gate. See [Cloud setup](SUBMISSION.md). A local lint pass is not a server gate result.

## Design references

- [Omega cookbook 39: crash-safe workflow](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow) — awaited checkpoint events, atomic replacement and `AgentWorkflowRunner.resume`.
- [Omega cookbook 41: nightly scheduled agent](https://github.com/future-agi/omega/tree/main/examples/cookbook/41-nightly-scheduled-agent) — an external clock triggers work, and successful completion advances the schedule. This single-machine version uses a dated checkpoint and lock rather than a separate CLI queue and worker.
