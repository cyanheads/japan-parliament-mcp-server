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

function calendarDate(value: string): string | undefined {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? value
    : undefined;
}

/** Normalize a real Gregorian or era date to YYYY-MM-DD. Invalid dates return undefined. */
export function parseDietDate(value: string): string | undefined {
  const date = value.trim();
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) {
    return date.startsWith('0000-') ? undefined : calendarDate(date);
  }

  const match =
    /^(昭和|平成|令和)[ \u3000]*(元|[0-9]{1,4})年[ \u3000]*([0-9]{1,2})月[ \u3000]*([0-9]{1,2})日$/.exec(
      date,
    );
  if (!match?.[2] || !match[3] || !match[4]) return undefined;

  const era = dietEras.find(({ era }) => era === match[1]);
  const eraYear = match[2] === '元' ? 1 : Number(match[2]);
  if (!era || eraYear < 1) return undefined;

  const year = Number(era.first_day.slice(0, 4)) + eraYear - 1;
  if (year > 9999) return undefined;
  const iso = `${year}-${match[3].padStart(2, '0')}-${match[4].padStart(2, '0')}`;
  if (iso < era.first_day || (era.last_day !== null && iso > era.last_day)) return undefined;
  return calendarDate(iso);
}
