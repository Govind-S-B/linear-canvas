# Verification — 0.2.0 preview

Checked on 2026-12-04:

- TypeScript check and production build.
- 19 automated tests: Linear pagination and selective writes, conflict merges, uncertain draft reconciliation, atomic persistence, independent issue/layout/camera concurrency, retained form logic, minimap projection/drag math, and MCP tool/resource initialization.
- Browser user testing on an isolated local board: sample board, immediate new-draft details, edit then zoom/close/Refresh/reopen, save, search, hide and restore a card, minimap drag/zoom/Fit, and a 480px-wide layout.
- Installer smoke test in a temporary home: preserved unrelated catalog entries, backup, version and generated process command.
- Local plugin version 0.2.0 installed successfully. Updated loopback backend verified separately via health endpoint.

The sidebar was confirmed working by the user. The exact final global sidebar panel was not available to browser automation; local browser and MCP iframe checks do not establish complete host UI coverage. The original release used fixture-only sync checks; live follow-up verification is recorded below.

Known limits: unsaved forms survive in-app Refresh but not browser reload/close; views require Refresh to see each other's changes; layouts reject stale writes rather than merging them; writes to Linear have a read/write race window; embedded Connect assumes default port 8787.

## Dock integration follow-up

Overview is rendered by the tldraw Toolbar component in compact views, as a member of the same flex row as drawing tools and the style picker. Browser checks covered 360×640, 480×720, 640×560 and 1280×800. At 360px and 480px, measured tool, style and Overview bounds share identical top/bottom edges and 48px height. Checked collapsed default, upward popover, zoom, Fit, drag, Escape, outside dismissal and switching between Overview and Styles. Desktop retains its full tool row and expanded bottom-right map. Removed the hint overlapping compact popovers. Typecheck, build and all 19 tests pass. The host exposes no MCP App tab for direct inspection of the actual inline embed.

## Sync review and issue history — 2026-12-05

- All 37 automated tests, TypeScript check and production build pass. New coverage includes read-only preview, selective imports/writes, exact reviewed pull snapshots, stale tokens, remote changes after preview, label conflicts, undo/redo inverse edits, legacy label compatibility and metadata retention across restart.
- In-app browser connected to the local server: single-click selection, double-click details, status and label edits, native toolbar Undo/Redo and corresponding outgoing diffs verified. Undo after a successful push produced a pending inverse label change; Redo cleared it.
- Live Linear test ticket `[TEST] Canvas sync review QA`: created and selectively pushed; status and labels confirmed through the API. Revert removed a field from the review while preserving an unchecked unrelated issue. A remote Done change appeared in Pull, skipping retained In Progress, and applying updated the card to Done.
- The pre-existing GOV-16 priority edit remained local and unpushed throughout. No real issues were written. The Done test card is hidden locally, but remains in Linear: the connected key rejected archive with `Invalid scope: write required`.
- Embedded ChatGPT sidebar/inline surfaces were not retested in this pass. Native history is session-local; creation/discard is not covered by the issue-edit undo bridge.


## Reviewed lifecycle sync (2026-12-05)

Automated fixture coverage verifies reviewed/selected deletion, stale remote snapshots, parent checks at execution, permission and partial failures, explicit trashed-state retry after uncertain success, inactive persistence, skipped removals, archive conflict recovery, reviewed reactivation, and null lookup retention. Adapter fixtures verify direct lookup, exact missing-entity normalization, child pagination, and `permanentlyDelete:false`. Draft removal retains identity and saved geometry for Undo. Existing sync/edit/workspace tests remain applicable.

Live schema inspection was read-only. No real issue deletions were used for QA. Linear may withhold a trashed issue entirely: a null lookup or missing-entity response is Unavailable, never proof of deletion. Recoverable trash is confirmed only by an explicit remote flag or successful local deletion response. The child check and remote re-read cannot provide an atomic conditional mutation; a concurrent change in Linear can still race the final write.

Browser checks use a separate fixture server and data file. Exercise linked Delete/Undo/Redo, Push/Restore, draft Delete/Undo, selected upstream archive, dirty archive recovery, unavailable/permission errors, ordinary drawing deletion, and eraser protection. Native history is session-local; inactive records and geometry persist but the native Undo stack does not survive page reload.

### Codex plugin verification — 0.3.0

- 53 automated tests, TypeScript checking and production build pass. Native regression coverage includes locked selections, retained groups/bindings and dangling arrow handles.
- Isolated browser QA passed linked Delete/Undo/Redo/Restore, draft deletion and recovery, dirty archive recovery, permission-denied retry, successful deletion without Undo resurrection, grouped drawings, eraser protection, reload and unsaved-form retention. No live Linear mutations were made.
- An SDK AppBridge iframe harness passed inline (520×680) and expanded modal checks, switching display modes without losing state, and bounded size notifications. The installed 0.3.0 stdio process exposes the new actions and bundled resource.
- Actual Codex expanded panel renders the board, but its existing connection still uses the old action enum and rejects `preview`. Installing the update does not replace an already-running MCP process. Reload Codex and reopen the panel; final actual-host sync testing remains pending that reload. Harness results do not establish complete Codex host coverage.

### Actual Codex panel after reload

The refreshed expanded Codex MCP App successfully opened Push review (zero outgoing changes) and Pull review (zero incoming changes), with no old-schema validation error. Both were cancelled without applying sync. Minimap toggle opened and closed, Settings displayed the connected workspace and team, and closing dialogs returned to the working canvas. Actual inline interaction remains unobservable through the browser tool; its coverage remains the SDK iframe harness described above. No issue writes were made during this check.
