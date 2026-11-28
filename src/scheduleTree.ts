import * as vscode from "vscode";
import { resultExists } from "./result";
import { JobStore } from "./store";
import { ScheduleJob } from "./types";

export class ScheduleTree implements vscode.TreeDataProvider<ScheduleJob> {
  private readonly changes = new vscode.EventEmitter<ScheduleJob | undefined>();
  readonly onDidChangeTreeData = this.changes.event;

  constructor(private readonly store: JobStore) {}

  refresh(): void {
    this.changes.fire(undefined);
  }

  getTreeItem(job: ScheduleJob): vscode.TreeItem {
    const done = resultExists(job);
    const item = new vscode.TreeItem(job.name, vscode.TreeItemCollapsibleState.None);
    const hour = String(job.hour).padStart(2, "0");
    const minute = String(job.minute).padStart(2, "0");
    const repeat = job.repeat === "daily" ? "every day" : "once";
    item.description = done ? `${hour}:${minute} · ${repeat} · done` : `${hour}:${minute} · ${repeat}`;
    item.tooltip = done
      ? `${job.prompt}\n\nResult is ready in ${job.folder}`
      : `${job.prompt}\n\nWaiting to run in ${job.folder}`;
    item.contextValue = done ? "resultReady" : "waiting";
    item.iconPath = new vscode.ThemeIcon(done ? "pass" : "calendar");
    item.command = {
      command: done ? "localAgentScheduler.openResult" : "localAgentScheduler.openSchedule",
      title: done ? "Open result" : "Open schedule folder",
      arguments: [job],
    };
    return item;
  }

  async getChildren(): Promise<ScheduleJob[]> {
    return this.store.list();
  }
}
