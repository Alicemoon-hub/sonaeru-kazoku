import {
  S, TYPES, KINDS, CATEGORIES, SHOPS, PRIORITIES, NEEDS, setting, byId, home, homeIds, activeItems,
  locationName, memberName, isViewer, alertDays
} from './store.js';
import {
  localDate, daysBetween, ageMonths, availableAmount, calcShortage, fillRate, averageRate, percent, perDayFor,
  checkSchedule, expiryRows, concentrated, ceilSafe, lotAmount, newestFirst
} from './calc.js';
import { ACTIONS } from './actions.js';
import { photosOf, photoUrl } from './files.js';
import { html, icon, buddy, memberFace, jpDate, jpDateTime, num, kg, options, checked } from './ui.js';

export const filters = { status: 'all', category: 'all', word: '', priority: 'all', logs: 40 };

const link = (path) => `#${path}`;
const itemLink = (id) => `#item/${encodeURIComponent(id)}`;
const page = (title, back, body) => html`<header class="bar">${back ? html`<a class="back" href="${link(back)}">${icon('back')}<span>戻る</span></a>` : html`<h1>${title}</h1>`}
  <a class="to-emergency" href="#emergency">${icon('alert')}<span>緊急時</span></a></header>${back ? html`<h1 class="title">${title}</h1>` : ''}<main>${body}</main>`;
const packs = (item, amount) => {
  const n = ceilSafe(amount / (item.packSize || 1));
  return item.packLabel === item.unit && Number(item.packSize) === 1 ? '' : `（${num(item.packSize)}${item.unit}で${num(n)}${item.packLabel}）`;
};
const lotUnit = (stock) => byId('items', stock.itemId)?.packLabel || '個';

function status(item) {
  if (!(item.requiredQty > 0)) return { code: 'none', text: '必要な数なし', mark: '－' };
  const lack = calcShortage(item, S.stocks, homeIds());
  if (lack > 0) return { code: 'short', text: '不足', mark: '！', lack };
  return { code: 'ok', text: '足りています', mark: '✓' };
}
const badge = (st) => html`<span class="badge ${st.code}"><span aria-hidden="true">${st.mark}</span> ${st.text}</span>`;
const expiryText = (date) => {
  const left = daysBetween(localDate(), date);
  return left < 0 ? '期限切れ' : left === 0 ? '今日まで' : `あと${left}日`;
};
const expiryBadge = (date) => {
  const left = daysBetween(localDate(), date);
  return html`<span class="badge ${left < 0 ? 'short' : left <= alertDays() ? 'soon' : 'none'}">${expiryText(date)}</span>`;
};

const noBirth = () => S.members.filter((m) => m.type === 'infant' && !m.birthDate);
const healthMissing = () => setting('healthFree', false);

// 起動時アラート。まとめて出し、1件ずつは知らせない
export function alerts() {
  const on = (key) => setting(`alert-${key}`, true);
  const list = [];
  const add = (level, title, text, href) => list.push({ level, title, text, href });
  const names = (rows) => rows.slice(0, 3).join('、') + (rows.length > 3 ? ` ほか${rows.length - 3}件` : '');
  if (on('expiry')) {
    const rows = expiryRows(S.stocks, alertDays());
    const today = localDate();
    const over = rows.filter((s) => s.expiryDate < today);
    const soon = rows.filter((s) => s.expiryDate >= today);
    const label = (s) => `${s.itemName} ${s.qty}${lotUnit(s)}（${expiryText(s.expiryDate)}）`;
    if (over.length) add('bad', `期限切れが${over.length}件`, names(over.map(label)), '#expiry');
    if (soon.length) add('warn', `期限が近い品が${soon.length}件`, `${names(soon.map(label))}。ふだんの食事などで使い、買い足しましょう。`, '#expiry');
  }
  if (on('shortage')) {
    const low = activeItems().map((i) => ({ i, r: fillRate(i, S.stocks, homeIds()) })).filter((x) => x.r !== null && x.r < 0.5);
    if (low.length) add('bad', `必要な数の半分に届かない品が${low.length}件`, names(low.sort((a, b) => a.i.priority - b.i.priority).map((x) => `${x.i.name}（${percent(x.r)}%）`)), '#shop');
  }
  const due = checkSchedule(S.items, S.stocks).filter((c) => c.due <= localDate());
  const checks = due.filter((c) => !c.item.isSize), sizes = due.filter((c) => c.item.isSize);
  if (on('check') && checks.length) add('warn', `点検する品が${checks.length}件`, names(checks.map((c) => `${c.item.name}：${c.item.checkText || '点検する'}`)), '#expiry');
  if (on('size') && sizes.length) add('warn', 'サイズを見直す時期です', names(sizes.map((c) => c.item.name)), '#expiry');
  if (on('size')) S.members.filter((m) => m.type === 'infant' && ageMonths(m.birthDate) >= 18).forEach((m) =>
    add('warn', `${m.name}は1歳6か月を過ぎました`, '離乳食を終えていたら、区分を「子ども」に変えると食事とトイレの数に入ります。', `#member/${encodeURIComponent(m.id)}`));
  noBirth().forEach((m) => add('warn', `${m.name}の生年月日が入っていません`, '月齢がわからないため、ミルクと離乳食の数は仮の計算です。', `#member/${encodeURIComponent(m.id)}`));
  if (on('backup') && !isViewer()) {
    const last = setting('lastExportAt', setting('startedAt', localDate()));
    if (daysBetween(last, localDate()) >= 30) add('warn', '控えを書き出しましょう', '前回から30日以上たっています。機種変更や故障のときに元へ戻せます。', '#backup');
  }
  return list;
}

