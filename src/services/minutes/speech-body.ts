/** Search speech body variants and verbatim excerpts. */

import { z } from '@cyanheads/mcp-ts-core';

const editor = 'japan-parliament-mcp-server';
const excerptLength = 480;
const precedingCodePoints = 120;
const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const maxWholeGraphemeUnits = 32;
/** Small katakana, each followed by its full-size letter. Small hiragana are katakana by this step. */
const smallKana = 'ァア ィイ ゥウ ェエ ォオ ッツ ャヤ ュユ ョヨ ヮワ ヵカ ヶケ';
/**
 * Old-form kanji, each followed by its modern form. All lines but the last are the いわゆる康熙字典体
 * shown in parentheses in the 常用漢字表 (平成22年内閣告示第2号), in table order, except the 62
 * compatibility ideographs that NFKC already maps to the modern form (such as U+FA42 for 既). The last
 * line holds old forms the 常用漢字表 leaves out as not notably different that JIS X 0208, the kanji
 * set of the NDL text, encodes separately; they are the 旧字 given in 新潮日本語漢字辞典.
 */
const oldFormKanji = `
亞亜 惡悪 壓圧 圍囲 醫医 爲為 壹壱 隱隠 榮栄 營営 衞衛 驛駅 圓円 鹽塩 緣縁 艷艶
應応 歐欧 毆殴 櫻桜 奧奥 橫横 溫温 穩穏 假仮 價価 畫画 會会 繪絵 壞壊 懷懐 槪概
擴拡 殼殻 覺覚 學学 嶽岳 樂楽 渴渇 罐缶 卷巻 陷陥 勸勧 寬寛 關関 歡歓 觀観 氣気
歸帰 龜亀 僞偽 戲戯 犧犠 舊旧 據拠 擧挙 虛虚 峽峡 挾挟 狹狭 鄕郷 曉暁 區区 驅駆
勳勲 薰薫 徑径 莖茎 惠恵 揭掲 溪渓 經経 螢蛍 輕軽 繼継 鷄鶏 藝芸 擊撃 缺欠 硏研
縣県 儉倹 劍剣 險険 圈圏 檢検 獻献 權権 顯顕 驗験 嚴厳 廣広 效効 恆恒 黃黄 鑛鉱
號号 國国 黑黒 碎砕 濟済 齋斎 劑剤 雜雑 參参 棧桟 蠶蚕 慘惨 贊賛 殘残 絲糸 齒歯
兒児 辭辞 濕湿 實実 寫写 釋釈 壽寿 收収 從従 澁渋 獸獣 縱縦 肅粛 處処 緖緒 敍叙
將将 稱称 涉渉 燒焼 證証 奬奨 條条 狀状 乘乗 淨浄 剩剰 疊畳 繩縄 壤壌 孃嬢 讓譲
釀醸 觸触 囑嘱 眞真 寢寝 愼慎 盡尽 圖図 粹粋 醉酔 穗穂 隨随 髓髄 樞枢 數数 瀨瀬
聲声 齊斉 靜静 竊窃 攝摂 專専 淺浅 戰戦 踐践 錢銭 潛潜 纖繊 禪禅 雙双 壯壮 爭争
莊荘 搜捜 插挿 巢巣 曾曽 瘦痩 裝装 總総 騷騒 增増 藏蔵 臟臓 卽即 屬属 續続 墮堕
對対 體体 帶帯 滯滞 臺台 瀧滝 擇択 澤沢 擔担 單単 膽胆 團団 斷断 彈弾 遲遅 癡痴
蟲虫 晝昼 鑄鋳 廳庁 徵徴 聽聴 敕勅 鎭鎮 遞逓 鐵鉄 點点 轉転 傳伝 燈灯 當当 黨党
盜盗 稻稲 鬭闘 德徳 獨独 讀読 屆届 貳弐 惱悩 腦脳 霸覇 拜拝 廢廃 賣売 麥麦 發発
髮髪 拔抜 晚晩 蠻蛮 祕秘 濱浜 甁瓶 拂払 佛仏 倂併 竝並 餠餅 邊辺 變変 辨弁 瓣弁
辯弁 步歩 寶宝 豐豊 襃褒 飜翻 每毎 萬万 滿満 麵麺 默黙 彌弥 譯訳 藥薬 與与 豫予
餘余 譽誉 搖揺 樣様 謠謡 來来 賴頼 亂乱 覽覧 龍竜 兩両 獵猟 綠緑 淚涙 壘塁 禮礼
勵励 戾戻 靈霊 齡齢 曆暦 歷歴 戀恋 鍊錬 爐炉 勞労 郞郎 樓楼 錄録 灣湾
飮飲 顏顔 册冊 舍舎 舖舗 沒没 鬪闘
`;
/** The 東文研 異体字リスト groups 廰 with 廳 and 庁. 廰 occurs in the NDL minutes as 官廰. */
const minutesVariants = '廰庁';
const characterFolds = new Map(
  Array.from(
    `${smallKana} ${oldFormKanji} ${minutesVariants}`.matchAll(/(\S)(\S)/gu),
    ([, from, to]) => [from, to] as const,
  ),
);

