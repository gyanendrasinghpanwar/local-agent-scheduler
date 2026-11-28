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
