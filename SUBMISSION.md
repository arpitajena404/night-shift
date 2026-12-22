# Night Shift submission checklist

[Challenge and scorecard](https://www.wemakedevs.org/hackathons/nightshift) · [Rules](https://www.wemakedevs.org/hackathons/nightshift/rules) · [Organizers' crash-recovery walkthrough](https://www.wemakedevs.org/blogs/how-to-build-agents-that-pick-up-after-a-crash)

**Deadline: 23 December 2026, 11:59 PM IST.** The window opened 17 December at 12:01 AM IST. Finish the six-hour job well before the deadline. Each teammate must register, join only one team, and use personal or permitted code and equipment. No employer data, made-up logs, staged results or recycled work.

## Before the unattended run

1. Review `git status` and `git ls-files` locally. Keep `.env`, personal task files, provider settings, raw checkpoints and keys private. The MIT license covers the project, not the installed third-party dependencies. Check your commit author details before making history public.
2. In your own GitHub account, create an **empty public** repository for this event. Copy its real remote URL. Use `git remote add origin <copied-URL>` (replace the placeholder) then `git push -u origin main`. There is no automatic publication in this project.
3. This repo is imported in SonarQube Cloud's EU organization `arpitajena404` as `arpitajena404_night-shift` on `main`. Automatic analysis is disabled on this project because the included workflow runs CI-based analysis; don't turn both on together. Keep the project on the default `Sonar way` gate. Never change the event quality gate or exclude code to pass it.
4. Under GitHub Actions secrets, create repository secret `SONAR_TOKEN` using the token in SonarQube Cloud's GitHub Actions setup. Enter the token only in the GitHub secret form, never in chat, a terminal command, a repository file or the watch. The workflow uses the checked-in public organization and project keys. Pull requests run local checks without the secret. Main jobs send LCOV with [SonarScanner for NPM](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/scanners/sonarscanner-for-npm/using) and wait for the actual gate. After saving the secret, manually rerun **Night Shift quality** on `main`.
5. Check Administration > Analysis method to confirm automatic analysis is off before enabling CI-based analysis. Open the result in SonarQube. Confirm the project, branch, SHA, analysis date and event gate. Bring any findings to Tirion, fix the actual cause, rerun `npm run check` and push reviewed changes. Keep the before/after finding, commit and gate for the video. A GitHub test check or a local SonarJS pass is **not** a Cloud gate. If the Cloud project is missing, check organization access and the imported key, not just MCP sign-in.
6. After the GitHub Actions scan succeeds, the standalone watch reads the public `main` gate automatically. Run `npm run drill` and look for `sonar.finished OK` and a test result. A private or inaccessible project can yield `UNAVAILABLE`; a disabled or unknown gate needs investigation. The public branch result can be stale. Only the official Cloud dashboard is submission evidence for the current main commit.
7. Plug in your computer, disable sleep for the run, and choose **one** launch command: `npm run shift` (local providers), or `npm run shift:tirion` (optional model credits for a final advisory). Leave it completely alone until it exits. The terminal is intentionally quiet between passes. Don't perform the crash demonstration during the six-hour attempt.

## After the run

- Run `npm run evidence`. Review the folder it prints. A passing consistency check is not a certification; verify the actual timestamps, activity, and any failures. A manually restarted job is useful work but not an uninterrupted attempt. Keep it separate and start a fresh attempt if time permits.
- Inspect `events.jsonl` and `morning.md` for sensitive data, paths, test names, project identifiers and model text before sharing. If safe, copy just those files to `runs/public/` and commit only those copies. Do not modify timestamps, invent outcomes or publish private state. If you cannot safely share them, use a clean permitted project and make a new run. Check the new main SHA and quality gate after pushing the evidence.
- Submit the public repo URL, passing **main** Cloud project URL, direct log URL, accessible video URL, and your own Tirion/Omega feedback form via the event page. Check links while signed out. No video, feedback, social action or entry is submitted by this software.

## Live demo outline — 2:50, no reenacted output

| Time | Show on screen |
| --- | --- |
| 0:00–0:20 | The morning report and problem: a green retry should not erase a flaky first attempt. Use real numbers, including zero failures if that's the result. |
| 0:20–0:50 | Tirion's actual planning and edits, the two agent definitions, and one real issue/fix. Label local SonarJS separately from Cloud. Show passing main in Cloud and its commit. |
| 0:50–1:55 | Start `npm run drill`. Show the Scout handoff, close the terminal at `tests.started`, reopen and run the same command. Show `pass.resumed`, the investigator and the same drill ID. The scout must not repeat. |
| 1:55–2:25 | Show the separate untouched six-hour log, first and last UTC timestamps, intermediate observations and `npm run evidence`. |
| 2:25–2:50 | Read one concrete action in the morning report, explain what remains unverified and what the team deliberately never changes. |

**Feedback prompts:** What did Tirion help you plan or fix? Which verification failed, and what helped you diagnose it? What did Omega restore, which in-flight work retried, and what would make the checkpoint API easier? Describe only what you personally experienced.

## Optional bonuses

- **Morning report:** show the actual `morning.md` in the video, including earlier issues and any unknown gate state.
- **Social:** publish on **both** X and LinkedIn before the deadline and include both post links. On LinkedIn select the real Sonar, Future AGI and WeMakeDevs pages as mentions. On X use `@SonarSource @FutureAGI_ @WeMakeDevs`.
- **Draw:** registered participants can star [Omega on GitHub](https://github.com/future-agi/omega) themselves before the deadline.

X draft, replace the link before posting:

> A retry shouldn't erase a red test. For the Night Shift hackathon I built an Omega team with Tirion to check 8 test profiles, preserve first failures and resume after a crash. Here's the morning handover: [link] @SonarSource @FutureAGI_ @WeMakeDevs

LinkedIn draft, replace the brackets with verified observations:

> For the Night Shift hackathon I built a test-reliability watch with Tirion and Omega. One agent checks SonarJS and the main gate; another runs the real suite in rotating environments and keeps both sides of a retry. After [actual elapsed time], the handover showed [one real observation]. The restart test showed [what actually happened]. Repo and demo: [links]. Thanks to [Sonar], [Future AGI] and [WeMakeDevs].
