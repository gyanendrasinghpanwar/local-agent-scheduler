import * as vscode from "vscode";
import { resultExists, resultFile } from "./result";
import {
  cancelDailyWake,
  cursorAgentLoggedIn,
  findCursorAgent,
  installJob,
  nextRun,
  scheduleWake,
  supportsThisComputer,
  uninstallJob,
} from "./scheduler";
import { formatWhen, parseTime } from "./time";
import { ScheduleTree } from "./scheduleTree";
import { JobStore } from "./store";
import { FileAccess, Repeat, ScheduleJob, WakeMode } from "./types";

export function activate(context: vscode.ExtensionContext): void {
  const store = new JobStore(vscode.Uri.joinPath(context.globalStorageUri, "schedules.json").fsPath);
  const schedules = new ScheduleTree(store);
  const tree = vscode.window.createTreeView("localAgentScheduler.schedules", { treeDataProvider: schedules });
  let refreshTimer: NodeJS.Timeout | undefined;
  const watchVisibility = tree.onDidChangeVisibility((event) => {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = undefined;
    }
    if (!event.visible) {
      return;
    }
    schedules.refresh();
    refreshTimer = setInterval(() => schedules.refresh(), 15000);
  });

  context.subscriptions.push(
    tree,
    watchVisibility,
    { dispose: () => refreshTimer && clearInterval(refreshTimer) },
    vscode.window.registerFileDecorationProvider(schedules),
    vscode.commands.registerCommand("localAgentScheduler.addSchedule", () => addSchedule(store, schedules)),
    vscode.commands.registerCommand("localAgentScheduler.editSchedule", (job?: ScheduleJob) =>
      editSchedule(store, schedules, job),
    ),
    vscode.commands.registerCommand("localAgentScheduler.removeSchedule", (job?: ScheduleJob) =>
      removeSchedule(store, schedules, job),
    ),
    vscode.commands.registerCommand("localAgentScheduler.openSchedule", (job: ScheduleJob) => openSchedule(job)),
    vscode.commands.registerCommand("localAgentScheduler.openResult", (job: ScheduleJob) => openResult(job)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("localAgentScheduler.liveSearch")) {
        void applyLiveSearch(store);
      }
    }),
  );
  void applyLiveSearch(store);
}

export function deactivate(): void {}

function liveSearchEnabled(): boolean {
  return vscode.workspace.getConfiguration("localAgentScheduler").get("liveSearch") === true;
}

