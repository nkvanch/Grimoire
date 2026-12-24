/** The day of a moment as 2026-12-24, where the person is (toISOString gives the day in Greenwich). */
export function dayOf(ms: number): string {
  const d = new Date(ms);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
