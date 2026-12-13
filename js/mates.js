// Mates: accountability, friendly competition, and the "tell me I can't" effect.
import * as cloud from './cloud.js';
import { state } from './store.js';
import { badge, ymd } from './engine.js';
import { esc, act, lbl, pill, toast, buzz, fmtDate } from './ui.js';

const M = { data: null, loading: false, error: null, view: 'board', form: {}, pendingCode: new URLSearchParams(location.search).get('code') };
const refresh = () => window.dispatchEvent(new Event('spotter:rerender'));
const REACTS = ['🔥', '💪', '👏', '😤'];
const METRIC = { workouts: 'most workouts', xp: 'most XP', sets: 'most sets' };

export async function loadMatesData(force = false) {
  if (!cloud.signedIn() || M.loading) return;
  if (!force && M.data && Date.now() - M.data.loadedAt < 30000) return;
  M.loading = true; M.error = null; refresh();
  try { M.data = await cloud.loadMates(); } catch (e) { M.error = e.message; }
  M.loading = false; refresh();
}
cloud.onAuth(() => { M.data = null; if (cloud.signedIn()) loadMatesData(true); });

const name = (id) => (id === M.data?.id ? 'You' : M.data?.profiles.find((p) => p.id === id)?.display_name || 'A mate');
const mates = () => {
  const d = M.data; if (!d) return [];
  const ids = d.friendships.filter((f) => f.status === 'accepted').map((f) => (f.requester === d.id ? f.addressee : f.requester));
  return d.profiles.filter((p) => ids.includes(p.id) && !p.pendingOnly);
};
const ago = (t) => {
  const s = (Date.now() - new Date(t)) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};

function score(c, uid) {
  const from = new Date(`${c.starts_on}T00:00`), to = new Date(`${c.ends_on}T23:59:59`);
  const ws = (M.data?.feed || []).filter((a) => a.kind === 'workout' && a.user_id === uid && new Date(a.created_at) >= from && new Date(a.created_at) <= to);
  if (c.metric === 'workouts') return ws.length;
  return ws.reduce((t, a) => t + (+a.payload?.[c.metric] || 0), 0);
}

// ---------- signed-out ----------
function authHTML() {
  const f = M.form, mode = f.mode || 'signup';
  return `<div class="card center"><div style="font-size:56px">👥</div><div class="t2 mt">Train with your mates</div>
    <div class="sec sm mt">Lock in sessions together, see each other's streaks, react to workouts, and challenge each other head-to-head. Your account also backs up all your progress.</div></div>
    <div class="card"><div class="seg mb"><button class="${mode === 'signup' ? 'on' : ''}" ${act('m-mode', 'signup')}>Create account</button><button class="${mode === 'login' ? 'on' : ''}" ${act('m-mode', 'login')}>Log in</button></div>
      ${mode === 'signup' ? `<input class="field mb" data-mform="name" placeholder="Name your mates will see" value="${esc(f.name ?? state.profile?.name ?? '')}" autocomplete="nickname">` : ''}
      <input class="field mb" data-mform="email" type="email" placeholder="Email" value="${esc(f.email || '')}" autocomplete="email" inputmode="email">
      <input class="field mb" data-mform="pass" type="password" placeholder="Password (6+ characters)" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}">
      ${M.error ? `<div class="hotc sm mb">${esc(M.error)}</div>` : ''}${M.notice ? `<div class="b2c sm mb">${esc(M.notice)}</div>` : ''}
      <button class="btn" ${act('m-auth')} ${M.loading ? 'disabled' : ''}>${M.loading ? 'One sec…' : mode === 'signup' ? 'Create account' : 'Log in'}</button>
      <div class="sec xs mt">Your workouts stay private. Only mates you accept can see your name, streak, level and workout summaries.</div></div>`;
}

