import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcp } from "./mcp.js";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const expectedVersion = "0.2.0";
const base = `http://127.0.0.1:${process.env.PORT || 8787}`;
async function healthy() {
  try {
    const r = await fetch(base + "/health", {
      signal: AbortSignal.timeout(1000),
    });
    const health = await r.json();
    if (health.service !== "linear-canvas") throw new Error("Port is occupied by another service.");
    if (health.version !== expectedVersion) throw new Error(`Linear Canvas backend ${health.version} is still running; expected ${expectedVersion}. Stop the old local server, run npm start from the updated checkout, then reload the plugin connection.`);
    return true;
  } catch (error) {
    if (error instanceof Error && (error.message.includes("still running") || error.message.includes("occupied"))) throw error;
    return false;
  }
}
if (!(await healthy())) {
  const child = spawn(
    process.execPath,
    [
      "--import",
      fileURLToPath(
        new URL("../node_modules/tsx/dist/loader.mjs", import.meta.url),
      ),
      fileURLToPath(new URL("./index.ts", import.meta.url)),
    ],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      detached: true,
      stdio: "ignore",
      env: process.env,
    },
  );
  child.unref();
  for (let attempt = 0; attempt < 40 && !(await healthy()); attempt++)
    await new Promise((r) => setTimeout(r, 200));
  if (!(await healthy()))
    throw new Error(
      "Canvas server could not start. Check port 8787 and npm start locally.",
    );
}
const server = createMcp(async (action, input) => {
  const response = await fetch(
    `http://127.0.0.1:${process.env.PORT || 8787}/api/action`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, action }),
    },
  );
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Canvas server unavailable");
  return body;
});
await server.connect(new StdioServerTransport());
