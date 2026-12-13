// Spotter web app: router, screens and event handling.
import { EXERCISES, BY_ID } from './exercises.js';
import { MUSCLES, BADGES, SCIENCE } from './content.js';
import {
  kg, dur, emojiFor, unit, isWeighted, worksAtHome, upcoming, estMinutes, XP, startOfDay, addDays, sameDay, daysBetween,
  questStatus, ymd, exTop, exBestReps, logSets, logVolume, isTrainingDay, rosterPhase, levelProgress,
} from './engine.js';
import * as store from './store.js';
import { state } from './store.js';
import { esc, md, act, pill, lbl, steps, bullets, toggle, xpBar, tile, toast, buzz, fmtDate, greeting } from './ui.js';
import { startWorkout, PLAYER_ACTIONS } from './player.js';
import { matesHTML, todayMatesHTML, MATE_ACTIONS, bindMateInput, loadMatesData } from './mates.js';
import * as cloud from './cloud.js';

const $app = document.getElementById('app');
const ui = {
  tab: +(new URLSearchParams(location.search).get('tab') || 0),
  pages: [],                // stack of {type, arg}
  why: false,
  lib: { q: '', muscle: null, loc: 'all', front: true },
  statsEx: null,
  ob: null,                 // onboarding draft
};

// ---------- sheets ----------
export function openSheet(html) {
  closeSheet(true);
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet">${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) closeSheet(); });
  document.body.appendChild(bg);
}
export function closeSheet() { document.querySelectorAll('.sheet-bg').forEach((n) => n.remove()); }

// ---------- render ----------
function render() {
  const y = window.scrollY;
  if (!state.profile) { $app.innerHTML = onboardingHTML(); return; }
  const page = ui.pages.at(-1);
  let body;
  if (page) body = pageHTML(page);
  else body = [todayHTML, libraryHTML, matesHTML, statsHTML, meHTML][ui.tab]();
  const tabs = [['⚡', 'Today'], ['🏋️', 'Exercises'], ['👥', 'Mates'], ['📈', 'Progress'], ['👤', 'Me']];
  $app.innerHTML = `${body}<nav class="tabs">${tabs.map(([i, l], k) => `<button class="tab${k === ui.tab && !page ? ' on' : ''}" ${act('tab', k)}><span class="i">${i}</span>${l}</button>`).join('')}</nav>`;
  window.scrollTo(0, ui.keepScroll ? y : 0);
  ui.keepScroll = false;
}
const rerender = (keep = true) => { ui.keepScroll = keep; render(); };
window.addEventListener('spotter:refresh', () => rerender(false));
window.addEventListener('spotter:rerender', () => { if (!document.querySelector('#player')) rerender(true); });
window.addEventListener('spotter:tab', (e) => { ui.tab = e.detail; ui.pages = []; render(); });

// ---------- onboarding ----------
const WHY = ['Feel confident in my body', 'Build muscle and look better', 'More energy at work', 'Better focus and mood',
  'Be strong and healthy long-term', 'Prove to myself I can stick with something'];
const CUES = ['Straight after my shift', 'Before my shift', 'After dinner', 'First thing in the morning'];
const BACKUPS = ['Do Quick 7 instead of skipping', 'Just do the warm-up, then decide', 'Do the short version (3 exercises)'];
const GOALS = [['muscle', 'Build muscle'], ['fatLoss', 'Lose fat'], ['strength', 'Get stronger'], ['health', 'General fitness']];
const NERVES = [['😎', 'Chill'], ['🙂', 'A bit'], ['😬', 'Some'], ['😰', 'Lots'], ['🫣', 'Max']];
const OB_STEPS = 10;

function ob() {
  if (!ui.ob) ui.ob = { step: 0, p: store.defaultProfile(), onSwing: false, swingDay: 1, nextSwing: ymd(new Date()) };
  return ui.ob;
}
const choice = (label, on, name, arg) => `<button class="choice${on ? ' on' : ''}" ${act(name, arg)}><span>${esc(label)}</span><span class="dot"></span></button>`;

