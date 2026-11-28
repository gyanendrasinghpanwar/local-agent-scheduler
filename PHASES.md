# Phases

One extension. Later phases add a platform or a runner. They do not start a second codebase.

## Phase 1 — Mac and Cursor

This is the version in this repo.

- Runs on macOS.
- Calls the Cursor terminal agent (`agent`).
- Saves the prompt, the script, and the result in a folder you choose.
- Registers a Mac LaunchAgent for a one-time or daily time.
- Warns that `agent` must be installed and logged in.
- Can wake a sleeping Mac one minute before the job. The lid must be open, and you must already be logged in.
- A daily wake replaces the Mac’s existing repeating power schedule, and the extension asks before it does that.

## Phase 2 — Windows and Cursor

Not built yet.

- Same setup screen.
- Windows Task Scheduler instead of a LaunchAgent.
- The task can wake the computer.
- Still calls the Cursor `agent` command.

## Phase 3 — Claude

Not built yet.

- Same schedule.
- A choice between the Cursor agent and Claude Code (`claude`).
- Claude needs its own install and login.
