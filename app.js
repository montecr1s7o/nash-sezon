import { CONFIG } from './config.js?v=5';
import { createApi, isDemo } from './api.js?v=5';
import { NORA, LIPA, dog } from './assets.js?v=5';

const $app = document.getElementById('app');
let api = null;
let D = null; // дані з бази
let me = null; // { id, role }
let partner = null;
let BAR = '#12352a';
const S = { stale: false, loadErr: false, urlAt: {}, note: '', route: 'today', sheet: null, wishTab: 'partner', finalIdx: 0, urls: {}, err: '', editChoice: false, editGift: null, confirmReset: false, authed: false, loginErr: '' };

/* ---------- дрібні помічники ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k) || '';
    } catch (e) {
      return '';
    }
  },
  set: (k, v) => {
    try {
      if (v) localStorage.setItem(k, v);
      else localStorage.removeItem(k);
    } catch (e) {}
  },
};
const testDay = () => ls.get('ns-test-day');
const today = () => testDay() || iso(new Date());
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 86400000);
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const fmt = (s) => {
  const d = parse(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const DAYS = diffDays(CONFIG.seasonEnd, CONFIG.seasonStart) + 1;
const dayNo = (s) => diffDays(s, CONFIG.seasonStart) + 1;
const phase = () => {
  const t = today();
  return t < CONFIG.seasonStart ? 'before' : t > CONFIG.seasonEnd ? 'after' : 'season';
};
const finalOpen = () => today() >= CONFIG.seasonEnd;
const addDays = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const inSeason = (day) => day >= CONFIG.seasonStart && day <= CONFIG.seasonEnd;
// Після півночі вечір ще належить учорашньому дню: до п’ятої ранку, доки вчорашній вечір не завершено.
function eveningDay() {
  const t = today();
  if (testDay() || new Date().getHours() >= 5) return t;
  const y = addDays(t, -1);
  if (!inSeason(y)) return t;
  const ev = D ? D.evenings.find((e) => e.day === y) : null;
  return ev && ev.finished ? t : y;
}
const P = CONFIG.points;
const TH = CONFIG.thresholds;
const MAXH = CONFIG.maxHunts;

const ICON = {
  today: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  hunt: '<rect x="3" y="9" width="18" height="4" rx="1"/><path d="M5 13v8h14v-8M12 9v12M12 9c-2-4-6-4-6-1.5S9 9 12 9zM12 9c2-4 6-4 6-1.5S15 9 12 9z"/>',
  tree: '<path d="M12 3l5 7h-3l4 6h-4l3 4H7l3-4H6l4-6H7zM12 20v2"/>',
  wish: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
};
const icon = (name, size = 22, sw = 1.7) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
const STAR = 'M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z';

/* ---------- похідні дані ---------- */
const pid = (role) => {
  const p = D.profiles.find((x) => x.role === role);
  return p ? p.id : null;
};
const roleOf = (id) => {
  const p = D.profiles.find((x) => x.id === id);
  return p ? p.role : null;
};
const nameOf = (id) => CONFIG.names[roleOf(id)] || 'Хтось';
const fem = (id) => roleOf(id) === 'krysolda';
const chose = (id) => (fem(id) ? 'обрала' : 'обрав');
const doneItems = () => D.items.filter((i) => i.done);
const finishedEvenings = () => D.evenings.filter((e) => e.finished);
const doneHunts = () => D.hunts.filter((h) => h.state === 'done');
const total = () => doneItems().length * P.item + finishedEvenings().length * P.evening + doneHunts().length * P.hunt;
const thingsDone = () => doneItems().length + finishedEvenings().length + doneHunts().length;
const choiceOf = (day, kind) => D.choices.find((c) => c.day === day && c.kind === kind) || null;
const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const ratingAvg = (day, kind) => avg(D.ratings.filter((r) => r.day === day && r[kind]).map((r) => r[kind]));
const mark = (x) => x.toFixed(1).replace('.0', '').replace('.', ',');
const photo = (path) => (path && S.urls[path] ? S.urls[path] : '');

function evInfo(day) {
  const ev = D.evenings.find((e) => e.day === day) || null;
  let filmBy;
  let dinnerBy;
  if (ev) {
    filmBy = ev.film_by;
    dinnerBy = ev.dinner_by;
  } else {
    const last = D.evenings.filter((e) => e.finished && e.day < day).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    const krys = pid('krys');
    const kra = pid('krysolda');
    filmBy = last ? last.dinner_by : krys;
    dinnerBy = filmBy === krys ? kra : krys;
  }
  const myKind = filmBy === me.id ? 'film' : 'dinner';
  const otherKind = myKind === 'film' ? 'dinner' : 'film';
  return {
    ev,
    filmBy,
    dinnerBy,
    myKind,
    otherKind,
    mine: choiceOf(day, myKind),
    film: choiceOf(day, 'film'),
    dinner: choiceOf(day, 'dinner'),
    otherSet: !!(ev && ev[otherKind + '_set']),
    mineSet: !!(ev && ev[myKind + '_set']),
    ready: !!(filmBy && dinnerBy),
  };
}
const KIND = {
  film: { title: 'Фільм', label: 'Назва фільму', pick: 'Обрати фільм', ph: 'Напиши назву' },
  dinner: { title: 'Вечеря', label: 'Що буде на вечерю', pick: 'Обрати вечерю', ph: 'Напиши страву' },
};

