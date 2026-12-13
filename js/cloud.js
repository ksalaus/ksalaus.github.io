// Tiny Supabase client (auth + REST) with no library, so the app loads fast and works offline.
// The publishable key is meant to be public: every table is protected by row-level security.
import { state, subscribe, replaceState, streak, logsSorted } from './store.js';
import { level, logSets, weekKey } from './engine.js';

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY as KEY } from './config.js';
export { SUPABASE_URL };
const AUTH_KEY = 'spotter.auth';

let session = null;
try { session = JSON.parse(localStorage.getItem(AUTH_KEY)); } catch { session = null; }
const listeners = new Set();
export const onAuth = (f) => listeners.add(f);
const emit = () => listeners.forEach((f) => f(session));

export const signedIn = () => !!session?.access_token;
export const me = () => session?.user || null;
export const myId = () => session?.user?.id || null;
export let syncStatus = { state: 'idle', at: null, error: null };

function saveSession(s) {
  session = s && s.access_token ? { ...s, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600) } : null;
  try { session ? localStorage.setItem(AUTH_KEY, JSON.stringify(session)) : localStorage.removeItem(AUTH_KEY); } catch { /* private mode */ }
  emit();
}

const OFFLINE = "Can't reach Spotter's server right now. Check your internet and try again. (Accounts don't work inside the preview page, only at Spotter's own web address.)";
async function net(url, opts) {
  try { return await fetch(url, opts); } catch { throw new Error(OFFLINE); }
}

