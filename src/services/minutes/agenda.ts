/** Agenda extraction from order-zero minutes, retaining the source spelling and layout. */

import { z } from '@cyanheads/mcp-ts-core';

const editor = 'japan-parliament-mcp-server';
const numeral = '〇零一二三四五六七八九十百千壱弐参拾0-9０-９';
const meetingHeading = /^(?:[○●]\s*)?本日の[会會]議に[付附]した(?:案件|事件)\s*[:：]?$/u;
const hearingHeading =
  /^(?:[○●]\s*)?本日の公[聴聽][会會](?:で|において)意見を[聞聴聽開]いた(?:案件|事件|問題)?\s*[:：]?$/u;
const scheduleHeading = new RegExp(`^(?:[○●]\\s*)?議事日程\\s*第[${numeral}]+[号號]$`, 'u');
const rule = /^(?:[◇・\s]*[‐‑‒–—―−ーｰ─━═－-]){2,}[◇・\s]*$/u;
const opening =
  /^(?:○\s*)?(?:午前|午後)\s*[〇零一二三四五六七八九十壱弐参拾0-9０-９]+\s*[時时](?:[〇零一二三四五六七八九十壱弐参拾0-9０-９\s]+分|\s*半)?\s*開[議会會]$/u;
const explicitEntry =
  /^(?:○|日程\s*第|第[〇零一二三四五六七八九十百千万壱弐参拾0-9０-９]+[号號]|(?:第\s*)?[〇零一二三四五六七八九十百千万壱弐参拾0-9０-９]+(?:[、．.)）]|\s{1,}))/u;
// Lines a 議事日程 prints before its first entry: its date, scheduled time, and bracketed notes.
const scheduleDate = /^(?:明治|大正|昭和|平成|令和)[^年]*年[^日]*日(?:（.曜日）)?$/u;
const scheduleTime = /^(?:午前|午後|正午)[^開本]*(?:開[議会會]|本会議)$/u;
const note = /^〔[^〕]*〕$/u;
// A 議事日程 that continues past a rule does so under a category heading, which may also open it.
const category = /^(?:請\s*願|陳\s*情)(?:日\s*程)?$/u;
const inlineCategory = /^(?:(?:請\s*願|陳\s*情)日\s*程|請\s+願|陳\s+情)$/u;
const committee = /^（[^（）]+委員会）$/u;
// A dotted line separates sections inside a 議事日程 without ending it.
const dotted = /^[…‥]{2,}$/u;
const scheduleNumber = new RegExp(`^第\\s*([${numeral}]+)`, 'u');
const scheduleCitation = /^(?:回[国國][会會]|[条條項](?=第|の|に|改|[、，）)]|$))/u;
const ordinalSeparator = /^[\s、，．.)）]/u;
const billNumberEnd = new RegExp(`^第[${numeral}]+[号號][）)]$`, 'u');
const damagedScheduleNumber = new RegExp(`^節\\s*[${numeral}]+[\\s、．.)）]`, 'u');
/**
 * Printed petition ordinals can have ○ for zero, 大 for 六, or no gap before the title.
 * A wrapped citation ending in digits and 号） continues the preceding title.
 */
const barePetitionNumber =
  /^(?:[〇○一二三四五六七八九]{2,}(?:[ \t　]+(?=\S)|(?![〇○一二三四五六七八九]|[号號][）)]$)(?=\p{Script=Han}))|大[〇○一二三四五六七八九]{2}[ \t　]+(?=\S))/u;
// An agenda entry that names one 日程 number before its title stands for that 議事日程 entry.
const namedSchedule = new RegExp(`^(?:[一１1][、，,．.]\\s*)?日程\\s*第\\s*([${numeral}]+)`, 'u');
// Cross-references are matched on the whole entry with whitespace removed.
const wholeSchedule = /^(?:[一１1][、，,．.])?(?:以下)?議事日程のとおり$/u;
const scheduleReference = new RegExp(
  `^(?:[一１1][、，,．.])?日程((?:(?:より|から|乃至|及び|並びに|[、，])?(?:日程)?第[${numeral}]+)+)(?:まで)?(?:の請願)?$`,
  'u',
);
const referenceTerm = new RegExp(
  `(より|から|乃至|及び|並びに|[、，])?(?:日程)?第([${numeral}]+)`,
  'gu',
);
const mixedPetitionRange = new RegExp(
  `^(?:[一１1][、，,．.])?日程第([${numeral}]+)(?:より|から|乃至)(?:日程)?第([${numeral}]+)(?:まで)?の請願及び.`,
  'u',
);
const numeralValues = new Map([
  ['〇', 0],
  ['零', 0],
  ['一', 1],
  ['壱', 1],
  ['二', 2],
  ['弐', 2],
  ['三', 3],
  ['参', 3],
  ['四', 4],
  ['五', 5],
  ['六', 6],
  ['七', 7],
  ['八', 8],
  ['九', 9],
  ['十', 10],
  ['拾', 10],
  ['百', 100],
  ['千', 1000],
]);

