import test from 'node:test';
import assert from 'node:assert/strict';
import { weekNo, mondayOf, addDays } from '../src/dates.js';
import { streak, week, weightSeries } from '../src/stats.js';

test('weeks start on Monday and use ISO numbers', () => {
  assert.equal(mondayOf('2027-01-01'), '2026-12-28');
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(weekNo('2027-01-01'), 53);
  assert.equal(weekNo('2027-01-04'), 1);
  assert.equal(weekNo('2027-12-31'), 52);
  assert.equal(addDays('2027-03-27', 2), '2027-03-29'); // over the summer-time switch
});
test('streak counts workouts or step-goal days and forgives an unlogged today', () => {
  const d = new Map([['2027-01-02', { workouts: [{ min: 20 }] }], ['2027-01-03', { steps: 8000 }], ['2027-01-04', { steps: 500 }]]);
  assert.equal(streak(d, 8000, '2027-01-04'), 2);
  assert.equal(streak(d, 9000, '2027-01-04'), 0);
});
test('week totals', () => {
  const w = week(new Map([['2027-01-04', { steps: 100, workouts: [{ min: 30 }, { min: 15 }] }], ['2027-01-11', { steps: 9 }]]), '2027-01-04');
  assert.deepEqual([w.workouts, w.minutes, w.steps], [2, 45, 100]);
});
test('weight change is measured from the first weigh-in', () => {
  assert.deepEqual(weightSeries([{ date: '2027-01-11', kg: 79.7 }, { date: '2027-01-04', kg: 80.2 }]).map((x) => x.diff), [0, -0.5]);
});
