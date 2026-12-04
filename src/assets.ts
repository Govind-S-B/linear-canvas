/// <reference types="vite/client" />
import { getAssetUrls } from "@tldraw/assets/selfHosted";
import { getAssetUrlsByImport } from "@tldraw/assets/imports.vite";
export const assetUrls = getAssetUrlsByImport();
// Individual base64 SVG masks avoid fragment-only sprite URLs failing in embedded data URIs.
const icons = import.meta.glob(
  "../node_modules/@tldraw/assets/icons/icon/*.svg",
  { query: "?raw", import: "default", eager: true },
);
for (const [path, svg] of Object.entries(icons)) {
  const name = path.split("/").pop()!.replace(".svg", "");
  if (name === "0_merged") continue;
  assetUrls.icons[name as keyof typeof assetUrls.icons] =
    "data:image/svg+xml;base64," + btoa(String(svg));
}

// The MCP sandbox disallows data: fonts. Declare and use the versioned asset CDN.
if (window.parent !== window) {
  assetUrls.fonts = getAssetUrls({ baseUrl: "https://cdn.tldraw.com/5.7.0" }).fonts;
}
