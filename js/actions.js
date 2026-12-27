// 在庫を動かす操作。在庫と履歴は必ず1回の保存でそろえて書く
import { S, commit, byId, newId, setting, home } from './store.js';
import { localDate, isDateText } from './calc.js';

export const ACTIONS = { buy: '買った', use: '使った', discard: '捨てた', give: 'ゆずった', move: '移した', adjust: '直した' };

function logRow(action, stock, qty, extra = {}) {
  return {
    id: newId('log'), action, stockId: stock.id, itemId: stock.itemId, itemName: stock.itemName,
    isHealth: Boolean(stock.isHealth), qty, fromLocationId: null, toLocationId: null,
    by: setting('me', null), at: new Date().toISOString(), ...extra
  };
}

const wholeNumber = (value, label = '数') => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 99999) throw new Error(`${label}は1以上の整数で入れてください`);
  return n;
};
const lot = (id) => {
  const stock = byId('stocks', id);
  if (!stock) throw new Error('この在庫はもうありません');
  return stock;
};

const checkBought = (date) => {
  if (date && (!isDateText(date) || date > localDate())) throw new Error('買った日は今日までの日付で入れてください');
};

export function buy({ itemId, qty, packSize, expiryDate, locationId, purchaseDate, shopName, price }) {
  return commit(() => {
    const item = byId('items', itemId);
    if (!item) throw new Error('品目を選んでください');
    if (!byId('locations', locationId)) throw new Error('置き場所を選んでください');
    if (expiryDate && !isDateText(expiryDate)) throw new Error('期限の日付を確かめてください');
    checkBought(purchaseDate);
    const size = Number(packSize ?? item.packSize);
    if (!(size > 0)) throw new Error('1個あたりの量は0より大きい数で入れてください');
    const stock = {
      id: newId('stock'), itemId, itemName: item.name, isHealth: Boolean(item.isHealth),
      qty: wholeNumber(qty), packSize: size, purchaseDate: purchaseDate || localDate(), expiryDate: expiryDate || null,
      locationId, shopName: shopName || null, price: price === '' || price == null ? null : Number(price)
    };
    return [{ store: 'stocks', put: stock }, { store: 'logs', put: logRow('buy', stock, stock.qty, { toLocationId: locationId }) }];
  });
}

export function takeOut({ stockId, qty, action }) {
  return commit(() => {
    const stock = lot(stockId);
    const n = wholeNumber(qty);
    if (n > stock.qty) throw new Error(`この場所にあるのは${stock.qty}個です`);
    return [
      { store: 'stocks', put: { ...stock, qty: stock.qty - n } },
      { store: 'logs', put: logRow(action, stock, n, { fromLocationId: stock.locationId }) }
    ];
  });
}

export function move({ stockId, qty, locationId }) {
  return commit(() => {
    const stock = lot(stockId);
    const n = wholeNumber(qty);
    if (n > stock.qty) throw new Error(`この場所にあるのは${stock.qty}個です`);
    if (!byId('locations', locationId)) throw new Error('移す先を選んでください');
    if (locationId === stock.locationId) throw new Error('今と違う場所を選んでください');
    const moved = { ...stock, id: newId('stock'), qty: n, locationId };
    return [
      { store: 'stocks', put: { ...stock, qty: stock.qty - n } },
      { store: 'stocks', put: moved },
      { store: 'logs', put: logRow('move', stock, n, { fromLocationId: stock.locationId, toLocationId: locationId, toStockId: moved.id }) }
    ];
  });
}

const EDITABLE = ['expiryDate', 'packSize', 'shopName', 'price', 'purchaseDate'];
export function adjust({ stockId, qty, ...fields }) {
  return commit(() => {
    const stock = lot(stockId);
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 0 || n > 99999) throw new Error('数は0以上の整数で入れてください');
    if (fields.expiryDate && !isDateText(fields.expiryDate)) throw new Error('期限の日付を確かめてください');
    if (!(Number(fields.packSize) > 0)) throw new Error('1個あたりの量は0より大きい数で入れてください');
    checkBought(fields.purchaseDate);
    const before = Object.fromEntries(EDITABLE.map((k) => [k, stock[k] ?? null]));
    return [
      { store: 'stocks', put: { ...stock, ...fields, packSize: Number(fields.packSize), qty: n } },
      { store: 'logs', put: logRow('adjust', stock, n - stock.qty, { before }) }
    ];
  });
}

