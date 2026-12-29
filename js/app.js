import {
  S, commit, loadAll, refreshDerived, saveSetting, setting, byId, home, newId, onOtherTab
} from './store.js';
import { clearAll } from './db.js';
import { buy, takeOut, move, adjust, fixLog, saveMember, removeMember, removeLocation, setDays } from './actions.js';
import { localDate, monthEnd, isDateText } from "./calc.js";
import { downloadBackup, readBackup, loadBackup, downloadCalendar, addPhoto } from './files.js';
import * as V from './views.js';
import * as F from './forms.js';
import * as Z from './wizard.js';
import { html, icon, openSheet, closeSheet, toast } from './ui.js';
import { applyFurigana } from './furigana.js';

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const TABS = [['home', 'ホーム', 'home'], ['stock', '在庫', 'stock'], ['shop', '買い物', 'shop'], ['places', '場所', 'places'], ['more', 'その他', 'more']];
const PARENT = { item: 'stock', place: 'places', photo: 'more', member: 'more', family: 'more', evac: 'more', expiry: 'more', history: 'more', print: 'more', backup: 'more', settings: 'more' };
const VIEWS = {
  home: V.homeView, stock: V.stockView, item: V.itemView, shop: V.shopView, places: V.placesView, place: V.placeView, photo: V.photoView,
  more: V.moreView, expiry: V.expiryView, history: V.historyView, family: V.familyView, member: V.memberView, evac: V.evacView,
  emergency: V.emergencyView, print: V.printView, backup: V.backupView, settings: V.settingsView
};

function route() {
  const [name, id] = location.hash.slice(1).split('/');
  let decoded = '';
  try { decoded = decodeURIComponent(id || ''); } catch { /* 壊れたURLはホームへ */ }
  return VIEWS[name] ? [name, decoded] : ['home', ''];
}

// 描き直しても、キーボードや読み上げの位置を元の部品に戻す
function focusKey() {
  const el = document.activeElement;
  if (!el || !app.contains(el)) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const keys = ['act', 'value', 'id', 'stock', 'bag', 'setting'].filter((k) => el.dataset[k]);
  return keys.length ? keys.map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('') : null;
}
function screen(name, id) {
  try { return VIEWS[name](id); } catch (error) {
    console.error(error);
    return html`<header class="bar"><h1>表示できませんでした</h1></header><main><p>この画面の記録に、読めないものがあります。ほかの画面は使えます。</p><p class="hint">${error.message}</p></main>`;
  }
}

let shown = '';
function render() {
  const focus = focusKey();
  const started = Boolean(home());
  const [name, id] = route();
  const key = started ? `${name}/${id}` : `wizard/${Z.W.step}`;
  const top = key === shown ? scrollY : 0;
  const tab = PARENT[name] || name;
  document.body.className = [started ? `view-${name}` : 'wizard', setting('viewer', false) ? 'viewer' : ''].join(' ');
  // 端末の上の帯を、画面のいちばん上の色に合わせる
  document.querySelector('meta[name=theme-color]').content = !started || name === 'home' ? '#d8ceff' : name === 'emergency' ? '#ffd21f' : '#f3efff';
  document.documentElement.classList.toggle('large', setting('large', false));
  app.innerHTML = (started ? html`${screen(name, id)}${name === 'emergency' ? '' : html`<nav class="tabs" aria-label="画面の切り替え">${TABS.map(([path, label, ic]) => html`<a href="#${path}" ${tab === path ? html`aria-current="page"` : ''}>${icon(ic)}<span>${label}</span></a>`)}</nav>`}` : Z.wizardView()).text;
  document.title = `${app.querySelector('h1')?.textContent || ''}｜そなえる家族`;
  if (setting('furigana', false)) applyFurigana(app);
  if (key !== shown) { scrollTo(0, 0); shown = key; } else { scrollTo(0, top); if (focus) app.querySelector(focus)?.focus({ preventScroll: true }); }
}
document.addEventListener('rendered', (e) => { if (setting('furigana', false)) applyFurigana(e.detail); });

