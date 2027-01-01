import * as data from './data.js';
import { h } from './dom.js';
import { iso, addDays, mondayOf, weekday, weekNo, parse, fmt, shortDate } from './dates.js';
import { active, streak, week, lastWeeks, weightSeries } from './stats.js';
import { columns, weightLines, legend, table } from './charts.js';

const TYPES = { gym: 'Gym', run: 'Run', home: 'Home', walk: 'Walk', bike: 'Bike', swim: 'Swim', yoga: 'Yoga', other: 'Other' };
const MAX_WORKOUTS = 4;
const root = document.getElementById('app');
const num = (n) => n.toLocaleString('en-GB');
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;

const s = {
  screen: 'loading', tab: 'log', user: null, error: '', mode: 'in', busy: false,
  home: null, people: null, days: null, weights: null, saving: false,
  day: iso(new Date()), weekBack: 0, draft: null, fixing: false, toast: '',
};
let today = iso(new Date());
let stopWatching = () => {};

// ---------- start ----------
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('join')) {
  localStorage.setItem('invite', hash.get('join'));
  history.replaceState(null, '', location.pathname);
  s.mode = 'up';
}

if (!data.configured) { s.screen = 'setup'; render(); } else data.onUser(onUser);

async function onUser(user) {
  stopWatching(); stopWatching = () => {};
  s.user = user;
  if (!user) { s.screen = 'auth'; return render(); }
  // During sign-up the name arrives just after the account does; signUp() calls back here.
  if (s.busy && s.mode === 'up') return;
  s.screen = 'loading'; render();
  try {
    let state = await data.enter(user.uid);
    const invite = localStorage.getItem('invite');
    if (state === 'needs-invite' && invite) {
      localStorage.removeItem('invite');
      await data.join(user.uid, invite).then(() => { state = 'member'; }, () => { s.error = 'That invite link did not work. Ask for it again and paste it here.'; });
    }
    if (state === 'needs-invite') { s.screen = 'join'; return render(); }
    localStorage.removeItem('invite');
    start();
  } catch (e) {
    s.screen = 'offline'; s.error = message(e); render();
  }
}

function start() {
  const jan1 = `${today.slice(0, 4)}-01-01`, eight = lastWeeks(today, 8)[0];
  s.from = jan1 < eight ? jan1 : eight;
  s.screen = 'app';
  stopWatching = data.watch(s.from, (patch) => {
    Object.assign(s, patch);
    if (s.people && !s.people[s.user.uid] && s.home) {
      s.people[s.user.uid] = { name: (s.user.displayName || 'Me').slice(0, 20), stepGoal: 8000, workoutGoal: 3 };
      write(data.saveProfile(s.user.uid, s.people[s.user.uid]));
    }
    render(true);
  }, (e) => { s.screen = 'offline'; s.error = message(e); render(); });
  render();
}

// ---------- helpers ----------
function message(e) {
  return {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/invalid-email': 'That email address does not look right.',
    'auth/email-already-in-use': 'There is already an account with that email. Sign in instead.',
    'auth/weak-password': 'Pick a longer password.',
    'auth/password-does-not-meet-requirements': 'Pick a longer password.',
    'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
    'auth/operation-not-allowed': 'Email sign-in is not switched on in Firebase yet.',
    'auth/configuration-not-found': 'Email sign-in is not switched on in Firebase yet.',
    'permission-denied': 'The database refused that. Check that the rules are published in Firebase.',
    unavailable: 'No connection. Check your internet and try again.',
  }[e?.code] ?? `Something went wrong (${e?.code ?? e?.message ?? 'unknown'}).`;
}
let toastTimer;
function toast(text) {
  s.toast = text; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { s.toast = ''; paintToast(); }, 5000);
  paintToast();
}
function paintToast() {
  let t = document.getElementById('toast');
  if (!t) document.body.append(t = h('div', { id: 'toast', role: 'status' }));
  t.textContent = s.toast; t.hidden = !s.toast;
}
/** Writes land in the local copy at once and sync when online, so nothing waits for them. */
const write = (promise) => promise.catch((e) => toast(`Not saved. ${message(e)}`));

