// Guided workout: one thing on screen at a time.
import { BY_ID } from './exercises.js';
import { setHype, restTips, finishLines, MUSCLES } from './content.js';
import { kg, dur, unit, perHand, isWeighted, roundTo, emojiFor, warmupFor, XP, title, logSets, logVolume, badge } from './engine.js';
import { state, engine, finishWorkout, flagPain, markGuideRead, confidenceOn } from './store.js';
import { esc, md, act, pill, lbl, steps, toast, buzz, keepAwake, confetti, tile } from './ui.js';
import { signedIn } from './cloud.js';
import { openSheet, closeSheet, exerciseDetailHTML } from './app.js';

const FACES = ['😫', '😕', '😐', '🙂', '🤩'];
const EFFORTS = [
  { id: 'easy', label: 'Too easy', emoji: '😴', sub: "Could've done 5+ more" },
  { id: 'good', label: 'Just right', emoji: '💪', sub: '2–3 more left in the tank' },
  { id: 'hard', label: 'Really hard', emoji: '🥵', sub: 'Maybe 1 more, tops' },
  { id: 'failed', label: "Couldn't finish", emoji: '🫠', sub: 'Ran out before the target' },
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let S = null;          // the live session
let root = null;       // overlay element
let tick = null;       // interval for timers

export function startWorkout(plan) {
  S = {
    plan: structuredClone(plan),
    phase: { k: 'mood' },
    logs: plan.exercises.map((p) => ({ exerciseId: p.exerciseId, sets: [] })),
    weights: plan.exercises.map((p) => p.targetWeight),
    reps: plan.exercises.map((p) => p.targetReps),
    start: Date.now(), moodBefore: null, moodAfter: null, liveNote: null, finishAfter: null,
    warmup: warmupFor(plan), input: null, timerStart: null, result: null,
  };
  root = document.createElement('div');
  root.id = 'player';
  document.body.appendChild(root);
  document.body.style.overflow = 'hidden';
  keepAwake(true);
  clearInterval(tick);
  tick = setInterval(onTick, 250);
  draw();
}

function end() {
  clearInterval(tick);
  keepAwake(false);
  root?.remove(); root = null; S = null;
  document.body.style.overflow = '';
  window.dispatchEvent(new Event('spotter:refresh'));
}

const totalSets = () => S.plan.exercises.reduce((a, p) => a + p.sets, 0);
const doneSets = () => S.logs.reduce((a, l) => a + l.sets.length, 0);
const elapsed = () => Math.floor((Date.now() - S.start) / 1000);
const curEx = () => {
  const p = S.phase;
  if (p.k === 'intro-ex' || p.k === 'set') return p.i;
  if (p.k === 'rest') return p.next < 0 ? Math.max(0, p.i - 1) : p.i;
  return null;
};

function onTick() {
  if (!S || S.result) return;
  const el = root.querySelector('[data-elapsed]');
  if (el) el.textContent = dur(elapsed());
  if (S.phase.k === 'rest') {
    const left = Math.max(0, (S.phase.until - Date.now()) / 1000);
    const t = root.querySelector('[data-rest]');
    if (t) t.textContent = dur(Math.ceil(left));
    const ring = root.querySelector('[data-ring]');
    if (ring) ring.setAttribute('stroke-dashoffset', String(590.6 * (1 - left / S.phase.total)));
    if (left <= 0) { buzz([80, 60, 80]); beep(); endRest(); }
  }
  if (S.phase.k === 'set' && S.timerStart) {
    const secs = Math.floor((Date.now() - S.timerStart) / 1000);
    const target = S.reps[S.phase.i];
    const el2 = root.querySelector('[data-hold]');
    if (el2) { el2.textContent = secs; el2.style.color = secs >= target ? 'var(--brand)' : '#fff'; }
    const lab = root.querySelector('[data-holdlbl]');
    if (lab) lab.textContent = secs >= target ? 'TARGET HIT! Stop whenever 🎉' : `of ${target} seconds`;
    if (secs === target && !S.buzzed) { S.buzzed = true; buzz([60, 40, 60]); beep(); }
  }
}

let audio;
function beep() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.35);
    o.start(); o.stop(audio.currentTime + 0.4);
  } catch { /* audio blocked */ }
}

