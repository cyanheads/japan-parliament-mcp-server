/**
 * @fileoverview Verifies the advertised ID patterns and argument repairs over stdio.
 * @module tests/smoke/input-repair.smoke.test
 */

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { z } from '@cyanheads/mcp-ts-core';
import { expect, test } from 'vitest';

const entrypoint = fileURLToPath(new URL('../../src/index.ts', import.meta.url));
const stub = fileURLToPath(new URL('./ndl-fetch-stub.ts', import.meta.url));

test('advertises ID patterns without changing argument repair or typed validation', async () => {
  const server = spawn('bun', ['--preload', stub, entrypoint], {
    env: { ...process.env, MCP_TRANSPORT_TYPE: 'stdio', MCP_LOG_LEVEL: 'error' },
  });
  let stderr = '';
  server.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const replies = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
  const send = (message: object) => server.stdin.write(`${JSON.stringify(message)}\n`);
  const read = async (): Promise<unknown> => {
    const reply = await replies.next();
    if (reply.done) throw new Error(stderr || 'Server closed stdout before replying.');
    return JSON.parse(reply.value);
  };
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'input-repair-smoke', version: '1.0.0' },
      },
    });
    expect(await read(), stderr).toMatchObject({ id: 1, result: { capabilities: {} } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const {
      result: { tools },
    } = z
      .object({
        result: z.object({
          tools: z.array(
            z.object({
              name: z.string(),
              inputSchema: z.object({
                properties: z.record(z.string(), z.object({ pattern: z.string().optional() })),
              }),
            }),
          ),
        }),
      })
      .parse(await read());
    const issueId = '121905261X00120251101';
    for (const [name, field, valid] of [
      ['jpparl_get_meeting', 'issue_id', [issueId]],
      ['jpparl_search_speeches', 'issue_id', [issueId]],
      ['jpparl_get_meeting', 'speech_id', [`${issueId}_015`, `${issueId}_0015`]],
    ] as const) {
      const pattern = tools.find((tool) => tool.name === name)?.inputSchema.properties[field]
        ?.pattern;
      if (pattern === undefined) throw new Error(`Missing pattern on ${name}.${field}.`);
      const regex = new RegExp(pattern, 'u');
      for (const value of [
        '',
        '　\t',
        ...valid,
        ...valid.map((id) => ` \t${id.toLowerCase()}\n`),
      ]) {
        expect(regex.test(value), `${name}.${field}: ${JSON.stringify(value)}`).toBe(true);
      }
      expect(regex.test('x')).toBe(false);
    }

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'jpparl_search_speeches',
        arguments: {
          issueId: ` ${issueId.toLowerCase()} `,
          limit: '5',
          tool_call_description: 'Find budget remarks',
        },
      },
    });
    const response = await read();
    expect(response, stderr).toMatchObject({
      id: 3,
      result: { structuredContent: { total: 0, applied: { issue_id: issueId, limit: 5 } } },
    });
    expect(response, stderr).not.toHaveProperty('result.isError', true);
    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'jpparl_get_meeting', arguments: { speechId: `${issueId}_15` } },
    });
    expect(await read(), stderr).toMatchObject({
      id: 4,
      result: {
        isError: true,
        content: [{ type: 'text', text: expect.stringContaining('invalid_identifier') }],
        structuredContent: { error: { data: { reason: 'invalid_identifier' } } },
      },
    });
  } finally {
    server.stdin.end();
    await once(server, 'exit');
  }
}, 10_000);