function onboardingHTML() {
  const o = ob(), p = o.p;
  const H = (t) => `<div class="t1" style="font-size:32px;margin:22px 0 10px">${t}</div>`;
  const S = (t) => `<div class="sec" style="font-size:16px;margin-bottom:16px">${md(t)}</div>`;
  const step = (label, key, min, max) => `<div class="card stepper"><div>${label}</div><div class="row">
    <button class="circ" ${act('ob-num', `${key}:-1:${min}:${max}`)}>−</button><button class="circ" ${act('ob-num', `${key}:1:${min}:${max}`)}>+</button></div></div>`;
  let c = '';
  switch (o.step) {
    case 0: c = `<div style="font-size:80px;margin-top:30px">👽</div>${H("Hi. I'm Spotter.")}
      ${S("Your pocket personal trainer. I'll plan every workout, explain every move like you've just landed on Earth, and cheer you on the whole way.")}
      <div class="col b" style="gap:14px">${['🪄 Workouts built for you, and they adapt', '🔢 Step-by-step, one thing at a time', '🔥 XP, streaks, badges & PRs to keep you hooked', '✈️ Knows your FIFO roster: gym on swing, home on R&R'].map((x) => `<div>${x}</div>`).join('')}</div>
      <div class="sec xs mt2">Takes about 90 seconds. Every question makes your plan smarter.</div>`; break;
    case 1: c = `${H('What should I call you?')}<input class="field" data-bind="name" placeholder="Your name" autocomplete="given-name" value="${esc(p.name)}">`; break;
    case 2: c = `${H("What's the mission?")}${GOALS.map(([k, l]) => choice(l, p.goal === k, 'ob-set', `goal:${k}`)).join('')}
      <div class="sec xs mt">Tip: as a beginner, you can build muscle AND lose some fat at the same time.</div>`; break;
    case 3: c = `${H('Why does this matter to you?')}${S("Pick any. I'll remind you of these on the days your brain tries to talk you out of it.")}
      ${WHY.map((w) => choice(w, p.whyReasons.includes(w), 'ob-why', w)).join('')}
      <input class="field mt" data-bind="whyNote" placeholder="Or in your own words…" value="${esc(p.whyNote)}">`; break;
    case 4: c = `${H('Your roster')}<div class="card row between"><div class="t3">I work FIFO / a fixed roster</div>${toggle(p.usesFIFO, 'ob-toggle', 'usesFIFO')}</div>
      ${p.usesFIFO ? `${step(`<b>${p.daysOn}</b> days on`, 'daysOn', 1, 28)}${step(`<b>${p.daysOff}</b> days off`, 'daysOff', 1, 28)}
        <div class="card row between"><div class="t3">I'm on swing right now</div>${toggle(o.onSwing, 'ob-onswing')}</div>
        ${o.onSwing ? step(`Today is day <b>${o.swingDay}</b> of ${p.daysOn}`, 'swingDay', 1, p.daysOn)
          : `<div class="card row between"><div>Next swing starts</div><input type="date" class="field" style="width:auto;padding:8px 10px" data-bind="nextSwing" value="${o.nextSwing}"></div>`}
        <div class="sec xs">On swing you'll get <b>gym</b> workouts. At home you'll get <b>bodyweight</b> workouts. You can always switch on the day.</div>`
        : '<div class="sec">No worries. I\'ll spread your sessions across the week instead.</div>'}`; break;
    case 5: c = `${H('How much training?')}
      ${p.usesFIFO ? step(`<b>${p.sessionsPerSwing}</b> gym sessions per swing`, 'sessionsPerSwing', 1, Math.min(7, p.daysOn)) + step(`<b>${p.sessionsPerBreak}</b> home sessions per break`, 'sessionsPerBreak', 0, Math.min(5, p.daysOff))
        : step(`<b>${p.sessionsPerBreak}</b> sessions per week`, 'sessionsPerBreak', 2, 6)}
      <div class="t3 mt">Minutes per session</div><div class="seg mt">${[20, 30, 45, 60].map((m) => `<button class="${p.sessionMinutes === m ? 'on' : ''}" ${act('ob-set', `sessionMinutes:${m}`)}>${m}</button>`).join('')}</div>
      <div class="sec xs mt">Coach's pick for you: <b>5 per swing, 3 per break, 45 min.</b> Enough to grow, with recovery built in.</div>`; break;
    case 6: c = `${H('Lock in your plan 🔒')}${S("People who decide exactly **when** they'll train, and what they'll do if something gets in the way, follow through far more often. It's called an if-then plan.")}
      <div class="t3 mb">I'll train…</div>${CUES.map((x) => choice(x, p.planCue === x, 'ob-set', `planCue:${x}`)).join('')}
      <div class="t3 mb mt">If I'm tired or not feeling it, then I'll…</div>${BACKUPS.map((x) => choice(x, p.backupPlan === x, 'ob-set', `backupPlan:${x}`)).join('')}`; break;
    case 7: c = `${H('Gym nerves?')}${S("Feeling self-conscious in a gym is really common, especially at the start. Be honest and I'll set things up around it.")}
      <div class="row" style="gap:8px">${NERVES.map(([e, l], i) => `<button class="tap" style="flex:1;border-radius:14px;padding:10px 0;text-align:center;background:${p.gymNerves === i + 1 ? 'rgba(199,255,61,.2)' : 'var(--card)'};${p.gymNerves === i + 1 ? 'box-shadow:inset 0 0 0 2px var(--brand)' : ''}" ${act('ob-nerves', i + 1)}><div style="font-size:30px">${e}</div><div style="font-size:10.5px;font-weight:800">${l}</div></button>`).join('')}</div>
      <div class="card row between mt"><div><div class="t3">Gym-confidence tools</div><div class="sec xs">Game Plan, 😬 button, Recon Mission, low-key machines</div></div>${toggle(p.confidenceFeatures, 'ob-toggle', 'confidenceFeatures')}</div>
      <div class="sec xs" style="margin:-4px 4px 10px">You can switch these on or off any time in Settings.</div>
      <div class="t3 mt">Gym-only treat 🎧</div><div class="sec xs" style="margin:6px 0 10px">Pick a podcast, audiobook or playlist you ONLY get to enjoy while training. Pairing a treat with a workout has been shown to boost gym visits.</div>
      <input class="field" data-bind="gymTreat" placeholder="e.g. my true-crime podcast" value="${esc(p.gymTreat)}">`; break;
    case 8: c = `${H('Nudges')}${S("ADHD brains forget things that aren't right in front of them. That's not a flaw, it's just how it works. I'll put a reminder at the top of the app and, once your account is set up, send nudges on training days.")}
      <div class="card row between"><div class="t3">Remind me on training days</div>${toggle(p.remindersOn, 'ob-toggle', 'remindersOn')}</div>
      ${p.remindersOn ? step(`At <b>${hourLabel(p.reminderHour)}</b>`, 'reminderHour', 5, 21) : ''}`; break;
    default: c = `${H('Here\'s the deal 🤝')}<div class="col" style="gap:18px">${[
      ['1', 'I plan it.', 'Every exercise, set, rep and weight. You never have to think.'],
      ['2', 'You tap Start.', "That's the only decision you make."],
      ['3', 'I explain each step.', 'Where to stand, what to grab, what to feel.'],
      ['4', 'You tell me how it felt.', 'One tap. I adjust weights like a real PT would.'],
      ['🛡️', 'Slip-ups are planned for.', "Missed a day? Streak shields and comeback bonuses. Missing once doesn't undo your progress."],
      ['5', 'Numbers go up.', 'XP, levels, PRs, streaks. Watch yourself get stronger.']].map(([n, t, d]) => `<div class="row top"><div class="num" style="width:36px;height:36px;font-size:16px">${n}</div><div><div class="t3">${t}</div><div class="sec sm">${d}</div></div></div>`).join('')}</div>
      <div class="sec xs mt2">Before starting any new exercise program, check with a doctor if you have injuries or health conditions. Stop any exercise that causes sharp pain.</div>`;
  }
  const canNext = !(o.step === 1 && !p.name.trim());
  return `<div class="full"><div class="segs" style="gap:5px">${Array.from({ length: OB_STEPS }, (_, i) => `<div class="${i <= o.step ? 'done' : ''}" style="height:5px"></div>`).join('')}</div>
    <div class="scroll slide" style="padding:0 6px">${c}</div>
    <div class="row" style="gap:12px">${o.step > 0 ? `<button class="soft" style="width:64px" ${act('ob-back')}>‹</button>` : ''}
    <button class="btn" ${canNext ? '' : 'disabled'} ${act('ob-next')}>${o.step === OB_STEPS - 1 ? 'Build my plan 🚀' : 'Next'}</button></div></div>`;
}
const hourLabel = (h) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'am' : 'pm'}`;

// ---------- today ----------
function todayHTML() {
  const p = state.profile, eng = store.engine(), loc = store.todayLocation(), plan = currentPlan(), st = store.streak();
  const ph = rosterPhase(p, new Date());
  const logs = store.logsSorted();
  const lastPR = logs.find((l) => l.prs?.length)?.prs[0];
  const done = store.trainedToday(), trainDay = store.trainingDayToday();
  const gymVisits = logs.filter((l) => l.location === 'gym').length;
  const gymSoon = upcoming(p, 3).some((d) => d.training && d.phase.location === 'gym');
  const showGamePlan = store.confidenceOn() && gymVisits < 3 && (loc === 'gym' || gymSoon);
  const habit = store.habit();
  const days = upcoming(p, 14);

  const workout = done
    ? `<div class="t1">Today: DONE ✅</div><div class="sec mt">Recovery is where the magic happens. See you next session.</div><button class="soft mt" ${act('start')}>Do a bonus session anyway</button>`
    : `${trainDay ? '' : '<div class="t1">Rest day 😴</div><div class="sec mt mb">Planned rest. You can still train if you\'re keen. It won\'t hurt.</div>'}
      <div class="t2" style="margin:10px 0 8px">${esc(plan.title)}</div>
      <div class="row wrap" style="gap:8px;margin-bottom:12px">${pill(`☰ ${plan.exercises.length} exercises`, 'pb')}${pill(`🕒 ~${estMinutes(plan)} min`, 'pb')}${plan.isDeload ? pill('🌿 Lighter', 'pg') : ''}${store.comebackAvailable() ? pill(`↩ +${XP.comeback} XP COMEBACK BONUS`, 'ph') : ''}</div>
      <div class="col" style="gap:8px">${plan.exercises.map((pe) => { const d = BY_ID[pe.exerciseId]; return `<div class="row between sm b"><span>${emojiFor(d)}&nbsp; ${esc(d.name)}</span><span class="sec xs mono">${pe.sets}×${pe.targetReps}${d.isTimed ? 's' : ''}</span></div>`; }).join('')}</div>
      <button class="btn mt" ${act('start')}>▶&nbsp; ${trainDay ? 'START WORKOUT' : 'TRAIN ANYWAY'}</button>
      <button class="soft mt" ${act('preview')}>👁️ Preview the moves first</button>
      <button class="link mt" style="display:block" ${act('why')}>${ui.why ? '▴' : 'ⓘ'} Why this workout?</button>
      ${ui.why ? `<div class="sec xs mt">${esc(plan.coachIntro)} I rotate between workouts so every muscle gets hit about twice a week, and I raise weights or reps whenever you beat your last session. That's called <b>progressive overload</b>, the #1 rule of getting stronger.</div>` : ''}`;

  const quests = questStatus(state);
  return `<main class="screen">
    <div class="row between"><div class="t1" style="font-size:26px">${esc(greeting(p.name))}</div>
      <div class="row" style="background:var(--card);padding:6px 12px;border-radius:99px;gap:5px"><span style="${st.streak ? '' : 'filter:grayscale(1)'}">🔥</span><b style="font-size:19px;font-family:var(--round)">${st.streak}</b>${st.shieldsLeft ? `<b class="sm">🛡️${st.shieldsLeft}</b>` : ''}</div></div>
    <div style="margin:12px 0 14px">${xpBar(state.xp)}</div>
    <div class="card row top" style="gap:12px"><div class="emoji">👽</div><div><div class="lbl brand" style="letter-spacing:0">Coach</div><div style="font-weight:500;margin-top:3px">${esc(store.coachMessage())}</div></div></div>
    ${todayMatesHTML()}
    ${showGamePlan ? `<button class="card row${state.seenConfidenceKit ? '' : ' outline'}" style="width:100%;text-align:left;gap:12px" ${act('page', 'confidence')}><div class="emoji">🛸</div><div class="grow"><div class="t3">${state.seenConfidenceKit ? 'Gym Game Plan' : 'Read before your first gym visit'}</div><div class="sec sm">2 minutes: what to bring, what to say, etiquette, and why nobody's watching you.</div></div><span class="sec">›</span></button>` : ''}
    <div class="card"><div class="row between">${pill(`📅 ${p.usesFIFO ? ph.label : 'This week'}`)}
      <button class="pill ${loc === 'gym' ? 'pb' : 'ppl'}" ${act('loc-sheet')}>${loc === 'gym' ? '🏋️ Gym' : '🏠 Home'} ▾</button></div>${workout}</div>
    ${done ? '' : `<div class="card"><div class="t3">Brain not cooperating? 🧠</div><div class="sec sm" style="margin:6px 0">${esc(store.lowMotivationLine())}</div>
      <div class="sm mb">Your backup plan: <b>${esc(p.backupPlan.toLowerCase())}</b>. You decided this in advance, so just follow it.</div>
      <button class="soft" ${act('mini')}>⚡ Quick 7: just 7 minutes</button></div>`}
    ${habit ? `<div class="card"><div class="row between"><span class="greenc xs b">🌱 HABIT BUILDING</span><span class="sec xs">Day ${Math.min(habit, 66)} of ~66</span></div>
      <div class="prog" style="height:6px;margin:8px 0"><div style="width:${(Math.min(habit, 66) / 66) * 100}%;background:var(--green)"></div></div>
      <div class="sec xs">${habit >= 66 ? "You're on autopilot now. This is just who you are. 🧬" : habit < 21 ? 'The early days build the most habit strength. Every session now counts.' : "Research: habits take ~66 days on average to feel automatic, and one missed day doesn't reset it."}</div></div>` : ''}
    <div class="card"><div class="row between">${lbl("This week's side quests")}<span class="sec xs">New every Monday</span></div>
      ${quests.map(({ q, done: d, claimed }) => `<div class="row mt" style="gap:10px"><span style="font-size:20px">${q.emoji}</span>
        <span class="grow sm b" style="${claimed ? 'text-decoration:line-through;color:var(--sec)' : ''}">${esc(q.title)}</span>
        ${claimed ? '<span class="brand">✔</span>' : d ? `<button class="pill" style="background:var(--brand);color:#000" ${act('claim', q.id)}>Claim +${q.xp}</button>` : `<span class="sec xs b">+${q.xp} XP</span>`}</div>`).join('')}</div>
    <div class="card">${lbl('Next 2 weeks')}<div class="hscroll mt">${days.map((d, i) => `<div class="day${i === 0 ? ' today' : ''}">
      <span class="sec" style="font-size:10px;font-weight:700">${fmtDate(d.date, { weekday: 'narrow' })}</span><b style="font-family:var(--round)">${d.date.getDate()}</b>
      <span style="font-size:13px;${d.training ? '' : 'opacity:.4'}">${d.training ? (d.phase.location === 'gym' ? '🏋️' : '🏠') : '💤'}</span></div>`).join('')}</div>
      <div class="row xs b mt" style="gap:14px"><span class="b2c">🏋️ Gym</span><span style="color:var(--home)">🏠 Home</span><span class="sec">💤 Rest</span></div></div>
    ${lastPR ? `<div class="card row"><div class="emoji">🏆</div><div><div class="hotc xs b">LATEST PR</div><div class="sm b">${esc(lastPR)}</div></div></div>` : ''}
  </main>`;
}

let planCache = null;
function currentPlan() {
  const key = `${store.todayLocation()}|${state.logs.length}|${JSON.stringify(state.swaps)}|${state.painFlags.join()}|${JSON.stringify(state.profile)}`;
  if (!planCache || planCache.key !== key) planCache = { key, plan: store.engine().plan(store.todayLocation()) };
  return planCache.plan;
}

// ---------- library ----------
function libraryHTML() {
  const L = ui.lib;
  const list = EXERCISES.filter((e) => (!L.muscle || e.primary.includes(L.muscle) || e.secondary.includes(L.muscle)) &&
    (L.loc === 'all' || (L.loc === 'home' ? worksAtHome(e) : !worksAtHome(e) || e.pattern === 'core')) &&
    (!L.q || `${e.name} ${e.alienName}`.toLowerCase().includes(L.q.toLowerCase())))
    .sort((a, b) => (L.muscle ? (b.primary.includes(L.muscle) - a.primary.includes(L.muscle)) : 0) || a.name.localeCompare(b.name));
  const m = MUSCLES.find((x) => x.id === L.muscle);
  return `<main class="screen"><div class="t1" style="margin:4px 0 10px">Exercises</div>
    <input class="field mb" data-bind-lib="q" placeholder="🔍 Search moves" value="${esc(L.q)}" style="font-weight:500">
    <div class="card"><div class="row between mb">${lbl('Tap a muscle')}<div class="seg" style="width:150px"><button class="${L.front ? 'on' : ''}" ${act('lib-front', 1)}>Front</button><button class="${L.front ? '' : 'on'}" ${act('lib-front', 0)}>Back</button></div></div>
      <div class="grid3">${MUSCLES.filter((x) => x.front === L.front).map((x) => `<button class="chip${L.muscle === x.id ? ' on' : ''}" ${act('lib-muscle', x.id)}>${esc(x.name)}</button>`).join('')}</div></div>
    <div class="seg mb">${[['all', 'All'], ['gym', 'Gym'], ['home', 'Home']].map(([k, l]) => `<button class="${L.loc === k ? 'on' : ''}" ${act('lib-loc', k)}>${l}</button>`).join('')}</div>
    ${m ? `<div class="card row top"><div style="font-size:22px">📍</div><div><b>${esc(m.name)}</b><div class="sec sm">${esc(m.where)}</div></div></div>` : ''}
    <div class="lbl" style="margin:4px 0 10px">${list.length} exercises</div>
    <div id="exlist">${list.map(exRow).join('')}</div></main>`;
}
const muscleName = (id) => MUSCLES.find((m) => m.id === id)?.name || id;
const exRow = (e) => `<button class="exrow" ${act('page', `ex:${e.id}`)}><div class="exicon">${emojiFor(e)}</div><div class="grow"><div class="t3">${esc(e.name)}</div>
  <div class="sec xs">“${esc(e.alienName)}”</div><div class="b2c" style="font-size:11px;margin-top:2px">${esc(e.primary.map(muscleName).join(' · '))}${worksAtHome(e) ? ' · 🏠' : ''}</div></div><span class="sec">›</span></button>`;

export function exerciseDetailHTML(e, compact = false) {
  const past = store.logsSorted().map((w) => [w.date, w.exercises.find((x) => x.exerciseId === e.id)]).filter(([, x]) => x).slice(0, 6);
  const block = (t, txt) => `<div class="card"><div class="t3">${t}</div><div class="sec mt" style="margin-top:6px">${esc(txt)}</div></div>`;
  const prog = (id, label) => { const x = BY_ID[id]; return x ? `<button class="link" style="display:block;margin-top:8px" ${act('page', `ex:${id}`)}>${label}: ${esc(x.name)} ›</button>` : ''; };
  return `<div class="row between"><div style="font-size:54px">${emojiFor(e)}</div><div class="col" style="align-items:flex-end;gap:6px">
      ${pill(`${'●'.repeat(e.difficulty)}${'○'.repeat(3 - e.difficulty)} difficulty`)}${pill(e.equipment.map((q) => ({ bodyweight: 'Bodyweight', dumbbell: 'Dumbbells', barbell: 'Barbell', machine: 'Machine', cable: 'Cable', bench: 'Bench', household: 'Household item' }[q] || q)).join(' + '), 'pb')}</div></div>
    <div class="t1 mt">${esc(e.name)}</div><div class="t3 brand mb" style="margin-top:4px">aka “${esc(e.alienName)}”</div>
    ${block('👽 What is this?', e.whatItIs)}${block('🎯 Why bother?', e.whyDoIt)}
    <div class="card">${lbl('Muscles')}<div class="mt">${[...e.primary.map((m) => [m, true]), ...e.secondary.map((m) => [m, false])].map(([id, prim]) => { const m = MUSCLES.find((x) => x.id === id); return `<div class="row top" style="margin-bottom:8px"><span style="width:10px;height:10px;border-radius:50%;margin-top:5px;flex-shrink:0;background:${prim ? 'var(--brand)' : 'rgba(92,217,255,.6)'}"></span><div><div class="sm b">${esc(m.name)}${prim ? '' : ' (helper)'}</div><div class="sec xs">${esc(m.where)}</div></div></div>`; }).join('')}</div></div>
    <div class="card">${lbl('Get set up')}<div class="mt">${steps(e.setup, true)}</div></div>
    <div class="card">${lbl('Do the move')}<div class="mt">${steps(e.steps)}</div></div>
    ${block('🌬️ Breathing', e.breathing)}${block('👉 Where you should feel it', e.feelItHere)}
    <div class="card">${lbl('Common mistakes')}<div class="mt">${e.mistakes.map((m) => `<div class="row top" style="margin-bottom:8px">❌<span class="sm">${esc(m)}</span></div>`).join('')}</div></div>
    ${!compact && (e.easierId || e.harderId) ? `<div class="card">${lbl('Progressions')}${prog(e.easierId, '⬇ Easier')}${prog(e.harderId, '⬆ Harder')}</div>` : ''}
    ${past.length ? `<div class="card">${lbl('Your history')}<div class="mt">${past.map(([d, x]) => `<div class="row xs" style="margin-bottom:6px"><span class="sec" style="width:64px">${fmtDate(d, { day: 'numeric', month: 'short' })}</span><span class="mono">${x.sets.map((s) => (s.weight != null ? `${kg(s.weight)}×${s.reps}` : s.reps)).join('  ')}</span></div>`).join('')}</div></div>` : ''}`;
}

// ---------- stats ----------
function statsHTML() {
  const logs = store.logsSorted(), st = store.streak();
  const today = startOfDay(new Date());
  const trained = new Set(logs.map((l) => startOfDay(l.date).getTime()));
  const heat = Array.from({ length: 56 }, (_, k) => addDays(today, k - 55)).map((d) => {
    const did = trained.has(d.getTime()), miss = !did && d < today && d >= startOfDay(state.profile.startedAt) && isTrainingDay(state.profile, d);
    return `<div class="${did ? 'did' : miss ? 'miss' : ''}${sameDay(d, today) ? ' now' : ''}"></div>`;
  }).join('');
  // weekly counts
  const mon = addDays(today, -((today.getDay() + 6) % 7));
  const weeks = Array.from({ length: 8 }, (_, k) => { const s = addDays(mon, -7 * (7 - k)), e = addDays(s, 7); return { s, n: logs.filter((l) => new Date(l.date) >= s && new Date(l.date) < e).length }; });
  const maxN = Math.max(3, ...weeks.map((w) => w.n));
  const bars = weeks.map((w, i) => { const h = (w.n / maxN) * 110; const x = 10 + i * 40; return `<rect x="${x}" y="${125 - h}" width="26" height="${Math.max(h, 2)}" rx="6" fill="${w.n ? '#c7ff3d' : '#2a2a2c'}"/><text x="${x + 13}" y="142" fill="#8e8e93" font-size="10" text-anchor="middle">${w.s.getDate()}/${w.s.getMonth() + 1}</text>${w.n ? `<text x="${x + 13}" y="${118 - h}" fill="#fff" font-size="11" font-weight="700" text-anchor="middle">${w.n}</text>` : ''}`; }).join('');
  // exercise progress
  const doneIds = [...new Set(logs.flatMap((l) => l.exercises.map((e) => e.exerciseId)))];
  const exId = doneIds.includes(ui.statsEx) ? ui.statsEx : doneIds.find((id) => isWeighted(BY_ID[id])) || doneIds[0];
  let exChart = '';
  if (exId) {
    const d = BY_ID[exId];
    const pts = [...logs].reverse().map((w) => { const e = w.exercises.find((x) => x.exerciseId === exId); return e ? { t: new Date(w.date), v: isWeighted(d) ? exTop(e) || 0 : exBestReps(e) } : null; }).filter(Boolean);
    exChart = `<div class="card"><div class="row between">${lbl('Strength progress')}<select class="field" style="width:auto;max-width:60%;padding:6px 10px;font-size:13px" data-stats-ex>${doneIds.map((id) => `<option value="${id}" ${id === exId ? 'selected' : ''}>${esc(BY_ID[id].name)}</option>`).join('')}</select></div>
      ${lineChart(pts, isWeighted(d) ? 'kg' : unit(d))}
      ${pts.length > 1 ? (() => { const diff = pts.at(-1).v - pts[0].v; return `<div class="sm b ${diff > 0 ? 'brand' : 'sec'}">${diff > 0 ? `Up ${isWeighted(d) ? kg(diff) : `${diff} ${unit(d)}`} since you started 📈` : 'Keep going. Progress shows up over weeks, not days.'}</div>`; })() : ''}</div>`;
  }
  const bw = [...state.bodyLogs].sort((a, b) => new Date(a.date) - new Date(b.date)).map((b) => ({ t: new Date(b.date), v: b.weightKg }));
  return `<main class="screen"><div class="t1" style="margin:4px 0 12px">Progress</div>
    ${logs.length ? '' : '<div class="card center"><div style="font-size:56px">📊</div><div class="t2">Your progress lives here</div><div class="sec mt">Finish your first workout and watch these charts start climbing.</div></div>'}
    <div class="grid2 mb">${tile(logs.length, 'workouts done', '✔️')}${tile(st.streak, 'session streak', '🔥')}${tile(`${Math.round(store.totalVolume()).toLocaleString()} kg`, 'total lifted', '⚖️')}${tile(store.totalPRs(), 'personal records', '🏆')}</div>
    <div class="card">${lbl('Last 8 weeks')}<div class="heat mt">${heat}</div>
      <div class="row sec mt" style="gap:12px;font-size:10.5px"><span>🟩 Trained</span><span>🟧 Missed plan</span><span>⬛ Rest</span></div></div>
    <div class="card">${lbl('Workouts per week')}<svg viewBox="0 0 330 150" width="100%" class="mt">${bars}</svg></div>
    ${exChart}
    <div class="card"><div class="row between">${lbl('Body weight')}<button class="link" ${act('weight')}>＋ Log</button></div>
      ${bw.length >= 2 ? lineChart(bw, 'kg', '#ffbf4d', true) : '<div class="sec xs mt">Weigh in once a week, same time of day (e.g. morning before breakfast). When building muscle, a slow climb is a good sign.</div>'}</div>
    ${logs.length ? lbl('History') : ''}<div class="mt">${logs.slice(0, 20).map((w) => `<button class="exrow" ${act('page', `log:${w.id}`)}><div class="exicon" style="font-size:20px">${w.location === 'gym' ? '🏋️' : '🏠'}</div>
      <div class="grow"><div class="t3">${esc(w.title)}</div><div class="sec xs">${fmtDate(w.date)}</div></div>${w.prs?.length ? `<span class="xs">🏆 ${w.prs.length}</span>` : ''}<span class="brand xs b">+${w.xpEarned} XP</span></button>`).join('')}</div></main>`;
}

function lineChart(pts, unitLabel, color = '#5cd9ff', zoom = false) {
  if (!pts.length) return '';
  const W = 320, H = 150, P = 24;
  const vs = pts.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (!zoom) lo = Math.min(lo, hi * 0.8);
  if (hi === lo) { hi += 1; lo -= 1; }
  const x = (i) => P + (pts.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (pts.length - 1));
  const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="mt">
    ${[0, 0.5, 1].map((f) => `<line x1="${P}" x2="${W - 4}" y1="${P + f * (H - 2 * P)}" y2="${P + f * (H - 2 * P)}" stroke="#2a2a2c"/>`).join('')}
    <polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" points="${line}"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="4" fill="#c7ff3d"/>`).join('')}
    <text x="2" y="${H - P + 4}" fill="#8e8e93" font-size="10">${+lo.toFixed(1)}</text><text x="2" y="${P + 4}" fill="#8e8e93" font-size="10">${+hi.toFixed(1)} ${esc(unitLabel)}</text></svg>`;
}

// ---------- me ----------
function meHTML() {
  const p = state.profile, lp = levelProgress(state.xp);
  const row = (t, e, arg) => `<button class="row" style="width:100%;padding:14px;text-align:left" ${act('page', arg)}><span style="width:28px">${e}</span><span class="grow">${t}</span><span class="sec">›</span></button>`;
  const div = '<div style="height:1px;background:var(--line);margin:0 14px"></div>';
  return `<main class="screen"><div class="card center"><div style="font-size:56px">👽</div><div class="t1 mb">${esc(p.name)}</div>${xpBar(state.xp)}<div class="sec xs mt">Total XP: ${state.xp}</div></div>
    <div class="card">${lbl(`Badges ${Object.keys(state.badges).length}/${BADGES.length}`)}<div class="grid3 mt">${BADGES.map((b) => { const got = !!state.badges[b.id]; return `<div class="badge${got ? ' got' : ''}"><div style="font-size:32px;${got ? '' : 'filter:grayscale(1)'}">${got ? b.emoji : '🔒'}</div><div class="xs b mt" style="margin-top:4px">${esc(b.name)}</div><div class="sec" style="font-size:10.5px">${esc(b.detail)}</div></div>`; }).join('')}</div></div>
    <div class="card row between"><div><div class="t3">${cloud.signedIn() ? '☁️ Backed up' : '☁️ Not backed up yet'}</div><div class="sec xs">${cloud.signedIn() ? esc(cloud.me()?.email || '') : 'Create a free account to back up your progress and add mates'}</div></div>
      <button class="pill ${cloud.signedIn() ? 'pb' : 'pl'}" ${act('tab', 2)}>${cloud.signedIn() ? 'Mates ›' : 'Set up ›'}</button></div>
    <div class="card" style="padding:4px">${row('Training settings & roster', '⚙️', 'settings')}${div}${row(`Exercises I'm avoiding (${state.painFlags.length})`, '🩹', 'avoid')}${div}${row('How your coach thinks', '🧠', 'how')}${div}${store.confidenceOn() ? row('Gym Game Plan', '🛸', 'confidence') + div : ''}${row('The science behind Spotter', '🎓', 'science')}${div}${row('Install on your iPhone home screen', '📲', 'install')}</div>
    <button class="link sec center" style="display:block;margin:20px auto" ${act('reset')}>Reset everything</button></main>`;
}

// ---------- secondary pages ----------
function pageHTML(pg) {
  const back = `<button class="link" style="margin-bottom:8px" ${act('back')}>‹ Back</button>`;
  const wrap = (title, body) => `<main class="screen">${back}${title ? `<div class="t1 mb">${title}</div>` : ''}${body}</main>`;
  const [type, arg] = pg.split(':');
  if (type === 'ex') { const e = BY_ID[arg]; store.markGuideRead(e.id); return `<main class="screen">${back}${exerciseDetailHTML(e)}</main>`; }
  if (type === 'log') {
    const l = state.logs.find((x) => x.id === arg);
    return wrap(esc(l.title), `<div class="card">${[['Date', fmtDate(l.date)], ['Duration', dur(l.durationSeconds)], ['Sets', logSets(l)], ['Volume', `${Math.round(logVolume(l))} kg`], ['XP', `+${l.xpEarned}`]].map(([a, b]) => `<div class="row between sm" style="margin-bottom:6px"><span class="sec">${a}</span><b>${b}</b></div>`).join('')}</div>
      ${l.prs?.length ? `<div class="card">${l.prs.map((x) => `<div class="sm">🏆 ${esc(x)}</div>`).join('')}</div>` : ''}
      ${l.exercises.map((e) => `<div class="card"><div class="t3 mb">${esc(BY_ID[e.exerciseId]?.name || e.exerciseId)}</div>${e.sets.map((s, i) => `<div class="row between sm" style="margin-bottom:4px"><span class="sec">Set ${i + 1}</span><span class="mono">${s.weight != null ? `${kg(s.weight)} × ${s.reps}` : s.reps} ${{ easy: '😴', good: '💪', hard: '🥵', failed: '🫠' }[s.effort]}</span></div>`).join('')}</div>`).join('')}`);
  }
  if (type === 'settings') return wrap('Settings', settingsHTML());
  if (type === 'avoid') return wrap('Avoiding', state.painFlags.length ? state.painFlags.map((id) => `<div class="card row between"><span>${esc(BY_ID[id]?.name || id)}</span><button class="link" ${act('unpain', id)}>Bring it back</button></div>`).join('')
    : '<div class="card sec">Nothing here. If an exercise ever hurts, tap "This hurts / swap" during a workout and I\'ll stop programming it.</div>');
  if (type === 'how') return wrap('How your coach thinks', [
    ['📅', 'Roster-aware planning', 'On swing I give you gym sessions (upper/lower split). On R&R you get bodyweight sessions with stuff you have at home. Rest days are spread out so you recover.'],
    ['📈', 'Progressive overload', 'Each exercise has a rep range (like 8–12). When you hit the top of the range on every set, the weight goes up next time. If you struggle, it comes down a little.'],
    ['🎚️', 'Live adjustments', 'Tell me how each set felt. Too easy → the next set gets heavier. Couldn\'t finish → lighter. Your first session on any lift is a calibration where I find your right weight.'],
    ['🔓', 'Bodyweight level-ups', 'At home, nail the top of the rep range two sessions in a row and you unlock a harder version (e.g. incline push-ups → push-ups).'],
    ['🛌', 'Deloads', 'Every 6th week is lighter on purpose. Your body catches up and you come back stronger.'],
    ['🩹', 'Pain = swap', 'If something hurts, swap it. I\'ll remember and avoid it. Sharp or joint pain means stop. See a physio if it lingers.'],
    ['🧠', 'Built for ADHD brains', 'One step at a time. Instant rewards. Streaks that don\'t break on rest days. A 7-minute option for low-energy days, because starting is the hardest part.']]
    .map(([e, t, d]) => `<div class="card row top"><div class="emoji">${e}</div><div><div class="t3">${t}</div><div class="sec sm mt" style="margin-top:4px">${d}</div></div></div>`).join(''));
  if (type === 'science') return wrap('The science', `<div class="sec sm mb">Every motivation feature in Spotter is there for a reason. Here's the research behind each one.</div>${SCIENCE.map((s) => `<div class="card"><div class="t3">${esc(s.feature)}</div><div class="sm mt" style="margin-top:6px">${esc(s.finding)}</div><div class="b2c xs mt" style="margin-top:6px">${esc(s.source)}</div></div>`).join('')}`);
  if (type === 'install') return wrap('Install on iPhone', `<div class="card">${steps(['Open this page in **Safari** (not Chrome).', 'Tap the **Share** button (square with an arrow) at the bottom.', 'Scroll down and tap **Add to Home Screen**.', 'Tap **Add**. Spotter now opens full-screen from your home screen, like an app, and works offline.'].map((s) => s.replace(/\*\*/g, '')))}</div>
    <div class="sec xs">Tip: always open Spotter from the home-screen icon. That keeps your data safe and gives you the full-screen app feel.</div>`);
  if (type === 'confidence') { if (!state.seenConfidenceKit) { state.seenConfidenceKit = true; store.save(); } return wrap('Gym Game Plan', confidenceHTML()); }
  return wrap('', '');
}

