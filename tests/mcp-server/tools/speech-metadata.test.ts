/** @fileoverview Speech metadata contracts (PDF pagination and NDL timestamps) across tools. */
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { getMeetingTool } from '@/mcp-server/tools/definitions/get-meeting.tool.js';
import { searchSpeechesTool } from '@/mcp-server/tools/definitions/search-speeches.tool.js';
import { toSpeechMetadata } from '@/services/minutes/speech-metadata.js';
import { expectSourceData } from './result-assertions.js';

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.useRealTimers();
});

async function settle<T>(operation: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(3_000);
  return operation;
}

const singlePage = {
  numberOfRecords: 1,
  numberOfReturn: 1,
  startRecord: 1,
  nextRecordPosition: null,
};

function kokkaiMeeting(fields: { issueID: string; session: number; issue: string; date: string }) {
  return {
    ...fields,
    imageKind: '会議録',
    nameOfHouse: '参議院',
    nameOfMeeting: '本会議',
    closing: null,
    meetingURL: `https://kokkai.ndl.go.jp/txt/${fields.issueID}`,
    pdfURL: `https://kokkai.ndl.go.jp/pdf/${fields.issueID}`,
  };
}

it('preserves reported PDF pages and leaves missing pages unknown in each reading mode', async () => {
  const issueID = '101003968X00119501213';
  const meeting = {
    issueID,
    session: 10,
    imageKind: '会議録',
    nameOfHouse: '衆議院',
    issue: '第1号',
    meetingURL: `https://kokkai.ndl.go.jp/#/${issueID}`,
  };
  const rows = [{ startPage: 8 }, { startPage: null }, {}, { startPage: 0 }].map(
    (page, speechOrder) => {
      const speechID = `${issueID}_${String(speechOrder).padStart(3, '0')}`;
      return {
        ...page,
        speechOrder,
        speechID,
        speechURL: `https://kokkai.ndl.go.jp/#/${speechID}`,
      };
    },
  );
  const counts = { startRecord: 1, nextRecordPosition: null };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url) => {
      if (new URL(String(url)).pathname === '/api/speech') {
        return Response.json({
          ...counts,
          numberOfReturn: rows.length,
          numberOfRecords: rows.length,
          speechRecord: rows.map((row) => ({ ...meeting, ...row })),
        });
      }
      return Response.json({
        ...counts,
        numberOfReturn: 1,
        numberOfRecords: 1,
        meetingRecord: [{ ...meeting, speechRecord: rows }],
      });
    }),
  );
  const expected = [
    { start_page: 8 },
    { start_page: null },
    { start_page: null },
    { start_page: null },
  ];
  const search = await settle(runToolContract(searchSpeechesTool, { issue_id: issueID }));
  expectSourceData(search);
  expect(search.structuredContent).toMatchObject({ records: expected });
  for (const include_text of [false, true]) {
    const result = await settle(
      runToolContract(getMeetingTool, { issue_id: issueID, include_text }),
    );
    expectSourceData(result);
    expect(result.structuredContent).toMatchObject({ speeches: expected });
  }
});

it.each([
  [
    'a title and name',
    '○政府参考人（小柳誠二君）　お答え申し上げます。',
    '政府参考人（小柳誠二君）',
  ],
  ['a surname and role', '○平国務大臣　お答え申し上げます。', '平国務大臣'],
  [
    'a name within a title',
    '○山本（猛）委員長代理　次に、　お諮りします。',
    '山本（猛）委員長代理',
  ],
  ['a tag alone on its line', '○円議員　\r\n　お答え申し上げます。', '円議員'],
  [
    'only the first of two tags',
    '○委員長（鹿島俊雄君）　速記を\r\n　○森証人　はい。',
    '委員長（鹿島俊雄君）',
  ],
  ['no full-width space on the first line', '○休憩\r\n　午後一時開会', null],
  ['no full-width space before a bare line feed', '○休憩\n　午後一時開会', null],
  ['no full-width space at all', '○質問いたします。', null],
  ['nothing between the mark and the space', '○　質問いたします。', null],
  ['an indented mark', '　○委員長（鹿島俊雄君）　速記を起こして。', null],
  ['a different opening mark', '〇委員長（鹿島俊雄君）　速記を起こして。', null],
  ['no opening mark', '質問いたします。　以上です。', null],
  ['an empty text', '', null],
  ['a null text', null, null],
  ['no text', undefined, null],
])('reads the printed speaker tag from text with %s', (_kind, text, label) => {
  const row = (speechOrder: number) => ({
    speechID: `121715254X01920250516_00${speechOrder}`,
    speechOrder,
    speechURL: 'https://kokkai.ndl.go.jp/',
    speech: text,
  });
  expect(toSpeechMetadata(row(1)).speaker_label).toBe(label);
  expect(toSpeechMetadata(row(0)).speaker_label).toBeNull();
});

