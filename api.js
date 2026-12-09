// Шар даних. Дві реалізації з однаковим набором функцій:
//  - supabaseApi: справжня база з входом за паролем;
//  - demoApi: демо без входу (?demo=krys або ?demo=krysolda), дані лежать у цьому браузері.
import { CONFIG } from './config.js?v=5';

const demoRole = new URLSearchParams(location.search).get('demo');
export const isDemo = demoRole === 'krys' || demoRole === 'krysolda';

export function createApi() {
  return isDemo ? demoApi(demoRole) : supabaseApi();
}

const nowIso = () => new Date().toISOString();

async function supabaseApi() {
  const { createClient } = await import('./vendor/supabase.js');
  const sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
  const ok = (r) => {
    if (r.error) throw r.error;
    return r.data;
  };
  let uid = null;
  const all = async (table, order) => {
    let q = sb.from(table).select('*');
    if (order) q = q.order(order);
    return ok(await q);
  };
  return {
    async user() {
      const { data } = await sb.auth.getSession();
      const u = data.session ? data.session.user : null;
      uid = u ? u.id : null;
      return u ? { id: u.id } : null;
    },
    async signIn(email, password) {
      const r = await sb.auth.signInWithPassword({ email, password });
      if (r.error) throw r.error;
      uid = r.data.user.id;
    },
    async signOut() {
      await sb.auth.signOut();
      uid = null;
    },
    async claimRole(role) {
      ok(await sb.rpc('claim_role', { p_role: role }));
    },
    async loadAll() {
      const [profiles, ideas, items, evenings, choices, ratings, hunts, gifts, wishes, claims, rewards] = await Promise.all([
        all('profiles'),
        all('ideas', 'created_at'),
        all('day_items', 'created_at'),
        all('evenings', 'day'),
        all('evening_choices'),
        all('evening_ratings'),
        all('hunts', 'id'),
        all('hunt_gifts'),
        all('wishes', 'created_at'),
        all('wish_claims'),
        all('rewards', 'threshold'),
      ]);
      return { uid, profiles, ideas, items, evenings, choices, ratings, hunts, gifts, wishes, claims, rewards };
    },
    async addIdea(title) {
      ok(await sb.from('ideas').insert({ title }));
    },
    async deleteIdea(id) {
      ok(await sb.from('ideas').delete().eq('id', id));
    },
    async addItem(day, title) {
      ok(await sb.from('day_items').insert({ day, title }));
    },
    async toggleItem(id, done) {
      ok(await sb.from('day_items').update({ done, done_at: done ? nowIso() : null }).eq('id', id));
    },
    async deleteItem(id) {
      ok(await sb.from('day_items').delete().eq('id', id));
    },
    async ensureEvening(day, film_by, dinner_by) {
      ok(await sb.from('evenings').upsert({ day, film_by, dinner_by }, { onConflict: 'day', ignoreDuplicates: true }));
    },
    async saveChoice(day, kind, value) {
      ok(await sb.from('evening_choices').upsert({ day, kind, value }, { onConflict: 'day,kind' }));
      ok(await sb.from('evenings').update({ [kind + '_set']: true }).eq('day', day));
    },
    async reveal(day) {
      ok(await sb.from('evenings').update({ revealed: true }).eq('day', day));
    },
    async finishEvening(day) {
      ok(await sb.from('evenings').update({ finished: true, finished_at: nowIso() }).eq('day', day));
    },
    async setEveningPhoto(day, photo_path) {
      ok(await sb.from('evenings').update({ photo_path }).eq('day', day));
    },
    async rate(day, patch) {
      ok(await sb.from('evening_ratings').upsert({ day, user_id: uid, ...patch }, { onConflict: 'day,user_id' }));
    },
    async startHunt(id, day) {
      ok(await sb.from('hunts').insert({ id, day }));
    },
    async setHuntState(id, state) {
      ok(await sb.from('hunts').update({ state, done_at: state === 'done' ? nowIso() : null }).eq('id', id));
    },
    async cancelHunt(id) {
      ok(await sb.from('hunts').delete().eq('id', id));
    },
    async saveGift(hunt_id, patch) {
      ok(await sb.from('hunt_gifts').upsert({ hunt_id, receiver: uid, ...patch }, { onConflict: 'hunt_id,receiver' }));
    },
    async addWish(title, url) {
      ok(await sb.from('wishes').insert({ title, url: url || null }));
    },
    async deleteWish(id) {
      ok(await sb.from('wishes').delete().eq('id', id));
    },
    async claimWish(id) {
      ok(await sb.from('wish_claims').insert({ wish_id: id }));
    },
    async unclaimWish(id) {
      ok(await sb.from('wish_claims').delete().eq('wish_id', id));
    },
    async saveReward(threshold, title) {
      ok(await sb.from('rewards').upsert({ threshold, title }, { onConflict: 'threshold' }));
    },
    async uploadPhoto(blob, name) {
      const path = `${name}-${Date.now()}.jpg`;
      ok(await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }));
      return path;
    },
    async photoUrls(paths) {
      if (!paths.length) return {};
      const rows = ok(await sb.storage.from('photos').createSignedUrls(paths, 3600));
      const map = {};
      rows.forEach((r) => {
        if (r.signedUrl) map[r.path] = r.signedUrl;
      });
      return map;
    },
    async resetSeason(paths) {
      ok(await sb.rpc('reset_season'));
      // фото прибираємо після записів; якщо не вийшло, записи вже очищено, а файли просто залишаться в сховищі
      if (paths && paths.length) await sb.storage.from('photos').remove(paths);
    },
    async removePhotos(paths) {
      if (paths.length) await sb.storage.from('photos').remove(paths);
    },
    onSignedOut(cb) {
      sb.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') cb();
      });
    },
    subscribe(cb) {
      sb.channel('all').on('postgres_changes', { event: '*', schema: 'public' }, cb).subscribe();
    },
  };
}