const fail = (error, form) => {
  const text = error?.name === 'QuotaExceededError' ? '端末の空き容量が足りず、保存できませんでした' : error?.message || '保存できませんでした';
  const spot = form?.querySelector('.form-error');
  if (spot) { spot.textContent = text; spot.scrollIntoView({ block: 'nearest' }); if (error.field) form.elements[error.field]?.focus(); } else toast(text, true);
};
const done = (message) => { closeSheet(); render(); if (message) toast(message); };

function readExpiry(data) {
  const kind = data.get('expiryKind');
  if (kind === 'day') {
    if (!data.get('expiryDay')) throw new Error('期限を入れるか、「なし」を選んでください');
    return data.get('expiryDay');
  }
  if (kind === 'month') {
    const y = Number(data.get('expiryYear')), m = Number(data.get('expiryMonth'));
    if (!(y >= 2000 && y <= 2099 && m >= 1 && m <= 12)) throw new Error('期限の年と月を確かめてください');
    return monthEnd(`${y}-${m}`);
  }
  return null;
}
const text = (data, key) => String(data.get(key) ?? '').trim();
function readBasic(data, p = '', who = '') {
  const name = text(data, `${p}name`), birthDate = text(data, `${p}birthDate`);
  if (!name) throw Object.assign(new Error(`${who}名前か呼び方を入れてください`), { field: `${p}name` });
  if (birthDate && (!isDateText(birthDate) || birthDate > localDate())) throw new Error(`${name}の生年月日を確かめてください`);
  return { name, type: text(data, `${p}type`), birthDate: birthDate || null };
}
function readNeeds(data, p = '') {
  const ids = data.getAll(`${p}medId`), per = data.getAll(`${p}medPerDay`), units = data.getAll(`${p}medUnit`);
  const medicines = data.getAll(`${p}medName`).flatMap((raw, i) => {
    const name = raw.trim();
    if (!name) { if (per[i]) throw new Error('薬の名前を入れてください'); return []; }
    if (!(Number(per[i]) > 0)) throw new Error(`「${name}」の1日の量を入れてください`);
    return [{ id: ids[i] || newId('m'), name, perDay: Number(per[i]), unit: units[i] }];
  });
  return { needs: data.getAll(`${p}needs`), allergies: text(data, `${p}allergies`), medicines };
}
const amount = (data, key, label) => {
  const n = Number(data.get(key));
  if (data.get(key) === '' || !Number.isFinite(n) || n < 0) throw new Error(`${label}は0以上の数で入れてください`);
  return n;
};
const stockFields = (data) => ({
  qty: data.get('qty'), packSize: data.get('packSize'), expiryDate: readExpiry(data),
  purchaseDate: data.get('purchaseDate') || null, shopName: text(data, 'shopName') || null,
  price: data.get('price') ? amount(data, 'price', '価格') : null
});