const members = () => {
  const ids = s.home?.members ?? [];
  return ids.map((uid, slot) => ({
    uid, slot, me: uid === s.user.uid,
    ...(s.people?.[uid] ?? { name: '…', stepGoal: 8000, workoutGoal: 3 }),
    days: new Map((s.days ?? []).filter((d) => d.uid === uid).map((d) => [d.date, d])),
    weights: (s.weights ?? []).filter((w) => w.uid === uid),
  }));
};
const mine = () => members().find((p) => p.me);
const set = (patch) => { Object.assign(s, patch); render(); };
const label = (text, cls = '') => h('span', { class: `label ${cls}` }, text);
const chevron = (left, on, name, fn) => h('button', { class: 'chev', 'aria-label': name, disabled: !on, onclick: fn },
  h('svg', { viewBox: '0 0 14 14', 'aria-hidden': 'true' }, h('path', { d: left ? 'M9 2L4 7l5 5' : 'M5 2l5 5-5 5' })));
const card = (title, aside, ...kids) => h('section', { class: 'card' }, h('header', null, h('h2', null, title), aside && label(aside)), ...kids);
const brand = () => h('div', { class: 'brand', 'aria-label': 'Tandem' }, h('i', { class: 'dot p0' }), h('i', { class: 'dot p1' }), h('span', null, 'Tandem'));

// ---------- signed out ----------
function authScreen() {
  const up = s.mode === 'up';
  const go = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    s.busy = true; s.error = ''; setBusy(e.target, true);
    try {
      if (up) await data.signUp(f.name.trim(), f.email.trim(), f.password);
      else await data.signIn(f.email.trim(), f.password);
      s.busy = false;
      if (up) onUser(s.user);
    } catch (err) {
      s.busy = false; setBusy(e.target, false); showError(message(err));
    }
  };
  const forgot = async () => {
    const email = root.querySelector('[name=email]').value.trim();
    if (!email) return showError('Type your email first, then tap the link again.');
    try { await data.resetPassword(email); showError('If that email has an account, a reset link is on its way.'); } catch (e) { showError(message(e)); }
  };
  return h('main', { class: 'narrow' }, brand(),
    h('h1', null, up ? 'Create your account' : 'Sign in'),
    up && localStorage.getItem('invite') && h('p', null, 'You have been invited. Pick a name and a password and you are in.'),
    h('form', { onsubmit: go },
      up && field('Name', { name: 'name', required: true, maxlength: 20, autocomplete: 'given-name' }),
      field('Email', { name: 'email', type: 'email', required: true, autocomplete: 'email' }),
      field('Password', { name: 'password', type: 'password', required: true, minlength: up ? 8 : null, autocomplete: up ? 'new-password' : 'current-password' }, up && 'At least 8 characters.'),
      h('p', { class: 'error', role: 'alert' }, s.error),
      h('button', { class: 'primary' }, up ? 'Create account' : 'Sign in')),
    !up && h('button', { class: 'link', onclick: forgot }, 'Forgot your password?'),
    h('button', { class: 'link', onclick: () => set({ mode: up ? 'in' : 'up', error: '' }) }, up ? 'I already have an account' : 'Create an account'));
}
const field = (name, attrs, hint) => h('label', { class: 'field' }, label(name), h('input', attrs), hint && h('small', null, hint));
const setBusy = (form, on) => { form.querySelector('button').disabled = on; };
function showError(text) { s.error = text; const p = root.querySelector('.error'); if (p) p.textContent = text; }

function joinScreen() {
  const go = async (e) => {
    e.preventDefault();
    const raw = new FormData(e.target).get('invite').trim();
    setBusy(e.target, true);
    try { await data.join(s.user.uid, raw.includes('join=') ? decodeURIComponent(raw.split('join=')[1]) : raw); s.error = ''; start(); } catch { setBusy(e.target, false); showError('That invite did not work. Ask for the link again.'); }
  };
  return h('main', { class: 'narrow' }, brand(), h('h1', null, 'Paste your invite link'),
    h('p', null, 'This tracker is already in use by someone. They can send you the link from Settings.'),
    h('form', { onsubmit: go }, field('Invite link', { name: 'invite', required: true, autocomplete: 'off' }), h('p', { class: 'error', role: 'alert' }, s.error), h('button', { class: 'primary' }, 'Join')),
    h('button', { class: 'link', onclick: data.leaveDevice }, 'Sign out'));
}

