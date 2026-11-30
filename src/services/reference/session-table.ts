/**
 * @fileoverview Parse the House of Representatives Diet session table.
 * @module services/reference/session-table
 */

import { serviceUnavailable } from '@cyanheads/mcp-ts-core/errors';
import { type DefaultTreeAdapterTypes, defaultTreeAdapter, parse } from 'parse5';

import { parseDietDate } from './diet-date.js';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const HEADINGS = ['国会回次', '召集日', '会期終了日', '会期', '当初会期', '延長'];

function children(node: Node): Node[] {
  return 'childNodes' in node ? node.childNodes : [];
}

function elements(nodes: Node[], tagName: string): Element[] {
  return nodes.filter(
    (node): node is Element => defaultTreeAdapter.isElementNode(node) && node.tagName === tagName,
  );
}

function* tables(node: Node): Generator<Element> {
  if (defaultTreeAdapter.isElementNode(node) && node.tagName === 'table') yield node;
  for (const child of children(node)) yield* tables(child);
}

function text(node: Node): string {
  if (defaultTreeAdapter.isTextNode(node)) return node.value;
  return children(node).map(text).join('');
}

function invalidTable() {
  return serviceUnavailable('The House of Representatives session table is invalid.', {
    reason: 'session_table_invalid',
    retryable: false,
  });
}

/** Session dates published by the House of Representatives. */
export interface DietSession {
  convened_on: string;
  dissolved: boolean;
  ended_on: string | null;
  session: number;
  type: string;
}

/** Decode the Shift_JIS page and validate every row before returning it. */
export function parseSessionTable(body: ArrayBuffer): DietSession[] {
  let html: string;
  try {
    html = new TextDecoder('shift_jis', { fatal: true }).decode(body);
  } catch {
    throw invalidTable();
  }

  const matchingTables: Element[][] = [];
  for (const table of tables(parse(html))) {
    const rows = children(table).flatMap((node) =>
      elements([node], 'tr').length ? elements([node], 'tr') : elements(children(node), 'tr'),
    );
    const header = rows[0];
    if (!header) continue;
    const headings = elements(children(header), 'th').map((cell) => text(cell).trim());
    if (
      headings.length === HEADINGS.length &&
      HEADINGS.every((heading, index) => heading === headings[index])
    ) {
      matchingTables.push(rows.slice(1));
    }
  }

  const [rows] = matchingTables;
  if (matchingTables.length !== 1 || !rows?.length) {
    if (/<(?:title|h1)(?:\s[^>]*)?>\s*(?:403\s+)?(?:access denied|forbidden)\b/i.test(html)) {
      throw serviceUnavailable('The House of Representatives denied access to the session table.', {
        reason: 'upstream_access_denied',
        retryable: false,
      });
    }
    throw invalidTable();
  }

  const seen = new Set<number>();
  const sessions = rows.map((row): DietSession => {
    const cells = elements(children(row), 'td');
    const [name, opened, closed] = cells.map((cell) => text(cell).trim());
    if (cells.length !== HEADINGS.length || name === undefined || !opened || closed === undefined) {
      throw invalidTable();
    }
    const label = /^第([0-9]+)回[ \u3000]*[（(]([^()（）]+)[）)]$/.exec(name);
    const session = Number(label?.[1]);
    const type = label?.[2];
    const convened_on = parseDietDate(opened);
    const dissolution = /^[（(](.+?)[ \u3000]*解散[）)]$/.exec(closed);
    const ended_on = closed === '' ? null : parseDietDate(dissolution?.[1] ?? closed);
    if (
      !Number.isSafeInteger(session) ||
      session < 1 ||
      seen.has(session) ||
      !type?.trim() ||
      !convened_on ||
      ended_on === undefined ||
      (ended_on !== null && ended_on < convened_on)
    ) {
      throw invalidTable();
    }
    seen.add(session);
    return { session, type, convened_on, ended_on, dissolved: dissolution !== null };
  });
  return sessions.sort((left, right) => right.session - left.session);
}
