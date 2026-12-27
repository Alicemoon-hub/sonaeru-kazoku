// 入力画面（下から出るシート）の中身
import { S, TYPES, KINDS, CATEGORIES, SHOPS, PRIORITIES, NEEDS, byId, locationName } from './store.js';
import { localDate, newestFirst } from './calc.js';
import { ACTIONS } from './actions.js';
import { html, icon, jpDate, num, options, checked, openSheet } from './ui.js';

const UNITS = ['錠', '包', '回', '枚', 'mL', '個'];
const placeOptions = (selected) => Object.entries(KINDS).map(([kind, name]) => {
  const list = S.locations.filter((l) => l.kind === kind);
  return list.length ? html`<optgroup label="${name}">${options(list.map((l) => [l.id, l.name]), selected)}</optgroup>` : '';
});
const submit = (label) => html`<p class="form-error" role="alert"></p><button type="submit" class="strong wide">${label}</button>`;

export function expiryFields(value, kind = value ? 'day' : 'none') {
  const [y, m] = (value || '').split('-');
  return html`<fieldset class="expiry"><legend>期限</legend><div class="segments">${[['day', '年月日'], ['month', '年月だけ'], ['none', 'なし']].map(([v, l]) =>
    html`<label><input type="radio" name="expiryKind" value="${v}" ${checked(kind === v)}><span>${l}</span></label>`)}</div>
    <input type="date" name="expiryDay" value="${value || ''}" aria-label="期限の年月日" max="2099-12-31" class="for-day">
    <span class="for-month month-pair"><input type="number" name="expiryYear" inputmode="numeric" min="2000" max="2099" placeholder="${localDate().slice(0, 4)}" value="${y || ''}" aria-label="期限の年"><span>年</span>
    <input type="number" name="expiryMonth" inputmode="numeric" min="1" max="12" placeholder="1〜12" value="${m ? Number(m) : ''}" aria-label="期限の月"><span>月（月末までとして記録）</span></span></fieldset>`;
}

export function buyForm(itemId, qty = 1) {
  const item = byId('items', itemId);
  const lastLot = [...S.stocks].filter((s) => s.itemId === itemId).sort(newestFirst)[0];
  const place = byId('locations', lastLot?.locationId) ? lastLot.locationId : item.recommendedLocation;
  openSheet(`${item.name}を買った`, html`<form data-form="buy" data-id="${itemId}" novalidate>
    <div class="pair"><label>数（${item.packLabel || '個'}）<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="${qty}" required></label>
    <label>1${item.packLabel || '個'}あたりの量（${item.unit}）<input name="packSize" type="number" inputmode="decimal" min="0" step="any" value="${lastLot?.packSize ?? item.packSize}" required></label></div>
    ${expiryFields('', item.hasExpiry ? 'day' : 'none')}
    <label>置き場所<select name="locationId" required>${placeOptions(place)}</select></label>
    <details><summary>買った日・店・価格も残す</summary><label>買った日<input name="purchaseDate" type="date" value="${localDate()}" max="${localDate()}"></label>
      <label>店の名前<input name="shopName" maxlength="40" value="" autocomplete="off"></label><label>1${item.packLabel || '個'}の価格（円）<input name="price" type="number" inputmode="numeric" min="0" step="1"></label></details>
    <label class="check"><input type="checkbox" name="again"><span>保存したら、同じ品を続けて入れる<small>期限や場所が違うものがあるとき</small></span></label>${submit('在庫に入れる')}</form>`);
}

const lotLabel = (s) => `${locationName(s.locationId)}　${num(s.qty)}個　${s.expiryDate ? `期限${jpDate(s.expiryDate)}` : '期限なし'}`;
export function useForm({ itemId, stockId }) {
  const chosen = stockId && byId('stocks', stockId);
  const id = chosen ? chosen.itemId : itemId;
  const item = byId('items', id);
  const today = localDate();
  const lots = S.stocks.filter((s) => s.itemId === id && s.qty > 0)
    .sort((a, b) => (a.expiryDate || '9').localeCompare(b.expiryDate || '9'));
  // 期限内で一番近いものを先に選んでおく。期限切れは「捨てた」になりやすいので先には選ばない
  const first = chosen || lots.find((s) => !s.expiryDate || s.expiryDate >= today) || lots[0];
  if (!first) return;
  const expired = first.expiryDate && first.expiryDate < today;
  openSheet(`${item?.name ?? first.itemName}を減らす`, html`<form data-form="use" novalidate>
    <fieldset><legend>どれを</legend><div class="choices">${lots.map((s) => html`<label><input type="radio" name="stockId" value="${s.id}" ${checked(s.id === first.id)}><span>${lotLabel(s)}</span></label>`)}</div></fieldset>
    <fieldset><legend>どうした</legend><div class="segments">${['use', 'discard', 'give'].map((a) => html`<label><input type="radio" name="action" value="${a}" ${checked(a === (expired ? 'discard' : 'use'))}><span>${ACTIONS[a]}</span></label>`)}</div></fieldset>
    <label>数（${item?.packLabel || '個'}）<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="1" required></label>${submit('在庫から減らす')}</form>`);
}

