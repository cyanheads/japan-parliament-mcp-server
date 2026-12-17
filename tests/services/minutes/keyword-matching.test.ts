/**
 * @fileoverview The characters NDL ignores in a search term and the ones it searches.
 * @module tests/services/minutes/keyword-matching.test
 */
import { expect, it } from 'vitest';
import { isSearchable, locateKeyword } from '@/services/minutes/keyword-matching.js';

it.each([
  ['letters, digits and iteration marks', '予よAａ７々〇①㈱'],
  ['the long vowel mark and the dashes NDL reads as one', 'ー-－‐‑‒–—―−゠'],
  ['symbols and marks NDL searches', '〓∑∏⭐⚡℉№😀ﾞﾟ\ufe0f\u20dd'],
  ['symbols NDL is not known to ignore', '⦅︵⋆✂⠿⺀₿؟'],
])('finds something to search for in %s', (_group, characters) => {
  for (const character of characters) expect(isSearchable(character), character).toBe(true);
  expect(isSearchable('・ 予')).toBe(true);
});

it.each([
  ['Japanese punctuation', '・、。「」『』【】〔〕《》〈〉…‥〜〒※･'],
  ['ASCII punctuation', "!#$%&'()*+,./:;<=>?@[\\]^_`{|}~"],
  ['symbols and box drawing', '％℃○◎★±×÷∞∴♂♀§¶†‡€£¥─━│┃'],
  ['symbols added by JIS X 0213', '〖〗〘〙↔♫☎☀♥♠⊕∅〝〟⊿‼⁇•⧺℧'],
  ['spacing and combining marks', '゛゜´¨￣\u3099\u309a\u0301'],
  ['whitespace', ' 　\u00a0\t\n'],
])('finds nothing to search for in %s', (_group, characters) => {
  for (const character of characters) expect(isSearchable(character), character).toBe(false);
  expect(isSearchable(characters)).toBe(false);
});

it('finds nothing to search for in an empty string', () => {
  expect(isSearchable('')).toBe(false);
});

it.each([
  ['a symbol NDL searches', '生産費指数もＩ＝∑ｑ０Ｐ０', '∑', 8],
  ['a term across a symbol JIS X 0213 added', '予算の賛☎成多数', '賛成', 3],
  ['a dash NDL reads as the long vowel mark', '次にデ゠タの件', 'データ', 2],
  ['a term across a line break after a dash', '次にデ―\r\n　タの件', 'データ', 2],
])('locates %s', (_case, text, keyword, position) => {
  expect(locateKeyword(text, keyword)).toBe(position);
});

it('keeps a term apart across a symbol NDL is not known to ignore', () => {
  expect(locateKeyword('予算の賛⦅成多数', '賛成')).toBeUndefined();
});
