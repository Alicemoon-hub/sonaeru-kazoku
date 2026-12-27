// 画面の主な言葉にふりがなを付ける。長い言葉から先に当てはめる
const WORDS = `災害用伝言=さいがいようでんごん 非常=ひじょう 緊急時=きんきゅうじ 避難所=ひなんじょ 避難場所=ひなんばしょ 避難=ひなん 集合場所=しゅうごうばしょ 持ち出し袋=もちだしぶくろ 持ち出=もちだ 連絡先=れんらくさき 連絡=れんらく 常備薬=じょうびやく 在庫=ざいこ 不足=ふそく 期限切=きげんぎ 期限内=きげんない 期限=きげん 点検=てんけん 予定=よてい 買い物=かいもの 買う=かう 買った=かった 使った=つかった 使う=つかう 場所=ばしょ 家族=かぞく 必要=ひつよう 足りない=たりない 足りて=たりて 足りな=たりな 足す=たす 印刷=いんさつ 設定=せってい 記録=きろく 種類=しゅるい 品名=ひんめい 飲み水=のみみず 飲料水=いんりょうすい 主食=しゅしょく 簡易=かんい 懐中電灯=かいちゅうでんとう 乾電池=かんでんち 携帯=けいたい 毛布=もうふ 寝袋=ねぶくろ 消火器=しょうかき 救急=きゅうきゅう 消毒液=しょうどくえき 手指=しゅし 書類=しょるい 控え=ひかえ 現金=げんきん 小銭=こぜに 離乳食=りにゅうしょく 液体=えきたい 玄関=げんかん 寝室=しんしつ 洗面所=せんめんじょ 物置=ものおき 押入れ=おしいれ 職場=しょくば 学校=がっこう 車=くるま 自宅=じたく 今やること=いまやること 今=いま 目標=もくひょう 全体=ぜんたい 具合=ぐあい 半分=はんぶん 届かない=とどかない 店=みせ 価格=かかく 数えて=かぞえて 数える=かぞえる 数えた=かぞえた 数=かず わが家=わがや 薬=くすり 食料=しょくりょう 調理=ちょうり 衛生=えいせい 照明=しょうめい 電源=でんげん 情報=じょうほう 乳幼児=にゅうようじ 個別=こべつ 安全=あんぜん 生活=せいかつ 高齢者=こうれいしゃ 大人=おとな 子ども=こども 重さ=おもさ 上限=じょうげん 写真=しゃしん 端末=たんまつ 保存=ほぞん 電話番号=でんわばんごう 電話=でんわ 番号=ばんごう 録音=ろくおん 聞く=きく 押す=おす 地図=ちず 住所=じゅうしょ 名前=なまえ 登録=とうろく 市区町村=しくちょうそん 公式=こうしき 確かめて=たしかめて 開いて=あいて 開く=ひらく 閉じる=とじる 戻る=もどる 移す=うつす 直す=なおす 変える=かえる 消す=けす 捨てた=すてた 外した=はずした 外す=はずす 近い=ちかい 後でよい=あとでよい 先に=さきに 決めた=きめた 枕元=まくらもと 靴=くつ 笛=ふえ 眼鏡=めがね 紙皿=かみざら 雨具=あまぐ 着替え=きがえ 下着=したぎ 軍手=ぐんて 食べ物=たべもの 充電=じゅうでん 災害=さいがい 備え=そなえ 家=いえ 水=みず 品=しな 袋=ふくろ 紙=かみ`
  .split(/\s+/).map((w) => w.split('=')).sort((a, b) => b[0].length - a[0].length);
const READ = new Map(WORDS);
// 前後に別の漢字が続くときは別の言葉なので付けない（「家具」の「家」など）
const KANJI = '\\u4e00-\\u9fff々';
const PATTERN = new RegExp(`(?<![${KANJI}0-9])(?:${WORDS.map((w) => w[0]).join('|')})(?![${KANJI}])(?!(?<=数)[えに])`, 'g');

export function applyFurigana(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement.closest('ruby, option, optgroup, textarea, svg, script, .paper') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    const value = node.nodeValue;
    let last = 0;
    const out = document.createElement('f-r'); // 横並びの部品の中でばらけないよう1つにまとめる
    for (const match of value.matchAll(PATTERN)) {
      out.append(value.slice(last, match.index));
      // 送りがなは読みから外す（「買った」は「買」にだけ「か」を付ける）
      const [word] = match, head = word.match(/^[ぁ-ん]*/)[0], tail = word.match(/[ぁ-ん]*$/)[0];
      const base = word.slice(head.length, word.length - tail.length), reading = READ.get(word);
      const ruby = document.createElement('ruby'), rt = document.createElement('rt');
      rt.textContent = reading.slice(head.length, reading.length - tail.length);
      ruby.append(base, rt);
      out.append(head, ruby, tail);
      last = match.index + word.length;
    }
    if (last) { out.append(value.slice(last)); node.replaceWith(out); }
  });
}
