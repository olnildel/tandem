import { h } from './dom.js';

const W = 340, L = 34; // drawing width, left gutter for the axis
const num = (n) => n.toLocaleString('en-GB');
const compact = (n) => (n >= 10000 ? `${+(n / 1000).toFixed(1)}K` : num(n));

function niceMax(v, whole) {
  if (v <= 0) return whole ? 4 : 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].find((k) => k * p >= v) * p;
  return whole ? Math.max(4, Math.ceil(m / 2) * 2) : m;
}

export const legend = (people) => h('div', { class: 'legend' }, people.map((p) => h('span', null, h('i', { class: `dot p${p.slot}` }), p.name)));

/** The line above a chart that spells out the selected column. Starts on the newest one. */
function readout(title, rows) {
  return h('div', { class: 'readout', 'aria-live': 'polite' }, h('span', null, title),
    rows.map((r) => h('span', null, h('i', { class: `key p${r.slot}` }), h('b', null, r.text), h('em', null, r.name))));
}

/** Grouped columns, one per person. series: [{slot,name,values}], unit: 'steps' */
export function columns({ label, labels, titles, series, unit, start }) {
  const H = 132, top = 8, base = H - 20;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values)), unit === 'workouts');
  const y = (v) => base - (v / max) * (base - top);
  const band = (W - L) / labels.length, bw = Math.min(14, (band - 8) / 2);
  const box = h('div', { class: 'chart' });
  let out;
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': label });
  const pick = (i) => {
    const next = readout(titles[i], series.map((s) => ({ slot: s.slot, name: s.name, text: `${num(s.values[i])} ${s.values[i] === 1 ? unit.slice(0, -1) : unit}` })));
    out?.replaceWith(next); out = next;
    svg.querySelectorAll('.hit').forEach((g, k) => g.classList.toggle('sel', k === i));
  };
  for (const v of [0, max / 2, max]) svg.append(h('line', { class: 'grid', x1: L, x2: W, y1: y(v), y2: y(v) }), h('text', { x: L - 6, y: y(v) + 3, 'text-anchor': 'end' }, compact(v)));
  labels.forEach((text, i) => {
    const x = L + band * i, mid = x + band / 2;
    const g = h('g', { class: 'hit', tabindex: 0, role: 'img', 'aria-label': `${titles[i]}: ${series.map((s) => `${s.name} ${num(s.values[i])}`).join(', ')} ${unit}`, onclick: () => pick(i), onfocus: () => pick(i), onpointerenter: (e) => e.pointerType === 'mouse' && pick(i) },
      h('rect', { class: 'area', x: x + 1, y: 0, width: band - 2, height: H, rx: 6 }));
    series.forEach((s, k) => {
      const v = s.values[i];
      if (!v) return;
      const bx = series.length === 1 ? mid - bw / 2 : mid + (k ? 1 : -1 - bw), t = Math.min(y(v), base - 2), r = Math.min(4, base - t);
      g.append(h('path', { class: `fill p${s.slot}`, d: `M${bx} ${base}V${t + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${base}z` }));
    });
    g.append(h('text', { x: mid, y: H - 5, 'text-anchor': 'middle' }, text));
    svg.append(g);
  });
  pick(start);
  box.append(out, svg);
  return box;
}

/** Weight change over time. series: [{slot,name,points:[{t,diff,kg,title}]}] */
export function weightLines(series) {
  const H = 150, top = 12, base = H - 20, right = W - 8;
  const pts = series.flatMap((s) => s.points);
  const t0 = Math.min(...pts.map((p) => p.t)), t1 = Math.max(...pts.map((p) => p.t), t0 + 21 * 864e5);
  const reach = Math.max(1, Math.ceil(Math.max(...pts.map((p) => Math.abs(p.diff)))));
  const x = (t) => L + 6 + ((t - t0) / (t1 - t0)) * (right - L - 6);
  const y = (v) => top + ((reach - v) / (2 * reach)) * (base - top);
  const sign = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');
  const box = h('div', { class: 'chart' });
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Weight change since the first weigh-in' });
  let out;
  const cross = h('line', { class: 'cross', y1: top, y2: base });
  const pick = (t) => {
    const rows = series.map((s) => ({ s, p: s.points.filter((p) => p.t <= t + 6 * 864e5).at(-1) })).filter((r) => r.p);
    const title = rows.map((r) => r.p).sort((a, b) => b.t - a.t)[0].title;
    const next = readout(title, rows.map(({ s, p }) => ({ slot: s.slot, name: s.name, text: `${p.kg.toFixed(1)} kg (${sign(p.diff)})` })));
    out?.replaceWith(next); out = next;
    cross.setAttribute('x1', x(t)); cross.setAttribute('x2', x(t));
  };
  for (const v of [reach, 0, -reach]) svg.append(h('line', { class: 'grid', x1: L, x2: W, y1: y(v), y2: y(v) }), h('text', { x: L - 6, y: y(v) + 3, 'text-anchor': 'end' }, sign(v)));
  svg.append(cross);
  for (const s of series) {
    if (s.points.length > 1) svg.append(h('polyline', { class: `stroke p${s.slot}`, points: s.points.map((p) => `${x(p.t)},${y(p.diff)}`).join(' ') }));
    for (const p of s.points) svg.append(h('circle', { class: `mark p${s.slot}`, cx: x(p.t), cy: y(p.diff), r: s.points.length > 20 ? 2.5 : 4 }));
  }
  const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  svg.append(h('text', { x: L, y: H - 5 }, day(t0)), h('text', { x: W, y: H - 5, 'text-anchor': 'end' }, day(t1)));
  const times = [...new Set(pts.map((p) => p.t))].sort((a, b) => a - b);
  const near = (e) => {
    const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    pick(times.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a)));
  };
  let at = times.length - 1;
  svg.append(h('rect', { class: 'area', x: L, y: 0, width: W - L, height: H, tabindex: 0, role: 'slider', 'aria-label': 'Move through weigh-ins', 'aria-valuemin': 0, 'aria-valuemax': times.length - 1, 'aria-valuenow': at, onpointermove: near, onpointerdown: near,
    onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { at = Math.max(0, Math.min(times.length - 1, at + d)); e.target.setAttribute('aria-valuenow', at); pick(times[at]); } } }));
  pick(times.at(-1));
  box.append(out, svg);
  return box;
}

export const table = (head, rows) => h('details', null, h('summary', null, 'Show the numbers'),
  h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, head.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h(i ? 'td' : 'th', i ? null : { scope: 'row' }, String(c)))))))));
