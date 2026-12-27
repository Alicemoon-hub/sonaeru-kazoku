// アプリの中の状態と、その保存。画面は S を読むだけにし、変更は必ず commit を通す
import { SHARED_STORES, LOCAL_STORES, getAll, saveMany } from './db.js';
import { requiredFor, buildShopping, isActive } from './calc.js';

export const S = { template: null, ...Object.fromEntries([...SHARED_STORES, ...LOCAL_STORES].map((name) => [name, []])) };
export const newId = (prefix) => `${prefix}-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)}`;

export const TYPES = { adult: '大人', elder: '高齢者', child: '子ども', infant: '乳幼児' };
export const KINDS = { home: '自宅', bag: '持ち出し袋', offsite: '車・職場・学校など' };
export const CATEGORIES = {
  water: '水', food: '食料', cooking: '調理', toilet: 'トイレ・衛生', power: '照明・電源・情報',
  baby: '乳幼児', health: '薬・個別', safety: '安全', living: '生活・書類'
};
export const SHOPS = ['ホームセンター', 'ドラッグストア', 'スーパー', '100円ショップ', '通販', 'その他'];
export const PRIORITIES = { 1: '先に買う', 2: 'ふつう', 3: '後でよい' };

// 個別ニーズを選ぶと、備蓄品と持ち出し袋に自動で足すもの
export const NEEDS = {
  glasses: { label: '眼鏡', item: { name: '予備の眼鏡', unit: '本', rule: 'fixed', base: 1, shopType: 'その他', recommendedLocation: 'loc-bedroom' }, bag: ['予備の眼鏡', 50] },
  contact: { label: 'コンタクト', item: { name: 'コンタクト用品', unit: '組', rule: 'fixed', base: 1, shopType: 'ドラッグストア', recommendedLocation: 'loc-toilet', hasExpiry: true }, bag: ['コンタクト用品', 150] },
  hearing: { label: '補聴器', item: { name: '補聴器の電池', unit: 'パック', rule: 'fixed', base: 1, shopType: 'ドラッグストア', recommendedLocation: 'loc-bedroom', hasExpiry: true }, bag: ['補聴器の電池', 20] },
  denture: { label: '入れ歯', item: { name: '入れ歯の洗浄剤・ケース', unit: '組', rule: 'fixed', base: 1, shopType: 'ドラッグストア', recommendedLocation: 'loc-toilet' }, bag: ['入れ歯の洗浄剤・ケース', 100] },
  soft: { label: 'やわらかい食事', item: { name: 'やわらかい食事（介護食）', unit: '食', rule: 'memberDay', perPersonPerDay: 3, shopType: 'ドラッグストア', recommendedLocation: 'loc-kitchen', hasExpiry: true, note: '主食・おかずとは別に数えています。介護食だけで済ませるなら、主食・おかずの必要な数を手で減らしてください。' }, bag: ['やわらかい食事 3食分', 450] },
  sanitary: { label: '生理用品', item: { name: '生理用品', unit: 'パック', rule: 'fixed', base: 1, shopType: 'ドラッグストア', recommendedLocation: 'loc-toilet' }, bag: ['生理用品', 100] }
};

export const setting = (id, fallback) => {
  const row = S.settings.find((r) => r.id === id);
  return row === undefined ? fallback : row.value;
};
export const byId = (store, id) => S[store].find((r) => r.id === id);
export const home = () => S.household[0];
export const homeIds = () => new Set(S.locations.filter((l) => l.kind === 'home').map((l) => l.id));
export const activeItems = () => S.items.filter(isActive);
export const locationName = (id) => byId('locations', id)?.name ?? '場所が未設定';
export const memberName = (id) => byId('members', id)?.name ?? '';
export const isViewer = () => Boolean(setting('viewer', false));
export const alertDays = () => Number(setting('alertDays', 30));