// 記録の数を newQty に直す。0 なら取り消し
export function fixLog(logId, newQty) {
  return commit(() => {
    const log = byId('logs', logId);
    if (!log || log.isUndone) throw new Error('この記録はもう取り消されています');
    if (newQty !== 0) wholeNumber(newQty);
    const diff = newQty - log.qty;
    const change = (id, delta, fields = {}) => {
      const stock = lot(id);
      if (stock.qty + delta < 0) {
        throw new Error('この品はそのあと使ったり移したりしています。新しい記録から順に直してください');
      }
      return { store: 'stocks', put: { ...stock, ...fields, qty: stock.qty + delta } };
    };
    const ops = [];
    if (log.action === 'buy') ops.push(change(log.stockId, diff));
    else if (log.action === 'move') ops.push(change(log.stockId, -diff), change(log.toStockId, diff));
    else if (log.action === 'adjust') {
      if (newQty !== 0) throw new Error('「直した」の記録は、取り消しだけできます');
      const later = S.logs.some((l) => l.action === 'adjust' && !l.isUndone && l.stockId === log.stockId && l.at > log.at);
      if (later) throw new Error('この在庫はそのあとも直しています。新しい記録から順に取り消してください');
      ops.push(change(log.stockId, -log.qty, log.before));
    } else ops.push(change(log.stockId, -diff));
    const fixedAt = new Date().toISOString();
    ops.push({ store: 'logs', put: newQty === 0 ? { ...log, isUndone: true, fixedAt } : { ...log, qty: newQty, fixedAt } });
    return ops;
  });
}

export const defaultBag = (member) => (S.template.bags[member.type] || []).map(([itemName, weight]) => ({
  id: newId('bag'), memberId: member.id, itemName, weight, isHealth: false, isPacked: false, checkedAt: null
}));

export function saveMember(member, isNew) {
  return commit(() => {
    const before = byId('members', member.id);
    const ops = [{ store: 'members', put: member }];
    if (isNew) defaultBag(member).forEach((put) => ops.push({ store: 'goBags', put }));
    else if (before && before.type !== member.type) {
      // 区分が変わったら標準の中身を入れ替える。詰めたものと自分で足したものは残す
      const own = S.goBags.filter((b) => b.memberId === member.id);
      own.filter((b) => !b.isAuto && !b.isPacked && !b.isCustom).forEach((b) => ops.push({ store: 'goBags', del: b.id }));
      const kept = new Set(own.filter((b) => b.isPacked || b.isCustom).map((b) => b.itemName));
      defaultBag(member).filter((b) => !kept.has(b.itemName)).forEach((put) => ops.push({ store: 'goBags', put }));
    }
    return ops;
  });
}

export function removeMember(id) {
  return commit(() => {
    if (S.members.length <= 1) throw new Error('家族は1人以上必要です');
    return [
      { store: 'members', del: id },
      ...S.goBags.filter((b) => b.memberId === id).map((b) => ({ store: 'goBags', del: b.id })),
      ...S.photos.filter((p) => p.ownerId === id).map((p) => ({ store: 'photos', del: p.id }))
    ];
  });
}

export function removeLocation(id) {
  return commit(() => {
    if (S.stocks.some((s) => s.locationId === id && s.qty > 0)) throw new Error('この場所にはまだ在庫があります。先に別の場所へ移してください');
    return [
      { store: 'locations', del: id },
      ...S.photos.filter((p) => p.ownerId === id).map((p) => ({ store: 'photos', del: p.id }))
    ];
  });
}

export const setDays = (stockDays) => commit(() => [{ store: 'household', put: { ...home(), stockDays } }]);
