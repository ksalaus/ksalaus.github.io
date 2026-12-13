// The "personal trainer brain": roster, planning, progressive overload, rewards.
import { BY_ID, WARMUP, RECON_STEPS } from './exercises.js';
import { BADGES, TITLES } from './content.js';

// ---------- helpers ----------
export const DAY = 86400000;
export const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return startOfDay(x); };
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
export const ymd = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();
export const kg = (w) => (Number.isInteger(w) ? `${w} kg` : `${w.toFixed(1)} kg`);
export const dur = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const ex = (id) => BY_ID[id];
export const isWeighted = (e) => e.starterWeight != null;
export const worksAtHome = (e) => e.equipment.every((q) => q === 'bodyweight' || q === 'household');
export const available = (e, loc) => (loc === 'gym' ? true : worksAtHome(e));
export const perHand = (e) => e.equipment.includes('dumbbell');
export const unit = (e) => (e.isTimed ? 'sec' : 'reps');
export const roundTo = (w, inc) => (inc > 0 ? Math.max(inc, Math.round(w / inc) * inc) : w);

export const PATTERN_EMOJI = {
  squat: '🦵', hinge: '🍑', lunge: '🚶', horizontalPush: '💪', verticalPush: '🙌', horizontalPull: '🚣',
  verticalPull: '🧗', legCurl: '🦵', legExtension: '🦵', calves: '🦶', lateralRaise: '🦅', rearDelt: '🎯',
  biceps: '💪', triceps: '💪', core: '🧱', backExtension: '🦸',
};
export const emojiFor = (e) => PATTERN_EMOJI[e.pattern] || '🏋️';

// ---------- roster ----------
export function rosterPhase(profile, date) {
  if (!profile.usesFIFO) return { kind: 'home', day: 1, of: 7, location: profile.defaultLocation || 'home', label: 'This week' };
  const cycle = Math.max(1, profile.daysOn + profile.daysOff);
  let i = daysBetween(profile.rosterStart, date) % cycle;
  if (i < 0) i += cycle;
  if (i < profile.daysOn) return { kind: 'swing', day: i + 1, of: profile.daysOn, location: 'gym', label: `Swing day ${i + 1} of ${profile.daysOn}` };
  const d = i - profile.daysOn + 1;
  return { kind: 'home', day: d, of: profile.daysOff, location: 'home', label: `Home day ${d} of ${profile.daysOff}` };
}

export function spread(sessions, length) {
  const out = new Set();
  if (sessions <= 0 || length <= 0) return out;
  const n = Math.min(sessions, length);
  for (let k = 0; k < n; k++) out.add(Math.floor((k * length) / n));
  return out;
}

export function isTrainingDay(profile, date) {
  const p = rosterPhase(profile, date);
  if (!profile.usesFIFO) {
    const wd = (new Date(date).getDay() + 6) % 7; // Monday = 0
    return spread(profile.sessionsPerBreak, 7).has(wd);
  }
  if (p.kind === 'swing') return spread(profile.sessionsPerSwing, p.of).has(p.day - 1);
  // skip first day home (travel) when possible
  if (p.of <= 1) return p.day - 1 === 0;
  const days = [...spread(profile.sessionsPerBreak, p.of - 1)].map((x) => x + 1);
  return days.includes(p.day - 1);
}

export function upcoming(profile, n, from = new Date()) {
  return Array.from({ length: n }, (_, k) => {
    const d = addDays(from, k);
    return { date: d, phase: rosterPhase(profile, d), training: isTrainingDay(profile, d) };
  });
}

