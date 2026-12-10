/** Search speech body variants and verbatim excerpts. */

import { z } from '@cyanheads/mcp-ts-core';
import { locateKeyword } from './keyword-matching.js';

const editor = 'japan-parliament-mcp-server';
const excerptLength = 480;
const precedingCodePoints = 120;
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
  const match = locateKeyword(text, keywords);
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