/* ---------- малюнки ---------- */
let SPOTS = null;
function spots() {
  if (SPOTS) return SPOTS;
  const layers = [
    [18, 72, 35],
    [50, 118, 50],
    [88, 180, 65],
  ];
  const hw = (y) => Math.max(0, ...layers.map(([a, b, h]) => (y >= a && y <= b ? (h * (y - a)) / (b - a) : 0)));
  const out = [];
  for (let y = 40; y <= 172; y += 12) {
    const w = hw(y) - 9;
    if (w < 4) continue;
    const n = Math.floor((2 * w) / 16) + 1;
    for (let i = 0; i < n; i++) out.push([Math.round(n === 1 ? 85 : 85 - w + (2 * w * i) / (n - 1)), y + (i % 2 ? 3 : -2)]);
  }
  SPOTS = out.map((p, i) => [p, (i * 7919 + 13) % 101]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  return SPOTS;
}
function treeSvg(count, width, full) {
  const sp = spots();
  const n = full ? sp.length : Math.min(count, sp.length);
  let o = '';
  sp.forEach(([x, y], i) => {
    if (i < n) o += `<circle cx="${x}" cy="${y}" r="5" fill="${i % 2 ? '#D8473F' : '#E3B95B'}"/>`;
    else if (i < n + 3) o += `<circle cx="${x}" cy="${y}" r="4.5" fill="none" stroke="#8FC4A8" stroke-width="1.3"/>`;
  });
  const lit = full || total() >= TH[TH.length - 1];
  return `<svg width="${width}" height="${Math.round((width * 200) / 170)}" viewBox="0 0 170 200" role="img" aria-label="Ялинка, прикрас: ${n}"><polygon points="85,18 120,72 50,72" fill="#2F7A57"/><polygon points="85,50 135,118 35,118" fill="#2F7A57"/><polygon points="85,88 150,180 20,180" fill="#2F7A57"/><rect x="76" y="180" width="18" height="16" fill="#6B3D22"/>${o}<polygon points="85,2 87.5,9 95,9 89,13.5 91,21 85,16.5 79,21 81,13.5 75,9 82.5,9" fill="${lit ? '#E3B95B' : 'none'}" stroke="#E3B95B" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
}
function garland() {
  const lit = Math.max(0, Math.min(DAYS, dayNo(today())));
  let c = '';
  for (let i = 0; i < DAYS; i++) {
    const x = 12 + (326 * i) / (DAYS - 1);
    const y = 12.5 + 2.5 * Math.sin((i / (DAYS - 1)) * Math.PI * 1.2 + 0.4);
    c += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${i < lit ? '#E3B95B' : '#2A5A48'}"/>`;
  }
  return `<svg class="garland" viewBox="0 0 350 24" role="img" aria-label="Гірлянда: засвічено ${lit} з ${DAYS}"><path d="M0 5Q87 18 175 8T350 5" fill="none" stroke="#3E6B58" stroke-width="1.5"/>${c}</svg>`;
}
const stars = (kind, value) =>
  `<div class="stars">${[1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<button class="star" data-act="rate" data-kind="${kind}" data-n="${n}" aria-label="Оцінка ${n} з 5" aria-pressed="${value >= n}"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR}" fill="${value >= n ? '#B3262B' : 'none'}" stroke="${value >= n ? '#B3262B' : '#5B6259'}" stroke-width="1.4" stroke-linejoin="round"/></svg></button>`
    )
    .join('')}</div>`;

/* ---------- спільні блоки ---------- */
function nav(active) {
  const tabs = [
    ['today', 'Сьогодні', 'today'],
    ['hunt', 'Полювання', 'hunt'],
    ['tree', 'Ялинка', 'tree'],
    ['wish', 'Вішліст', 'wish'],
  ];
  return `<nav class="nav" aria-label="Розділи">${tabs
    .map(([r, label, ic]) => `<a href="#${r}" class="tab${r === active ? ' on' : ''}"${r === active ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`)
    .join('')}</nav>`;
}
const backLink = (to, label) => `<a href="#${to}" class="back">${icon('back', 18, 2)}<span>${label}</span></a>`;
const dogLine = (inner, text) => `<div class="dogline">${dog(inner, 40, '')}<div>${esc(text)}</div></div>`;
function nextRewardText(tot) {
  const idx = TH.findIndex((t) => tot < t);
  if (idx < 0) return 'Усі нагороди відкрито';
  return `До ${['першої', 'другої', 'третьої'][idx] || 'наступної'} нагороди ще ${TH[idx] - tot}`;
}
function scoreBlock(tot) {
  const pct = Math.min(100, Math.round((tot / TH[TH.length - 1]) * 100));
  return `<div class="score">${treeSvg(thingsDone(), 76)}<div class="score-main">
    <div class="score-line"><span class="num">${tot}</span><span class="muted">балів разом</span></div>
    <div class="bar"><div style="width:${pct}%"></div></div>
    <div class="marks">${TH.map((t) => `<span>${t} · ${tot >= t ? 'є' : '?'}</span>`).join('')}</div>
    <div class="small">${nextRewardText(tot)}</div>
  </div></div>`;
}
const img = (path, alt, cls = 'thumb') => (photo(path) ? `<img class="${cls}" src="${esc(photo(path))}" alt="${esc(alt)}">` : '');
const fileBtn = (kind, id, label, cls) => `<label class="btn ${cls}">${icon('camera', 18)}<span>${label}</span><input type="file" accept="image/*" data-file="${kind}" data-id="${esc(id)}" hidden></label>`;

/* ---------- екран: Сьогодні ---------- */
function screenToday() {
  const t = today();
  const ph = phase();
  const tot = total();
  const kicker = ph === 'season' ? `${fmt(t)} · день ${dayNo(t)} з ${DAYS}` : ph === 'before' ? `${fmt(t)} · до сезону ${diffDays(CONFIG.seasonStart, t)} дн.` : `${fmt(t)} · сезон завершено`;
  let body = '';
  const ed = eveningDay();
  if (ph === 'before') body = beforeCard() + ideasCard();
  else if (ph === 'after') body = afterCard() + (inSeason(ed) ? eveningCard(ed) : '');
  else body = planCard(t) + (inSeason(ed) ? eveningCard(ed) : '');
  return `<div class="content">
    <header class="head">
      <div>
        <div class="kicker">${kicker}</div>
        <h1>Сьогодні</h1>
        <div class="muted">${CONFIG.names.krysolda} та ${CONFIG.names.krys}</div>
      </div>
      <div class="head-side">
        <div class="pair">${dog(NORA, 46, 'Нора')}${dog(LIPA, 46, 'Ліпа', 'overlap')}</div>
        <a href="#settings" class="iconbtn" aria-label="Налаштування">${icon('gear', 20)}</a>
      </div>
    </header>
    ${testDay() ? `<div class="banner">Тестова дата: ${fmt(t)}. Вимкнути можна в налаштуваннях.</div>` : ''}
    ${garland()}
    ${scoreBlock(tot)}
    ${body}
  </div>${nav('today')}${S.sheet === 'ideas' ? ideasSheet() : ''}`;
}
function beforeCard() {
  const n = diffDays(CONFIG.seasonStart, today());
  return `<section class="card dark center">
    <div class="hand gold big">${n}</div>
    <div class="strong">${plural(n, 'день', 'дні', 'днів')} до початку сезону</div>
    <div class="muted">Сезон триває з ${fmt(CONFIG.seasonStart)} до ${fmt(CONFIG.seasonEnd)}. Поки що можна наповнити банк ідей і вішліст.</div>
    ${dogLine(LIPA, 'Ліпа рахує дні й уже обрала місце на дивані')}
  </section>`;
}
function afterCard() {
  return `<section class="card dark center">
    <div class="hand gold mid">Сезон завершено</div>
    <div class="muted">Усе, що ви зробили разом, зібрано в підсумках.</div>
    ${dogLine(LIPA, 'Ліпа зберегла всі спогади')}
    <a href="#final" class="btn gold">Наш сезон</a>
  </section>`;
}
function ideaRows(pickable) {
  if (!D.ideas.length) return `<div class="muted pad">Банк ідей поки порожній. Додай першу нижче.</div>`;
  return D.ideas
    .map(
      (i) => `<div class="line">
      ${pickable ? `<button class="line-main" data-act="pick-idea" data-title="${esc(i.title)}">${esc(i.title)}</button>` : `<div class="line-main">${esc(i.title)}</div>`}
      <button class="iconbtn dim" data-act="del-idea" data-id="${esc(i.id)}" aria-label="Прибрати ідею">${icon('x', 18)}</button>
    </div>`
    )
    .join('');
}
function ideasCard() {
  return `<section class="card">
    <div class="card-head">${dog(NORA, 40, '')}<div class="grow"><h2>Банк ідей</h2><div class="sub">Нора збирає плани на сезон</div></div></div>
    <div class="lines">${ideaRows(false)}</div>
    <label class="lbl" for="new-idea">Нова ідея</label>
    <input class="input" id="new-idea" type="text" maxlength="80" placeholder="Наприклад, ковзанка">
    <button class="btn green" data-act="add-idea">Додати в банк</button>
  </section>`;
}
function ideasSheet() {
  return `<div class="sheet-wrap" data-act="close-sheet"><div class="sheet" role="dialog" aria-label="Банк ідей" data-stop>
    <div class="card-head"><div class="grow"><h2>Банк ідей</h2><div class="sub">Торкнися ідеї, щоб додати її в план на сьогодні</div></div>
      <button class="iconbtn dim" data-act="close-sheet" aria-label="Закрити">${icon('x', 20)}</button></div>
    <div class="lines scroll">${ideaRows(true)}</div>
    <label class="lbl" for="new-idea">Нова ідея</label>
    <input class="input" id="new-idea" type="text" maxlength="80" placeholder="Наприклад, ковзанка">
    <button class="btn green" data-act="add-idea-pick">Додати в банк і в план</button>
  </div></div>`;
}
function planCard(t) {
  const items = D.items.filter((i) => i.day === t);
  const allDone = items.length && items.every((i) => i.done);
  const sub = !items.length ? 'Нора чекає на план дня' : allDone ? 'Нора задоволена: усе зроблено' : 'Нора чекає на прогулянку й пригоди';
  const rows = items
    .map(
      (i) => `<div class="line">
      <button class="line-main check" data-act="toggle-item" data-id="${esc(i.id)}" data-done="${i.done ? 1 : 0}" aria-pressed="${i.done}">
        <span class="tick${i.done ? ' on' : ''}">${i.done ? icon('check', 16, 2.6) : ''}</span><span class="grow">${esc(i.title)}</span><span class="plus">+${P.item}</span>
      </button>
      ${i.done ? '' : `<button class="iconbtn dim" data-act="del-item" data-id="${esc(i.id)}" aria-label="Прибрати з плану">${icon('x', 18)}</button>`}
    </div>`
    )
    .join('');
  return `<section class="card">
    <div class="card-head">${dog(NORA, 40, '')}<div class="grow"><h2>План дня</h2><div class="sub">${sub}</div></div></div>
    <div class="lines">${rows || `<div class="muted pad">На сьогодні ще нічого не обрано.</div>`}</div>
    ${items.length < CONFIG.maxItemsPerDay ? `<button class="btn outline-green" data-act="open-ideas">Додати з банку ідей</button>` : `<div class="sub">У плані вже ${CONFIG.maxItemsPerDay} справи, це максимум на день.</div>`}
  </section>`;
}
function huntStrip() {
  const h = D.hunts.find((x) => x.state !== 'done');
  if (!h) return '';
  return `<a href="#hunt" class="strip">${icon('hunt', 22, 1.6)}<span class="grow">За вечерею обмін сюрпризами · полювання ${h.id} з ${MAXH}</span>${icon('next', 18, 2)}</a>`;
}
function eveningCard(t) {
  const i = evInfo(t);
  const head = (sub) => `<div class="card-head">${dog(LIPA, 40, '')}<div class="grow"><h2>Вечір${t !== today() ? ' · ' + fmt(t) : ''}</h2><div class="sub">${sub}</div></div><span class="plus light">+${P.evening}</span></div>`;
  if (!i.ready) return `<section class="card red">${head('Ліпа чекає на другого гравця')}<div class="sub">Вечір з’явиться, коли до застосунку приєднається ${CONFIG.names[me.role === 'krys' ? 'krysolda' : 'krys']}.</div></section>`;
  const ev = i.ev;
  if (ev && ev.revealed) {
    return `<section class="card red">${head(ev.finished ? 'Ліпа вже спить під ялинкою' : 'Ліпа просить шматочок вечері')}
      <div class="tiles">
        <div class="tile"><div class="tl">Фільм</div><div class="tv">${esc(i.film ? i.film.value : '')}</div></div>
        <div class="tile"><div class="tl">Вечеря</div><div class="tv">${esc(i.dinner ? i.dinner.value : '')}</div></div>
      </div>
      ${ev.finished ? `<div class="sub">Вечір записано. На ялинці нова прикраса.</div>` : `<a href="#evening" class="btn cream">Оцінити й завершити</a>`}
      ${huntStrip()}
    </section>`;
  }
  const tile = (kind) => {
    const k = KIND[kind];
    const who = kind === 'film' ? i.filmBy : i.dinnerBy;
    if (kind === i.myKind) {
      return `<div class="tile"><div class="tl">${k.title}</div><div class="tv grow">${i.mineSet ? 'Твій вибір збережено' : 'Сьогодні обираєш ти'}</div><a href="#evening" class="btn cream sm">${i.mineSet ? 'Відкрити' : k.pick}</a></div>`;
    }
    return `<div class="tile"><div class="tl">${k.title}</div><div class="tv">Обирає ${esc(nameOf(who))}</div><div class="sub">${i.otherSet ? 'Вже обрано. Приховано до розкриття' : 'Ще не обрано'}</div></div>`;
  };
  return `<section class="card red">${head(i.mineSet && i.otherSet ? 'Ліпа береже обидва секрети' : 'Ліпа вже вмостилася на дивані')}
    <div class="tiles">${tile('film')}${tile('dinner')}</div>
    ${i.mineSet && i.otherSet ? `<a href="#evening" class="btn gold">Розкрити разом</a>` : ''}
    ${huntStrip()}
  </section>`;
}

/* ---------- екран: Вечір ---------- */
function screenEvening() {
  const t = eveningDay();
  const top = `${backLink('today', 'Сьогодні')}<div><div class="kicker">${fmt(t)} · вечір</div><h1 class="h1-mid">Кіно та вечеря</h1></div>`;
  if (!inSeason(t))
    return phase() === 'before'
      ? `<div class="content sub-screen">${top}${dogLine(LIPA, 'Ліпа чекає на початок сезону')}<div class="muted">Вечори відкриються ${fmt(CONFIG.seasonStart)}.</div></div>`
      : `<div class="content sub-screen">${top}${dogLine(LIPA, 'Ліпа зберегла всі спогади')}<div class="muted">Сезон завершено, вечори вже позаду.</div></div>`;
  const i = evInfo(t);
  if (!i.ready) return `<div class="content sub-screen">${top}${dogLine(LIPA, 'Ліпа чекає на другого гравця')}</div>`;
  const ev = i.ev;
  const k = KIND[i.myKind];
  const ko = KIND[i.otherKind];
  const otherId = i.myKind === 'film' ? i.dinnerBy : i.filmBy;
  let line = 'Ліпа чекає, що ти обереш';
  let body = '';
  if (ev && ev.finished) {
    line = 'Ліпа вже спить під ялинкою';
    body = `<section class="card dark center"><div class="hand gold huge">+${P.evening}</div><div class="strong">Вечір записано</div><div class="muted">На ялинці з’явилася нова прикраса</div></section>
      ${revealedCard(i)}${ratingsCard(t)}${img(ev.photo_path, 'Фото вечора', 'photo')}
      <a href="#tree" class="btn cream">До ялинки</a>`;
  } else if (ev && ev.revealed) {
    line = 'Ліпа просить шматочок вечері';
    body = `${revealedCard(i)}${ratingsCard(t)}
      ${img(ev.photo_path, 'Фото вечора', 'photo')}
      ${fileBtn('evening', t, ev.photo_path ? 'Замінити фото вечора' : 'Додати фото вечора', 'outline-light')}
      <button class="btn gold" data-act="finish-evening">Завершити вечір · +${P.evening}</button>`;
  } else {
    const editing = !i.mineSet || S.editChoice;
    if (i.mineSet) line = i.otherSet ? 'Ліпа береже обидва секрети' : 'Ліпа чекає на другий вибір';
    const mineCard = editing
      ? `<section class="card"><div class="kicker red">${k.title} · обираєш ти</div>
          <label class="lbl" for="choice">${k.label}</label>
          <input class="input" id="choice" type="text" maxlength="120" placeholder="${k.ph}" value="${esc(i.mine ? i.mine.value : '')}">
          <button class="btn green" data-act="save-choice">Зберегти вибір</button></section>`
      : `<section class="card"><div class="kicker red">${k.title} · твій вибір</div>
          <div class="title">${esc(i.mine ? i.mine.value : '')}</div>
          <div class="sub">${esc(nameOf(otherId))} побачить його після розкриття</div>
          <button class="btn outline-green fit" data-act="edit-choice">Змінити</button></section>`;
    const otherCard = `<section class="card red"><div class="kicker light">${ko.title} · обирає ${esc(nameOf(otherId))}</div>
        <div class="lockline">${icon('lock', 22)}<div class="strong">${i.otherSet ? 'Вже обрано. Приховано до розкриття' : 'Ще не обрано'}</div></div></section>`;
    body = `${mineCard}${otherCard}${i.mineSet && i.otherSet && !editing ? `<button class="btn gold" data-act="reveal">Розкрити разом</button>` : `<div class="muted">Коли обоє оберуть, з’явиться кнопка «Розкрити разом»</div>`}`;
  }
  return `<div class="content sub-screen">${top}${dogLine(LIPA, line)}${body}</div>`;
}
function revealedCard(i) {
  return `<section class="card">
    <div><div class="kicker red">Фільм · ${chose(i.filmBy)} ${esc(nameOf(i.filmBy))}</div><div class="title">${esc(i.film ? i.film.value : '')}</div></div>
    <div class="sep"><div class="kicker red">Вечеря · ${chose(i.dinnerBy)} ${esc(nameOf(i.dinnerBy))}</div><div class="title">${esc(i.dinner ? i.dinner.value : '')}</div></div>
  </section>`;
}
function ratingsCard(day) {
  const r = D.ratings.find((x) => x.day === day && x.user_id === me.id) || {};
  return `<section class="card tight"><div class="kicker grey">Твої оцінки</div>
    <div class="rate"><div class="strong">Фільм</div>${stars('film', r.film || 0)}</div>
    <div class="rate"><div class="strong">Вечеря</div>${stars('dinner', r.dinner || 0)}</div></section>`;
}

/* ---------- екран: Полювання ---------- */
const giftOf = (huntId, receiver) => D.gifts.find((g) => g.hunt_id === huntId && g.receiver === receiver) || null;
function giftForm(huntId) {
  const g = giftOf(huntId, me.id) || {};
  return `<section class="card">
    <h2>Що тобі подарували?</h2>
    <label class="lbl" for="gift-title-${huntId}">Твій сюрприз</label>
    <input class="input" id="gift-title-${huntId}" type="text" maxlength="120" placeholder="Напиши, що це було" value="${esc(g.title || '')}">
    ${img(g.photo_path, 'Фото сюрпризу', 'photo')}
    ${fileBtn('gift', huntId, g.photo_path ? 'Замінити фото сюрпризу' : 'Додати фото сюрпризу', 'outline-green')}
    <div class="sub">${partner ? esc(CONFIG.names[partner.role]) : 'Партнер'} записує свій сюрприз у себе. Обидва потраплять у спогади.</div>
  </section>`;
}
function giftView(h) {
  const row = (id) => {
    const g = giftOf(h.id, id);
    return `<div class="gift">${img(g && g.photo_path, 'Фото сюрпризу')}<div class="grow"><div class="strong">${g && g.title ? esc(g.title) : 'Ще не записано'}</div><div class="sub">${id === me.id ? 'твій сюрприз' : 'сюрприз для ' + esc(nameOf(id))}</div></div></div>`;
  };
  return row(me.id) + (partner ? row(partner.id) : '');
}
function screenHunt() {
  const active = D.hunts.find((h) => h.state !== 'done') || null;
  const doneN = doneHunts().length;
  const n = active ? active.id : Math.min(doneN + 1, MAXH);
  const dots = Array.from({ length: MAXH }, (_, i) => `<span class="dot${i < doneN ? ' done' : active && i === active.id - 1 ? ' cur' : ''}"></span>`).join('');
  let line = 'Нора вже чекає біля дверей';
  let body = '';
  const ph = phase();
  if (active && active.state === 'hidden') {
    line = 'Нора обіцяє нічого не розповідати';
    body = `<section class="card dark center"><div class="pair">${dog(NORA, 72, 'Нора')}${dog(LIPA, 72, 'Ліпа', 'overlap')}</div>
        <div class="hand gold mid">Сюрпризи сховано</div><div>Нора та Ліпа пильнують їх до вечері. Не підглядай.</div></section>
      <div class="muted">Обмін відбувається за вечерею. Після нього натисни кнопку.</div>
      <button class="btn gold" data-act="hunt-swap" data-id="${active.id}">Ми обмінялися сюрпризами</button>
      <button class="btn ghost" data-act="hunt-cancel" data-id="${active.id}">Скасувати це полювання</button>`;
  } else if (active && active.state === 'swap') {
    line = 'Нора хоче понюхати, що там';
    body = `${giftForm(active.id)}<button class="btn gold" data-act="hunt-done" data-id="${active.id}">Завершити полювання · +${P.hunt}</button>`;
  } else if (doneN >= MAXH) {
    line = 'Нора задоволена полюванням';
    body = `<section class="card dark center"><div class="hand gold mid">Усі ${MAXH} полювання позаду</div><div class="muted">Сюрпризи зібрано у спогадах на ялинці.</div></section>`;
  } else if (ph === 'before') {
    line = 'Нора чекає на початок сезону';
    body = rulesCard() + `<div class="muted">Полювання відкриється ${fmt(CONFIG.seasonStart)}.</div>`;
  } else if (ph === 'after') {
    line = 'Нора згадує ваші полювання';
    body = `<div class="muted">Сезон завершено, нових полювань уже не буде.</div>`;
  } else {
    body = `${rulesCard()}<div class="muted">День обираєте самі. Коли повернетеся й сховаєте сюрпризи, натисни кнопку.</div>
      <button class="btn gold" data-act="hunt-start" data-id="${n}">Полювання відбулося</button>`;
  }
  const history = doneHunts()
    .slice()
    .reverse()
    .map(
      (h) => `<section class="card"><div class="kicker red">Полювання ${h.id} з ${MAXH} · ${fmt(h.day)}</div>${giftView(h)}
        ${S.editGift === h.id ? '' : `<button class="btn outline-green fit" data-act="edit-gift" data-id="${h.id}">${giftOf(h.id, me.id) ? 'Змінити свій сюрприз' : 'Записати свій сюрприз'}</button>`}</section>
        ${S.editGift === h.id ? giftForm(h.id) + `<button class="btn green" data-act="save-gift" data-id="${h.id}">Зберегти</button>` : ''}`
    )
    .join('');
  return `<div class="content">
    <div><div class="kicker">Сюрпризи до ${CONFIG.giftLimit}</div><h1 class="h1-mid">Полювання</h1></div>
    <div class="dots-line"><div class="dots" role="img" aria-label="Завершено ${doneN} з ${MAXH}">${dots}</div><div class="strong">${doneN >= MAXH ? `Завершено ${MAXH} з ${MAXH}` : `Полювання ${n} з ${MAXH}`}</div></div>
    ${dogLine(NORA, line)}${body}${history}
  </div>${nav('hunt')}`;
}
function rulesCard() {
  const rules = ['Їдемо в місто разом', 'Розходимося на годину', `Кожен купує сюрприз до ${CONFIG.giftLimit}`, 'Ховаємо до вечора'];
  return `<section class="card"><h2>Як це працює</h2><div class="lines">${rules.map((r, i) => `<div class="line"><span class="badge">${i + 1}</span><div class="strong grow">${r}</div></div>`).join('')}</div></section>`;
}

/* ---------- екран: Ялинка ---------- */
function feed() {
  const out = [];
  doneItems().forEach((i) => out.push({ day: i.day, at: i.done_at || '', title: i.title, sub: `${fmt(i.day)} · з плану дня`, pts: P.item }));
  finishedEvenings().forEach((e) => {
    const f = choiceOf(e.day, 'film');
    const d = choiceOf(e.day, 'dinner');
    const rf = ratingAvg(e.day, 'film');
    const rd = ratingAvg(e.day, 'dinner');
    const marks = rf || rd ? ` · фільм ${rf ? mark(rf) : '—'} з 5, вечеря ${rd ? mark(rd) : '—'} з 5` : '';
    out.push({ day: e.day, at: e.finished_at || '', title: `${f ? f.value : 'Кіно'} та ${d ? d.value : 'вечеря'}`, sub: `${fmt(e.day)} · вечір${marks}`, pts: P.evening, photo: e.photo_path });
  });
  doneHunts().forEach((h) => {
    const g = D.gifts.filter((x) => x.hunt_id === h.id && x.title).map((x) => x.title);
    const ph = (D.gifts.find((x) => x.hunt_id === h.id && x.photo_path) || {}).photo_path;
    out.push({ day: h.day, at: h.done_at || '', title: 'Полювання на сюрпризи', sub: `${fmt(h.day)} · ${h.id} з ${MAXH}${g.length ? ' · ' + g.join(', ') : ''}`, pts: P.hunt, photo: ph });
  });
  return out.sort((a, b) => (a.day === b.day ? (a.at < b.at ? 1 : -1) : a.day < b.day ? 1 : -1));
}
function rewardTiles(tot) {
  let firstLocked = true;
  return TH.map((t) => {
    const r = D.rewards.find((x) => x.threshold === t);
    const open = tot >= t;
    const next = !open && firstLocked;
    let inner;
    if (open) inner = `<div class="rw-ic">${icon('check', 24, 2.2)}</div><div class="strong">${r ? esc(r.title) : 'Нагороду ще не задано'}</div><div class="sub2">${t} балів · відкрито</div>`;
    else {
      inner = `<div class="hand gold q">?</div><div class="strong">${t} балів</div><div class="sub2">${firstLocked ? `ще ${t - tot}` : 'закрито'}</div>${r ? `<div class="sub2">бачиш лише ти: ${esc(r.title)}</div>` : ''}`;
      firstLocked = false;
    }
    return `<div class="rw${open ? ' open' : next ? ' next' : ''}">${inner}</div>`;
  }).join('');
}
function screenTree() {
  const tot = total();
  const t = today();
  const ph = phase();
  const f = feed();
  const kicker = ph === 'season' ? `День ${dayNo(t)} з ${DAYS}` : ph === 'before' ? 'Сезон ще попереду' : 'Сезон завершено';
  return `<div class="content">
    <div><div class="kicker-row"><div class="kicker">${kicker}</div>${finalOpen() ? `<a href="#final" class="toplink"><span>Наш сезон</span>${icon('next', 16, 2.2)}</a>` : ''}</div><h1>Ялинка</h1></div>
    <div class="scene"><div class="scene-dog">${dog(NORA, 64, '')}<div>Нора</div></div>${treeSvg(thingsDone(), 170, ph === 'after')}<div class="scene-dog">${dog(LIPA, 64, '')}<div>Ліпа</div></div></div>
    <div class="score-wide"><div class="score-line"><span class="num">${tot}</span><span class="muted">балів разом · прикрас на ялинці: ${Math.min(thingsDone(), spots().length)}</span></div>
      <div class="bar"><div style="width:${Math.min(100, Math.round((tot / TH[TH.length - 1]) * 100))}%"></div></div></div>
    <div class="rws">${rewardTiles(tot)}</div>
    ${dogLine(LIPA, tot >= TH[TH.length - 1] ? 'Ліпа роздала всі нагороди' : 'Ліпа стереже нагороди до слушної миті')}
    <section class="card"><h2>Що вже зробили</h2>
      <div class="lines">${
        f.length
          ? f.map((x) => `<div class="line">${img(x.photo, 'Фото')}<div class="grow"><div class="strong">${esc(x.title)}</div><div class="sub2 dk">${esc(x.sub)}</div></div><span class="plus">+${x.pts}</span></div>`).join('')
          : `<div class="muted pad">Тут з’являтимуться ваші справи, вечори та полювання.</div>`
      }</div>
    </section>
  </div>${nav('tree')}`;
}

/* ---------- екран: Вішліст ---------- */
const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : '');
// «site.com/річ» теж приймаємо: дописуємо https://, щоб посилання не губилося мовчки
const normUrl = (u) => {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u.replace(/^http:\/\//i, 'https://').slice(0, 500);
};
function screenWish() {
  const tab = partner ? S.wishTab : 'mine';
  const mine = D.wishes.filter((w) => w.owner === me.id);
  const theirs = partner ? D.wishes.filter((w) => w.owner === partner.id) : [];
  const link = (w) => (safeUrl(w.url) ? `<a class="sub2 dk lnk" href="${esc(w.url)}" target="_blank" rel="noopener">Відкрити посилання</a>` : `<div class="sub2 dk">без посилання</div>`);
  let card;
  if (tab === 'partner') {
    const rows = theirs
      .map((w) => {
        const taken = D.claims.some((c) => c.wish_id === w.id);
        return `<div class="line tall"><div class="grow"><div class="strong">${esc(w.title)}</div>${link(w)}</div>
        <button class="btn sm ${taken ? 'green' : 'outline-green'}" data-act="${taken ? 'unclaim' : 'claim'}" data-id="${esc(w.id)}" aria-pressed="${taken}">${taken ? icon('check', 16, 2.4) + '<span>Беру</span>' : 'Беру це'}</button></div>`;
      })
      .join('');
    card = `<section class="card"><h2>Вішліст: ${esc(CONFIG.names[partner.role])}</h2><div class="sub">Познач, що береш. ${fem(partner.id) ? 'Вона' : 'Він'} цієї позначки не бачить.</div>
      <div class="lines">${rows || `<div class="muted pad">Тут поки порожньо.</div>`}</div></section>`;
  } else {
    const rows = mine
      .map((w) => `<div class="line tall"><div class="grow"><div class="strong">${esc(w.title)}</div>${link(w)}</div><button class="iconbtn dim" data-act="del-wish" data-id="${esc(w.id)}" aria-label="Видалити бажання">${icon('x', 18)}</button></div>`)
      .join('');
    card = `<section class="card"><h2>Мій вішліст</h2><div class="sub">Що з цього вже обрано, ти не бачиш.</div>
      <div class="lines">${rows || `<div class="muted pad">Додай перше бажання нижче.</div>`}</div>
      <label class="lbl" for="wish-title">Бажання</label><input class="input" id="wish-title" type="text" maxlength="120" placeholder="Що хочеться отримати">
      <label class="lbl" for="wish-url">Посилання (необов’язково)</label><input class="input" id="wish-url" type="url" inputmode="url" maxlength="500" placeholder="https://">
      <button class="btn green" data-act="add-wish">Додати бажання</button></section>`;
  }
  return `<div class="content">
    <div><div class="kicker">Подарунки до Нового року</div><h1 class="h1-small">Новорічний вішліст</h1><div class="muted">Ідеї новорічних подарунків одне для одного</div></div>
    ${
      partner
        ? `<div class="seg"><button class="${tab === 'partner' ? 'on' : ''}" data-act="wish-tab" data-tab="partner" aria-pressed="${tab === 'partner'}">${esc(CONFIG.names[partner.role])}</button><button class="${tab === 'mine' ? 'on' : ''}" data-act="wish-tab" data-tab="mine" aria-pressed="${tab === 'mine'}">Мій</button></div>`
        : ''
    }
    ${card}
    ${dogLine(LIPA, 'Ліпа береже секрети й нікому не розкаже, хто що обрав')}
  </div>${nav('wish')}`;
}

/* ---------- екран: Наш сезон ---------- */
function stats() {
  const ev = finishedEvenings();
  const best = (kind) => {
    const rows = ev.map((e) => ({ t: (choiceOf(e.day, kind) || {}).value, r: ratingAvg(e.day, kind) })).filter((x) => x.t);
    rows.sort((a, b) => b.r - a.r);
    return rows[0] || null;
  };
  const freq = {};
  doneItems().forEach((i) => {
    const k = i.title.trim().toLowerCase();
    freq[k] = freq[k] || { title: i.title.trim(), n: 0 };
    freq[k].n++;
  });
  const top = Object.values(freq).sort((a, b) => b.n - a.n)[0] || null;
  const byDay = {};
  const add = (day, key, pts) => {
    byDay[day] = byDay[day] || { day, items: 0, evening: 0, hunt: 0, pts: 0 };
    byDay[day][key]++;
    byDay[day].pts += pts;
  };
  doneItems().forEach((i) => add(i.day, 'items', P.item));
  ev.forEach((e) => add(e.day, 'evening', P.evening));
  doneHunts().forEach((h) => add(h.day, 'hunt', P.hunt));
  const busiest = Object.values(byDay).sort((a, b) => b.pts - a.pts)[0] || null;
  const gifts = D.gifts.filter((g) => doneHunts().some((h) => h.id === g.hunt_id));
  return { evenings: ev.length, film: best('film'), dinner: best('dinner'), items: doneItems().length, top, busiest, gifts, hunts: doneHunts().length, total: total() };
}
const plural = (n, one, few, many) => {
  const a = n % 10;
  const b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
function screenFinal() {
  if (!finalOpen()) return `<div class="content sub-screen">${backLink('tree', 'Ялинка')}<h1 class="h1-mid">Наш сезон</h1>${dogLine(NORA, 'Нора береже підсумки до фіналу')}<div class="muted">Підсумки відкриються ${fmt(CONFIG.seasonEnd)}.</div></div>`;
  const st = stats();
  const themes = ['dark', 'red', 'cream', 'dark', 'red', 'cream', 'dark', 'dark'];
  const i = Math.max(0, Math.min(themes.length - 1, S.finalIdx));
  BAR = { dark: '#12352a', red: '#8e1f24', cream: '#f6efe0' }[themes[i]];
  const rate = (r) => (r && r.r ? `${mark(r.r)} з 5` : 'без оцінки');
  const giftTiles = st.gifts.length
    ? st.gifts.map((g) => (photo(g.photo_path) ? `<img class="gt" src="${esc(photo(g.photo_path))}" alt="${esc(g.title || 'Сюрприз')}">` : `<div class="gt">${esc(g.title || 'Сюрприз')}</div>`)).join('')
    : '';
  const b = st.busiest;
  const cards = [
    `<div class="kicker">${fmt(CONFIG.seasonStart)} – ${fmt(CONFIG.seasonEnd)}</div><div class="hand cover">Наш сезон</div><div class="lead">${DAYS} днів, які ми провели разом</div><div class="pair gap">${dog(NORA, 76, 'Нора')}${dog(LIPA, 76, 'Ліпа', 'overlap')}</div><div class="muted">${CONFIG.names.krysolda} та ${CONFIG.names.krys}</div>`,
    `<div class="kicker">Вечори</div><div class="hand giant">${st.evenings}</div><div class="lead">${plural(st.evenings, 'вечір', 'вечори', 'вечорів')} кіно та вечері</div><div class="muted">Фільми й вечері ми обирали по черзі</div><div class="dogline">${dog(LIPA, 48, '')}<div>Ліпа дивилася кожен фільм разом із нами</div></div>`,
    `<div class="kicker">Найкраще за сезон</div><div><div class="muted strong">Фільм сезону</div><div class="hand pick green">${st.film ? esc(st.film.t) : 'ще попереду'}</div><div class="muted">${st.film ? rate(st.film) : ''}</div></div>
     <div class="sep"><div class="muted strong">Вечеря сезону</div><div class="hand pick redtx">${st.dinner ? esc(st.dinner.t) : 'ще попереду'}</div><div class="muted">${st.dinner ? rate(st.dinner) : ''}</div></div>`,
    `<div class="kicker">План дня</div><div class="hand giant">${st.items}</div><div class="lead">${plural(st.items, 'справа', 'справи', 'справ')} із плану дня</div>${st.top ? `<div class="dogline">${dog(NORA, 48, '')}<div>Найчастіше: ${esc(st.top.title)}, ${st.top.n} ${plural(st.top.n, 'раз', 'рази', 'разів')}</div></div>` : ''}`,
    `<div class="kicker">Полювання</div><div class="hand giant">${st.gifts.length}</div><div class="lead">${plural(st.gifts.length, 'сюрприз', 'сюрпризи', 'сюрпризів')} за ${st.hunts} ${plural(st.hunts, 'полювання', 'полювання', 'полювань')}</div>${giftTiles ? `<div class="gts">${giftTiles}</div>` : ''}`,
    b
      ? `<div class="kicker">Найнасиченіший день</div><div class="hand date">${fmt(b.day)}</div><div class="list">${b.items ? `<div>${b.items} ${plural(b.items, 'справа', 'справи', 'справ')} з плану дня</div>` : ''}${b.evening ? '<div>вечір кіно та вечері</div>' : ''}${b.hunt ? '<div>полювання на сюрпризи</div>' : ''}</div><div class="lead redtx">+${b.pts} балів за один день</div>`
      : `<div class="kicker">Найнасиченіший день</div><div class="lead">Він ще попереду</div>`,
    `<div class="kicker">Разом</div><div class="hand giant gold">${st.total}</div><div class="lead">балів за сезон</div><div class="rws">${TH.map((t) => {
      const r = D.rewards.find((x) => x.threshold === t);
      const open = st.total >= t;
      return `<div class="rw${open ? ' open' : ''}">${open ? `<div class="rw-ic">${icon('check', 24, 2.2)}</div><div class="strong">${r ? esc(r.title) : t + ' балів'}</div><div class="sub2">відкрито</div>` : `<div class="hand gold q">?</div><div class="strong">${t} балів</div><div class="sub2">не відкрито</div>`}</div>`;
    }).join('')}</div>`,
    `<div class="scene">${dog(NORA, 64, 'Нора')}${treeSvg(0, 170, true)}${dog(LIPA, 64, 'Ліпа')}</div><div class="hand thanks">Дякуємо за цей сезон</div><div class="muted center">${CONFIG.names.krysolda}, ${CONFIG.names.krys}, Нора та Ліпа</div>`,
  ];
  return `<div class="final ${themes[i]}">
    <div class="segs" role="img" aria-label="Картка ${i + 1} з ${themes.length}">${themes.map((_, n) => `<span class="${n <= i ? 'on' : ''}"></span>`).join('')}</div>
    <div class="final-top"><a href="#tree" class="close">Закрити</a></div>
    <div class="final-card">${cards[i]}</div>
    <div class="final-nav">${i > 0 ? `<button class="btn line" data-act="final-prev">Назад</button>` : ''}<button class="btn solid" data-act="final-next">${i === themes.length - 1 ? 'Спочатку' : 'Далі'}</button></div>
  </div>`;
}

/* ---------- екрани: вхід, роль, налаштування, запрошення ---------- */
function screenLogin() {
  return `<div class="content login">
    <div class="pair gap">${dog(NORA, 76, 'Нора')}${dog(LIPA, 76, 'Ліпа', 'overlap')}</div>
    <div><div class="kicker">${fmt(CONFIG.seasonStart)} – ${fmt(CONFIG.seasonEnd)}</div><h1>Наш сезон</h1><div class="muted">Вхід лише для двох</div></div>
    <form class="card" id="login-form">
      <label class="lbl" for="email">Ел. пошта</label><input class="input" id="email" type="email" autocomplete="username" required>
      <label class="lbl" for="password">Пароль</label><input class="input" id="password" type="password" autocomplete="current-password" required>
      ${S.loginErr ? `<div class="err" role="alert">${esc(S.loginErr)}</div>` : ''}
      <button class="btn green" type="submit">Увійти</button>
    </form>
  </div>`;
}
function screenRole() {
  return `<div class="content login">
    <div class="pair gap">${dog(NORA, 76, 'Нора')}${dog(LIPA, 76, 'Ліпа', 'overlap')}</div>
    <div><h1>Хто ти?</h1><div class="muted">Обери один раз, застосунок запам’ятає</div></div>
    <button class="btn cream" data-act="claim-role" data-role="krysolda">${CONFIG.names.krysolda}</button>
    <button class="btn cream" data-act="claim-role" data-role="krys">${CONFIG.names.krys}</button>
    <button class="btn ghost" data-act="sign-out">Вийти</button>
  </div>`;
}
function screenInvite() {
  return `<div class="content login">
    <div class="pair gap">${dog(NORA, 76, 'Нора')}${dog(LIPA, 76, 'Ліпа', 'overlap')}</div>
    <div><div class="kicker">Запрошення</div><h1>Наш сезон</h1></div>
    <section class="card dark"><div>Це наші ${DAYS} днів: з ${fmt(CONFIG.seasonStart)} до ${fmt(CONFIG.seasonEnd)}.</div>
      <div>Кіно та вечері, справи з плану дня, полювання на сюрпризи і ялинка, яку ми прикрасимо разом.</div>
      <div>Перше завдання: додай свої ідеї в банк і бажання у вішліст.</div>
      <div class="muted">Від Містера Криса, Нори та Ліпи</div></section>
    <button class="btn gold" data-act="invite-ok">Почати</button>
  </div>`;
}
function screenSettings() {
  const isKrys = me.role === 'krys';
  const rw = (t) => (D.rewards.find((r) => r.threshold === t) || {}).title || '';
  return `<div class="content sub-screen">${backLink('today', 'Сьогодні')}
    <div><div class="kicker">${esc(CONFIG.names[me.role])}</div><h1 class="h1-mid">Налаштування</h1></div>
    ${isDemo ? `<div class="banner">Демо-режим: дані лежать лише в цьому браузері.</div>` : ''}
    ${
      isKrys
        ? `<section class="card"><h2>Нагороди</h2><div class="sub">${CONFIG.names.krysolda} побачить нагороду лише після того, як поріг буде взято.</div>
        ${TH.map((t) => `<label class="lbl" for="rw-${t}">За ${t} балів</label><input class="input" id="rw-${t}" type="text" maxlength="120" value="${esc(rw(t))}" placeholder="Що це буде">`).join('')}
        <button class="btn green" data-act="save-rewards">Зберегти нагороди</button></section>
      <section class="card"><h2>Перевірка</h2><div class="sub">Тестова дата діє лише на цьому пристрої. З нею можна подивитися будь-який день сезону.</div>
        <label class="lbl" for="test-day">Тестова дата</label><input class="input" id="test-day" type="date" value="${esc(testDay())}">
        <button class="btn outline-green" data-act="save-test-day">Застосувати</button>
        <button class="btn outline-green" data-act="clear-test-day">Повернути справжню дату</button>
        <div class="sep sub">Очищення прибирає план дня, вечори та полювання в обох. Банк ідей, вішлісти й нагороди залишаються.</div>
        ${
          S.confirmReset
            ? `<div class="strong">Точно очистити? Це не можна скасувати.</div><button class="btn red" data-act="reset-yes">Так, очистити все</button><button class="btn outline-green" data-act="reset-no">Не чіпати</button>`
            : `<button class="btn outline-red" data-act="reset-ask">Очистити записи сезону</button>`
        }</section>`
        : ''
    }
    <button class="btn outline-light" data-act="sign-out">Вийти з акаунта</button>
  </div>`;
}

/* ---------- рендер ---------- */
function keepInputs() {
  const out = {};
  $app.querySelectorAll('input[id]').forEach((el) => {
    if (el.type !== 'file' && el.type !== 'password') out[el.id] = el.value;
  });
  const a = document.activeElement;
  return { values: out, focus: a && a.id ? a.id : '' };
}
function restoreInputs(k) {
  Object.keys(k.values).forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.type !== 'file') el.value = k.values[id];
  });
  if (k.focus) {
    const el = document.getElementById(k.focus);
    if (el) el.focus({ preventScroll: true });
  }
}
let lastView = '';
function render() {
  let html;
  let view;
  BAR = '#12352a';
  if (!S.authed) {
    view = 'login';
    html = screenLogin();
  } else if (!D) {
    view = 'loading';
    html = S.loadErr
      ? `<div class="content login"><div class="muted">Не вдалося завантажити дані. Перевір інтернет.</div><button class="btn cream" data-act="retry">Спробувати ще раз</button><button class="btn ghost" data-act="sign-out">Вийти з акаунта</button></div>`
      : `<div class="content login"><div class="muted">Завантаження…</div></div>`;
  } else if (!me) {
    view = 'role';
    html = screenRole();
  } else if (me.role === 'krysolda' && !isDemo && !ls.get('ns-invited')) {
    view = 'invite';
    html = screenInvite();
  } else {
    view = S.route;
    html = { today: screenToday, evening: screenEvening, hunt: screenHunt, tree: screenTree, wish: screenWish, final: screenFinal, settings: screenSettings }[S.route]();
  }
  const same = view === lastView;
  const keep = same ? keepInputs() : null;
  const y = window.scrollY;
  $app.innerHTML = html + (S.err ? `<div class="toast" role="alert">${esc(S.err)}</div>` : S.note ? `<div class="toast ok" role="status">${esc(S.note)}</div>` : '');
  if (keep) restoreInputs(keep);
  window.scrollTo(0, same ? y : 0);
  lastView = view;
  document.documentElement.style.setProperty('--bar', BAR);
  document.body.style.background = BAR;
}
function fail(e) {
  console.error(e);
  S.err = 'Не вдалося зберегти. Перевір інтернет і спробуй ще раз.';
  render();
  clearTimeout(fail.t);
  fail.t = setTimeout(() => {
    S.err = '';
    render();
  }, 4000);
}
function notify(text) {
  S.note = text;
  clearTimeout(notify.t);
  notify.t = setTimeout(() => {
    S.note = '';
    render();
  }, 3000);
}
const typing = () => {
  const a = document.activeElement;
  return !!(a && $app.contains(a) && a.tagName === 'INPUT' && a.type !== 'file');
};
async function load() {
  const d = await api.loadAll();
  const paths = [];
  d.evenings.forEach((e) => e.photo_path && paths.push(e.photo_path));
  d.gifts.forEach((g) => g.photo_path && paths.push(g.photo_path));
  // підписані посилання на фото живуть годину, тому оновлюємо їх заздалегідь
  const now = Date.now();
  const need = paths.filter((p) => !S.urls[p] || now - (S.urlAt[p] || 0) > 45 * 60000);
  if (need.length) {
    const map = await api.photoUrls(need);
    Object.keys(map).forEach((k) => {
      S.urls[k] = map[k];
      S.urlAt[k] = now;
    });
  }
  D = d;
  me = D.profiles.find((p) => p.id === D.uid) || null;
  partner = me ? D.profiles.find((p) => p.id !== me.id) || null : null;
  S.loadErr = false;
}
let loading = null;
// background = true: тихе оновлення (таймер, зміни з іншого телефона). Воно не перемальовує екран, поки людина друкує.
async function refresh(background) {
  if (loading) {
    await loading.catch(() => {});
    if (background) return;
  }
  loading = load();
  try {
    await loading;
  } finally {
    loading = null;
  }
  if (background && (typing() || busy)) {
    S.stale = true;
    return;
  }
  S.stale = false;
  render();
}
async function loadFailed() {
  const u = await api.user().catch(() => null);
  if (!u) {
    S.authed = false;
    D = null;
    me = null;
  } else if (!D) S.loadErr = true;
  render();
}
let live = false;
function startLive() {
  if (live) return;
  live = true;
  api.subscribe(softRefresh);
}
let rt = null;
const softRefresh = () => {
  clearTimeout(rt);
  rt = setTimeout(() => S.authed && refresh(true).catch(loadFailed), 400);
};

/* ---------- фото ---------- */
async function compress(file) {
  let src;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (e) {
    src = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = URL.createObjectURL(file);
    });
  }
  const k = Math.min(1, 1280 / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * k);
  c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no blob'))), 'image/jpeg', 0.8));
}
let uploading = false;
async function onFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (uploading) return;
  uploading = true;
  S.note = 'Фото завантажується…';
  clearTimeout(notify.t);
  render();
  try {
    const blob = await compress(file);
    let old = null;
    if (input.dataset.file === 'evening') {
      const day = input.dataset.id;
      old = (D.evenings.find((e) => e.day === day) || {}).photo_path || null;
      const path = await api.uploadPhoto(blob, 'evening-' + day);
      await api.setEveningPhoto(day, path);
    } else {
      const id = Number(input.dataset.id);
      const el = document.getElementById('gift-title-' + id);
      old = (giftOf(id, me.id) || {}).photo_path || null;
      const path = await api.uploadPhoto(blob, `gift-${id}-${me.role}`);
      await api.saveGift(id, { photo_path: path, title: el ? el.value.trim() || null : (giftOf(id, me.id) || {}).title || null });
    }
    if (old) api.removePhotos([old]).catch(() => {});
    S.note = '';
    await refresh();
  } catch (e) {
    S.note = '';
    fail(e);
  } finally {
    uploading = false;
  }
}

/* ---------- дії ---------- */
const val = (id) => {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
};
const actions = {
  'open-ideas': () => {
    S.sheet = 'ideas';
    render();
  },
  'close-sheet': () => {
    S.sheet = null;
    render();
  },
  'add-idea': async () => {
    const t = val('new-idea');
    if (!t) return;
    await api.addIdea(t);
    document.getElementById('new-idea').value = '';
  },
  'add-idea-pick': async () => {
    const t = val('new-idea');
    if (!t) return;
    await api.addIdea(t);
    await api.addItem(today(), t);
    S.sheet = null;
  },
  'pick-idea': async (d) => {
    await api.addItem(today(), d.title);
    S.sheet = null;
  },
  'del-idea': (d) => api.deleteIdea(d.id),
  'toggle-item': (d) => api.toggleItem(d.id, d.done !== '1'),
  'del-item': (d) => api.deleteItem(d.id),
  'save-choice': async () => {
    const v = val('choice');
    if (!v) return;
    const t = eveningDay();
    const i = evInfo(t);
    await api.ensureEvening(t, i.filmBy, i.dinnerBy);
    await api.saveChoice(t, i.myKind, v);
    S.editChoice = false;
  },
  'edit-choice': () => {
    S.editChoice = true;
    render();
  },
  reveal: () => api.reveal(eveningDay()),
  rate: (d) => api.rate(eveningDay(), { [d.kind]: Number(d.n) }),
  'finish-evening': () => api.finishEvening(eveningDay()),
  'hunt-start': (d) => api.startHunt(Number(d.id), today()),
  'hunt-swap': (d) => api.setHuntState(Number(d.id), 'swap'),
  'hunt-cancel': (d) => api.cancelHunt(Number(d.id)),
  'hunt-done': async (d) => {
    const id = Number(d.id);
    const title = val('gift-title-' + id);
    if (title) await api.saveGift(id, { title });
    await api.setHuntState(id, 'done');
  },
  'edit-gift': (d) => {
    S.editGift = Number(d.id);
    render();
  },
  'save-gift': async (d) => {
    await api.saveGift(Number(d.id), { title: val('gift-title-' + d.id) || null });
    S.editGift = null;
  },
  'wish-tab': (d) => {
    S.wishTab = d.tab;
    render();
  },
  'add-wish': async () => {
    const t = val('wish-title');
    if (!t) return;
    await api.addWish(t, normUrl(val('wish-url')));
    document.getElementById('wish-title').value = '';
    document.getElementById('wish-url').value = '';
  },
  'del-wish': (d) => api.deleteWish(d.id),
  claim: (d) => api.claimWish(d.id),
  unclaim: (d) => api.unclaimWish(d.id),
  'final-prev': () => {
    S.finalIdx = Math.max(0, S.finalIdx - 1);
    render();
  },
  'final-next': () => {
    S.finalIdx = S.finalIdx >= 7 ? 0 : S.finalIdx + 1;
    render();
  },
  'save-rewards': async () => {
    for (const t of TH) {
      const v = val('rw-' + t);
      if (v) await api.saveReward(t, v);
    }
    notify('Нагороди збережено');
  },
  'save-test-day': () => {
    ls.set('ns-test-day', val('test-day'));
    render();
  },
  'clear-test-day': () => {
    ls.set('ns-test-day', '');
    const el = document.getElementById('test-day');
    if (el) el.value = '';
    render();
  },
  'reset-ask': () => {
    S.confirmReset = true;
    render();
  },
  'reset-no': () => {
    S.confirmReset = false;
    render();
  },
  'reset-yes': async () => {
    const paths = [];
    D.evenings.forEach((e) => e.photo_path && paths.push(e.photo_path));
    D.gifts.forEach((g) => g.photo_path && paths.push(g.photo_path));
    await api.resetSeason(paths);
    S.confirmReset = false;
    notify('Записи сезону очищено');
  },
  'claim-role': (d) => api.claimRole(d.role),
  retry: () => {
    S.loadErr = false;
    render();
    refresh().catch(loadFailed);
  },
  'invite-ok': () => {
    ls.set('ns-invited', '1');
    render();
  },
  'sign-out': async () => {
    await api.signOut();
    S.authed = false;
    D = null;
    me = null;
    location.hash = '#today';
    render();
  },
};
const LOCAL = new Set(['retry', 'open-ideas', 'close-sheet', 'edit-choice', 'edit-gift', 'wish-tab', 'final-prev', 'final-next', 'save-test-day', 'clear-test-day', 'reset-ask', 'reset-no', 'invite-ok', 'sign-out']);
let busy = false;
$app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !$app.contains(el)) return;
  if (el.dataset.act === 'close-sheet' && e.target.closest('[data-stop]') && !e.target.closest('button[data-act="close-sheet"]')) return;
  const fn = actions[el.dataset.act];
  if (!fn || busy) return;
  if (LOCAL.has(el.dataset.act)) {
    try {
      await fn(el.dataset, el);
    } catch (err) {
      fail(err);
    }
    return;
  }
  busy = true;
  try {
    await fn(el.dataset, el);
    await refresh();
  } catch (err) {
    fail(err);
  } finally {
    busy = false;
  }
});
$app.addEventListener('change', (e) => {
  if (e.target.matches('input[data-file]')) onFile(e.target);
});
$app.addEventListener('submit', async (e) => {
  if (e.target.id !== 'login-form') return;
  e.preventDefault();
  S.loginErr = '';
  try {
    await api.signIn(val('email'), document.getElementById('password').value);
  } catch (err) {
    S.loginErr = 'Не вдалося увійти. Перевір пошту й пароль.';
    render();
    return;
  }
  S.authed = true;
  S.loadErr = false;
  render();
  startLive();
  refresh().catch(loadFailed);
});
// Enter у полі спрацьовує як головна кнопка цієї картки
$app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('input') || e.target.closest('form')) return;
  const box = e.target.closest('.card, .sheet');
  const btn = box && box.querySelector('button.btn.green[data-act]');
  if (!btn) return;
  e.preventDefault();
  btn.click();
});
// відкладене оновлення екрана, коли людина закінчила друкувати
$app.addEventListener('focusout', () => {
  setTimeout(() => {
    if (S.stale && !typing() && !busy) {
      S.stale = false;
      render();
    }
  }, 400);
});
const ROUTES = ['today', 'evening', 'hunt', 'tree', 'wish', 'final', 'settings'];
function onHash() {
  const r = location.hash.replace('#', '');
  S.route = ROUTES.includes(r) ? r : 'today';
  S.sheet = null;
  S.editChoice = false;
  S.editGift = null;
  S.confirmReset = false;
  if (r !== 'final') S.finalIdx = 0;
  render();
}
window.addEventListener('hashchange', onHash);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) softRefresh();
});

(async function boot() {
  try {
    api = await createApi();
    const u = await api.user();
    S.authed = !!u;
    const r = location.hash.replace('#', '');
    S.route = ROUTES.includes(r) ? r : 'today';
    render();
    api.onSignedOut(() => {
      S.authed = false;
      D = null;
      me = null;
      render();
    });
    setInterval(softRefresh, 60000);
    window.addEventListener('online', softRefresh);
    if (u) {
      startLive();
      refresh().catch(loadFailed);
    }
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="content login"><div class="muted">Не вдалося завантажити застосунок. Перевір інтернет і онови сторінку.</div></div>`;
  }
})();