function pillar(id, name) {
  const item = byId('items', id);
  if (!item || item.hidden) return '';
  const total = home().stockDays;
  const perDay = item.isManual ? item.requiredQty / total : perDayFor(item, S.members);
  if (!(perDay > 0)) return '';
  const days = availableAmount(item, S.stocks, homeIds()) / perDay;
  const shown = Math.floor(days * 10 + 1e-6) / 10;
  return html`<a class="pillar c-${item.category}" href="${itemLink(id)}">
    ${buddy(id, days / total)}<span class="pillar-name">${name}</span>
    <span class="pillar-days"><b>${num(Math.min(shown, 999))}</b>日分</span>
    <span class="ticks" style="--n:${Math.min(total, 7)}" aria-hidden="true">${Array.from({ length: total }, (_, i) => html`<i style="--f:${Math.round(Math.max(0, Math.min(1, days - i)) * 100)}%"></i>`)}</span>
  </a>`;
}

export function homeView() {
  const items = activeItems(), ids = homeIds();
  const overall = averageRate(items, S.stocks, ids);
  const short = items.filter((i) => calcShortage(i, S.stocks, ids) > 0).length;
  const list = alerts();
  const next = checkSchedule(S.items, S.stocks).find((c) => c.due > localDate());
  const cats = Object.entries(CATEGORIES).map(([key, name]) => ({ key, name, rate: averageRate(items.filter((i) => i.category === key), S.stocks, ids) })).filter((c) => c.rate !== null);
  return html`<header class="hero"><div class="hero-top"><h1>${home().name}の備え</h1><p>${S.members.length}人で${home().stockDays}日分が目標</p></div>
    <div class="pillars">${pillar('water', '飲み水')}${pillar('staple', '主食')}${pillar('toilet', 'トイレ')}</div></header>
  <main>
    <a class="emergency-button" href="#emergency">${icon('alert')}<span>緊急時モードを開く</span></a>
    ${isViewer() ? html`<p class="note">この端末は「見るだけ」です。${jpDateTime(setting('dataUpdatedAt'))}時点の内容です。</p>` : ''}
    <section><h2>今やること</h2>${list.length ? html`<ul class="alerts">${list.map((a) => html`<li><a class="${a.level}" href="${a.href}"><b>${a.title}</b><span>${a.text}</span></a></li>`)}</ul>`
      : html`<p class="calm">${icon('check')}今すぐやることはありません。${next ? `次の点検は${jpDate(next.due)}（${next.item.name}）です。` : ''}</p>`}</section>
    <section><h2>そろい具合</h2>
      <div class="overall"><p><b>${percent(overall ?? 0)}</b>%<span>全体</span></p><p><b>${short}</b>件<span>不足している品</span></p></div>
      <ul class="cats">${cats.map((c) => html`<li><a class="c-${c.key} fill" style="--f:${percent(c.rate)}%" href="#stock" data-act="filter-category" data-value="${c.key}">
        ${icon(c.key)}<span class="cat-name">${c.name}</span><span class="cat-rate">${percent(c.rate)}%</span></a></li>`)}</ul>
      <p class="hint">家に置いてある、期限内の品だけを数えています。</p></section>
  </main>`;
}

export function itemRow(item) {
  const st = status(item), have = availableAmount(item, S.stocks, homeIds());
  const hasLot = S.stocks.some((s) => s.itemId === item.id && s.qty > 0);
  return html`<li class="item c-${item.category}"><a class="fill" style="--f:${percent(fillRate(item, S.stocks, homeIds()) ?? 0)}%" href="${itemLink(item.id)}"><span class="item-icon">${icon(item.category)}</span>
    <span class="item-main"><b>${item.name}</b><span class="item-nums">${num(have)}${item.unit}${item.requiredQty > 0 ? ` ／ ${num(item.requiredQty)}${item.unit}` : ''}</span>
    <span>${badge(st)}${st.lack ? html`<span class="lack">あと${num(st.lack)}${item.unit}</span>` : ''}</span></span></a>
    <span class="item-buttons edit"><button type="button" data-act="use" data-id="${item.id}" ${hasLot ? '' : html`disabled`}>${icon('minus')}使った</button>
    <button type="button" class="${st.code === 'ok' ? '' : 'strong'}" data-act="buy" data-id="${item.id}">${icon('plus')}買った</button></span></li>`;
}

export function stockList() {
  const ids = homeIds(), word = filters.word.trim();
  const soon = new Set(expiryRows(S.stocks, alertDays()).map((s) => s.itemId));
  const base = filters.status === 'hidden' ? S.items.filter((i) => i.hidden) : activeItems();
  const rows = base.filter((i) => (filters.category === 'all' || i.category === filters.category) &&
    (filters.status !== 'short' || calcShortage(i, S.stocks, ids) > 0) &&
    (filters.status !== 'soon' || soon.has(i.id)) && (!word || i.name.includes(word)));
  return rows.length ? html`<ul class="items">${rows.map(itemRow)}</ul>` : html`<p class="empty">あてはまる品はありません。絞り込みを変えてください。</p>`;
}

export function stockView() {
  return page('在庫', '', html`
    <div class="filters"><div class="segments" role="group" aria-label="状態で絞り込む">${[['all', 'すべて'], ['short', '不足'], ['soon', '期限が近い'], ['hidden', '外した品']].map(([v, l]) =>
      html`<button type="button" data-act="filter-status" data-value="${v}" aria-pressed="${filters.status === v ? 'true' : 'false'}">${l}</button>`)}</div>
      <div class="pair"><label>種類<select id="filter-category">${options([['all', 'すべての種類'], ...Object.entries(CATEGORIES)], filters.category)}</select></label>
      <label>品名でさがす<input id="filter-word" type="search" value="${filters.word}" autocomplete="off"></label></div></div>
    <div id="stock-list">${stockList()}</div>
    <button type="button" class="wide edit" data-act="new-item">${icon('plus')}リストにない品を足す</button>`);
}

