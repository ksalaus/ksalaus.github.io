// App state, persistence and the "finish workout" reward logic.
import { BY_ID } from './exercises.js';
import { lowMotivation, funFacts } from './content.js';
import {
  Engine, startOfDay, daysBetween, sameDay, rosterPhase, isTrainingDay, streakInfo, missedSinceLast, detectPRs,
  XP, level, logSets, logVolume, isWeighted, addDays, habitDay, weekKey,
} from './engine.js';

const KEY = 'spotter.v1';
const listeners = new Set();

export const defaultProfile = () => ({
  name: '', goal: 'muscle', usesFIFO: true, daysOn: 8, daysOff: 6, rosterStart: startOfDay(new Date()).toISOString(),
  sessionsPerSwing: 5, sessionsPerBreak: 3, sessionMinutes: 45, reminderHour: 17, remindersOn: true,
  whyReasons: [], whyNote: '', planCue: 'Straight after my shift', backupPlan: 'Do Quick 7 instead of skipping',
  gymTreat: '', gymNerves: 3, confidenceFeatures: true, bodyweightKg: null, startedAt: new Date().toISOString(),
});

const empty = () => ({
  version: 1, profile: null, logs: [], bodyLogs: [], xp: 0, badges: {}, swaps: {}, painFlags: [], guidesRead: [],
  claimedQuests: [], locationOverride: null, seenConfidenceKit: false, updatedAt: new Date().toISOString(),
});

export let state = load();

function load() {
  const params = new URLSearchParams(location.search);
  if (params.has('reset')) localStorage.removeItem(KEY);
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.version === 1) return { ...empty(), ...s };
  } catch { /* fall through */ }
  return empty();
}

export function save() {
  state.updatedAt = new Date().toISOString();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or private mode */ }
  listeners.forEach((f) => f(state));
}
export const subscribe = (f) => listeners.add(f);
export function replaceState(s) { state = { ...empty(), ...s }; save(); }

// ---------- derived ----------
export const logsSorted = () => [...state.logs].sort((a, b) => new Date(b.date) - new Date(a.date));
export const engine = () => new Engine(state);
export const confidenceOn = () => state.profile?.confidenceFeatures !== false;
export function todayLocation() {
  const o = state.locationOverride;
  if (o && sameDay(o.date, new Date())) return o.location;
  return rosterPhase(state.profile, new Date()).location;
}
export const trainedToday = () => state.logs.some((l) => sameDay(l.date, new Date()));
export const trainingDayToday = () => isTrainingDay(state.profile, new Date());
export const streak = () => streakInfo(state.logs, state.profile);
export const comebackAvailable = () => !trainedToday() && missedSinceLast(state.logs, state.profile);
export const habit = () => habitDay(state.logs);
export const totalVolume = () => state.logs.reduce((a, l) => a + logVolume(l), 0);
export const totalPRs = () => state.logs.reduce((a, l) => a + (l.prs?.length || 0), 0);

export function coachMessage() {
  const p = state.profile;
  const logs = logsSorted();
  if (trainedToday()) return "Done for today ✅ Eat some protein, drink water, sleep well. That's when the muscle gets built.";
  if (!logs.length) {
    if (todayLocation() === 'gym') {
      return confidenceOn()
        ? "First gym visit = Recon Mission. 3 seated machines, ~25 min, light weights. Read the 2-minute Gym Game Plan first and you'll walk in knowing more than most."
        : 'First gym session is ready: three machines, light weights. I\'ll walk you through every step.';
    }
    return "Your first session is ready. I'll walk you through every single step. You can't get this wrong.";
  }
  const days = daysBetween(logs[0].date, new Date());
  if (days >= 7) return `It's been ${days} days. That's OK, seriously. Today's session is lighter, and coming back earns a +${XP.comeback} XP comeback bonus. 💛`;
  if (comebackAvailable() && trainingDayToday()) return `Missed one? No drama. The rule is: never miss twice. Today's session is worth +${XP.comeback} bonus XP. 🔁`;
  if (!trainingDayToday()) return 'Rest day. Muscles grow when you recover. A walk is a great bonus. 🚶';
  const ph = rosterPhase(p, new Date());
  if (p.usesFIFO && ph.kind === 'swing' && ph.day === 1) return 'New swing = fresh start. 🆕 Whatever happened last hitch is behind you. Let\'s set the tone today.';
  if (p.usesFIFO && ph.kind === 'home' && ph.day <= 2) return 'Welcome home! Bodyweight sessions keep your gains while you\'re off. 🏠';
  if (new Date().getDay() === 1) return 'New week, clean slate. 🆕 Fresh starts are the easiest time to build momentum.';
  const s = streak().streak;
  const cue = p.planCue.toLowerCase();
  if (p.gymTreat && todayLocation() === 'gym') return `${s ? `${s}-session streak 🔥 ` : ''}Your plan: ${cue} → gym. And ${p.gymTreat} is waiting for you there. 🎧`;
  return s ? `${s}-session streak 🔥 Your plan: ${cue} → train. Don't let it go cold.` : `Today's session is ready. Your plan: ${cue}. Tap start and I'll handle the thinking.`;
}
export const lowMotivationLine = () => lowMotivation[new Date().getDate() % lowMotivation.length];