async function applyLiveSearch(store: JobStore): Promise<void> {
  const enabled = liveSearchEnabled();
  for (const job of await store.list()) {
    if (job.fileAccess !== "answer-only") {
      continue;
    }
    await installJob(job, nextRun(job.hour, job.minute), enabled).catch((error: unknown) => {
      void vscode.window.showErrorMessage(
        `Could not update “${job.name}” for live search. ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }
}

async function addSchedule(store: JobStore, schedules: ScheduleTree): Promise<void> {
  if (!supportsThisComputer()) {
    void vscode.window.showWarningMessage("This extension schedules jobs on macOS and Windows.");
    return;
  }

  const onWindows = process.platform === "win32";
  const agentPath = await findCursorAgent();
  if (!agentPath) {
    const install = onWindows
      ? "Install it in PowerShell with: irm 'https://cursor.com/install?win32=true' | iex"
      : "Install it with: curl https://cursor.com/install -fsS | bash";
    void vscode.window.showErrorMessage(`The Cursor terminal agent is not installed. ${install}`);
    return;
  }
  const loggedIn = await cursorAgentLoggedIn(agentPath);
  if (!loggedIn) {
    const proceed = await vscode.window.showWarningMessage(
      "The Cursor terminal agent is not logged in. Run `agent login` in a terminal before the scheduled time.",
      "Continue anyway",
      "Stop",
    );
    if (proceed !== "Continue anyway") {
      return;
    }
  }

  const draft = await askForSchedule(onWindows);
  if (!draft) {
    return;
  }
  if (!(await confirmWakeChange(onWindows, "none", draft.wake))) {
    return;
  }

  const when = nextRun(draft.hour, draft.minute);
  const confirmed = await vscode.window.showInformationMessage(summary(draft, when, onWindows, loggedIn), {
    modal: true,
  }, "Create schedule");
  if (confirmed !== "Create schedule") {
    return;
  }

  const job: ScheduleJob = {
    id: makeId(draft.name),
    ...draft,
    agentPath,
    createdAt: new Date().toISOString(),
  };

  try {
    await installJob(job, when, liveSearchEnabled());
    if (job.wake !== "none") {
      await scheduleWake(job, when);
    }
    await store.add(job);
    schedules.refresh();
  } catch (error) {
    await uninstallJob(job).catch(() => undefined);
    void vscode.window.showErrorMessage(
      `Could not create the schedule. ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }

  void vscode.window.showInformationMessage(`Scheduled “${job.name}”. The result will be written in ${job.folder}.`);
}

async function editSchedule(store: JobStore, schedules: ScheduleTree, job?: ScheduleJob): Promise<void> {
  const existing = job ?? (await pickJob(store, "Edit a schedule"));
  if (!existing) {
    return;
  }
  if (!supportsThisComputer()) {
    void vscode.window.showWarningMessage("This extension schedules jobs on macOS and Windows.");
    return;
  }
  const onWindows = process.platform === "win32";
  const agentPath = (await findCursorAgent()) ?? existing.agentPath;
  const loggedIn = await cursorAgentLoggedIn(agentPath);
  const draft = await askForSchedule(onWindows, existing);
  if (!draft) {
    return;
  }
  if (!(await confirmWakeChange(onWindows, existing.wake, draft.wake))) {
    return;
  }

  const when = nextRun(draft.hour, draft.minute);
  const confirmed = await vscode.window.showInformationMessage(summary(draft, when, onWindows, loggedIn), {
    modal: true,
  }, "Save changes");
  if (confirmed !== "Save changes") {
    return;
  }

  const updated: ScheduleJob = {
    ...existing,
    ...draft,
    agentPath,
  };
  try {
    await uninstallJob(existing);
    await installJob(updated, when, liveSearchEnabled());
    if (updated.wake !== "none") {
      await scheduleWake(updated, when);
    }
    await store.replace(updated);
    schedules.refresh();
  } catch (error) {
    await installJob(existing, nextRun(existing.hour, existing.minute), liveSearchEnabled()).catch(() => undefined);
    void vscode.window.showErrorMessage(
      `Could not update the schedule. ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }
  void vscode.window.showInformationMessage(`Updated “${updated.name}”.`);
}

async function removeSchedule(store: JobStore, schedules: ScheduleTree, job?: ScheduleJob): Promise<void> {
  const selected = job ?? (await pickJob(store, "Delete a schedule"));
  if (!selected) {
    return;
  }
  const confirm = await vscode.window.showWarningMessage(`Delete “${selected.name}”?`, { modal: true }, "Delete");
  if (confirm !== "Delete") {
    return;
  }
  if (process.platform === "darwin" && selected.wake === "daily") {
    const confirmWake = await vscode.window.showWarningMessage(
      "This also cancels the Mac’s repeating wake schedule. macOS will ask for your password.",
      { modal: true },
      "Delete",
    );
    if (confirmWake !== "Delete") {
      return;
    }
    try {
      await cancelDailyWake();
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Could not cancel the wake. ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
  }
  await uninstallJob(selected);
  await store.remove(selected.id);
  schedules.refresh();
  void vscode.window.showInformationMessage(`Deleted “${selected.name}”.`);
}

async function openSchedule(job: ScheduleJob): Promise<void> {
  await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(job.folder));
}

async function openResult(job: ScheduleJob): Promise<void> {
  const file = resultFile(job);
  if (!resultExists(job)) {
    const choice = await vscode.window.showInformationMessage(
      `“${job.name}” has not finished. The answer will be written to ${file}.`,
      "Open folder",
    );
    if (choice === "Open folder") {
      await openSchedule(job);
    }
    return;
  }
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
  await vscode.window.showTextDocument(document, { preview: false });
  await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(file));
}

interface ScheduleDraft {
  name: string;
  prompt: string;
  hour: number;
  minute: number;
  repeat: Repeat;
  fileAccess: FileAccess;
  folder: string;
  wake: WakeMode;
}

async function askForSchedule(onWindows: boolean, current?: ScheduleJob): Promise<ScheduleDraft | undefined> {
  const name = await vscode.window.showInputBox({
    title: current ? `Edit ${current.name}` : "Schedule name",
    value: current?.name,
    placeHolder: "Daily AI news",
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : "Enter a name"),
  });
  if (!name) {
    return undefined;
  }

  const time = await vscode.window.showInputBox({
    title: "Time",
    prompt: "Use 24-hour time, such as 14:45",
    value: current ? formatClock(current.hour, current.minute) : undefined,
    placeHolder: "14:45",
    ignoreFocusOut: true,
    validateInput: (value) => (parseTime(value) ? undefined : "Enter a time like 14:45"),
  });
  const parsed = time ? parseTime(time) : undefined;
  if (!parsed) {
    return undefined;
  }

  const repeatPick = await vscode.window.showQuickPick(
    [
      { label: "Once", description: "Run at the next occurrence, then remove the schedule", repeat: "once" as Repeat },
      { label: "Every day", description: "Run at this time every day", repeat: "daily" as Repeat },
    ],
    { title: current ? `How often? Current: ${current.repeat}` : "How often?", ignoreFocusOut: true },
  );
  if (!repeatPick) {
    return undefined;
  }

  const accessPick = await vscode.window.showQuickPick(
    [
      {
        label: "Save the answer only",
        description: "The agent does not change files. Live search is a setting",
        fileAccess: "answer-only" as FileAccess,
      },
      {
        label: "Allow file changes",
        description: "The agent may edit files in the chosen folder",
        fileAccess: "edit-folder" as FileAccess,
      },
    ],
    {
      title: current ? `What may the agent do? Current: ${current.fileAccess}` : "What may the agent do?",
      ignoreFocusOut: true,
    },
  );
  if (!accessPick) {
    return undefined;
  }

  const prompt = await vscode.window.showInputBox({
    title: "Prompt",
    prompt: "What should the Cursor agent do?",
    value: current?.prompt,
    placeHolder: "Look up the latest AI news and write a short briefing with source links.",
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : "Enter a prompt"),
  });
  if (!prompt) {
    return undefined;
  }

  const folderPick = await vscode.window.showOpenDialog({
    title: "Folder for the script and the result",
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "Use this folder",
    defaultUri: current ? vscode.Uri.file(current.folder) : undefined,
  });
  const folder = folderPick?.[0]?.fsPath;
  if (!folder) {
    return undefined;
  }

  const wakePick = await vscode.window.showQuickPick(
    [
      {
        label: onWindows ? "Do not wake the PC" : "Do not wake the Mac",
        description: "The computer must already be awake",
        wake: "none" as WakeMode,
      },
      {
        label: "Wake from sleep",
        description: onWindows ? "Task Scheduler wakes this PC for this job" : "Lid open, and you already logged in",
        wake: repeatPick.repeat,
      },
    ],
    {
      title: current
        ? `Wake the computer? Current: ${current.wake}`
        : onWindows
          ? "Should the PC wake for this job?"
          : "Should the Mac wake for this job?",
      ignoreFocusOut: true,
    },
  );
  if (!wakePick) {
    return undefined;
  }

  return {
    name: name.trim(),
    prompt: prompt.trim(),
    hour: parsed.hour,
    minute: parsed.minute,
    repeat: repeatPick.repeat,
    fileAccess: accessPick.fileAccess,
    folder,
    wake: wakePick.wake,
  };
}

function summary(draft: ScheduleDraft, when: Date, onWindows: boolean, loggedIn: boolean): string {
  return [
    `${draft.name} will run the Cursor agent on this ${onWindows ? "Windows PC" : "Mac"} at ${formatClock(draft.hour, draft.minute)}.`,
    draft.repeat === "once" ? `The next run is ${formatWhen(when)}.` : "It repeats every day.",
    draft.fileAccess === "edit-folder"
      ? "The agent may change files in the chosen folder."
      : liveSearchEnabled()
        ? "Live Search is on. The agent may look up live web pages. It will not change files or run commands."
        : "The agent will only write its answer. Turn on Local Agent Scheduler: Live Search in Settings to look up live pages.",
    draft.wake === "none"
      ? onWindows
        ? "The PC must be awake."
        : "The Mac must be awake. A closed lid will not run the job."
      : onWindows
        ? "Task Scheduler will wake the PC from sleep for this job. Stay logged in."
        : "The Mac will wake one minute earlier if it is asleep with the lid open.",
    loggedIn ? "The terminal agent is logged in." : "Log in with `agent login` before it runs.",
    `The answer file is ${draft.folder}.`,
  ].join(" ");
}

async function confirmWakeChange(onWindows: boolean, previous: WakeMode, next: WakeMode): Promise<boolean> {
  if (onWindows || next !== "daily" || previous === "daily") {
    if (!onWindows && previous === "daily" && next !== "daily") {
      const confirm = await vscode.window.showWarningMessage(
        "This cancels the Mac’s repeating wake schedule. macOS will ask for your password.",
        { modal: true },
        "Continue",
      );
      if (confirm !== "Continue") {
        return false;
      }
      try {
        await cancelDailyWake();
      } catch (error) {
        void vscode.window.showErrorMessage(
          `Could not cancel the wake. ${error instanceof Error ? error.message : String(error)}`,
        );
        return false;
      }
    }
    return true;
  }
  const confirm = await vscode.window.showWarningMessage(
    "A daily wake replaces the Mac’s existing repeating power schedule. macOS will ask for your password.",
    { modal: true },
    "Replace it",
  );
  return confirm === "Replace it";
}

async function pickJob(store: JobStore, title: string): Promise<ScheduleJob | undefined> {
  const jobs = await store.list();
  if (jobs.length === 0) {
    void vscode.window.showInformationMessage("There are no saved schedules.");
    return undefined;
  }
  const pick = await vscode.window.showQuickPick(
    jobs.map((job) => ({
      label: job.name,
      description: `${formatClock(job.hour, job.minute)} · ${job.repeat}${resultExists(job) ? " · done" : ""}`,
      job,
    })),
    { title, ignoreFocusOut: true },
  );
  return pick?.job;
}

function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function makeId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "job";
  return `${slug}-${Date.now().toString(36)}`;
}