const FORMS = {
  async buy(data, form) {
    const itemId = form.dataset.id;
    await buy({ itemId, locationId: data.get('locationId'), ...stockFields(data) });
    done(`${byId('items', itemId).name}を在庫に入れました`);
    if (data.get('again')) { F.buyForm(itemId, 1); sheet.querySelector('[name=again]').checked = true; toast('入れました。続けて次の分を入れてください'); }
  },
  async use(data) {
    const s = byId('stocks', data.get('stockId'));
    await takeOut({ stockId: s.id, qty: data.get('qty'), action: data.get('action') });
    const onList = S.shoppingList.some((r) => r.itemId === s.itemId);
    done(`${s.itemName}を減らしました${onList ? '。買い物リストに入っています' : ''}`);
  },
  async move(data, form) { await move({ stockId: form.dataset.id, qty: data.get('qty'), locationId: data.get('locationId') }); done('移しました'); },
  async adjust(data, form) {
    if (data.get('qty') === '') throw new Error('今ある数を入れてください');
    await adjust({ stockId: form.dataset.id, ...stockFields(data) }); done('在庫を直しました');
  },
  async 'fix-log'(data, form) { await fixLog(form.dataset.id, Number(data.get('qty'))); done('記録と在庫を直しました'); },
  async item(data, form) {
    const id = form.dataset.id;
    const old = id ? byId('items', id) : null;
    const isManual = !old || old.rule === 'manual' || data.get('mode') === 'manual';
    const next = { ...(old || { id: newId('item'), isCustom: true, rule: 'manual', targetTypes: [] }),
      shopType: data.get('shopType'), priority: Number(data.get('priority')), recommendedLocation: data.get('recommendedLocation'), isManual };
    if (isManual) next.requiredQty = amount(data, 'requiredQty', '必要な数');
    if (!old?.isAuto) {
      next.name = text(data, 'name');
      if (!next.name) throw new Error('品名を入れてください');
      next.category = data.get('category');
      next.packSize = amount(data, 'packSize', '1個あたりの量');
      if (!next.packSize) throw new Error('1個あたりの量は0より大きい数で入れてください');
      next.checkIntervalDays = Number(data.get('checkIntervalDays'));
      next.hasExpiry = data.has('hasExpiry');
      next.isHealth = data.has('isHealth');
      if (!old) { next.unit = text(data, 'unit') || '個'; next.packLabel = next.packSize === 1 ? next.unit : '個'; }
    }
    await commit(() => [{ store: 'items', put: next },
      // 品名と健康情報の印は、すでにある在庫と履歴にもそろえる
      ...['stocks', 'logs'].flatMap((store) => S[store].filter((r) => r.itemId === next.id && (r.itemName !== next.name || Boolean(r.isHealth) !== Boolean(next.isHealth)))
        .map((r) => ({ store, put: { ...r, itemName: next.name, isHealth: Boolean(next.isHealth) } })))]);
    done(`${next.name}を保存しました`);
  },
  async shop(data, form) {
    const row = byId('shoppingList', form.dataset.id), item = byId('items', row.itemId);
    const qty = Number(data.get('qty'));
    if (!Number.isInteger(qty) || qty < 1) throw new Error('数は1以上の整数で入れてください');
    await commit(() => [{ store: 'shoppingList', put: { ...row, qty, qtyManual: qty !== row.need } },
      { store: 'items', put: { ...item, shopType: data.get('shopType'), priority: Number(data.get('priority')) } }]);
    done('保存しました');
  },
  async place(data, form) {
    const old = form.dataset.id ? byId('locations', form.dataset.id) : { id: newId('loc') };
    const name = text(data, 'name');
    if (!name) throw new Error('場所の名前を入れてください');
    await commit(() => [{ store: 'locations', put: { ...old, name, detail: text(data, 'detail'), kind: data.get('kind') } }]);
    done('場所を保存しました');
  },
  async member(data, form) {
    const old = form.dataset.id ? byId('members', form.dataset.id) : null;
    const max = data.get('bagMaxWeight');
    const member = { ...(old || { id: newId('member') }), ...readBasic(data), ...readNeeds(data), bagMaxWeight: max ? amount(data, 'bagMaxWeight', '重さの上限') : null };
    await saveMember(member, !old);
    done(`${member.name}を保存しました。必要な数を計算し直しました`);
  },
  async bag(data, form) {
    const old = form.dataset.id ? byId('goBags', form.dataset.id) : { id: newId('bag'), memberId: form.dataset.member, isPacked: false, checkedAt: null, isCustom: true };
    const itemName = old.isAuto ? old.itemName : text(data, 'itemName');
    if (!itemName) throw new Error('物の名前を入れてください');
    const weight = amount(data, 'weight', '重さ');
    await commit(() => [{ store: 'goBags', put: { ...old, itemName, weight, isCustom: !old.isAuto, isHealth: old.isAuto || data.has('isHealth') } }]);
    done('保存しました');
  },
  async evac(data, form) {
    const old = form.dataset.id ? byId('evacuation', form.dataset.id) : { id: newId('evac'), type: form.dataset.type };
    const name = text(data, 'name');
    if (!name) throw new Error('名前を入れてください');
    await commit(() => [{ store: 'evacuation', put: { ...old, name, address: text(data, 'address'), phone: text(data, 'phone'), memo: text(data, 'memo'), isHub: data.has('isHub') } }]);
    done('保存しました');
  },
  async dial171(data) {
    const phone = text(data, 'phone');
    await commit(() => [phone ? { store: 'evacuation', put: { id: 'dial171', type: 'dial171', name: '171の番号', phone } } : { store: 'evacuation', del: 'dial171' }]);
    done('保存しました');
  },
  async import(data) {
    await loadBackup(pendingImport, Boolean(data.get('viewer')));
    const kept = !pendingImport.includeHealth && S.items.some((i) => i.isHealth && !i.inactive);
    pendingImport = null;
    location.hash = '#home';
    done(kept ? '読み込みました。薬などの健康情報は、この端末に前からあった内容のままです' : '読み込みました');
  },
  async wizard(data) {
    readWizard(data, true);
    if (Z.W.step === 1 && !Z.W.members.length) throw new Error('家族を1人以上入れてください');
    if (Z.W.step < 4) { Z.W.step += 1; await Z.saveDraft(); render(); return; }
    await Z.finishWizard();
    location.hash = '#stock';
    render();
    toast(`${S.items.filter((i) => i.requiredQty > 0).length}品のリストができました。家にある物から「買った」で入れてください`);
  }
};

