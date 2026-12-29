// 初めて開いたときの設定。最後にまとめて保存する
import { S, KINDS, commit, newId, saveSetting, setting } from './store.js';
import { defaultBag } from './actions.js';
import { basicFields, needsFields } from './forms.js';
import { html, icon, buddy, options, checked } from './ui.js';
import { localDate } from './calc.js';

const SAMPLE = [['父', 'adult'], ['母', 'adult'], ['祖母', 'elder'], ['長男', 'child'], ['長女', 'child'], ['次男', 'infant']];
export const W = { step: 0, members: [], days: 7, places: [], homeName: 'わが家', me: '' };

export function startWizard() {
  Object.assign(W, { places: S.template.locations.map((l) => ({ ...l, on: true })) }, setting('draft', {}));
}
export const saveDraft = () => saveSetting('draft', { ...W });

export const sampleMembers = () => SAMPLE.map(([name, type]) => ({ id: newId('member'), name, type }));
export const blankMember = () => ({ id: newId('member'), name: '', type: 'adult' });

const STEPS = ['家族', '薬・アレルギー', '日数', '置き場所'];
const isIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const frame = (body, nextLabel) => html`<header class="wizard-head"><h1>${STEPS[W.step - 1]}</h1><p>${W.step} / ${STEPS.length}</p>
  <span class="ticks" style="--n:4" aria-hidden="true">${STEPS.map((_, i) => html`<i style="--f:${i < W.step ? 100 : 0}%"></i>`)}</span></header>
  <main><form data-form="wizard" novalidate>${body}<p class="form-error" role="alert"></p><div class="buttons"><button type="button" data-act="wizard-back">戻る</button><button type="submit" class="strong">${nextLabel}</button></div></form></main>`;

export function wizardView() {
  if (W.step === 0) {
    return html`<header class="welcome"><div class="buddies">${buddy('water', 1)}${buddy('staple', 1)}${buddy('toilet', 1)}</div><h1>そなえる家族</h1><p>家の備えが、何日分あるか、どこにあるか、いつまで使えるかがわかります。</p></header><main>
      ${isInstalled() ? '' : html`<section class="note strong-note"><h2>先にホーム画面へ追加してください</h2><p>${isIphone ? 'iPhoneでは、Safariで開いたまま使うと、しばらく使わないうちに記録が消されることがあります。共有ボタンから「ホーム画面に追加」を選び、できたアイコンから開き直してください。' : 'スマホでは、ブラウザのメニューから「ホーム画面に追加」を選び、できたアイコンから開くと、圏外でもすぐ開けます。'}</p></section>`}
      <button type="button" class="strong wide" data-act="wizard-start">はじめる</button>
      <label class="file wide">家族からもらったファイルを読み込む<input type="file" id="import-file" accept=".json,application/json,text/plain"></label>
      <p class="hint">入れた内容はこの端末の中だけに保存します。通信で外へ送ることはありません。</p></main>`;
  }
  if (W.step === 1) {
    return frame(html`<p>一緒に備える人を入れてください。人数と区分から、必要な数を計算します。</p>
      ${W.members.length ? '' : html`<button type="button" class="wide" data-act="wizard-sample">6人家族の例を入れてから直す</button>`}
      ${W.members.map((m, i) => html`<fieldset class="person"><legend>${i + 1}人目</legend>${basicFields(m, `${i}-`)}<button type="button" class="small" data-act="wizard-remove" data-index="${i}">この人を外す</button></fieldset>`)}
      <button type="button" class="wide" data-act="wizard-add">${icon('plus')}家族を足す</button>`, '次へ');
  }
  if (W.step === 2) {
    return frame(html`<p>あてはまる人だけ入れてください。必要な品が、備蓄のリストと持ち出し袋に自動で入ります。あとからでも登録できます。</p>
      ${W.members.map((m, i) => html`<details class="person"><summary>${m.name}</summary>${needsFields(m, `${i}-`)}</details>`)}
      <p class="hint">薬の備え方は、医師か薬剤師に相談してください。</p>`, '次へ');
  }
  if (W.step === 3) {
    return frame(html`<fieldset><legend>何日分を備えますか</legend><div class="choices">${[[3, '3日分', '最初の目標に。必要な量が少なく始めやすい'], [7, '7日分', '水や食料が届くまで長引くときに備える'], [14, '14日分', '置き場所と費用に余裕があるとき']].map(([v, l, d]) => html`<label><input type="radio" name="days" value="${v}" ${checked(W.days === v)}><span><b>${l}</b><small>${d}</small></span></label>`)}</div></fieldset>
      <p class="hint">設定でいつでも変えられます。</p>`, '次へ');
  }
  return frame(html`<p>備えを置く場所を選んでください。使わない場所は外せます。</p>
    ${Object.entries(KINDS).map(([kind, name]) => html`<fieldset><legend>${name}</legend>${W.places.map((l, i) => l.kind === kind ? html`<label class="check"><input type="checkbox" name="place-${i}" ${checked(l.on)}><span>${l.name}</span></label>` : '')}</fieldset>`)}
    <label>家の名前<input name="homeName" value="${W.homeName}" maxlength="20" autocomplete="off"></label>
    <label>この端末を使う人<select name="me">${options([['', '決めない'], ...W.members.map((m) => [m.id, m.name])], W.me)}</select></label>`, '必要な品のリストを作る');
}

export async function finishWizard() {
  const places = W.places.filter((l) => l.on).map(({ on, ...l }) => ({ detail: '', ...l }));
  if (!places.some((l) => l.kind === 'home')) throw new Error('自宅の場所を1つ以上選んでください');
  const has = new Set(places.map((l) => l.id));
  const fallback = places.find((l) => l.kind === 'home').id;
  const put = (store) => (record) => ({ store, put: record });
  await commit(() => [
    put('household')({ id: 'main', name: W.homeName || 'わが家', stockDays: W.days }),
    // 子どもや高齢の人の上限は目安がないので、勝手に決めない
    ...W.members.map((m) => put('members')({ ...m, bagMaxWeight: m.type === 'adult' ? 10 : null })),
    ...W.members.flatMap(defaultBag).map(put('goBags')),
    ...places.map(put('locations')),
    ...S.template.items.map((i) => put('items')({ ...i, isCustom: false, isHealth: false, recommendedLocation: has.has(i.recommendedLocation) ? i.recommendedLocation : fallback })),
    ...[['me', W.me], ['startedAt', localDate()], ['viewer', false]].map(([id, value]) => ({ store: 'settings', put: { id, value } })),
    { store: 'settings', del: 'draft' }
  ]);
}
