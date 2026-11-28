# Local Agent Scheduler

This schedules the Cursor terminal agent on a Mac or a Windows PC. See [PHASES.md](PHASES.md). Claude is not built yet. See [CONTEXT.md](CONTEXT.md) for why this is separate from Cursor’s paid cloud Automations.

## Run it from source

```bash
npm install
npm run compile
```

Open this folder in Cursor and press F5. In the Extension Development Host, run **Local Agent Scheduler: Add Schedule** from the command palette.

`agent` must already be installed and logged in (`agent login`). The result is written into the folder you pick.

Answer-only jobs do not change files. To let those jobs look up live web pages, open Settings and turn on **Local Agent Scheduler: Live Search**. That does not allow file edits or shell commands. Jobs that are allowed to change files are separate.

## License

Copyright (C) 2026 gyanendrasinghpanwar

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See the [LICENSE](LICENSE) file.
