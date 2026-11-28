import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { ScheduleJob } from "./types";

const execFileAsync = promisify(execFile);
const taskFolder = "\\LocalAgentScheduler\\";

export async function findCursorAgent(): Promise<string | undefined> {
  const localAppData = process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local");
  const candidates = [
    path.join(os.homedir(), ".local", "bin", "agent.exe"),
    path.join(os.homedir(), ".local", "bin", "agent.cmd"),
    path.join(localAppData, "cursor-agent", "agent.exe"),
    path.join(localAppData, "cursor-agent", "agent.cmd"),
  ];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  try {
    const { stdout } = await execFileAsync("where.exe", ["agent"], { timeout: 10000 });
    return stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  } catch {
    return undefined;
  }
}

export async function installJob(job: ScheduleJob, when: Date, liveSearch = false): Promise<void> {
  await fs.mkdir(job.folder, { recursive: true });
  await fs.writeFile(promptPath(job), job.prompt, "utf8");
  await fs.writeFile(scriptPath(job), scriptFor(job, liveSearch), "utf8");
  await runPowerShell(registerCommand(job, when));
}

export async function uninstallJob(job: ScheduleJob): Promise<void> {
  const command = `Unregister-ScheduledTask -TaskName ${ps(job.id)} -TaskPath ${ps(taskFolder)} -Confirm:$false -ErrorAction SilentlyContinue`;
  await runPowerShell(command).catch(() => undefined);
  await fs.rm(scriptPath(job), { force: true });
  await fs.rm(promptPath(job), { force: true });
}

function promptPath(job: ScheduleJob): string {
  return path.join(job.folder, `${job.id}.prompt.txt`);
}

function scriptPath(job: ScheduleJob): string {
  return path.join(job.folder, `${job.id}.ps1`);
}

const fetchOnlyConfigJson =
  '{"permissions":{"allow":["WebFetch(*)"],"deny":[]},"approvalMode":"allowlist","autoAcceptWebSearch":true}';

function fetchOnlySetup(): string {
  return `$cfg = Join-Path $env:LOCALAPPDATA 'local-agent-scheduler\\answer-only-config'
New-Item -ItemType Directory -Force -Path $cfg | Out-Null
Set-Content -Path (Join-Path $cfg 'cli-config.json') -Value '${fetchOnlyConfigJson}' -Encoding utf8
$env:CURSOR_CONFIG_DIR = $cfg
`;
}

export function scriptFor(job: ScheduleJob, liveSearch = false): string {
  const fetchOnly = job.fileAccess === "answer-only" && liveSearch;
  const mode =
    job.fileAccess === "edit-folder"
      ? "'-p','--force','--trust'"
      : fetchOnly
        ? "'-p','--trust','--sandbox','enabled'"
        : "'-p','--mode','ask','--trust'";
  const once =
    job.repeat === "once"
      ? `Unregister-ScheduledTask -TaskName ${ps(job.id)} -TaskPath ${ps(taskFolder)} -Confirm:$false -ErrorAction SilentlyContinue`
      : "";
  return `$ErrorActionPreference = 'Continue'
$env:PATH = "$env:USERPROFILE\\.local\\bin;$env:LOCALAPPDATA\\cursor-agent;" + $env:PATH
$dir = ${ps(job.folder)}
$prompt = [System.IO.File]::ReadAllText(${ps(promptPath(job))}, [System.Text.UTF8Encoding]::new($false))
$out = Join-Path $dir ${ps(`${job.id}.txt`)}
$agent = ${ps(job.agentPath)}
${fetchOnly ? fetchOnlySetup() : ""}$flags = @(${mode}, '--workspace', $dir, '--output-format', 'text')
$result = & $agent @flags $prompt 2>&1 | Out-String
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
[System.IO.File]::WriteAllText($out, ("----- {0} -----{1}{2}{1}exit:{3}" -f $stamp, [Environment]::NewLine, $result, $LASTEXITCODE))
try {
  $shell = New-Object -ComObject WScript.Shell
  [void]$shell.Popup("The result is in $dir", 5, 'Local Agent Scheduler', 64)
} catch {}
${once}
`;
}

export function registerCommand(job: ScheduleJob, when: Date): string {
  const at = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
  const trigger =
    job.repeat === "daily"
      ? `New-ScheduledTaskTrigger -Daily -At ${ps(at)}`
      : `New-ScheduledTaskTrigger -Once -At ${ps(localTimestamp(when))}`;
  const wake = job.wake === "none" ? "" : " -WakeToRun";
  const argument = `-NoProfile -ExecutionPolicy Bypass -File ${scriptPath(job)}`;
  return `
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${ps(argument)}
$trigger = ${trigger}
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries${wake}
Register-ScheduledTask -TaskName ${ps(job.id)} -TaskPath ${ps(taskFolder)} -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
`;
}

async function runPowerShell(command: string): Promise<void> {
  await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command],
    { windowsHide: true },
  );
}

function localTimestamp(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}T${hour}:${minute}:00`;
}

function ps(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