// ---------- templates ----------
const S = (candidates, isMain, why) => ({ candidates, isMain, why });
const GYM_UL = [
  { title: 'Upper Body A', slots: [
    S(['db_bench', 'machine_chest_press'], true, 'Main lift: chest, shoulders and triceps.'),
    S(['lat_pulldown'], false, 'Widens your back and balances out the pressing.'),
    S(['db_shoulder_press'], false, 'Builds strong, rounded shoulders.'),
    S(['cable_row', 'one_arm_db_row'], false, 'Thick back + better posture.'),
    S(['db_lateral_raise'], false, 'Wider shoulders.'),
    S(['db_curl'], false, 'Biceps.'),
    S(['triceps_pushdown'], false, 'Triceps: two-thirds of your arm size.')] },
  { title: 'Lower Body A', slots: [
    S(['goblet_squat', 'leg_press'], true, 'Main lift: the whole lower body.'),
    S(['db_rdl', 'hip_thrust_machine'], false, 'Back of the legs and butt.'),
    S(['leg_curl'], false, 'Hamstrings: protects your knees.'),
    S(['leg_extension'], false, 'Extra quad growth.'),
    S(['calf_raise_machine', 'single_calf_raise'], false, 'Calves.'),
    S(['plank', 'dead_bug'], false, 'Core strength for a safe back.')] },
  { title: 'Upper Body B', slots: [
    S(['incline_db_press', 'machine_chest_press'], true, 'Main lift: upper chest and shoulders.'),
    S(['one_arm_db_row', 'cable_row'], false, 'Back, one side at a time.'),
    S(['lat_pulldown'], false, 'Back width.'),
    S(['face_pull'], false, 'Healthy shoulders and posture.'),
    S(['db_lateral_raise'], false, 'Wider shoulders.'),
    S(['triceps_pushdown'], false, 'Triceps.'),
    S(['db_curl'], false, 'Biceps.')] },
  { title: 'Lower Body B', slots: [
    S(['leg_press', 'goblet_squat'], true, 'Main lift: legs, safely and heavy.'),
    S(['hip_thrust_machine', 'db_rdl'], false, 'Your butt: the engine of your body.'),
    S(['db_lunge', 'reverse_lunge'], false, 'One leg at a time for balance and strength.'),
    S(['leg_curl'], false, 'Hamstrings.'),
    S(['calf_raise_machine', 'single_calf_raise'], false, 'Calves.'),
    S(['dead_bug', 'side_plank'], false, 'Core.')] },
];
const GYM_FB = [
  { title: 'Full Body A', slots: [
    S(['goblet_squat', 'leg_press'], true, 'Main lift: legs.'),
    S(['db_bench', 'machine_chest_press'], true, 'Main push: chest.'),
    S(['lat_pulldown'], false, 'Back width.'),
    S(['db_rdl'], false, 'Back of legs and butt.'),
    S(['db_lateral_raise'], false, 'Shoulders.'),
    S(['plank'], false, 'Core.')] },
  { title: 'Full Body B', slots: [
    S(['leg_press', 'goblet_squat'], true, 'Main lift: legs.'),
    S(['incline_db_press', 'machine_chest_press'], true, 'Main push: upper chest.'),
    S(['cable_row', 'one_arm_db_row'], false, 'Back thickness.'),
    S(['hip_thrust_machine'], false, 'Butt.'),
    S(['face_pull'], false, 'Shoulder health.'),
    S(['dead_bug'], false, 'Core.')] },
];
const HOME = [
  { title: 'Home Full Body A', slots: [
    S(['bw_squat'], true, 'Legs: levels up as you get stronger.'),
    S(['incline_pushup'], true, 'Chest and arms: levels up to full push-ups.'),
    S(['backpack_row'], false, 'Back: most home workouts forget this!'),
    S(['glute_bridge'], false, 'Butt and lower-back protection.'),
    S(['chair_dip'], false, 'Triceps.'),
    S(['plank'], false, 'Core.'),
    S(['backpack_curl'], false, 'Biceps.')] },
  { title: 'Home Full Body B', slots: [
    S(['reverse_lunge'], true, 'Legs, one at a time.'),
    S(['pike_pushup', 'incline_pushup'], true, 'Shoulders without weights.'),
    S(['backpack_row'], false, 'Back.'),
    S(['single_leg_bridge', 'glute_bridge'], false, 'Butt and hamstrings.'),
    S(['prone_ytw'], false, 'Upper back and shoulder health.'),
    S(['single_calf_raise'], false, 'Calves.'),
    S(['dead_bug', 'side_plank'], false, 'Core.')] },
];
const ISOLATION = ['lateralRaise', 'biceps', 'triceps', 'calves', 'rearDelt', 'legCurl', 'legExtension'];

