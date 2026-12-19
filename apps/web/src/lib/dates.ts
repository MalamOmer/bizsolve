export type Period = 'today' | 'week' | 'month';

export function startOf(period: Period, now = new Date()): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // weeks start on Monday
  if (period === 'month') d.setDate(1);
  return d.getTime();
}

export function shortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

export function dateTime(ms: number): string {
  return new Date(ms).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
