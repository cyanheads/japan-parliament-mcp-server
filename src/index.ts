#!/usr/bin/env node
/**
 * @fileoverview japan-parliament-mcp-server MCP server entry point.
 * @module index
 */

import { createApp } from '@cyanheads/mcp-ts-core';

await createApp({
  name: 'japan-parliament-mcp-server',
  title: 'japan-parliament-mcp-server',
  description:
    'Search Japanese National Diet speeches and read meeting minutes since 1947 via MCP. STDIO or Streamable HTTP.',
  sessionMode: 'stateless',
});