// ---------- the engine ----------
export class Engine {
  constructor(state) {
    this.profile = state.profile;
    this.logs = [...state.logs].sort((a, b) => new Date(b.date) - new Date(a.date)); // newest first
    this.swaps = state.swaps || {};
    this.pain = new Set(state.painFlags || []);
  }

  templates(loc) { return loc === 'gym' ? (this.profile.sessionsPerSwing >= 4 ? GYM_UL : GYM_FB) : HOME; }

  resolve(id) { let cur = id, n = 0; while (this.swaps[cur] && n++ < 10) cur = this.swaps[cur]; return cur; }

  lastLog(id, skip = 0) {
    let found = 0;
    for (const w of this.logs) {
      const e = w.exercises.find((x) => x.exerciseId === id && x.sets.length);
      if (e) { if (found === skip) return e; found++; }
    }
    return null;
  }

  get foundation() { return this.logs.filter((l) => !l.wasMini).length < 6; }
  get lowKey() {
    return this.profile.confidenceFeatures !== false && this.profile.gymNerves >= 3 && this.logs.filter((l) => l.location === 'gym').length < 12;
  }
  get daysSinceLast() { return this.logs.length ? daysBetween(this.logs[0].date, new Date()) : null; }
  get comeback() { return (this.daysSinceLast ?? 0) >= 7; }
  get miserable() {
    const m = this.logs.slice(0, 2).map((l) => l.moodAfter).filter((x) => x != null);
    return m.length === 2 && m.every((x) => x <= 2);
  }
  get neverGym() { return !this.logs.some((l) => l.location === 'gym'); }
  get deloadWeek() {
    const week = Math.floor(daysBetween(this.profile.startedAt, new Date()) / 7) + 1;
    return week % 6 === 0 && this.logs.length >= 10;
  }

  target(e) {
    const lo = e.repLow, hi = e.repHigh, u = unit(e);
    const last = this.lastLog(e.id);
    if (!last) {
      if (isWeighted(e)) return { reps: Math.min(hi, lo + 2), weight: e.starterWeight, calibration: true,
        note: `First time! Start with ${kg(e.starterWeight)}${perHand(e) ? ' per hand' : ''}. After each set tell me how it felt and I'll tune the weight live.` };
      const r = lo + Math.floor((hi - lo) / 3);
      return { reps: r, weight: null, calibration: true, note: `First time! Aim for ${r} ${u} with good form. Tell me how it felt and I'll adjust.` };
    }
    if (isWeighted(e)) {
      const weights = last.sets.map((s) => s.weight ?? 0);
      const top = Math.max(...weights, 0) || e.starterWeight;
      const topSets = last.sets.filter((s) => (s.weight ?? 0) >= top);
      const allTop = topSets.length && topSets.every((s) => s.reps >= hi);
      const hard = last.sets.filter((s) => s.effort === 'hard' || s.effort === 'failed').length;
      const failed = last.sets.filter((s) => s.reps < lo || s.effort === 'failed').length;
      const easyAll = last.sets.every((s) => s.effort === 'easy');
      if ((allTop && hard <= 1) || (easyAll && topSets.every((s) => s.reps >= lo))) {
        const nw = roundTo(top + e.increment, e.increment);
        return { reps: lo, weight: nw, calibration: false, note: `Last time you crushed it, so the weight goes UP to ${kg(nw)}. 📈 New challenge unlocked.` };
      }
      if (failed >= 2) {
        const nw = roundTo(top * 0.9, e.increment);
        return { reps: lo, weight: nw, calibration: false, note: `Last time was a grind. Dropping a little to ${kg(nw)} so you can own it with great form.` };
      }
      const minReps = Math.min(...topSets.map((s) => s.reps));
      const r = Math.min(hi, Math.max(lo, minReps + 1));
      return { reps: r, weight: top, calibration: false, note: `Same weight as last time. Goal: ${r} reps. Beat your old self by one rep. 🎯` };
    }
    const step = e.isTimed ? 5 : 1;
    const minReps = Math.min(...last.sets.map((s) => s.reps));
    const r = Math.min(hi, Math.max(lo, minReps + step));
    if (r >= hi && e.harderId) return { reps: hi, weight: null, calibration: false, note: `Hit ${hi} ${u} on every set and you'll unlock a harder version next time! 🔓` };
    return { reps: r, weight: null, calibration: false, note: `Last time: ${minReps} ${u}. Today's target: ${r}. Just a little more. 🎯` };
  }