function settingsHTML() {
  const p = state.profile;
  const stepRow = (label, key, min, max) => `<div class="card stepper"><div>${label}</div><div class="row"><button class="circ" ${act('set-num', `${key}:-1:${min}:${max}`)}>−</button><button class="circ" ${act('set-num', `${key}:1:${min}:${max}`)}>+</button></div></div>`;
  const tog = (label, key, sub = '') => `<div class="card row between"><div><div class="t3">${label}</div>${sub ? `<div class="sec xs">${sub}</div>` : ''}</div>${toggle(p[key] !== false, 'set-toggle', key)}</div>`;
  const text = (label, key, ph) => `<div class="sec xs" style="margin:4px 4px 6px">${label}</div><input class="field mb" data-bind-set="${key}" placeholder="${esc(ph)}" value="${esc(p[key])}">`;
  return `${lbl('You')}<div class="mt">${text('Name', 'name', 'Your name')}</div>
    ${lbl('Roster')}<div class="mt">${tog('FIFO / fixed roster', 'usesFIFO')}
    ${p.usesFIFO ? `${stepRow(`Days on: <b>${p.daysOn}</b>`, 'daysOn', 1, 28)}${stepRow(`Days off: <b>${p.daysOff}</b>`, 'daysOff', 1, 28)}
      <div class="card row between"><div>A swing start date</div><input type="date" class="field" style="width:auto;padding:8px 10px" data-bind-set="rosterStart" value="${ymd(p.rosterStart)}"></div>
      <div class="sec xs" style="margin:-4px 4px 12px">Pick the first day of ANY swing (past or future). I'll work out the rest of the cycle.</div>` : ''}</div>
    ${lbl('Training')}<div class="mt">${p.usesFIFO ? stepRow(`Gym sessions per swing: <b>${p.sessionsPerSwing}</b>`, 'sessionsPerSwing', 1, Math.min(7, p.daysOn)) + stepRow(`Home sessions per break: <b>${p.sessionsPerBreak}</b>`, 'sessionsPerBreak', 0, Math.min(5, p.daysOff)) : stepRow(`Sessions per week: <b>${p.sessionsPerBreak}</b>`, 'sessionsPerBreak', 1, 6)}
      <div class="card"><div class="mb">Session length</div><div class="seg">${[20, 30, 45, 60].map((m) => `<button class="${p.sessionMinutes === m ? 'on' : ''}" ${act('set-val', `sessionMinutes:${m}`)}>${m} min</button>`).join('')}</div></div></div>
    ${lbl('Your plan')}<div class="mt">${text('When I\'ll train', 'planCue', 'e.g. Straight after my shift')}${text('If I\'m not feeling it, I\'ll…', 'backupPlan', 'e.g. Do Quick 7')}${text('Gym-only treat', 'gymTreat', 'podcast, playlist…')}</div>
    ${lbl('Gym confidence')}<div class="mt">${tog('Gym-confidence tools', 'confidenceFeatures', 'Game Plan, 😬 button, Recon Mission, low-key machines')}
      ${p.confidenceFeatures !== false ? stepRow(`Gym nerves: <b>${p.gymNerves}/5</b>`, 'gymNerves', 1, 5) + '<div class="sec xs" style="margin:-4px 4px 12px">Nerves 3+ turns on low-key mode: mostly machines while you settle in.</div>' : ''}</div>
    ${lbl('Reminders')}<div class="mt">${tog('Training-day reminders', 'remindersOn', 'Notifications arrive once your online account is set up')}${p.remindersOn ? stepRow(`At <b>${hourLabel(p.reminderHour)}</b>`, 'reminderHour', 5, 21) : ''}</div>`;
}

function confidenceHTML() {
  const sec = (e, t, pts) => `<div class="card"><div class="t3 mb">${e} ${t}</div>${bullets(pts)}</div>`;
  return `<div class="sec mb" style="font-size:17px">Read this once. Walk in knowing more than most people in there.</div>
    ${sec('🔦', "The truth about who's watching", ['Psychologists have tested this: people massively overestimate how much others notice them. It\'s called the **spotlight effect** (Gilovich et al., 2000).', 'Everyone in the gym is thinking about their own set, their own reflection and their own playlist. Not you.', 'Showing up is the respected part. Everyone was new once.'])}
    ${sec('🎒', 'What to bring', ['Water bottle, small towel, earbuds, this app.', 'Comfy clothes you can move in and closed shoes (runners are perfect).', 'Earbuds in = universal "I\'m in my zone" signal. Nobody will bother you.'])}
    ${sec('🚪', 'Walking in (the script)', ['Tap in, fill your water bottle, put your bag in a locker or by the wall.', 'Go straight to a bike or treadmill for the warm-up. It gives you 5 minutes to look around while looking busy.', 'Open Spotter. You now have a plan on your screen, exactly what everyone else is doing on their phones.'])}
    ${sec('🤝', 'Gym etiquette (the whole list)', ['Wipe the seat and handles after you use something. Spray + paper towel are usually near the machines.', 'Put dumbbells back where you found them.', 'Sitting on a machine between sets is normal. Scrolling for 10 minutes on it is not.', 'Want a machine someone\'s using? Say: **"How many sets have you got left?"** That\'s it.', 'Someone asks you that? **"Two more, then it\'s yours."** Or: **"Want to swap in?"**'])}
    ${sec('🧭', "If you don't know how something works", ['Most machines have a sticker with pictures showing how to use them.', 'Every exercise in Spotter has a step-by-step guide. Tap **How?** during a set.', 'Staff at the desk are paid to help. "Can you show me how this one adjusts?" is a normal question for them.'])}
    ${sec('🚧', 'If the machine is taken', ['Tap **Swap** in the workout. I\'ll give you an alternative for the same muscles.', 'Or do the next exercise first and come back. Order doesn\'t matter much.'])}
    ${sec('🕒', 'Pick a quiet time', ['Gyms are usually busiest before work and straight after. Camp gyms are often quiet mid-shift or late evening.', 'Fewer people = less to worry about while you\'re learning.'])}
    ${sec('🛟', 'If you feel awkward mid-workout', ['Tap 😬 at the top of the workout screen.', 'You\'ll get a 1-minute breathing reset, a quieter swap, and a reminder that leaving after one exercise still counts as a win.'])}
    <div class="card"><div class="t3">Your first visit is a Recon Mission 🛸</div><div class="sec sm mt">3 seated machines, light weights, about 25 minutes. The only goal is to walk in and walk out. Each visit after that gets more familiar. That's how nerves fade: by showing up in small, manageable steps.</div></div>
    <div class="sec xs center mt">Don't need this? Turn gym-confidence tools off in Me → Settings.</div>`;
}