// ---------- flow ----------
function go(phase) { S.phase = phase; S.timerStart = null; S.buzzed = false; draw(true); }

function logSet(effort) {
  const { i, s } = S.phase;
  const def = BY_ID[S.plan.exercises[i].exerciseId];
  const reps = S.input.reps, weight = isWeighted(def) ? S.input.weight : null;
  S.logs[i].sets.push({ reps, weight, effort });
  buzz(25);
  toast(pick(setHype));
  S.liveNote = adjust(def, i, reps, weight, effort);
  const pe = S.plan.exercises[i];
  if (S.finishAfter === i && s + 1 >= pe.sets) return go({ k: 'moodAfter' });
  if (s + 1 < pe.sets) return beginRest(i, s + 1, pe.restSeconds);
  if (i + 1 < S.plan.exercises.length) return beginRest(i + 1, -1, Math.min(pe.restSeconds, 90));
  go({ k: 'moodAfter' });
}

/** The live PT: change the next set based on how this one felt. */
function adjust(def, i, r, w, effort) {
  const pe = S.plan.exercises[i];
  if (isWeighted(def) && w != null) {
    const inc = def.increment;
    if (effort === 'easy' && r >= S.reps[i]) { S.weights[i] = roundTo(w + (pe.isCalibration ? inc * 2 : inc), inc); return `Too easy? Next set goes up to ${kg(S.weights[i])}. 📈`; }
    if (effort === 'failed') { S.weights[i] = Math.max(inc, roundTo(w - inc, inc)); S.reps[i] = Math.max(pe.repLow, Math.min(S.reps[i], r + 1)); return `No stress. Dropping to ${kg(S.weights[i])} so you can nail the form.`; }
    if (effort === 'hard' && r < pe.repLow) { S.weights[i] = Math.max(inc, roundTo(w - inc, inc)); return `Tough one. Next set: ${kg(S.weights[i])}.`; }
    S.weights[i] = w; return null;
  }
  const step = def.isTimed ? 5 : 2;
  if (effort === 'easy') { S.reps[i] = Math.min(pe.repHigh + 5, Math.max(S.reps[i], r) + step); return `Easy, huh? Next set: aim for ${S.reps[i]} ${unit(def)}. 💪`; }
  if (effort === 'failed') { S.reps[i] = Math.max(1, r); return `All good. Next set target: ${S.reps[i]} ${unit(def)}.`; }
  return null;
}

function beginRest(i, next, secs) { go({ k: 'rest', i, next, until: Date.now() + secs * 1000, total: secs }); }
function endRest() {
  if (S.phase.k !== 'rest') return;
  const { i, next } = S.phase;
  go(next < 0 ? { k: 'intro-ex', i } : { k: 'set', i, s: next });
}

function finish() {
  const r = finishWorkout(S.plan, S.logs, elapsed(), S.moodBefore, S.moodAfter);
  S.result = r;
  import('./cloud.js').then((c) => c.afterWorkout(r)).catch(() => {});
  clearInterval(tick);
  keepAwake(false);
  buzz([40, 30, 40, 30, 120]);
  draw(true);
  confetti();
  animateXP(r.log.xpEarned);
}

function animateXP(target) {
  let i = 0;
  const id = setInterval(() => {
    i++;
    const el = root?.querySelector('[data-xp]');
    if (!el) return clearInterval(id);
    el.textContent = `+${Math.round((target * i) / 30)} XP`;
    if (i >= 30) clearInterval(id);
  }, 30);
}

function swapTo(i, newId) {
  const def = BY_ID[newId];
  const t = engine().target(def);
  Object.assign(S.plan.exercises[i], { exerciseId: newId, targetReps: t.reps, targetWeight: t.weight, repLow: def.repLow, repHigh: def.repHigh,
    isCalibration: t.calibration, coachNote: t.note });
  S.logs[i] = { exerciseId: newId, sets: [] };
  S.weights[i] = t.weight; S.reps[i] = t.reps;
  go({ k: 'intro-ex', i });
}