// 保存場所から読むとidの順になるので、入れた順番を order に残しておく
const ORDERED = ['members', 'items', 'locations', 'goBags', 'evacuation', 'photos'];
export async function loadAll() {
  for (const name of [...SHARED_STORES, ...LOCAL_STORES]) S[name] = await getAll(name);
  ORDERED.forEach((name) => S[name].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
}
let lastOrder = 0;
const stampOrder = (ops) => ops.map((o) => {
  if (!o.put || !ORDERED.includes(o.store) || o.put.order !== undefined) return o;
  lastOrder = Math.max(lastOrder + 1, Date.now());
  return { ...o, put: { ...o.put, order: lastOrder } };
});

function applyOps(state, ops) {
  const next = { ...state };
  ops.forEach((o) => {
    const id = o.put ? o.put.id : o.del;
    const rest = next[o.store].filter((r) => r.id !== id);
    if (!o.put) { next[o.store] = rest; return; }
    const at = next[o.store].findIndex((r) => r.id === id);
    if (at < 0) next[o.store] = [...next[o.store], o.put];
    else next[o.store] = next[o.store].map((r) => (r.id === id ? o.put : r));
  });
  return next;
}

function autoItems(members) {
  return members.flatMap((m) => {
    const common = { category: 'health', packSize: 1, isHealth: true, isAuto: true, memberId: m.id, targetTypes: [], isCustom: false };
    const list = (m.needs || []).filter((code) => NEEDS[code]).map((code) => {
      const d = NEEDS[code].item;
      return { ...common, priority: code === 'sanitary' ? 2 : 1, ...d, packLabel: d.unit, id: `need-${m.id}-${code}`, name: `${d.name}（${m.name}）` };
    });
    (m.medicines || []).forEach((med) => list.push({
      ...common, id: `med-${m.id}-${med.id}`, name: `${med.name}（${m.name}）`, unit: med.unit || '錠', packLabel: med.unit || '錠',
      rule: 'memberDay', perPersonPerDay: Number(med.perDay) || 0, isMedicine: true, hasExpiry: true, priority: 1,
      shopType: 'ドラッグストア', recommendedLocation: 'loc-bag', countAnywhere: true,
      note: '持ち出し袋に入れた分も数えます。備蓄してよい量と保管のしかたは、医師か薬剤師に確かめてください。'
    }));
    if (m.allergies?.trim()) list.push({
      ...common, id: `need-${m.id}-allergy`, name: `アレルギー対応食（${m.name}：${m.allergies.trim()}）`, unit: '食', packLabel: '食',
      rule: 'memberDay', perPersonPerDay: 3, hasExpiry: true, priority: 1, shopType: '通販', recommendedLocation: 'loc-kitchen',
      note: '主食・おかずとは別に数えています。食べられる品は、必ず商品の原材料表示で確かめてください。'
    });
    return list;
  });
}

function autoBags(members) {
  return members.flatMap((m) => {
    const row = (code, itemName, weight) => ({ id: `bag-${m.id}-${code}`, memberId: m.id, itemName, weight, isHealth: true, isAuto: true });
    const list = (m.needs || []).filter((c) => NEEDS[c]).map((c) => row(c, ...NEEDS[c].bag));
    if (m.medicines?.length) list.push(row('medicine', '常備薬・お薬手帳の写し', 100));
    if (m.allergies?.trim()) list.push(row('allergy', 'アレルギー対応食 3食分', 400));
    return list;
  });
}

// 家族・日数・在庫から決まるもの（自動の品目、必要な数、買い物リスト）を作り直し、変わった分だけ返す
function derive(state) {
  const ops = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const wanted = new Map(autoItems(state.members).map((i) => [i.id, i]));
  const items = state.items.map((item) => {
    if (!item.isAuto) return item;
    const want = wanted.get(item.id);
    wanted.delete(item.id);
    if (!want) {
      const left = state.stocks.some((s) => s.itemId === item.id && s.qty > 0);
      return { ...item, inactive: !left, requiredQty: 0, rule: 'fixed', base: 0, isManual: false };
    }
    // 利用者が変えた購入先・優先度・手入力の数は残し、名前や1日量は家族の登録に合わせる
    const keep = item.inactive ? {} : { shopType: item.shopType, priority: item.priority, recommendedLocation: item.recommendedLocation };
    return { ...item, ...want, ...keep, inactive: false };
  });
  wanted.forEach((i) => items.push({ ...i, inactive: false }));
  const days = state.household[0]?.stockDays ?? 7;
  const finalItems = items.map((i) => ({ ...i, requiredQty: requiredFor(i, state.members, days) }));
  const oldItems = new Map(state.items.map((i) => [i.id, i]));
  finalItems.forEach((i) => { if (!same(i, oldItems.get(i.id))) ops.push({ store: 'items', put: i }); });

  // 薬の名前などを変えたら、在庫と履歴の品名もそろえる（緊急時の画面に古い薬の名前を出さない）
  const names = new Map(finalItems.map((i) => [i.id, i.name]));
  ['stocks', 'logs'].forEach((store) => state[store].forEach((r) => {
    if (names.has(r.itemId) && names.get(r.itemId) !== r.itemName) ops.push({ store, put: { ...r, itemName: names.get(r.itemId) } });
  }));

  const wantedBags = new Map(autoBags(state.members).map((b) => [b.id, b]));
  state.goBags.filter((b) => b.isAuto).forEach((b) => {
    if (!wantedBags.has(b.id)) ops.push({ store: 'goBags', del: b.id });
    wantedBags.delete(b.id);
  });
  wantedBags.forEach((b) => ops.push({ store: 'goBags', put: { ...b, isPacked: false, checkedAt: null } }));

  const ids = new Set(state.locations.filter((l) => l.kind === 'home').map((l) => l.id));
  const alert = Number(state.settings.find((r) => r.id === 'alertDays')?.value ?? 30);
  const list = buildShopping(finalItems, state.stocks, ids, alert, state.shoppingList);
  const oldList = new Map(state.shoppingList.map((r) => [r.id, r]));
  list.forEach((r) => { if (!same(r, oldList.get(r.id))) ops.push({ store: 'shoppingList', put: r }); oldList.delete(r.id); });
  oldList.forEach((r) => ops.push({ store: 'shoppingList', del: r.id }));
  return ops;
}

const channel = 'BroadcastChannel' in self ? new BroadcastChannel('sonaeru') : null;
export const onOtherTab = (fn) => { if (channel) channel.onmessage = fn; };

let queue = Promise.resolve();
// build: 変更の一覧（ops）か、その時点の状態から一覧を作る関数
export function commit(build, { system = false } = {}) {
  const run = async () => {
    const ops = stampOrder(typeof build === 'function' ? build() : build);
    const shared = ops.some((o) => SHARED_STORES.includes(o.store));
    if (shared && !system && isViewer()) throw new Error('この端末は「見るだけ」になっています。設定で変えられます');
    const touch = shared && !system
      ? [{ store: 'settings', put: { id: 'dataUpdatedAt', value: new Date().toISOString() } }] : [];
    let next = applyOps(S, [...ops, ...touch]);
    const more = stampOrder(next.household.length ? derive(next) : []);
    next = applyOps(next, more);
    // 端末への保存が終わってから画面の状態を変える。失敗したら何も変わらない
    await saveMany([...ops, ...touch, ...more]);
    Object.assign(S, next);
    if (ops.length + more.length) channel?.postMessage('changed');
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

export const saveSetting = (id, value) => commit([{ store: 'settings', put: { id, value } }]);
export const refreshDerived = () => commit([], { system: true });
