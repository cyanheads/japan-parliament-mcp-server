/** Public sitting metadata and OCR provenance from the National Diet Library. */

import { z } from '@cyanheads/mcp-ts-core';

import type { NdlMeeting, NdlSpeechHit } from '../ndl/ndl-schema.js';

const ocrKinds = new Set(['目次', '索引', '附録', '追録']);

/** Metadata shared by search hits and meeting detail. */
export const MeetingMetadataSchema = z.object({
  issue_id: z.string().describe('Canonical NDL sitting ID.'),
  kind: z
    .string()
    .describe(
      'Publication kind as printed by NDL: 会議録 (minutes), 目次 (contents), 索引 (index), 附録 (appendix), or 追録 (supplement).',
    ),
  session: z.int().describe('Number of the Diet session.'),
  house: z.string().describe('Japanese house label as supplied by NDL.'),
  meeting_name: z.string().nullable().describe('Japanese meeting name, if supplied.'),
  issue: z.string().describe('Printed issue label, such as 第1号 or 閉会後第1号.'),
  date: z.string().nullable().describe('Gregorian sitting date, if supplied.'),
  closing: z
    .string()
    .nullable()
    .describe(
      'NDL closing label (閉) when supplied, otherwise null. Recess sittings can also carry null. Use closing_only in search tools to find sittings held while the Diet was out of session.',
    ),
  meeting_url: z.string().describe('Official NDL minutes URL.'),
  pdf_url: z.string().nullable().describe('Official PDF URL, if supplied.'),
  ocr: z
    .boolean()
    .describe(
      'True for sessions 1–144 and machine-read 目次, 索引, 附録, or 追録 records, whose text can contain OCR errors.',
    ),
});

/** Map a validated source record while preserving original Japanese labels and links. */
export function toMeetingMetadata(
  record: NdlMeeting | NdlSpeechHit,
): z.infer<typeof MeetingMetadataSchema> {
  return {
    issue_id: record.issueID,
    kind: record.imageKind,
    session: record.session,
    house: record.nameOfHouse,
    meeting_name: record.nameOfMeeting ?? null,
    issue: record.issue,
    date: record.date ?? null,
    closing: record.closing ?? null,
    meeting_url: record.meetingURL,
    pdf_url: record.pdfURL ?? null,
    ocr: (record.session >= 1 && record.session <= 144) || ocrKinds.has(record.imageKind),
  };
}
