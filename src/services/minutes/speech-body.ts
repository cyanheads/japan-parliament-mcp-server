/** Search speech body variants and verbatim excerpts. */

import { z } from '@cyanheads/mcp-ts-core';

const editor = 'japan-parliament-mcp-server';
const excerptLength = 480;
const precedingCodePoints = 120;
const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const modernKanji = new Map([
  ['會', '会'],
  ['經', '経'],
  ['濟', '済'],
  ['國', '国'],
  ['關', '関'],
  ['號', '号'],
  ['發', '発'],
  ['續', '続'],
]);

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
    else folded += modernKanji.get(character) ?? character.toUpperCase().toLowerCase();
  }
  return folded;
}

function locateMatch(text: string, keywords: string): number | undefined {
  const sourcePositions: number[] = [];
  let sourcePosition = 0;
  let foldedText = '';
  for (const { segment } of graphemes.segment(text)) {
    const folded = foldText(segment);
    // String.indexOf reports UTF-16 offsets. Each offset points to a source code point index.
    for (let offset = 0; offset < folded.length; offset += 1) {
      sourcePositions.push(sourcePosition);
    }
    foldedText += folded;
    sourcePosition += Array.from(segment).length;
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
