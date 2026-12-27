// ファイルの書き出し・読み込み、カレンダー、写真
import { S, commit, setting, loadAll, refreshDerived, newId, saveSetting } from './store.js';
import { exportAll, importAll, checkFile } from './db.js';
import { localDate } from './calc.js';

// 共有画面が使えるスマホでは共有画面、それ以外はダウンロード。取りやめたら false
async function deliver(content, type, fileName) {
  const file = new File([content], fileName, { type });
  const isPhone = matchMedia('(pointer: coarse)').matches;
  if (isPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return true;
}

export async function downloadBackup(includeHealth) {
  const data = await exportAll({ includeHealth, dataUpdatedAt: setting('dataUpdatedAt', null) });
  const name = `sonaeru-${localDate()}${includeHealth ? '-kenkou' : ''}.json`;
  const done = await deliver(JSON.stringify(data, null, 2), 'application/json', name);
  // 家族に送る分は健康情報が欠けていることがあるので、自分用の控えを作った日には数えない
  if (done && includeHealth === 'own') await saveSetting('lastExportAt', localDate());
  return done;
}

export async function readBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  checkFile(data);
  return data;
}

export async function loadBackup(data, viewer) {
  await importAll(data, [
    // 緊急時モードに「いつ時点の情報か」を出すため
    { id: 'dataUpdatedAt', value: data.dataUpdatedAt || data.exportedAt },
    { id: 'viewer', value: viewer },
    // 健康情報のないファイルだけで使い始めた端末で「薬はない」と誤解させないための印
    { id: 'healthFree', value: !data.includeHealth && (S.household.length ? setting('healthFree', false) : true) }
  ]);
  await loadAll();
  await refreshDerived();
}

// カレンダーの1行は75バイトまで。日本語の途中で切らないように折り返す
function fold(line) {
  const encoder = new TextEncoder();
  let out = '', size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > 73) { out += '\r\n '; size = 1; }
    out += ch; size += n;
  }
  return out;
}

// 期限日を .ics にする（30日前と7日前の朝9時に通知）
export function buildCalendar(stocks) {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const events = stocks.flatMap((stock) => {
    // カレンダーは人と共有していることがあるので、薬などの品名は入れない
    const isHealth = stock.isHealth || S.items.find((i) => i.id === stock.itemId)?.isHealth;
    const name = (isHealth ? '薬など（品名はアプリで確認）' : stock.itemName).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, ' ');
    const alarm = (trigger) => ['BEGIN:VALARM', `TRIGGER:${trigger}`, 'ACTION:DISPLAY', `DESCRIPTION:${name} の期限が近づいています`, 'END:VALARM'];
    return [
      'BEGIN:VEVENT', `UID:${stock.id}@sonaeru`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${stock.expiryDate.replaceAll('-', '')}`,
      `SUMMARY:【防災】${name} の期限`,
      ...alarm('-P29DT15H'), ...alarm('-P6DT15H'), 'END:VEVENT'
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//sonaeru//JP', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

export const downloadCalendar = (stocks) =>
  deliver(buildCalendar(stocks), 'text/calendar', 'bousai-kigen.ics');

export async function addPhoto(file, ownerId, kind) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('この写真は読み込めませんでした。JPEGかPNGの写真を選んでください'); }
  // 地図の文字が読める大きさを残しつつ、容量をおさえる
  const scale = Math.min(1, (kind === 'ハザードマップ' ? 2600 : 1800) / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('写真を保存できませんでした');
  await commit([{ store: 'photos', put: { id: newId('photo'), ownerId, kind, blob, addedAt: localDate() } }]);
}

const urls = new Map();
export function photoUrl(photo) {
  if (!urls.has(photo.id)) urls.set(photo.id, URL.createObjectURL(photo.blob));
  return urls.get(photo.id);
}
export const photosOf = (ownerId) => S.photos.filter((p) => p.ownerId === ownerId);