// ---------- log ----------
function logScreen() {
  const me = mine(), other = members().find((p) => !p.me);
  const d = me.days.get(s.day) ?? {}, workouts = d.workouts ?? [], isToday = s.day === today;
  return h('main', null,
    h('div', { class: 'stepper' }, chevron(true, s.day > s.from, 'Previous day', () => set({ day: addDays(s.day, -1), draft: null })),
      h('h1', { class: 'label ink' }, `${isToday ? 'Today · ' : ''}${fmt(s.day, { weekday: 'short', day: 'numeric', month: 'short' })}`),
      chevron(false, s.day < today, 'Next day', () => set({ day: addDays(s.day, 1), draft: null }))),
    other && h('p', { class: 'nudge' }, h('i', { class: `dot p${other.slot}` }), h('span', null, partnerLine(other))),
    workoutCard(me, workouts),
    stepsCard(me, d),
    isToday && weightCard(me));
}

function partnerLine(p) {
  const d = p.days.get(s.day), when = s.day === today ? 'today' : 'this day', bits = [];
  for (const w of d?.workouts ?? []) bits.push(`${TYPES[w.type]} ${w.min} min`);
  if (d?.steps != null) bits.push(plural(d.steps, 'step'));
  return bits.length ? `${p.name} ${when}: ${bits.join(', ')}` : `${p.name} has not logged anything ${s.day === today ? 'yet today' : 'this day'}`;
}

function workoutCard(me, workouts) {
  const dr = s.draft;
  const save = (list) => write(data.saveDay(me.uid, s.day, { workouts: list }));
  const add = () => {
    const min = Math.round(+dr.min);
    if (!(min >= 1 && min <= 600)) return toast('Minutes should be between 1 and 600.');
    const list = [...workouts, { id: crypto.randomUUID(), type: dr.type, min, note: dr.note.trim() }];
    s.draft = null; save(list); render();
  };
  return card('Workouts', workouts.length ? plural(workouts.reduce((n, w) => n + w.min, 0), 'minute') : 'None yet',
    workouts.length > 0 && h('ul', { class: 'rows' }, workouts.map((w) => h('li', null, h('i', { class: `dot p${me.slot}` }),
      h('div', null, h('strong', null, TYPES[w.type]), w.note && h('small', null, w.note)), h('span', { class: 'read sm' }, `${w.min} min`),
      h('button', { class: 'x', 'aria-label': `Remove ${TYPES[w.type]}, ${w.min} minutes`, onclick: () => { save(workouts.filter((v) => v.id !== w.id)); render(); } }, '×')))),
    workouts.length < MAX_WORKOUTS && h('div', { class: 'tiles four', role: 'group', 'aria-label': 'Add a workout' }, Object.entries(TYPES).map(([k, v]) =>
      h('button', { class: 'tile', 'aria-pressed': String(dr?.type === k), onclick: () => set({ draft: dr?.type === k ? null : { min: dr?.min ?? 30, note: dr?.note ?? '', type: k } }) }, v))),
    dr && h('div', { class: 'draft' },
      h('div', { class: 'tiles five' }, [15, 30, 45, 60].map((m) => h('button', { class: 'tile', 'aria-pressed': String(+dr.min === m), onclick: () => { dr.min = m; render(); } }, String(m))),
        h('input', { class: 'tile', 'aria-label': 'Other number of minutes', placeholder: 'min', inputmode: 'numeric', value: [15, 30, 45, 60].includes(+dr.min) ? '' : dr.min, onfocus: (e) => e.target.select(), oninput: (e) => { dr.min = e.target.value; root.querySelectorAll('.five button').forEach((b) => b.setAttribute('aria-pressed', 'false')); } })),
      field('Note (optional)', { maxlength: 80, value: dr.note, oninput: (e) => { dr.note = e.target.value; } }),
      h('button', { class: 'primary', onclick: add }, `Add ${TYPES[dr.type].toLowerCase()} workout`)));
}

function stepsCard(me, d) {
  const pct = Math.min(1, (d.steps ?? 0) / me.stepGoal), lit = Math.floor(pct * 20);
  const change = (e) => {
    const raw = e.target.value.replace(/[\s.,]/g, '');
    const steps = raw === '' ? null : Number(raw);
    if (steps !== null && !(Number.isInteger(steps) && steps >= 0 && steps <= 100000)) { toast('Steps should be a whole number up to 100,000.'); return render(); }
    if (steps !== (d.steps ?? null)) write(data.saveDay(me.uid, s.day, { steps }));
  };
  return card('Steps', `Goal ${num(me.stepGoal)}`,
    h('input', { class: 'big', 'aria-label': 'Steps', inputmode: 'numeric', enterkeyhint: 'done', placeholder: '0', value: d.steps == null ? '' : num(d.steps), onfocus: (e) => { e.target.value = d.steps ?? ''; e.target.select(); }, onchange: change, onkeydown: (e) => e.key === 'Enter' && e.target.blur() }),
    h('div', { class: 'track', role: 'img', 'aria-label': `${Math.round(pct * 100)}% of the goal` }, Array.from({ length: 20 }, (_, i) => h('i', { class: i < lit ? `dot p${me.slot}` : 'dot' }))));
}