export function moveForm(id) {
  const s = byId('stocks', id);
  openSheet(`${s.itemName}を移す`, html`<form data-form="move" data-id="${id}" novalidate><p>今の場所：${lotLabel(s)}</p>
    <label>移す先<select name="locationId">${placeOptions('')}</select></label>
    <label>数<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="${s.qty}" required></label>${submit('移す')}</form>`);
}

export function adjustForm(id) {
  const s = byId('stocks', id), item = byId('items', s.itemId);
  openSheet(`${s.itemName}の在庫を直す`, html`<form data-form="adjust" data-id="${id}" novalidate><p>数えた結果と違うときや、入力をまちがえたときに使います。</p>
    <div class="pair"><label>今ある数（${item?.packLabel || '個'}）<input name="qty" type="number" inputmode="numeric" min="0" step="1" value="${s.qty}" required></label>
    <label>1${item?.packLabel || '個'}あたりの量（${item?.unit || ''}）<input name="packSize" type="number" inputmode="decimal" min="0" step="any" value="${s.packSize ?? item?.packSize}" required></label></div>
    ${expiryFields(s.expiryDate)}
    <label>買った日<input name="purchaseDate" type="date" value="${s.purchaseDate || ''}" max="${localDate()}"></label><label>店の名前<input name="shopName" maxlength="40" value="${s.shopName || ''}" autocomplete="off"></label>
    <label>1${item?.packLabel || '個'}の価格（円）<input name="price" type="number" inputmode="numeric" min="0" value="${s.price ?? ''}"></label>${submit('直して保存')}</form>`);
}

export function fixLogForm(id) {
  const log = byId('logs', id);
  openSheet('記録を直す', html`<p>${log.itemName}を${ACTIONS[log.action]}記録です。直すと在庫の数も変わります。</p>
    ${log.action === 'adjust' ? '' : html`<form data-form="fix-log" data-id="${id}" novalidate><label>正しい数<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="${log.qty}" required></label>${submit('数を直す')}</form>`}
    <button type="button" class="wide" data-act="undo-log" data-id="${id}">この記録を取り消す</button>`);
}

export function itemForm(id) {
  const i = id ? byId('items', id) : { category: 'living', unit: '個', packSize: 1, requiredQty: 1, isManual: true, shopType: 'スーパー', priority: 2, recommendedLocation: S.locations[0]?.id };
  const auto = id && i.rule !== 'manual';
  openSheet(id ? `${i.name}の設定` : 'リストにない品を足す', html`<form data-form="item" data-id="${id || ''}" novalidate>
    ${i.isAuto ? html`<p class="hint">名前と1日の量は、家族の登録から入っています。変えるときは家族の画面で直してください。</p>` : html`<label>品名<input name="name" value="${i.name || ''}" maxlength="40" required autocomplete="off"></label>
    <label>種類<select name="category">${options(Object.entries(CATEGORIES), i.category)}</select></label>`}
    ${auto ? html`<fieldset><legend>必要な数</legend><div class="choices"><label><input type="radio" name="mode" value="auto" ${checked(!i.isManual)}><span>家族と日数から計算する</span></label><label><input type="radio" name="mode" value="manual" ${checked(i.isManual)}><span>自分で決める</span></label></div></fieldset>` : ''}
    <div class="pair"><label class="manual-qty">自分で決める数${id ? `（${i.unit}）` : ''}<input name="requiredQty" type="number" inputmode="decimal" min="0" step="any" value="${i.requiredQty}"></label>
    ${id ? '' : html`<label>数え方<input name="unit" value="${i.unit}" maxlength="6" placeholder="個、本、Lなど"></label>`}</div>
    ${i.isAuto ? '' : html`<label>買うときの1個あたりの量<input name="packSize" type="number" inputmode="decimal" min="0" step="any" value="${i.packSize}"></label>`}
    <label>買う店の種類<select name="shopType">${options(SHOPS.map((s) => [s, s]), i.shopType)}</select></label>
    <label>買う順番<select name="priority">${options(Object.entries(PRIORITIES), i.priority)}</select></label>
    <label>おすすめの置き場所<select name="recommendedLocation">${placeOptions(i.recommendedLocation)}</select></label>
    ${i.isAuto ? '' : html`<label>点検の間隔<select name="checkIntervalDays">${options([[0, '点検しない'], [90, '3か月ごと'], [180, '6か月ごと'], ...(i.checkIntervalDays && ![90, 180].includes(i.checkIntervalDays) ? [[i.checkIntervalDays, `${i.checkIntervalDays}日ごと`]] : [])], i.checkIntervalDays || 0)}</select></label>
    <label class="check"><input type="checkbox" name="hasExpiry" ${checked(i.hasExpiry)}><span>期限がある品</span></label>
    <label class="check"><input type="checkbox" name="isHealth" ${checked(i.isHealth)}><span>健康情報の印を付ける<small>薬やアレルギー対応食など。付けないと、家族に送るファイルにこの品名が入ります</small></span></label>`}
    ${submit('保存する')}</form>`);
}

