/** Public metadata and original Japanese text for an NDL speech. */

import { z } from '@cyanheads/mcp-ts-core';

import type { NdlMeetingSpeech, NdlSpeech } from '../ndl/ndl-schema.js';

/** Speech outline row, also present in search and text mode. */
export const SpeechMetadataSchema = z.object({
  speech_id: z.string().describe('Canonical NDL speech ID.'),
  speech_order: z.int().nonnegative().describe('Speech order within the sitting.'),
  header: z
    .boolean()
    .describe(
      'True for the order-zero record, which holds the sitting header (agenda and attendance) or an ancillary publication rather than a speech.',
    ),
  speaker: z.string().nullable().describe('Speaker name as supplied by NDL.'),
  speaker_yomi: z
    .string()
    .nullable()
    .describe('Japanese reading of the speaker name, if supplied.'),
  speaker_group: z.string().nullable().describe('Speaker parliamentary group, if supplied.'),
  speaker_position: z.string().nullable().describe('Speaker position, if supplied.'),
  speaker_role: z.string().nullable().describe('Speaker role, if supplied.'),
  speaker_label: z
    .string()
    .nullable()
    .describe(
      'Speaker tag as printed at the start of the speech, such as 政府参考人（小柳誠二君） or 平国務大臣, with the capacity the person spoke in where one is printed. Null for the order-zero record and for text without a printed tag.',
    ),
  start_page: z
    .int()
    .nullable()
    .describe('First PDF page of this speech, or null when NDL supplies no page number.'),
  speech_url: z.string().describe('Official NDL URL for this speech.'),
  character_count: z
    .int()
    .nonnegative()
    .nullable()
    .describe('Code points in the original text, or null for absent text.'),
});

/** Meeting speech outline row, adding NDL registration and update timestamps. */
export const MeetingSpeechMetadataSchema = SpeechMetadataSchema.extend({
  record_created_at: z
    .string()
    .nullable()
    .describe(
      'Verbatim NDL record registration timestamp string with no time-zone assumption, or null when absent.',
    ),
  record_updated_at: z
    .string()
    .nullable()
    .describe(
      'Verbatim NDL record update timestamp string with no time-zone assumption, or null when absent. An update timestamp does not by itself establish a wording change.',
    ),
});

/** A meeting speech row with full text in text mode. */
export const MeetingSpeechTextSchema = MeetingSpeechMetadataSchema.extend({
  text: z.string().nullable().describe('Verbatim NDL text, including an empty string or null.'),
});

/** The tag sits between an opening ○ and the first full-width space of the first printed line. */
const speakerTag = /^○([^\r\n\u3000]+)\u3000/u;

/** Map speech metadata and count code points without altering the source text. */
export function toSpeechMetadata(record: NdlSpeech): z.infer<typeof SpeechMetadataSchema> {
  const text = record.speech ?? null;
  return {
    speech_id: record.speechID,
    speech_order: record.speechOrder,
    header: record.speechOrder === 0,
    speaker: record.speaker ?? null,
    speaker_yomi: record.speakerYomi ?? null,
    speaker_group: record.speakerGroup ?? null,
    speaker_position: record.speakerPosition ?? null,
    speaker_role: record.speakerRole ?? null,
    speaker_label: record.speechOrder === 0 ? null : (speakerTag.exec(text ?? '')?.[1] ?? null),
    start_page: record.startPage || null,
    speech_url: record.speechURL,
    character_count: text === null ? null : Array.from(text).length,
  };
}

/** Map meeting speech metadata, preserving NDL timestamps verbatim without zone or order assumptions. */
export function toMeetingSpeechMetadata(
  record: NdlMeetingSpeech,
): z.infer<typeof MeetingSpeechMetadataSchema> {
  return {
    ...toSpeechMetadata(record),
    record_created_at: record.createTime ?? null,
    record_updated_at: record.updateTime ?? null,
  };
}

/** Map a meeting speech row with verbatim text, preserving the distinction between empty and absent. */
export function toMeetingSpeechText(
  record: NdlMeetingSpeech,
): z.infer<typeof MeetingSpeechTextSchema> {
  return { ...toMeetingSpeechMetadata(record), text: record.speech ?? null };
}
