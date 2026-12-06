# Changelog

## 0.3.0 — 2026-12-05 (preview)

- Linked Delete now queues recoverable trash for a selected, revision-bound Push review; Restore and native Undo cancel pending deletion.
- Incoming archive/trash reviews protect dirty edits with explicit discard or recovery as a new draft; missing records remain Unavailable.
- Parent deletion checks every page of children and blocks cascading deletion; partial failures remain pending.
- Inactive tombstones and saved positions survive reload; completed remote deletion is never reversed by native Undo.

- Reviewed Pull/Push with selected issues, field diffs, local field reverts and stale-review protection.
- Editable labels, status-only color, and no assignee UI.
- Single-click selection and double-click issue details.
- Native Undo/Redo of saved issue edits stays synchronized with pending Push changes.
- MIT tldraw v1 canvas with a dock-aware custom minimap and light/dark controls.

## 0.2.0 — 2026-12-04 (preview)

- Local Codex plugin installer and global/thread canvas entrypoints.
- Linear-style custom tldraw cards, light mode, explicit Pull and Push.
- Stable, aspect-preserving minimap with drag, keyboard, zoom and Fit controls.
- Separate camera, layout and issue concurrency; field-level edit conflict handling.
- Retained unsaved issue forms across selection changes and in-app Refresh.
- New draft focus, hidden-card restoration through search, visible action errors.
- Embedded font CSP and sizing repairs.
- Public source, automated CI and reproducible installation instructions.

This remains an early preview; see docs/TESTING.md for current verification.