type Line = { start: number; end: number; indentation: number; trimmed: string };
type Entry = { start: number; end: number; number: number | undefined };
type Range = { from: number; to: number };
type Reference = { targets: 'all' | Range[]; concrete: boolean };

/** Extraction status, source item text, and the editor when items were extracted. */
export const AgendaSchema = z.object({
  status: z
    .enum(['extracted', 'not_listed', 'header_unavailable'])
    .describe(
      'Whether the agenda was extracted, missing from the header, or the header text was unavailable.',
    ),
  items: z
    .array(z.string())
    .describe(
      'Source agenda entries in printed order, including continuation lines. 議事日程 entries that a 本日の会議に付した案件 line refers to follow that line.',
    ),
  edited_by: z
    .literal(editor)
    .nullable()
    .describe('Server that extracted the agenda, or null when no items were extracted.'),
});

/**
 * Read the printed agenda from the order-zero record, with no title reconstruction. The
 * 本日の会議に付した案件 list is the agenda when present; the 議事日程 block fills in the entries
 * its cross-references (議事日程のとおり, 日程第一より第七まで) point to, and stands alone when the
 * header prints no such list.
 */
export function extractAgenda(text: string | null | undefined): z.infer<typeof AgendaSchema> {
  if (text == null || text === '') {
    return { status: 'header_unavailable', items: [], edited_by: null };
  }

  const lines: Line[] = Array.from(text.matchAll(/[^\r\n]+/gu), (line) => ({
    start: line.index,
    end: line.index + line[0].length,
    indentation: line[0].length - line[0].trimStart().length,
    trimmed: line[0].trim(),
  }));
  const scheduled = readSchedule(lines).flatMap((run) => segment(run, 'schedule'));
  const listed = readListed(lines);

  let entries: Entry[];
  if (listed === undefined) {
    entries = scheduled;
  } else {
    entries = [];
    const select = selector(scheduled);
    const emitted = new Set<Entry>();
    // Ranges already expanded, keyed `from-to`: their entries are all emitted.
    const expanded = new Set<string>();
    let everything = false;
    let concrete = false;
    const emit = (items: Entry[]) => {
      if (items.length > 0) concrete = true;
      for (const item of items) {
        if (emitted.has(item)) continue;
        emitted.add(item);
        entries.push(item);
      }
    };
    for (const entry of listed) {
      entries.push(entry);
      const item = text.slice(entry.start, entry.end);
      const reference = scheduleReferenceOf(item);
      if (!reference) {
        concrete = true;
        // 議事日程のとおり then skips the entry this one already names with its title.
        const named = namedSchedule.exec(item.trim())?.[1];
        if (named !== undefined) {
          const value = numberOf(named);
          for (const picked of select({ from: value, to: value })) emitted.add(picked);
        }
        continue;
      }
      if (reference.concrete) concrete = true;
      // After a 議事日程のとおり expansion, every scheduled entry is already emitted.
      if (everything) continue;
      if (reference.targets === 'all') {
        everything = true;
        emit(scheduled);
        continue;
      }
      for (const range of reference.targets) {
        const key = `${range.from}-${range.to}`;
        if (expanded.has(key)) continue;
        expanded.add(key);
        emit(select(range));
      }
    }
    // A list made only of unresolved cross-references names no agenda entry.
    if (!concrete) entries = [];
  }
  if (entries.length === 0) return { status: 'not_listed', items: [], edited_by: null };
  // Slicing the source preserves every line ending and blank line inside an item.
  return {
    status: 'extracted',
    items: entries.map((entry) => text.slice(entry.start, entry.end)),
    edited_by: editor,
  };
}

