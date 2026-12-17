/**
 * @fileoverview Date forms accepted by the from and until filters and the session table.
 * @module tests/services/reference/diet-date.test
 */

import { expect, it } from 'vitest';
import { parseDietDate } from '@/services/reference/diet-date.js';
import { expectLinearCost } from '../../helpers/linear-time.js';

it.each([
  ['2025-01-01', '2025-01-01'],
  ['2025-1-1', '2025-01-01'],
  ['2025/1/1', '2025-01-01'],
  ['2025/01/31', '2025-01-31'],
  ['2025年1月1日', '2025-01-01'],
  ['2025年 1月 1日', '2025-01-01'],
  ['２０２５－０１－０１', '2025-01-01'],
  ['２０２５／１／１', '2025-01-01'],
  ['二〇二五年十二月三十一日', '2025-12-31'],
  ['令和７年１月１日', '2025-01-01'],
  ['令和七年一月一日', '2025-01-01'],
  ['令和元年十一月三十日', '2019-11-30'],
  ['令和元年 5月 1日', '2019-05-01'],
  ['　令和元年５月１日　', '2019-05-01'],
  ['平成三十一年四月三十日', '2019-04-30'],
  ['昭和六十四年一月七日', '1989-01-07'],
  ['昭和22年5月20日', '1947-05-20'],
  ['㋿7年5月1日', '2025-05-01'],
  ['𝟐𝟎𝟐𝟓年𝟏𝟐月𝟑𝟏日', '2025-12-31'],
  [`令和 六十四年${' '.repeat(40)}十二月 三十一日`, '2082-12-31'],
  ['㍻31年4月30日', '2019-04-30'],
  ['㍼64年1月7日', '1989-01-07'],
])('reads %s as %s', (value, expected) => {
  expect(parseDietDate(value)).toBe(expected);
});

it.each([
  '2025-02-30',
  '2025/2/30',
  '2025年2月30日',
  '0000-01-01',
  '2025/1-1',
  '25-1-1',
  '2025-001-01',
  '2025年13月1日',
  '平成31年5月1日',
  '令和元年4月30日',
  '令和0年1月1日',
  '令和十十年1月1日',
  '令和二〇十年1月1日',
  '令和7年',
  '2025-01-01T00:00',
  '',
])('rejects %j', (value) => {
  expect(parseDietDate(value)).toBeUndefined();
});

it('reads dates of up to 64 characters between surrounding spaces', () => {
  const padded = (length: number) => `2025年${'5月1日'.padStart(length - 5)}`;
  expect(padded(64)).toHaveLength(64);
  expect(parseDietDate(padded(64))).toBe('2025-05-01');
  expect(parseDietDate(`${' '.repeat(100)}${padded(64)}${' '.repeat(100)}`)).toBe('2025-05-01');
  expect(parseDietDate(padded(65))).toBeUndefined();
});

it.each([
  ['digits', '7'],
  ['kanji', '年月'],
  ['decomposed characters', '\u0301\u0316'],
  ['half-width kana', 'ｶﾞ'],
])('refuses a long run of %s in time linear in its length', (_kind, unit) => {
  expectLinearCost((size) => {
    const value = unit.repeat(size / unit.length);
    expect(parseDietDate(value)).toBeUndefined();
    return () => {
      parseDietDate(value);
    };
  }, 4);
});
