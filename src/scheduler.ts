import * as mac from "./mac";
import { nextRun } from "./time";
import { ScheduleJob } from "./types";
import * as windows from "./windows";

export { nextRun };

export function supportsThisComputer(): boolean {
  return process.platform === "darwin" || process.platform === "win32";
}

export async function findCursorAgent(): Promise<string | undefined> {
  if (process.platform === "win32") {
    return windows.findCursorAgent();
  }
  return mac.findCursorAgent();
}

export async function cursorAgentLoggedIn(agentPath: string): Promise<boolean> {
  return mac.cursorAgentLoggedIn(agentPath);
}

export async function installJob(job: ScheduleJob, when: Date, liveSearch = false): Promise<void> {
  if (process.platform === "win32") {
    await windows.installJob(job, when, liveSearch);
    return;
  }
  await mac.installJob(job, when, liveSearch);
}

export async function uninstallJob(job: ScheduleJob): Promise<void> {
  if (process.platform === "win32") {
    await windows.uninstallJob(job);
    return;
  }
  await mac.uninstallJob(job);
}

export async function scheduleWake(job: ScheduleJob, when: Date): Promise<void> {
  if (process.platform === "win32") {
    return;
  }
  await mac.scheduleWake(job, when);
}

export async function cancelDailyWake(): Promise<void> {
  if (process.platform === "win32") {
    return;
  }
  await mac.cancelDailyWake();
}