function demoApi(role) {
  const KEY = 'nash-sezon-demo';
  const ids = { krys: 'u-krys', krysolda: 'u-krysolda' };
  const uid = ids[role];
  const empty = () => ({ ideas: [], items: [], evenings: [], choices: [], ratings: [], hunts: [], gifts: [], wishes: [], claims: [], rewards: [], photos: {} });
  const load = () => {
    try {
      return Object.assign(empty(), JSON.parse(localStorage.getItem(KEY) || '{}'));
    } catch (e) {
      return empty();
    }
  };
  const mut = async (fn) => {
    const d = load();
    fn(d);
    localStorage.setItem(KEY, JSON.stringify(d));
  };
  const rid = () => 'id-' + Math.random().toString(36).slice(2, 10);
  const P = CONFIG.points;
  const total = (d) =>
    d.items.filter((i) => i.done).length * P.item + d.evenings.filter((e) => e.finished).length * P.evening + d.hunts.filter((h) => h.state === 'done').length * P.hunt;
  const upsert = (list, match, row) => {
    const found = list.find(match);
    if (found) Object.assign(found, row);
    else list.push(row);
  };
  return {
    async user() {
      return { id: uid };
    },
    async signIn() {},
    async signOut() {},
    async claimRole() {},
    async loadAll() {
      const d = load();
      const t = total(d);
      const revealed = (day) => (d.evenings.find((e) => e.day === day) || {}).revealed;
      return {
        uid,
        profiles: [
          { id: ids.krys, role: 'krys' },
          { id: ids.krysolda, role: 'krysolda' },
        ],
        ideas: d.ideas,
        items: d.items,
        evenings: d.evenings.slice().sort((a, b) => (a.day < b.day ? -1 : 1)),
        choices: d.choices.filter((c) => c.chooser === uid || revealed(c.day)),
        ratings: d.ratings,
        hunts: d.hunts.slice().sort((a, b) => a.id - b.id),
        gifts: d.gifts,
        wishes: d.wishes,
        claims: d.claims.filter((c) => c.claimed_by === uid),
        rewards: d.rewards.filter((r) => r.set_by === uid || t >= r.threshold).sort((a, b) => a.threshold - b.threshold),
      };
    },
    addIdea: (title) => mut((d) => d.ideas.push({ id: rid(), title, created_by: uid, created_at: nowIso() })),
    deleteIdea: (id) => mut((d) => (d.ideas = d.ideas.filter((x) => x.id !== id))),
    addItem: (day, title) => mut((d) => d.items.push({ id: rid(), day, title, done: false, done_at: null, created_by: uid, created_at: nowIso() })),
    toggleItem: (id, done) => mut((d) => Object.assign(d.items.find((x) => x.id === id) || {}, { done, done_at: done ? nowIso() : null })),
    deleteItem: (id) => mut((d) => (d.items = d.items.filter((x) => x.id !== id))),
    ensureEvening: (day, film_by, dinner_by) =>
      mut((d) => {
        if (!d.evenings.find((e) => e.day === day)) d.evenings.push({ day, film_by, dinner_by, film_set: false, dinner_set: false, revealed: false, finished: false, photo_path: null, created_at: nowIso() });
      }),
    saveChoice: (day, kind, value) =>
      mut((d) => {
        upsert(d.choices, (c) => c.day === day && c.kind === kind, { day, kind, value, chooser: uid });
        Object.assign(d.evenings.find((e) => e.day === day) || {}, { [kind + '_set']: true });
      }),
    reveal: (day) => mut((d) => Object.assign(d.evenings.find((e) => e.day === day) || {}, { revealed: true })),
    finishEvening: (day) => mut((d) => Object.assign(d.evenings.find((e) => e.day === day) || {}, { finished: true, finished_at: nowIso() })),
    setEveningPhoto: (day, photo_path) => mut((d) => Object.assign(d.evenings.find((e) => e.day === day) || {}, { photo_path })),
    rate: (day, patch) => mut((d) => upsert(d.ratings, (r) => r.day === day && r.user_id === uid, { day, user_id: uid, ...patch })),
    startHunt: (id, day) => mut((d) => d.hunts.push({ id, day, state: 'hidden', created_at: nowIso(), done_at: null })),
    setHuntState: (id, state) => mut((d) => Object.assign(d.hunts.find((h) => h.id === id) || {}, { state, done_at: state === 'done' ? nowIso() : null })),
    cancelHunt: (id) =>
      mut((d) => {
        d.hunts = d.hunts.filter((h) => h.id !== id);
        d.gifts = d.gifts.filter((g) => g.hunt_id !== id);
      }),
    saveGift: (hunt_id, patch) => mut((d) => upsert(d.gifts, (g) => g.hunt_id === hunt_id && g.receiver === uid, { hunt_id, receiver: uid, ...patch })),
    addWish: (title, url) => mut((d) => d.wishes.push({ id: rid(), owner: uid, title, url: url || null, created_at: nowIso() })),
    deleteWish: (id) =>
      mut((d) => {
        d.wishes = d.wishes.filter((w) => w.id !== id);
        d.claims = d.claims.filter((c) => c.wish_id !== id);
      }),
    claimWish: (id) => mut((d) => d.claims.push({ wish_id: id, claimed_by: uid })),
    unclaimWish: (id) => mut((d) => (d.claims = d.claims.filter((c) => !(c.wish_id === id && c.claimed_by === uid)))),
    saveReward: (threshold, title) => mut((d) => upsert(d.rewards, (r) => r.threshold === threshold, { threshold, title, set_by: uid })),
    async uploadPhoto(blob, name) {
      const path = `${name}-${Date.now()}.jpg`;
      const url = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = rej;
        fr.readAsDataURL(blob);
      });
      await mut((d) => (d.photos[path] = url));
      return path;
    },
    async photoUrls(paths) {
      const d = load();
      const map = {};
      paths.forEach((p) => {
        if (d.photos[p]) map[p] = d.photos[p];
      });
      return map;
    },
    resetSeason: () =>
      mut((d) => {
        d.items = [];
        d.evenings = [];
        d.choices = [];
        d.ratings = [];
        d.hunts = [];
        d.gifts = [];
        d.photos = {};
      }),
    removePhotos: (paths) => mut((d) => paths.forEach((p) => delete d.photos[p])),
    onSignedOut() {},
    subscribe(cb) {
      window.addEventListener('storage', (e) => {
        if (e.key === KEY) cb();
      });
    },
  };
}
