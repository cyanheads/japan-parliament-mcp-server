/** @fileoverview PDF pagination across speech search and both meeting reading modes. */
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { getMeetingTool } from '@/mcp-server/tools/definitions/get-meeting.tool.js';
import { searchSpeechesTool } from '@/mcp-server/tools/definitions/search-speeches.tool.js';
import { expectSourceData } from './result-assertions.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('preserves reported PDF pages and leaves missing pages unknown in each reading mode', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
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
  const search = await runToolContract(searchSpeechesTool, { issue_id: issueID });
  expectSourceData(search);
  expect(search.structuredContent).toMatchObject({ records: expected });
  for (const include_text of [false, true]) {
    const reading = runToolContract(getMeetingTool, { issue_id: issueID, include_text });
    await vi.advanceTimersByTimeAsync(3000);
    const result = await reading;
    expectSourceData(result);
    expect(result.structuredContent).toMatchObject({ speeches: expected });
  }
});
