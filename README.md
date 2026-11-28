# Local Agent Scheduler

Phase 1 schedules the Cursor terminal agent on a Mac. See [PHASES.md](PHASES.md) for Windows and Claude, which are not built yet. See [CONTEXT.md](CONTEXT.md) for why this is separate from Cursor’s paid cloud Automations.

## Run it from source

```bash
npm install
npm run compile
```

Open this folder in Cursor and press F5. In the Extension Development Host, run **Local Agent Scheduler: Add Schedule** from the command palette.

`agent` must already be installed and logged in (`agent login`). The result is written into the folder you pick.

## License

Copyright (C) 2026 gyanendrasinghpanwar

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See the [LICENSE](LICENSE) file.
