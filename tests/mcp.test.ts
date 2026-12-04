import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createMcp } from "../server/mcp.js";
test("MCP initializes, lists app tools, reads bundled UI and invokes safe board read", async () => {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const server = createMcp(async () => ({
    revision: 0,
    issues: [],
    snapshot: null,
    teams: [],
    connected: false,
  }));
  const client = new Client({ name: "fixture-client", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tools = await client.listTools();
    const open = tools.tools.find((t) => t.name === "open_canvas")!;
    assert.equal(open.title, "Linear Canvas");
    assert.deepEqual((open._meta?.["openai/ui"] as any).entrypoints, [
      { type: "global" }, { type: "thread" },
    ]);
    const result = await client.callTool({
      name: "open_canvas",
      arguments: {},
    });
    assert.equal((result.structuredContent as any)?.revision, 0);
    const resource = await client.readResource({
      uri: "ui://linear-canvas/app.html",
    });
    assert.match(String((resource.contents[0] as any).text), /Linear Canvas/);
    assert.equal(resource.contents[0].mimeType, "text/html;profile=mcp-app");
    const csp = (resource.contents[0]._meta as any).ui.csp;
    assert.deepEqual(csp.resourceDomains, ["https://cdn.tldraw.com", "blob:"]);
    assert.deepEqual(csp.connectDomains, ["https://cdn.tldraw.com"]);
    const invalid = await client.callTool({
      name: "canvas_action",
      arguments: { action: "delete_linear_issue" },
    });
    assert.equal(invalid.isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});
