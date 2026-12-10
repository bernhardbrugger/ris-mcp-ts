/**
 * The `RIS_WIDGETS` switch: with the widgets off the server registers no widget
 * resources, no `_meta.ui` on any tool and no `ris_dokument_abschnitt`, and
 * every remaining tool still answers through the normal path.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RIS_TOOL_NAMES, registerRisTools, type RisToolOptions } from '../library.js';
import { WIDGETS_ENV, stripWidgetMeta, widgetsEnabledFromEnv } from '../widgets.js';

async function connect(
  options: RisToolOptions = {},
): Promise<{ client: Client; server: McpServer }> {
  const server = new McpServer({ name: 'test', version: '0.0.0' });
  registerRisTools(server, options);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client, server };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('widgetsEnabledFromEnv', () => {
  it('is on when the variable is unset', () => {
    expect(widgetsEnabledFromEnv({})).toBe(true);
  });

  it.each(['off', 'OFF', ' false ', '0', 'no'])('is off for %j', (value) => {
    expect(widgetsEnabledFromEnv({ [WIDGETS_ENV]: value })).toBe(false);
  });

  it.each(['on', 'true', '1', ''])('stays on for %j', (value) => {
    expect(widgetsEnabledFromEnv({ [WIDGETS_ENV]: value })).toBe(true);
  });
});

describe('stripWidgetMeta', () => {
  it('drops ui, the legacy flat key and openai/* keys', () => {
    expect(
      stripWidgetMeta({
        ui: { resourceUri: 'ui://x' },
        'ui/resourceUri': 'ui://x',
        'openai/widgetAccessible': true,
      }),
    ).toBeUndefined();
  });

  it('keeps unrelated keys', () => {
    expect(stripWidgetMeta({ ui: {}, other: 1 })).toEqual({ other: 1 });
  });

  it('passes undefined through', () => {
    expect(stripWidgetMeta(undefined)).toBeUndefined();
  });
});

describe('registerRisTools with widgets off', () => {
  it('registers 12 tools without ris_dokument_abschnitt and without widget metadata', async () => {
    const { client } = await connect({ widgets: false });
    const { tools } = await client.listTools();
    const expected = RIS_TOOL_NAMES.filter((name) => name !== 'ris_dokument_abschnitt');
    expect(tools.map((t) => t.name).sort()).toEqual([...expected].sort());
    for (const tool of tools) {
      const meta = tool._meta ?? {};
      expect(meta, tool.name).not.toHaveProperty('ui');
      expect(meta, tool.name).not.toHaveProperty('ui/resourceUri');
      expect(
        Object.keys(meta).some((k) => k.startsWith('openai/')),
        tool.name,
      ).toBe(false);
    }
  });

  it('declares no resources capability and lists no widget resources', async () => {
    const { client } = await connect({ widgets: false });
    expect(client.getServerCapabilities()?.resources).toBeUndefined();
  });

  it('reads the switch from RIS_WIDGETS when the option is not given', async () => {
    vi.stubEnv(WIDGETS_ENV, 'off');
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).not.toContain('ris_dokument_abschnitt');
  });

  it('an explicit option wins over the environment', async () => {
    vi.stubEnv(WIDGETS_ENV, 'off');
    const { client } = await connect({ widgets: true });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('ris_dokument_abschnitt');
    const { resources } = await client.listResources();
    expect(resources.length).toBe(2);
  });
});

describe('registerRisTools with widgets on (default)', () => {
  it('keeps all 13 tools and the widget metadata', async () => {
    const { client } = await connect({ widgets: true });
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(13);
    const judikatur = tools.find((t) => t.name === 'ris_judikatur');
    expect(judikatur?._meta).toHaveProperty('ui');
  });
});
