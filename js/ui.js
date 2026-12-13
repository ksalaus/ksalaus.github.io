// Small UI helpers shared by every screen.
import { levelProgress, title } from './engine.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Escape, then allow **bold**. */
export const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
export const attr = (o) => Object.entries(o).filter(([, v]) => v != null && v !== false).map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(' ');
/** A clickable element. act = handler name, arg = string argument. */
export const act = (name, arg) => `data-act="${esc(name)}"${arg != null ? ` data-arg="${esc(arg)}"` : ''}`;

export const pill = (text, cls = 'pl') => `<span class="pill ${cls}">${esc(text)}</span>`;
export const lbl = (t) => `<div class="lbl">${esc(t)}</div>`;
export const steps = (arr, blue = false) => arr.map((s, i) => `<div class="step"><div class="num${blue ? ' blue' : ''}">${i + 1}</div><div>${esc(s)}</div></div>`).join('');
export const bullets = (arr) => arr.map((s) => `<div class="bullet"><span>${md(s)}</span></div>`).join('');
export const toggle = (on, name, arg) => `<button class="toggle${on ? ' on' : ''}" ${act(name, arg)} aria-pressed="${on}"></button>`;
export const stepper = (label, name, arg) => `<div class="card stepper"><div>${label}</div><div class="row">
  <button class="circ" ${act(name, `${arg}:-1`)}>−</button><button class="circ" ${act(name, `${arg}:1`)}>+</button></div></div>`;

export function xpBar(xp) {
  const p = levelProgress(xp);
  return `<div><div class="row between" style="margin-bottom:6px"><div class="row" style="gap:8px">
    <b class="brand" style="font-family:var(--round);font-size:17px;font-weight:900">LVL ${p.level}</b>
    <span style="font-weight:600;font-size:15px">${esc(title(p.level))}</span></div>
    <span class="sec xs mono">${p.into}/${p.needed} XP</span></div>
    <div class="bar"><div style="width:${Math.max(3, p.fraction * 100).toFixed(1)}%"></div></div></div>`;
}

export function tile(value, label, emoji, cls = '') {
  return `<div class="tile"><div>${emoji}</div><div class="v ${cls}">${esc(value)}</div><div class="sec xs">${esc(label)}</div></div>`;
}

let toastTimer;
export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 1900);
}

/** Vibration works on Android; iPhone Safari ignores it (the native app version will add it). */
export const buzz = (p = 15) => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };

let wakeLock = null;
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* not allowed right now */ }
}

export function confetti() {
  const c = document.createElement('canvas');
  c.className = 'confetti';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const colors = ['#c7ff3d', '#5cd9ff', '#ff6b3d', '#ff4fa3', '#ffd84d', '#a066ff', '#ffffff'];
  const ps = Array.from({ length: 130 }, () => ({ x: Math.random() * innerWidth, v: 180 + Math.random() * 240, d: (Math.random() - 0.5) * 120,
    s: 2 + Math.random() * 7, z: 6 + Math.random() * 7, c: colors[(Math.random() * colors.length) | 0], delay: Math.random() * 0.6 }));
  const t0 = performance.now();
  (function frame(now) {
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = false;
    for (const p of ps) {
      const tt = t - p.delay; if (tt < 0) { alive = true; continue; }
      const y = -20 + p.v * tt; if (y > innerHeight + 20) continue;
      alive = true;
      ctx.save(); ctx.translate(p.x + Math.sin(tt * 2 + p.s) * p.d / 2, y); ctx.rotate(tt * p.s);
      ctx.fillStyle = p.c; ctx.fillRect(-p.z / 2, -p.z / 4, p.z, p.z / 2); ctx.restore();
    }
    if (alive && t < 6) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

export const fmtDate = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString(undefined, o);
export const greeting = (name) => {
  const h = new Date().getHours(), n = name || 'legend';
  return h >= 4 && h < 12 ? `Morning, ${n} ☀️` : h < 17 && h >= 12 ? `Arvo, ${n} 👋` : `Evening, ${n} 🌙`;
};