  pick(slot, loc, used) {
    let cands = [...slot.candidates];
    if (loc === 'gym' && this.lowKey) {
      const m = (id) => { const e = ex(this.resolve(id)); return e && (e.equipment.includes('machine') || e.equipment.includes('cable')); };
      cands = cands.filter(m).concat(cands.filter((c) => !m(c)));
    }
    for (const c of cands) {
      const id = this.resolve(c);
      const e = ex(id);
      if (!e || !available(e, loc) || used.has(id)) continue;
      if (this.pain.has(id)) {
        const easier = e.easierId && ex(e.easierId);
        if (easier && !this.pain.has(easier.id) && available(easier, loc) && !used.has(easier.id)) return easier;
        continue;
      }
      return e;
    }
    return null;
  }

  plan(loc, date = new Date()) {
    if (loc === 'gym' && this.neverGym) return this.recon(date);
    const temps = this.templates(loc);
    const done = this.logs.filter((l) => l.location === loc && !l.wasMini).length;
    const t = temps[done % temps.length];
    const m = this.profile.sessionMinutes;
    let slots = m < 25 ? 3 : m < 40 ? 4 : m < 55 ? 6 : 7;
    if (this.foundation) slots = Math.min(slots, 4);
    if (this.miserable || this.comeback) slots = Math.max(3, slots - 1);
    const deload = this.deloadWeek || this.comeback;
    const used = new Set();
    const exercises = [];
    for (const slot of t.slots) {
      if (exercises.length >= slots) break;
      const e = this.pick(slot, loc, used);
      if (!e) continue;
      used.add(e.id);
      const tg = this.target(e);
      let sets = slot.isMain ? (m >= 55 ? 4 : 3) : (m >= 40 ? 3 : 2);
      if (this.foundation && !slot.isMain) sets = 2;
      if (deload) { sets = Math.max(2, sets - 1); if (tg.weight) tg.weight = roundTo(tg.weight * 0.9, e.increment); }
      const rest = e.pattern === 'core' ? 45 : slot.isMain ? (isWeighted(e) ? 120 : 90) : ISOLATION.includes(e.pattern) ? 60 : 90;
      exercises.push({ exerciseId: e.id, sets, targetReps: tg.reps, repLow: e.repLow, repHigh: e.repHigh,
        targetWeight: tg.weight, restSeconds: rest, isMain: slot.isMain, coachNote: `${slot.why} ${tg.note}`, isCalibration: tg.calibration });
    }
    let intro = loc === 'gym'
      ? `Gym day. ${exercises.length} exercises, one step at a time. I'll tell you exactly what to do.`
      : 'Home day, no gym needed. Grab a backpack with some books in it and a sturdy chair.';
    if (this.comeback) intro = 'Welcome back 💛 No guilt, no catching up. Today is lighter on purpose so it feels good. Showing up is the whole win.';
    else if (deload) intro = 'Deload week 🛌 Lighter on purpose so your body can catch up and grow. Trust the process.';
    else if (this.foundation) intro += ' Foundation phase: short and comfortable on purpose. Leave every set with 2–3 reps in the tank.';
    if (loc === 'gym' && this.lowKey) intro += ' Low-key mode is on: mostly machines, so you can stay in one spot and follow the picture on the machine.';
    return { id: crypto.randomUUID(), date: date.toISOString(), title: t.title, location: loc, exercises, isDeload: deload, isMini: false, coachIntro: intro };
  }

  recon(date) {
    const exs = ['leg_press', 'machine_chest_press', 'lat_pulldown'].map((id) => {
      const e = ex(id), tg = this.target(e);
      return { exerciseId: id, sets: 2, targetReps: tg.reps, repLow: e.repLow, repHigh: e.repHigh, targetWeight: tg.weight, restSeconds: 90,
        isMain: false, coachNote: `Recon mission: light weight, just learning the machine. ${tg.note}`, isCalibration: true };
    });
    const nervy = this.profile.confidenceFeatures !== false;
    return { id: crypto.randomUUID(), date: date.toISOString(), title: nervy ? 'Recon Mission 🛸' : 'Gym Intro', location: 'gym', exercises: exs, isDeload: false, isMini: false,
      isRecon: nervy,
      coachIntro: nervy
        ? 'First gym visit. The only goal: walk in, look around, try 3 machines that are seated and stay in one spot. About 25 minutes. You\'ll walk out having done the hardest part.'
        : 'First gym session: three machines, light weights, learning the ropes. About 25 minutes.' };
  }

