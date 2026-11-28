import * as vscode from "vscode";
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
    const item = new vscode.TreeItem(job.name, vscode.TreeItemCollapsibleState.None);
    const hour = String(job.hour).padStart(2, "0");
    const minute = String(job.minute).padStart(2, "0");
    const repeat = job.repeat === "daily" ? "every day" : "once";
    item.description = `${hour}:${minute} · ${repeat}`;
    item.tooltip = `${job.prompt}\n\n${job.folder}`;
    item.command = {
      command: "localAgentScheduler.openSchedule",
      title: "Open schedule folder",
      arguments: [job],
    };
    return item;
  }

  async getChildren(): Promise<ScheduleJob[]> {
    return this.store.list();
  }
}
