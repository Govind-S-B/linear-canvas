import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { inputSchema } from "./schema.js";
export function createMcp(run: (action: string, input: any) => Promise<any>) {
  const server = new McpServer({ name: "linear-canvas", version: "0.3.0" });
  const uri = "ui://linear-canvas/app.html";
  registerAppResource(server, "Linear canvas", uri, {}, async () => ({
    contents: [
      {
        uri,
        mimeType: RESOURCE_MIME_TYPE,
        text: await readFile(
          new URL("../dist/index.html", import.meta.url),
          "utf8",
        ),
        _meta: {
          ui: {
            prefersBorder: false,
            csp: {
              resourceDomains: ["https://cdn.tldraw.com", "blob:"],
              connectDomains: ["https://cdn.tldraw.com"],
            },
          },
        },
      },
    ],
  }));
  registerAppTool(
    server,
    "open_canvas",
    {
      title: "Linear Canvas",
      description: "Open the shared saved Linear issue canvas. Read-only.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri: uri },
        "openai/ui": { entrypoints: [{ type: "global" }, { type: "thread" }] },
      },
    },
    async () => ({
      content: [{ type: "text", text: "Opened saved canvas." }],
      structuredContent: await run("get", {}),
    }),
  );
  registerAppTool(
    server,
    "canvas_action",
    {
      description:
        "Operate the shared canvas. Pull reads Linear. Push creates/updates edited issues and moves selected reviewed pending deletions to recoverable Linear trash. Remove queues linked deletion; restore cancels it. Archive is incoming only. Remote deletion requires a valid review token. Use current board revision. Layout is canvas-only.",
      inputSchema: inputSchema.shape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
      },
      _meta: { ui: { resourceUri: uri, visibility: ["app"] } },
    },
    async (input: any) => {
      try {
        return {
          content: [{ type: "text", text: "Canvas updated." }],
          structuredContent: await run(input.action, input),
        };
      } catch (e) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: e instanceof Error ? e.message : "Operation failed",
            },
          ],
        };
      }
    },
  );
  return server;
}
