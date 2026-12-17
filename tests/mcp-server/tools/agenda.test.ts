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

async function settle<T>(operation: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(3000);
  return operation;
}

function counts(total = 1) {
  return {
    numberOfRecords: total,
    numberOfReturn: total,
    startRecord: 1,
    nextRecordPosition: null,
  };
}

function headerRow(issueID: string, speech: string | null) {
  return {
    speechID: `${issueID}_000`,
    speechOrder: 0,
    speech,
    speechURL: `https://kokkai.ndl.go.jp/txt/${issueID}/0`,
  };
}

function meetingRecord(fields: {
  issueID: string;
  session: number;
  house: string;
  meetingName: string;
  issue: string;
  date: string;
}) {
  return {
    issueID: fields.issueID,
    imageKind: '会議録',
    session: fields.session,
    nameOfHouse: fields.house,
    nameOfMeeting: fields.meetingName,
    issue: fields.issue,
    date: fields.date,
    meetingURL: `https://kokkai.ndl.go.jp/txt/${fields.issueID}`,
  };
}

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
  {
    name: 'two complete titles that each stand on their own line',
    issueID: '121104024X03020230525',
    session: 211,
    house: '衆議院',
    meetingName: '議院運営委員会',
    issue: '第30号',
    date: '2023-05-25',
    header: [
      '令和五年五月二十五日（木曜日）',
      '本日の会議に付した案件',
      '　懲罰委員会に付するの動議の取扱いに関する件',
      '　本日の本会議の議事等に関する件',
      '　　　　　――――◇―――――',
    ],
    items: ['　懲罰委員会に付するの動議の取扱いに関する件', '　本日の本会議の議事等に関する件'],
  },
  {
    name: 'a title whose parenthesis closes on the next line',
    issueID: '104604410X06119640930',
    session: 46,
    house: '衆議院',
    meetingName: '社会労働委員会',
    issue: '第61号',
    date: '1964-09-30',
    header: [
      '昭和三十九年九月三十日（水曜日）',
      '本日の会議に付した案件',
      '　厚生関係の基本施策に関する件（医療費問題',
      '　等）',
      '　　　　　————◇—————',
    ],
    items: ['　厚生関係の基本施策に関する件（医療費問題\r\n　等）'],
  },
  {
    name: 'a list printed below a rule under its heading',
    issueID: '112614816X00919930520',
    session: 126,
    house: '参議院',
    meetingName: '逓信委員会',
    issue: '第9号',
    date: '1993-05-20',
    header: [
      '平成五年五月二十日（木曜日）',
      '　　本日の会議に付した案件',
      rule,
      '○郵便貯金法の一部を改正する法律案（内閣提',
      '　出、衆議院送付）',
      rule,
    ],
    items: ['○郵便貯金法の一部を改正する法律案（内閣提\r\n　出、衆議院送付）'],
  },
  {
    name: 'a petition list',
    issueID: '101304889X03719520729',
    session: 13,
    house: '衆議院',
    meetingName: '内閣委員会',
    issue: '第37号',
    date: '1952-07-29',
    header: [
      '昭和二十七年七月二十九日（火曜日）',
      '本日の会議に付した請願',
      '　一　軍人恩給復活に関する請願（山崎岩男君紹',
      '　　　介）（第四〇五四号）',
      '　二　同（村上勇君紹介）（第四〇五五号）',
      rule,
    ],
    items: [
      '　一　軍人恩給復活に関する請願（山崎岩男君紹\r\n　　　介）（第四〇五四号）',
      '　二　同（村上勇君紹介）（第四〇五五号）',
    ],
  },
  {
    name: 'a marked item that wraps back to the left margin',
    issueID: '109414204X00919810603',
    session: 94,
    house: '参議院',
    meetingName: '公害及び交通安全対策特別委員会',
    issue: '第9号',
    date: '1981-06-03',
    header: [
      '昭和五十六年六月三日（水曜日）',
      '　　本日の会議に付した案件',
      '○公害及び環境保全並びに交通安全対策樹立に関',
      'する調査',
      '　（公害及び環境保全対策に関する件）',
      rule,
    ],
    items: [
      '○公害及び環境保全並びに交通安全対策樹立に関\r\nする調査\r\n　（公害及び環境保全対策に関する件）',
    ],
  },
])(
  'returns $name through meeting lookup and search',
  async ({ issueID, session, house, meetingName, issue, date, header, items }) => {
    const row = headerRow(issueID, header.join('\r\n'));
    const meeting = meetingRecord({ issueID, session, house, meetingName, issue, date });
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({ ...counts(), meetingRecord: [{ ...meeting, speechRecord: [row] }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...counts(), speechRecord: [{ ...meeting, ...row }] }),
      );
    vi.stubGlobal('fetch', fetch);
    const agenda = {
      status: 'extracted',
      items,
      edited_by: 'japan-parliament-mcp-server',
      unconvened_note: null,
    };
    const lookup = await settle(runToolContract(getMeetingTool, { issue_id: issueID, limit: 1 }));
    expectSourceData(lookup);
    expect(lookup.structuredContent).toMatchObject({ agenda });

    const search = await settle(runToolContract(searchMeetingsTool, { meeting_name: meetingName }));
    expectSourceData(search);
    expect(search.structuredContent).toMatchObject({ records: [{ agenda }] });
  },
);

