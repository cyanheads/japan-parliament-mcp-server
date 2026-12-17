/**
 * @fileoverview Official Diet reference names and National Diet Library search guidance.
 * @module services/reference/reference-data
 */

import { dietEras } from './diet-date.js';

const ndlApi = {
  name: '国会会議録検索システム',
  url: 'https://kokkai.ndl.go.jp/api.html',
};
const ndlHelpUrl = 'https://kokkai.ndl.go.jp/help.html';
const jointSittings =
  'conference_committee, 両院 and 両院協議会 select all joint bicameral sittings, including party leaders’ debates (国家基本政策委員会合同審査会). Add meeting_name "両院協議会" to find conference committees.';

/** Where to find the roles NDL prints in a speech but leaves out of its speaker fields. */
export const roleInTagGuidance =
  'A speech by a 政府参考人 or current 国務大臣 names that role in its speaker tag, not in speaker_position or speaker_role. To find them, leave both filters out, add the role to keywords and confirm it in speaker_label.';

/** The three official house filters and their accepted aliases. */
export const housesReference = {
  topic: 'houses' as const,
  notices: [jointSittings],
  data: [
    { house: 'representatives' as const, japanese_name: '衆議院', aliases: ['衆議院'] },
    { house: 'councillors' as const, japanese_name: '参議院', aliases: ['参議院'] },
    {
      house: 'conference_committee' as const,
      japanese_name: '両院協議会',
      aliases: ['両院', '両院協議会'],
    },
  ],
  source: ndlApi,
};

/** Era boundaries and date syntax for filters. */
export const erasReference = {
  topic: 'eras' as const,
  data: {
    eras: [...dietEras],
    notes: [
      '元年 means the first year of an era.',
      'Month and day may use one digit, a leading zero, or a leading space.',
      'Digits may be full-width or kanji numerals, such as 七, 十一, 三十一, or 二〇二五.',
      'The ligatures ㍼, ㍻, and ㋿ read as 昭和, 平成, and 令和.',
      'Valid dates are returned as Gregorian YYYY-MM-DD.',
    ],
  },
  source: { name: ndlApi.name, url: ndlHelpUrl },
};

/** The current statutory standing committees in the order of National Diet Act Article 41. */
export const committeesReference = {
  topic: 'standing_committees' as const,
  data: [
    ...[
      '内閣委員会',
      '総務委員会',
      '法務委員会',
      '外務委員会',
      '財務金融委員会',
      '文部科学委員会',
      '厚生労働委員会',
      '農林水産委員会',
      '経済産業委員会',
      '国土交通委員会',
      '環境委員会',
      '安全保障委員会',
      '国家基本政策委員会',
      '予算委員会',
      '決算行政監視委員会',
      '議院運営委員会',
      '懲罰委員会',
    ].map((meeting_name) => ({ house: 'representatives' as const, meeting_name })),
    ...[
      '内閣委員会',
      '総務委員会',
      '法務委員会',
      '外交防衛委員会',
      '財政金融委員会',
      '文教科学委員会',
      '厚生労働委員会',
      '農林水産委員会',
      '経済産業委員会',
      '国土交通委員会',
      '環境委員会',
      '国家基本政策委員会',
      '予算委員会',
      '決算委員会',
      '行政監視委員会',
      '議院運営委員会',
      '懲罰委員会',
    ].map((meeting_name) => ({ house: 'councillors' as const, meeting_name })),
  ],
  source: { name: 'e-Gov 法令検索', url: 'https://laws.e-gov.go.jp/law/322AC1000000079' },
};

/** Matching and continuation rules for the MCP tools and their official source. */
export const searchSyntaxReference = {
  topic: 'search_syntax' as const,
  data: {
    rules: [
      {
        field: 'keywords',
        rule: 'Japanese substring terms separated by whitespace use AND. Meeting search matches the sitting header. Speech search matches remarks. Use separate calls for OR. Quotes and standalone uppercase AND, OR, and NOT are rejected.',
      },
      {
        field: 'speaker',
        rule: 'Use a name substring or a legislator’s hiragana reading. Write one name without a space, because spaces separate OR alternatives.',
      },
      {
        field: 'meeting_name',
        rule: 'Use an official meeting name, a substring, or a hiragana reading. Write one name without a space, because spaces separate OR alternatives.',
      },
      {
        field: 'speaker_group',
        rule: 'Use a substring of the official parliamentary group name (会派).',
      },
      {
        field: 'speaker_position',
        rule: `Use a substring of the speaker’s title. ${roleInTagGuidance}`,
      },
      {
        field: 'house',
        rule: `Omit house to search the entire corpus. ${jointSittings}`,
      },
      {
        field: 'from, until',
        rule: 'Use inclusive dates as YYYY-MM-DD, YYYY/M/D, YYYY年M月D日, or a Japanese era date such as 令和元年5月1日. Full-width digits, kanji numerals (令和七年五月一日, 二〇二五年), and the era ligatures ㍼, ㍻, and ㋿ are accepted. Dates are validated against their era boundaries and returned in Gregorian form.',
      },
      {
        field: 'session_from, session_to, issue_from, issue_to',
        rule: 'One endpoint selects that exact number. Two endpoints select the inclusive range.',
      },
      {
        field: 'issue_id, speech_id',
        rule: 'Copy the returned ID. An issue ID has 21 ASCII letters or digits, read as uppercase. A speech ID adds an underscore and a 3- or 4-digit speech order.',
      },
      {
        field: 'start, limit',
        rule: 'For the next search page, pass next_start as start with the same filters and limit. Start defaults to 1. Limit defaults to 10 for speeches and 25 for meetings, and is capped at 100. For the oldest dated matches in a nonempty search, keep the same filters and limit and request start = max(1, total - applied.limit + 1). Undated records keep their source position and the live total can change between calls.',
      },
      {
        field: 'start_order, limit',
        rule: 'For the next meeting page, pass issue_id, next_order as start_order, and the same limit. Keep include_text true for text or omit it for an outline. A null continuation ends paging.',
      },
      {
        field: 'agenda_offset, agenda_limit',
        rule: 'For the full printed agenda, open the issue_id in jpparl_get_meeting at agenda_offset 0. Pass agenda.next_offset as agenda_offset until it is null. Speech pages advance separately with next_order.',
      },
    ],
    notes: [
      'jpparl_search_speeches needs at least one search filter. jpparl_search_meetings with no filters returns the newest sitting headers.',
      'NDL generally folds letter case, full- and half-width characters, hiragana and katakana, small and regular kana, and variant kanji. Use printed kanji numerals for numbers in remarks, such as 三十名.',
      'Half-width # & + = % \\ { } ｡ ｢ ｣ ､ in keywords, speaker, speaker_group, speaker_position and meeting_name are searched and returned in applied as their full-width forms. NDL ignores most punctuation and symbols, and a filter holding nothing else is rejected.',
      'Use jpparl_search_meetings to discover historical and special committee names.',
    ],
    help_url: ndlHelpUrl,
  },
  source: ndlApi,
};