// ---------- actions (called from the global click handler) ----------
export const PLAYER_ACTIONS = {
  'p-quit': () => openSheet(quitSheet()),
  'p-quit-save': () => { closeSheet(); finish(); },
  'p-quit-nosave': () => { closeSheet(); end(); },
  'p-finish-after': () => { S.finishAfter = curEx(); closeSheet(); toast('Deal. Last exercise. You\'ve got this.'); },
  'p-mood': (m) => {
    m = +m; buzz(10);
    if (m <= 2 && S.plan.exercises.length > 3) { S.moodBefore = m; return openSheet(lowEnergySheet()); }
    S.moodBefore = m; go({ k: 'intro' });
  },
  'p-short': (yes) => {
    closeSheet();
    if (yes === '1') {
      S.plan.exercises = S.plan.exercises.slice(0, 3); S.logs = S.logs.slice(0, 3);
      S.weights = S.weights.slice(0, 3); S.reps = S.reps.slice(0, 3); S.plan.title += ' (short)';
    }
    go({ k: 'intro' });
  },
  'p-begin': () => { buzz(30); go(S.warmup.length ? { k: 'warmup', i: 0 } : { k: 'intro-ex', i: 0 }); },
  'p-warm-next': () => { const i = S.phase.i; buzz(10); go(i + 1 < S.warmup.length ? { k: 'warmup', i: i + 1 } : { k: 'intro-ex', i: 0 }); },
  'p-warm-skip': () => go({ k: 'intro-ex', i: 0 }),
  'p-start-ex': () => { buzz(30); go({ k: 'set', i: S.phase.i, s: 0 }); },
  'p-adj': (a) => {
    const [field, dir] = a.split(':');
    const def = BY_ID[S.plan.exercises[S.phase.i].exerciseId];
    if (field === 'reps') S.input.reps = Math.max(0, S.input.reps + (+dir) * (def.isTimed ? 5 : 1));
    else S.input.weight = Math.max(0, +(S.input.weight + (+dir) * def.increment).toFixed(2));
    buzz(8);
    root.querySelector(`[data-in="${field}"]`).textContent = field === 'reps' ? S.input.reps : kg(S.input.weight);
  },
  'p-effort': (e) => logSet(e),
  'p-timer': () => { S.timerStart = Date.now(); S.buzzed = false; buzz(30); draw(); },
  'p-timer-stop': () => { S.input.reps = Math.floor((Date.now() - S.timerStart) / 1000); S.timerStart = null; draw(); },
  'p-rest-add': () => { S.phase.until += 30000; S.phase.total += 30; },
  'p-rest-skip': () => { buzz(10); endRest(); },
  'p-skip-ex': () => { closeSheet(); const i = curEx(); i + 1 < S.plan.exercises.length ? go({ k: 'intro-ex', i: i + 1 }) : go({ k: 'moodAfter' }); },
  'p-swap': () => openSheet(swapSheet(curEx())),
  'p-hurts': () => { S.hurts = !S.hurts; openSheet(swapSheet(curEx())); },
  'p-swap-to': (id) => { const i = curEx(); if (S.hurts) flagPain(S.plan.exercises[i].exerciseId); S.hurts = false; closeSheet(); swapTo(i, id); },
  'p-how': () => { const i = curEx(); const def = BY_ID[S.plan.exercises[i].exerciseId]; markGuideRead(def.id); openSheet(`<div class="grab"></div>${exerciseDetailHTML(def, true)}<button class="btn mt" data-act="sheet-close">Got it</button>`); },
  'p-awkward': () => openSheet(awkwardSheet()),
  'p-breathe': () => breathe(),
  'p-awk-swap': () => { closeSheet(); setTimeout(() => openSheet(swapSheet(curEx())), 50); },
  'p-mood-after': (m) => { S.moodAfter = +m; finish(); },
  'p-reveal': () => { buzz(40); const el = root.querySelector('[data-mystery]'); el.classList.add('open'); el.innerHTML = `<div class="lbl b2c">💡 Coach secret</div><div class="sm mt">${esc(S.result.funFact)}</div>`; },
  'p-share': async () => {
    const r = S.result;
    let t = `Just smashed ${r.log.title} 💪 ${logSets(r.log)} sets in ${Math.round(r.log.durationSeconds / 60)} min. Streak: ${r.streak} 🔥`;
    if (r.log.prs[0]) t += `\nNew PR: ${r.log.prs[0]} 🏆`;
    t += '\n(Tracking it with Spotter)';
    try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Copied. Paste it to a mate!'); } } catch { /* cancelled */ }
  },
  'p-done': () => { document.querySelectorAll('canvas.confetti').forEach((c) => c.remove()); end(); },
};