export function shopForm(id) {
  const r = byId('shoppingList', id), item = byId('items', r.itemId);
  openSheet(`${r.itemName}の買い方`, html`<form data-form="shop" data-id="${id}" novalidate><label>今回買う数（${item.packLabel || '個'}）<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="${r.qty}"></label>
    <p class="hint">足りないのは${num(r.need)}${item.packLabel || '個'}です。少しずつ買うときは数を減らしてください。</p>
    <label>買う店の種類<select name="shopType">${options(SHOPS.map((s) => [s, s]), r.shopType)}</select></label><label>買う順番<select name="priority">${options(Object.entries(PRIORITIES), r.priority)}</select></label>${submit('保存する')}</form>`);
}

export function placeForm(id) {
  const l = id ? byId('locations', id) : { kind: 'home' };
  openSheet(id ? `${l.name}を変える` : '場所を足す', html`<form data-form="place" data-id="${id || ''}" novalidate><label>場所の名前<input name="name" value="${l.name || ''}" maxlength="20" required autocomplete="off"></label>
    <label>くわしい位置<input name="detail" value="${l.detail || ''}" maxlength="60" placeholder="例：下駄箱の横、上から2段目" autocomplete="off"></label>
    <label>どこにあるか<select name="kind">${options(Object.entries(KINDS), l.kind)}</select></label><p class="hint">「そろい具合」に数えるのは自宅だけです。</p>${submit('保存する')}</form>`);
}

export const medicineRow = (p, x = {}) => html`<div class="medicine"><label>薬の名前<input name="${p}medName" value="${x.name || ''}" maxlength="40" autocomplete="off"></label><input type="hidden" name="${p}medId" value="${x.id || ''}">
  <label>1日の量<input name="${p}medPerDay" type="number" inputmode="decimal" min="0" step="any" value="${x.perDay ?? ''}"></label><label>単位<select name="${p}medUnit">${options(UNITS.map((u) => [u, u]), x.unit || '錠')}</select></label></div>`;

export function needsFields(m, p = '') {
  return html`<fieldset><legend>必要なもの</legend><div class="chips">${Object.entries(NEEDS).map(([code, n]) => html`<label><input type="checkbox" name="${p}needs" value="${code}" ${checked(m.needs?.includes(code))}><span>${n.label}</span></label>`)}</div></fieldset>
    <label>食べられないもの（アレルギー）<input name="${p}allergies" value="${m.allergies || ''}" maxlength="60" placeholder="例：卵、乳" autocomplete="off"></label>
    <fieldset><legend>毎日飲む薬</legend><div class="medicines">${[...(m.medicines || []), {}].map((x) => medicineRow(p, x))}</div><button type="button" class="small" data-act="add-medicine" data-prefix="${p}">${icon('plus')}薬をもう1つ</button></fieldset>`;
}

export function basicFields(m, p = '') {
  return html`<label>名前・呼び方<input name="${p}name" value="${m.name || ''}" maxlength="20" required autocomplete="off"></label>
    <label>区分<select name="${p}type" data-type-select>${options(Object.entries(TYPES), m.type)}</select></label>
    <label class="birth ${m.type === 'infant' ? '' : 'optional'}">生年月日<input name="${p}birthDate" type="date" value="${m.birthDate || ''}" max="${localDate()}"><small>乳幼児は、ミルクと離乳食の数の計算に使います</small></label>`;
}

export function memberForm(id) {
  const m = id ? byId('members', id) : { type: 'adult' };
  openSheet(id ? `${m.name}の登録` : '家族を足す', html`<form data-form="member" data-id="${id || ''}" novalidate>${basicFields(m)}
    <label>持ち出し袋の重さの上限（kg）<input name="bagMaxWeight" type="number" inputmode="decimal" min="0" max="50" step="0.5" value="${m.bagMaxWeight ?? (id ? '' : 10)}"></label>
    ${needsFields(m)}<p class="hint">書いた内容はこの端末の中だけに保存します。家族に送るファイルには、選ばないかぎり入りません。</p>${submit('保存する')}</form>`);
}

