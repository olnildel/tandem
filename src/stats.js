import { addDays, mondayOf } from './dates.js';

// `days` is a Map of date -> { steps, workouts } for one person.
export const active = (d, goal) => !!d && ((d.workouts?.length ?? 0) > 0 || (d.steps ?? 0) >= goal);

/** Active days in a row. Today only counts once it is active, and never breaks the run. */
export function streak(days, goal, today) {
  let d = active(days.get(today), goal) ? today : addDays(today, -1), n = 0;
  while (active(days.get(d), goal)) { n++; d = addDays(d, -1); }
  return n;
}

export function week(days, monday) {
  const list = Array.from({ length: 7 }, (_, i) => days.get(addDays(monday, i)) ?? {});
  const workouts = list.flatMap((d) => d.workouts ?? []);
  return {
    list,
    workouts: workouts.length,
    minutes: workouts.reduce((n, w) => n + w.min, 0),
    steps: list.reduce((n, d) => n + (d.steps ?? 0), 0),
  };
}

export const lastWeeks = (today, n) => Array.from({ length: n }, (_, i) => addDays(mondayOf(today), (i - n + 1) * 7));

/** Weigh-ins sorted by date, each with the change since the first one. */
export const weightSeries = (weights) => {
  const s = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  return s.map((w) => ({ date: w.date, kg: w.kg, diff: Math.round((w.kg - s[0].kg) * 10) / 10 }));
};