function readWizard(data, strict) {
  const { W } = Z;
  const attempt = (fn, fallback) => { try { return fn(); } catch (error) { if (strict) throw error; return fallback(); } };
  if (W.step === 1) W.members = W.members.map((m, i) => ({ ...m, ...attempt(() => readBasic(data, `${i}-`, `${i + 1}人目の`), () => ({ name: text(data, `${i}-name`), type: data.get(`${i}-type`), birthDate: data.get(`${i}-birthDate`) || null })) }));
  if (W.step === 2) W.members = W.members.map((m, i) => ({ ...m, ...attempt(() => readNeeds(data, `${i}-`), () => ({})) }));
  if (W.step === 3) W.days = Number(data.get('days'));
  if (W.step === 4) { W.places = W.places.map((l, i) => ({ ...l, on: data.has(`place-${i}`) })); W.homeName = text(data, 'homeName') || 'わが家'; W.me = data.get('me'); }
}
const keepWizard = () => { const form = app.querySelector('[data-form=wizard]'); if (form) readWizard(new FormData(form), false); };

let pendingImport = null;
const patchItem = (id, fields) => commit(() => [{ store: 'items', put: { ...byId('items', id), ...fields } }]);
const updateStockList = () => { document.getElementById('stock-list').innerHTML = V.stockList().text; if (setting('furigana', false)) applyFurigana(document.getElementById('stock-list')); };