// ---------- mutations ----------
export function completeOnboarding(p) {
  state.profile = { ...p, startedAt: new Date().toISOString() };
  save();
}
export function updateProfile(p) { state.profile = { ...state.profile, ...p }; save(); }
export function overrideLocation(loc) { state.locationOverride = { location: loc, date: new Date().toISOString() }; save(); }
export function flagPain(id) { if (!state.painFlags.includes(id)) state.painFlags.push(id); save(); }
export function clearPain(id) { state.painFlags = state.painFlags.filter((x) => x !== id); save(); }
export function markGuideRead(id) {
  if (state.guidesRead.includes(id)) return;
  state.guidesRead.push(id);
  if (state.guidesRead.length >= 10 && !state.badges.learner) state.badges.learner = new Date().toISOString();
  save();
}
export function addBodyWeight(w) { state.bodyLogs.push({ date: new Date().toISOString(), weightKg: w }); state.profile.bodyweightKg = w; save(); }
export function claimQuest(q) {
  const k = `${weekKey()}-${q.id}`;
  if (state.claimedQuests.includes(k)) return;
  state.claimedQuests.push(k);
  state.xp += q.xp;
  save();
}
export function resetAll() { localStorage.removeItem(KEY); state = empty(); save(); }

export function finishWorkout(plan, exerciseLogs, durationSeconds, moodBefore, moodAfter) {
  const history = logsSorted();
  const levelBefore = level(state.xp);
  const comeback = history.length > 0 && missedSinceLast(history, state.profile);
  const log = {
    id: crypto.randomUUID(), date: new Date().toISOString(), title: plan.title, location: plan.location,
    exercises: exerciseLogs.filter((e) => e.sets.length), durationSeconds, wasMini: plan.isMini, moodBefore, moodAfter, prs: [], xpEarned: 0,
  };
  log.prs = detectPRs(log, history);
  let xp = logSets(log) * XP.set + log.prs.length * XP.pr + (plan.isMini ? XP.mini : XP.workout);
  if (comeback) xp += XP.comeback;
  log.xpEarned = xp;
  state.xp += xp;
  state.logs.push(log);

  // Bodyweight level-ups: top of the range on every set, two sessions running.
  const unlocks = [];
  const eng = engine();
  for (const e of log.exercises) {
    const def = BY_ID[e.exerciseId];
    if (!def || isWeighted(def) || !def.harderId) continue;
    const hi = def.repHigh;
    const now = e.sets.length >= 2 && e.sets.every((s) => s.reps >= hi);
    const prev = eng.lastLog(def.id, 1);
    if (now && prev && prev.sets.every((s) => s.reps >= hi) && !state.swaps[def.id]) {
      state.swaps[def.id] = def.harderId;
      unlocks.push({ from: def.name, to: BY_ID[def.harderId].name });
    }
  }
  const newBadges = evaluateBadges(log, unlocks.length > 0);
  save();
  return { log, newBadges, unlocks, levelBefore, levelAfter: level(state.xp), streak: streak().streak,
    funFact: funFacts[Math.floor(Math.random() * funFacts.length)], comeback };
}

function evaluateBadges(latest, unlocked) {
  const all = state.logs, n = all.length, earned = [];
  const check = (id, cond) => { if (cond && !state.badges[id]) earned.push(id); };
  check('first', n >= 1); check('w5', n >= 5); check('w10', n >= 10); check('w25', n >= 25); check('w50', n >= 50); check('w100', n >= 100);
  check('pr1', totalPRs() >= 1); check('pr10', totalPRs() >= 10);
  const s = streak().streak;
  check('streak3', s >= 3); check('streak7', s >= 7); check('streak15', s >= 15);
  check('mini', latest.wasMini);
  check('home', all.filter((l) => l.location === 'home').length >= 5);
  check('gym', all.filter((l) => l.location === 'gym').length >= 5);
  check('levelup', unlocked);
  check('vol1t', totalVolume() >= 1000); check('vol10t', totalVolume() >= 10000);
  check('early', new Date(latest.date).getHours() < 7);
  for (const id of earned) state.badges[id] = new Date().toISOString();
  return earned;
}

// ---------- demo data (open the app with ?demo to preview it filled in) ----------
export function seedDemo() {
  const p = defaultProfile();
  p.name = 'Alex';
  p.rosterStart = addDays(new Date(), -24).toISOString();
  p.startedAt = addDays(new Date(), -24).toISOString();
  p.bodyweightKg = 82;
  p.gymTreat = 'my true-crime podcast';
  p.whyReasons = ['Feel confident in my body'];
  state = { ...empty(), profile: p };
  for (let off = 24; off >= 1; off--) {
    const day = addDays(new Date(), -off);
    if (!isTrainingDay(p, day)) continue;
    const loc = rosterPhase(p, day).location;
    const plan = engine().plan(loc, day);
    const exs = plan.exercises.map((pe) => ({ exerciseId: pe.exerciseId, sets: Array.from({ length: pe.sets }, (_, i) => ({
      reps: Math.min(pe.repHigh, i === pe.sets - 1 ? Math.max(pe.repLow, pe.targetReps - 1) : pe.targetReps + (pe.isCalibration ? 2 : 0)),
      weight: pe.targetWeight, effort: i === 0 ? 'easy' : 'good' })) }));
    const d = new Date(day); d.setHours(17, 30);
    const log = { id: crypto.randomUUID(), date: d.toISOString(), title: plan.title, location: loc, exercises: exs,
      durationSeconds: 45 * 60, wasMini: false, moodBefore: 2, moodAfter: 4, prs: [], xpEarned: 0 };
    log.prs = detectPRs(log, logsSorted());
    log.xpEarned = logSets(log) * 10 + 100 + log.prs.length * 50;
    state.xp += log.xpEarned;
    state.logs.push(log);
  }
  for (let i = 0; i < 5; i++) state.bodyLogs.push({ date: addDays(new Date(), -24 + i * 5).toISOString(), weightKg: 82 + i * 0.3 });
  state.badges = { first: p.startedAt, w5: p.startedAt, pr1: p.startedAt, streak3: p.startedAt };
  save();
}