function weightCard(me) {
  const wk = mondayOf(today), w = me.weights.find((v) => v.week === wk);
  const next = `Next weigh-in from ${fmt(addDays(wk, 7), { weekday: 'long', day: 'numeric', month: 'short' })}.`;
  const canFix = w && Date.now() < w.at.toMillis() + 864e5;
  const save = (e) => {
    e.preventDefault();
    const kg = Math.round(parseFloat(new FormData(e.target).get('kg').replace(',', '.')) * 10) / 10;
    if (!(kg >= 30 && kg <= 300)) return toast('Weight should be between 30 and 300 kg.');
    document.activeElement?.blur(); s.fixing = false;
    write(w ? data.fixWeight(me.uid, wk, kg) : data.addWeight(me.uid, wk, today, kg)); render();
  };
  if (w && !(s.fixing && canFix)) return card('Weight', 'Done this week',
    h('div', { class: 'split' }, h('span', { class: 'read' }, w.kg.toFixed(1), h('small', null, 'kg')),
      canFix && h('span', null, h('button', { class: 'link', onclick: () => set({ fixing: true }) }, 'Fix'), h('button', { class: 'link', onclick: () => { write(data.removeWeight(me.uid, wk)); render(); } }, 'Remove'))),
    h('p', { class: 'hint' }, next));
  return card('Weight', 'Once a week, optional', h('form', { class: 'split', onsubmit: save },
    h('input', { class: 'big', name: 'kg', 'aria-label': 'Weight in kilograms', inputmode: 'decimal', autocomplete: 'off', placeholder: '00.0', value: w?.kg ?? '' }), h('button', { class: 'primary small' }, 'Save')),
  h('p', { class: 'hint' }, w ? 'You can fix a typo for 24 hours.' : 'Skip it if you like. Both of you can see it.'));
}