const lotName = (s) => `${s.itemName}、${locationName(s.locationId)}${s.expiryDate ? `、期限${jpDate(s.expiryDate)}` : ''}`;
function lotRow(s, { showItem = false } = {}) {
  const item = byId('items', s.itemId);
  const size = Number(s.packSize ?? item?.packSize) || 1;
  return html`<li class="lot"><div><b>${showItem ? html`<a href="${itemLink(s.itemId)}">${s.itemName}</a>` : locationName(s.locationId)}　${num(s.qty)}${item?.packLabel || '個'}</b>
    ${size !== 1 ? html`<span class="sub">1${item?.packLabel || '個'}＝${num(size)}${item?.unit || ''}</span>` : ''}
    <span class="sub">${s.expiryDate ? html`期限 ${jpDate(s.expiryDate)} ${expiryBadge(s.expiryDate)}` : '期限の登録なし'}</span>
    ${s.shopName || s.price ? html`<span class="sub">${s.shopName ?? ''}${s.price ? ` ${num(s.price)}円` : ''}${s.purchaseDate ? `（${jpDate(s.purchaseDate)}に購入）` : ''}</span>` : ''}</div>
    <div class="lot-buttons"><button type="button" class="edit" data-act="use" data-stock="${s.id}" aria-label="${lotName(s)}を使った・捨てた">使った</button><button type="button" class="edit" data-act="move" data-id="${s.id}" aria-label="${lotName(s)}を移す">移す</button><button type="button" class="edit" data-act="adjust" data-id="${s.id}" aria-label="${lotName(s)}を直す">直す</button>
    ${s.expiryDate && s.expiryDate >= localDate() ? html`<button type="button" data-act="calendar" data-id="${s.id}">カレンダーに入れる</button>` : ''}</div></li>`;
}

const sourceText = (key) => S.template?.sources?.[key];

export function itemView(id) {
  const item = byId('items', id);
  if (!item) return page('品目', 'stock', html`<p class="empty">この品は見つかりませんでした。</p>`);
  const st = status(item), have = availableAmount(item, S.stocks, homeIds());
  const lots = S.stocks.filter((s) => s.itemId === id && s.qty > 0).sort((a, b) => (a.expiryDate || '9').localeCompare(b.expiryDate || '9'));
  const outside = lots.filter((s) => byId('locations', s.locationId) && !homeIds().has(s.locationId)).reduce((n, s) => n + lotAmount(s, item), 0);
  const expired = lots.filter((s) => s.expiryDate && s.expiryDate < localDate()).reduce((n, s) => n + lotAmount(s, item), 0);
  const lost = lots.some((s) => !byId('locations', s.locationId));
  const guess = ['milk', 'babyfood'].includes(item.rule) && !item.isManual ? noBirth() : [];
  const check = checkSchedule(S.items, S.stocks).find((c) => c.item.id === id);
  return page(item.name, 'stock', html`
    <section class="summary c-${item.category} fill" style="--f:${percent(fillRate(item, S.stocks, homeIds()) ?? 0)}%"><p class="big">${num(have)}${item.unit}<span>／ ${num(item.requiredQty)}${item.unit}</span></p><p>${badge(st)}${st.lack ? html`<b class="lack">あと${num(st.lack)}${item.unit}${packs(item, st.lack)}</b>` : ''}</p>
      ${item.requiredQty > 0 ? html`<p class="sub">必要な数は${num(item.requiredQty)}${item.unit}${packs(item, item.requiredQty)}。${item.isManual ? '手で決めた数です。' : `${S.members.length}人・${home().stockDays}日分の設定から計算しました。`}</p>` : ''}
      ${expired ? html`<p class="sub">ほかに期限切れが${num(expired)}${item.unit}あります。数に入れていません。</p>` : ''}
      ${outside && !item.countAnywhere ? html`<p class="sub">ほかに家の外や持ち出し袋に${num(outside)}${item.unit}あります。数に入れていません。</p>` : ''}
      ${lost ? html`<p class="note bad">置き場所が消えた在庫があります。数に入れていないので、下の「移す」で場所を選び直してください。</p>` : ''}
      ${guess.length ? html`<p class="note">${guess.map((m) => m.name).join('、')}の生年月日がないため、${item.rule === 'milk' ? '1歳未満' : '生後9か月以上'}とみなした仮の数です。家族の画面で生年月日を入れてください。</p>` : ''}
      <div class="buttons edit"><button type="button" class="strong" data-act="buy" data-id="${id}">${icon('plus')}買った</button><button type="button" data-act="use" data-id="${id}" ${lots.length ? '' : html`disabled`}>${icon('minus')}使った</button></div></section>
    <section><h2>場所と期限ごとの在庫</h2>${lots.length ? html`<ul class="lots">${lots.map((s) => lotRow(s))}</ul>` : html`<p class="empty">まだ在庫がありません。${isViewer() ? '' : '「買った」から登録してください。'}</p>`}</section>
    ${check ? html`<section><h2>点検</h2><p>${item.checkText || '点検する'}。次は${jpDate(check.due)}です。${item.lastCheckedAt ? `前回は${jpDate(item.lastCheckedAt)}でした。` : ''}</p><button type="button" class="wide edit" data-act="checked" data-id="${id}">${icon('check')}今日、点検した</button></section>` : ''}
    <section><h2>この品について</h2>${item.note ? html`<p>${item.note}</p>` : ''}
      ${item.source ? html`<p class="sub">出典：${sourceText(item.source)}</p>` : item.isCustom || item.isAuto || item.isManual ? '' : html`<p class="sub">必要な数は一般的な仮の目安です。家庭に合わせて変えてください。</p>`}
      <dl><dt>おすすめの置き場所</dt><dd>${byId('locations', item.recommendedLocation)?.name ?? '指定なし'}</dd><dt>買う店の種類</dt><dd>${item.shopType}</dd><dt>買う順番</dt><dd>${PRIORITIES[item.priority]}</dd>${item.isHealth ? html`<dt>健康情報</dt><dd>家族に送るファイルには、選ばないかぎり入りません</dd>` : ''}</dl>
      <div class="buttons edit"><button type="button" data-act="edit-item" data-id="${id}">必要な数や設定を変える</button>
      <button type="button" data-act="${item.hidden ? 'show-item' : 'hide-item'}" data-id="${id}">${item.hidden ? 'リストに戻す' : 'リストから外す'}</button></div></section>`);
}

