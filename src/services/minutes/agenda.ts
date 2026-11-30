/** Agenda extraction from order-zero minutes, retaining the source spelling and layout. */

import { z } from '@cyanheads/mcp-ts-core';

const editor = 'japan-parliament-mcp-server';
const heading = /^(?:○\s*)?本日の[会會]議に付した(?:案件|事件)\s*[:：]?$/u;
const rule = /^(?:[◇・\s]*[‐‑‒–—―−ーｰ─━═－-]){2,}[◇・\s]*$/u;
const opening =
  /^(?:○\s*)?(?:午前|午後)\s*[〇零一二三四五六七八九十壱弐参拾0-9０-９]+\s*[時时](?:[〇零一二三四五六七八九十壱弐参拾0-9０-９\s]+分|\s*半)?\s*開[議会會]$/u;
const explicitEntry =
  /^(?:○|日程\s*第|第[〇零一二三四五六七八九十百千万壱弐参拾0-9０-９]+[号號]|(?:第\s*)?[〇零一二三四五六七八九十百千万壱弐参拾0-9０-９]+(?:[、．.)）]|\s{1,}))/u;

/** Extraction status, source item text, and the editor when items were extracted. */
export const AgendaSchema = z.object({
  status: z
    .enum(['extracted', 'not_listed', 'header_unavailable'])
    .describe(
      'Whether the agenda was extracted, missing from the header, or the header text was unavailable.',
    ),
  items: z
    .array(z.string())
    .describe('Source agenda entries in printed order, including continuation lines.'),
  edited_by: z
    .literal(editor)
    .nullable()
    .describe('Server that extracted the agenda, or null when no items were extracted.'),
});

/** Read the printed agenda from the order-zero record, with no title reconstruction. */
export function extractAgenda(text: string | null | undefined): z.infer<typeof AgendaSchema> {
  if (text == null || text === '') {
    return { status: 'header_unavailable', items: [], edited_by: null };
  }

  const rows: { start: number; end: number; indentation: number; trimmed: string }[] = [];
  let inAgenda = false;
  for (const line of text.matchAll(/[^\r\n]+/gu)) {
    const trimmed = line[0].trim();
    if (!inAgenda) {
      inAgenda = heading.test(trimmed);
      continue;
    }
    if (rule.test(trimmed) || opening.test(trimmed)) break;
    if (trimmed === '') continue;
    rows.push({
      start: line.index,
      end: line.index + line[0].length,
      indentation: line[0].length - line[0].trimStart().length,
      trimmed,
    });
  }
  if (rows.length === 0) return { status: 'not_listed', items: [], edited_by: null };

  const baseIndentation = rows.reduce(
    (least, row) => Math.min(least, row.indentation),
    Number.POSITIVE_INFINITY,
  );
  const items: string[] = [];
  let start: number | undefined;
  let end = 0;
  for (const row of rows) {
    if (start === undefined) {
      start = row.start;
    } else if (row.indentation === baseIndentation || explicitEntry.test(row.trimmed)) {
      items.push(text.slice(start, end));
      start = row.start;
    }
    // Slicing the source preserves every line ending and blank line inside the item.
    end = row.end;
  }
  if (start !== undefined) items.push(text.slice(start, end));
  return { status: 'extracted', items, edited_by: editor };
}