// ---------- signed-in ----------
export function matesHTML() {
  if (!cloud.signedIn()) return `<main class="screen"><div class="t1" style="margin:4px 0 12px">Mates</div>${authHTML()}</main>`;
  if (!M.data) { loadMatesData(); return `<main class="screen"><div class="t1" style="margin:4px 0 12px">Mates</div><div class="card center sec">${M.error ? `Couldn't load: ${esc(M.error)} <button class="link" ${act('m-reload')}>Retry</button>` : 'Loading your crew…'}</div></main>`; }
  const d = M.data, myP = d.profiles.find((p) => p.id === d.id);
  const incoming = d.friendships.filter((f) => f.status === 'pending' && f.addressee === d.id);
  const outgoing = d.friendships.filter((f) => f.status === 'pending' && f.requester === d.id);
  const views = [['board', '🏆 Board'], ['feed', '📣 Feed'], ['sessions', '🔒 Plans'], ['vs', '⚔️ VS']];
  const pendingCh = d.challenges.filter((c) => c.status === 'pending' && c.opponent === d.id).length;
  const invites = d.members.filter((m) => m.user_id === d.id && m.status === 'invited').length;
  return `<main class="screen"><div class="row between" style="margin:4px 0 12px"><div class="t1">Mates</div><button class="link" ${act('m-reload')}>${M.loading ? '…' : '↻ Refresh'}</button></div>
    ${incoming.map((f) => `<div class="card row between outline"><div><div class="t3">${esc(name(f.requester))}</div><div class="sec xs">wants to be your gym mate</div></div><div class="row"><button class="pill pl" ${act('m-accept', f.id)}>Accept</button><button class="pill ph" ${act('m-remove', f.id)}>✕</button></div></div>`).join('')}
    <div class="card"><div class="row between"><div><div class="lbl">Your mate code</div><div class="t1 brand mono" style="letter-spacing:3px;margin-top:4px">${esc(myP?.friend_code || '------')}</div></div>
      <button class="soft" style="width:auto;padding:10px 14px" ${act('m-share')}>📤 Invite</button></div>
      <div class="row mt" style="gap:8px"><input class="field" data-mform="code" placeholder="Add a mate's code" value="${esc(M.form.code ?? M.pendingCode ?? '')}" style="text-transform:uppercase;letter-spacing:2px;font-family:ui-monospace,monospace" maxlength="6" autocapitalize="characters">
      <button class="btn" style="width:auto;padding:14px 18px;font-size:16px" ${act('m-add')}>Add</button></div>
      ${outgoing.length ? `<div class="sec xs mt">Waiting on: ${outgoing.map((f) => esc(name(f.addressee))).join(', ')}</div>` : ''}</div>
    <div class="seg mb">${views.map(([k, l]) => `<button class="${M.view === k ? 'on' : ''}" ${act('m-view', k)}>${l}${(k === 'vs' && pendingCh) || (k === 'sessions' && invites) ? ' •' : ''}</button>`).join('')}</div>
    ${{ board: boardHTML, feed: feedHTML, sessions: sessionsHTML, vs: vsHTML }[M.view]()}
    <div class="card row between mt2"><div class="sm"><div class="b">Signed in as ${esc(cloud.me()?.email || '')}</div><div class="sec xs">${syncLine()}</div></div><button class="link sec" ${act('m-signout')}>Sign out</button></div></main>`;
}

const syncLine = () => {
  const s = cloud.syncStatus;
  return s.state === 'saved' ? `☁️ Backed up ${new Date(s.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : s.state === 'saving' ? '☁️ Backing up…' : s.state === 'offline' ? '⚠️ Offline. Will back up when you reconnect.' : '☁️ Backup on';
};

function boardHTML() {
  const d = M.data, all = [d.profiles.find((p) => p.id === d.id), ...mates()].filter(Boolean);
  if (all.length < 2) return `<div class="card center"><div style="font-size:44px">🫂</div><div class="t3 mt">No mates yet</div><div class="sec sm mt">Tap <b>Invite</b> and send your code to a mate. Once they add it, you'll see each other here.</div></div>`;
  const wk = all.map((p) => ({ ...p, wxp: p.week_key === d.profiles.find((x) => x.id === d.id)?.week_key ? p.week_xp : 0, ww: p.week_key === d.profiles.find((x) => x.id === d.id)?.week_key ? p.week_workouts : 0 }))
    .sort((a, b) => b.wxp - a.wxp || b.streak - a.streak);
  const myRank = wk.findIndex((p) => p.id === d.id);
  const spite = myRank > 0 ? `${esc(wk[myRank - 1].display_name)} is ${wk[myRank - 1].wxp - wk[myRank].wxp + 1} XP ahead of you. That's one workout. Just saying. 😤`
    : wk.length > 1 ? `You're top of the board. ${esc(wk[1].display_name)} is ${wk[0].wxp - wk[1].wxp} XP behind and probably plotting. 👀` : '';
  return `<div class="card"><div class="row between">${lbl('This week')}<span class="sec xs">Resets Monday</span></div>
    ${wk.map((p, i) => `<div class="row mt" style="gap:10px"><div class="num" style="${i ? 'background:var(--card2);color:#fff' : ''}">${i === 0 ? '👑' : i + 1}</div>
      <div class="grow"><div class="t3">${esc(p.id === d.id ? 'You' : p.display_name)}</div><div class="sec xs">LVL ${p.level} · 🔥 ${p.streak} · ${p.ww} workouts</div></div>
      <div class="brand b mono">${p.wxp} XP</div></div>`).join('')}</div>
    ${spite ? `<div class="card sm">${spite}</div>` : ''}
    <div class="card">${lbl('All-time')}${wk.slice().sort((a, b) => b.xp - a.xp).map((p) => `<div class="row between sm mt"><span>${esc(p.id === d.id ? 'You' : p.display_name)}</span><span class="sec mono">${p.workouts_total} workouts · ${p.xp} XP</span></div>`).join('')}</div>
    <div class="col"><button class="soft" ${act('m-view', 'vs')}>⚔️ Challenge a mate</button><button class="soft" ${act('m-view', 'sessions')}>🔒 Lock in a session</button></div>`;
}

function feedText(a) {
  const p = a.payload || {}, who = `<b>${esc(name(a.user_id))}</b>`;
  switch (a.kind) {
    case 'workout': return `${who} smashed <b>${esc(p.title)}</b>: ${p.sets} sets in ${p.minutes} min${p.prs ? `, ${p.prs} PR${p.prs > 1 ? 's' : ''} 🏆` : ''} ${p.location === 'home' ? '🏠' : '🏋️'}`;
    case 'pr': return `${who} set a PR: ${esc(p.text)} 🏆`;
    case 'level': return `${who} hit <b>Level ${p.level}</b> ⬆️`;
    case 'streak': return `${who} is on a <b>${p.streak}-session streak</b> 🔥`;
    case 'badge': { const b = badge(p.id); return `${who} earned ${b ? `${b.emoji} <b>${esc(b.name)}</b>` : 'a badge'}`; }
    case 'session': return `${who} showed up for <b>${esc(p.title)}</b> as promised ✅`;
    case 'joined': return `${who} joined Spotter 👋`;
    case 'challenge': return `${who} accepted a challenge. Game on ⚔️`;
    default: return `${who} did something awesome`;
  }
}
function feedHTML() {
  const d = M.data;
  if (!d.feed.length) return '<div class="card sec center">Nothing yet. Finish a workout and it shows up here for your mates.</div>';
  return d.feed.slice(0, 40).map((a) => {
    const rs = d.reactions.filter((r) => r.activity_id === a.id), mine = rs.find((r) => r.user_id === d.id)?.emoji;
    return `<div class="card"><div class="sm">${feedText(a)}</div><div class="row between mt"><span class="sec xs">${ago(a.created_at)}</span>
      <div class="row" style="gap:6px">${REACTS.map((e) => { const n = rs.filter((r) => r.emoji === e).length; return `<button class="pill ${mine === e ? 'pl' : ''}" style="${mine === e ? '' : 'background:var(--card2)'}" ${act('m-react', `${a.id}|${e}`)}>${e}${n ? ` ${n}` : ''}</button>`; }).join('')}</div></div></div>`;
  }).join('');
}

function sessionsHTML() {
  const d = M.data, f = M.form;
  const list = d.sessions.map((s) => {
    const mem = d.members.filter((m) => m.session_id === s.id), my = mem.find((m) => m.user_id === d.id);
    return `<div class="card"><div class="row between"><div class="t3">${esc(s.title)}</div>${pill(s.mode === 'together' ? '🤝 Together' : '📍 Apart, same time', s.mode === 'together' ? 'pl' : 'pb')}</div>
      <div class="sec sm mt">${fmtDate(s.starts_at, { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${s.place ? ` · ${esc(s.place)}` : ''}</div>
      <div class="row wrap mt" style="gap:6px">${mem.map((m) => pill(`${{ in: '✅', out: '❌', invited: '⏳', done: '🏁' }[m.status]} ${name(m.user_id)}`, m.status === 'done' ? 'pg' : m.status === 'in' ? 'pl' : m.status === 'out' ? 'ph' : 'pb')).join('')}</div>
      ${my && my.status !== 'done' ? `<div class="row mt" style="gap:8px"><button class="soft" ${act('m-sess', `${s.id}|in`)}>${my.status === 'in' ? '✅ Locked in' : "I'm in"}</button><button class="soft" ${act('m-sess', `${s.id}|out`)}>Can't make it</button></div>` : ''}
      ${s.creator === d.id ? `<button class="link sec mt" style="display:block" ${act('m-sess-del', s.id)}>Cancel session</button>` : ''}</div>`;
  }).join('');
  const ms = mates();
  return `<div class="card"><div class="t3">🔒 Lock in a session</div><div class="sec xs mt">A promise to a mate is way harder to skip than a promise to yourself. Finishing a workout that day checks you in automatically.</div>
    ${ms.length ? `<input class="field mt" data-mform="sTitle" placeholder="e.g. Leg day" value="${esc(f.sTitle || '')}">
      <input class="field mt" type="datetime-local" data-mform="sWhen" value="${esc(f.sWhen || defaultWhen())}">
      <div class="seg mt">${[['together', '🤝 Same gym'], ['apart', '📍 Apart, same time']].map(([k, l]) => `<button class="${(f.sMode || 'together') === k ? 'on' : ''}" ${act('m-form', `sMode|${k}`)}>${l}</button>`).join('')}</div>
      ${(f.sMode || 'together') === 'together' ? `<input class="field mt" data-mform="sPlace" placeholder="Where? e.g. Camp gym" value="${esc(f.sPlace || '')}">` : ''}
      <div class="lbl mt">Invite</div>${ms.map((m) => `<button class="choice${(f.sInvite || []).includes(m.id) ? ' on' : ''}" ${act('m-invite', m.id)}><span>${esc(m.display_name)}</span><span class="dot"></span></button>`).join('')}
      <button class="btn mt" ${act('m-sess-new')}>Lock it in 🔒</button>` : '<div class="sec sm mt">Add a mate first, then you can lock in sessions together.</div>'}</div>
    ${list || '<div class="sec sm center">No upcoming sessions.</div>'}`;
}
function defaultWhen() { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(17, 30, 0, 0); return `${ymd(d)}T17:30`; }

function vsHTML() {
  const d = M.data, f = M.form, ms = mates();
  const cards = d.challenges.filter((c) => c.status !== 'declined').map((c) => {
    const other = c.challenger === d.id ? c.opponent : c.challenger;
    if (c.status === 'pending') {
      return c.opponent === d.id
        ? `<div class="card outline"><div class="t3">⚔️ ${esc(name(c.challenger))} challenged you</div><div class="sm mt">${esc(METRIC[c.metric])} in 7 days.</div>${c.trash_talk ? `<div class="hotc sm mt">“${esc(c.trash_talk)}”</div>` : ''}
           <div class="row mt" style="gap:8px"><button class="btn" ${act('m-ch', `${c.id}|active`)}>Accept. Game on 😤</button><button class="soft" style="width:auto" ${act('m-ch', `${c.id}|declined`)}>Decline</button></div></div>`
        : `<div class="card"><div class="t3">⏳ Waiting for ${esc(name(c.opponent))}</div><div class="sec sm mt">${esc(METRIC[c.metric])}, 7 days</div></div>`;
    }
    const a = score(c, d.id), b = score(c, other), daysLeft = Math.ceil((new Date(`${c.ends_on}T23:59:59`) - Date.now()) / 86400e3);
    const over = daysLeft < 0 || c.status === 'finished';
    const line = over ? (a > b ? 'You WON. Screenshot it. 🏆' : a < b ? `${esc(name(other))} won this one. Rematch? 😤` : 'Dead heat. Rematch?')
      : a > b ? `You're ahead. Don't get comfy. ${esc(name(other))} is coming. 👀` : a < b ? `You're behind by ${b - a}. They think you can't catch up. Prove them wrong. 😤` : 'Neck and neck. Next workout takes the lead.';
    return `<div class="card"><div class="row between"><div class="t3">⚔️ You vs ${esc(name(other))}</div>${pill(over ? 'Finished' : `${daysLeft}d left`, over ? 'pg' : 'ph')}</div>
      <div class="sec xs">${esc(METRIC[c.metric])}</div>
      <div class="row mt" style="gap:10px"><div class="grow center"><div class="t1 brand">${a}</div><div class="sec xs">You</div></div><div class="sec t2">vs</div><div class="grow center"><div class="t1">${b}</div><div class="sec xs">${esc(name(other))}</div></div></div>
      ${c.trash_talk ? `<div class="sec xs mt center">“${esc(c.trash_talk)}”</div>` : ''}<div class="sm mt center b">${line}</div></div>`;
  }).join('');
  return `<div class="card"><div class="t3">⚔️ Start a challenge</div>
    ${ms.length ? `<div class="lbl mt">Opponent</div>${ms.map((m) => `<button class="choice${f.cOpp === m.id ? ' on' : ''}" ${act('m-form', `cOpp|${m.id}`)}><span>${esc(m.display_name)}</span><span class="dot"></span></button>`).join('')}
      <div class="lbl mt">Who gets the…</div><div class="seg mt">${Object.entries(METRIC).map(([k, l]) => `<button class="${(f.cMetric || 'workouts') === k ? 'on' : ''}" ${act('m-form', `cMetric|${k}`)}>${l.replace('most ', 'Most ')}</button>`).join('')}</div>
      <input class="field mt" data-mform="cTalk" maxlength="140" placeholder="Trash talk (optional) 😏" value="${esc(f.cTalk || '')}">
      <button class="btn mt" ${act('m-ch-new')}>Send challenge (7 days)</button>` : '<div class="sec sm mt">Add a mate first.</div>'}</div>${cards}`;
}

// ---------- Today screen cards ----------
export function todayMatesHTML() {
  if (!cloud.signedIn() || !M.data) { if (cloud.signedIn()) loadMatesData(); return ''; }
  const d = M.data, out = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
  for (const s of d.sessions.filter((x) => new Date(x.starts_at) >= today && new Date(x.starts_at) < tomorrow)) {
    const others = d.members.filter((m) => m.session_id === s.id && m.user_id !== d.id && m.status !== 'out').map((m) => name(m.user_id));
    const mine = d.members.find((m) => m.session_id === s.id && m.user_id === d.id);
    out.push(`<button class="card row outline" style="width:100%;text-align:left;gap:12px" ${act('tab', 2)}><div class="emoji">🔒</div><div class="grow"><div class="t3">${mine?.status === 'done' ? 'Checked in ✅' : `Locked in${others.length ? ` with ${esc(others.join(', '))}` : ''}`}</div>
      <div class="sec sm">${esc(s.title)} · ${new Date(s.starts_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}${s.place ? ` · ${esc(s.place)}` : ''}. Don't leave them hanging.</div></div></button>`);
  }
  for (const c of d.challenges.filter((x) => x.status === 'active' && new Date(`${x.ends_on}T23:59:59`) >= Date.now()).slice(0, 2)) {
    const other = c.challenger === d.id ? c.opponent : c.challenger, a = score(c, d.id), b = score(c, other);
    out.push(`<button class="card row" style="width:100%;text-align:left;gap:12px" ${act('m-goto', 'vs')}><div class="emoji">⚔️</div><div class="grow"><div class="t3">You ${a} – ${b} ${esc(name(other))}</div>
      <div class="sec sm">${a < b ? `Behind by ${b - a}. They're counting on you giving up. 😤` : a > b ? 'In front. Keep the boot on. 👢' : 'All square. Today breaks the tie.'}</div></div></button>`);
  }
  const pend = d.friendships.filter((f) => f.status === 'pending' && f.addressee === d.id).length + d.challenges.filter((c) => c.status === 'pending' && c.opponent === d.id).length;
  if (pend) out.push(`<button class="card row" style="width:100%;text-align:left;gap:12px" ${act('tab', 2)}><div class="emoji">📬</div><div class="grow t3">${pend} thing${pend > 1 ? 's' : ''} waiting for you in Mates</div><span class="sec">›</span></button>`);
  return out.join('');
}

// ---------- actions ----------
const wrap = (fn) => async (arg) => {
  try { await fn(arg); } catch (e) { toast(e.message.slice(0, 80)); }
};
export const MATE_ACTIONS = {
  'm-mode': (m) => { M.form.mode = m; M.error = null; M.notice = null; refresh(); },
  'm-auth': async () => {
    const f = M.form, mode = f.mode || 'signup';
    const email = (f.email || '').trim(), pw = document.querySelector('[data-mform="pass"]')?.value || '';
    const nm = (f.name ?? state.profile?.name ?? '').trim();
    if (!email || pw.length < 6 || (mode === 'signup' && !nm)) { M.error = 'Fill in every field (password 6+ characters).'; return refresh(); }
    M.loading = true; M.error = null; M.notice = null; refresh();
    try {
      if (mode === 'signup') {
        const r = await cloud.signUp(email, pw, nm);
        if (!r.confirmed) { M.form.mode = 'login'; M.notice = `Almost there: check ${email} for a confirmation link, tap it, then come back and log in here.`; }
        else toast('Account created ☁️ Backup is on.');
      } else { await cloud.signIn(email, pw); toast('Welcome back ☁️'); }
    } catch (e) { M.error = e.message; }
    M.loading = false; refresh();
    window.dispatchEvent(new Event('spotter:refresh'));
  },
  'm-signout': wrap(async () => { await cloud.signOut(); M.data = null; refresh(); }),
  'm-reload': () => loadMatesData(true),
  'm-view': (v) => { M.view = v; buzz(5); refresh(); },
  'm-goto': (v) => { M.view = v; window.dispatchEvent(new CustomEvent('spotter:tab', { detail: 2 })); },
  'm-form': (a) => { const [k, v] = a.split('|'); M.form[k] = v; refresh(); },
  'm-invite': (id) => { const s = M.form.sInvite || (M.form.sInvite = []); const i = s.indexOf(id); i >= 0 ? s.splice(i, 1) : s.push(id); refresh(); },
  'm-share': async () => {
    const code = M.data?.profiles.find((p) => p.id === M.data.id)?.friend_code;
    const url = `${location.origin}${location.pathname}?code=${code}`;
    const text = `Train with me on Spotter 💪 My mate code is ${code}. Open: ${url}`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Invite copied. Paste it to a mate!'); } }
    catch { toast(`Your code: ${code}`); }
  },
  'm-add': wrap(async () => {
    const code = (M.form.code ?? M.pendingCode ?? '').trim().toUpperCase();
    if (code.length !== 6) return toast('Codes are 6 characters');
    const p = await cloud.findByCode(code);
    if (!p) return toast("No one has that code. Double-check it?");
    if (M.data.friendships.some((f) => f.requester === p.id || f.addressee === p.id)) return toast(`You and ${p.display_name} are already connected`);
    await cloud.addMate(p.id);
    M.form.code = ''; M.pendingCode = null;
    toast(`Request sent to ${p.display_name} 🤝`);
    await loadMatesData(true);
  }),
  'm-accept': wrap(async (id) => { await cloud.acceptMate(id); toast('New gym mate 🤝'); await loadMatesData(true); }),
  'm-remove': wrap(async (id) => { await cloud.removeMate(id); await loadMatesData(true); }),
  'm-react': wrap(async (a) => {
    const [id, e] = a.split('|');
    const mine = M.data.reactions.find((r) => r.activity_id === +id && r.user_id === M.data.id);
    await cloud.react(+id, e, mine?.emoji);
    buzz(10);
    M.data.reactions = M.data.reactions.filter((r) => !(r.activity_id === +id && r.user_id === M.data.id));
    if (mine?.emoji !== e) M.data.reactions.push({ activity_id: +id, user_id: M.data.id, emoji: e });
    refresh();
  }),
  'm-sess-new': wrap(async () => {
    const f = M.form;
    if (!(f.sInvite || []).length) return toast('Pick at least one mate to invite');
    const when = new Date(f.sWhen || defaultWhen());
    if (Number.isNaN(when.getTime())) return toast('Pick a date and time');
    await cloud.createSession({ title: (f.sTitle || 'Gym session').trim(), startsAt: when.toISOString(), mode: f.sMode || 'together', place: (f.sPlace || '').trim(), invite: f.sInvite });
    M.form = { mode: M.form.mode };
    toast('Locked in 🔒');
    await loadMatesData(true);
  }),
  'm-sess': wrap(async (a) => { const [id, s] = a.split('|'); await cloud.setSessionStatus(id, s); await loadMatesData(true); }),
  'm-sess-del': wrap(async (id) => { await cloud.deleteSession(id); await loadMatesData(true); }),
  'm-ch-new': wrap(async () => {
    const f = M.form;
    if (!f.cOpp) return toast('Pick an opponent');
    await cloud.createChallenge(f.cOpp, f.cMetric || 'workouts', (f.cTalk || '').trim());
    M.form = { mode: M.form.mode };
    toast('Challenge sent ⚔️');
    await loadMatesData(true);
  }),
  'm-ch': wrap(async (a) => {
    const [id, s] = a.split('|');
    if (s === 'active') {
      const today = new Date(), end = new Date(); end.setDate(end.getDate() + 7);
      await cloud.rest(`challenges?id=eq.${id}`, { method: 'PATCH', body: { status: 'active', starts_on: ymd(today), ends_on: ymd(end) } });
      cloud.postActivity('challenge', {}).catch(() => {});
      toast('Game on 😤');
    } else await cloud.setChallengeStatus(id, s);
    await loadMatesData(true);
  }),
};

export function bindMateInput(t) {
  if (!t.dataset.mform) return false;
  if (t.dataset.mform === 'pass') return true; // never kept in memory; read straight from the box on submit
  M.form[t.dataset.mform] = t.value;
  if (t.dataset.mform === 'code') M.form.code = t.value.toUpperCase();
  return true;
}
