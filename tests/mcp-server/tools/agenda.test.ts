/** @fileoverview Caller-visible agenda extraction and render parity for historical headers. */
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { getMeetingTool } from '@/mcp-server/tools/definitions/get-meeting.tool.js';
import { searchMeetingsTool } from '@/mcp-server/tools/definitions/search-meetings.tool.js';
import { expectSourceData } from './result-assertions.js';

const hearingItem = '　臨時石炭鉱業管理について';
const meetingItem = '　経済力集中排除法案に関する連合審査会開会の\r\n　件';
const pointer = '　一、日程第四十一';
const petition = '　第四一　地方税法の一部改正に伴\r\n　　う市県民税減収補てんに関する\r\n　　請願';
const rule = '　　　　—————————————';

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
afterAll(() => {
  vi.useRealTimers();
});

it.each([
  {
    name: 'a bill citation wrapped after the proposer',
    issueID: '106104158X00119690325',
    session: 61,
    house: '衆議院',
    meetingName: '建設委員会公聴会',
    issue: '第1号',
    date: '1969-03-25',
    header: [
      '昭和四十四年三月二十五日（火曜日）',
      '本日の公聴会で意見を聞いた案件',
      '　公営住宅法の一部を改正する法律案（内閣提出',
      '　第二六号）',
      rule,
    ],
    items: ['　公営住宅法の一部を改正する法律案（内閣提出\r\n　第二六号）'],
  },
  {
    name: 'separate historical bills and wraps at the same column edge',
    issueID: '106703900X00119711208',
    session: 67,
    house: '衆議院',
    meetingName: '沖縄及び北方問題に関する特別委員会公聴会',
    issue: '第1号',
    date: '1971-12-08',
    header: [
      '昭和四十六年十二月八日（水曜日）',
      '本日の公聴会で意見を聞いた案件',
      '　沖繩振興開発特別措置法案（内閣提出第三号）',
      '　沖繩における公用地等の暫定使用に関する法律',
      '　案（内閣提出第六号）',
      rule,
    ],
    items: [
      '　沖繩振興開発特別措置法案（内閣提出第三号）',
      '　沖繩における公用地等の暫定使用に関する法律\r\n　案（内閣提出第六号）',
    ],
  },
  {
    name: 'consecutive historical hearing and meeting lists',
    issueID: '100104286X00419471016',
    session: 1,
    house: '衆議院',
    meetingName: '鉱工業委員会公聴会',
    issue: '第4号',
    date: '1947-10-16',
    header: [
      '昭和二十二年十月十六日（木曜日）',
      '本日の公聽会で意見を聽いた案件',
      hearingItem,
      '本日の会議に付した事件',
      meetingItem,
      rule,
    ],
    items: [hearingItem, meetingItem],
  },
  {
    name: 'the petition referred to by a schedule pointer after a wrapped citation',
    issueID: '104115254X00819620831',
    session: 41,
    house: '参議院',
    meetingName: '本会議',
    issue: '第8号',
    date: '1962-08-31',
    header: [
      '　議事日程　第八号',
      '　第二　漁業法の一部を改正する法',
      '　　律案（第四十回国会内閣提出、',
      '　　第四十一回国会衆議院送付）',
      petition,
      rule,
      '○本日の会議に付した案件',
      pointer,
      rule,
    ],
    items: [pointer, petition],
  },
])(
  'returns $name through meeting lookup and search',
  async ({ issueID, session, house, meetingName, issue, date, header, items }) => {
    const row = {
      speechID: `${issueID}_000`,
      speechOrder: 0,
      speech: header.join('\r\n'),
      speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/0`,
    };
    const meeting = {
      issueID,
      imageKind: '会議録',
      session,
      nameOfHouse: house,
      nameOfMeeting: meetingName,
      issue,
      date,
      meetingURL: `https://kokkai.ndl.go.jp/txt/${issueID}`,
    };
    const envelope = {
      numberOfRecords: 1,
      numberOfReturn: 1,
      startRecord: 1,
      nextRecordPosition: null,
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({ ...envelope, meetingRecord: [{ ...meeting, speechRecord: [row] }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...envelope, speechRecord: [{ ...meeting, ...row }] }),
      );
    vi.stubGlobal('fetch', fetch);
    const agenda = { status: 'extracted', items, edited_by: 'japan-parliament-mcp-server' };
    const pendingLookup = runToolContract(getMeetingTool, { issue_id: issueID, limit: 1 });
    await vi.advanceTimersByTimeAsync(3000);
    const lookup = await pendingLookup;
    expectSourceData(lookup);
    expect(lookup.structuredContent).toMatchObject({ agenda });

    const pending = runToolContract(searchMeetingsTool, { meeting_name: meetingName });
    await vi.advanceTimersByTimeAsync(3000);
    const search = await pending;
    expectSourceData(search);
    expect(search.structuredContent).toMatchObject({ records: [{ agenda }] });
  },
);