// ---------- actions ----------
function numStep(obj, a) {
  const [key, dir, min, max] = a.split(':');
  obj[key] = Math.min(+max, Math.max(+min, (obj[key] ?? 0) + +dir));
}
const ACTIONS = {
  tab: (k) => { ui.tab = +k; ui.pages = []; buzz(5); render(); if (+k === 2) loadMatesData(); },
  page: (p) => { ui.pages.push(p); render(); },
  back: () => { ui.pages.pop(); render(); },
  why: () => { ui.why = !ui.why; rerender(); },
  start: () => { buzz(30); startWorkout(currentPlan()); },
  mini: () => startWorkout(store.engine().mini(store.todayLocation())),
  preview: () => {
    const plan = currentPlan();
    openSheet(`<div class="grab"></div><div class="t2">Preview</div><div class="sec sm mt mb">Walking through the moves in your head beforehand means fewer surprises on the gym floor. Tap any exercise to see exactly how it works.</div>
      ${plan.exercises.map((pe) => { const d = BY_ID[pe.exerciseId]; return `<button class="exrow" ${act('preview-ex', d.id)}><div class="exicon">${emojiFor(d)}</div><div class="grow"><div class="t3">${esc(d.name)}</div><div class="sec xs">“${esc(d.alienName)}” · ${pe.sets} × ${pe.targetReps}${pe.targetWeight ? ` @ ${kg(pe.targetWeight)}` : ''}</div></div><span class="sec">›</span></button>`; }).join('')}
      <button class="btn" data-act="sheet-close">Done</button>`);
  },
  'preview-ex': (id) => { closeSheet(); ui.pages.push(`ex:${id}`); render(); },
  'loc-sheet': () => openSheet(`<div class="grab"></div><div class="t2 mb">Where are you training today?</div>
    <button class="choice" ${act('loc', 'gym')}><span>🏋️ Train at the gym today</span></button><button class="choice" ${act('loc', 'home')}><span>🏠 Train at home today</span></button>
    <button class="soft mt" data-act="sheet-close">Cancel</button>`),
  loc: (l) => { store.overrideLocation(l); closeSheet(); rerender(); },
  claim: (id) => { const q = questStatus(state).find((x) => x.q.id === id).q; store.claimQuest(q); buzz(40); toast(`+${q.xp} XP. Quest complete! 🎯`); rerender(); },
  'sheet-close': () => closeSheet(),
  weight: () => {
    let w = state.bodyLogs.at(-1)?.weightKg || state.profile.bodyweightKg || 80;
    const draw = () => `<div class="grab"></div><div class="t2 center">Log body weight</div><div class="huge center mt" style="font-size:64px" data-w>${w.toFixed(1)}</div><div class="sec center">kg</div>
      <div class="row mt2" style="gap:8px">${[-1, -0.1, 0.1, 1].map((d) => `<button class="soft" ${act('w-adj', d)}>${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`).join('')}</div><button class="btn mt" ${act('w-save')}>Save</button>`;
    ACTIONS['w-adj'] = (d) => { w = Math.max(30, +(w + +d).toFixed(1)); document.querySelector('[data-w]').textContent = w.toFixed(1); };
    ACTIONS['w-save'] = () => { store.addBodyWeight(w); closeSheet(); toast('Logged ⚖️'); rerender(); };
    openSheet(draw());
  },
  'lib-front': (v) => { ui.lib.front = v === '1'; rerender(); },
  'lib-muscle': (id) => { ui.lib.muscle = ui.lib.muscle === id ? null : id; buzz(5); rerender(); },
  'lib-loc': (l) => { ui.lib.loc = l; rerender(); },
  unpain: (id) => { store.clearPain(id); rerender(); },
  reset: () => openSheet(`<div class="grab"></div><div class="t2 center">Delete everything?</div><div class="sec center sm mt">All workouts, XP, badges and settings on this phone will be erased. This can't be undone.</div>
    <button class="btn mt2" style="background:var(--hot)" ${act('reset-yes')}>Delete everything</button><button class="soft mt" data-act="sheet-close">Cancel</button>`),
  'reset-yes': () => { closeSheet(); cloud.signOut(); store.resetAll(); ui.ob = null; ui.pages = []; ui.tab = 0; render(); },
  // settings
  'set-num': (a) => { const p = { ...state.profile }; numStep(p, a); store.updateProfile(p); rerender(); },
  'set-toggle': (k) => { store.updateProfile({ [k]: state.profile[k] === false }); rerender(); },
  'set-val': (a) => { const [k, v] = a.split(':'); store.updateProfile({ [k]: +v }); rerender(); },
  // onboarding
  'ob-next': () => {
    const o = ob();
    buzz(10);
    if (o.step === OB_STEPS - 1) {
      const p = o.p;
      p.rosterStart = (o.onSwing ? addDays(new Date(), -(o.swingDay - 1)) : startOfDay(new Date(`${o.nextSwing}T00:00`))).toISOString();
      store.completeOnboarding(p);
      ui.ob = null; render(); return;
    }
    if (o.step === 1 && !o.p.name.trim()) return;
    o.step++; render();
  },
  'ob-back': () => { ob().step--; render(); },
  'ob-set': (a) => { const i = a.indexOf(':'); const k = a.slice(0, i), v = a.slice(i + 1); ob().p[k] = k === 'sessionMinutes' ? +v : v; buzz(5); rerender(); },
  'ob-why': (w) => { const r = ob().p.whyReasons; const i = r.indexOf(w); i >= 0 ? r.splice(i, 1) : r.push(w); rerender(); },
  'ob-toggle': (k) => { ob().p[k] = !ob().p[k]; rerender(); },
  'ob-onswing': () => { ob().onSwing = !ob().onSwing; rerender(); },
  'ob-nerves': (n) => { const p = ob().p; p.gymNerves = +n; p.confidenceFeatures = +n >= 3; buzz(5); rerender(); },
  'ob-num': (a) => { const o = ob(); const [key] = a.split(':'); numStep(key === 'swingDay' ? o : o.p, a); rerender(); },
  ...PLAYER_ACTIONS,
  ...MATE_ACTIONS,
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset.arg); }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (bindMateInput(t)) return;
  if (t.dataset.bind && ui.ob) {
    if (t.dataset.bind === 'nextSwing') ui.ob.nextSwing = t.value; else ui.ob.p[t.dataset.bind] = t.value;
    if (t.dataset.bind === 'name') { const b = document.querySelector('[data-act="ob-next"]'); if (b) b.disabled = !t.value.trim(); }
  }
  if (t.dataset.bindLib) {
    ui.lib.q = t.value;
    const L = ui.lib;
    const list = EXERCISES.filter((x) => (!L.muscle || x.primary.includes(L.muscle) || x.secondary.includes(L.muscle)) && (!L.q || `${x.name} ${x.alienName}`.toLowerCase().includes(L.q.toLowerCase())));
    document.getElementById('exlist').innerHTML = list.map(exRow).join('');
  }
  if (t.dataset.bindSet) {
    const k = t.dataset.bindSet;
    store.updateProfile({ [k]: k === 'rosterStart' ? startOfDay(new Date(`${t.value}T00:00`)).toISOString() : t.value });
  }
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-stats-ex]')) { ui.statsEx = e.target.value; rerender(); }
});

// ---------- boot ----------
const params = new URLSearchParams(location.search);
if (params.has('demo') && !state.profile) store.seedDemo();
render();
if (params.has('autostart') && state.profile) startWorkout(currentPlan());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