// ---------- us ----------
function usScreen() {
  const both = members(), monday = addDays(mondayOf(today), -7 * s.weekBack), oldest = mondayOf(s.from);
  const wk = both.map((p) => ({ p, w: week(p.days, monday) }));
  const sum = (k) => wk.reduce((n, x) => n + x.w[k], 0);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const weeks = lastWeeks(today, 8);
  const hist = both.map((p) => ({ p, w: weeks.map((m) => week(p.days, m)) }));
  const names = both.map((p) => p.name);
  const weigh = both.map((p) => ({ slot: p.slot, name: p.name, points: weightSeries(p.weights).map((w) => ({ t: +parse(w.date), diff: w.diff, kg: w.kg, title: shortDate(w.date) })) })).filter((x) => x.points.length);
  return h('main', { class: 'wide' },
    h('div', { class: 'stepper' }, chevron(true, monday > oldest, 'Previous week', () => set({ weekBack: s.weekBack + 1 })),
      h('h1', { class: 'label ink' }, `Week ${weekNo(monday)} · ${shortDate(monday)} – ${shortDate(days[6])}`),
      chevron(false, s.weekBack > 0, 'Next week', () => set({ weekBack: s.weekBack - 1 }))),
    both.length < 2 && inviteCard(),
    h('section', { class: 'card hero' },
      h('header', null, h('h2', null, both.length > 1 ? 'Together' : 'Your week'), label(s.weekBack ? '' : 'This week')),
      h('div', { class: 'hero-nums' }, h('div', null, h('span', { class: 'read xl' }, String(sum('workouts'))), label(sum('workouts') === 1 ? 'workout' : 'workouts')), h('div', null, h('span', { class: 'read lg' }, num(sum('steps'))), label('steps'))),
      h('div', { class: 'duo' }, wk.map(({ p, w }) => h('div', null,
        h('div', { class: 'who' }, h('i', { class: `dot p${p.slot}` }), h('strong', null, p.name)),
        h('div', { class: 'track left', role: 'img', 'aria-label': `${w.workouts} of ${p.workoutGoal} workouts` }, Array.from({ length: Math.max(p.workoutGoal, Math.min(w.workouts, 14)) }, (_, i) => h('i', { class: i < w.workouts ? `dot p${p.slot}` : 'dot' }))),
        h('dl', null, stat('Workouts', `${w.workouts}/${p.workoutGoal}`), stat('Minutes', num(w.minutes)), stat('Steps', num(w.steps)), stat('Streak', plural(streak(p.days, p.stepGoal, today), 'day'))))))),
    card('Day by day', 'Workout or step goal',
      h('div', { class: 'matrix', role: 'img', 'aria-label': wk.map(({ p, w }) => `${p.name} was active ${w.list.filter((d) => active(d, p.stepGoal)).length} of 7 days`).join(', ') },
        h('span'), days.map((d) => label('MTWTFSS'[weekday(d)], d === today ? 'ink' : '')),
        wk.map(({ p, w }) => [h('span', { class: 'label name' }, p.name), w.list.map((d, i) => h('i', { class: active(d, p.stepGoal) ? `dot p${p.slot}` : days[i] > today ? 'dot tiny' : 'dot' }))]))),
    card('Steps per day', null, legend(both), columns({ label: 'Steps per day', labels: [...'MTWTFSS'], titles: days.map((d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })), unit: 'steps', start: s.weekBack ? 6 : weekday(today), series: wk.map(({ p, w }) => ({ slot: p.slot, name: p.name, values: w.list.map((d) => d.steps ?? 0) })) }),
      table(['Day', ...names], days.map((d, i) => [shortDate(d), ...wk.map((x) => num(x.w.list[i].steps ?? 0))]))),
    card('Workouts, last 8 weeks', null, legend(both), columns({ label: 'Workouts per week', labels: weeks.map((m) => `W${weekNo(m)}`), titles: weeks.map((m) => `Week ${weekNo(m)}`), unit: 'workouts', start: 7, series: hist.map(({ p, w }) => ({ slot: p.slot, name: p.name, values: w.map((x) => x.workouts) })) }),
      table(['Week', ...names.flatMap((n) => [`${n} workouts`, `${n} steps`])], weeks.map((m, i) => [`W${weekNo(m)}`, ...hist.flatMap((x) => [x.w[i].workouts, num(x.w[i].steps)])]))),
    card('Weight', 'Change in kg', weigh.length ? [legend(weigh), weightLines(weigh), table(['Date', 'Who', 'kg', 'Change'], weigh.flatMap((x) => x.points.map((p) => ({ ...p, name: x.name }))).sort((a, b) => b.t - a.t).map((p) => [p.title, p.name, p.kg.toFixed(1), p.diff]))]
      : h('p', { class: 'hint' }, 'Your first weigh-in becomes the starting line. Log one from the Log tab.')),
    yearCard(both));
}
const stat = (k, v) => [h('dt', null, k), h('dd', null, v)];

function yearCard(both) {
  const y = today.slice(0, 4), tally = [0, 0, 0];
  const rows = Array.from({ length: 12 }, (_, m) => {
    const mm = String(m + 1).padStart(2, '0'), len = new Date(+y, m + 1, 0).getDate();
    return [label(fmt(`${y}-${mm}-01`, { month: 'short' }), today.slice(5, 7) === mm ? 'ink' : ''), Array.from({ length: 31 }, (_, i) => {
      if (i >= len) return h('span');
      const date = `${y}-${mm}-${String(i + 1).padStart(2, '0')}`;
      const on = both.filter((p) => active(p.days.get(date), p.stepGoal));
      if (on.length === 2) tally[2]++; else if (on.length) tally[on[0].slot]++;
      return h('i', { class: `dot ${on.length === 2 ? 'both' : on.length ? `p${on[0].slot}` : date > today ? 'tiny' : ''} ${date === today ? 'now' : ''}` });
    })];
  });
  return card(`Our ${y}`, both.length > 1 ? `Both active ${plural(tally[2], 'day')}` : null, h('div', { class: 'year', role: 'img', 'aria-label': both.map((p) => `${p.name} active alone ${tally[p.slot]} days`).concat(both.length > 1 ? `both active ${tally[2]} days` : []).join(', ') }, rows),
    h('div', { class: 'legend' }, both.map((p) => h('span', null, h('i', { class: `dot p${p.slot}` }), p.name)), both.length > 1 && h('span', null, h('i', { class: 'dot both' }), 'Both')));
}