// ---------- drawing ----------
function draw(animate = false) {
  if (!root) return;
  if (S.result) { root.innerHTML = summaryHTML(); return; }
  const p = S.phase;
  let body = '';
  if (p.k === 'mood') body = moodHTML('How\'s your energy right now?', 'Be honest. I\'ll adapt.', 'p-mood');
  else if (p.k === 'intro') body = introHTML();
  else if (p.k === 'warmup') body = warmupHTML(p.i);
  else if (p.k === 'intro-ex') body = exIntroHTML(p.i);
  else if (p.k === 'set') body = setHTML(p.i, p.s);
  else if (p.k === 'rest') body = restHTML(p.i, p.next);
  else if (p.k === 'moodAfter') body = moodHTML('Done! How do you feel now?', 'Notice the difference from when you started 👀', 'p-mood-after');
  const gymAwk = S.plan.location === 'gym' && confidenceOn();
  root.innerHTML = `<div class="full">
    <div class="topbar"><button class="iconbtn" ${act('p-quit')} aria-label="Leave workout">✕</button>
      <b style="font-family:var(--round);flex:1;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(S.plan.title)}</b>
      ${gymAwk ? `<button class="iconbtn" ${act('p-awkward')} aria-label="Feeling awkward">😬</button>` : ''}
      <span class="sec sm mono" data-elapsed style="width:48px;text-align:right">${dur(elapsed())}</span></div>
    <div class="prog" style="margin:10px 0 0"><div style="width:${(doneSets() / totalSets()) * 100}%"></div></div>
    <div class="${animate ? 'slide ' : ''}grow" style="display:flex;flex-direction:column;min-height:0">${body}</div></div>`;
}

function moodHTML(t, sub, action) {
  return `<div class="grow"></div><div class="t1 center">${esc(t)}</div><div class="sec center mt">${esc(sub)}</div>
    <div class="row mt2" style="gap:8px">${FACES.map((f, i) => `<button class="tap card" style="flex:1;margin:0;padding:16px 0;font-size:40px;text-align:center" ${act(action, i + 1)}>${f}</button>`).join('')}</div>
    <div class="grow"></div><div class="grow"></div>`;
}