it('retains verbatim NDL registration and update timestamps in outline and text modes and normalizes missing values to null', async () => {
  const issueID = '121715254X01920250516';
  const meeting = kokkaiMeeting({ issueID, session: 217, issue: '第19号', date: '2025-05-16' });
  const rows = [
    {
      speechID: `${issueID}_000`,
      speechOrder: 0,
      speaker: '会議録情報',
      startPage: 1,
      speech: '○本日の会議に付した案件\r\n　第一　議案',
      createTime: null,
      updateTime: null,
      speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/0`,
    },
    {
      speechID: `${issueID}_001`,
      speechOrder: 1,
      speaker: '山田太郎',
      startPage: 2,
      speech: '質問いたします。',
      speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/1`,
    },
    {
      speechID: `${issueID}_057`,
      speechOrder: 57,
      speaker: '関口昌一',
      speakerYomi: 'せきぐちまさかず',
      speakerGroup: '各派に属しない議員',
      speakerPosition: '議長',
      speakerRole: null,
      startPage: 19,
      speech: '○議長（関口昌一君）　本日はこれにて散会いたします。',
      createTime: '2025-08-20 00:58:40',
      updateTime: '2025-08-20 10:25:44',
      speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/57`,
    },
  ];
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ ...singlePage, meetingRecord: [{ ...meeting, speechRecord: rows }] }),
  );
  vi.stubGlobal('fetch', fetch);

  const expectedAll = [
    {
      speech_id: `${issueID}_000`,
      speaker_label: null,
      record_created_at: null,
      record_updated_at: null,
    },
    {
      speech_id: `${issueID}_001`,
      speaker_label: null,
      record_created_at: null,
      record_updated_at: null,
    },
    {
      speech_id: `${issueID}_057`,
      speaker_label: '議長（関口昌一君）',
      record_created_at: '2025-08-20 00:58:40',
      record_updated_at: '2025-08-20 10:25:44',
    },
  ];
  const outline = await settle(runToolContract(getMeetingTool, { issue_id: issueID }));
  expectSourceData(outline);
  expect(outline.structuredContent).toMatchObject({ mode: 'outline', speeches: expectedAll });

  const textPage = await settle(
    runToolContract(getMeetingTool, { issue_id: issueID, include_text: true }),
  );
  expectSourceData(textPage);
  expect(textPage.structuredContent).toMatchObject({ mode: 'text', speeches: expectedAll });

  const bySpeechId = await settle(runToolContract(getMeetingTool, { speech_id: `${issueID}_057` }));
  expectSourceData(bySpeechId);
  expect(bySpeechId.structuredContent).toMatchObject({
    mode: 'text',
    speeches: [
      {
        speech_id: `${issueID}_057`,
        record_created_at: '2025-08-20 00:58:40',
        record_updated_at: '2025-08-20 10:25:44',
        text: '○議長（関口昌一君）　本日はこれにて散会いたします。',
      },
    ],
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('preserves historical rows where updateTime precedes createTime verbatim', async () => {
  const issueID = '100115254X00119470520';
  const meeting = kokkaiMeeting({ issueID, session: 1, issue: '第1号', date: '1947-05-20' });
  const header = {
    speechID: `${issueID}_000`,
    speechOrder: 0,
    speaker: '会議録情報',
    startPage: 1,
    speech: '昭和二十二年五月二十日（火曜日）\r\n議事日程　第一号\r\n　第一　議長の選挙',
    createTime: '2019-09-05 07:15:15',
    updateTime: '2019-09-05 05:23:55',
    speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/0`,
  };
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ ...singlePage, meetingRecord: [{ ...meeting, speechRecord: [header] }] }),
  );
  vi.stubGlobal('fetch', fetch);

  const expected = {
    speech_id: `${issueID}_000`,
    record_created_at: '2019-09-05 07:15:15',
    record_updated_at: '2019-09-05 05:23:55',
  };
  const outline = await settle(runToolContract(getMeetingTool, { issue_id: issueID }));
  expectSourceData(outline);
  expect(outline.structuredContent).toMatchObject({ mode: 'outline', speeches: [expected] });

  const text = await settle(runToolContract(getMeetingTool, { speech_id: `${issueID}_000` }));
  expectSourceData(text);
  expect(text.structuredContent).toMatchObject({
    mode: 'text',
    speeches: [{ ...expected, text: header.speech }],
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('keeps record timestamps off jpparl_search_speeches rows and makes strictly one request per page', async () => {
  const issueID = '121715254X01920250516';
  const meeting = kokkaiMeeting({ issueID, session: 217, issue: '第19号', date: '2025-05-16' });
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      ...singlePage,
      speechRecord: [
        {
          ...meeting,
          speechID: `${issueID}_057`,
          speechOrder: 57,
          speaker: '関口昌一',
          startPage: 19,
          speech: '○議長（関口昌一君）　本日はこれにて散会いたします。',
          speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/57`,
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetch);

  const result = await settle(runToolContract(searchSpeechesTool, { issue_id: issueID }));
  expectSourceData(result);
  const { records } = searchSpeechesTool.output.parse(result.structuredContent);
  expect(records).toMatchObject([{ speaker_label: '議長（関口昌一君）' }]);
  expect(records[0]).not.toHaveProperty('record_created_at');
  expect(records[0]).not.toHaveProperty('record_updated_at');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(searchSpeechesTool.description).toContain('jpparl_get_meeting');
  expect(searchSpeechesTool.description).toContain('timestamp');
});