/** The consecutive 本日 lists have separate entry indentation and share schedule references. */
function readListed(lines: Line[]): Entry[] | undefined {
  const sections: Line[][] = [];
  let section: Line[] | undefined;
  let hasHearing = false;
  for (const line of lines) {
    const { trimmed } = line;
    if (section && (rule.test(trimmed) || opening.test(trimmed) || scheduleHeading.test(trimmed))) {
      break;
    }
    if (isListedHeading(trimmed)) {
      section = [];
      sections.push(section);
      hasHearing ||= hearingHeading.test(trimmed);
      continue;
    }
    if (trimmed !== '') section?.push(line);
  }
  if (sections.length === 0) return;
  const printedHearing = hasHearing && /^昭和[^年]*年/u.test(lines[0]?.trimmed ?? '');
  return sections.flatMap((rows) => segment(rows, 'listed', printedHearing));
}

function isListedHeading(line: string): boolean {
  return meetingHeading.test(line) || hearingHeading.test(line);
}

/**
 * Entry lines of the first 議事日程 block, split into runs at dotted lines and at the rules that a
 * category heading follows. The date, scheduled time, rules, and notes before the first entry are
 * skipped; any other line there that is not an entry or a category heading ends the block, so an
 * entry-less block never reads into unrelated text.
 */
function readSchedule(lines: Line[]): Line[][] {
  const index = lines.findIndex((line) => scheduleHeading.test(line.trimmed));
  if (index === -1) return [];
  const block = lines.slice(index + 1);
  const runs: Line[][] = [];
  let run: Line[] = [];
  for (const [offset, line] of block.entries()) {
    const { trimmed } = line;
    if (isListedHeading(trimmed) || scheduleHeading.test(trimmed)) break;
    if (trimmed === '') continue;
    if (runs.length === 0 && run.length === 0) {
      if (category.test(trimmed) || startsScheduleEntry(trimmed)) {
        run.push(line);
      } else if (
        ![rule, dotted, scheduleDate, scheduleTime, note].some((shape) => shape.test(trimmed))
      ) {
        break;
      }
      continue;
    }
    if (opening.test(trimmed)) break;
    if (rule.test(trimmed)) {
      // Scanning forward from the rule keeps the lookahead within the blank lines it skips.
      let next = offset + 1;
      while (block[next]?.trimmed === '') next += 1;
      if (!category.test(block[next]?.trimmed ?? '')) break;
      runs.push(run);
      run = [];
      continue;
    }
    if (dotted.test(trimmed)) {
      runs.push(run);
      run = [];
      continue;
    }
    run.push(line);
  }
  runs.push(run);
  return runs.filter((entries) => entries.length > 0);
}

/** Clear schedule markers may start an entry at any indentation. */
function startsScheduleEntry(line: string, previous?: number): boolean {
  if (
    explicitEntry.test(line) ||
    damagedScheduleNumber.test(line) ||
    // A bare 請願 can be the last wrapped word of a petition title.
    inlineCategory.test(line) ||
    committee.test(line)
  ) {
    return true;
  }
  const ordinal = scheduleNumber.exec(line);
  if (ordinal?.[1] === undefined) return false;
  const suffix = line.slice(ordinal[0].length);
  if (scheduleCitation.test(suffix)) return false;
  // A bare ordinal in running text needs evidence that it belongs to this numbering run.
  return (
    previous === undefined ||
    suffix === '' ||
    ordinalSeparator.test(suffix) ||
    numberOf(ordinal[1]) === previous + 1
  );
}

/** Printed hearing lists use a fixed title column, with hanging commas beyond the edge. */
function fillsHearingColumn(line: Line): boolean {
  // A complete bill citation can end exactly at the column edge.
  if (/[号號][）)]$/u.test(line.trimmed)) return false;
  const width = line.trimmed.replace(/、$/u, '').length;
  return line.indentation === 1 && (width === 21 || width === 28);
}

