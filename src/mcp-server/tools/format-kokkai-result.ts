/** @fileoverview Lossless text representation of source records, with navigable official links. */
import { markdownLink } from '@cyanheads/mcp-ts-core/utils';

/** JSON preserves the minutes' CRLF, indentation, null fields, and empty publication text. */
export function formatKokkaiResult(result: object) {
  const urls = new Set<string>();
  const json = JSON.stringify(
    result,
    (field, value: unknown) => {
      if (
        (field === 'url' || field.endsWith('_url')) &&
        typeof value === 'string' &&
        /^https?:\/\//u.test(value)
      ) {
        urls.add(value);
      }
      return value;
    },
    2,
  );
  let length = 3;
  for (const match of json.matchAll(/~{3,}/g)) length = Math.max(length, match[0].length + 1);
  const fence = '~'.repeat(length);
  const text = [
    `Source data\n\n${fence}json\n${json}\n${fence}`,
    ...Array.from(urls, (url) => markdownLink(url, url)),
  ].join('\n\n');
  return [{ type: 'text' as const, text }];
}
