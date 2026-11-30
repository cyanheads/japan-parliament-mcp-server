/** Public sitting metadata and OCR provenance from the National Diet Library. */

import { z } from '@cyanheads/mcp-ts-core';

import type { NdlMeeting, NdlSpeechHit } from '../ndl/ndl-schema.js';

const ocrKinds = new Set(['目次', '索引', '附録', '追録']);

/** Metadata shared by search hits and meeting detail. */
export const MeetingMetadataSchema = z.object({
  issue_id: z.string().describe('Canonical NDL sitting ID.'),
  kind: z.string().describe('Publication kind as printed by NDL.'),
  session: z.int().describe('Number of the Diet session.'),
  house: z.string().describe('Japanese house label as supplied by NDL.'),
  meeting_name: z.string().nullable().describe('Japanese meeting name, if supplied.'),
  issue: z.string().describe('Original publication issue label.'),
  date: z.string().nullable().describe('Gregorian sitting date, if supplied.'),
  closing: z
    .string()
    .nullable()
    .describe('Source label for a closed-session sitting, if supplied.'),
  meeting_url: z.string().describe('Official NDL minutes URL.'),
  pdf_url: z.string().nullable().describe('Official PDF URL, if supplied.'),
  ocr: z.boolean().describe('Sessions 1–144 and documented machine-read ancillary publications.'),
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
