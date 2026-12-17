/**
 * @fileoverview Speech excerpts located through kana and old-form kanji spellings.
 * @module tests/services/minutes/speech-body.test
 */

import { describe, expect, it } from 'vitest';
import { toSpeechBody } from '@/services/minutes/speech-body.js';
import { expectLinearCost } from '../../helpers/linear-time.js';

const editor = 'japan-parliament-mcp-server';
// A supplementary-plane character and a decomposed voiced kana make UTF-16, code point and folded offsets differ.
const lead = `${'前'.repeat(600)}𠮷か\u3099`;

function excerptAfterLead(keywords: string, printed: string) {
  return toSpeechBody(`${lead}${printed}${'末'.repeat(480)}`, false, keywords);
}

function expectedAfterLead(printed: string) {
  return {
    kind: 'excerpt',
    text: `${'前'.repeat(117)}𠮷か\u3099${printed}${'末'.repeat(360 - Array.from(printed).length)}`,
    cut: true,
    basis: 'match',
    edited_by: editor,
  };
}

it.each([
  ['まいなんばー', 'マイナンバー'],
  ['abc', 'ＡＢＣ'],
  ['会経済国関号発続', '會經濟國關號發續'],
])('keeps locating %s in %s at its source offset', (keywords, printed) => {
  expect(excerptAfterLead(keywords, printed)).toEqual(expectedAfterLead(printed));
});

it.each([
  ['あいうえおつやゆよわかけ', 'ァィゥェォッャュョヮヵヶ'],
  ['ぁぃぅぇぉっゃゅょゎゕゖ', 'アイウエオツヤユヨワカケ'],
  ['きやつち', 'ｷｬｯﾁ'],
  ['戦争労働党実体対総権条庁学', '戰爭勞働黨實體對總權條廳學'],
  ['亜湾弁弁弁餅', '亞灣辨瓣辯餠'],
  ['飲顔冊舎舗没闘', '飮顏册舍舖沒鬪'],
  ['戰爭', '戦争'],
  ['戦争', '戰争'],
])('locates %s in %s at its source offset', (keywords, printed) => {
  expect(excerptAfterLead(keywords, printed)).toEqual(expectedAfterLead(printed));
});

it('locates a term after a long grapheme at its source offset', () => {
  const grapheme = `a${'\u0301'.repeat(40)}`;
  const source = `${'前'.repeat(600)}${grapheme}戰爭${'末'.repeat(480)}`;
  expect(toSpeechBody(source, false, '戦争')).toEqual({
    kind: 'excerpt',
    text: `${'前'.repeat(79)}${grapheme}戰爭${'末'.repeat(358)}`,
    cut: true,
    basis: 'match',
    edited_by: editor,
  });
});

it('opens at the start when no term has a local match', () => {
  expect(excerptAfterLead('無関係', '戰爭')).toEqual({
    kind: 'excerpt',
    text: '前'.repeat(480),
    cut: true,
    basis: 'opening',
    edited_by: editor,
  });
});

it('prefers the first query keyword, then its first source occurrence', () => {
  const source = `${'序'.repeat(500)}経済${lead}學校${'末'.repeat(480)}学校`;
  expect(toSpeechBody(source, false, '無関係 学校 経済')).toEqual(expectedAfterLead('學校'));
});

it.each(['學\r\n　\r\n　校', '學　校', '学 \n校', 'Ａ\nＢ'])(
  'keeps a boundary in %j',
  (printed) => {
    expect(excerptAfterLead(printed.startsWith('Ａ') ? 'ab' : '学校', printed)).toMatchObject({
      basis: 'opening',
      text: '前'.repeat(480),
    });
  },
);

it.each([
  ['学校', '學\r\n　　　校'],
  ['学校', '學\n\t校'],
  ['学校', '學\n校'],
  ['学𠮷校', '學\n𠮷校'],
  ['がく', 'か\u3099\n　く'],
  ['官庁', '官廰'],
  ['官廰', '官庁'],
])('locates %s across the printed form %j', (keywords, printed) => {
  expect(excerptAfterLead(keywords, printed)).toEqual(expectedAfterLead(printed));
});

