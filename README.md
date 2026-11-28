# Local Agent Scheduler

Schedule the Cursor terminal agent on your own Mac or Windows PC. The computer runs the job. This is not Cursor’s paid cloud Automations.

Extension id: `gyanendrasinghpanwar.local-agent-scheduler`

## Download

Install it from Open VSX:

https://open-vsx.org/extension/gyanendrasinghpanwar/local-agent-scheduler

In Cursor, open Extensions and search for `gyanendrasinghpanwar.local-agent-scheduler`.

Cursor’s search can take a couple of hours to show a new release. If the search is empty, download the VSIX from the Open VSX page and use **Extensions: Install from VSIX**.

## Before a schedule can run

The Cursor terminal agent has to be installed and logged in. It is separate from the Cursor chat window.

On a Mac:

```bash
curl https://cursor.com/install -fsS | bash
agent login
```

On Windows, in PowerShell:

```powershell
irm 'https://cursor.com/install?win32=true' | iex
agent login
```

The computer must be awake when the job runs. A closed laptop lid usually stays asleep. The extension can offer a wake, and on a Mac a daily wake replaces the existing repeating power schedule.

## What you can schedule

Add a schedule from the command palette with **Local Agent Scheduler: Add Schedule**. The Schedules sidebar lists each job. You can edit it, delete it, and open the folder. When a run finishes, the row says done and **Open result** shows the answer file.

Each job has a name, a 24-hour time, once or every day, a prompt, and a folder. The answer is written in that folder as `<job id>.txt`.

**Save the answer only** does not change your files. Turn on **Local Agent Scheduler: Live Search** in Settings if that job should look up live web pages. It still cannot change files or run commands.

**Allow file changes** lets the agent edit files in the folder you picked.

## License

Copyright (C) 2026 gyanendrasinghpanwar

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See the [LICENSE](LICENSE) file.

## Run it from source

```bash
npm install
npm run compile
```

Open this folder in Cursor and press F5. See [PHASES.md](PHASES.md) for what is built. Claude is not included yet.
