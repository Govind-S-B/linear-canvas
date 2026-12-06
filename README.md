# Linear Canvas

A spatial issue board with light and dark themes built on tldraw. Arrange Linear-style cards freely, focus a cluster, and navigate with zoom, search and a minimap. Runs locally in your browser or as a Codex desktop MCP App with a sidebar entry.

**Early preview (0.3.0).** Manual Pull/Push, single user, no background synchronization. Live Pull/Push has been verified with an isolated test ticket in a connected workspace.

## Run

Node.js 22.12+ is required.

```sh
git clone https://github.com/Govind-S-B/linear-canvas.git
cd linear-canvas
npm ci
npm run build
npm start
```

Open http://127.0.0.1:8787. Try **Explore a sample board** without connecting Linear. Sample cards are never pushed. The server binds only to loopback; do not expose it through a public proxy.

## Install the desktop plugin

After installing dependencies and building:

```sh
npm run install:plugin
```

The installer generates a local compatibility plugin, preserves other personal marketplace entries, and invokes `codex plugin add`. If the app's CLI is not on PATH, set `CODEX_CLI` to its executable. Reload the app's plugin connection after installing/updating. Keep this source checkout in place: the generated plugin points to it. The `open_canvas` tool declares both global sidebar and thread entrypoints; visibility depends on host support.

This is a local plugin installation, not a hosted service or a public plugin-store listing. The MCP Apps bridge carries embedded UI actions to the local server. Fonts are bundled for both embedded and browser views.

## Connect and use

1. Open **Settings → Add workspace**, enter a personal API key on the local setup page, and verify it. Each verified workspace key stays in mode-600 `data/connections.json`, excluded from Git and app responses. Adding a workspace keeps previous connections. Alternatively run `python3 scripts/connect.py` with the server running.
2. Return to **Settings → Refresh connections**, select the teams to import, and save a default workspace/team for new issues. **Pull** loads selected teams into the same canvas; existing cards and positions are preserved even when a team is unchecked.
3. Drag cards to arrange them. Space + drag pans; zoom controls and the minimap navigate. Search focuses a card and restores it if hidden.
4. Single-click to select a card; double-click to open details. Edit status, priority, description or labels, then **Save to canvas**. **Push** opens a scrollable before/after review: uncheck issues to skip them, revert individual fields, or discard drafts. Confirming sends only checked issues and creates drafts in their chosen destination. Every issue retains its workspace ID; Push uses that workspace’s credential and never falls back to another connection. Saving on the canvas alone does not update Linear.

**Pull** also previews incoming changes before applying checked issues. Skipped issues remain untouched. Local edits are preserved and conflicting fields require resolution. Status color is confined to the status indicator; label chips stay neutral. Assignee is not shown.

Native Undo/Redo of saved issue edits updates both the card and the pending Push diff. Undo after a successful Push creates a local inverse edit; it never writes remotely until another reviewed Push. History lasts for the current canvas session. Native Delete of drafts is undoable with the same local identity. Draft creation and review-panel discard are not native history commands.

Unsaved issue forms survive closing details, selecting another card and the in-app Refresh button. They do not survive closing/reloading the browser page. Pull/Push are disabled until those forms are saved. A new issue opens its details immediately.

Delete queues a linked card for recoverable Linear trash. It stays visible with a pending-deletion label until a reviewed Push; Restore or native Undo cancels it. Draft Delete is local only and native Undo restores it. Completed remote deletions cannot be restored by native Undo. The eraser protects issue cards and groups containing them, while ordinary drawings retain native erase/delete behavior. Layout saves after a short debounce. Navigation uses the MIT tldraw v1 toolbar and a collapsible custom minimap. The map opens inward from the native dock on all four sides. Appearance and dock preferences follow the native menu and Settings, and persist in browser storage when available.

**Settings** manages import teams and the default destination. Add or replace API keys on the private local setup page. **Disconnect** removes a credential from `data/connections.json` while retaining cards, pending edits, and workspace labels; it does not revoke the key in Linear. Reconnect and choose import teams to resume synchronization. Routine success messages do not occupy canvas space; failures remain visible as dismissible alerts.

Multiple views share one server-owned board but do not live-broadcast changes. Camera changes do not invalidate issue edits. Independent field edits can merge; conflicting field changes require an explicit choice. Stale layout saves are rejected; Refresh loads the saved layout while retaining issue forms.

Full behavior and edge cases: [sync policy](docs/SYNC_POLICY.md).

## Code and data

- `src/App.tsx`: canvas, issue inspector, search and local edits.
- `src/LinearIssueShape.tsx`: custom tldraw issue-card primitive.
- `src/bridge.ts`: MCP Apps / browser transport.
- `server/store.ts`, `server/linear.ts`: persistence and explicit Linear synchronization.
- `server/mcp.ts`, `server/stdio.ts`: MCP tools, resource and local process integration.
- `plugin/manifest.json`, `scripts/install-plugin.mjs`: portable plugin template and installer.

Private state is in `data/board.json`; workspace credentials are in `data/connections.json`. An existing `.env` key is migrated on first startup when the connections file does not yet exist. Both are ignored by Git. Back up the data directory before upgrades. `BOARD_PATH` and `PORT` can override local defaults; embedded Connect currently uses default port 8787.

## Develop, version and publish

```sh
npm run typecheck
npm run build
npm test
```

GitHub Actions runs these checks on pushes and pull requests. `npm run dev` starts the server; rebuild after frontend changes and restart after server changes.

Use semantic versions and document changes in `CHANGELOG.md`. Keep package, lockfile, plugin and runtime versions aligned. Publish source through Git commits and tagged GitHub releases. This preview uses a prerelease GitHub release. Updating locally means pulling the chosen version, running `npm ci` and `npm run build`, restarting the server, then running `npm run install:plugin` again.

## Limits and license

Pull preserves dirty local fields. If Linear changed the same field, resolve the conflict before Push. Push rechecks the remote issue first, but Linear writes have no atomic conditional-update guard here: another client can still race between that read and write. Failed operations remain visible and local edits are retained. Large workspaces can take time to pull. Pull reviews confirmed upstream archives and trash. Clean cards leave active circulation only when their rows are applied; dirty cards require an explicit discard or recovery into a new unsynced draft. Done remains visible. Inaccessible or missing records are marked Unavailable and retained, because Linear may withhold trashed records and provides no public trash-list query. Pull cannot reliably detect upstream trash in that case. A later explicit active record can be reviewed to reactivate an archived/trashed card. Deletion is blocked when paginated child checks find unarchived children, to prevent Linear’s cascading delete. Deletion permission failures remain pending; check access in Settings and retry. No outgoing Archive action exists.

Automated tests use controlled Linear fixtures; they are not evidence of a real workspace write. See [testing notes](docs/TESTING.md).

Original project code and the pinned `@tldraw/tldraw@1.29.2` canvas are MIT licensed. Upstream copyright and license are retained in `licenses/tldraw-v1-MIT.txt`. No current commercial SDK or license-check patches are included.

Existing issue-only v5 snapshots migrate on opening, preserving IDs, positions and camera. Snapshots containing other v5 drawing types are rejected rather than silently losing drawings; keep a backup before migration. New v1 drawings and layouts persist in the legacy document format.

For this local iteration, connections use personal API keys (one per workspace), not OAuth. This is still a single-user local board, not a multi-user hosted service.