it('opens the keyword agenda window at offset 1 for 103404961X03719600519 wrapped committee bills', async () => {
  const issueID = '103404961X03719600519';
  const meetingName = '日米安全保障条約等特別委員会';
  const items = [
    '　日本国とアメリカ合衆国との間の相互協力及び\r\n　安全保障条約の締結について承認を求めるの件\r\n　（条約第一号）',
    '　日本国とアメリカ合衆国との間の相互協力及び\r\n　安全保障条約第六条に基づく施設及び区域並び\r\n　に日本国における合衆国軍隊の地位に関する協\r\n　定の締結について承認を求めるの件（条約第二\r\n　号）',
    '　日本国とアメリカ合衆国との間の相互協力及び\r\n　安全保障条約等の締結に伴う関係法令の整理に\r\n　関する法律案（内閣提出第六五号）',
  ];
  const row = headerRow(
    issueID,
    ['昭和三十五年五月十九日（木曜日）', '本日の会議に付した案件', ...items, rule].join('\r\n'),
  );
  const meeting = meetingRecord({
    issueID,
    session: 34,
    house: '衆議院',
    meetingName,
    issue: '第37号',
    date: '1960-05-19',
  });
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({ ...counts(), meetingRecord: [{ ...meeting, speechRecord: [row] }] }),
    )
    .mockResolvedValueOnce(Response.json({ ...counts(), speechRecord: [{ ...meeting, ...row }] }));
  vi.stubGlobal('fetch', fetch);

  const lookup = await settle(runToolContract(getMeetingTool, { issue_id: issueID, limit: 1 }));
  expectSourceData(lookup);
  expect(lookup.structuredContent).toMatchObject({
    agenda: {
      status: 'extracted',
      items,
      edited_by: 'japan-parliament-mcp-server',
      unconvened_note: null,
      offset: 0,
      total_items: 3,
      returned: 3,
      next_offset: null,
    },
  });

  const search = await settle(
    runToolContract(searchMeetingsTool, {
      meeting_name: meetingName,
      keywords: '条約第二号',
      session_from: 34,
      agenda_limit: 1,
    }),
  );
  expectSourceData(search);
  expect(search.structuredContent).toMatchObject({
    records: [
      {
        agenda: {
          status: 'extracted',
          items: [items[1]],
          edited_by: 'japan-parliament-mcp-server',
          unconvened_note: null,
          offset: 1,
          total_items: 3,
          returned: 1,
          next_offset: 2,
        },
      },
    ],
  });
});

