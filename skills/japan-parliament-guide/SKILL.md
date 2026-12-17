---
name: japan-parliament-guide
description: Use the jpparl_* tools to trace a Japanese bill through Diet sitting agendas, recover the exchange around a speech, or find minutes under a historical committee name.
license: Apache-2.0
metadata:
  author: "cyanheads"
  version: "1.4"
---

## Scope

The National Diet minutes cover both houses and their joint sittings from May 1947. The tools require no API key. For Imperial Diet records, voting results, or a bill's legislative status, use the relevant official source for those records.

## Identifiers

- `issue_id` identifies a sitting. Both search tools return it, and `jpparl_get_meeting` returns the canonical ID in `meeting.issue_id`. A printed issue number is a separate field.
- `speech_id` identifies a speech. Get it from `jpparl_search_speeches` or the outline in `jpparl_get_meeting`. The outline also gives the actual `speech_order` values for opening earlier remarks.

## Gates

- Before ruling out a bill discussion, check both the sitting header and spoken debate. If the agenda extraction is unavailable, open the linked minutes or PDF. An agenda entry establishes what the header lists. A header with only a `議事日程` reports scheduled business, including sittings that never convened (flagged in `agenda.unconvened_note` with the printed `〔会議を開くに至らなかった〕` note), so check the debate before saying an item was taken up. Verify legislative outcomes separately.
- Before attributing a remark, check the returned speaker and setting. A name or parliamentary group (会派) substring can match multiple source values. Use `page_matches` when present to spot ambiguity on the current page. A space in `speaker` or `meeting_name` searches for either part, so write one name without a space.
- Before stating the capacity someone spoke in, read `speaker_label`, the tag printed at the start of the speech, such as `政府参考人（小柳誠二君）`. `speaker_position` and `speaker_role` leave out 政府参考人 and current 国務大臣. To find those speeches, leave both filters out, add the role to `keywords` and confirm it in `speaker_label`.
- Before quoting, read the full speech and cite its official `speech_url`. For rows marked `ocr`, verify the wording against the source PDF when available. If you cannot verify it, identify the quotation as machine-read text.

## Core chain

Start with `jpparl_search_speeches` when you know what was said. Open the returned `speech_id` in `jpparl_get_meeting` to read forward from the hit. To recover a preceding question, open the sitting outline by `issue_id`, select an earlier order from that outline, and read in text mode from that order. Continue a meeting page by `issue_id` at `next_order`, preserving the reading mode. Search pages use `next_start` with the original filters and page size.

## Workflows

- **Trace a bill through sittings.** Search `jpparl_search_meetings` for the Japanese bill title. Search can open partway through the agenda at the first item containing every term. For the complete printed sequence, open the `issue_id` with `agenda_offset: 0` and follow `agenda.next_offset`. Compare the printed bill number and submitter where available to distinguish similarly named bills or amendments. Open the relevant sittings to read the debate.
- **Find a historical committee or name.** The standing committees in `jpparl_list_reference` are the current statutory list. Search sittings by date and house first to find the historical or special committee name printed in the minutes. Leave the house filter unset to search across houses. For joint sittings, use `両院`. Add `meeting_name: "国家基本政策委員会合同審査会"` for party leaders’ debates or `meeting_name: "両院協議会"` for conference committees. If results are sparse, try a legislator's hiragana reading, a variant Japanese term, or kanji numerals as printed. The `search_syntax` reference gives field-specific matching rules.