/** Speech text as requested, excerpted, or reported unavailable. */
export const SpeechBodySchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('full').describe('Full source text requested.'),
      text: z
        .string()
        .nullable()
        .describe('Verbatim source text, including an empty string or null.'),
    })
    .describe('Complete source text.'),
  z
    .object({
      kind: z.literal('excerpt').describe('Contiguous excerpt of up to 480 Unicode code points.'),
      text: z.string().describe('Exact substring of the source text.'),
      cut: z.boolean().describe('Whether the excerpt omits any source text.'),
      basis: z
        .enum(['match', 'opening'])
        .describe('Local term match or opening of the source text.'),
      edited_by: z.literal(editor).nullable().describe('Excerpt editor when the original was cut.'),
    })
    .describe('A verbatim excerpt with its cut and match information.'),
  z
    .object({
      kind: z.literal('unavailable').describe('The source has no excerptable text.'),
      text: z.literal('').nullable().describe('Empty source string or null for missing text.'),
    })
    .describe('Publication without available speech text.'),
]);

function foldText(text: string): string {
  // The corresponding katakana letters and iteration marks are 0x60 code points higher.
  const kana = text
    .normalize('NFKC')
    .replace(/[ぁ-ゖゝゞ]/gu, (character) => String.fromCharCode(character.charCodeAt(0) + 0x60))
    .normalize('NFC');
  let folded = '';
  for (const character of kana) {
    // Uppercase expansions handle forms such as sharp S and Greek iota subscript.
    if (character === 'ı') folded += character;
    else if (character === 'ẞ') folded += 'ss';
    else folded += characterFolds.get(character) ?? character.toUpperCase().toLowerCase();
  }
  return folded;
}

function locateMatch(text: string, keywords: string): number | undefined {
  const sourcePositions: number[] = [];
  // Only bridge a single CRLF or LF followed by horizontal indentation between Japanese characters.
  const softWraps = text.matchAll(
    /(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー][\u3099\u309A\uFF9E\uFF9F]?)\r?\n[ \t\u3000]*(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])/gu,
  );
  let wrap = softWraps.next().value;
  let sourcePosition = 0;
  let foldedText = '';
  for (const { segment, index } of graphemes.segment(text)) {
    if (wrap && index >= wrap.index + wrap[0].length) wrap = softWraps.next().value;
    if (wrap && index >= wrap.index) {
      // The break and indentation are all BMP characters and still count in the source slice.
      sourcePosition += segment.length;
      continue;
    }
    // Folding a longer grapheme one code point at a time keeps the scan linear in the text length.
    const parts = segment.length > maxWholeGraphemeUnits ? Array.from(segment) : [segment];
    for (const part of parts) {
      const folded = foldText(part);
      // String.indexOf reports UTF-16 offsets. Each offset points to a source code point index.
      for (let offset = 0; offset < folded.length; offset += 1) {
        sourcePositions.push(sourcePosition);
      }
      foldedText += folded;
      sourcePosition += Array.from(part).length;
    }
  }
  for (const keyword of keywords.trim().split(/\s+/u)) {
    const folded = foldText(keyword);
    if (folded === '') continue;
    const index = foldedText.indexOf(folded);
    if (index >= 0) return sourcePositions[index];
  }
  return undefined;
}

/** Select the excerpt in code points using folded text only to locate a source position. */
export function toSpeechBody(
  sourceText: string | null | undefined,
  includeFullText: boolean,
  keywords?: string,
): z.infer<typeof SpeechBodySchema> {
  const text = sourceText ?? null;
  if (includeFullText) return { kind: 'full', text };
  if (text === null || text === '') return { kind: 'unavailable', text };

  const codePoints = Array.from(text);
  const match = keywords ? locateMatch(text, keywords) : undefined;
  const start = Math.max(
    0,
    Math.min((match ?? 0) - precedingCodePoints, codePoints.length - excerptLength),
  );
  const cut = codePoints.length > excerptLength;
  return {
    kind: 'excerpt',
    text: codePoints.slice(start, start + excerptLength).join(''),
    cut,
    basis: match === undefined ? 'opening' : 'match',
    edited_by: cut ? editor : null,
  };
}
