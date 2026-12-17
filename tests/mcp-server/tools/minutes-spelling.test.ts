/** @fileoverview Verbatim speech excerpts and agenda extraction across Japanese spellings. */
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getMeetingTool } from '@/mcp-server/tools/definitions/get-meeting.tool.js';
import { searchMeetingsTool } from '@/mcp-server/tools/definitions/search-meetings.tool.js';
import { searchSpeechesTool } from '@/mcp-server/tools/definitions/search-speeches.tool.js';
import { expectSourceData } from './result-assertions.js';

const issueID = '100114390X04819471209';
const meetingURL = `https://kokkai.ndl.go.jp/#/${issueID}`;
const meeting = {
  issueID,
  imageKind: '会議録',
  session: 1,
  nameOfHouse: '参議院',
  nameOfMeeting: '委員会',
  issue: '第48号',
  date: '1947-12-09',
  meetingURL,
};
const editor = 'japan-parliament-mcp-server';
const fetch = vi.fn<typeof globalThis.fetch>();

function speech(speechOrder: number, text: string | null) {
  const speechID = `${issueID}_${String(speechOrder).padStart(3, '0')}`;
  return {
    speechID,
    speechOrder,
    speech: text,
    speechURL: `https://kokkai.ndl.go.jp/#/${speechID}`,
  };
}

function page(total: number, returned: number, next: number | null = null) {
  return {
    numberOfRecords: total,
    numberOfReturn: returned,
    startRecord: 1,
    nextRecordPosition: next,
  };
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});

beforeEach(() => {
  fetch.mockReset();
  fetch.mockImplementation(() => {
    throw new Error('Unexpected upstream request');
  });
  vi.stubGlobal('fetch', fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.useRealTimers();
});

async function finish<T>(operation: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(3000);
  return operation;
}

it('keeps a verbatim near-end excerpt, opening fallback and unavailable body', async () => {
  const source = `${'前'.repeat(150)}${'𠮷か\u3099'.repeat(135)}ＡＢＣ末`;
  const opening = '序'.repeat(500);
  fetch.mockResolvedValueOnce(
    Response.json({
      ...page(3, 3),
      speechRecord: [
        { ...meeting, ...speech(1, source) },
        { ...meeting, ...speech(2, opening) },
        { ...meeting, ...speech(3, null) },
      ],
    }),
  );
  const result = await finish(runToolContract(searchSpeechesTool, { keywords: 'abc' }));
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    records: [
      {
        body: {
          kind: 'excerpt',
          text: `${'前'.repeat(71)}${'𠮷か\u3099'.repeat(135)}ＡＢＣ末`,
          basis: 'match',
        },
      },
      {
        body: {
          kind: 'excerpt',
          text: '序'.repeat(480),
          basis: 'opening',
          cut: true,
          edited_by: editor,
        },
      },
      { body: { kind: 'unavailable', text: null } },
    ],
  });
});

it('keeps a modern agenda and its opening boundary while rejecting inline headings', async () => {
  fetch.mockResolvedValueOnce(
    Response.json({
      ...page(3, 3),
      speechRecord: [
        {
          ...meeting,
          ...speech(
            0,
            '　○本日の会議に付した案件：\r\n　○第一号議案\r\n　　（提出者）\r\n　午後一時開議\r\n　報告',
          ),
        },
        { ...meeting, ...speech(0, '報告　本日の会議に付した案件\n　○対象外') },
        { ...meeting, ...speech(0, null) },
      ],
    }),
  );
  const result = await finish(runToolContract(searchMeetingsTool, { session_from: 1 }));
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    records: [
      {
        agenda: {
          status: 'extracted',
          items: ['　○第一号議案\r\n　　（提出者）'],
          edited_by: editor,
        },
      },
      { agenda: { status: 'not_listed', items: [], edited_by: null } },
      { agenda: { status: 'header_unavailable', items: [], edited_by: null } },
    ],
  });
});

