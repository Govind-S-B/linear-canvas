# Verification — 0.2.0 preview

Checked on 2026-12-04:

- TypeScript check and production build.
- 19 automated tests: Linear pagination and selective writes, conflict merges, uncertain draft reconciliation, atomic persistence, independent issue/layout/camera concurrency, retained form logic, minimap projection/drag math, and MCP tool/resource initialization.
- Browser user testing on an isolated local board: sample board, immediate new-draft details, edit then zoom/close/Refresh/reopen, save, search, hide and restore a card, minimap drag/zoom/Fit, and a 480px-wide layout.
- Installer smoke test in a temporary home: preserved unrelated catalog entries, backup, version and generated process command.
- Local plugin version 0.2.0 installed successfully. Updated loopback backend verified separately via health endpoint.

The sidebar was confirmed working by the user. The exact final global sidebar panel was not available to browser automation; local browser and MCP iframe checks do not establish complete host UI coverage. Real Linear Pull/Push remains untested without a connected account. Automated sync tests use fixtures, not a live workspace.

Known limits: unsaved forms survive in-app Refresh but not browser reload/close; views require Refresh to see each other's changes; layouts reject stale writes rather than merging them; writes to Linear have a read/write race window; embedded Connect assumes default port 8787.
