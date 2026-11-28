import * as fs from "fs";
import * as path from "path";
import { ScheduleJob } from "./types";

export function resultFile(job: ScheduleJob): string {
  return path.join(job.folder, `${job.id}.txt`);
}

export function resultExists(job: ScheduleJob): boolean {
  try {
    return fs.existsSync(resultFile(job));
  } catch {
    return false;
  }
}