export function shopView() {
  const rows = S.shoppingList.filter((r) => filters.priority === 'all' || String(r.priority) === filters.priority);
  const groups = SHOPS.map((shop) => [shop, rows.filter((r) => r.shopType === shop).sort((a, b) => a.priority - b.priority)]).filter(([, l]) => l.length);
  return page('買い物', '', html`
    <p>足りない品と、${alertDays()}日以内に期限が来て足りなくなる品が自動で並びます。</p>
    ${S.shoppingList.length ? html`<div class="segments" role="group" aria-label="買う順番で絞り込む">${[['all', `すべて ${S.shoppingList.length}`], ...Object.entries(PRIORITIES)].map(([v, l]) => html`<button type="button" data-act="filter-priority" data-value="${v}" aria-pressed="${filters.priority === v ? 'true' : 'false'}">${l}</button>`)}</div>` : ''}
    ${groups.map(([shop, list]) => html`<section><h2>${shop}<small>${list.length}品</small></h2><ul class="shopping">${list.map((r) => {
      const item = byId('items', r.itemId);
      const last = S.stocks.filter((s) => s.itemId === r.itemId && s.price).sort(newestFirst)[0];
      return html`<li><button type="button" class="tick edit" data-act="buy" data-id="${r.itemId}" data-qty="${r.qty}" aria-label="${r.itemName}を買った"><span></span></button>
        <div><b>${r.itemName}</b><span class="shop-qty">${num(r.qty)}${item?.packLabel || '個'}${item && Number(item.packSize) !== 1 ? `（1${item.packLabel}＝${num(item.packSize)}${item.unit}）` : ''}</span>
        <span class="sub"><span class="badge ${r.reason === 'short' ? 'short' : 'soon'}">${r.reason === 'short' ? '不足' : 'もうすぐ期限'}</span> ${PRIORITIES[r.priority]}${r.qtyManual ? '、数は手で変更' : ''}</span>
        ${last ? html`<span class="sub">前回 ${last.shopName ?? ''} ${num(last.price)}円</span>` : ''}</div>
        <button type="button" class="small edit" data-act="edit-shop" data-id="${r.id}" aria-label="${r.itemName}の買い方を変える">変える</button></li>`;
    })}</ul></section>`)}
    ${!S.shoppingList.length ? html`<p class="calm">${icon('check')}買い足すものはありません。</p>` : !groups.length ? html`<p class="empty">この順番の品はありません。</p>` : ''}`);
}

const GUIDE = [
  ['玄関付近', '持ち出し袋、靴、ヘルメット、携帯ライト', 'すぐ持ち出せます。避難経路をふさがず、上に物を積まないでください。'],
  ['寝室の枕元・ベッド下', '懐中電灯、スリッパや靴、笛、眼鏡', '夜の地震でガラスから足を守ります。手が届く位置に置きます。'],
  ['キッチン', '水、食料、カセットこんろ', 'ふだん使いながら備えられます。重い物は腰より下の棚へ。'],
  ['トイレ・洗面所', '簡易トイレ、処理袋、衛生用品', '断水してもすぐ使えます。'],
  ['物置・押入れ', '毛布、予備の簡易トイレ', 'かさばる物を長く置けます。'],
  ['複数の部屋', '水、ライト、電池', '1か所が使えなくなっても、ほかから取り出せます。'],
  ['車・職場・学校', '水、軽食、歩きやすい靴、モバイルバッテリー', '外出先や帰れないときに使います。車内は高温になるため、置いてよい品か表示を確かめてください。']
];

const PLACE_LOOK = { 'loc-entrance': ['door', 'food'], 'loc-bedroom': ['bed', 'baby'], 'loc-kitchen': ['cooking', 'cooking'], 'loc-toilet': ['toilet', 'toilet'], 'loc-storage': ['stock', 'living'],
  home: ['home', 'safety'], bag: ['living', 'food'], offsite: ['places', 'water'] };
export function placesView() {
  const count = (id) => S.stocks.filter((s) => s.locationId === id && s.qty > 0).length;
  const advice = concentrated(S.items, S.stocks, homeIds());
  return page('場所', '', html`
    ${advice.length ? html`<section><h2>分けて置きましょう</h2><ul class="alerts">${advice.map((a) => html`<li><a class="warn" href="${itemLink(a.item.id)}"><b>${a.item.name}が${locationName(a.locationId)}だけにあります</b><span>その部屋に入れないと使えません。一部を別の部屋へ移すと安心です。</span></a></li>`)}</ul></section>` : ''}
    ${Object.entries(KINDS).map(([kind, name]) => {
      const list = S.locations.filter((l) => l.kind === kind);
      return list.length ? html`<section><h2>${name}</h2><ul class="links">${list.map((l) => html`<li><a href="#place/${encodeURIComponent(l.id)}"><i class="tile c-${(PLACE_LOOK[l.id] || PLACE_LOOK[kind])[1]}">${icon((PLACE_LOOK[l.id] || PLACE_LOOK[kind])[0])}</i><span><b>${l.name}</b>${l.detail ? html`<span class="sub">${l.detail}</span>` : ''}</span><span>${count(l.id)}件</span>${icon('next')}</a></li>`)}</ul></section>` : '';
    })}
    <button type="button" class="wide edit" data-act="edit-place">${icon('plus')}場所を足す</button>
    <section><h2>置き場所の目安</h2><dl class="guide">${GUIDE.map(([place, things, why]) => html`<dt>${place}</dt><dd><b>${things}</b><span>${why}</span></dd>`)}</dl></section>`);
}

const photoList = (ownerId, kinds) => html`<div class="photos">${photosOf(ownerId).map((p) => html`<figure><a href="#photo/${encodeURIComponent(p.id)}"><img src="${photoUrl(p)}" alt="${p.kind}"></a><figcaption>${p.kind}</figcaption></figure>`)}</div>
  <div class="buttons">${kinds.map((k) => html`<label class="file">${icon('plus')}${k}の写真<input type="file" accept="image/*" data-photo="${ownerId}" data-kind="${k}"></label>`)}</div>
  <p class="hint">写真はこの端末の中だけに保存します。書き出しファイルには入らないので、元の写真も残してください。</p>`;

