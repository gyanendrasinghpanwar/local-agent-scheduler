import * as vscode from "vscode";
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
import { formatWhen } from "./time";
import { ScheduleTree } from "./scheduleTree";
import { JobStore } from "./store";
import { FileAccess, Repeat, ScheduleJob, WakeMode } from "./types";

export function activate(context: vscode.ExtensionContext): void {
  const store = new JobStore(vscode.Uri.joinPath(context.globalStorageUri, "schedules.json"));
  const schedules = new ScheduleTree(store);
  const tree = vscode.window.createTreeView("localAgentScheduler.schedules", { treeDataProvider: schedules });

  context.subscriptions.push(
    tree,
    vscode.commands.registerCommand("localAgentScheduler.addSchedule", () => addSchedule(store, schedules)),
    vscode.commands.registerCommand("localAgentScheduler.removeSchedule", () => removeSchedule(store, schedules)),
    vscode.commands.registerCommand("localAgentScheduler.openSchedule", (job: ScheduleJob) => openSchedule(job)),
  );
}

export function deactivate(): void {}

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

  const name = await vscode.window.showInputBox({
    title: "Schedule name",
    placeHolder: "Daily AI news",
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : "Enter a name"),
  });
  if (!name) {
    return;
  }

  const time = await vscode.window.showInputBox({
    title: "Time",
    prompt: "Use 24-hour time, such as 14:45",
    placeHolder: "14:45",
    ignoreFocusOut: true,
    validateInput: (value) => (parseTime(value) ? undefined : "Enter a time like 14:45"),
  });
  const parsed = time ? parseTime(time) : undefined;
  if (!parsed) {
    return;
  }

  const repeatPick = await vscode.window.showQuickPick(
    [
      { label: "Once", description: "Run at the next occurrence, then remove the schedule", repeat: "once" as Repeat },
      { label: "Every day", description: "Run at this time every day", repeat: "daily" as Repeat },
    ],
    { title: "How often?", ignoreFocusOut: true },
  );
  if (!repeatPick) {
    return;
  }

  const accessPick = await vscode.window.showQuickPick(
    [
      {
        label: "Save the answer only",
        description: "The agent does not change files",
        fileAccess: "answer-only" as FileAccess,
      },
      {
        label: "Allow file changes",
        description: "The agent may edit files in the chosen folder",
        fileAccess: "edit-folder" as FileAccess,
      },
    ],
    { title: "What may the agent do?", ignoreFocusOut: true },
  );
  if (!accessPick) {
    return;
  }

  const prompt = await vscode.window.showInputBox({
    title: "Prompt",
    prompt: "What should the Cursor agent do?",
    placeHolder: "Look up the latest AI news and write a short briefing with source links.",
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : "Enter a prompt"),
  });
  if (!prompt) {
    return;
  }

  const folderPick = await vscode.window.showOpenDialog({
    title: "Folder for the script and the result",
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "Use this folder",
  });
  const folder = folderPick?.[0]?.fsPath;
  if (!folder) {
    return;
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
        description: onWindows
          ? "Task Scheduler wakes this PC for this job"
          : "Lid open, and you already logged in",
        wake: repeatPick.repeat as WakeMode,
      },
    ],
    { title: onWindows ? "Should the PC wake for this job?" : "Should the Mac wake for this job?", ignoreFocusOut: true },
  );
  if (!wakePick) {
    return;
  }

  if (!onWindows && wakePick.wake === "daily") {
    const confirmWake = await vscode.window.showWarningMessage(
      "A daily wake replaces the Mac’s existing repeating power schedule. macOS will ask for your password.",
      { modal: true },
      "Replace it",
    );
    if (confirmWake !== "Replace it") {
      return;
    }
  }

  const when = nextRun(parsed.hour, parsed.minute);
  const computer = onWindows ? "Windows PC" : "Mac";
  const summary = [
    `${name.trim()} will run the Cursor agent on this ${computer} at ${formatClock(parsed.hour, parsed.minute)}.`,
    repeatPick.repeat === "once" ? `The first run is ${formatWhen(when)}.` : "It repeats every day.",
    accessPick.fileAccess === "edit-folder"
      ? "The agent may change files in the chosen folder."
      : "The agent will only write its answer into that folder.",
    wakePick.wake === "none"
      ? onWindows
        ? "The PC must be awake."
        : "The Mac must be awake. A closed lid will not run the job."
      : onWindows
        ? "Task Scheduler will wake the PC from sleep for this job. Stay logged in."
        : "The Mac will wake one minute earlier if it is asleep with the lid open.",
    loggedIn ? "The terminal agent is logged in." : "Log in with `agent login` before it runs.",
  ].join(" ");

  const confirmed = await vscode.window.showInformationMessage(summary, { modal: true }, "Create schedule");
  if (confirmed !== "Create schedule") {
    return;
  }

  const job: ScheduleJob = {
    id: makeId(name),
    name: name.trim(),
    prompt: prompt.trim(),
    hour: parsed.hour,
    minute: parsed.minute,
    repeat: repeatPick.repeat,
    fileAccess: accessPick.fileAccess,
    folder,
    wake: wakePick.wake,
    agentPath,
    createdAt: new Date().toISOString(),
  };

  try {
    await installJob(job, when);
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

  void vscode.window.showInformationMessage(`Scheduled “${job.name}”. The script is in ${job.folder}.`);
}

async function removeSchedule(store: JobStore, schedules: ScheduleTree): Promise<void> {
  const jobs = await store.list();
  if (jobs.length === 0) {
    void vscode.window.showInformationMessage("There are no saved schedules.");
    return;
  }
  const pick = await vscode.window.showQuickPick(
    jobs.map((job) => ({
      label: job.name,
      description: `${formatClock(job.hour, job.minute)} · ${job.repeat}`,
      job,
    })),
    { title: "Remove a schedule", ignoreFocusOut: true },
  );
  if (!pick) {
    return;
  }
  if (process.platform === "darwin" && pick.job.wake === "daily") {
    const confirm = await vscode.window.showWarningMessage(
      "This also cancels the Mac’s repeating wake schedule. macOS will ask for your password.",
      { modal: true },
      "Remove it",
    );
    if (confirm !== "Remove it") {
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
  await uninstallJob(pick.job);
  await store.remove(pick.job.id);
  schedules.refresh();
  void vscode.window.showInformationMessage(`Removed “${pick.job.name}”.`);
}

async function openSchedule(job: ScheduleJob): Promise<void> {
  await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(job.folder));
}

function parseTime(value: string): { hour: number; minute: number } | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return undefined;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    return undefined;
  }
  return { hour, minute };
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
