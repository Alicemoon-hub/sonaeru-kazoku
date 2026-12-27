// 画面づくりの部品。html`...` は値を必ず無害化してから差し込む
class Raw { constructor(text) { this.text = text; } toString() { return this.text; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const part = (v) => {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.text;
  if (Array.isArray(v)) return v.map(part).join('');
  return String(v).replace(/[&<>"']/g, (c) => ESC[c]);
};
export const html = (strings, ...values) =>
  new Raw(strings.reduce((out, s, i) => out + part(values[i - 1]) + s));

const PATHS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6',
  stock: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
  shop: 'M3 5h2.5l2.2 10.5h10L20 8H6.3M9 20h.01M17 20h.01',
  places: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  more: 'M4 7h16M4 12h16M4 17h16',
  water: 'M12 3.5c3.5 4.3 5.5 7.2 5.5 10a5.5 5.5 0 0 1-11 0c0-2.8 2-5.7 5.5-10z',
  food: 'M3.5 11h17a8.5 8.5 0 0 1-5 7.5V20h-7v-1.5a8.5 8.5 0 0 1-5-7.5zM9 8c-1-1.5 1-2.5 0-4M14 8c-1-1.5 1-2.5 0-4',
  cooking: 'M12 3c1 3.5 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.5 1 2 1.8 2C11.5 8.5 10.5 6 12 3zM6 21h12',
  toilet: 'M6 4h4v7H6zM6 11h13c0 3.5-2 5.5-4.5 6v3H8.5v-3C7 16 6 14 6 11z',
  power: 'M8 3h8v5l-2 3v10h-4V11L8 8zM8 8h8M12 14v2',
  baby: 'M9 3h6v3H9zM8 6h8l1 4v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9zM10 12h4M10 16h4',
  health: 'M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z',
  safety: 'M4 16a8 8 0 0 1 16 0M2.5 16h19v2.5h-19zM10 8.5V13M14 8.5V13',
  living: 'M4 9h16v11H4zM8 9V6a4 4 0 0 1 8 0v3M9 13h6',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5', alert: 'M12 4l9 16H3zM12 10v5M12 17.5h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2'
};
export const icon = (name) =>
  html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name] || PATHS.living}"/></svg>`;

const sheet = () => document.getElementById('sheet');
export function openSheet(title, body, { danger = false } = {}) {
  const el = sheet();
  el.innerHTML = html`<div class="sheet-head"><h2 id="sheet-title">${title}</h2>
    <button type="button" class="plain" data-act="close-sheet">閉じる</button></div>
    <div class="sheet-body ${danger ? 'danger' : ''}">${body}</div>`.text;
  if (!el.open) el.showModal();
  el.scrollTop = 0;
  document.dispatchEvent(new CustomEvent('rendered', { detail: el }));
}
export function closeSheet() { if (sheet().open) sheet().close(); }

let timer;
export function toast(message, isError = false) {
  // ダイアログの裏に隠れないよう、開いているときはその中に出す
  const el = document.getElementById('toast');
  (sheet().open ? sheet() : document.body).append(el);
  el.textContent = message;
  el.className = isError ? 'show error' : 'show';
  clearTimeout(timer);
  timer = setTimeout(() => { el.className = ''; }, isError ? 7000 : 3500);
}

export const jpDate = (t) => {
  if (!t) return '';
  const [y, m, d] = t.split('-').map(Number);
  return `${y}年${m}月${d}日`;
};
export const jpDateTime = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '記録なし';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}時${String(d.getMinutes()).padStart(2, '0')}分`;
};
export const num = (n) => Number(n).toLocaleString('ja-JP', { maximumFractionDigits: 1 });
export const kg = (g) => (g / 1000).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const options = (pairs, selected) =>
  pairs.map(([value, label]) => html`<option value="${value}" ${String(value) === String(selected) ? html`selected` : ''}>${label}</option>`);
export const checked = (on) => (on ? html`checked` : '');