function introHTML() {
  const p = state.profile.gymTreat;
  return `<div class="scroll" style="padding-top:16px"><div class="t1">Today's mission</div>
    <div class="sec mt" style="font-size:18px">${esc(S.plan.coachIntro)}</div>
    ${p ? `<div class="card row mt"><div class="emoji">🎧</div><div class="sm">Hit play on <b>${esc(p)}</b> now. Gym-only treat. That's the deal.</div></div>` : ''}
    <div class="card mt">${S.plan.exercises.map((pe, i) => { const d = BY_ID[pe.exerciseId]; return `<div class="row" style="margin-bottom:12px">
      <div class="num" style="width:30px;height:30px">${i + 1}</div><div class="grow"><div class="t3">${esc(d.name)}</div><div class="sec xs">“${esc(d.alienName)}”</div></div>
      <span class="sec xs">${pe.sets} sets</span></div>`; }).join('')}</div>
    <div class="sec xs">You only need to focus on ONE thing at a time. I'll show you the next step when you're ready.${S.plan.location === 'gym' && confidenceOn() ? ' Feeling awkward at any point? Tap 😬 at the top.' : ''}</div></div>
    <button class="btn" ${act('p-begin')}>${S.warmup.length ? 'Start warm-up' : "Let's go"}</button>`;
}

function warmupHTML(i) {
  return `<div class="grow"></div><div class="center">${pill(`WARM-UP ${i + 1} / ${S.warmup.length}`, 'ph')}</div>
    <div class="t2 center mt2" style="font-size:26px;line-height:1.25">${esc(S.warmup[i])}</div>
    <div class="sec xs center mt2">Warming up raises your body temperature and gets your joints moving, so you lift better and don't get hurt.</div>
    <div class="grow"></div><button class="btn" ${act('p-warm-next')}>Done ✓</button>
    <button class="link sec mt" style="display:block;margin:12px auto 0" ${act('p-warm-skip')}>Skip warm-up</button>`;
}

function targetCard(i, def) {
  const pe = S.plan.exercises[i];
  const cell = (v, l) => `<div style="flex:1;text-align:center"><div class="t1 brand" style="font-size:26px">${esc(v)}</div><div class="sec xs">${esc(l)}</div></div>`;
  const div = '<div style="width:1px;height:40px;background:#333"></div>';
  return `<div class="card row" style="padding:12px 0">${cell(pe.sets, 'sets')}${div}${cell(S.reps[i], unit(def))}${S.weights[i] != null ? div + cell(kg(S.weights[i]), perHand(def) ? 'per hand' : 'weight') : ''}</div>`;
}

function exIntroHTML(i) {
  const pe = S.plan.exercises[i], d = BY_ID[pe.exerciseId];
  markGuideRead(d.id);
  return `<div class="scroll" style="padding-top:14px">
    <div class="row between">${pill(`EXERCISE ${i + 1} OF ${S.plan.exercises.length}`, 'pb')}<button class="link" ${act('p-swap')}>⇄ Swap</button></div>
    <div class="row top between mt"><div><div class="t1">${esc(d.name)}</div><div class="t3 brand" style="margin-top:4px">aka “${esc(d.alienName)}”</div></div><div style="font-size:44px">${emojiFor(d)}</div></div>
    <div class="mt" style="font-size:17px">${esc(d.whatItIs)}</div>
    <div class="mt">${targetCard(i, d)}</div>
    <div class="card">${lbl('Get set up')}<div class="mt">${steps(d.setup, true)}</div></div>
    <div class="card">${lbl('Do the move')}<div class="mt">${steps(d.steps)}</div></div>
    <div class="card row top">🌬️<div>${esc(d.breathing)}</div></div>
    <div class="card row top">👉<div><b>Feel it:</b> ${esc(d.feelItHere)}</div></div>
    <details class="card"><summary class="t3">⚠️ Common mistakes</summary><div class="mt">${d.mistakes.map((m) => `<div class="row top" style="margin-bottom:8px">❌<span class="sm">${esc(m)}</span></div>`).join('')}</div></details>
    <div class="sec sm">👽 ${esc(pe.coachNote)}</div></div>
    <button class="btn" ${act('p-start-ex')}>I'm set up: start set 1</button>`;
}