it('carries agenda.unconvened_note on every page for unconvened sittings and null otherwise', async () => {
  const unconvenedID = '107105254X06419730926';
  const notListedID = '107105254X01719730323';
  const recessedID = '103805254X05019610603';
  const unavailableID = '107105254X09919730926';
  const noteLine = '　　〔会議を開くに至らなかった〕';
  const unconvenedHeader = [
    '　議事日程　第五十六号',
    '　第一　甲法案',
    '　第二　乙法案',
    rule,
    noteLine,
  ].join('\r\n');
  const notListedHeader = ['　議事日程　第十七号', '　　午後二時　本会議', rule, noteLine].join(
    '\r\n',
  );
  const recessedHeader = [
    '○本日の会議に付した案件',
    '　政治的暴力行為防止法案',
    rule,
    '　〔休憩後は会議を開くに至らなかった〕',
  ].join('\r\n');
  const makeMeeting = (issueID: string, date: string) =>
    meetingRecord({
      issueID,
      session: 71,
      house: '衆議院',
      meetingName: '本会議',
      issue: '第64号',
      date,
    });
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({
        ...counts(),
        meetingRecord: [
          {
            ...makeMeeting(unconvenedID, '1973-09-26'),
            speechRecord: [headerRow(unconvenedID, unconvenedHeader)],
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        ...counts(4),
        speechRecord: [
          {
            ...makeMeeting(unconvenedID, '1973-09-26'),
            ...headerRow(unconvenedID, unconvenedHeader),
          },
          { ...makeMeeting(notListedID, '1973-03-23'), ...headerRow(notListedID, notListedHeader) },
          { ...makeMeeting(recessedID, '1961-06-03'), ...headerRow(recessedID, recessedHeader) },
          { ...makeMeeting(unavailableID, '1973-09-26'), ...headerRow(unavailableID, null) },
        ],
      }),
    );
  vi.stubGlobal('fetch', fetch);

  const page0 = await settle(
    runToolContract(getMeetingTool, {
      issue_id: unconvenedID,
      agenda_offset: 0,
      agenda_limit: 1,
    }),
  );
  expectSourceData(page0);
  expect(page0.structuredContent).toMatchObject({
    agenda: {
      status: 'extracted',
      items: ['　第一　甲法案'],
      edited_by: 'japan-parliament-mcp-server',
      unconvened_note: noteLine,
      offset: 0,
      total_items: 2,
      returned: 1,
      next_offset: 1,
    },
  });

  // Cached meeting: later page and offset past end both carry the verbatim note with zero extra fetches.
  const page1 = await runToolContract(getMeetingTool, {
    issue_id: unconvenedID,
    agenda_offset: 1,
    agenda_limit: 1,
  });
  expectSourceData(page1);
  expect(page1.structuredContent).toMatchObject({
    agenda: {
      items: ['　第二　乙法案'],
      unconvened_note: noteLine,
      offset: 1,
      next_offset: null,
    },
  });

  const pastEnd = await runToolContract(getMeetingTool, {
    issue_id: unconvenedID,
    agenda_offset: 10,
    agenda_limit: 1,
  });
  expectSourceData(pastEnd);
  expect(pastEnd.structuredContent).toMatchObject({
    agenda: {
      items: [],
      unconvened_note: noteLine,
      offset: 10,
      returned: 0,
      next_offset: null,
    },
  });

  const search = await settle(runToolContract(searchMeetingsTool, { session_from: 71 }));
  expectSourceData(search);
  expect(search.structuredContent).toMatchObject({
    records: [
      { agenda: { status: 'extracted', unconvened_note: noteLine } },
      { agenda: { status: 'not_listed', items: [], edited_by: null, unconvened_note: noteLine } },
      { agenda: { status: 'extracted', unconvened_note: null } },
      {
        agenda: { status: 'header_unavailable', items: [], edited_by: null, unconvened_note: null },
      },
    ],
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});
