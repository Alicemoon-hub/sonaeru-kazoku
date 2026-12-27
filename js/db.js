// IndexedDB（端末の中の保存場所）の読み書き。設計書11章の見本に、まとめ書き込みを足したもの
const DB_NAME = 'sonaeru-db';
const DB_VERSION = 1;

// 書き出し・家族共有の対象
export const SHARED_STORES = [
  'household', 'members', 'items', 'stocks', 'logs', 'locations',
  'shoppingList', 'goBags', 'evacuation'
];
// この端末だけに置くもの（写真はJSONに入らない）
export const LOCAL_STORES = ['settings', 'photos'];
export const HEALTH_FIELDS = ['allergies', 'medicines', 'needs'];

let dbPromise;
function openDB() {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      [...SHARED_STORES, ...LOCAL_STORES].forEach((name) => {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      });
    };
    request.onsuccess = () => {
      // iPhoneは裏に回っている間に接続を切ることがある。次に使うとき開き直す
      request.result.onclose = () => { dbPromise = undefined; };
      resolve(request.result);
    };
    request.onerror = () => { dbPromise = undefined; reject(request.error); };
  });
  return dbPromise;
}

async function runTransaction(storeNames, mode, action) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let request;
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onabort = () => reject(tx.error || new Error('保存できませんでした'));
    try {
      request = action(tx);
    } catch (error) {
      reject(error);
      tx.abort(); // 途中まで書いた分も取り消す
    }
  });
}

export const getAll = (name) =>
  runTransaction(name, 'readonly', (tx) => tx.objectStore(name).getAll());

// 在庫と履歴のように、そろって保存しないと困るものを1回で書く
// ops: [{ store, put: record } | { store, del: id }]
export function saveMany(ops) {
  if (!ops.length) return Promise.resolve();
  const names = [...new Set(ops.map((o) => o.store))];
  return runTransaction(names, 'readwrite', (tx) => {
    ops.forEach((o) => {
      const store = tx.objectStore(o.store);
      if (o.put) store.put(o.put); else store.delete(o.del);
    });
  });
}

export function clearAll() {
  const names = [...SHARED_STORES, ...LOCAL_STORES];
  return runTransaction(names, 'readwrite', (tx) => {
    names.forEach((name) => tx.objectStore(name).clear());
  });
}

// isHealth を付けた品目と、それにひも付く記録を見分ける
async function healthFilter() {
  const items = await getAll('items');
  const ids = new Set(items.filter((i) => i.isHealth).map((i) => i.id));
  return (record) => Boolean(record.isHealth) || ids.has(record.itemId);
}

// 自分用の控えは includeHealth = true、家族に送るときは本人が選ぶ
export async function exportAll({ includeHealth, dataUpdatedAt }) {
  const data = {
    format: 'sonaeru', version: 1, includeHealth: Boolean(includeHealth),
    exportedAt: new Date().toISOString(), dataUpdatedAt: dataUpdatedAt ?? null
  };
  for (const name of SHARED_STORES) data[name] = await getAll(name);
  if (!includeHealth) {
    const isHealth = await healthFilter();
    SHARED_STORES.forEach((name) => { data[name] = data[name].filter((r) => !isHealth(r)); });
    data.members.forEach((m) => HEALTH_FIELDS.forEach((key) => delete m[key]));
  }
  return data;
}

// 壊れたファイルで元の記録を失わないよう、画面と計算で使う項目の形を入れ替える前に確かめる
const isText = (v) => typeof v === 'string';
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const maybe = (check) => (v) => v === undefined || v === null || check(v);
const listOf = (check) => (v) => Array.isArray(v) && v.every(check);
const isDay = (v) => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const oneOf = (...list) => (v) => list.includes(v);
const SHAPES = {
  household: { name: isText, stockDays: (v) => isNumber(v) && v > 0 && v <= 366 },
  members: {
    name: isText, type: oneOf('adult', 'elder', 'child', 'infant'), birthDate: maybe(isDay), allergies: maybe(isText), needs: maybe(listOf(isText)),
    medicines: maybe(listOf((m) => m && isText(m.id) && isText(m.name) && isNumber(m.perDay) && isText(m.unit)))
  },
  items: { name: isText, category: isText, unit: isText, rule: isText, packSize: (v) => isNumber(v) && v > 0, requiredQty: isNumber, targetTypes: maybe(listOf(isText)), lastCheckedAt: maybe(isDay) },
  stocks: { itemId: isText, itemName: isText, qty: isNumber, packSize: maybe((v) => isNumber(v) && v > 0), locationId: isText, expiryDate: maybe(isDay), purchaseDate: maybe(isDay), price: maybe(isNumber) },
  logs: { action: isText, itemId: isText, itemName: isText, qty: isNumber, at: isText },
  locations: { name: isText, kind: oneOf('home', 'bag', 'offsite') },
  shoppingList: { itemId: isText, itemName: isText, qty: isNumber },
  goBags: { memberId: isText, itemName: isText, weight: maybe(isNumber) },
  evacuation: { type: isText, name: isText, phone: maybe(isText), address: maybe(isText), memo: maybe(isText) }
};

export function checkFile(data) {
  const fits = (name) => Array.isArray(data[name]) && data[name].every((r) =>
    r && typeof r === 'object' && isText(r.id) && Object.entries(SHAPES[name]).every(([key, check]) => check(r[key])));
  const ok = data?.format === 'sonaeru' && data.version === 1 && SHARED_STORES.every(fits) && data.household.length === 1 && data.members.length > 0;
  if (!ok) throw new Error('このアプリの書き出しファイルではないか、ファイルが壊れています。この端末の記録は変えていません');
}

// 中身を丸ごと入れ替える（削除も反映）。途中で失敗したら元のまま残る
export async function importAll(data, settings = []) {
  checkFile(data);
  const next = Object.fromEntries(SHARED_STORES.map((name) => [name, data[name]]));
  if (!data.includeHealth) {
    // 健康情報なしのファイルでは、この端末にある健康情報を消さない
    const isHealth = await healthFilter();
    for (const name of SHARED_STORES) {
      next[name] = [...(await getAll(name)).filter(isHealth), ...next[name]];
    }
    const current = new Map((await getAll('members')).map((m) => [m.id, m]));
    next.members = next.members.map((m) => {
      const kept = {};
      HEALTH_FIELDS.forEach((key) => {
        const value = current.get(m.id)?.[key];
        if (value !== undefined) kept[key] = value;
      });
      return { ...m, ...kept };
    });
  }
  return runTransaction([...SHARED_STORES, 'settings'], 'readwrite', (tx) => {
    SHARED_STORES.forEach((name) => {
      const store = tx.objectStore(name);
      store.clear();
      next[name].forEach((record) => store.put(record));
    });
    settings.forEach((record) => tx.objectStore('settings').put(record));
  });
}