export function placeView(id) {
  const place = byId('locations', id);
  if (!place) return page('場所', 'places', html`<p class="empty">この場所は見つかりませんでした。</p>`);
  const lots = S.stocks.filter((s) => s.locationId === id && s.qty > 0);
  return page(place.name, 'places', html`<p>${KINDS[place.kind]}${place.detail ? `。${place.detail}` : ''}</p>
    ${place.kind !== 'home' ? html`<p class="hint">ここにある品は、家の「そろい具合」には数えません。</p>` : ''}
    <section><h2>ここにあるもの</h2>${lots.length ? html`<ul class="lots">${lots.map((s) => lotRow(s, { showItem: true }))}</ul>` : html`<p class="empty">まだ何もありません。</p>`}</section>
    <section><h2>写真</h2>${photoList(id, ['場所'])}</section>
    <div class="buttons edit"><button type="button" data-act="edit-place" data-id="${id}">名前やメモを変える</button><button type="button" data-act="remove-place" data-id="${id}">この場所を消す</button></div>`);
}

export function photoView(id) {
  const photo = byId('photos', id);
  if (!photo) return page('写真', 'home', html`<p class="empty">写真は見つかりませんでした。</p>`);
  return html`<header class="bar"><button type="button" class="back" data-act="history-back">${icon('back')}<span>戻る</span></button><h1>${photo.kind}</h1></header>
    <main class="photo-full"><div class="photo-scroll"><img src="${photoUrl(photo)}" alt="${photo.kind}"></div><p class="hint">${jpDate(photo.addedAt)}に登録。指で動かせます。</p><button type="button" data-act="remove-photo" data-id="${id}">この写真を消す</button></main>`;
}

export function moreView() {
  const rows = [['family', '家族と持ち出し袋', '薬・アレルギーなどの登録、袋の中身', 'family', 'water'], ['evac', '避難場所と連絡先', '避難所、集合場所、171の使い方', 'places', 'toilet'], ['expiry', '期限と点検', '期限が近い順の一覧、点検の記録', 'clock', 'food'],
    ['history', '記録の一覧', '買った・使ったの記録と修正', 'history', 'safety'], ['print', '紙に印刷する', '電池が切れたときの控え', 'print', 'power'], ['backup', '控えと家族への共有', 'ファイルの書き出し・読み込み', 'share', 'baby'], ['settings', '設定', '日数、知らせ方、文字の大きさ', 'settings', 'living']];
  return page('その他', '', html`<ul class="links tall menu">${rows.map(([p, t, d, ic, c]) => html`<li><a href="#${p}"><i class="tile c-${c}">${icon(ic)}</i><span><b>${t}</b><span class="sub">${d}</span></span>${icon('next')}</a></li>`)}</ul>`);
}

export function expiryView() {
  const rows = expiryRows(S.stocks), checks = checkSchedule(S.items, S.stocks);
  const future = rows.filter((s) => s.expiryDate >= localDate());
  return page('期限と点検', 'more', html`
    <section><h2>期限が近い順</h2>${rows.length ? html`<ul class="lots">${rows.map((s) => html`<li class="lot ${s.expiryDate < localDate() ? 'expired' : ''}"><div><b><a href="${itemLink(s.itemId)}">${s.itemName}</a>　${num(s.qty)}${lotUnit(s)}</b><span class="sub">${jpDate(s.expiryDate)} ${expiryBadge(s.expiryDate)}</span><span class="sub">${locationName(s.locationId)}</span></div>
      <div class="lot-buttons edit"><button type="button" data-act="use" data-stock="${s.id}" aria-label="${lotName(s)}を使った・捨てた">使った・捨てた</button></div></li>`)}</ul>
      ${future.length ? html`<button type="button" class="wide" data-act="calendar-all">期限をまとめてカレンダーに入れる</button><p class="hint">30日前と7日前の朝9時に知らせる予定として入ります。機種によって動きが違うことがあるので、入ったあとに一度確かめてください。薬などの品名は、カレンダーには出しません。</p>` : ''}`
      : html`<p class="empty">期限のある在庫はまだありません。</p>`}</section>
    <section><h2>点検の予定</h2>${checks.length ? html`<ul class="lots">${checks.map(({ item, due }) => html`<li class="lot"><div><b><a href="${itemLink(item.id)}">${item.name}</a></b><span class="sub">${item.checkText || '点検する'}</span><span class="sub">${jpDate(due)} <span class="badge ${due <= localDate() ? 'soon' : 'none'}">${due <= localDate() ? '点検の時期です' : `あと${daysBetween(localDate(), due)}日`}</span></span></div>
      <div class="lot-buttons edit"><button type="button" data-act="checked" data-id="${item.id}">点検した</button></div></li>`)}</ul>` : html`<p class="empty">懐中電灯やラジオなどの在庫を登録すると、ここに予定が出ます。</p>`}</section>`);
}

export function historyView() {
  const logs = [...S.logs].sort((a, b) => b.at.localeCompare(a.at));
  const where = (l) => l.action === 'move' ? `${locationName(l.fromLocationId)}から${locationName(l.toLocationId)}へ` : l.toLocationId ? locationName(l.toLocationId) : l.fromLocationId ? locationName(l.fromLocationId) : '';
  return page('記録の一覧', 'more', html`${logs.length ? html`<ul class="lots">${logs.slice(0, filters.logs).map((l) => html`<li class="lot side ${l.isUndone ? 'undone' : ''}"><div><b>${l.itemName}を${ACTIONS[l.action] ?? '記録した'}　${l.action === 'adjust' ? (l.qty ? `${l.qty > 0 ? '＋' : '－'}${Math.abs(l.qty)}` : '期限など') : num(l.qty)}</b><span class="sub">${jpDateTime(l.at)}${memberName(l.by) ? `　${memberName(l.by)}` : ''}</span><span class="sub">${where(l)}${l.isUndone ? '　取り消し済み' : l.fixedAt ? '　あとで修正' : ''}</span></div>
    ${l.isUndone ? '' : html`<div class="lot-buttons edit"><button type="button" data-act="fix-log" data-id="${l.id}">直す</button></div>`}</li>`)}</ul>
    ${logs.length > filters.logs ? html`<button type="button" class="wide" data-act="more-logs">もっと見る</button>` : ''}` : html`<p class="empty">まだ記録はありません。${isViewer() ? '' : '「買った」「使った」を押すと、ここに残ります。'}</p>`}`);
}