/** The 本日 list can be unnumbered, so it also starts entries at its base indentation. */
function segment(rows: Line[], block: 'schedule' | 'listed', printedHearing = false): Entry[] {
  const baseIndentation =
    block === 'listed'
      ? rows.reduce((least, row) => Math.min(least, row.indentation), Number.POSITIVE_INFINITY)
      : undefined;
  const entries: Entry[] = [];
  let entryIndentation: number | undefined;
  let previous: Line | undefined;
  for (const row of rows) {
    const current = entries.at(-1);
    const explicitListedEntry = block === 'listed' && explicitEntry.test(row.trimmed);
    const wrapsHearingTitle =
      printedHearing &&
      previous !== undefined &&
      fillsHearingColumn(previous) &&
      (!explicitListedEntry || billNumberEnd.test(row.trimmed));
    const startsEntry =
      block === 'schedule'
        ? startsScheduleEntry(row.trimmed, current?.number) ||
          (row.indentation === entryIndentation && barePetitionNumber.test(row.trimmed))
        : !wrapsHearingTitle && (explicitListedEntry || row.indentation === baseIndentation);
    previous = row;
    if (current && !startsEntry) {
      current.end = row.end;
      continue;
    }
    entryIndentation = row.indentation;
    const number = scheduleNumber.exec(row.trimmed)?.[1];
    entries.push({
      start: row.start,
      end: row.end,
      number: number === undefined ? undefined : numberOf(number),
    });
  }
  return entries;
}

/** A 本日 pointer may also name additional business after its opening petition range. */
function scheduleReferenceOf(item: string): Reference | undefined {
  const compact = item.replace(/\s+/gu, '');
  if (wholeSchedule.test(compact)) return { targets: 'all', concrete: false };
  const mixed = mixedPetitionRange.exec(compact);
  if (mixed?.[1] !== undefined && mixed[2] !== undefined) {
    return { targets: [{ from: numberOf(mixed[1]), to: numberOf(mixed[2]) }], concrete: true };
  }
  const terms = scheduleReference.exec(compact)?.[1];
  if (terms === undefined) return;
  const ranges: { from: number; to: number }[] = [];
  for (const [, joiner, numeralText] of terms.matchAll(referenceTerm)) {
    const value = numberOf(numeralText as string);
    const last = ranges.at(-1);
    if (last && (joiner === 'より' || joiner === 'から' || joiner === '乃至')) last.to = value;
    else ranges.push({ from: value, to: value });
  }
  return { targets: ranges, concrete: false };
}

/**
 * Selects the entries a range refers to, in printed order. A range runs from its first numbered
 * entry to the entry carrying its last number, keeping unnumbered entries between them, such as a
 * misread 第, and stopping where numbering leaves the range or restarts.
 */
function selector(scheduled: Entry[]): (range: Range) => Entry[] {
  // The first printed position of each number, sorted by number: a range finds its start by binary
  // search, then takes the earliest position among the numbers it covers.
  const firsts = new Map<number, number>();
  for (const [position, entry] of scheduled.entries()) {
    if (entry.number !== undefined && !firsts.has(entry.number)) {
      firsts.set(entry.number, position);
    }
  }
  const starts = [...firsts].sort(([a], [b]) => a - b);
  return ({ from, to }) => {
    let low = 0;
    let high = starts.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((starts[middle] as [number, number])[0] < from) low = middle + 1;
      else high = middle;
    }
    let first = scheduled.length;
    for (let index = low; index < starts.length; index += 1) {
      const [number, position] = starts[index] as [number, number];
      if (number > to) break;
      first = Math.min(first, position);
    }
    const picked: Entry[] = [];
    let previous = -1;
    let pending: Entry[] = [];
    for (let position = first; position < scheduled.length; position += 1) {
      const entry = scheduled[position] as Entry;
      if (entry.number === undefined) {
        pending.push(entry);
        continue;
      }
      if (entry.number < from || entry.number > to || entry.number < previous) break;
      picked.push(...pending, entry);
      pending = [];
      previous = entry.number;
      if (entry.number === to) break;
    }
    return picked;
  };
}

/** Value of a printed number: Arabic digits, positional kanji (一〇), or kanji with units (三十六). */
function numberOf(printed: string): number {
  const ascii = printed.normalize('NFKC');
  if (/^[0-9]+$/u.test(ascii)) return Number(ascii);
  const values = Array.from(ascii, (character) => numeralValues.get(character) ?? Number.NaN);
  if (values.every((value) => value < 10)) {
    return values.reduce((total, value) => total * 10 + value, 0);
  }
  let total = 0;
  let pending = 0;
  for (const value of values) {
    if (value < 10) {
      pending = value;
    } else {
      total += (pending || 1) * value;
      pending = 0;
    }
  }
  return total + pending;
}
