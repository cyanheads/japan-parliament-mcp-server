/** @fileoverview Verifies the server identity in a real MCP stdio handshake. */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import packageManifest from '../../package.json' with { type: 'json' };

test('reports the public server identity on initialize', () => {
  const entrypoint = fileURLToPath(new URL('../../src/index.ts', import.meta.url));
  const request = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'server-identity-smoke', version: '1.0.0' },
    },
  };
  const result = spawnSync('bun', [entrypoint], {
    encoding: 'utf8',
    env: { ...process.env, MCP_TRANSPORT_TYPE: 'stdio', MCP_LOG_LEVEL: 'error' },
    input: `${JSON.stringify(request)}\n`,
    timeout: 4000,
  });
  if (result.error) throw result.error;

  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    id: 1,
    result: {
      serverInfo: {
        name: 'japan-parliament-mcp-server',
        title: 'japan-parliament-mcp-server',
        version: packageManifest.version,
        description: packageManifest.description,
      },
      instructions: expect.stringMatching(
        /May 1947.*next_start.*next_order.*official source links/,
      ),
    },
  });
});
