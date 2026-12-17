/**
 * @fileoverview Japanese era boundaries and calendar validation for Diet dates.
 * @module services/reference/diet-date
 */

/** Supported eras and official references for their start dates. */
export const dietEras = [
  {
    era: '昭和',
    first_day: '1926-12-25',
    last_day: '1989-01-07',
    source_url: 'https://crd.ndl.go.jp/reference/entry/index.php?id=1000000684&page=ref_view',
  },
  {
    era: '平成',
    first_day: '1989-01-08',
    last_day: '2019-04-30',
    source_url: 'https://laws.e-gov.go.jp/law/364CO0000000001/',
  },
  {
    era: '令和',
    first_day: '2019-05-01',
    last_day: null,
    source_url: 'https://laws.e-gov.go.jp/law/431CO0000000143/',
  },
] as const;

const kanjiDigits = '〇一二三四五六七八九';
const numericDate = /^([0-9]{4})([-/])([0-9]{1,2})\2([0-9]{1,2})$/u;
const writtenDate =
  /^(昭和|平成|令和)?\s*(元|[0-9]+|[〇一二三四五六七八九十]+)年\s*([0-9]+|[〇一二三四五六七八九十]+)月\s*([0-9]+|[〇一二三四五六七八九十]+)日$/u;

/** Convert ASCII digits, positional kanji digits (二〇二五), or a 十-style number (三十一) to ASCII digits. */
function arabic(value: string): string | undefined {
  if (/^[0-9]+$/u.test(value)) return value;
  if (/^[〇一二三四五六七八九]+$/u.test(value))
    return Array.from(value, (digit) => kanjiDigits.indexOf(digit)).join('');
  const match = /^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/u.exec(value);
  if (!match) return;
  const tens = match[1] ? kanjiDigits.indexOf(match[1]) : 1;
  const ones = match[2] ? kanjiDigits.indexOf(match[2]) : 0;
  return String(tens * 10 + ones);
}

function calendarDate(year: string, month: string, day: string) {
  if (year === '0000' || month.length > 2 || day.length > 2) return;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso
    ? iso
    : undefined;
}

/** Longer than any accepted date with its inner space padding, in UTF-16 units. */
const longestDateUnits = 64;

/**
 * Normalize a real Gregorian or era date to YYYY-MM-DD. Accepts YYYY-M-D, YYYY/M/D, YYYY年M月D日,
 * and <era><year>年<month>月<day>日, with full-width or kanji numerals. Invalid dates, and values over 64
 * characters between surrounding spaces, return undefined.
 */
export function parseDietDate(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length > longestDateUnits) return;
  // NFKC folds full-width digits and separators, ideographic spaces, and the ligatures ㍼ ㍻ ㋿.
  const date = trimmed.normalize('NFKC');
  const numeric = numericDate.exec(date);
  if (numeric?.[1] && numeric[3] && numeric[4])
    return calendarDate(numeric[1], numeric[3], numeric[4]);

  const written = writtenDate.exec(date);
  if (!written?.[2] || !written[3] || !written[4]) return;
  const month = arabic(written[3]);
  const day = arabic(written[4]);
  if (month === undefined || day === undefined) return;
  if (!written[1]) {
    const year = arabic(written[2]);
    return year && /^[0-9]{4}$/u.test(year) ? calendarDate(year, month, day) : undefined;
  }

  const era = dietEras.find(({ era }) => era === written[1]);
  const eraYear = written[2] === '元' ? 1 : Number(arabic(written[2]));
  if (!era || !(eraYear >= 1)) return;
  const year = Number(era.first_day.slice(0, 4)) + eraYear - 1;
  if (year > 9999) return;
  const iso = calendarDate(String(year), month, day);
  if (!iso || iso < era.first_day || (era.last_day !== null && iso > era.last_day)) return;
  return iso;
}
