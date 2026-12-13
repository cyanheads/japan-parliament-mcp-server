/**
 * @fileoverview Native NDL JSON success envelopes and their pagination invariants.
 * @module services/ndl/ndl-schema
 */

import { z } from 'zod';

const optionalText = z.string().nullish();
const position = z.int().positive();
const issueId = z.string().regex(/^[A-Za-z0-9]{21}$/);
const metadata = z.object({
  issueID: issueId,
  imageKind: z.string(),
  session: position,
  nameOfHouse: z.string(),
  nameOfMeeting: optionalText,
  issue: z.string(),
  date: optionalText,
  closing: optionalText,
  meetingURL: z.url({ protocol: /^https?$/ }),
  pdfURL: z.url({ protocol: /^https?$/ }).nullish(),
});
const speech = z.object({
  speechID: z.string().regex(/^[A-Za-z0-9]{21}_[0-9]{3,4}$/),
  speechOrder: z.int().nonnegative(),
  speaker: optionalText,
  speakerYomi: optionalText,
  speakerGroup: optionalText,
  speakerPosition: optionalText,
  speakerRole: optionalText,
  startPage: z.int().nonnegative().nullish(),
  speechURL: z.url({ protocol: /^https?$/ }),
  speech: optionalText,
});
const meetingSpeech = speech.extend({
  createTime: optionalText,
  updateTime: optionalText,
});
const speechHit = metadata.extend(speech.shape);
const meeting = metadata.extend({ speechRecord: z.array(meetingSpeech) });
const counts = z.object({
  numberOfRecords: z.int().nonnegative(),
  numberOfReturn: z.int().nonnegative(),
  startRecord: position,
  nextRecordPosition: position.nullable(),
});

/** Native NDL speech row, including the optional verbatim body. */
export type NdlSpeech = z.infer<typeof speech>;
/** Native NDL meeting speech row, including optional registration and update timestamps. */
export type NdlMeetingSpeech = z.infer<typeof meetingSpeech>;
/** Native NDL speech search row with its parent meeting metadata. */
export type NdlSpeechHit = z.infer<typeof speechHit>;
/** Native NDL meeting and its ordered transcript rows. */
export type NdlMeeting = z.infer<typeof meeting>;

function validPage(page: z.infer<typeof counts>, rows: readonly unknown[]): boolean {
  if (page.numberOfReturn !== rows.length) return false;
  if (rows.length === 0) return page.numberOfRecords === 0 && page.nextRecordPosition === null;
  const last = page.startRecord + rows.length - 1;
  if (last > page.numberOfRecords) return false;
  return page.nextRecordPosition === (last < page.numberOfRecords ? last + 1 : null);
}

function validSpeech(row: NdlSpeech, parentId: string): boolean {
  return (
    row.speechID.startsWith(`${parentId}_`) &&
    Number(row.speechID.slice(parentId.length + 1)) === row.speechOrder
  );
}

/** JSON validator for the speech endpoint, including empty responses that omit the array. */
export const ndlSpeechPage = counts
  .extend({
    speechRecord: z
      .array(speechHit)
      .optional()
      .transform((rows) => rows ?? []),
  })
  .refine(
    (page) =>
      validPage(page, page.speechRecord) &&
      page.speechRecord.every((row) => validSpeech(row, row.issueID)),
  );

/** Native NDL speech page with an explicit record array even on zero results. */
export type NdlSpeechPage = z.infer<typeof ndlSpeechPage>;

/** JSON validator for an exact issue-ID lookup. */
export const ndlMeetingPage = counts
  .extend({
    meetingRecord: z
      .array(meeting)
      .max(1)
      .optional()
      .transform((rows) => rows ?? []),
  })
  .refine(
    (page) =>
      page.startRecord === 1 &&
      page.numberOfRecords === page.numberOfReturn &&
      validPage(page, page.meetingRecord) &&
      page.meetingRecord.every((row) => {
        const order = new Set(row.speechRecord.map((speech) => speech.speechOrder));
        return (
          order.size === row.speechRecord.length &&
          row.speechRecord.every((speech) => validSpeech(speech, row.issueID))
        );
      }),
  );
