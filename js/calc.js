// 画面にもデータベースにも触れない計算だけを置く（テストしやすくするため）

export const pad = (n) => String(n).padStart(2, '0');
export const toDateText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 端末の日付で「今日から days 日後」を YYYY-MM-DD で返す
export function localDate(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateText(d);
}

export function addDays(dateText, days) {
  const [y, m, d] = dateText.split('-').map(Number);
  return toDateText(new Date(y, m - 1, d + days));
}

export function daysBetween(from, to) {
  const utc = (t) => { const [y, m, d] = t.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(to) - utc(from)) / 86400000);
}

export const isDateText = (t) =>
  /^\d{4}-\d{2}-\d{2}$/.test(t ?? '') && addDays(t, 0) === t;

// 年月だけの期限は月末日にする
export function monthEnd(monthText) {
  const [y, m] = monthText.split('-').map(Number);
  return toDateText(new Date(y, m, 0));
}

// 買った日の新しい順。日付がない在庫は最後にする
export const newestFirst = (a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '');

export function ageMonths(birthDate, today = localDate()) {
  if (!isDateText(birthDate) || birthDate > today) return null;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
}

const milkPerDay = (m) => (m === null || m < 12 ? 5 : 0);
const babyfoodPerDay = (m) => (m === null ? 3 : m < 5 ? 0 : m < 7 ? 1 : m < 9 ? 2 : 3);

// 小数の誤差（6/7×6×7 が 36.0000001 になるなど）で1つ多くならないように切り上げる
export const ceilSafe = (n) => Math.ceil(n - 1e-6);

// 1日あたりに必要な量（家族全員分）。日数で増えない品は 0
export function perDayFor(item, members, today) {
  const targets = members.filter((m) => (item.targetTypes || []).includes(m.type));
  const sum = (fn) => targets.reduce((total, m) => total + fn(ageMonths(m.birthDate, today)), 0);
  switch (item.rule) {
    case 'perDay': return (item.perPersonPerDay || 0) * targets.length;
    case 'perWeek': return (item.perPersonPerWeek || 0) / 7 * targets.length;
    case 'milk': return sum(milkPerDay);
    case 'babyfood': return sum(babyfoodPerDay);
    case 'memberDay': return item.perPersonPerDay || 0;
    default: return 0;
  }
}

export function requiredFor(item, members, stockDays, today) {
  if (item.isManual) return Number(item.requiredQty) || 0;
  switch (item.rule) {
    case 'fixed': return item.base || 0;
    case 'perPerson':
      return (item.base || 0) * members.filter((m) => (item.targetTypes || []).includes(m.type)).length;
    default: return ceilSafe(perDayFor(item, members, today) * stockDays);
  }
}

const packOf = (stock, item) => Number(stock.packSize ?? item.packSize) || 1;
export const lotAmount = (stock, item) => Math.max(0, Number(stock.qty) || 0) * packOf(stock, item);

// 期限切れと、自宅以外（持ち出し袋・車・職場・学校）の在庫は数えない
// 現金と書類の控えだけは、持ち出し袋に入れておく品なので場所を問わない（countAnywhere）
export function availableAmount(item, stocks, homeIds, onDate = localDate()) {
  return stocks
    .filter((s) => s.itemId === item.id && (item.countAnywhere || homeIds.has(s.locationId)))
    .filter((s) => !s.expiryDate || s.expiryDate >= onDate)
    .reduce((sum, s) => sum + lotAmount(s, item), 0);
}

const round2 = (n) => Math.round(n * 100) / 100;

export function calcShortage(item, stocks, homeIds, onDate) {
  return round2(Math.max(0, item.requiredQty - availableAmount(item, stocks, homeIds, onDate)));
}

export function fillRate(item, stocks, homeIds) {
  if (!(item.requiredQty > 0)) return null;
  return Math.min(1, availableAmount(item, stocks, homeIds) / item.requiredQty);
}

export function averageRate(items, stocks, homeIds) {
  const rates = items.map((i) => fillRate(i, stocks, homeIds)).filter((r) => r !== null);
  return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
}

// 表示用。99.6% を「100%」と出すと、足りないのに足りているように見えるため切り捨てる
export const percent = (rate) => Math.floor(rate * 100 + 1e-6);

export function isActive(item) { return !item.hidden && !item.inactive; }

// 不足と「あと days 日のうちに期限が来て足りなくなる分」を買い物リストにする
export function buildShopping(items, stocks, homeIds, days, previous) {
  const old = new Map(previous.map((r) => [r.itemId, r]));
  const limit = localDate(days + 1);
  return items.filter(isActive).flatMap((item) => {
    const later = calcShortage(item, stocks, homeIds, limit);
    if (later <= 0) return [];
    const now = calcShortage(item, stocks, homeIds);
    const need = ceilSafe(later / (item.packSize || 1));
    const before = old.get(item.id);
    const keepManual = before?.qtyManual && before.need === need;
    return [{
      id: `shop-${item.id}`, itemId: item.id, itemName: item.name,
      need, qty: keepManual ? before.qty : need, qtyManual: Boolean(keepManual),
      reason: now > 0 ? 'short' : 'expiring',
      shopType: item.shopType || 'その他', priority: item.priority || 2,
      price: null, isDone: false, isHealth: Boolean(item.isHealth)
    }];
  });
}

export function checkSchedule(items, stocks) {
  return items.filter((i) => isActive(i) && i.checkIntervalDays > 0).flatMap((item) => {
    const lots = stocks.filter((s) => s.itemId === item.id && s.qty > 0);
    if (!lots.length) return [];
    const bought = lots.map((s) => s.purchaseDate).filter(isDateText).sort()[0];
    const base = isDateText(item.lastCheckedAt) ? item.lastCheckedAt : bought || localDate();
    return [{ item, due: addDays(base, item.checkIntervalDays) }];
  }).sort((a, b) => a.due.localeCompare(b.due));
}

export function expiryRows(stocks, untilDays = null) {
  const limit = untilDays === null ? null : localDate(untilDays);
  return stocks
    .filter((s) => s.qty > 0 && s.expiryDate && (limit === null || s.expiryDate <= limit))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

// 分散して置きたい品が、家の1か所だけにあるとき
export function concentrated(items, stocks, homeIds) {
  return items.filter((i) => isActive(i) && i.spread).flatMap((item) => {
    const lots = stocks.filter((s) => s.itemId === item.id && s.qty > 0 && homeIds.has(s.locationId));
    const places = new Set(lots.map((s) => s.locationId));
    const count = lots.reduce((n, s) => n + s.qty, 0);
    return places.size === 1 && count > 1 ? [{ item, locationId: [...places][0] }] : [];
  });
}