const bagOf = (id) => S.goBags.filter((b) => b.memberId === id);
export function familyView() {
  return page('家族と持ち出し袋', 'more', html`<ul class="links tall">${S.members.map((m, i) => {
    const bag = bagOf(m.id), done = bag.filter((b) => b.isPacked).length;
    return html`<li><a href="#member/${encodeURIComponent(m.id)}">${memberFace(i, m.type)}<span><b>${m.name}</b><span class="sub">${TYPES[m.type]}</span></span><span>袋 ${done}/${bag.length}</span>${icon('next')}</a></li>`;
  })}</ul><button type="button" class="wide edit" data-act="edit-member">${icon('plus')}家族を足す</button>`);
}

export function memberView(id) {
  const m = byId('members', id);
  if (!m) return page('家族', 'family', html`<p class="empty">この家族は見つかりませんでした。</p>`);
  const bag = bagOf(id);
  const total = bag.reduce((n, b) => n + (Number(b.weight) || 0), 0), packed = bag.filter((b) => b.isPacked).reduce((n, b) => n + (Number(b.weight) || 0), 0);
  const max = Number(m.bagMaxWeight) || 0, over = max && total > max * 1000;
  const months = ageMonths(m.birthDate);
  const needs = [...(m.needs || []).filter((c) => NEEDS[c]).map((c) => NEEDS[c].label), ...(m.medicines || []).map((x) => `${x.name}（1日${x.perDay}${x.unit}）`), ...(m.allergies ? [`アレルギー：${m.allergies}`] : [])];
  return page(m.name, 'family', html`<p class="who">${memberFace(S.members.indexOf(m), m.type)}${TYPES[m.type]}${months !== null ? `、${months < 36 ? `${months}か月` : `${Math.floor(months / 12)}歳`}` : ''}</p>
    <section><h2>薬・アレルギーなど</h2>${needs.length ? html`<ul class="plain-list">${needs.map((n) => html`<li>${n}</li>`)}</ul>` : html`<p class="${healthMissing() ? 'note' : 'empty'}">${healthMissing() ? '読み込んだファイルに健康情報が入っていないため、この端末ではわかりません。「ない」という意味ではありません。記録している家族に確かめてください。' : '登録はありません。登録すると、必要な品がリストと袋に入ります。'}</p>`}
      <button type="button" class="wide edit" data-act="edit-member" data-id="${id}">登録内容を変える</button></section>
    <section><h2>持ち出し袋</h2>
      <div class="bag-weight ${over ? 'over' : ''}"><p><b>${kg(total)}</b>kg<span>全部入れたとき</span></p><p><b>${kg(packed)}</b>kg<span>今入っている分</span></p><p>${max ? html`<b>${kg(max * 1000)}</b>kg<span>持てる重さの上限</span>` : html`<span>上限は決まっていません</span>`}</p></div>
      ${m.type === 'infant' ? html`<p class="note">この袋は大人が運びます。自分の袋に、この重さと赤ちゃんの体重が加わります。</p>` : over ? html`<p class="note bad">上限を${kg(total - max * 1000)}kg超えています。中身を減らすか、ほかの人と分けてください。</p>` : ''}
      <ul class="bag">${bag.map((b) => html`<li><label><input type="checkbox" data-bag="${b.id}" ${checked(b.isPacked)} ${isViewer() ? html`disabled` : ''}><span><b>${b.itemName}</b><span class="sub">${num(b.weight)}g${b.isPacked && b.checkedAt ? `　${jpDate(b.checkedAt)}に確認` : ''}</span></span></label><button type="button" class="small edit" data-act="edit-bag" data-id="${b.id}" aria-label="${b.itemName}を変える">変える</button></li>`)}</ul>
      <button type="button" class="wide edit" data-act="edit-bag" data-member="${id}">${icon('plus')}袋に入れる物を足す</button>
      <p class="hint">重さはおおよその仮の数です。はかって直してください。上限の目安は、成人男性15kg・成人女性10kgまで（${sourceText('nishinomiya')}）。高齢の人や子どもは、背負って歩ける重さを試して決めます。</p></section>
    <section><h2>写真</h2>${photoList(id, ['お薬手帳', '保険証'])}</section>
    <button type="button" class="wide edit" data-act="remove-member" data-id="${id}">${m.name}を家族から外す</button>`);
}

const EVAC = { shelter: '避難所', meeting: '家族の集合場所', contact: '連絡先' };
const phoneLink = (phone) => html`<a class="phone" href="tel:${String(phone).replace(/[^\d+#*]/g, '')}">${phone}</a>`;
const steps171 = (n) => html`<ol class="steps"><li><b>171</b> に電話する</li><li>録音は <b>1</b>、聞くときは <b>2</b> を押す</li><li>${n ? html`家族で決めた番号 <b>${n}</b> を押す` : '家族で決めた電話番号を押す'}</li></ol>`;
const phone171 = () => S.evacuation.find((e) => e.type === 'dial171')?.phone;

