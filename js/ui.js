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
  door: 'M6 21V3h12v18M3.5 21h17M14.5 12v1.5', bed: 'M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 13a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  family: 'M8.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.6-6 6-6s6 2.4 6 6M16 5a3 3 0 0 1 0 6M17.5 14.5c2.4.6 4 2.6 4 5.5',
  history: 'M6 3h12v18H6zM9.5 8h5M9.5 12h5M9.5 16h3', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  share: 'M12 15V4M8 7.5 12 4l4 3.5M5 13v7h14v-7', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5', alert: 'M12 4l9 16H3zM12 10v5M12 17.5h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2'
};
// 水・おにぎり・トイレットペーパーの顔。備えの割合で表情が変わる。同じことを必ず数字でも書く
const BODY = {
  water: '<path class="b-water" d="M32 4c9 13 22 23 22 37a22 21 0 0 1-44 0C10 27 23 17 32 4z"/>',
  staple: '<path class="b-white" d="M32 7c5 0 8 3 11 8l14 27c4 8-1 15-9 15H16c-8 0-13-7-9-15l14-27c3-5 6-8 11-8z"/><path class="b-ink" d="M22 47h20v10H22z"/>',
  toilet: '<path class="b-white" d="M10 14h44v38c0 4-10 7-22 7s-22-3-22-7z"/><ellipse class="b-shade" cx="32" cy="14" rx="22" ry="8"/><ellipse class="b-ink" cx="32" cy="14" rx="7" ry="2.6"/>'
};
const FACE = {
  good: '<path d="M20 36q3-4 6 0M38 36q3-4 6 0M27 40q5 5 10 0"/>',
  half: '<path d="M23 34v2M41 34v2M28 41q4 2.5 8 0"/>',
  low: '<path d="M23 35v2M41 35v2M19.5 30l5-1.5M44.5 30l-5-1.5M28 43q4-3.5 8 0"/>'
};
export const buddy = (kind, rate) => {
  const mood = rate >= 1 ? 'good' : rate >= 0.5 ? 'half' : 'low';
  return new Raw(`<svg class="buddy ${mood}" viewBox="0 0 64 64" aria-hidden="true">${BODY[kind]}<g class="b-cheek"><circle cx="17.5" cy="41" r="3.2"/><circle cx="46.5" cy="41" r="3.2"/></g><g class="b-face">${FACE[mood]}</g></svg>`);
};
// 家族の丸い顔。色は並び順で決める
const FACE_COLORS = ['water', 'food', 'safety', 'toilet', 'baby', 'power', 'cooking', 'living'];
const EXTRA = { infant: '<path d="M32 21c-4-4-2-8 1-7s2 4-1 4"/>', elder: '<circle cx="23" cy="35" r="6.5"/><circle cx="41" cy="35" r="6.5"/><path d="M29.5 35h5"/>' };
export const memberFace = (i, type) => new Raw(`<svg class="member-face c-${FACE_COLORS[Math.max(0, i) % FACE_COLORS.length]}" viewBox="8 12 48 48" aria-hidden="true"><circle class="m-skin" cx="32" cy="36" r="24"/><g class="b-face">${FACE.good}</g><g class="b-face thin">${EXTRA[type] || ''}</g></svg>`);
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
