export function parseTime(value: string): { hour: number; minute: number } | undefined {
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

export function nextRun(hour: number, minute: number, from = new Date()): Date {
  const next = new Date(from);
  next.setSeconds(0, 0);
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= from.getTime() + 30_000) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

export function formatWhen(date: Date): string {
  return date.toLocaleString();
}
