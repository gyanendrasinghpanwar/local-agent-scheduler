import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { ScheduleJob } from "./types";

const execFileAsync = promisify(execFile);

export function jobLabel(job: ScheduleJob): string {
  return `com.localagentscheduler.${job.id}`;
}

export function plistPath(job: ScheduleJob): string {
  return path.join(os.homedir(), "Library", "LaunchAgents", `${jobLabel(job)}.plist`);
}

export async function findCursorAgent(): Promise<string | undefined> {
  const candidates = [
    path.join(os.homedir(), ".local", "bin", "agent"),
    "/opt/homebrew/bin/agent",
    "/usr/local/bin/agent",
  ];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      continue;
    }
  }
  return undefined;
}

export async function cursorAgentLoggedIn(agentPath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(agentPath, ["status"], { timeout: 20000 });
    return /logged in/i.test(stdout) && !/not logged in/i.test(stdout);
  } catch {
    return false;
  }
}

export function nextRun(hour: number, minute: number, from = new Date()): Date {
  const next = new Date(from);
  next.setSeconds(0, 0);
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= from.getTime() + 30_000) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

export function formatPmset(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}/${day}/${year} ${hour}:${minute}:00`;
}

export async function installJob(job: ScheduleJob, when: Date, liveSearch = false): Promise<void> {
  await fs.mkdir(job.folder, { recursive: true });
  await fs.mkdir(supportDir(), { recursive: true });
  await fs.mkdir(path.dirname(logPath(job)), { recursive: true });
  await fs.mkdir(path.dirname(plistPath(job)), { recursive: true });
  await fs.writeFile(promptPath(job), job.prompt, "utf8");
  await fs.writeFile(scriptPath(job), scriptFor(job, liveSearch), { encoding: "utf8", mode: 0o755 });
  await fs.writeFile(plistPath(job), plistFor(job, when), "utf8");

  const domain = `gui/${process.getuid?.() ?? os.userInfo().uid}`;
  const label = `${domain}/${jobLabel(job)}`;
  await execFileAsync("launchctl", ["bootout", label]).catch(() => undefined);
  await execFileAsync("launchctl", ["bootstrap", domain, plistPath(job)]);
}

export async function uninstallJob(job: ScheduleJob): Promise<void> {
  const domain = `gui/${process.getuid?.() ?? os.userInfo().uid}`;
  await execFileAsync("launchctl", ["bootout", `${domain}/${jobLabel(job)}`]).catch(() => undefined);
  await fs.rm(plistPath(job), { force: true });
  await fs.rm(scriptPath(job), { force: true });
  await fs.rm(promptPath(job), { force: true });
  if (job.wake === "once" && job.wakeAt) {
    await execFileAsync("pmset", ["schedule", "cancel", "wakeorpoweron", job.wakeAt]).catch(() => undefined);
  }
}

export async function scheduleWake(job: ScheduleJob, when: Date): Promise<void> {
  const wake = new Date(when.getTime() - 60_000);
  if (job.wake === "once") {
    const stamp = formatPmset(wake);
    job.wakeAt = stamp;
    await admin(`pmset schedule wakeorpoweron ${quote(stamp)}`);
    return;
  }
  if (job.wake === "daily") {
    const hour = String(wake.getHours()).padStart(2, "0");
    const minute = String(wake.getMinutes()).padStart(2, "0");
    await admin(`pmset repeat wakeorpoweron MTWRFSU ${hour}:${minute}:00`);
  }
}

export async function cancelDailyWake(): Promise<void> {
  await admin("pmset repeat cancel");
}

function supportDir(): string {
  return path.join(os.homedir(), "Library", "Application Support", "local-agent-scheduler");
}

export function logPath(job: ScheduleJob): string {
  return path.join(os.homedir(), "Library", "Logs", "local-agent-scheduler", `${job.id}.log`);
}

function promptPath(job: ScheduleJob): string {
  return path.join(supportDir(), `${job.id}.prompt.txt`);
}

function scriptPath(job: ScheduleJob): string {
  return path.join(supportDir(), `${job.id}.sh`);
}

const fetchOnlyConfig = path.join(supportDir(), "answer-only-config");

function fetchOnlySetup(): string {
  return `mkdir -p ${quote(fetchOnlyConfig)}
cat > ${quote(path.join(fetchOnlyConfig, "cli-config.json"))} <<'EOF'
{"permissions":{"allow":["WebFetch(*)"],"deny":[]},"approvalMode":"allowlist","autoAcceptWebSearch":true}
EOF
export CURSOR_CONFIG_DIR=${quote(fetchOnlyConfig)}
`;
}

export function scriptFor(job: ScheduleJob, liveSearch = false): string {
  const fetchOnly = job.fileAccess === "answer-only" && liveSearch;
  const modeFlags =
    job.fileAccess === "edit-folder" ? "--force --trust" : fetchOnly ? "--trust --sandbox enabled" : "--mode ask --trust";
  const onceCleanup =
    job.repeat === "once"
      ? `
launchctl bootout "gui/$(id -u)/${jobLabel(job)}" >/dev/null 2>&1 || true
rm -f ${quote(plistPath(job))}
`
      : "";

  return `#!/bin/bash
set -u
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
DIR=${quote(job.folder)}
OUT="$DIR/${job.id}.txt"
LOG=${quote(logPath(job))}
echo "start $(date)" >> "$LOG"
PROMPT="$(cat ${quote(promptPath(job))})"
{
  echo "----- $(date) -----"
  ${fetchOnly ? fetchOnlySetup() : ""}${quote(job.agentPath)} -p ${modeFlags} --workspace "$DIR" --output-format text "$PROMPT"
  status=$?
  echo "exit:$status"
  echo "exit:$status $(date)" >> "$LOG"
} >"$OUT" 2>>"$LOG"
osascript -e ${quote(`display notification "The result is in ${job.folder}" with title "Local Agent Scheduler"`)} >/dev/null 2>&1 || true
${onceCleanup}exit 0
`;
}

export function plistFor(job: ScheduleJob, when: Date): string {
  const calendar = [
    `    <key>Hour</key>`,
    `    <integer>${job.hour}</integer>`,
    `    <key>Minute</key>`,
    `    <integer>${job.minute}</integer>`,
  ];
  if (job.repeat === "once") {
    calendar.unshift(
      `    <key>Month</key>`,
      `    <integer>${when.getMonth() + 1}</integer>`,
      `    <key>Day</key>`,
      `    <integer>${when.getDate()}</integer>`,
    );
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xml(jobLabel(job))}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${xml(scriptPath(job))}</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict>
${calendar.join("\n")}
  </dict>
  <key>RunAtLoad</key>
  <false/>
  <key>StandardOutPath</key>
  <string>${xml(logPath(job))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(logPath(job))}</string>
</dict>
</plist>
`;
}

async function admin(command: string): Promise<void> {
  const source = `do shell script ${appleQuote(command)} with administrator privileges`;
  await execFileAsync("osascript", ["-e", source]);
}

function quote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function appleQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