function setHTML(i, s) {
  const pe = S.plan.exercises[i], d = BY_ID[pe.exerciseId];
  if (!S.input || S.input.key !== `${i}-${s}`) S.input = { key: `${i}-${s}`, reps: S.reps[i], weight: S.weights[i] ?? 0 };
  const segs = Array.from({ length: pe.sets }, (_, k) => `<div class="${k < s ? 'done' : k === s ? 'now' : ''}"></div>`).join('');
  let main;
  if (d.isTimed) {
    main = S.timerStart
      ? `<div class="sec">Hold</div><div class="huge" data-hold>0</div><div class="sec b" data-holdlbl>of ${S.reps[i]} seconds</div>
         <button class="soft mt" style="max-width:220px" ${act('p-timer-stop')}>Stop</button>`
      : `<div class="sec" style="font-size:19px">Hold for</div><div class="huge">${S.reps[i]}</div><div class="sec b">seconds</div>
         <button class="btn blue mt" style="max-width:260px" ${act('p-timer')}>Start timer ▶︎</button>`;
  } else {
    main = `<div class="sec" style="font-size:19px">Do</div><div class="huge">${S.reps[i]}</div>
      <div class="sec sm">reps (anywhere ${pe.repLow}–${pe.repHigh} is fine)</div>
      ${S.weights[i] != null ? `<div class="brand" style="font-size:23px;font-weight:800;margin-top:6px">with ${kg(S.weights[i])}${perHand(d) ? ' in each hand' : ''}</div>` : ''}`;
  }
  const adj = (field, val, label) => `<div class="adj"><button class="circ" ${act('p-adj', `${field}:-1`)}>−</button>
    <div class="v"><b data-in="${field}">${val}</b><div class="sec" style="font-size:10.5px">${label}</div></div><button class="circ" ${act('p-adj', `${field}:1`)}>+</button></div>`;
  return `<div class="row between" style="margin-top:14px"><b>${esc(d.name)}</b><button class="link" ${act('p-how')}>❓ How?</button></div>
    <div class="brand" style="font-family:var(--round);font-weight:900;font-size:20px;margin-top:10px">SET ${s + 1} OF ${pe.sets}</div>
    <div class="segs" style="margin-top:8px">${segs}</div>
    ${S.liveNote && s > 0 ? `<div class="b2c b sm mt">👽 ${esc(S.liveNote)}</div>` : ''}
    <div class="grow center" style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:200px">${main}</div>
    <div class="sec xs center" style="margin-bottom:10px">After the set, adjust if needed, then tap how it felt:</div>
    <div class="row" style="gap:10px">${adj('reps', S.input.reps, unit(d))}${isWeighted(d) ? adj('weight', kg(S.input.weight), perHand(d) ? 'per hand' : 'weight') : ''}</div>
    <div class="grid2 mt">${EFFORTS.map((e) => `<button class="eff${e.id === 'good' ? ' good' : ''}" ${act('p-effort', e.id)}><b>${e.emoji} ${e.label}</b><span>${e.sub}</span></button>`).join('')}</div>
    <div class="row between sec" style="font-size:13px;font-weight:600;margin:12px 4px 0"><button ${act('p-swap')}>This hurts / swap</button><button ${act('p-skip-ex')}>Skip exercise</button></div>`;
}

function restHTML(i, next) {
  const d = BY_ID[S.plan.exercises[i].exerciseId];
  const left = Math.max(0, (S.phase.until - Date.now()) / 1000);
  const nextTxt = next < 0
    ? `<div class="t3">New exercise: ${esc(d.name)}</div><div class="sec sm">“${esc(d.alienName)}”. I'll show you how.</div>`
    : `<div class="t3">${esc(d.name)}: set ${next + 1}</div><div class="brand sm">${S.reps[i]} ${unit(d)}${S.weights[i] != null ? ` @ ${kg(S.weights[i])}` : ''}</div>`;
  return `<div class="grow"></div><div class="center b2c" style="font-family:var(--round);font-weight:900;font-size:20px">REST</div>
    <svg class="ring" width="220" height="220" style="margin:18px auto"><circle cx="110" cy="110" r="94" stroke="#2a2a2c" stroke-width="16" fill="none"/>
      <circle data-ring cx="110" cy="110" r="94" stroke="#5cd9ff" stroke-width="16" fill="none" stroke-linecap="round" stroke-dasharray="590.6"
       stroke-dashoffset="${590.6 * (1 - left / S.phase.total)}" transform="rotate(-90 110 110)"/>
      <text data-rest x="110" y="130" text-anchor="middle" fill="#fff" font-size="56" font-weight="900">${dur(Math.ceil(left))}</text></svg>
    <div class="center sec t3">${esc(pick(restTips))}</div>
    <div class="card mt2"><div class="lbl" style="font-size:11px">Next up</div><div class="mt" style="margin-top:4px">${nextTxt}</div></div>
    <div class="sec xs center">Keep this screen open. iPhone can't buzz from a website, so watch the timer or listen for the beep.</div>
    <div class="grow"></div>
    <div class="row" style="gap:12px"><button class="soft" ${act('p-rest-add')}>+30s</button><button class="btn blue" ${act('p-rest-skip')}>Skip rest</button></div>`;
}

