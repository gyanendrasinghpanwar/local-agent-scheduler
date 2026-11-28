# Local Agent Scheduler

Phase 1 schedules the Cursor terminal agent on a Mac. See [PHASES.md](PHASES.md) for Windows and Claude, which are not built yet. See [CONTEXT.md](CONTEXT.md) for why this is separate from Cursor’s paid cloud Automations.

## Run it from source

```bash
npm install
npm run compile
```

Open this folder in Cursor and press F5. In the Extension Development Host, run **Local Agent Scheduler: Add Schedule** from the command palette.

`agent` must already be installed and logged in (`agent login`). The result is written into the folder you pick.
