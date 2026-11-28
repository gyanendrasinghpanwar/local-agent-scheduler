import * as fs from "fs/promises";
import * as path from "path";
import * as vscode from "vscode";
import { ScheduleJob } from "./types";

export class JobStore {
  constructor(private readonly file: vscode.Uri) {}

  async list(): Promise<ScheduleJob[]> {
    try {
      const raw = await fs.readFile(this.file.fsPath, "utf8");
      const parsed = JSON.parse(raw) as { jobs?: ScheduleJob[] };
      return Array.isArray(parsed.jobs) ? parsed.jobs : [];
    } catch {
      return [];
    }
  }

  async save(jobs: ScheduleJob[]): Promise<void> {
    await fs.mkdir(path.dirname(this.file.fsPath), { recursive: true });
    await fs.writeFile(this.file.fsPath, JSON.stringify({ jobs }, null, 2));
  }

  async add(job: ScheduleJob): Promise<void> {
    const jobs = await this.list();
    jobs.push(job);
    await this.save(jobs);
  }

  async replace(job: ScheduleJob): Promise<void> {
    const jobs = await this.list();
    const index = jobs.findIndex((item) => item.id === job.id);
    if (index === -1) {
      jobs.push(job);
    } else {
      jobs[index] = job;
    }
    await this.save(jobs);
  }

  async remove(id: string): Promise<ScheduleJob | undefined> {
    const jobs = await this.list();
    const job = jobs.find((item) => item.id === id);
    await this.save(jobs.filter((item) => item.id !== id));
    return job;
  }
}