function summaryHTML() {
  const r = S.result, l = r.log, vol = logVolume(l);
  const cmp = vol < 500 ? "That's about a grand piano. 🎹" : vol < 1500 ? "That's roughly a small car. 🚗" : vol < 3000 ? "That's about a hippo. 🦛" : vol < 6000 ? "That's an elephant! 🐘" : "That's a loaded truck. 🚛";
  return `<div class="full"><div class="scroll center">
    <div style="font-size:72px;margin-top:14px">🎉</div><div class="t1" style="font-size:27px">WORKOUT COMPLETE</div>
    <div class="sec mt" style="font-size:17px">${esc(pick(finishLines))}</div>
    <div data-xp class="brand" style="font-family:var(--round);font-size:54px;font-weight:900;margin:8px 0">+0 XP</div>
    ${r.comeback ? `<div class="card"><div class="hotc b">🔁 COMEBACK BONUS +${XP.comeback} XP</div><div class="sm mt">You missed one and came straight back. That's the single most important skill in building a habit.</div></div>` : ''}
    ${r.levelAfter > r.levelBefore ? `<div class="card"><div class="hotc t2">LEVEL UP!</div><div class="t3 mt" style="font-size:15px">You're now Level ${r.levelAfter}: ${esc(title(r.levelAfter))}</div></div>` : ''}
    <div class="grid3" style="text-align:left;margin-bottom:12px">${tile(logSets(l), 'sets', '✅')}${tile(dur(l.durationSeconds), 'time', '⏱️')}${tile(r.streak, 'streak', '🔥')}</div>
    ${vol > 0 ? `<div class="sm mb">You moved <b>${Math.round(vol).toLocaleString()} kg</b> today. ${cmp}</div>` : ''}
    ${l.prs.length ? `<div class="card" style="text-align:left"><div class="hotc xs b">🏆 PERSONAL RECORDS</div>${l.prs.map((p) => `<div class="b sm mt">${esc(p)}</div>`).join('')}</div>` : ''}
    ${r.unlocks.map((u) => `<div class="card" style="text-align:left"><div class="b2c xs b">🔓 NEW MOVE UNLOCKED</div><div class="sm mt">You've outgrown ${esc(u.from)}. Next time you'll level up to <b>${esc(u.to)}</b>!</div></div>`).join('')}
    ${r.newBadges.length ? `<div class="card" style="text-align:left"><div class="brand xs b">NEW BADGES</div>${r.newBadges.map((id) => { const b = badge(id); return b ? `<div class="row mt"><span class="emoji">${b.emoji}</span><div><div class="t3">${esc(b.name)}</div><div class="sec xs">${esc(b.detail)}</div></div></div>` : ''; }).join('')}</div>` : ''}
    ${l.moodBefore && l.moodAfter && l.moodAfter > l.moodBefore ? `<div class="card sm">Mood went from ${FACES[l.moodBefore - 1]} to ${FACES[l.moodAfter - 1]}. Exercise is basically free brain medicine.</div>` : ''}
    <button class="mystery" data-mystery ${act('p-reveal')}><div style="font-size:42px">🎁</div><div class="t3">Tap to open your mystery reward</div></button>
    <button class="soft mt" ${act('p-share')}>📤 Send to a mate for accountability</button>
    <div class="sec xs mt">${signedIn() ? 'Posted to your Mates feed ✅' : 'Tip: set up Mates and this posts to your crew automatically.'}</div>
    <button class="btn mt" ${act('p-done')}>Done</button></div></div>`;
}

// ---------- sheets ----------
function quitSheet() {
  const p = state.profile;
  const why = p.whyReasons.length ? p.whyReasons.join(', ').toLowerCase() : p.whyNote;
  const i = curEx();
  return `<div class="grab"></div><div class="t2 center">Leave this workout?</div>
    <div class="sec center sm mt">${why ? `Remember why you started: ${esc(why)}. ` : ''}${doneSets() ? `You've already done ${doneSets()} sets. They all count.` : 'Even one set is better than none.'}</div>
    <div class="col mt2">
      ${i != null && S.finishAfter == null ? `<button class="btn" ${act('p-finish-after')}>Just finish this exercise, then stop ✅</button>` : ''}
      ${doneSets() ? `<button class="soft" ${act('p-quit-save')}>Finish early &amp; save my sets</button>` : ''}
      <button class="soft hotc" ${act('p-quit-nosave')}>Quit without saving</button>
      <button class="soft" data-act="sheet-close">Keep going 💪</button></div>`;
}

function lowEnergySheet() {
  return `<div class="grab"></div><div class="t2 center">Low battery day 🪫</div>
    <div class="sec center sm mt">Totally normal. A shorter workout still counts toward your streak and progress.</div>
    <div class="col mt2"><button class="btn" ${act('p-short', '1')}>Short version (first 3 exercises)</button>
    <button class="soft" ${act('p-short', '0')}>Full workout. Let's go</button></div>`;
}

