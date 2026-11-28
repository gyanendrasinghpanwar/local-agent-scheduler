# Context for a new session

Read this file and `PHASES.md` before changing the extension.

## Product

`local-agent-scheduler` schedules an agent on the user's own computer. It is not Cursor's paid cloud Automations.

Cloud Automations run on Cursor's servers. They can work on a connected git repository while the laptop is closed. They cannot read or edit files that exist only on the Mac. This extension is for that local case.

The name stays generic because phase 3 can add Claude. Do not start phase 3 unless the user asks.

## Phase 1 and 2, built

- macOS uses a LaunchAgent. Windows uses Task Scheduler. Linux is not supported.
- Cursor terminal agent only. The command is `agent`, installed separately from the Cursor app, usually at `~/.local/bin/agent`.
- That CLI is included on Cursor Plus. It does not type into the desktop chat. Desktop chats and CLI sessions are separate.
- You can save more than one schedule. Each job gets its own schedule entry, script, and result file.
- The Schedules sidebar is the normal Cursor list. A finished job is green and a waiting job is yellow. Each row has Edit, Delete, and Open folder. When the answer file exists, the row says done and Open result shows that file and the folder in Finder.
- Commands: **Local Agent Scheduler: Add Schedule**, **Edit Schedule**, and **Delete Schedule**.
- The user picks a name, a 24-hour time, once or daily, answer-only or file edits, a prompt, a folder, and whether the computer should wake.
- The script, prompt file, and result go in the chosen folder.
- On a Mac, the clock time goes in `~/Library/LaunchAgents/com.localagentscheduler.<id>.plist`. The script lives in `~/Library/Application Support/local-agent-scheduler` because macOS blocks launchd from running scripts stored in Desktop, Documents, or Downloads (`Operation not permitted`, exit 126). The answer is still written in the folder the user picked. Each run is logged at `~/Library/Logs/local-agent-scheduler/<id>.log`.
- On Windows, the clock time goes in a Task Scheduler task named with the job id under `\LocalAgentScheduler\`. Wake is stored on that task and does not replace other Windows tasks.
- A one-time job includes the month and day, then the script removes the plist after it runs.
- A daily job repeats with hour and minute only.
- Answer-only uses `agent -p --mode ask` unless the setting **Local Agent Scheduler: Live Search** (`localAgentScheduler.liveSearch`) is on. That setting is off by default. When it is on, answer-only jobs use `--sandbox enabled` instead of ask mode. For that run only, web search is auto-approved and `WebFetch(*)` is allowed. File edits and shell commands stay blocked. Changing the setting rewrites saved answer-only schedules. File edits use `agent -p --force`. Both use `--trust` and `--workspace` set to the chosen folder.
- Wake uses `pmset` one minute before the job. macOS asks for an administrator password.
- A one-time wake is additive. A daily wake replaces the Mac's existing repeating power schedule, so the extension asks first.
- Wake works from sleep when the lid is open and the user is already logged in. A closed laptop lid usually stays asleep.
- If `agent` is missing, setup stops and shows the install command. If it is not logged in, setup warns and can continue.

## Not built

- Phase 3: Claude Code (`claude`) as a second runner, with its own install and login.

## Code map

| File | Role |
|---|---|
| `src/extension.ts` | Command palette flow, warnings, confirmations |
| `src/scheduleTree.ts` | Sidebar list of saved schedules |
| `src/mac.ts` | LaunchAgent, script, `pmset` wake, finding `agent` |
| `src/windows.ts` | Task Scheduler, PowerShell script, wake for one job |
| `src/scheduler.ts` | Chooses Mac or Windows |
| `src/store.ts` | Saved jobs in the extension's global storage |
| `src/types.ts` | Job shape |
| `PHASES.md` | Phase list |
| `README.md` | How to run from source |

Compile with `npm run compile`. Run `npm test` before changing schedule, result-file, or wake behavior. Press F5 in this folder to open an Extension Development Host.

## Publishing

Cursor installs this from Open VSX. A separate VSIX upload is not required.

Before publishing again, bump `version` in `package.json`. Then run `npm run publish:openvsx`. That script builds the package and publishes it. The current public version is 0.3.6. Confirm that with `https://open-vsx.org/api/gyanendrasinghpanwar/local-agent-scheduler/<version>` before writing a new version here. The CLI line `Published` only means Open VSX stored the file.

Open VSX can store a version and leave it inactive. Inactive versions are hidden, and the public page stays on the last active version. Do not unpublish an inactive version. Open VSX never reuses a version number, including one that was removed. 0.3.5 was uploaded, left inactive, then deleted, so that number cannot be published again. Publish the next version instead.

The Open VSX token stays in `~/.config/open-vsx-token`, or in `.open-vsx-token` in this folder. `.open-vsx-token` is gitignored. Never commit or paste the token.

## Decisions to keep

- One extension package. Platform and runner differences stay behind the existing Mac code, not a second repo.
- Show the awake-computer warning in the setup screen. Do not hide the closed-lid limit.
- Do not call `pmset repeat` without the extra confirmation. It replaces the user's repeating power schedule.
- Do not put the prompt inside the shell script as raw text. It is written to a prompt file and read from there.
- Live search is the setting `localAgentScheduler.liveSearch`. Leave it off unless the user turns it on. Do not turn it on by using `--force` for an answer-only job.
- Do not unpublish an Open VSX version that is missing from the public page. Bump the version and publish that new number. Do not record a version as published until its API URL shows it.
- An earlier hand-made one-time job may still exist beside this repo: `~/Desktop/Ai/ai-news-once.sh` and a LaunchAgent named `com.gyanendra.ai-news-once`. That job is not this extension. Leave it alone unless the user asks.
