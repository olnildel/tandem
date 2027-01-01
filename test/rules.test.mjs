// Run through the emulator: npm run test:rules
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds as ok, assertFails as no } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore';
import { iso, mondayOf, addDays } from '../src/dates.js';

const INVITE = 'abcdefgh23456789';
const today = iso(new Date());
const week = mondayOf(today);
let env, a, b, c, anon;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-tandem', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  a = env.authenticatedContext('a').firestore(); b = env.authenticatedContext('b').firestore();
  c = env.authenticatedContext('c').firestore(); anon = env.unauthenticatedContext().firestore();
});
after(() => env.cleanup());

const home = (db) => doc(db, 'home/main');
const day = (db, uid, d, data) => setDoc(doc(db, `days/${uid}_${d}`), { uid, date: d, ...data }, { merge: true });
const weigh = (db, uid, wk, d, kg) => setDoc(doc(db, `weights/${uid}_${wk}`), { uid, week: wk, date: d, kg, at: serverTimestamp() });

test('the space admits two people and only with the invite', async () => {
  await no(getDoc(home(anon)));
  await no(setDoc(home(anon), { members: ['x'], invite: INVITE, createdAt: serverTimestamp() }));
  await ok(getDoc(home(a)));
  await no(setDoc(home(a), { members: ['a', 'z'], invite: INVITE, createdAt: serverTimestamp() }));
  await ok(setDoc(home(a), { members: ['a'], invite: INVITE, createdAt: serverTimestamp() }));
  await no(getDoc(home(b)));
  await no(updateDoc(home(b), { members: ['a', 'b'], proof: 'wrong-code-000000' }));
  await no(updateDoc(home(b), { members: ['b'], proof: INVITE }));
  await no(updateDoc(home(b), { members: ['a', 'b'] }));
  await ok(updateDoc(home(b), { members: ['a', 'b'], proof: INVITE }));
  await no(updateDoc(home(c), { members: ['a', 'b', 'c'], proof: INVITE }));
  await no(updateDoc(home(a), { members: ['a'] }));
  await no(deleteDoc(home(a)));
});

test('profiles: own only, sane values', async () => {
  const p = { name: 'A', stepGoal: 8000, workoutGoal: 3 };
  await ok(setDoc(doc(a, 'people/a'), p));
  await no(setDoc(doc(a, 'people/b'), p));
  await no(setDoc(doc(c, 'people/c'), p));
  await no(setDoc(doc(a, 'people/a'), { ...p, workoutGoal: 9 }));
});

test('days: both read, each writes only their own', async () => {
  const w = { id: '1', type: 'run', min: 30, note: '' };
  await ok(day(a, 'a', today, { steps: 9000 }));
  await ok(day(a, 'a', today, { workouts: [w, w, w, w] }));
  await no(day(a, 'a', today, { workouts: [w, { ...w, min: 0 }] }));
  await no(day(a, 'a', today, { steps: -1 }));
  await no(day(a, 'a', addDays(today, 3), { steps: 1 }));
  await no(day(b, 'a', today, { steps: 1 }));
  await no(setDoc(doc(a, `days/wrong`), { uid: 'a', date: today, steps: 1 }));
  await ok(getDocs(collection(b, 'days')));
  await no(getDocs(collection(c, 'days')));
  await no(getDocs(collection(anon, 'days')));
  await no(deleteDoc(doc(b, `days/a_${today}`)));
});

test('weight: at most one per person per week', async () => {
  await no(weigh(a, 'a', week, today, 900));
  await no(weigh(a, 'a', today === week ? addDays(week, 1) : today, today, 80)); // id is not a Monday
  await no(weigh(a, 'a', addDays(week, -14), addDays(week, -14), 80)); // not this week
  await no(weigh(a, 'a', addDays(week, 7), addDays(week, 7), 80) );
  await ok(weigh(a, 'a', week, today, 80.5));
  await no(weigh(a, 'a', week, today, 80)); // a second weigh-in
  await ok(updateDoc(doc(a, `weights/a_${week}`), { kg: 81 })); // fixing a typo
  await no(updateDoc(doc(a, `weights/a_${week}`), { date: addDays(week, 1), kg: 79, at: serverTimestamp() }));
  await no(updateDoc(doc(b, `weights/a_${week}`), { kg: 70 }));
  await ok(weigh(b, 'b', week, today, 65)); // the other person has their own slot
  await ok(getDocs(collection(b, 'weights')));
  await no(getDocs(collection(c, 'weights')));
  // A day later the entry is locked.
  await env.withSecurityRulesDisabled((x) => updateDoc(doc(x.firestore(), `weights/a_${week}`), { at: Timestamp.fromMillis(Date.now() - 25 * 3600e3) }));
  await no(updateDoc(doc(a, `weights/a_${week}`), { kg: 79 }));
  await no(deleteDoc(doc(a, `weights/a_${week}`)));
});