export function evacView() {
  return page('避難場所と連絡先', 'more', html`${Object.entries(EVAC).map(([type, name]) => html`<section><h2>${name}</h2>
    ${S.evacuation.some((e) => e.type === type) ? html`<ul class="lots">${S.evacuation.filter((e) => e.type === type).map((e) => html`<li class="lot"><div><b>${e.name}</b>${e.address ? html`<span>${e.address}</span>` : ''}${e.phone ? phoneLink(e.phone) : ''}${e.isHub ? html`<span class="sub">家族みんながここへ連絡する人（三角連絡法）</span>` : ''}${e.memo ? html`<span class="sub">${e.memo}</span>` : ''}</div><div class="lot-buttons edit"><button type="button" data-act="edit-evac" data-id="${e.id}">変える</button></div></li>`)}</ul>` : html`<p class="empty">${type === 'contact' ? '家族と、遠くに住む親戚や知人を登録しましょう。被災地どうしの電話がつながらなくても、離れた地域の人を通じて無事を伝え合えることがあります。' : 'まだ登録がありません。圏外でも読めるよう、住所も入れてください。'}</p>`}
    <button type="button" class="wide edit" data-act="edit-evac" data-type="${type}">${icon('plus')}${name}を足す</button></section>`)}
    <section><h2>災害用伝言ダイヤル 171</h2>${steps171(phone171())}<button type="button" class="wide edit" data-act="edit-171">${phone171() ? '家族で決めた番号を変える' : '家族で使う番号を決める'}</button>
      <p>毎月1日と15日、正月三が日、防災週間（8月30日〜9月5日）、防災とボランティア週間（1月15日〜21日）に練習できます。</p>
      <p class="sub">出典：総務省「災害用伝言サービス」（掲載日不明）、埼玉県（2026年9月16日掲載）。どちらも2026年12月27日確認</p>
      <p><a href="https://www.web171.jp/" target="_blank" rel="noopener">災害用伝言板 web171 を開く（通信が必要）</a></p></section>
    <section><h2>ハザードマップ</h2><p><a href="https://disaportal.gsi.go.jp/" target="_blank" rel="noopener">国のハザードマップポータルサイトを開く（通信が必要）</a></p><p>自宅まわりの地図を画面の写しで保存し、ここに登録しておくと圏外でも見られます。</p>${photoList('evacuation', ['ハザードマップ'])}</section>`);
}

export function emergencyView() {
  const of = (type) => S.evacuation.filter((e) => e.type === type);
  const bags = S.locations.filter((l) => l.kind === 'bag');
  const meds = S.items.filter((i) => i.isMedicine);
  const medLots = S.stocks.filter((s) => s.qty > 0 && meds.some((i) => i.id === s.itemId));
  const maps = photosOf('evacuation'), books = S.photos.filter((p) => p.kind === 'お薬手帳');
  const none = (text) => html`<p class="missing">${text}</p>`;
  const spots = (type) => of(type).length ? of(type).map((e) => html`<div class="spot"><b>${e.name}</b>${e.address ? html`<span>${e.address}</span>` : ''}${e.phone ? phoneLink(e.phone) : ''}${e.memo ? html`<span>${e.memo}</span>` : ''}</div>`) : none('登録がありません');
  return html`<header class="em-head"><h1>緊急時モード</h1><a href="#home">閉じる</a></header><main class="em">
    <section><h2>避難所</h2>${spots('shelter')}<p>開いているかは、市区町村の公式情報で確かめてください。</p></section>
    <section><h2>家族の集合場所</h2>${spots('meeting')}</section>
    <section><h2>持ち出し袋の場所</h2>${bags.length ? bags.map((l) => html`<div class="spot"><b>${l.detail || l.name}</b>${l.detail ? html`<span>${l.name}</span>` : ''}</div>`) : none('登録がありません')}</section>
    ${meds.length || books.length || healthMissing() ? html`<section><h2>常備薬の場所</h2>${healthMissing() && !meds.length ? none('この端末には薬の情報が入っていません。家族に確かめてください') : medLots.length ? medLots.map((s) => html`<div class="spot"><b>${locationName(s.locationId)}</b><span>${s.itemName} ${num(s.qty)}${lotUnit(s)}</span>${s.expiryDate && s.expiryDate < localDate() ? html`<span class="missing">期限切れ（${jpDate(s.expiryDate)}まで）</span>` : ''}</div>`) : none('薬の在庫が登録されていません')}${books.map((p) => html`<a class="em-link" href="#photo/${encodeURIComponent(p.id)}">${memberName(p.ownerId)}のお薬手帳を見る</a>`)}</section>` : ''}
    <section><h2>連絡先</h2>${[...of('contact')].sort((a, b) => Number(Boolean(b.isHub)) - Number(Boolean(a.isHub))).map((e) => html`<div class="spot"><b>${e.name}</b>${e.isHub ? html`<span>みんなここへ連絡する</span>` : ''}${e.phone ? phoneLink(e.phone) : ''}${e.memo ? html`<span>${e.memo}</span>` : ''}</div>`)}${of('contact').length ? '' : none('登録がありません')}</section>
    <section><h2>つながらないときは 171</h2>${steps171(phone171())}<a class="em-link" href="tel:171">171に電話する</a><a class="em-link" href="https://www.web171.jp/" target="_blank" rel="noopener">災害用伝言板を開く（通信が必要）</a></section>
    ${maps.length ? html`<section><h2>ハザードマップ</h2>${maps.map((p) => html`<a href="#photo/${encodeURIComponent(p.id)}"><img src="${photoUrl(p)}" alt="ハザードマップ"></a>`)}</section>` : ''}
    <p class="em-date">この内容は ${jpDateTime(setting('dataUpdatedAt'))} 時点のものです。</p></main>`;
}

