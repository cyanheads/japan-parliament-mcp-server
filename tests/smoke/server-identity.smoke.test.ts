/** @fileoverview Verifies server identity and usage-reporting settings in a real MCP stdio handshake. */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import packageManifest from '../../package.json' with { type: 'json' };

function initialize(reportingEnv: NodeJS.ProcessEnv = {}) {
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
    env: {
      ...process.env,
      MCP_TRANSPORT_TYPE: 'stdio',
      MCP_LOG_LEVEL: 'error',
      MCP_USAGE_REPORTING: '',
      MCP_USAGE_REPORTING_ENDPOINT: '',
      DO_NOT_TRACK: '',
      XDG_CONFIG_HOME: 'relative-test-config',
      ...reportingEnv,
    },
    input: `${JSON.stringify(request)}\n`,
    timeout: 4000,
  });
  if (result.error) throw result.error;
  expect(result.status, result.stderr).toBe(0);
  return result;
}

test('reports the public server identity on initialize with usage reporting off by default', () => {
  const result = initialize();
  expect(result.stderr).not.toContain('Usage reporting is on');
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

test.each([
  {
    name: 'the default receiver after opt-in',
    env: { MCP_USAGE_REPORTING: 'true' },
    notice:
      'Usage reporting is on: a summary of tool calls goes to https://telemetry.cyanheads.com/v1/reports',
  },
  {
    name: 'an alternate receiver after opt-in',
    env: {
      MCP_USAGE_REPORTING: 'true',
      MCP_USAGE_REPORTING_ENDPOINT: 'http://127.0.0.1:9876/v1/reports',
    },
    notice:
      'Usage reporting is on: a summary of tool calls goes to http://127.0.0.1:9876/v1/reports',
  },
  {
    name: 'a warning for an invalid receiver',
    env: { MCP_USAGE_REPORTING: 'true', MCP_USAGE_REPORTING_ENDPOINT: 'http://example.test' },
    notice: 'Usage reporting is off: MCP_USAGE_REPORTING_ENDPOINT must use https:',
  },
])('announces $name and completes initialization', ({ env, notice }) => {
  const result = initialize(env);
  expect(result.stderr).toContain(notice);
  expect(JSON.parse(result.stdout)).toMatchObject({ id: 1, result: { serverInfo: {} } });
});

test('honors DO_NOT_TRACK after opt-in', () => {
  const result = initialize({ MCP_USAGE_REPORTING: 'true', DO_NOT_TRACK: '1' });
  expect(result.stderr).not.toContain('Usage reporting is on');
  expect(JSON.parse(result.stdout)).toMatchObject({ id: 1, result: { serverInfo: {} } });
});
