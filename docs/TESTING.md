# Verification — 0.2.0 preview

Checked on 2026-12-04:

- TypeScript check and production build.
- 19 automated tests: Linear pagination and selective writes, conflict merges, uncertain draft reconciliation, atomic persistence, independent issue/layout/camera concurrency, retained form logic, minimap projection/drag math, and MCP tool/resource initialization.
- Browser user testing on an isolated local board: sample board, immediate new-draft details, edit then zoom/close/Refresh/reopen, save, search, hide and restore a card, minimap drag/zoom/Fit, and a 480px-wide layout.
- Installer smoke test in a temporary home: preserved unrelated catalog entries, backup, version and generated process command.
- Local plugin version 0.2.0 installed successfully. Updated loopback backend verified separately via health endpoint.

The sidebar was confirmed working by the user. The exact final global sidebar panel was not available to browser automation; local browser and MCP iframe checks do not establish complete host UI coverage. Real Linear Pull/Push remains untested without a connected account. Automated sync tests use fixtures, not a live workspace.

Known limits: unsaved forms survive in-app Refresh but not browser reload/close; views require Refresh to see each other's changes; layouts reject stale writes rather than merging them; writes to Linear have a read/write race window; embedded Connect assumes default port 8787.

## Dock integration follow-up

Overview is rendered by the tldraw Toolbar component in compact views, as a member of the same flex row as drawing tools and the style picker. Browser checks covered 360×640, 480×720, 640×560 and 1280×800. At 360px and 480px, measured tool, style and Overview bounds share identical top/bottom edges and 48px height. Checked collapsed default, upward popover, zoom, Fit, drag, Escape, outside dismissal and switching between Overview and Styles. Desktop retains its full tool row and expanded bottom-right map. Removed the hint overlapping compact popovers. Typecheck, build and all 19 tests pass. The host exposes no MCP App tab for direct inspection of the actual inline embed.
