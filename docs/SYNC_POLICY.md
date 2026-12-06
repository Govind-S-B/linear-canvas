# Sync policy

Applies to Linear Canvas 0.3.0. This records the agreed product behavior and current implementation limits. Browser, Codex inline and expanded views use the same server-owned board and sync rules.

## Core rule

The canvas is a spatial view of Linear with explicit, manual synchronization. Editing and arranging cards is local until Push. Pull reads Linear; it never writes to Linear. There is no background sync.

The UI opens a review before Pull or Push. Only checked rows are applied. Skipping a row leaves that issue unchanged. Card position, drawings, camera, dock position and appearance are canvas-only.

## Connections and scope

- Each connection belongs to one Linear workspace. Personal API keys are connected separately for each workspace.
- Settings chooses teams to import and a default workspace/team for new issues. Every Linear issue must belong to a team.
- One canvas can contain issues from multiple workspaces and teams. Every linked card retains its workspace identity; Push uses that workspace's credential and never substitutes another key.
- Unchecking an import team does not remove its existing cards. Disconnecting a workspace retains its cards and pending edits, but prevents writes through that connection. Disconnect does not revoke the key in Linear.

## Pull: Linear → canvas

1. Read issues in the selected import scope and refresh team/status/label metadata.
2. Show new issues, field changes and confirmed lifecycle changes in a review.
3. Apply only checked rows using the reviewed snapshot. Preserve existing card positions; place new imports near the cursor when it is in the canvas, otherwise in the viewport center.

Pull can discover new issues; it does not silently import them before confirmation. Existing linked cards missing from a workspace's list are checked individually when that workspace is included in the pull.

Local edited fields are preserved. If both sides changed the same field differently, mark a conflict and require an explicit local/remote choice before Push. Unrelated changes can merge.

## Push: canvas → Linear

1. Show saved local changes, new drafts and pending deletions in a scrollable review.
2. Allow issues to be unchecked, individual edited fields to be reverted, and pending deletion to be restored/cancelled.
3. Confirm only the selected operations. Re-read each remote issue before writing; if it differs from the reviewed snapshot, reject that operation and request a fresh review.

Push creates selected drafts in their chosen workspace/team and updates changed fields on linked issues. Synced fields are title, description, status, priority and labels. Assignee is not part of the editing flow. Sample cards are never pushed.

Save to canvas does not write to Linear. Unsaved active issue forms must be saved before opening sync review. New drafts and saved changes are indicated as unsynced.

## Delete, archive and Done

| Action or observed state | Local behavior | Remote behavior |
| --- | --- | --- |
| Delete a linked card | Keep it visible as Pending deletion; Restore or native Undo cancels it | No write until its deletion is selected and confirmed in Push |
| Confirm pending deletion in Push | Remove the card from active circulation after success | Move issue to recoverable Linear trash; never permanently delete |
| Delete an unpushed draft | Remove locally; native Undo restores the same draft | No remote call |
| Pull confirms upstream trash | Review removal, then remove the card when applied | No remote write |
| Pull confirms upstream archive | Review removal, then remove the card when applied | No remote write |
| Set status to Done | Keep the card visible as Done | Push changes status only; no archive operation or archive permission needed |
| Remote record is missing/inaccessible | Review and retain it as Unavailable | Never infer deletion from absence |

Delete means a queued upstream deletion, not merely hiding an issue from focus. Linear trash is recoverable through Linear's recovery flow, normally for 30 days. Native Undo cannot restore an already-completed remote deletion.

Archive preserves an issue in Linear outside active circulation. This version supports incoming archives only: there is no outgoing Archive control. Restore archived/trashed issues in Linear; when a later Pull discovers an explicit active record, its restoration can be reviewed and applied. There is no guaranteed trash feed or automatic polling of inactive records.

Linear deletion can cascade to unarchived sub-issues. The app checks children, including pagination, and blocks parent deletion if any unarchived children exist. Handle those cases in Linear; the app must not silently cascade.

## Upstream removal with local edits

A confirmed archive/trash must not silently destroy unsynced work. Before applying that row, choose:

- **Discard local edits:** accept the remote lifecycle state and remove the active card.
- **Recover as a new draft:** preserve the local issue content in a new unsynced draft with a new identity, then retire the original card. Creating a new Linear issue still requires a later reviewed Push.

Skipping the row retains the original card and edits. Push must not update an issue that is already archived or trashed; Pull and resolve it first.

## Undo and persistence

Native Undo/Redo of saved issue edits changes the pending Push diff as well as the card. Undo after a successful update creates a local inverse edit; another reviewed Push is required to send it.

Native Delete/Undo supports linked pending deletions and local draft deletion. Completed remote deletion is not undone remotely or silently resurrected locally. Ordinary drawings retain native deletion behavior; eraser protects issue cards and groups containing them.

Native history lasts only for the current canvas session. Inactive records and saved geometry persist, but the Undo stack does not survive reload. Draft creation and review-panel discard are not native history commands.

Unsaved forms survive closing details and in-app Refresh, including a draft's Delete/Undo within the session. They do not survive closing/reloading the page. Multiple open views share saved state but need Refresh to see each other's changes.

## Errors, permissions and review validity

- Insufficient access does not discard local work or count as success. Failed deletions remain pending; failed edits remain unsynced. Check the workspace connection/key permissions in Settings and retry with a new review.
- Missing access and deletion are distinct. Linear can withhold trashed records, and its public API provides no reliable trash-list feed. Only an explicit lifecycle flag or a successful local deletion response establishes deletion. Otherwise retain the ticket as Unavailable.
- A batch may partly succeed. Successful rows are saved; failed rows remain pending with per-issue errors. Do not roll back successful remote writes because another row failed.
- A lost response does not prove failure. Retry reconciles a previously created issue by identity, or recognizes an explicit trashed flag, before repeating the operation. If the record is withheld, retain the uncertainty.
- Reviews are tied to board revision and direction, expire after ten minutes, and are consumed on application. After a stale review, failed attempt or relevant board change, open a fresh review.
- Reviewed Pull applies the captured snapshot; it does not imply the remote remained unchanged afterwards. Push rechecks remote state, but there is still a read/write race because Linear writes here have no atomic conditional-update guard.

## API boundary and verification

The UI always uses reviews. The server also supports legacy direct Pull and ordinary create/update Push calls; review is therefore not a universal server-side gate for those operations. Remote deletion always requires a valid reviewed, selected row. This is a local single-user application, not a public multi-user API.

Implementation: `server/store.ts`, `server/linear.ts`, `server/schema.ts`, `src/SyncReview.tsx`, `src/legacyCanvas.tsx` and `src/nativeLifecycle.ts`. Regression coverage includes `tests/lifecycle.test.ts`, `tests/nativeLifecycle.test.ts`, `tests/mcp.test.ts` and the existing sync/review tests. See [verification notes](TESTING.md) for what was tested and host-specific limitations.