export const printOptions = { health: false };
export function printView() {
  const lotsAt = (id) => S.stocks.filter((s) => s.locationId === id && s.qty > 0 && (printOptions.health || !(s.isHealth || byId('items', s.itemId)?.isHealth)));
  const known = new Set(S.locations.map((l) => l.id));
  const places = [...S.locations, ...(S.stocks.some((s) => s.qty > 0 && !known.has(s.locationId)) ? [{ id: S.stocks.find((s) => s.qty > 0 && !known.has(s.locationId)).locationId, name: '場所が未設定' }] : [])];
  const health = S.members.filter((m) => m.medicines?.length || m.allergies || m.needs?.length);
  return html`<header class="bar no-print"><a class="back" href="#more">${icon('back')}<span>戻る</span></a><h1>紙に印刷する</h1></header>
    <main><div class="no-print"><label class="check"><input type="checkbox" id="print-health" ${checked(printOptions.health)}><span>薬・アレルギーも印刷する</span></label>
      <button type="button" class="strong wide" data-act="print">印刷・PDF保存の画面を開く</button><p class="hint">下が印刷される内容です。持ち出し袋と冷蔵庫など、2か所に置くと安心です。</p></div>
    <article class="paper"><h1>${home().name}の防災の控え</h1><p>${jpDateTime(setting('dataUpdatedAt'))}時点</p>
      <h2>緊急情報</h2><table><tbody>
      ${S.evacuation.filter((e) => EVAC[e.type]).sort((a, b) => Object.keys(EVAC).indexOf(a.type) - Object.keys(EVAC).indexOf(b.type)).map((e) => html`<tr><th>${EVAC[e.type]}</th><td><b>${e.name}</b>${e.isHub ? '（みんなここへ連絡する）' : ''}<br>${[e.address, e.phone, e.memo].filter(Boolean).join('　')}</td></tr>`)}
      <tr><th>持ち出し袋</th><td>${S.locations.filter((l) => l.kind === 'bag').map((l) => `${l.name}${l.detail ? `（${l.detail}）` : ''}`).join('、') || '登録なし'}</td></tr>
      <tr><th>171の使い方</th><td>171に電話 → 録音は1、再生は2 → ${phone171() || '家族で決めた番号：　　　　　　　　　'}</td></tr></tbody></table>
      ${printOptions.health && health.length ? html`<h2>薬・アレルギーなど</h2><table><tbody>${health.map((m) => html`<tr><th>${m.name}</th><td>${[...(m.medicines || []).map((x) => `${x.name} 1日${x.perDay}${x.unit}`), m.allergies ? `アレルギー：${m.allergies}` : '', ...(m.needs || []).filter((c) => NEEDS[c]).map((c) => NEEDS[c].label)].filter(Boolean).join('、')}</td></tr>`)}</tbody></table>` : ''}
      <h2>在庫と保管場所</h2><table><thead><tr><th>場所</th><th>品名</th><th>数</th><th>期限</th></tr></thead><tbody>
      ${places.flatMap((l) => lotsAt(l.id).map((s, i) => html`<tr><td>${i === 0 ? l.name : ''}</td><td>${s.itemName}</td><td>${num(s.qty)}${lotUnit(s)}</td><td>${s.expiryDate ? s.expiryDate.replaceAll('-', '/') : ''}${s.expiryDate && s.expiryDate < localDate() ? html`<br><b>期限切れ</b>` : ''}</td></tr>`))}</tbody></table>
    </article></main>`;
}

export function backupView() {
  const last = setting('lastExportAt');
  const hidden = [...S.items.filter((i) => i.isHealth && !i.inactive).map((i) => i.name)];
  return page('控えと家族への共有', 'more', html`
    <section class="edit"><h2>家族に送る</h2><p>ファイルを作り、LINEなどで家族に送ります。</p>
      <label class="check"><input type="checkbox" id="share-health"><span>薬・アレルギーなどの健康情報も入れる<small>本人に聞いてから選んでください</small></span></label>
      ${hidden.length ? html`<p class="hint">選ばないと入らないもの：${hidden.join('、')}、家族ごとの薬・アレルギーなどの登録。</p>` : ''}
      <p class="hint">連絡先と避難所は入ります。場所のメモや自分で足した品名に薬の名前を書いた場合は、「健康情報」の印を付けないと入ります。</p>
      <button type="button" class="strong wide" data-act="export-share">家族に送るファイルを作る</button></section>
    <section class="edit"><h2>自分用の控え</h2><p>機種変更や故障のときに元へ戻すためのファイルです。健康情報も全部入るので、人に送らないでください。</p><button type="button" class="wide" data-act="export-own">自分用の控えを作る</button><p class="hint">${last ? `前回は${jpDate(last)}でした。` : 'まだ作っていません。'}月に1回作りましょう。写真は入りません。</p></section>
    <section><h2>ファイルを読み込む</h2><p>この端末の内容が、ファイルの内容と丸ごと入れ替わります。</p><label class="file wide">ファイルを選ぶ<input type="file" id="import-file" accept=".json,application/json,text/plain"></label></section>`);
}

export function settingsView() {
  const toggles = [['expiry', '期限が近い品・期限切れ'], ['shortage', '必要な数の半分に届かない品'], ['check', '電池や充電の点検'], ['size', '服・おむつのサイズ見直し'], ['backup', '月1回の控えづくり']];
  return page('設定', 'more', html`
    <section class="edit"><h2>家と日数</h2><label>家の名前<input id="set-name" value="${home().name}" maxlength="20" autocomplete="off"></label>
      <label>何日分を備えるか<select id="set-days">${options([[3, '3日分'], [7, '7日分'], [14, '14日分']], home().stockDays)}</select></label></section>
    <section><h2>この端末</h2><label>使う人（記録に名前が残ります）<select data-setting="me">${options([['', '決めない'], ...S.members.map((m) => [m.id, m.name])], setting('me', ''))}</select></label>
      <label class="check"><input type="checkbox" data-setting="viewer" ${checked(isViewer())}><span>見るだけにする<small>記録する人は1人に決め、ほかの家族の端末はこれを入れます</small></span></label>
      <label class="check"><input type="checkbox" data-setting="large" ${checked(setting('large', false))}><span>文字を大きくする</span></label>
      <label class="check"><input type="checkbox" data-setting="furigana" ${checked(setting('furigana', false))}><span>ふりがなを付ける<small>画面の主な言葉に付きます。自分で入れた名前などには付きません</small></span></label></section>
    <section><h2>アプリを開いたときに知らせること</h2>${toggles.map(([k, l]) => html`<label class="check"><input type="checkbox" data-setting="alert-${k}" ${checked(setting(`alert-${k}`, true))}><span>${l}</span></label>`)}
      <label>期限を知らせる時期<select data-setting="alertDays">${options([[14, '14日前から'], [30, '30日前から'], [60, '60日前から']], alertDays())}</select></label></section>
    <section><h2>必要な数の出典</h2><ul class="plain-list">${Object.values(S.template?.sources || {}).map((t) => html`<li>${t}</li>`)}</ul><p class="hint">どれも一般的な目安です。家族や地域に合わせて、品ごとに変えられます。</p></section>
    <section><h2>この端末の記録を全部消す</h2><p>元に戻せません。先に控えを作ってください。</p><button type="button" class="danger-button" data-act="erase">全部消す</button></section>`);
}