function swapSheet(i) {
  const cur = S.plan.exercises[i].exerciseId;
  const used = new Set(S.plan.exercises.map((p) => p.exerciseId));
  const alts = engine().alternatives(cur, S.plan.location, used);
  return `<div class="grab"></div><div class="t2">Swap exercise</div>
    <div class="card row between mt"><div class="t3">It hurts or feels wrong</div><button class="toggle${S.hurts ? ' on' : ''}" ${act('p-hurts')}></button></div>
    <div class="sec xs" style="margin:-4px 4px 12px">${S.hurts ? "I'll avoid this exercise in future plans. Sharp pain = stop. Dull muscle burn = normal. If pain sticks around, see a physio or doctor." : 'Machine taken? Just pick another one. No big deal.'}</div>
    ${lbl('Pick a replacement')}<div class="mt">
    ${alts.map((e) => `<button class="exrow" ${act('p-swap-to', e.id)}><div class="exicon">${emojiFor(e)}</div><div class="grow"><div class="t3">${esc(e.name)}</div>
      <div class="sec xs">${esc(e.primary.map((m) => MUSCLES.find((x) => x.id === m)?.name || m).join(', '))}</div></div><span class="brand xs">${'●'.repeat(e.difficulty)}</span></button>`).join('') || '<div class="sec">No alternatives here. Try skipping this one.</div>'}</div>
    <button class="soft" data-act="sheet-close">Cancel</button>`;
}

function awkwardSheet() {
  return `<div class="grab"></div><div class="t2 center" style="font-weight:900">Totally normal. Let's reset.</div>
    <div class="card center mt"><div class="breathe"><div data-breath>Box breathing</div></div>
      <div class="sec xs mt" data-round></div>
      <button class="btn blue mt" data-breathbtn ${act('p-breathe')}>Start 1-minute reset</button>
      <div class="sec xs mt">Slow breathing calms the body's alarm response. 4 seconds in, hold 4, out 4, hold 4.</div></div>
    <div class="card"><div class="t3">🔦 Reality check</div><div class="sec sm mt">Look around: everyone's staring at their phone, the mirror or the wall. Research on the spotlight effect shows we hugely overestimate how much others notice us. You're doing great.</div></div>
    <button class="soft" ${act('p-awk-swap')}>⇄ Swap to something in a quieter spot</button>
    <div class="sec xs center mt">Want to leave? Tap ✕ and choose <b style="color:#fff">Just finish this exercise</b>. You'll still bank the workout, the XP and your streak.</div>
    <button class="btn mt" data-act="sheet-close">I'm good, back to it 💪</button>`;
}

function breathe() {
  const labels = ['Breathe in…', 'Hold…', 'Breathe out…', 'Hold…'];
  const el = document.querySelector('[data-breath]'), rd = document.querySelector('[data-round]');
  document.querySelector('[data-breathbtn]')?.remove();
  let n = 0;
  const stepFn = () => {
    const box = document.querySelector('[data-breath]');
    if (!box || n >= 16) { if (box) box.textContent = 'Nice. 💙'; return; }
    const ph = n % 4;
    box.textContent = labels[ph];
    box.classList.toggle('big', ph === 0 || ph === 1);
    if (rd) rd.textContent = `Round ${Math.floor(n / 4) + 1} of 4`;
    buzz(10); n++;
    setTimeout(stepFn, 4000);
  };
  if (el) stepFn();
}
