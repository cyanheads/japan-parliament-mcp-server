/** @fileoverview Assertions for structured results and their lossless text rendering. */
import { expect } from 'vitest';

/** Collect the text a content-only MCP client receives. */
export function resultText(result: { content: readonly unknown[] }): string {
  return result.content
    .flatMap((block) =>
      typeof block === 'object' &&
      block !== null &&
      'text' in block &&
      typeof block.text === 'string'
        ? [block.text]
        : [],
    )
    .join('\n');
}

/** Read the source data block and assert both client surfaces carry the same result. */
export function expectSourceData(result: {
  content: readonly unknown[];
  isError?: boolean | undefined;
  structuredContent?: unknown;
}): void {
  expect(result.isError, resultText(result)).not.toBe(true);
  const block = /^(~{3,})json\n([\s\S]+?)\n\1$/m.exec(resultText(result));
  expect(block?.[2], 'Expected a fenced JSON source data block').toBeDefined();
  expect(JSON.parse(block?.[2] ?? '')).toEqual(result.structuredContent);
}
