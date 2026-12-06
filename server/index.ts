import express from "express";
import { Connections } from "./connections.js";
import { Linear } from "./linear.js";
import { connectionPage } from "./connection.js";
import { resolve, dirname } from "node:path";
import { Store } from "./store.js";
import { createMcp } from "./mcp.js";
import { inputSchema } from "./schema.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
try {
  process.loadEnvFile(new URL("../.env", import.meta.url));
} catch (e: any) {
  if (e.code !== "ENOENT") throw e;
}
const port = Number(process.env.PORT || 8787);
const app = express();
const boardPath = resolve(process.env.BOARD_PATH || "data/board.json");
const connections = await new Connections(resolve(dirname(boardPath), "connections.json")).init(process.env.LINEAR_API_KEY);
const store = await new Store(boardPath, new Linear(""), id=>connections.remove(id)).init();
for (const { workspace, teams } of connections.list()) await store.register(workspace, teams, connections.client(workspace.id));
app.use((req, res, next) => {
  if (
    !["127.0.0.1", "localhost", "[::1]"].some(
      (host) => req.headers.host === `${host}:${port}`,
    )
  ) {
    res.status(403).send("Invalid host");
    return;
  }
  const origin = req.headers.origin;
  if (
    origin &&
    !["http://localhost:" + port, "http://127.0.0.1:" + port].includes(origin)
  ) {
    res.status(403).send("Invalid origin");
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "8mb" }));
app.get("/health", (_req, res) =>
  res.json({ service: "linear-canvas", version: "0.3.0" }),
);
app.get("/connect", (_req, res) => res.type("html").send(connectionPage));
app.post("/api/connect", async (req, res) => {
  const key = req.body?.key;
  if (typeof key !== "string" || !/^[-A-Za-z0-9_]{16,}$/.test(key)) {
    res.status(400).json({ error: "Enter a valid Linear API key." });
    return;
  }
  try {
    const { workspace, teams } = await connections.add(key);
    await store.register(workspace, teams, connections.client(workspace.id));
    res.json({ ok: true, workspace: workspace.name });
  } catch {
    res.status(400).json({
      error:
        "Could not verify this key with Linear. Check access and try again. Existing connections are retained.",
    });
  }
});
app.post("/api/action", async (req, res) => {
  try {
    const input = inputSchema.parse(req.body);
    res.json(await store.run(input.action, input));
  } catch (e) {
    res
      .status(400)
      .json({ error: e instanceof Error ? e.message : "Operation failed" });
  }
});
app.post("/mcp", async (req, res) => {
  const server = createMcp((action, input) => store.run(action, input));
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.use(express.static(resolve("dist")));
app
  .listen(port, "127.0.0.1", () =>
    console.log(`Linear Canvas ready at http://127.0.0.1:${port}`),
  )
  .on("error", (error) => {
    if ((error as any).code === "EADDRINUSE") process.exit(0);
    throw error;
  });