  mini(loc) {
    const exs = [this.resolve('bw_squat'), this.resolve('incline_pushup'), 'plank'].map((id) => {
      const e = ex(id), tg = this.target(e);
      return { exerciseId: id, sets: 2, targetReps: tg.reps, repLow: e.repLow, repHigh: e.repHigh, targetWeight: null, restSeconds: 30,
        isMain: false, coachNote: 'Quick and easy. Just move.', isCalibration: tg.calibration };
    });
    return { id: crypto.randomUUID(), date: new Date().toISOString(), title: 'Quick 7 ⚡️', location: loc, exercises: exs, isDeload: false, isMini: true,
      coachIntro: 'Seven minutes. Three moves. No thinking required. Starting is the win.' };
  }

  alternatives(id, loc, exclude) {
    const e = ex(id);
    if (!e) return [];
    return Object.values(BY_ID).filter((o) => o.id !== id && !exclude.has(o.id) && available(o, loc) && !this.pain.has(o.id) &&
      (o.pattern === e.pattern || o.primary.some((m) => e.primary.includes(m))));
  }
}

export const warmupFor = (plan) => (plan.isMini ? [] : plan.isRecon ? RECON_STEPS : WARMUP[plan.location]);

export const estMinutes = (plan) => {
  const work = plan.exercises.reduce((a, p) => a + p.sets * (40 + p.restSeconds), 0);
  return Math.max(5, Math.round(work / 60) + (plan.isMini ? 0 : 6));
};

// ---------- gamification ----------
export const XP = { set: 10, workout: 100, pr: 50, mini: 40, comeback: 100 };
export const level = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
export const xpFor = (l) => (l - 1) * (l - 1) * 100;
export const title = (l) => TITLES[Math.min(TITLES.length - 1, Math.max(0, l - 1))];
export function levelProgress(xp) {
  const l = level(xp), base = xpFor(l), next = xpFor(l + 1);
  return { level: l, into: xp - base, needed: next - base, fraction: (xp - base) / (next - base) };
}
export const badge = (id) => BADGES.find((b) => b.id === id);

export const exVolume = (e) => e.sets.reduce((a, s) => a + s.reps * (s.weight || 0), 0);
export const exTop = (e) => { const w = e.sets.map((s) => s.weight).filter((x) => x != null); return w.length ? Math.max(...w) : null; };
export const exBestReps = (e) => Math.max(0, ...e.sets.map((s) => s.reps));
export const exE1 = (e) => Math.max(0, ...e.sets.filter((s) => s.weight != null).map((s) => s.weight * (1 + s.reps / 30)));
export const logSets = (l) => l.exercises.reduce((a, e) => a + e.sets.length, 0);
export const logVolume = (l) => l.exercises.reduce((a, e) => a + exVolume(e), 0);

export function detectPRs(log, history) {
  const prs = [];
  for (const e of log.exercises) {
    const def = ex(e.exerciseId);
    if (!def || !e.sets.length) continue;
    const prev = history.flatMap((h) => h.exercises).filter((x) => x.exerciseId === e.exerciseId);
    if (!prev.length) continue;
    if (isWeighted(def)) {
      const prevTop = Math.max(0, ...prev.map(exTop).filter((x) => x != null));
      const prevE1 = Math.max(0, ...prev.map(exE1));
      const top = exTop(e);
      if (top != null && top > prevTop) {
        const reps = Math.max(...e.sets.filter((s) => s.weight === top).map((s) => s.reps));
        prs.push(`${def.name}: heaviest ever, ${kg(top)} × ${reps}`);
      } else if (exE1(e) > prevE1 + 0.01) prs.push(`${def.name}: strongest set ever`);
    } else {
      const pb = Math.max(0, ...prev.map(exBestReps));
      if (exBestReps(e) > pb) prs.push(`${def.name}: ${exBestReps(e)} ${unit(def)}, new best`);
    }
  }
  return prs;
}

