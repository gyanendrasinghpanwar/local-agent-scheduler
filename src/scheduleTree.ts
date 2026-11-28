import * as vscode from "vscode";
import { resultExists } from "./result";
import { JobStore } from "./store";
import { ScheduleJob } from "./types";

const scheme = "local-agent-scheduler";

export class ScheduleTree implements vscode.TreeDataProvider<ScheduleJob>, vscode.FileDecorationProvider {
  private readonly changes = new vscode.EventEmitter<ScheduleJob | undefined>();
  readonly onDidChangeTreeData = this.changes.event;
  private readonly decorationChanges = new vscode.EventEmitter<vscode.Uri | vscode.Uri[] | undefined>();
  readonly onDidChangeFileDecorations = this.decorationChanges.event;

  constructor(private readonly store: JobStore) {}

  refresh(): void {
    this.changes.fire(undefined);
    this.decorationChanges.fire(undefined);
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
    item.resourceUri = vscode.Uri.from({ scheme, path: `/${job.id}` });
    item.iconPath = new vscode.ThemeIcon(
      done ? "pass-filled" : "clock",
      new vscode.ThemeColor(done ? "charts.green" : "charts.yellow"),
    );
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

  async provideFileDecoration(uri: vscode.Uri): Promise<vscode.FileDecoration | undefined> {
    if (uri.scheme !== scheme) {
      return undefined;
    }
    const id = uri.path.replace(/^\//, "");
    const job = (await this.store.list()).find((item) => item.id === id);
    if (!job) {
      return undefined;
    }
    if (resultExists(job)) {
      return { color: new vscode.ThemeColor("charts.green"), tooltip: "Done" };
    }
    return { color: new vscode.ThemeColor("charts.yellow"), tooltip: "Waiting" };
  }
}