it.each([
  ['アクセス無害化', 'アクセス・無害化'],
  ['サイバー・セキュリティ', 'サイバーセキュリティ'],
  ['サイバ－セキュリティ', 'サイバーセキュリティ'],
  ['COVID-19', 'ＣＯＶＩＤ―19'],
  ['ア-ア－ア‐ア‑ア‒ア–ア—ア―ア−ア', 'アーアーアーアーアーアーアーアーアーア'],
  ['アーアーアーアーアーアーアーアーアーア', 'ア-ア－ア‐ア‑ア‒ア–ア—ア―ア−ア'],
  ['予算案', '予─算━案'],
  ['予算案', '予℃算゛案'],
  ['予￣算´案', '予算案'],
  ['予算の案', '予「算」（の）｛案'],
  ['株', '㈱'],
  ['予〓算', '予〓算'],
  ['予😀算', '予、😀算'],
  ['・ 学校', '學校'],
  ['内閣提出衆議院送付', '内閣提出\r\n　、衆議院送付'],
  ['内閣提出衆議院送付', '内閣提出）\n　　衆議院送付'],
  ['内閣提出衆議院送付', '内閣提出）\n（衆議院送付'],
  ['第五号ＩＬＯ条約', '第五号）\r\n　ＩＬＯ条約'],
  ['ＩＬＯ第五号', 'ＩＬＯ\r\n　（第五号'],
  ['左のとおり委員長', '左のとおり。\r\n　　委員長'],
  ['予\u3099算案', '予算\u0301案'],
])('matches %s in %j as NDL reads punctuation and dashes', (keywords, printed) => {
  expect(excerptAfterLead(keywords, printed)).toEqual(expectedAfterLead(printed));
});

it.each([
  ['COVID19', 'ＣＯＶＩＤ―19'],
  ['予算案', '予〓算案'],
  ['予算案', '予😀算案'],
  ['予算案', '予℉算案'],
  ['予算案', '予\u200b算案'],
  ['予算案', '予\ufe0f算案'],
  ['第五号ＩＬＯ', '第五号\r\n　ＩＬＯ'],
  ['予算案', '予、 算案'],
  ['予算案', '予。\r\n　\r\n　算案'],
  ['・', '・'],
  ['゛', '゛'],
  ['ﾞ', 'ﾞ'],
])('does not match %s in %j', (keywords, printed) => {
  expect(excerptAfterLead(keywords, printed)).toMatchObject({
    basis: 'opening',
    text: '前'.repeat(480),
  });
});

it('uses the first wrapped occurrence before a later unbroken one', () => {
  const printed = '學\r\n　　　校';
  const source = `${'序'.repeat(500)}経済${lead}${printed}${'末'.repeat(480)}学校`;
  expect(toSpeechBody(source, false, '学校 経済')).toEqual(expectedAfterLead(printed));
});

it('counts earlier layout characters when locating a later term', () => {
  const opening = '字\r\n　字'.repeat(110);
  const printed = '官廰';
  const source = `${opening}${lead}${printed}${'末'.repeat(480)}`;
  expect(toSpeechBody(source, false, '官庁')).toEqual(expectedAfterLead(printed));
});

/** Each size stays under 4 CPU microseconds per code point; no shape has a local match. */
describe('excerpt location cost', { timeout: 0 }, () => {
  it.each([
    [
      'small kana and old forms against an overlapping keyword',
      (n: number) => 'ぁ戰'.repeat(n / 2),
      `${'あ戦'.repeat(100)}争`,
    ],
    ['one long grapheme', (n: number) => `a${'\u0301\u0323'.repeat(n / 2)}`, 'b'],
    ['a long line ending in a break', (n: number) => `${'§1 x'.repeat(n / 4)}\ny`, 'z'],
    ['breaks throughout', (n: number) => '  \r\n'.repeat(n / 4), 'z'],
    [
      'a long Japanese line ending in a soft wrap',
      (n: number) => `${'学'.repeat(n)}\n　校`,
      '学校章',
    ],
    ['soft wraps throughout', (n: number) => '學\r\n　'.repeat(n / 4), '学校'],
    ['punctuation between every letter', (n: number) => 'ア・'.repeat(n / 2), 'アイ'],
    ['one long punctuation run', (n: number) => `学${'・'.repeat(n)}校`, '学園'],
    ['breaks beside punctuation throughout', (n: number) => '、\r\n　'.repeat(n / 4), '学校'],
    ['a long indent ending in a blank line', (n: number) => `學\n${'　'.repeat(n)}\n校`, '学校'],
    [
      'a long digit run against a near-limit keyword',
      (n: number) => '7'.repeat(n),
      `${'7'.repeat(1_899)}8`,
    ],
  ])('stays linear for %s from 5k to 320k code points', (_shape, build, keywords) => {
    expectLinearCost((size) => {
      const text = build(size);
      expect(toSpeechBody(text, false, keywords)).toMatchObject({ basis: 'opening', cut: true });
      return () => {
        toSpeechBody(text, false, keywords);
      };
    }, 4);
  });
});