const ACTS = {
  'close-sheet': closeSheet,
  'history-back': () => history.back(),
  buy: (d) => F.buyForm(d.id, d.qty || 1),
  use: (d) => F.useForm({ itemId: d.id, stockId: d.stock }),
  move: (d) => F.moveForm(d.id), adjust: (d) => F.adjustForm(d.id), 'fix-log': (d) => F.fixLogForm(d.id),
  'undo-log': async (d) => { await fixLog(d.id, 0); done('記録を取り消し、在庫を戻しました'); },
  'new-item': () => F.itemForm(), 'edit-item': (d) => F.itemForm(d.id), 'edit-shop': (d) => F.shopForm(d.id),
  'hide-item': async (d) => {
    if (S.stocks.some((s) => s.itemId === d.id && s.qty > 0)) throw new Error('在庫が残っている品は外せません。先に使った・捨てたを記録してください');
    await patchItem(d.id, { hidden: true }); done('リストから外しました。在庫の「外した品」から戻せます');
  },
  'show-item': async (d) => { await patchItem(d.id, { hidden: false }); done('リストに戻しました'); },
  checked: async (d) => { await patchItem(d.id, { lastCheckedAt: localDate() }); done('点検を記録しました'); },
  calendar: async (d) => { await downloadCalendar([byId('stocks', d.id)]); },
  'calendar-all': async () => { await downloadCalendar(S.stocks.filter((s) => s.qty > 0 && s.expiryDate && s.expiryDate >= localDate())); },
  'filter-status': (d) => { V.filters.status = d.value; render(); },
  'filter-priority': (d) => { V.filters.priority = d.value; render(); },
  'filter-category': (d) => { Object.assign(V.filters, { category: d.value, status: 'all', word: '' }); location.hash = '#stock'; },
  'more-logs': () => { V.filters.logs += 40; render(); },
  'edit-place': (d) => F.placeForm(d.id),
  'remove-place': (d) => F.confirmSheet('この場所を消しますか', `「${byId('locations', d.id).name}」と、その写真を消します。`, 'remove-place-yes', '消す', d),
  'remove-place-yes': async (d) => { await removeLocation(d.id); location.hash = '#places'; done('場所を消しました'); },
  'edit-member': (d) => F.memberForm(d.id),
  'remove-member': (d) => F.confirmSheet('家族から外しますか', `${byId('members', d.id).name}の持ち出し袋、薬・アレルギーの登録、お薬手帳などの写真も消えます。`, 'remove-member-yes', '外す', d),
  'remove-member-yes': async (d) => { await removeMember(d.id); location.hash = '#family'; done('外しました。必要な数を計算し直しました'); },
  'add-medicine': (d, el) => { el.previousElementSibling.insertAdjacentHTML('beforeend', F.medicineRow(d.prefix || '').text); },
  'edit-bag': (d) => F.bagForm(d.id, d.member),
  'remove-bag': async (d) => { await commit([{ store: 'goBags', del: d.id }]); done('外しました'); },
  'edit-evac': (d) => F.evacForm(d.id, d.type), 'edit-171': () => F.dialForm(),
  'remove-evac': async (d) => { await commit([{ store: 'evacuation', del: d.id }]); done('消しました'); },
  'remove-photo': (d) => F.confirmSheet('写真を消しますか', '控えのファイルに写真は入っていないので、元に戻せません。', 'remove-photo-yes', '消す', d),
  'remove-photo-yes': async (d) => { await commit([{ store: 'photos', del: d.id }]); closeSheet(); history.back(); toast('写真を消しました'); },
  'export-share': async () => { if (await downloadBackup(document.getElementById('share-health').checked)) done('ファイルを作りました'); },
  'export-own': async () => { if (await downloadBackup('own')) done('控えを作りました'); },
  print: () => window.print(),
  erase: () => openSheet('全部消しますか', html`<p>在庫、家族、連絡先、写真など、この端末の記録がすべて消えます。元に戻せません。</p><label>消すときは「けす」と入れてください<input id="erase-word" autocomplete="off"></label><div class="buttons"><button type="button" data-act="close-sheet">やめる</button><button type="button" class="danger-button" data-act="erase-yes">全部消す</button></div>`, { danger: true }),
  'erase-yes': async () => {
    if (document.getElementById('erase-word').value.trim() !== 'けす') throw new Error('「けす」と入れてください');
    await clearAll(); location.hash = ''; location.reload();
  },
  'wizard-start': () => { Z.W.step = 1; render(); },
  'wizard-back': async () => { keepWizard(); Z.W.step -= 1; await Z.saveDraft(); render(); },
  'wizard-sample': async () => { Z.W.members = Z.sampleMembers(); await Z.saveDraft(); render(); },
  'wizard-add': async () => { keepWizard(); Z.W.members.push(Z.blankMember()); await Z.saveDraft(); render(); [...app.querySelectorAll('.person input[name$=name]')].at(-1).focus(); },
  'wizard-remove': async (d) => { keepWizard(); Z.W.members.splice(Number(d.index), 1); await Z.saveDraft(); render(); }
};

let busy = false; // 二度押しで同じ記録が2件入るのを防ぐ
async function guarded(fn, form) {
  if (busy) return;
  busy = true;
  try { await fn(); } catch (error) { console.error(error); fail(error, form); } finally { busy = false; }
}

