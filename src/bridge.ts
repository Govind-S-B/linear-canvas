import { App } from "@modelcontextprotocol/ext-apps";
import { hostSizing } from "./hostSizing";
import type { Board, Review } from "./types";
let bridge: App | undefined;
let ready: Promise<void> | undefined;
export async function action(
  action: string,
  input: object = {},
): Promise<
  Board & { review?:Review; results?: { id: string; ok: boolean; message?: string }[] }
> {
  if (window.parent !== window) {
    if (!bridge) {
      bridge = new App({ name: "Linear Canvas", version: "0.2.0" }, {}, { autoResize: false });
      const size = hostSizing(
        (mode) => { document.documentElement.dataset.displayMode = mode; },
        () => { void bridge!.sendSizeChanged({ height: 680 }).catch(() => {}); },
      );
      bridge.onhostcontextchanged = (context) => size(context.displayMode ?? bridge!.getHostContext()?.displayMode);
      ready = bridge.connect().then(() => size(bridge!.getHostContext()?.displayMode));
    }
    await ready;
    const result = await bridge!.callServerTool({
      name: "canvas_action",
      arguments: { action, ...input },
    });
    if (result.isError)
      throw new Error((result.content?.[0] as any)?.text || "Operation failed");
    return result.structuredContent as any;
  }
  const response = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...input }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Operation failed");
  return body;
}
export async function expand() {
  if (bridge) {
    await bridge.requestDisplayMode({ mode: "fullscreen" });
  } else if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen();
  } else await document.exitFullscreen();
}

export async function connectLinear() {
  const path = "/connect?theme=" + (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const url = "http://127.0.0.1:8787" + path;
  if (bridge) await bridge.openLink({ url });
  else window.open(path, "_blank", "noopener");
}
