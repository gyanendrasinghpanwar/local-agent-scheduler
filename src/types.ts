export type Repeat = "once" | "daily";
export type FileAccess = "answer-only" | "edit-folder";
export type WakeMode = "none" | "once" | "daily";

export interface ScheduleJob {
  id: string;
  name: string;
  prompt: string;
  hour: number;
  minute: number;
  repeat: Repeat;
  fileAccess: FileAccess;
  folder: string;
  wake: WakeMode;
  wakeAt?: string;
  agentPath: string;
  createdAt: string;
}