it.each([
  {
    keywords: 'まいなんばー けいざい',
    printed: 'ﾏｲﾅﾝﾊﾞｰ',
  },
  {
    keywords: 'マイナンバー',
    printed: 'まいなんは\u3099ー',
  },
  {
    keywords: '会経済国関号発続',
    printed: '會經濟國關號發續',
  },
  {
    keywords: '會經濟國關號發續',
    printed: '会経済国関号発続',
  },
  { keywords: '付帯決議', printed: '附帯決議' },
  { keywords: '附則', printed: '付則' },
  { keywords: '渡邉', printed: '渡辺' },
  { keywords: '渡辺', printed: '渡邉' },
  { keywords: '連合', printed: '聯合' },
  { keywords: '聯合', printed: '連合' },
  { keywords: '嶋根', printed: '島根' },
  { keywords: '島根', printed: '嶋根' },
  { keywords: '𠮷渡边', printed: '𠮷渡邊' },
  { keywords: '岛根', printed: '嶌根' },
  { keywords: '㠀根', printed: '嶹根' },
  { keywords: '联合', printed: '聯合' },
  { keywords: '连合', printed: '聯合' },
])(
  'locates $keywords in the original script at its source offset',
  async ({ keywords, printed }) => {
    const source = `${'前'.repeat(600)}𠮷か\u3099${printed}${'末'.repeat(480)}`;
    fetch.mockResolvedValueOnce(
      Response.json({
        ...page(30, 1, 2),
        speechRecord: [{ ...meeting, ...speech(1, source) }],
      }),
    );
    const result = await finish(runToolContract(searchSpeechesTool, { keywords, limit: 1 }));
    expectSourceData(result);
    expect(result.structuredContent).toMatchObject({
      total: 30,
      returned: 1,
      next_start: 2,
      records: [
        {
          body: {
            kind: 'excerpt',
            text: `${'前'.repeat(117)}𠮷か\u3099${printed}${'末'.repeat(360 - Array.from(printed).length)}`,
            cut: true,
            basis: 'match',
            edited_by: editor,
          },
        },
      ],
    });
    expect(new URL(String(fetch.mock.calls[0]?.[0])).searchParams.get('any')).toBe(keywords);
  },
);

it.each([
  { keywords: 'きやつち', printed: 'キャッチ' },
  { keywords: '闘争', printed: '鬪爭' },
  { keywords: '学校', printed: '學\r\n　　　校' },
  { keywords: '官庁', printed: '官廰' },
  { keywords: '官廰', printed: '官庁' },
])('excerpts $printed for $keywords on both surfaces', async ({ keywords, printed }) => {
  const source = `${'前'.repeat(600)}𠮷${printed}${'末'.repeat(480)}`;
  fetch.mockResolvedValueOnce(
    Response.json({ ...page(1, 1), speechRecord: [{ ...meeting, ...speech(1, source) }] }),
  );
  const result = await finish(runToolContract(searchSpeechesTool, { keywords }));
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    records: [
      {
        body: {
          kind: 'excerpt',
          text: `${'前'.repeat(119)}𠮷${printed}${'末'.repeat(360 - Array.from(printed).length)}`,
          cut: true,
          basis: 'match',
          edited_by: editor,
        },
      },
    ],
  });
});

it('extracts the historical heading in meeting search and keeps the rule outside the items', async () => {
  const first = '○昭和二十二年法律第七十二號日本國\r\n　憲法施行の際現に效力を有する命令';
  const second = '○委員長の報告';
  const header = `　　本日の會議に付した事件\r\n${first}\r\n${second}\r\n　　—————————————\r\n　報告`;
  fetch.mockResolvedValueOnce(
    Response.json({
      ...page(2, 2),
      speechRecord: [
        { ...meeting, ...speech(0, header) },
        { ...meeting, ...speech(0, '報告　本日の會議に付した事件\r\n○対象外') },
      ],
    }),
  );
  const result = await finish(runToolContract(searchMeetingsTool, { session_from: 1, limit: 2 }));
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    records: [
      { agenda: { status: 'extracted', items: [first, second], edited_by: editor } },
      { agenda: { status: 'not_listed', items: [], edited_by: null } },
    ],
  });
});

it('opens the agenda window at an item NDL matched across punctuation and a line break', async () => {
  const items = [
    '○農業機械化促進法の一部を改正する法律案（内\r\n　閣提出、衆議院送付）',
    '○基盤整備の促進に関する法律案（内閣提出\r\n　、衆議院送付）',
  ];
  fetch.mockResolvedValueOnce(
    Response.json({
      ...page(1, 1),
      speechRecord: [
        { ...meeting, ...speech(0, `　　本日の会議に付した案件\r\n${items.join('\r\n')}`) },
      ],
    }),
  );
  const result = await finish(
    runToolContract(searchMeetingsTool, {
      keywords: '促進に関する法律案内閣提出衆議院送付',
      agenda_limit: 1,
    }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    records: [{ agenda: { items: [items[1]], offset: 1, total_items: 2 } }],
  });
});

it('extracts the older heading variant from a meeting text page starting after the header', async () => {
  const first = '　派遣委員の報告聽取に関する件';
  const second = '　閉会中審査事件の報告書に関する件';
  const header = `　○ 本日の会議に付した事件：\r\n${first}\r\n${second}\r\n　午後一時開會\r\n　報告`;
  fetch.mockResolvedValueOnce(
    Response.json({
      ...page(1, 1),
      meetingRecord: [
        { ...meeting, speechRecord: [speech(0, header), speech(1, '本文'), speech(2, '続き')] },
      ],
    }),
  );
  const result = await finish(
    runToolContract(getMeetingTool, {
      issue_id: issueID,
      include_text: true,
      start_order: 1,
      limit: 1,
    }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    agenda: { status: 'extracted', items: [first, second], edited_by: editor },
    next_order: 2,
    speeches: [{ text: '本文' }],
  });
  expect(getMeetingTool.output.parse(result.structuredContent).notices).not.toContain(
    'An agenda was unavailable in this header. Consult the original minutes or PDF.',
  );
});
