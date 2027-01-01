// Dates are plain 'YYYY-MM-DD' strings in the phone's own time zone.
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), 12);
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekday = (s) => (parse(s).getDay() + 6) % 7; // Monday = 0
export const mondayOf = (s) => addDays(s, -weekday(s));
export function weekNo(s) {
  const thu = parse(addDays(mondayOf(s), 3));
  const jan1 = new Date(thu.getFullYear(), 0, 1, 12);
  return 1 + Math.floor(Math.round((thu - jan1) / 864e5) / 7);
}
export const fmt = (s, o) => parse(s).toLocaleDateString('en-GB', o);
export const shortDate = (s) => fmt(s, { day: 'numeric', month: 'short' });