function inviteCard() {
  const url = `${location.origin}${location.pathname}#join=${s.user.uid}.${s.home.invite}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Tandem', text: 'Join me in Tandem', url });
      else { await navigator.clipboard.writeText(url); toast('Link copied.'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Could not share. Copy the link from the box instead.'); }
  };
  return card('Invite your partner', null, h('p', null, 'Send this link. It works once, and then the tracker is closed to everyone else.'),
    h('input', { class: 'copy', readonly: true, 'aria-label': 'Invite link', value: url, onfocus: (e) => e.target.select() }), h('button', { class: 'primary', onclick: share }, navigator.share ? 'Share link' : 'Copy link'));
}

// ---------- settings ----------
function settingsScreen() {
  const me = mine(), other = members().find((p) => !p.me);
  const save = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), stepGoal = Math.round(+f.stepGoal), workoutGoal = Math.round(+f.workoutGoal), name = f.name.trim();
    if (!name) return toast('Type a name.');
    if (!(stepGoal >= 1000 && stepGoal <= 50000)) return toast('The step goal should be between 1,000 and 50,000.');
    if (!(workoutGoal >= 1 && workoutGoal <= 7)) return toast('The workout goal should be between 1 and 7.');
    document.activeElement?.blur();
    write(data.saveProfile(me.uid, { name, stepGoal, workoutGoal })); toast('Saved.');
  };
  return h('main', null, h('div', { class: 'stepper' }, h('h1', { class: 'label ink' }, 'Settings')),
    !other && inviteCard(),
    h('section', { class: 'card' }, h('header', null, h('h2', null, 'You'), h('i', { class: `dot p${me.slot}` })), h('form', { onsubmit: save },
      field('Name', { name: 'name', maxlength: 20, value: me.name }),
      field('Steps per day', { name: 'stepGoal', inputmode: 'numeric', value: me.stepGoal }),
      field('Workouts per week', { name: 'workoutGoal', inputmode: 'numeric', value: me.workoutGoal }),
      h('button', { class: 'primary' }, 'Save'))),
    card('This device', null, h('p', { class: 'hint' }, `Signed in as ${s.user.email}. Signing out also removes the offline copy from this device.`),
      h('button', { class: 'secondary', onclick: () => (s.saving ? toast('Something is still waiting to sync. Try again when you are online.') : data.leaveDevice()) }, 'Sign out')));
}

// ---------- shell ----------
function appScreen() {
  if (!s.home || !s.people || !s.days || !s.weights) return h('main', { class: 'narrow' }, brand(), h('p', null, 'Loading…'));
  const tab = (id, name) => h('button', { 'aria-current': s.tab === id ? 'page' : null, onclick: () => { set({ tab: id }); scrollTo(0, 0); } }, h('i', { class: 'dot' }), name);
  return [h('header', { class: 'top' }, brand(), label(!navigator.onLine ? 'Offline, syncs later' : s.saving ? 'Saving' : 'Saved')),
    { log: logScreen, us: usScreen, settings: settingsScreen }[s.tab](),
    h('nav', { 'aria-label': 'Pages' }, tab('log', 'Log'), tab('us', 'Us'), tab('settings', 'Settings'))];
}

/** Redraws the page. Updates arriving while someone is typing wait until they leave the field. */
let waiting = false;
function render(live) {
  const typing = root.contains(document.activeElement) && document.activeElement.matches('input:not([readonly])');
  if (live && typing && s.screen === 'app') { waiting = true; return; }
  waiting = false;
  today = iso(new Date());
  const open = [...root.querySelectorAll('details')].map((d) => d.open);
  root.replaceChildren(...[{
    app: appScreen, auth: authScreen, join: joinScreen,
    loading: () => h('main', { class: 'narrow' }, brand(), h('p', null, 'Loading…')),
    setup: () => h('main', { class: 'narrow' }, brand(), h('h1', null, 'Almost ready'), h('p', null, 'The app is published, but it is not connected to its database yet.')),
    offline: () => h('main', { class: 'narrow' }, brand(), h('h1', null, 'Could not open your tracker'), h('p', null, s.error), h('button', { class: 'primary', onclick: () => location.reload() }, 'Try again')),
  }[s.screen]()].flat());
  root.querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; });
}
root.addEventListener('focusout', () => setTimeout(() => { if (waiting) render(true); }, 150));
addEventListener('online', () => render(true));
addEventListener('offline', () => render(true));
document.addEventListener('visibilitychange', () => {
  const now = iso(new Date());
  if (!document.hidden && now !== today) { if (s.day === today) s.day = now; render(true); }
});
if (!__EMULATOR__ && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