async function attemptChange(fn) {
  try { await fn(); } catch (error) { console.error(error); render(); fail(error); }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) { if (el.tagName === 'A') e.preventDefault(); guarded(() => ACTS[el.dataset.act](el.dataset, el)); }
  // 入力の途中で外側に触れて消えないよう、入力画面は「閉じる」でだけ閉じる
  else if (e.target === sheet && !sheet.querySelector('form')) closeSheet();
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  form.querySelector('.form-error').textContent = '';
  guarded(() => FORMS[form.dataset.form](new FormData(form), form), form);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'filter-word') { V.filters.word = e.target.value; updateStockList(); }
  // 数を直したら「自分で決める」に切り替える
  if (e.target.name === 'requiredQty') { const radio = e.target.form.querySelector('[name=mode][value=manual]'); if (radio) radio.checked = true; }
});
document.addEventListener('change', (e) => {
  const el = e.target;
  // 続けてチェックを付けても取りこぼさないよう、二度押し防止は通さない（保存は commit が順番に行う）
  attemptChange(async () => {
    if (el.id === 'filter-category') { V.filters.category = el.value; updateStockList(); }
    else if (el.id === 'print-health') { V.printOptions.health = el.checked; render(); }
    else if (el.id === 'import-file' && el.files[0]) {
      const file = el.files[0]; el.value = '';
      pendingImport = await readBackup(file);
      F.importSheet(pendingImport, home() ? setting('dataUpdatedAt', new Date().toISOString()) : null);
    } else if (el.dataset.photo && el.files[0]) { const file = el.files[0]; el.value = ''; await addPhoto(file, el.dataset.photo, el.dataset.kind); render(); toast('写真を保存しました'); }
    else if (el.dataset.bag) {
      const { bag } = el.dataset, isPacked = el.checked;
      await commit(() => [{ store: 'goBags', put: { ...byId('goBags', bag), isPacked, checkedAt: localDate() } }]); render();
    } else if (el.dataset.setting) { await saveSetting(el.dataset.setting, el.type === 'checkbox' ? el.checked : el.value); render(); }
    else if (el.id === 'set-days') { await setDays(Number(el.value)); toast('必要な数を計算し直しました'); }
    else if (el.id === 'set-name') { await commit(() => [{ store: 'household', put: { ...home(), name: el.value.trim() || 'わが家' } }]); toast('保存しました'); }
    else if (el.closest('[data-form=wizard]') && Z.W.step === 1 && !el.matches('[data-type-select]')) { keepWizard(); await Z.saveDraft(); }
    else if (el.matches('[data-type-select]')) {
      const max = el.closest('form').elements.bagMaxWeight;
      if (max && el.value !== 'adult' && max.value === '10') max.value = '';
      if (max && el.value === 'adult' && !max.value) max.value = '10';
      el.closest('form, .person').querySelectorAll('.birth').forEach((b) => { if (b.closest('.person') === el.closest('.person')) b.classList.toggle('optional', el.value !== 'infant'); });
      if (el.closest('[data-form=wizard]')) { keepWizard(); await Z.saveDraft(); }
    }
  });
});
addEventListener('hashchange', () => { closeSheet(); render(); });
onOtherTab(async () => { await loadAll(); if (!sheet.open && home()) render(); });

// 開いたまま日付が変わると期限の判定が古くなるため、画面に戻ったときに計算し直す
let day = localDate();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || day === localDate() || !home()) return;
  day = localDate();
  await refreshDerived();
  if (!sheet.open) render();
});

async function setupOffline() {
  await navigator.storage?.persist?.();
  if (!('serviceWorker' in navigator)) return;
  const had = Boolean(navigator.serviceWorker.controller);
  await navigator.serviceWorker.register('./sw.js');
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('アプリが新しくなりました。一度閉じて開き直してください'); });
}

async function start() {
  try {
    S.template = await (await fetch('./data/template.json')).json();
    await loadAll();
    if (home()) await refreshDerived(); else Z.startWizard();
    render();
  } catch (error) {
    console.error(error);
    app.innerHTML = html`<main><h1>開けませんでした</h1><p>端末に保存した記録を読めませんでした。アプリを閉じて開き直してください。ブラウザのプライベートモードでは使えません。直らないときは、自分用の控えのファイルを読み込むと元に戻せます。</p><label class="file wide">控えのファイルを読み込む<input type="file" id="import-file" accept=".json,application/json,text/plain"></label><p class="hint">${error?.message}</p></main>`.text;
  }
  setupOffline().catch((error) => console.error('圏外用の準備に失敗しました', error));
}
start();