/** Streak that rest days never break; shields (1 per 5 workouts, max 3) absorb missed planned days. */
export function streakInfo(logs, profile, today = new Date()) {
  const trained = new Set(logs.map((l) => startOfDay(l.date).getTime()));
  let shields = Math.min(3, Math.floor(logs.length / 5)), count = 0;
  let day = startOfDay(today);
  if (trained.has(day.getTime())) count++;
  const start = startOfDay(profile.startedAt);
  for (let i = 0; i < 180; i++) {
    day = addDays(day, -1);
    if (day < start) break;
    if (trained.has(day.getTime())) count++;
    else if (isTrainingDay(profile, day)) { if (shields > 0) shields--; else break; }
  }
  return { streak: count, shieldsLeft: shields };
}

export function missedSinceLast(logs, profile, today = new Date()) {
  if (!logs.length) return false;
  const last = logs.reduce((a, b) => (new Date(a.date) > new Date(b.date) ? a : b));
  let d = startOfDay(last.date);
  const end = startOfDay(today);
  while (true) {
    d = addDays(d, 1);
    if (d >= end) return false;
    if (isTrainingDay(profile, d)) return true;
  }
}

export const habitDay = (logs) => (logs.length ? daysBetween(logs.reduce((a, b) => (new Date(a.date) < new Date(b.date) ? a : b)).date, new Date()) + 1 : 0);

// ---------- weekly side quests ----------
const sameWeek = (a, b) => {
  const mon = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
  return mon(a) === mon(b);
};
export const QUESTS = [
  { id: 'three', emoji: '3️⃣', title: 'Train 3 times this week', xp: 75, check: (w) => w.length >= 3 },
  { id: 'new', emoji: '🧭', title: "Try an exercise you've never done", xp: 60, check: (w, b) => {
    const old = new Set(b.flatMap((l) => l.exercises.map((e) => e.exerciseId)));
    return b.length > 0 && w.flatMap((l) => l.exercises.map((e) => e.exerciseId)).some((id) => !old.has(id)); } },
  { id: 'pr', emoji: '🏆', title: 'Set a personal record', xp: 75, check: (w) => w.some((l) => l.prs?.length) },
  { id: 'weigh', emoji: '⚖️', title: 'Log your body weight', xp: 30, check: (_w, _b, s) => s.bodyLogs.some((b) => sameWeek(b.date, new Date())) },
  { id: 'happy', emoji: '😄', title: 'Finish a workout feeling 🙂 or better', xp: 40, check: (w) => w.some((l) => (l.moodAfter || 0) >= 4) },
  { id: 'early', emoji: '🌅', title: 'Train before midday', xp: 50, check: (w) => w.some((l) => new Date(l.date).getHours() < 12) },
  { id: 'sets', emoji: '🧱', title: 'Log 30 sets this week', xp: 80, check: (w) => w.reduce((a, l) => a + logSets(l), 0) >= 30 },
  { id: 'b2b', emoji: '🔁', title: 'Train 2 days in a row', xp: 60, check: (w) => {
    const days = new Set(w.map((l) => startOfDay(l.date).getTime()));
    return [...days].some((d) => days.has(d + DAY) || days.has(addDays(new Date(d), 1).getTime())); } },
];
export function weekKey(d = new Date()) {
  const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return ymd(x);
}
export function questsThisWeek(d = new Date()) {
  const wk = Math.floor(startOfDay(d).getTime() / (7 * DAY));
  const n = QUESTS.length;
  return [QUESTS[wk % n], QUESTS[(wk + 3) % n], QUESTS[(wk + 5) % n]];
}
export function questStatus(state) {
  const now = new Date();
  const week = state.logs.filter((l) => sameWeek(l.date, now));
  const before = state.logs.filter((l) => !sameWeek(l.date, now) && new Date(l.date) < now);
  const key = weekKey();
  return questsThisWeek().map((q) => ({ q, done: q.check(week, before, state), claimed: state.claimedQuests.includes(`${key}-${q.id}`) }));
}