async function authCall(path, body, token) {
  const r = await net(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(friendlyAuthError(data.msg || data.error_description || data.message || data.error || `Error ${r.status}`));
  return data;
}

function friendlyAuthError(m) {
  if (/invalid login/i.test(m)) return "That email and password don't match. Try again?";
  if (/not confirmed/i.test(m)) return 'Check your email and tap the confirmation link first, then log in here.';
  if (/already registered|already exists/i.test(m)) return 'That email already has an account. Log in instead.';
  if (/password.*(6|characters|short|weak)/i.test(m)) return 'Password needs at least 6 characters.';
  if (/rate limit/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  return m;
}

export async function signUp(email, password, name) {
  const d = await authCall('signup', { email, password, data: { display_name: name } });
  if (d.access_token) { saveSession(d); await afterLogin(); return { confirmed: true }; }
  return { confirmed: false }; // email confirmation required
}
export async function signIn(email, password) {
  const d = await authCall('token?grant_type=password', { email, password });
  saveSession(d);
  await afterLogin();
}
export async function signOut() {
  try { if (session) await authCall('logout', {}, session.access_token); } catch { /* already gone */ }
  saveSession(null);
}

let refreshing = null;
async function token() {
  if (!session) throw new Error('Not signed in');
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  refreshing = refreshing || authCall('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
    .then((d) => saveSession(d))
    .catch((e) => { if (/invalid|not found|revoked/i.test(e.message)) saveSession(null); throw e; })
    .finally(() => { refreshing = null; });
  await refreshing;
  return session.access_token;
}

/** PostgREST call. path like 'profiles?select=*'. */
export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const t = await token();
  const r = await net(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 204) return null;
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || `Request failed (${r.status})`);
  return data;
}
export const rpc = (fn, args) => rest(`rpc/${fn}`, { method: 'POST', body: args });

// ---------- backup & sync ----------
function weekStats() {
  const wk = weekKey();
  const week = state.logs.filter((l) => weekKey(new Date(l.date)) === wk);
  return { week_key: wk, week_workouts: week.length, week_xp: week.reduce((a, l) => a + (l.xpEarned || 0), 0), week_sets: week.reduce((a, l) => a + logSets(l), 0) };
}

export async function pushProfile() {
  if (!signedIn() || !state.profile) return;
  const last = logsSorted()[0];
  await rest(`profiles?id=eq.${myId()}`, { method: 'PATCH', body: {
    display_name: (state.profile.name || 'Spotter').slice(0, 40), level: level(state.xp), xp: state.xp, streak: streak().streak,
    workouts_total: state.logs.length, last_workout_at: last ? last.date : null, updated_at: new Date().toISOString(), ...weekStats() } });
}

let pushTimer = null, dirty = false;
export async function pushState() {
  if (!signedIn() || !state.profile) return;
  syncStatus = { state: 'saving', at: syncStatus.at, error: null };
  try {
    await rest('user_state?on_conflict=user_id', { method: 'POST', prefer: 'resolution=merge-duplicates',
      body: { user_id: myId(), data: state, updated_at: state.updatedAt } });
    await pushProfile();
    dirty = false;
    syncStatus = { state: 'saved', at: new Date().toISOString(), error: null };
  } catch (e) {
    dirty = true;
    syncStatus = { state: 'offline', at: syncStatus.at, error: e.message };
  }
}
const schedulePush = () => { if (!signedIn()) return; dirty = true; clearTimeout(pushTimer); pushTimer = setTimeout(pushState, 1500); };
subscribe(schedulePush);
window.addEventListener('online', () => { if (dirty) pushState(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && dirty) pushState(); });

/** After login: keep whichever copy is newer, so switching phones or reinstalling loses nothing. */
export async function afterLogin() {
  const rows = await rest(`user_state?user_id=eq.${myId()}&select=data,updated_at`);
  const remote = rows?.[0]?.data;
  const localHas = !!state.profile && state.logs.length > 0;
  if (remote && remote.profile && (!localHas || new Date(remote.updatedAt || 0) > new Date(state.updatedAt || 0))) {
    replaceState(remote);
  } else if (state.profile) {
    await pushState();
    if (!remote) postActivity('joined', { name: state.profile.name }).catch(() => {});
  }
}

// ---------- social ----------
export async function postActivity(kind, payload) {
  if (!signedIn()) return;
  await rest('activity', { method: 'POST', body: { user_id: myId(), kind, payload } });
}

/** Called after every finished workout: feed posts, session check-ins. Never blocks the celebration. */
export async function afterWorkout(result) {
  if (!signedIn()) return;
  const l = result.log;
  try {
    await pushState();
    await postActivity('workout', { title: l.title, sets: logSets(l), minutes: Math.round(l.durationSeconds / 60), xp: l.xpEarned,
      location: l.location, prs: l.prs.length, mini: l.wasMini, streak: result.streak });
    for (const pr of l.prs.slice(0, 3)) await postActivity('pr', { text: pr });
    if (result.levelAfter > result.levelBefore) await postActivity('level', { level: result.levelAfter });
    if ([3, 7, 15, 30, 50, 100].includes(result.streak)) await postActivity('streak', { streak: result.streak });
    for (const b of result.newBadges.slice(0, 3)) await postActivity('badge', { id: b });
    // check in to any locked-in session today
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    const mine = await rest(`session_members?user_id=eq.${myId()}&status=neq.done&select=session_id,sessions(starts_at,title)`);
    for (const m of mine || []) {
      const t = new Date(m.sessions?.starts_at);
      if (t >= start && t < end) {
        await rest(`session_members?session_id=eq.${m.session_id}&user_id=eq.${myId()}`, { method: 'PATCH', body: { status: 'done', done_at: new Date().toISOString() } });
        await postActivity('session', { title: m.sessions.title, done: true });
      }
    }
  } catch { /* offline: backup retries on its own; feed posts are best-effort */ }
}

// ---------- mates data ----------
export async function loadMates() {
  const id = myId();
  const [profiles, friendships, sessions, members, challenges] = await Promise.all([
    rest('profiles?select=*'),
    rest('friendships?select=*'),
    rest(`sessions?select=*&starts_at=gte.${new Date(Date.now() - 12 * 3600e3).toISOString()}&order=starts_at.asc`),
    rest('session_members?select=*'),
    rest('challenges?select=*&order=created_at.desc&limit=20'),
  ]);
  const requesters = friendships.some((f) => f.status === 'pending' && f.addressee === id) ? await rpc('pending_requesters', {}) : [];
  for (const r of requesters || []) if (!profiles.some((p) => p.id === r.id)) profiles.push({ ...r, pendingOnly: true });
  const sinceChallenges = challenges.filter((c) => c.status === 'active' || c.status === 'finished').map((c) => c.starts_on).sort()[0];
  const feedSince = new Date(Date.now() - 14 * 86400e3).toISOString();
  const since = sinceChallenges && sinceChallenges < feedSince.slice(0, 10) ? `${sinceChallenges}T00:00:00Z` : feedSince;
  const feed = await rest(`activity?select=*&created_at=gte.${since}&order=created_at.desc&limit=200`);
  const reactions = feed.length ? await rest(`reactions?select=*&activity_id=in.(${feed.slice(0, 60).map((a) => a.id).join(',')})`) : [];
  return { id, profiles, friendships, sessions, members, challenges, feed, reactions, loadedAt: Date.now() };
}

export const findByCode = async (code) => (await rpc('find_by_code', { code }))?.[0] || null;
export const addMate = (otherId) => rest('friendships', { method: 'POST', body: { requester: myId(), addressee: otherId } });
export const acceptMate = (fid) => rest(`friendships?id=eq.${fid}`, { method: 'PATCH', body: { status: 'accepted' } });
export const removeMate = (fid) => rest(`friendships?id=eq.${fid}`, { method: 'DELETE' });
export async function react(activityId, emoji, existing) {
  if (existing === emoji) return rest(`reactions?activity_id=eq.${activityId}&user_id=eq.${myId()}`, { method: 'DELETE' });
  return rest('reactions?on_conflict=activity_id,user_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { activity_id: activityId, user_id: myId(), emoji } });
}
export async function createSession({ title, startsAt, mode, place, invite }) {
  const [s] = await rest('sessions', { method: 'POST', prefer: 'return=representation', body: { creator: myId(), title, starts_at: startsAt, mode, place: place || null } });
  await rest('session_members', { method: 'POST', body: [{ session_id: s.id, user_id: myId(), status: 'in' }, ...invite.map((u) => ({ session_id: s.id, user_id: u, status: 'invited' }))] });
  return s;
}
export const setSessionStatus = (sid, status) => rest(`session_members?session_id=eq.${sid}&user_id=eq.${myId()}`, { method: 'PATCH', body: { status } });
export const deleteSession = (sid) => rest(`sessions?id=eq.${sid}`, { method: 'DELETE' });
export const createChallenge = (opponent, metric, trashTalk) => rest('challenges', { method: 'POST', body: { challenger: myId(), opponent, metric, trash_talk: trashTalk || null } });
export const setChallengeStatus = (cid, status) => rest(`challenges?id=eq.${cid}`, { method: 'PATCH', body: { status } });
export const updateName = (name) => rest(`profiles?id=eq.${myId()}`, { method: 'PATCH', body: { display_name: name.slice(0, 40) } });

// Refresh profile stats on open (streaks change with the calendar).
if (signedIn()) setTimeout(() => pushState(), 2000);