export function bagForm(id, memberId) {
  const b = id ? byId('goBags', id) : { memberId };
  openSheet(id ? b.itemName : '袋に入れる物を足す', html`<form data-form="bag" data-id="${id || ''}" data-member="${b.memberId}" novalidate>
    ${b.isAuto ? html`<p class="hint">薬・アレルギーなどの登録から自動で入っています。</p>` : html`<label>物の名前<input name="itemName" value="${b.itemName || ''}" maxlength="40" required autocomplete="off"></label>`}
    <label>重さ（g）<input name="weight" type="number" inputmode="numeric" min="0" step="1" value="${b.weight ?? ''}"></label>
    ${b.isAuto ? '' : html`<label class="check"><input type="checkbox" name="isHealth" ${checked(b.isHealth)}><span>健康情報の印を付ける<small>家族に送るファイルに入れない</small></span></label>`}${submit('保存する')}</form>
    ${id && !b.isAuto ? html`<button type="button" class="wide" data-act="remove-bag" data-id="${id}">袋の一覧から外す</button>` : ''}`);
}

export function evacForm(id, type) {
  const e = id ? byId('evacuation', id) : { type };
  const contact = e.type === 'contact';
  const names = { shelter: '避難所', meeting: '集合場所', contact: '連絡先' };
  openSheet(id ? `${e.name}を変える` : `${names[e.type]}を足す`, html`<form data-form="evac" data-id="${id || ''}" data-type="${e.type}" novalidate>
    <label>${contact ? '名前' : '場所の名前'}<input name="name" value="${e.name || ''}" maxlength="40" required autocomplete="off"></label>
    ${contact ? '' : html`<label>住所<input name="address" value="${e.address || ''}" maxlength="80" autocomplete="off"></label>`}
    <label>電話番号<input name="phone" type="tel" value="${e.phone || ''}" maxlength="20" autocomplete="off"></label>
    <label>メモ<input name="memo" value="${e.memo || ''}" maxlength="80" placeholder="${contact ? '例：勤務先、つながりやすい時間' : '例：正門の右、行き方'}" autocomplete="off"></label>
    ${contact ? html`<label class="check"><input type="checkbox" name="isHub" ${checked(e.isHub)}><span>家族みんながここへ連絡する人にする<small>遠くに住む親戚や知人が向いています</small></span></label>` : ''}${submit('保存する')}</form>
    ${id ? html`<button type="button" class="wide" data-act="remove-evac" data-id="${id}">消す</button>` : ''}`);
}

export function dialForm() {
  const e = S.evacuation.find((x) => x.type === 'dial171');
  openSheet('171で使う番号', html`<form data-form="dial171" novalidate><p>伝言は電話番号ごとに預かります。家族で同じ番号を1つ決めてください。</p><label>電話番号<input name="phone" type="tel" value="${e?.phone || ''}" maxlength="20" autocomplete="off"></label>${submit('保存する')}</form>`);
}

export function confirmSheet(title, text, act, label, data = {}) {
  openSheet(title, html`<p>${text}</p><div class="buttons"><button type="button" data-act="close-sheet">やめる</button><button type="button" class="danger-button" data-act="${act}" data-id="${data.id || ''}">${label}</button></div>`, { danger: true });
}

export function importSheet(data, known) {
  const when = new Date(data.dataUpdatedAt || data.exportedAt);
  const own = new Date(known || 0);
  openSheet('このファイルを読み込みますか', html`<form data-form="import" novalidate>
    <dl><dt>ファイルの内容</dt><dd>${when.toLocaleString('ja-JP')}時点</dd><dt>家族</dt><dd>${data.members.length}人</dd><dt>在庫</dt><dd>${data.stocks.filter((s) => s.qty > 0).length}件</dd><dt>健康情報</dt><dd>${data.includeHealth ? '入っています' : '入っていません'}</dd></dl>
    ${known ? html`<p class="note bad">この端末の内容は、このファイルの内容と丸ごと入れ替わります。この端末だけで入れた記録は消えます。${data.includeHealth ? '' : '薬・アレルギーなどの健康情報は消えずに残ります。'}</p>${own > when ? html`<p class="note bad">この端末の内容のほうが新しいです（${own.toLocaleString('ja-JP')}時点）。</p>` : ''}` : ''}
    <fieldset><legend>この端末の使い方</legend><div class="choices"><label><input type="radio" name="viewer" value="1" ${checked(!data.includeHealth)}><span>見るだけ（家族の端末）</span></label><label><input type="radio" name="viewer" value="" ${checked(data.includeHealth)}><span>記録もする（機種変更など）</span></label></div></fieldset>
    ${submit('入れ替える')}</form>`);
}
