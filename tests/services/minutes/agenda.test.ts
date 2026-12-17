/**
 * @fileoverview Agenda extraction across 本日の会議に付した案件 lists and 議事日程 blocks.
 * @module tests/services/minutes/agenda.test
 */
import { describe, expect, it } from 'vitest';
import { extractAgenda } from '@/services/minutes/agenda.js';
import { pageAgenda } from '@/services/minutes/agenda-page.js';
import { expectLinearCost } from '../../helpers/linear-time.js';

const editor = 'japan-parliament-mcp-server';
const heavyRule = '　　　　━━━━━━━━━━━━━';
const closingRule = '　　　　　─────・─────';

function extracted(items: string[], unconvenedNote: string | null = null) {
  return { status: 'extracted', items, edited_by: editor, unconvened_note: unconvenedNote };
}
function notListed(unconvenedNote: string | null = null) {
  return { status: 'not_listed', items: [], edited_by: null, unconvened_note: unconvenedNote };
}

describe('extractAgenda with a 議事日程 block', () => {
  it('reads a standalone 議事日程 block, skipping its date and opening time and stopping at the rule', () => {
    const items = [
      '　第一　議長の選挙',
      '　第二　副議長の選挙',
      '　第三　会期の件',
      '　第四　常任委員会の委員数の件',
      '　第五　常任委員の選任',
      '　第六　常任委員長の選挙',
      '　第七　事務総長の選挙',
    ];
    const header = `昭和二十二年五月二十日（火曜日）\r\n　　　午前十時九分開議\r\n${heavyRule}\r\n　議事日程　第一号\r\n　　昭和二十二年五月二十日\r\n　　　午前十時開議\r\n${items.join('\r\n')}\r\n${heavyRule}\r\n　　　〔事務総長小林次郎君議長席に着く。〕`;
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('places the 議事日程 entries after 以下 議事日程のとおり, keeping the prior entry and every line break', () => {
    const motion =
      '　一、育児休業、介護休業等育児又は家族介護を\r\n　　行う労働者の福祉に関する法律及び次世代育\r\n　　成支援対策推進法の一部を改正する法律案（\r\n　　趣旨説明）';
    const pointer = '　以下　議事日程のとおり';
    const scheduled = [
      '　第一　特定電気通信役務提供者の損害賠償責任\r\n　　の制限及び発信者情報の開示に関する法律の\r\n　　一部を改正する法律案（内閣提出、衆議院送\r\n　　付）',
      '　第二　雇用保険法等の一部を改正する法律案（\r\n　　内閣提出、衆議院送付）',
      '　第三　防衛省設置法等の一部を改正する法律案\r\n　　（内閣提出、衆議院送付）',
      '　第四　重要経済安保情報の保護及び活用に関す\r\n　　る法律案（内閣提出、衆議院送付）',
      '　第五　経済施策を一体的に講ずることによる安\r\n　　全保障の確保の推進に関する法律の一部を改\r\n　　正する法律案（内閣提出、衆議院送付）',
    ];
    const header = `令和六年五月十日（金曜日）\r\n　　　午前十時一分開議\r\n${heavyRule}\r\n○議事日程　第十七号\r\n　　令和六年五月十日\r\n　　　午前十時開議\r\n${scheduled.join('\r\n')}\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n${motion}\r\n${pointer}\r\n${closingRule}\r\n`;
    expect(extractAgenda(header)).toEqual(extracted([motion, pointer, ...scheduled]));
  });

  it('expands 議事日程のとおり when it is the only listed entry', () => {
    const pointer = '　議事日程のとおり';
    const scheduled = [
      '　第一　国務大臣の報告に関する件（令和六年度政策評価等の実施状況及びこれらの結果の政策への反映状況に関する報告について）',
      '　第二　ギャンブル等依存症対策基本法の一部を改正する法律案（衆議院提出）',
      '　第三　社会保険労務士法の一部を改正する法律案（衆議院提出）',
    ];
    const header = `令和七年六月十八日（水曜日）\r\n　　　午前十時一分開議\r\n${heavyRule}\r\n○議事日程　第二十九号\r\n　　令和七年六月十八日\r\n　　　午前十時開議\r\n${scheduled.join('\r\n')}\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n${pointer}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted([pointer, ...scheduled]));
  });

  const first = '　第一　スポーツ基本法の一部を改正する法律案（衆議院提出）';
  const second = '　第二　信託業法の一部を改正する法律案（内閣提出、衆議院送付）';
  const third = '　第三　手話に関する施策の推進に関する法律案（内閣委員長提出）';
  it.each([
    {
      name: 'a より…まで range followed by a listed entry',
      references: ['　一、日程第一より第三まで', '　一、外交・安全保障に関する調査の報告'],
      expected: [
        '　一、日程第一より第三まで',
        first,
        second,
        third,
        '　一、外交・安全保障に関する調査の報告',
      ],
    },
    {
      name: 'a 及び list after an unrelated entry, leaving the unreferenced entry out',
      references: ['　一、請暇の件', '　一、日程第一及び第二'],
      expected: ['　一、請暇の件', '　一、日程第一及び第二', first, second],
    },
    {
      name: 'a bare single reference followed by 以下 議事日程のとおり, without repeating an entry',
      references: ['　一、日程第二', '　以下議事日程のとおり'],
      expected: ['　一、日程第二', second, '　以下議事日程のとおり', first, third],
    },
    {
      name: 'a より日程…まで range',
      references: ['　一、国家公務員等の任命に関する件', '　一、日程第二より日程第三まで'],
      expected: [
        '　一、国家公務員等の任命に関する件',
        '　一、日程第二より日程第三まで',
        second,
        third,
      ],
    },
    {
      name: 'a から…まで range',
      references: ['　一、日程第一から第三まで'],
      expected: ['　一、日程第一から第三まで', first, second, third],
    },
    {
      name: 'a 並びに list',
      references: ['　一、日程第一並びに第三'],
      expected: ['　一、日程第一並びに第三', first, third],
    },
    {
      name: 'an entry naming 日程第一 with its title before 以下 議事日程のとおり, without repeating it',
      references: [
        '　一、日程第一　スポーツ基本法の一部を改正する法律案',
        '　以下　議事日程のとおり',
      ],
      expected: [
        '　一、日程第一　スポーツ基本法の一部を改正する法律案',
        '　以下　議事日程のとおり',
        second,
        third,
      ],
    },
  ])('resolves $name', ({ references, expected }) => {
    const header = `○議事日程　第二十八号\r\n　　令和七年六月十三日\r\n　　　午前十時開議\r\n${first}\r\n${second}\r\n${third}\r\n　　　　　━━━━━━━━━━━━━\r\n○本日の会議に付した案件\r\n${references.join('\r\n')}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted(expected));
  });

  it('matches positional and traditional numerals across a 乃至 range, keeping a misread number inside it', () => {
    const tenth = '　第一〇　天然ガス及び石油資源開\r\n　　発に関する請願';
    const misread =
      '　節一一　産炭地域振興に伴う関係\r\n　　法律等整備に関する請願（二\r\n　　件）';
    const twelfth = '　第一二　石炭政策転換促進に関す\r\n　　る請願';
    const pointer = '　一、日程第十乃至第十二の請願';
    const header = `　議事日程　第二十一号\r\n　　昭和三十七年五月七日\r\n　　　午前十時開議\r\n　第九　石炭対策に関する請願\r\n${tenth}\r\n${misread}\r\n${twelfth}\r\n　第一三　鉱業政策確立に関する請\r\n　　願\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n${pointer}\r\n${heavyRule}`;
    expect(extractAgenda(header)).toEqual(extracted([pointer, tenth, misread, twelfth]));
  });

  it('skips rules and a 本会議 time line before the first entry and reads spaced 第 numbers', () => {
    const scheduled = [
      '　第　一　道路運送法等の一部を改正する法律案\r\n　　　　　（内閣提出）',
      '　第十一　公共企業体等労働関係法第十六条第二\r\n　　　　　項の規定に基づき、国会の議決を求め\r\n　　　　　るの件（国鉄千葉動力車労働組合関係\r\n　　　　　）',
    ];
    const header = `平成三年二月二十二日（金曜日）\r\n　　　午前十時二分開議\r\n${heavyRule}\r\n○議事日程　第十号\r\n　　　　―――――――――――――\r\n　　平成三年二月二十二日\r\n　　　午前十時　本会議\r\n　　　　―――――――――――――\r\n${scheduled.join('\r\n')}\r\n${heavyRule}`;
    expect(extractAgenda(header)).toEqual(extracted(scheduled));
  });

  it('continues past a rule into a 請願 section and keeps the rule out of every entry', () => {
    const bills = [
      '　第一　議員倉石忠雄君懲罰事犯の件',
      '　第二　民法の一部を改正する法律案（内閣提出、参議院回付）',
    ];
    const petitions = [
      '　　請　願',
      '　第一　在外同胞引揚促進の請願外二十件（岡村利右衞門君外一名紹介）（第九五一号）',
      '　第九　ソ連領からの引揚促進に関する請願（並木芳雄君紹介）（第一二四四号）',
      '第一〇　元青島居留民の立替金を返還その他に関する請願（原侑君紹介）（第六三三号）',
    ];
    const lightRule = '　　　　―――――――――――――';
    const header = `昭和二十二年十二月九日（火曜日）\r\n　　　　午後六時十三分開議\r\n${lightRule}\r\n　議事日程　第七十四号\r\n　　昭和二十二年十二月九日（火曜日）\r\n　　　　午前十一時開議\r\n${bills.join('\r\n')}\r\n${lightRule}\r\n${petitions.join('\r\n')}\r\n${lightRule}\r\n　　　　〔議長の発言〕`;
    expect(extractAgenda(header)).toEqual(extracted([...bills, ...petitions]));
  });

  it('starts at a 第 number printed without a following space', () => {
    const items = [
      '　第一地方公務員等の昭和二十七年年末給与改\r\n　　定に関する決議案（委員会審査省略要求事件）',
      '　第二医師会、歯科医師会及び日本医療団の解散等に関する法律案（内閣提出）',
    ];
    const header = `昭和二十八年二月十二日（木曜日）\r\n　議事日程　第二十七号\r\n　　　　午後一時開議\r\n${items.join('\r\n')}\r\n　　　　—————————————`;
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('expands the printed 38–42 range without indexing a wrapped Diet-session citation', () => {
    const bill =
      '　第二　漁業法の一部を改正する法\r\n　　律案（第四十回国会内閣提出、\r\n　　第四十一回国会衆議院送付）';
    const third = '　第三　水産業協同組合法の一部を改正する法律案';
    const pointer = '　一、日程第三十八乃至第四十二の請\r\n　　願';
    const petitions = [
      '　第三八　地方公務員共済組合法案\r\n　　等の修正に関する請願（九件）',
      '　第三九　旧樺太引揚市町村吏員の\r\n　　退隠料等支給に関する請願',
      '　第四〇　地方税法中大規模償却資\r\n　　産に対する固定資産税課税定額\r\n　　引上げの請願',
      '　第四一　地方税法の一部改正に伴\r\n　　う市県民税減収補てんに関する\r\n　　請願',
      '　第四二　消防力増強に伴う助成基\r\n　　準引上げに関する請願',
    ];
    const header = [
      '　議事日程　第八号',
      bill,
      third,
      ...petitions,
      heavyRule,
      '○本日の会議に付した案件',
      pointer,
      '　以下　議事日程のとおり',
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(
      extracted([pointer, ...petitions, '　以下　議事日程のとおり', bill, third]),
    );
  });

  it('does not mistake a wrapped legal subsection for the next printed ordinal', () => {
    const first =
      '　第一　公共企業体等労働関係法第十六条\r\n　　第二項の規定に基づき、国会の承認を求めるの件';
    const second = '　第二医師会、歯科医師会及び日本医療団の解散等に関する法律案（内閣提出）';
    const header = ['　議事日程　第二十七号', first, second, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted([first, second]));
  });

  it('keeps a Diet session citation wrapped at the numbered entry indentation', () => {
    const first = '　第一　法律案（第三十九回国会内閣提出、\r\n　第四十回国会衆議院送付）';
    const second = '　第二　法律案';
    const header = ['　議事日程　第二十一号', first, second, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted([first, second]));
  });

  it('keeps an ambiguous unspaced number jump in the title while honoring explicit gaps', () => {
    const items = [
      '　第一　会議室の\r\n　第四会議室への移転に関する件',
      '　第二会議室の改修に関する件',
      '　第九　常任委員の選任',
    ];
    const header = ['　議事日程　第一号', ...items, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('reads ○ as zero in schedule ordinals and cross-references', () => {
    const tenth = '　第一○　地方自治法の一部を改正する法律案';
    const eleventh = '　第一一地方税法の一部を改正する法律案';
    const pointer = '　一、日程第十より第十一まで';
    const header = [
      '　議事日程　第一○号',
      '　第九　会期の件',
      tenth,
      eleventh,
      heavyRule,
      '○本日の会議に付した案件',
      pointer,
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted([pointer, tenth, eleventh]));
  });

  it('starts a new unnumbered entry on a single-char damaged ordinal and preserves ranges across it', () => {
    const damagedInStandalone = [
      '　第八四　国道四号線改修工事等促進に関する請願（委員長報告）',
      '　第八玉　道路費予算増額に関する請願（委員長報告）',
      '　第八六　河川改修工事促進に関する請願（委員長報告）',
    ];
    expect(
      extractAgenda(['　議事日程　第一四号', ...damagedInStandalone, closingRule].join('\r\n')),
    ).toEqual(extracted(damagedInStandalone));

    const damagedDash = [
      '　第三〇　北海道大谷地せき止工事等施行に関する請願（委員長報告）',
      '　第三—　北海道倶知安、赤井川村間道路開さく等に関する請願（委員長報告）',
    ];
    expect(
      extractAgenda(['　議事日程　第二一号', ...damagedDash, closingRule].join('\r\n')),
    ).toEqual(extracted(damagedDash));

    /**
     * Reproduces 113915254X00719961218: 第一ニ must store number: undefined so 日程第一より第一八まで
     * does not break out on seeing partial prefix 1 < 11.
     */
    const rangeItems = [
      '　第一〇　高齢者の雇用機会の創出等に関する請願（七件）',
      '　第一一　労働行政における地方事務官制度の取\r\n　　扱いに関する請願',
      '　第一ニ　新たな農業・農村基本良の制定に関す\r\n　　る請願',
      '　第一三　林野公共事業の促進に関する請願',
      '　第一八　総合的難病対策の早期確立に関する請\r\n　　願',
    ];
    const pointer = '　一、日程第一〇より第一八まで';
    const header = [
      '○議事日程　第七号',
      ...rangeItems,
      heavyRule,
      '○本日の会議に付した案件',
      pointer,
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted([pointer, ...rangeItems]));
  });

  it('matches an unspaced sequential prefix before a numeral-starting title and stores that prefix', () => {
    // Reproduces 102415254X04619560511: 六九千 parses as 9000, but prefix 六九 = 68 + 1 = 69.
    const items = [
      '　第六八　北海道浜益村等の漁業転換',
      '　第六九千葉県県営大利根、干潟用排\r\n　　水路工事費増額の請願',
      '　第七〇埼玉県河川改修に関する請願',
    ];
    const pointer = '　一、日程第六八より第七〇まで';
    const header = [
      '　議事日程　第四六号',
      ...items,
      heavyRule,
      '○本日の会議に付した案件',
      pointer,
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted([pointer, ...items]));
  });

  it('keeps wrapped legal citations followed by whitespace attached to the schedule entry', () => {
    const items = [
      '　第一　公共企業体等労働関係法第十六条\r\n　　第二項　国会の承認を求めるの件',
      '　第二　民法\r\n　　第三条　改正の件\r\n　　第三條　附則の件',
    ];
    const header = ['　議事日程　第二七号', ...items, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('keeps printed petition ordinals with OCR variation separate from title continuations', () => {
    const items = [
      '　三七七　同外一件（中垣國男君紹介）（第九五\r\n　　　　　九\r\n　六号）',
      '　一五九　同（愛知揆一君紹介）（第一〇九七\r\n　　　　　号）',
      '　一六○　同（井上泉君紹介）（第一〇九八号）',
      '　三七〇　同（大橋敏雄君紹介）（第二四二四\r\n　　　　　号）',
      '　三七一社会福祉協議会の活動強化に関する請願',
      '　六〇一　同（坂本恭一君紹介）（第七五九七\r\n　　　　　号）',
      '　大〇二　同（嶋崎譲君紹介）（第七五九八号）',
      '　　　三　プラスチック成型用原料の需給安定に\r\n　　　　　関する請願（神崎敏雄君紹介）（第九\r\n　　　　　〇\r\n　　　五六号）',
    ];
    const header = ['　議事日程　第一号', '　　請願日程', ...items, heavyRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(['　　請願日程', ...items]));
  });

  it('stops at a rule followed by debate arrangements rather than agenda entries', () => {
    const item = '　第一　國務大臣の演説に関する件';
    const header = `　議事日程　第四十九号\r\n　　昭和二十二年十一月十三日\r\n　　　午前十時開議\r\n${item}\r\n　　　　—————————————\r\n一、所見開陳の範囲\r\n　　道義の高揚\r\n二、発言者の数及び発言時間\r\n　　　　—————————————`;
    expect(extractAgenda(header)).toEqual(extracted([item]));
  });

  it('ends a 議事日程 block at a following 本日 heading without a rule', () => {
    const scheduled = ['　第一　有畜農家創設特別措置法案（寺島隆太郎君外二十四名提出）'];
    const header = `　議事日程　第三十九号\r\n　　　　午後一時開議\r\n${scheduled[0]}\r\n○本日の会議に付した案件\r\n　議事日程のとおり\r\n　　　　午後一時九分開議`;
    expect(extractAgenda(header)).toEqual(extracted(['　議事日程のとおり', ...scheduled]));
  });

  it('uses the ● 本日 list, not the 議事日程, when the sitting took up other business', () => {
    const motion = '　吉田内閣不信任決議案（北村徳太郎君外十五名提出）';
    const header = `昭和二十八年三月十四日（土曜日）\r\n　議事日程　第四十号\r\n　　　　午後一時開議\r\n　第一　有畜農家創設特別措置法案（寺島隆太郎君外二十四名提出）\r\n　　　　—————————————\r\n●本日の会議に付した事件\r\n${motion}\r\n　　　　午後六時二十六分開議`;
    expect(extractAgenda(header)).toEqual(extracted([motion]));
  });

  it('skips a bracketed note before the first entry', () => {
    const item = '　第一　会期の件';
    const header = `○議事日程　第一号\r\n　　令和七年八月一日\r\n　〔本日の会議は午後一時から〕\r\n${item}\r\n${heavyRule}`;
    expect(extractAgenda(header)).toEqual(extracted([item]));
  });

  const lightRule = '　　　　—————————————';
  const closed = '　　　　〔会議を開くに至らなかった〕';
  it.each([
    { name: 'a 陳情 heading', heading: '　　陳　情' },
    { name: 'a 請願日程 heading', heading: '　　　　請願日程' },
  ])('continues past a rule into $name', ({ heading }) => {
    const bill = '　第一　船舶職員法の一部を改正する法律案（内閣提出）';
    const petition = '　第一　港湾整備に関する陳情書（第二号）';
    const header = `　議事日程　第五十六号\r\n　　　午後二時開議\r\n${bill}\r\n${lightRule}\r\n${heading}\r\n${petition}\r\n${lightRule}\r\n${closed}`;
    expect(extractAgenda(header)).toEqual(extracted([bill, heading, petition], closed));
  });

  it('keeps a dotted line out of every entry and reads the section after it', () => {
    const bills = [
      '　第五　地方公務員法の一部を改正する法律案\r\n　　（内閣提出）',
      '　第六　公職選挙法の一部を改正する法律案（内\r\n　　閣提出）',
    ];
    const address =
      '　　一　国務大臣の演説（観光基本法に基づく昭\r\n　　　和四十三年度年次報告及び昭和四十四年度\r\n　　　観光政策について）';
    const header = `昭和四十四年六月十日（火曜日）\r\n${lightRule}\r\n　議事日程　第三十七号\r\n　　昭和四十四年六月十日\r\n　　　午後二時開議\r\n${bills.join('\r\n')}\r\n　　　　…………………………………\r\n${address}\r\n${lightRule}\r\n${closed}`;
    expect(extractAgenda(header)).toEqual(extracted([...bills, address], closed));
  });

  const petitions = [
    '　　　　請願日程',
    '　（運輸委員会）',
    '　　　一　私鉄、バス等公共交通機関対策の確立\r\n　　　　　に関する請願（赤松勇君紹介）（第三\r\n　　　　　一七号）',
    '　　　二　同（板川正吾君紹介）（第三一八号）',
    '　　一〇　同（嶋崎譲君紹介）（第三二六号）',
  ];
  it('reads a 請願日程 section after a dotted line', () => {
    const bill = '　第一　船舶職員法の一部を改正する法律案（内\r\n　　　　閣提出）';
    const header = `　議事日程　第五十六号\r\n　　昭和四十八年九月二十六日\r\n　　　午後二時開議\r\n${bill}\r\n　　　　…………………………………\r\n${petitions.join('\r\n')}\r\n${lightRule}\r\n${closed}`;
    expect(extractAgenda(header)).toEqual(extracted([bill, ...petitions], closed));
  });

  it('reads a 議事日程 that opens with its 請願日程 heading', () => {
    const header = `　議事日程　第五十五号\r\n　　昭和四十八年九月二十五日\r\n　　　午後二時開議\r\n${petitions.join('\r\n')}\r\n${lightRule}\r\n${closed}`;
    expect(extractAgenda(header)).toEqual(extracted(petitions, closed));
  });

  it('ends a 議事日程 block at an opening line', () => {
    const item = '　第一　有畜農家創設特別措置法案（寺島隆太郎君外二十四名提出）';
    const header = `　議事日程　第三十九号\r\n　　　　午後一時開議\r\n${item}\r\n　　　　午後一時九分開議\r\n○議長（堤康次郎君）　これより会議を開きます。`;
    expect(extractAgenda(header)).toEqual(extracted([item]));
  });

  it('ends the 本日 list at a 議事日程 heading', () => {
    const listed = '　一、会期の件';
    const header = `○本日の会議に付した案件\r\n${listed}\r\n○議事日程　第二号\r\n　　　午前十時開議\r\n　第一　会期の件\r\n${heavyRule}`;
    expect(extractAgenda(header)).toEqual(extracted([listed]));
  });

  it('stops a range where the 議事日程 numbering restarts', () => {
    const bills = ['　第一　甲法律案（内閣提出）', '　第二　乙法律案（内閣提出）'];
    const restarted = [
      '　　請　願',
      '　第一　丙に関する請願',
      '　第二　丁に関する請願',
      '　第三　戊に関する請願',
    ];
    const pointer = '　一、日程第一より第三まで';
    const header = `○議事日程　第九号\r\n　　　午前十時開議\r\n${bills.join('\r\n')}\r\n${lightRule}\r\n${restarted.join('\r\n')}\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n${pointer}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted([pointer, ...bills]));
  });

  it.each([
    {
      name: 'a cross-reference with no 議事日程 block',
      header: `○本日の会議に付した案件\r\n　議事日程のとおり\r\n${closingRule}`,
    },
    {
      name: 'a cross-reference to numbers the block does not print',
      header: `○議事日程　第一号\r\n　　午前十時開議\r\n　第一　会期の件\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n　一、日程第八\r\n${closingRule}`,
    },
    {
      name: 'a 議事日程 block without entries',
      header: `　議事日程　第六十五号\r\n　　昭和四十一年六月十七日\r\n　　　午後二時開議\r\n　　　　—————————————\r\n　　〔会議を開くに至らなかった〕`,
      unconvenedNote: '　　〔会議を開くに至らなかった〕',
    },
    {
      name: 'a 議事日程 block whose first line after the heading is neither a preamble line nor an entry',
      header: `　議事日程　第四十九号\r\n　　昭和二十二年十一月十三日\r\n　　　午前十時開議\r\n　　國務大臣の演説に関する件\r\n　　　　—————————————\r\n一、所見開陳の範囲\r\n二、発言者の数及び発言時間`,
    },
    {
      name: 'a 議事日程 heading mentioned inside a longer line',
      header: `報告　議事日程　第一号\r\n　第一　会期の件\r\n${heavyRule}`,
    },
  ])('reports not_listed for $name', ({ header, unconvenedNote = null }) => {
    expect(extractAgenda(header)).toEqual(notListed(unconvenedNote));
  });

  it.each([
    {
      name: 'standard bracket note (107105254X06419730926)',
      line: '　　〔会議を開くに至らなかった〕',
    },
    {
      name: 'historical full-size つ and 本日は (100705254X00619491220)',
      line: '　　　　〔本日は会議を開くに至らなかつた〕',
    },
    {
      name: 'OCR right square bracket (104305254X03319630613)',
      line: '　　〔会議を開くに至らなかった］',
    },
    {
      name: 'OCR square brackets and historical つ (103005254X00819581014)',
      line: '　［会議を開くに至らなかつた］',
    },
    {
      name: 'traditional 會 variant',
      line: '　〔會議を開くに至らなかった〕',
    },
  ])('captures verbatim unconvened_note for $name', ({ line }) => {
    const item = '　第一　自由討議';
    const header = `　議事日程　第一号\r\n　　午前十時開議\r\n${item}\r\n${lightRule}\r\n${line}\r\n`;
    expect(extractAgenda(header)).toEqual(extracted([item], line));
  });

  it('keeps unconvened_note null when a 本日 list is present or the note is post-recess', () => {
    const listed = '　政治的暴力行為防止法案（自民・民社両党提出）';
    const recessed = `○本日の会議に付した案件\r\n${listed}\r\n${closingRule}\r\n　〔休憩後は会議を開くに至らなかった〕\r\n${closingRule}`;
    expect(extractAgenda(recessed)).toEqual(extracted([listed], null));

    const withListedAndExactNote = `○本日の会議に付した案件\r\n${listed}\r\n${closingRule}\r\n　　〔会議を開くに至らなかった〕`;
    expect(extractAgenda(withListedAndExactNote)).toEqual(extracted([listed], null));

    const scheduleOnlyRecessed = `　議事日程　第五〇号\r\n　第一　件\r\n${lightRule}\r\n　〔休憩後は会議を開くに至らなかった〕`;
    expect(extractAgenda(scheduleOnlyRecessed)).toEqual(extracted(['　第一　件'], null));
  });

  it('keeps wrapped closing petition citations attached inside a 議事日程 petition section', () => {
    const petition =
      '　　　一　私鉄、バス等公共交通機関対策の確立\r\n　　　　　に関する請願（赤松勇君紹介）（\r\n　　　　　第一〇七二八号）';
    const header = ['　議事日程　第五十六号', '　　　　請願日程', petition, lightRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(['　　　　請願日程', petition]));
  });
});

describe('extractAgenda without 議事日程 expansion', () => {
  it.each([
    [
      '本日の公聴会で意見を聞いた案件',
      ['　令和七年度一般会計予算', '　令和七年度特別会計予算', '　令和七年度政府関係機関予算'],
    ],
    ['本日の公聴会で意見を聞いた事件', ['　防衛庁設置法案及び自衛隊法案について']],
    ['本日の公聽会で意見を聞いた事件', ['　日本國有鉄道法案について']],
    [
      '本日の公聽会で意見を聽いた案件',
      ['　鉄道運賃値上の可否、もし可とする場合はその\r\n　値上率について'],
    ],
    ['本日の公聽会で意見を聞いた', ['　所得税法改正その他税制改正案について']],
    ['本日の公聽会で意見を開いた事件', ['　昭和二十四年度総予算について。']],
    [
      '本日の公聽會において意見を聽いた案件',
      [
        '　所得税法の一部を改正する等の法律案（内閣提\r\n　出）（第九三號）',
        '　非戰災者特別税法案（内閣提出）（第九四號）',
      ],
    ],
    [
      '本日の公聽會で意見を聽いた問題',
      ['　家督相續廃止の可否', '　親族間の扶養の範圍', '　婚姻の要件、夫婦財産制及び離婚手續'],
    ],
    [
      '本日の公聽会で意見を聞いた事件',
      ['　労働組合法案及び労働関係調整法の一部を改正する法律案につ\r\n　いて'],
    ],
    [
      '　　本日の会議に附した事件',
      [
        '○昭和二十一年度歳入歳出総決算',
        '○昭和二十一年度特別会計歳入歳出決\r\n　算',
        '○特殊財産資金歳入歳出決算\r\n　（司法省、文部省、厚生省、農林\r\n　省、商工省、運輸省、遞信省所管の\r\n　部）',
      ],
    ],
    ['●　本日の公聽會で意見を聽いた事件：', ['　日本國有鉄道法案について']],
  ])('reads the printed items under %s', (title, items) => {
    const header = [
      '昭和二十四年五月九日（月曜日）',
      title,
      ...items,
      closingRule,
      '　対象外の本文',
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('segments consecutive hearing and meeting lists independently in printed order', () => {
    const items = [
      '　臨時石炭鉱業管理について',
      '　経済力集中排除法案に関する連合審査会開会の\r\n　件',
    ];
    const header = [
      '昭和二十二年十月十六日（木曜日）',
      '本日の公聽会で意見を聽いた案件',
      items[0],
      '本日の会議に付した事件',
      items[1],
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('leaves a modern hearing item that fills the old print width separate', () => {
    const items = [
      '　子ども・子育て支援法案（内閣提出第七五号）',
      '　総合こども園法案（内閣提出第七六号）',
    ];
    const header = [
      '平成二十四年六月十二日（火曜日）',
      '本日の公聴会で意見を聞いた案件',
      ...items,
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('keeps explicit boundaries after full-width historical hearing rows', () => {
    const items = ['　國家公務員法の一部を改正する法律案について', '　○第二号議案'];
    const header = [
      '昭和二十三年十一月十八日（木曜日）',
      '本日の公聽会で意見を聞いた事件',
      ...items,
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('preserves independent unnumbered historical items on consecutive lines', () => {
    const items = ['　派遣委員の報告聽取に関する件', '　閉会中審査事件の報告書に関する件'];
    const header = ['本日の会議に付した事件', ...items, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('keeps a standalone 第N号 bill entry separate from the preceding listed item', () => {
    const items = ['　閉会中審査に関する件', '　　第一号議案', '　　第二号'];
    const header = ['本日の会議に付した案件', ...items, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('ignores whitespace-only rows when locating listed entry boundaries', () => {
    const items = ['　　議長の選挙', '　　会期の件'];
    const header = ['本日の会議に付した案件', items[0], ' ', items[1], ' ', closingRule].join(
      '\r\n',
    );
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('does not recognize a public-hearing heading mentioned inside prose', () => {
    const header = [
      '次の資料は本日の公聴会で意見を聞いた案件を含む。',
      '　関連資料',
      closingRule,
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(notListed());
  });

  it('joins wrapped fixed-width titles in Heisei public hearings and ordinary committee 本日 lists', () => {
    const heiseiHearing = [
      '　公職選挙法の一部を改正する法律案（内閣提出\r\n　第一号）',
      '　政党助成法案（内閣提出第四号）',
      '　政治腐敗を防止するための公職選挙法及び政治\r\n　資金規正法の一部を改正する法律案（河野洋平\r\n　君外十七名提出、衆法第六号）',
      '　主要食糧の需給及び価格の安定に関する法律案\r\n　（内閣提出第一七号）',
    ];
    expect(
      extractAgenda(
        [
          '平成五年十一月八日（月曜日）',
          '本日の公聴会で意見を聞いた案件',
          ...heiseiHearing,
          closingRule,
        ].join('\r\n'),
      ),
    ).toEqual(extracted(heiseiHearing));

    // Reproduces 103404961X03719600519: ordinary committee 本日の会議に付した案件, 3 bills (3/5/3 lines).
    const securityTreaty = [
      '　日本国とアメリカ合衆国との間の相互協力及び\r\n　安全保障条約の締結について承認を求めるの件\r\n　（条約第一号）',
      '　日本国とアメリカ合衆国との間の相互協力及び\r\n　安全保障条約第六条に基づく施設及び区域並び\r\n　に日本国における合衆国軍隊の地位に関する協\r\n　定の締結について承認を求めるの件（条約第二\r\n　号）',
      '　日本国とアメリカ合衆国との間の相互協力及び\r\n　安全保障条約等の締結に伴う関係法令の整理に\r\n　関する法律案（内閣提出第六五号）',
    ];
    expect(
      extractAgenda(
        [
          '昭和三十五年五月十九日（木曜日）',
          '本日の会議に付した案件',
          ...securityTreaty,
          closingRule,
        ].join('\r\n'),
      ),
    ).toEqual(extracted(securityTreaty));
  });

  it('keeps complete 21-char titles separate while joining parenthetical and particle continuations', () => {
    // 107603830X00419751217: complete 21-char title ending in ） stays separate from next title.
    const transport = [
      '　陸運に関する件（地下鉄建設に関する問題等）',
      '　海運に関する件（旅客定期航路事業に関する問\r\n　題）',
    ];
    expect(
      extractAgenda(
        [
          '昭和五十年十二月十七日（水曜日）',
          '本日の会議に付した案件',
          ...transport,
          closingRule,
        ].join('\r\n'),
      ),
    ).toEqual(extracted(transport));

    // 107604103X00719751216: 計算書 + new title stays separate, while 総計算書 + （… joins.
    const audit = [
      '　昭和四十八年度国税収納金整理資金受払計算書',
      '　昭和四十八年度政府関係機関決算書',
      '　昭和四十八年度国有財産無償貸付状況総計算書\r\n　（厚生省所管、医療金融公庫、環境衛生金融公\r\n　庫）',
    ];
    expect(
      extractAgenda(
        ['昭和五十年十二月十六日（火曜日）', '本日の会議に付した案件', ...audit, closingRule].join(
          '\r\n',
        ),
      ),
    ).toEqual(extracted(audit));

    // 113904024X00419961205: wrapped title joins, while complete 21-char の件 stays separate.
    const steering = [
      '　国会議員の秘書の給与等に関する法律の一部を\r\n　改正する法律案起草の件',
      '　国会職員の給与等に関する規程の一部改正の件',
      '　本日の本会議の議事等に関する件',
    ];
    expect(
      extractAgenda(
        ['平成八年十二月五日（木曜日）', '本日の会議に付した案件', ...steering, closingRule].join(
          '\r\n',
        ),
      ),
    ).toEqual(extracted(steering));

    // 113905254X00519961212: unwrapped section (> 29 chars) disables fixed-width joining.
    const unwrapped = [
      '　著作権法の一部を改正する法律案（内閣提出）',
      '　農林中央金庫と信用農業協同組合連合会との合併等に関する法律案（内閣提出）及び農業協同組合法等の一部を改正する法律案（内閣提出）の趣旨説明及び質疑',
    ];
    expect(
      extractAgenda(
        [
          '平成八年十二月十二日（木曜日）',
          '○本日の会議に付した案件',
          ...unwrapped,
          '　　　　午後零時三分開議',
        ].join('\r\n'),
      ),
    ).toEqual(extracted(unwrapped));

    // Particle continuation after complete ending joins; unrelated starts after 法案/決算書/予算 stay separate.
    const mixed = [
      '　地方交付税法の一部を改正する特例法律案予算',
      '　令和七年度一般会計予算',
      '　国家公務員法の一部を改正する特例特別法律案\r\n　の施行期日を定める件',
    ];
    expect(extractAgenda(['本日の会議に付した案件', ...mixed, closingRule].join('\r\n'))).toEqual(
      extracted(mixed),
    );
  });

  it('ends a 本日 block at an opening line with a trailing period (113905254X00619961213)', () => {
    const items = [
      '　科学技術会議議員任命につき同意を求めるの件',
      '　介護保険法案（内閣提出）、介護保険法施行法\r\n　案（内閣提出）及び医療法の一部を改正する法\r\n　律案（内閣提出）の趣旨説明及び質疑',
    ];
    const header = [
      '平成八年十二月十三日（金曜日）',
      '○本日の会議に付した案件',
      ...items,
      '　　　　午後一時四分開議。',
      '○議長（伊藤宗一郎君）　これより会議を開きます。',
    ].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('keeps wrapped closing petition citations attached in 本日 lists', () => {
    // Reproduces 107604461X01019751223 and 107615061X00319751223.
    const items = [
      '　　一四　ＬＰガスと都市ガスとの流通秩序の確\r\n　　　　　立に関する請願（広瀬秀吉君紹介）（\r\n　　　　　第一〇九三号）',
      '○公共料金値上げ反対に関する請願（第二一六三号）（\r\n　第二二三一号）（第四三五九号）',
    ];
    const header = ['本日の会議に付した案件', ...items, closingRule].join('\r\n');
    expect(extractAgenda(header)).toEqual(extracted(items));
  });

  it('groups unmarked 本日 entries by their base indentation after a numbered schedule', () => {
    const listed = ['　会期の件\r\n　　（委員長報告）', '　議員辞職の件'];
    const header = `議事日程　第一号\r\n　第一　議長の選挙\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n${listed.join('\r\n')}\r\n${heavyRule}`;
    expect(extractAgenda(header)).toEqual(extracted(listed));
  });

  it('keeps a full 本日 list and ignores the 議事日程 block it repeats', () => {
    const listed = [
      '　日程第一　日本放送協会令和二年度財産目録、貸借対照表、損益計算書、資本等変動計算書及びキャッシュ・フロー計算書',
      '　日程第二　高次脳機能障害者支援法案（厚生労働委員長提出）',
      '　片山財務大臣の財政についての演説及びこれに対する質疑',
    ];
    const header = `令和七年十二月八日（月曜日）\r\n　　　　―――――――――――――\r\n　議事日程　第七号\r\n　　令和七年十二月八日\r\n　　　　午後一時開議\r\n　第一　日本放送協会令和二年度財産目録、貸借対照表、損益計算書、資本等変動計算書及びキャッシュ・フロー計算書\r\n　第二　高次脳機能障害者支援法案（厚生労働委員長提出）\r\n　　　　…………………………………\r\n　　一　国務大臣の演説\r\n　　　　―――――――――――――\r\n○本日の会議に付した案件\r\n${listed.join('\r\n')}\r\n　　　　午後一時二分開議`;
    expect(extractAgenda(header)).toEqual(extracted(listed));
  });

  it('keeps an entry that names a 日程 number with its title as one entry', () => {
    const listed = [
      '　一、日程第一　公職選挙法等の一部\r\n　　を改正する法律案',
      '　一、日程第三乃至第三十六の請願外一件\r\n　　の請願',
    ];
    const header = `　議事日程　第二十一号\r\n　　昭和三十七年五月七日\r\n　　　午前十時開議\r\n　第一　公職選挙法等の一部を改正\r\n　　する法律案（内閣提出、衆議院\r\n　　送付）\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n${listed.join('\r\n')}\r\n${heavyRule}`;
    expect(extractAgenda(header)).toEqual(extracted(listed));
  });

  it('keeps an unresolved cross-reference beside a listed entry', () => {
    const listed = ['　一、議員辞職の件', '　以下　議事日程のとおり'];
    const header = `○本日の会議に付した案件\r\n${listed.join('\r\n')}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted(listed));
  });

  it('keeps unresolved mixed petition business without a printed schedule', () => {
    const item = '　一、日程第四乃至第六の請願及び港湾整備に関する請願';
    const header = `○本日の会議に付した案件\r\n${item}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted([item]));
  });

  it.each([
    [null, 'header_unavailable'],
    ['', 'header_unavailable'],
    ['○出席委員', 'not_listed'],
  ] as const)('reports %j as %s', (header, status) => {
    expect(extractAgenda(header)).toEqual({
      status,
      items: [],
      edited_by: null,
      unconvened_note: null,
    });
  });
});

/** A header that prints `items` under `title`, each item with its own line breaks, up to a rule. */
function listing(title: string, items: string[]) {
  return ['昭和四十一年六月二十四日（金曜日）', title, ...items, closingRule].join('\r\n');
}

describe('本日 list headings', () => {
  const petitions = [
    '　一　広美町に特定郵便局設置の請願（山本猛夫\r\n　　　君紹介）（第四一七四号）',
    '　二　下川崎郵便局に集配事務開始の請願（大内\r\n　　　一郎君紹介）（第四一九五号）',
  ];
  const bill = '○郵便貯金法の一部を改正する法律案（内閣提\r\n　出、衆議院送付）';

  it.each([
    ['a petition list (101305256X02319520729)', '本日の会議に付した請願', petitions],
    [
      'a trailing 、 (112615007X01319930602)',
      '　　本日の会議に付した案件、',
      [
        '○農業経営基盤の強化のための関係法律の整備に\r\n　関する法律案（内閣提出、衆議院送付）',
        '○農業機械化促進法の一部を改正する法律案（内\r\n　閣提出、衆議院送付）',
      ],
    ],
    [
      'a trailing 、 after 事件 (100504461X02619490720)',
      '本日の会議に付した事件、',
      ['　石炭に関する件', '　纎維に関する件'],
    ],
    [
      'a trailing 。 (113215254X02419950519)',
      '○本日の会議に付した案件。',
      ['　一、予算委員長坂野重信君解任決議案（永野茂\r\n　　門君発議）（委員会審査省略要求事件）'],
    ],
    [
      'a rule run directly before it (109404629X03219810603)',
      '　　　　―――――――――――――本日の会議に付した案件',
      ['　閉会中審査に関する件'],
    ],
    [
      'a rule run before a marked heading',
      '　　　　━━━━━━━○本日の会議に付した案件',
      ['　閉会中審査に関する件'],
    ],
    [
      'the ideographic zero as its mark (109615254X01919820528)',
      '　〇本日の会議に付した案件',
      ['　　一、請暇の件'],
    ],
    [
      'the bare noun 件 (100504267X01819490711)',
      '本日の会議に付した件',
      ['　國鉄労組中央委員会の実力行使決議件'],
    ],
    [
      'one misread character in 会議 (100104390X06719471202)',
      '本日の會義に付した事件',
      ['　副檢事の任命資格の特例に關する法律案（内閣\r\n　提出）（第一一四號）'],
    ],
    [
      'one misread character in 付した (106114339X00919690709)',
      '　　本日の会議に対した案件',
      ['○派遣委員の報告'],
    ],
    [
      'one misread particle (100214449X00319480704)',
      '　　本日の会議の付した事件',
      ['○輸出品取締法案（内閣提出、衆議院\r\n　送付）'],
    ],
    [
      'one misread character after 本日 (100514598X01419490806)',
      '　　本日に会議に付した事件',
      ['○選挙法改正に関する調査の件', '○小委員会設置の件'],
    ],
    [
      'one misread character in した (104604780X00119640625)',
      '本日の会議に付しに案件',
      ['　理事の補欠選任', '　閉会中審査に関する件'],
    ],
    [
      'one misread character in 案件 (103404727X00119600510)',
      '本日の会議に付した秦件',
      ['　道路交通法案（内閣提出第五八号）（参議院送付）'],
    ],
    [
      '条件 for 案件 (108004410X02019770519)',
      '本日の会議に付した条件',
      ['　健康保険法及び船員保険法の一部を改正する法\r\n　律案（内閣提出第三五号）'],
    ],
    [
      '付託した for 付した (100214024X06219480704)',
      '　　本日の会議に付託した事件',
      ['○議席並び控室の変更に関する件'],
    ],
    [
      '全般 for 会議 (102404219X03419560602)',
      '本日の全般に付した案件',
      ['　委員長辞任の件', '　委員長の互選'],
    ],
    [
      'a dropped character (104014889X02719620427)',
      '　　本の会議に付した案件',
      ['○恩給法等の一部を改正する法律案\r\n　（内閣提出、衆議院送付）'],
    ],
    ['a dropped 本日の (103105040X00219590331)', '会議に付した案件', ['　農業法人に関する件']],
    [
      'its own line break (104004461X03719620427)',
      '本日の会\r\n　議に付した案件',
      [
        '　商店街における事業者等の組織に関する法律案\r\n　（首藤新八君外四十四名提出、衆法第三九号）',
        '　商店街組合法案（松平忠久君外二十八名提出、\r\n　第三十九回国会衆法第一三号）の撤回に関する\r\n　件',
      ],
    ],
    [
      'a trailing 、 on a hearing heading',
      '本日の公聴会で意見を聞いた案件、',
      ['　農業基本法案について'],
    ],
    [
      'a rule run before a hearing heading',
      '　　　　—————————本日の公聽会で意見を聽いた事件',
      ['　農業基本法案について'],
    ],
  ])('reads a list whose heading has %s', (_, title, items) => {
    expect(extractAgenda(listing(title, items))).toEqual(extracted(items));
  });

  it('reads the list, not the 議事日程 alone, under a misread heading', () => {
    // 109615254X01919820528 marks its heading with 〇.
    const header = `○議事日程　第十九号\r\n　第一　甲決議案\r\n${heavyRule}\r\n　〇本日の会議に付した案件\r\n　　一、請暇の件\r\n　　以下　議事日程のとおり\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(
      extracted(['　　一、請暇の件', '　　以下　議事日程のとおり', '　第一　甲決議案']),
    );
  });

  it('resolves 議事日程のとおり against a schedule heading with a misread first character', () => {
    // 112915254X01919940606 prints 諸事日程.
    const header = `○諸事日程　第十八号\r\n　　平成六年六月六日\r\n　　　正午開議\r\n　第一　甲条約\r\n　第二　乙条約\r\n${heavyRule}\r\n○本日の会議に付した案件\r\n　一、請暇の件\r\n　以下　議事日程のとおり\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(
      extracted(['　一、請暇の件', '　以下　議事日程のとおり', '　第一　甲条約', '　第二　乙条約']),
    );
  });

  it('starts the list with a ○ item printed on the heading line', () => {
    // 101514793X01719530309 prints its first item there.
    const header = `　　本日の会議に付した事件○通商及び産業一般に関する調査の件\r\n\r\n　（株式買占問題に関する件）\r\n○小委員会設置の件\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(
      extracted([
        '○通商及び産業一般に関する調査の件\r\n\r\n　（株式買占問題に関する件）',
        '○小委員会設置の件',
      ]),
    );
  });

  it('skips a rule directly under the heading when an explicit entry follows it', () => {
    // 112614816X00919930520 and 100214041X00819480704.
    const rule = '　　　　—————————————';
    expect(
      extractAgenda(`　　本日の会議に付した案件\r\n${rule}\r\n\r\n${bill}\r\n${rule}\r\n○対象外`),
    ).toEqual(extracted([bill]));
    expect(
      extractAgenda(
        `本日の公聴会で意見を聞いた案件\r\n${rule}\r\n${petitions.join('\r\n')}\r\n${rule}`,
      ),
    ).toEqual(extracted(petitions));
  });

  it.each([
    ['unmarked text', '　　　委員の異動\r\n　五月二十日　補欠として甲君'],
    ['a dated notice', '五月二十日\r\n　　　委員の異動'],
    ['a second rule', `${closingRule}\r\n○派遣委員の報告`],
    ['nothing', ''],
  ])('lists nothing under a heading followed by a rule and %s', (_, after) => {
    expect(extractAgenda(`本日の会議に付した案件\r\n${closingRule}\r\n${after}`)).toEqual(
      notListed(),
    );
  });

  it('ends the list where someone takes the chair, and keeps bracketed categories', () => {
    expect(
      extractAgenda(
        '本日の会議に付した案件\r\n　道路交通法案（内閣提出第五八号）（参議院送付）\r\n〔飯塚地方行政委員長代理、委員長席に着く〕',
      ).items,
    ).toEqual(['　道路交通法案（内閣提出第五八号）（参議院送付）']);
    expect(
      extractAgenda('本日の会議に付した案件\r\n　昭和五十年度決算\r\n　〔総理府所管（防衛庁）〕')
        .items,
    ).toEqual(['　昭和五十年度決算', '　〔総理府所管（防衛庁）〕']);
  });

  it('ends the list at a rule after its first entry, whatever follows', () => {
    const header = `本日の会議に付した案件\r\n${petitions[0]}\r\n${closingRule}\r\n${petitions[1]}`;
    expect(extractAgenda(header)).toEqual(extracted([petitions[0] as string]));
  });

  it.each([
    '本日の本会議の件',
    '本日の本会議の議事等に関する件',
    '本日の会議に関する件',
    '本日の会議に出席した件',
    '本日の会議に付した案件海外経済協力基金法',
    '本日の会議に付した案件は次のとおり',
    '次の資料は本日の会議に付した案件○甲を含む。',
    '　○本日の公聴会で意見を聞いた案件の報告',
  ])('does not read %j as a heading', (line) => {
    expect(extractAgenda(`${line}\r\n　関連資料\r\n${closingRule}`)).toEqual(notListed());
    const items = ['　会期の件', `　${line.trim().replace(/^○/u, '')}`, '　議員辞職の件'];
    expect(extractAgenda(listing('本日の会議に付した案件', items))).toEqual(extracted(items));
  });
});

describe('titles that fill the printed column', () => {
  it.each([
    [
      '…に関する件 (121104024X03020230525)',
      ['　懲罰委員会に付するの動議の取扱いに関する件', '　本日の本会議の議事等に関する件'],
    ],
    [
      '…に関する事件 (100205052X04119480703)',
      ['　佐世保地区における隠退藏物資等に関する事件', '　小委員補欠選任に関する件'],
    ],
    [
      '…の選挙 (114305254X00119980730)',
      [
        '　内閣総理大臣の指名',
        '　内閣総理大臣の指名両院協議会協議委員の選挙',
        '　内閣総理大臣の指名両院協議会協議委員議長の報告',
      ],
    ],
    [
      '追悼演説 (105905254X00219680802)',
      [
        '　中村重光君の故議員馬場元治君に対する追悼演\r\n　　説',
        '　稲富稜人君の故議員山崎巖君に対する追悼演説',
        '　吉田泰造君の故議員和爾俊二郎君に対する追悼\r\n　　演説',
      ],
    ],
    [
      'に質疑 (102404024X05719560530)',
      ['　各種委員の任命等について内閣官房長官に質疑', '　本日の本会議の議事等に関する件'],
    ],
    [
      'の報告',
      ['　国家公務員の給与等に関する人事院総裁の報告', '　本日の本会議の議事等に関する件'],
    ],
    ['の演説', ['　平成十年度補正予算についての大蔵大臣の演説', '　議員辞職の件']],
    ['の動議', ['　議事進行の都合により暫時休憩すべしとの動議', '　議員辞職の件']],
    [
      'a bracketed note ending in 〕 (110804103X00119870402)',
      [
        '　昭和五十九年度国有財産無償貸付状況総計算書',
        '　〔総理府所管（経済企画庁）、通商産業省所管\r\n　、中小企業金融公庫、中小企業信用保険公庫〕',
        '　昭和五十九年度一般会計歳入歳出決算',
      ],
    ],
  ])('keeps a complete title ending in %s apart from the next item', (_, items) => {
    expect(extractAgenda(listing('本日の会議に付した案件', items))).toEqual(extracted(items));
  });

  it.each([
    [
      'a count before 件 (112604024X03219930608)',
      [
        '　議案通知書及び返付議案受領の件',
        '　平成五年度一般会計補正予算（第１号）外二件\r\n　両院協議会協議委員の選挙の件',
        '　平成五年度一般会計補正予算（第１号）外二件\r\n　両院協議会協議委員議長の本会議における報告\r\n　に関する件',
        '　国家公務員任命につき同意を求めるの件',
      ],
    ],
    [
      'ほか一件 and 他一件',
      [
        '　平成十五年度一般会計補正予算第１号ほか一件\r\n　両院協議会協議委員の選挙の件',
        '　平成五年度一般会計補正予算（第１号）他一件\r\n　両院協議会協議委員の選挙の件',
      ],
    ],
    [
      'a 事件 inside the title (112604024X02619930513)',
      [
        '　河野国務大臣の「我が国文民警察要員死傷事件\r\n　と要員の安全対策等一についての発言及びこれ\r\n　た対する質疑に関する件',
        '　本日の本会議の議事等に関する件',
      ],
    ],
    [
      'a compound cut after 公職選挙, 調査報告 or 人件',
      [
        '　地方公共団体の議会の議員等に関する公職選挙\r\n　法の一部を改正する法律案',
        '　災害地における農業被害に関する現地調査報告\r\n　書の件',
        '　昭和二十三年度における国家公務員に係る人件\r\n　費の支出に関する件',
      ],
    ],
    [
      '…について before 承認を求めるの件 (107703968X01019760519)',
      [
        '　国際通貨基金協定の第二次改正の受諾について\r\n　承認を求めるの件（条約第一〇号）',
        '　国際連合大学本部に関する国際連合と日本国と\r\n　の間の協定の締結について承認を求めるの件（\r\n　条約第一二号）',
      ],
    ],
    [
      '…法案 before 起草の件 (107105032X00519730911)',
      [
        '　水銀等による水産動植物の汚染に係る被害漁業\r\n　者等に対する資金の融通に関する特別措置法案\r\n　起草の件',
        '　訴訟費用等臨時措置法の一部を改正する法律案\r\n　起草に関する件',
      ],
    ],
  ])('keeps a title wrapped at %s in one item', (_, items) => {
    expect(extractAgenda(listing('本日の会議に付した案件', items))).toEqual(extracted(items));
  });
});

describe('items with a line break inside a bracket', () => {
  it.each([
    [
      'a wrapped petition number (120413950X01820210616)',
      [
        '○軍備増強計画の中止に関する請願（第八四号外\r\n　一三件）',
        '○戦争法（安保法制）の即時廃止に関する請願（\r\n　第二九三号外一件）',
        '○国内農業を衰退させ、食料自給率を低下させる\r\n　自由貿易協定を締結しないことに関する請願（\r\n　第四三七号外二二件）',
        '○継続調査要求に関する件',
      ],
    ],
    [
      'a 20-character line (104604410X06119640930)',
      [
        '　厚生関係の基本施策に関する件（医療費問題\r\n　等）',
        '　労働関係の基本施策に関する件（公労協問題）',
      ],
    ],
    [
      'a wrapped proposer (105104889X05019660624)',
      [
        '　参考人出頭要求に関する件',
        '　中小企業省設置法案（中村重光君外十八名提\r\n　出、衆法第二〇号）',
        '　防衛庁設置法及び自衛隊法の一部を改正する法\r\n　律案（内閣提出第一五号）',
      ],
    ],
    [
      'the closing parenthesis two lines down',
      [
        '　漁業に関する件（日本海における\r\n　漁業協定の締結交渉\r\n　の経過）',
        '　新産業都市建設促進法案（内閣提出\r\n　第五五号）',
      ],
    ],
    [
      'a parenthesis nested in an open one',
      [
        '　漁業に関する件（日韓漁業交渉（専門家会議\r\n　を含む。）の経過\r\n　等）',
        '　林業に関する件',
      ],
    ],
    [
      'a half-width parenthesis',
      ['　道路の整備に関する件(第一四\r\n　二号)', '　港湾の整備に関する件'],
    ],
    [
      '○ printed for the zero of a wrapped number (102804889X03019580417)',
      [
        '　内閣法の一部を改正する法律案（内閣提出第四\r\n　○号）',
        '　行政機関職員定員法の一部を改正する法律案（\r\n　内閣提出第八〇号）',
      ],
    ],
    [
      '○ alone on its line for that zero',
      [
        '　一　国立公園に関する請願（第一一\r\n　　　○\r\n　　　二号）',
        '　二　温泉に関する請願（第一一三号）',
      ],
    ],
    [
      'a break after words that end a title elsewhere (114004219X00619970528)',
      [
        '　公職選挙法改正に関する件（衆議院議員の選挙\r\n　制度のあり方）',
        '　参考人出頭要求に関する件',
      ],
    ],
    [
      '〇 as a digit at the margin',
      ['　競技大会の準備に関する件（二〇二\r\n　〇年の開催）', '　文化財保護に関する件'],
    ],
    [
      '〔…〕 around the lines (113604119X00119960530)',
      [
        '　平成五年度国有財産無償貸付状況総計算書',
        '　〔総理府（科学技術庁）、農林水産省所管、農\r\n　林\r\n　漁業金融公庫、通商産業省所管、中小企業金融\r\n　公庫及び中小企業信用保険公庫〕',
      ],
    ],
  ])('keeps %s with its item', (_, items) => {
    expect(extractAgenda(listing('本日の会議に付した案件', items))).toEqual(extracted(items));
  });

  it('keeps a wrapped petition number with its 議事日程 entry', () => {
    const entries = [
      '　第一　戦争法の即時廃止に関する請願（\r\n　　第二九三号外一件）',
      '　第二　自由貿易協定に関する請願（第四三\r\n　七号外二件）',
      '　第三　乙法案',
    ];
    const header = `　議事日程　第一号\r\n${entries.join('\r\n')}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted(entries));
    // Numbers still resolve: 日程第二 is the second entry, not a wrapped citation.
    const pointer = '　一、日程第二';
    expect(
      extractAgenda(`${header}\r\n○本日の会議に付した案件\r\n${pointer}\r\n${closingRule}`),
    ).toEqual(extracted([pointer, entries[1] as string]));
  });

  it.each([
    [
      'an unclosed （ before a line whose next bracket opens',
      [
        '　熱供給事業法案（内閣提出第八二号',
        '　通商産業の基本施策に関する件',
        '　鉱工業に関する件（鉱山の保安）',
      ],
    ],
    [
      'an unclosed （ with no bracket after it',
      ['　熱供給事業法案（内閣提出第八二号', '　通商産業の基本施策に関する件'],
    ],
    [
      'a stray ） with nothing open',
      ['　熱供給事業法案', '　通商産業の基本施策に関する件）', '　鉱工業に関する件）'],
    ],
    [
      'an unclosed （ before ○ and ● lines',
      ['○甲に関する件（乙', '○丙に関する件）', '●丁に関する件）', '　　●戊に関する件'],
    ],
    [
      'an unclosed （ from an earlier item',
      ['○甲に関する件（乙', '○丙に関する件', '　　一、丁に関する件）'],
    ],
  ])('starts the next item after %s', (_, items) => {
    expect(extractAgenda(listing('本日の会議に付した案件', items))).toEqual(extracted(items));
  });

  it('starts the next 議事日程 entry after an unclosed （', () => {
    const entries = [
      '　第一　甲法案（内閣提出',
      '　第二　乙法案',
      '　（物価問題等に関する特別委員会）',
      '○丙法案（参議院送付',
      '●丁法案）',
    ];
    const header = `　議事日程　第一号\r\n${entries.join('\r\n')}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted(entries));
  });
});

describe('lists whose items carry a mark', () => {
  it.each([
    [
      'a wrapped title (109414204X00919810603)',
      [
        '○公害及び環境保全並びに交通安全対策樹立に関\r\nする調査\r\n　（公害及び環境保全対策に関する件）',
      ],
    ],
    [
      'a wrapped petition among others (101314988X05819520728)',
      [
        '○積雪寒冷単作地帯振興対策事業促進\r\n　に関する請願（第三二八〇号）',
        '○湿田単作坪域の農業改良促進に関す\r\nる保複法制定の請願（第三一六九号）',
        '○積雪寒冷単作地帯振興臨時措置法に\r\n　基く国庫補助増額の請願（第三一九\r\n　〇号）',
      ],
    ],
    [
      'several wrapped lines (109114103X00919800414)',
      [
        '○昭和五十一年度一般会計歳入歳出決算、昭和五\r\n十一年度特別会計歳入歳出決算、昭和五十一年\r\n度国税収納金整理資金受払計算書、昭和五十一\r\n年度政府関係機関決算書（第八十四回国会内閣\r\n提出）（継続案件）',
        '○昭和五十一年度国有財産増減及び現在額総計算\r\n書（第八十四回国会内閣提出）（継続案件）',
      ],
    ],
    [
      'the ideographic zero as the mark (105814816X01719680516)',
      [
        '　〇理事の辞任及び補欠互選の件',
        '　〇お年玉つき郵便葉書及び寄附金つき郵便葉書\r\n　等の発売並びに寄附金の処理に関する法律の一\r\n　部を改正する法律案（内閣提出、衆議院送付）',
      ],
    ],
    ['● as the mark', ['●甲に関す\r\nる件', '●乙に関する件']],
  ])('continues an item at its own margin for %s', (_, items) => {
    expect(extractAgenda(listing('　　本日の会議に付した案件', items))).toEqual(extracted(items));
  });

  it.each([
    [
      'a 〇 line after a ○ item (115115206X01220010612)',
      [
        '○政府参考人の出席要求に関する件',
        '〇債権管理回収業に関する特別措置法の一部を改\r\n　正する法律案（衆議院提出）',
      ],
    ],
    [
      'a 〇 line after a 〇 title that fills the column',
      ['　〇お年玉つき郵便葉書及び寄附金つき郵便葉書', '　〇理事の辞任の件'],
    ],
    ['a printed number', ['○請願', '一、甲に関する請願', '第二号　乙に関する請願']],
    ['a ○ or ● line at any indentation', ['○甲の件', '　　○乙の件', '　●丙の件', '●丁の件']],
    [
      'an unmarked line at a shallower margin than the marked item',
      ['　閉会中審査に関する件', '　　○甲の件', '　乙の件'],
    ],
    ['every line when no item is marked', ['甲の件', '乙の件', '丙の件']],
  ])('starts an item at %s', (_, items) => {
    expect(extractAgenda(listing('　　本日の会議に付した案件', items))).toEqual(extracted(items));
  });

  it('leaves a 議事日程 entry that opens with ○ to the schedule rules', () => {
    const entries = ['○甲法案\r\nに関する件', '第二　乙法案'];
    const header = `議事日程　第一号\r\n${entries.join('\r\n')}\r\n${closingRule}`;
    expect(extractAgenda(header)).toEqual(extracted(entries));
  });
});

describe('pageAgenda', () => {
  it('pages extracted items, handles offset past end, and preserves unavailable metadata', () => {
    const agenda = extractAgenda(
      '○本日の会議に付した案件\r\n　一、甲案\r\n　二、乙案\r\n　三、丙案\r\n──',
    );
    expect(pageAgenda(agenda, 2, 0)).toMatchObject({
      status: 'extracted',
      items: ['　一、甲案', '　二、乙案'],
      unconvened_note: null,
      offset: 0,
      total_items: 3,
      returned: 2,
      next_offset: 2,
    });
    expect(pageAgenda(agenda, 2, 2)).toMatchObject({
      items: ['　三、丙案'],
      unconvened_note: null,
      offset: 2,
      total_items: 3,
      returned: 1,
      next_offset: null,
    });
    expect(pageAgenda(agenda, 2, 5)).toMatchObject({
      items: [],
      unconvened_note: null,
      offset: 5,
      total_items: 3,
      returned: 0,
      next_offset: null,
    });
    expect(pageAgenda(agenda, 1, (item) => item.includes('乙案'))).toMatchObject({
      items: ['　二、乙案'],
      offset: 1,
      next_offset: 2,
    });
    expect(pageAgenda(agenda, 1, (item) => item.includes('不存在'))).toMatchObject({
      items: ['　一、甲案'],
      offset: 0,
      next_offset: 1,
    });
    const unavailable = extractAgenda(null);
    expect(pageAgenda(unavailable, 10, 0)).toMatchObject({
      status: 'header_unavailable',
      items: [],
      edited_by: null,
      unconvened_note: null,
      offset: 0,
      total_items: null,
      returned: 0,
      next_offset: null,
    });
    const unconvened = extractAgenda(
      '　議事日程　第一号\r\n　第一　甲案\r\n　第二　乙案\r\n──\r\n　　〔会議を開くに至らなかった〕',
    );
    expect(pageAgenda(unconvened, 1, 0)).toMatchObject({
      offset: 0,
      next_offset: 1,
      unconvened_note: '　　〔会議を開くに至らなかった〕',
    });
    expect(pageAgenda(unconvened, 1, 1)).toMatchObject({
      offset: 1,
      next_offset: null,
      unconvened_note: '　　〔会議を開くに至らなかった〕',
    });
    expect(pageAgenda(unconvened, 1, 10)).toMatchObject({
      offset: 10,
      returned: 0,
      next_offset: null,
      unconvened_note: '　　〔会議を開くに至らなかった〕',
    });
  });
});

/** `unit` repeated to about `size` characters, with the repeat count. */
function repeated(unit: string, size: number) {
  const count = Math.max(1, Math.floor(size / unit.length));
  return { text: unit.repeat(count), count };
}

/**
 * Each size stays under 1 CPU microsecond per character. Every line stays short, below the length
 * where Bun's regex engine drops to a slower mode, except the long line that fails each pattern at
 * its first characters.
 */
describe('agenda extraction cost', { timeout: 0 }, () => {
  it.each([
    {
      shape: 'rules each followed by a 請願 heading',
      build: (size: number) => {
        const { text, count } = repeated('──\n請願\n', size);
        return { header: `　議事日程　第一号\n　第一　件\n${text}`, items: count + 1 };
      },
    },
    {
      shape: 'breaks throughout, with blank lines between rules and 請願 headings',
      build: (size: number) => {
        const { text, count } = repeated('──\r\n  \r\n請願\r\n', size);
        return { header: `　議事日程　第一号\r\n　第一　件\r\n${text}`, items: count + 1 };
      },
    },
    {
      shape: 'repeated 議事日程のとおり lines after as many entries',
      build: (size: number) => {
        const scheduled = repeated('　第一　件\n', size / 2);
        const pointers = repeated('　議事日程のとおり\n', size / 2);
        return {
          header: `　議事日程　第一号\n${scheduled.text}──\n○本日の会議に付した案件\n${pointers.text}──`,
          items: pointers.count + scheduled.count,
        };
      },
    },
    {
      shape: 'repeated references to a printed and an unprinted number',
      build: (size: number) => {
        const scheduled = repeated('　第一　件\n', size / 2);
        const references = repeated('　一、日程第一及び第二\n', size / 2);
        return {
          header: `　議事日程　第一号\n${scheduled.text}──\n○本日の会議に付した案件\n${references.text}──`,
          items: references.count + 1,
        };
      },
    },
    {
      shape: 'one long line ending in a break',
      build: (size: number) => ({
        header: `○本日の会議に付した案件\n　一、${'§1 x'.repeat(size / 4)}\ny`,
        items: 2,
      }),
    },
    {
      shape: 'a long candidate numeral followed by a near-miss petition range',
      build: (size: number) => ({
        header: `○本日の会議に付した案件\n　一、日程第${'一'.repeat(size)}より第三九の請願及び\n──`,
        items: 1,
      }),
    },
    {
      shape: 'repeated mixed petition ranges',
      build: (size: number) => {
        const mixed = repeated('　一、日程第一より第二までの請願及び設置に関する請願\n', size);
        return {
          header: `議事日程　第一号\n　第一　件\n　第二　件\n──\n○本日の会議に付した案件\n${mixed.text}──`,
          items: mixed.count + 2,
        };
      },
    },
    {
      shape: 'a long parenthesized continuation followed by many deep committee headings',
      build: (size: number) => {
        const committees = repeated('　　　　　（特別委員会）\n　　　一　請願\n', size / 2);
        return {
          header: `議事日程　第一号\n　第一　件\n　（${'あ'.repeat(size / 2)}委員会提出）\n${committees.text}──`,
          items: committees.count * 2 + 1,
        };
      },
    },
    {
      shape: 'consecutive historical hearing and meeting headings with wrapped rows',
      build: (size: number) => {
        const sections = repeated(
          '本日の公聽会で意見を聞いた案件\n　臨時石炭鉱業管理について\n本日の会議に付した事件\n　経済力集中排除法案に関する連合審査会開会の\n　件\n',
          size,
        );
        return {
          header: `昭和二十二年十月十六日（木曜日）\n${sections.text}${closingRule}`,
          items: sections.count * 2,
        };
      },
    },
    {
      shape: 'one long unspaced schedule numeral line ending in a break',
      build: (size: number) => ({
        header: `　議事日程　第一号\n　第一　件\n　第${'一'.repeat(size)}あ\n──`,
        items: 1,
      }),
    },
    {
      shape: 'one long wrapped closing-citation line ending in a break',
      build: (size: number) => ({
        header: `本日の会議に付した案件\n　一、請願（\n　　第${'一'.repeat(size)}号）\n──`,
        items: 1,
      }),
    },
    {
      shape: 'breaks throughout with wrapped fixed-width titles and near-miss unconvened notes',
      build: (size: number) => {
        const wrapped = repeated(
          '　国会議員の秘書の給与等に関する法律の一部を\r\n　改正する法律案起草の件\r\n　国会職員の給与等に関する規程の一部改正の件\r\n',
          size,
        );
        return {
          header: `本日の会議に付した案件\r\n${wrapped.text}${closingRule}\r\n　〔本日は会議を開くに至らなかった\r\n`,
          items: wrapped.count * 2,
        };
      },
    },
    {
      shape: 'breaks throughout with damaged schedule ordinals and wrapped petition citations',
      build: (size: number) => {
        const entries = repeated('　第一ニ　請願（\r\n　　第一〇九三号）\r\n', size);
        return {
          header: `　議事日程　第一号\r\n${entries.text}${closingRule}\r\n　　〔会議を開くに至らなかった〕`,
          items: entries.count,
        };
      },
    },
    {
      shape: 'one long line of nested brackets closed across a break',
      build: (size: number) => ({
        header: `本日の会議に付した案件\n　甲${'（'.repeat(size / 2)}\n　乙${'）'.repeat(size / 2)}\n　丙\n──`,
        items: 2,
      }),
    },
    {
      shape: 'a bracket that opens on every line and never closes',
      build: (size: number) => {
        const rows = repeated('　甲（乙\n', size);
        return { header: `本日の会議に付した案件\n${rows.text}──`, items: rows.count };
      },
    },
    {
      shape: 'breaks throughout inside one bracket that closes on the last line',
      build: (size: number) => {
        const rows = repeated('　乙の件\r\n', size / 2);
        return {
          header: `　議事日程　第一号\r\n　第一　甲（\r\n${rows.text}　丙）\r\n──\r\n○本日の会議に付した案件\r\n　丁（\r\n${rows.text}　丙）\r\n──`,
          items: 1,
        };
      },
    },
    {
      shape: 'brackets that open and close on alternate lines in a schedule',
      build: (size: number) => {
        const rows = repeated('　第一　甲（（\n　第二号）\n　第三号）\n', size);
        return { header: `議事日程　第一号\n${rows.text}──`, items: rows.count };
      },
    },
    {
      shape: 'marked items that wrap to the margin throughout',
      build: (size: number) => {
        const rows = repeated('○甲に関す\r\nる件\r\n〇乙の件\r\n', size);
        return { header: `本日の会議に付した案件\r\n${rows.text}──`, items: rows.count * 2 };
      },
    },
    {
      shape: 'one long run of zeros after a mark',
      build: (size: number) => ({
        header: `本日の会議に付した案件\n　一、甲の件\n○${'○'.repeat(size)}あ\n──`,
        items: 2,
      }),
    },
    {
      shape: 'a long rule run before a near-heading',
      build: (size: number) => ({
        header: `本日の会議に付した案件\n　甲の件\n${'―'.repeat(size)}本日の委員会の案件\n──`,
        items: 2,
      }),
    },
    {
      shape: 'a long spaced rule run before a heading',
      build: (size: number) => ({
        header: `${'―　・　'.repeat(size / 4)}―本日の会議に付した案件\n　甲の件\n──`,
        items: 1,
      }),
    },
    {
      shape: 'near-headings behind a rule on every line',
      build: (size: number) => {
        const rows = repeated('　――本日の会議に出席した件\r\n', size);
        return { header: `本日の会議に付した案件\r\n${rows.text}──`, items: rows.count };
      },
    },
    {
      shape: 'blank lines between a heading, its rule, and the first entry',
      build: (size: number) => {
        const blank = repeated('　\r\n', size / 2);
        return {
          header: `本日の会議に付した案件\r\n${blank.text}──\r\n${blank.text}○甲の件\r\n──`,
          items: 1,
        };
      },
    },
  ])('stays linear for $shape from 5k to 320k characters', ({ build }) => {
    expectLinearCost((size) => {
      const { header, items } = build(size);
      const agenda = extractAgenda(header);
      expect(agenda.status).toBe('extracted');
      expect(agenda.items).toHaveLength(items);
      return () => {
        extractAgenda(header);
      };
    }, 1);
  });
});
