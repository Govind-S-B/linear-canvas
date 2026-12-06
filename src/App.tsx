import { ConnectionsPanel } from "./ConnectionsPanel";
import { useEffect, useRef, useState } from "react";
import {
  Tldraw,
  createShapeId,
  getSnapshot,
  loadSnapshot,
  useValue,
  type Editor,
} from "./legacyCanvas";
import {
  type LinearIssueShape,
} from "./LinearIssueShape";
import { nextCardPosition } from "./layout";
import { action, connectLinear } from "./bridge";
import {
  dirty,
  destinationLabel,
  changeDraft,
  draftConflicts,
  type EditKey,
  type IssueDraft,
  type Board,
  type Issue,
} from "./types";

export default function App() {
  const [board, setBoard] = useState<Board>();
  const current = useRef<Board | undefined>(undefined);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, IssueDraft>>({});
  const unsaved = Object.keys(drafts).length > 0;
  function setDraft(id: string, draft?: IssueDraft) {
    setDrafts((previous) => {
      const next = { ...previous };
      if (draft) next[id] = draft;
      else delete next[id];
      return next;
    });
  }
  const layoutVersion = useRef(0);
  const persistGenerated = useRef(false);
  const canvasPointer = useRef<{ x: number; y: number } | null>(null);
  const pullOrigin = useRef<{ x: number; y: number } | null>(null);
  const focusAfter = useRef<string | undefined>(undefined);
  const cameraTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastCamera = useRef("");
  const [query, setQuery] = useState("");
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [newTeam, setNewTeam] = useState("");
  const team = newTeam || board?.defaultTeamId || "";
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const applying = useRef(false);
  const known = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  function accept(next: Board) {
    current.current = next;
    setBoard(next);
  }
  useEffect(() => {
    action("get")
      .then(accept)
      .catch((e) => setError(e.message));
  }, []);
  function run(name: string, input: object = {}): Promise<void> {
    if ((name === "pull" || name === "push") && unsaved) {
      setError("Save your issue edits to the canvas before Pull or Push.");
      return Promise.reject(new Error("Unsaved issue edits"));
    }
    const pointer = canvasPointer.current;
    const viewport = editor?.getViewportScreenBounds();
    const origin = name === "pull" && editor
      ? pointer && viewport?.containsPoint(pointer)
        ? editor.screenToPage(pointer)
        : editor.getViewportPageBounds().center
      : null;
    const foreground = !["layout", "camera"].includes(name);
    if (foreground) setBusy(true);
    const task = queue.current.then(async () => {
      if (foreground) setError("");
      try {
        const before = current.current;
        const next = await action(name, {
          revision: current.current?.revision,
          ...(name === "layout"
            ? { layoutRevision: layoutVersion.current }
            : {}),
          ...input,
        });
        if (name === "layout") layoutVersion.current = next.layoutRevision ?? 0;
        if (["sample", "pull", "draft"].includes(name))
          persistGenerated.current = true;
        if (name === "draft")
          focusAfter.current = next.issues.find(
            (i) => !before?.issues.some((old) => old.id === i.id),
          )?.id;
        if (name === "pull") pullOrigin.current = origin;
        // Camera/layout acknowledgements do not change issue data. Avoid rebuilding
        // every card after each navigation gesture, especially across the app bridge.
        if (!foreground && next.revision === current.current?.revision) {
          current.current = next;
        } else {
          accept(next);
        }
        if (next.results)
          setNotice(
            next.results
              .map(
                (r) =>
                  `${current.current?.issues.find((i) => i.id === r.id)?.identifier || "Issue"}: ${r.ok ? "saved" : r.message}`,
              )
              .join(" · "),
          );
        else if (name === "pull")
          setNotice("Pulled Linear issues. Existing positions preserved.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Operation failed");
        if (name === "edit") {
          try {
            accept(await action("get"));
          } catch {}
        }
        throw e;
      }
    });
    queue.current = task.catch(() => {});
    return task.finally(() => {
      if (foreground) setBusy(false);
    });
  }
  function saveLayout() {
    if (!editor || applying.current) return;
    const snapshot = {
      document: getSnapshot(editor.store).document,
      camera: editor.getCamera(),
      knownIds: [...known.current],
    };
    void run("layout", { snapshot }).catch(() => {});
  }
  useEffect(() => {
    if (!editor || !board) return;
    applying.current = true;
    let changed = false;
    let newCardIndex = 0;
    try {
      const validIds = new Set(board.issues.map((issue) => createShapeId(issue.id)));
      editor.deleteShapes(editor.getCurrentPageShapes().filter((shape) =>
        shape.type === "linear-issue" && !validIds.has(shape.id)).map((shape) => shape.id));
      for (const [n, i] of board.issues.entries()) {
        const id = createShapeId(i.id);
        const existing = editor.getShape<LinearIssueShape>(id);
        const props = {
          identifier: i.identifier,
          title: i.title,
          status: i.status,
          priority: i.priority,
          labels: [(board.teams.length > 1 ? destinationLabel(board, i.teamId) : ""), ...i.labels].filter(Boolean).join(" · "),
          assignee: i.assignee,
          dirty: dirty(i),
          conflict: !!i.conflicts.length,
          sample: !!i.sample,
        };
        if (existing) {
          if (
            Object.entries(props).some(
              ([key, value]) => (existing.props as any)[key] !== value,
            )
          ) {
            changed = true;
            editor.updateShape<LinearIssueShape>({
              id,
              type: "linear-issue",
              props,
            });
          }
        } else if (!known.current.has(i.id)) {
          const center = pullOrigin.current ?? editor.getViewportPageBounds().center;
          const positions = [
            [-430, -210],
            [-60, -290],
            [280, -120],
            [-350, 80],
            [20, 50],
            [345, 170],
          ];
          const p = positions[n % 6];
          const occupied = editor
            .getCurrentPageShapes()
            .map((s) => editor.getShapePageBounds(s))
            .filter((b): b is NonNullable<typeof b> => !!b);
          const position = i.sample
            ? { x: center.x + p[0], y: center.y + p[1] }
            : nextCardPosition(center, occupied, newCardIndex++);
          editor.createShape<LinearIssueShape>({
            id,
            type: "linear-issue",
            ...position,
            props,
          });
          known.current.add(i.id);
          changed = true;
        }
      }
    } finally {
      applying.current = false;
    }
    if (focusAfter.current) {
      const id = focusAfter.current;
      focusAfter.current = undefined;
      focus(id);
    }
    pullOrigin.current = null;
    const shouldPersist = persistGenerated.current && (changed || !(board.snapshot as any)?.document?.legacy);
    persistGenerated.current = false;
    if (shouldPersist) saveLayout();
  }, [editor, board?.issues]);
  useEffect(() => {
    if (!editor) return;
    const unsubscribe = editor.store.listen(
      () => {
        if (applying.current) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(saveLayout, 450);
      },
      { source: "user", scope: "document" },
    );
    const cameraUnsubscribe = editor.store.listen(
      () => {
        if (applying.current) return;
        const camera = editor.getCamera();
        const serialized = JSON.stringify(camera);
        if (serialized === lastCamera.current) return;
        lastCamera.current = serialized;
        clearTimeout(cameraTimer.current);
        cameraTimer.current = setTimeout(
          () =>
            void run("camera", {
              camera: { x: camera.x, y: camera.y, z: camera.z },
            }).catch(() => {}),
          450,
        );
      },
      { source: "user", scope: "session" },
    );
    return () => {
      unsubscribe();
      cameraUnsubscribe();
      clearTimeout(timer.current);
      clearTimeout(cameraTimer.current);
    };
  }, [editor]);
  function mount(e: Editor) {
    applying.current = true;
    e.user.updateUserPreferences({ colorScheme: "light" });
    const saved = current.current?.snapshot as any;
    if (saved?.document) {
      loadSnapshot(e.store, { document: saved.document });
      if (!saved.document.legacy) persistGenerated.current = true;
      known.current = new Set(saved.knownIds || []);
      if (saved.camera) e.setCamera(saved.camera);
    }
    layoutVersion.current = current.current?.layoutRevision ?? 0;
    lastCamera.current = JSON.stringify(e.getCamera());
    applying.current = false;
    setEditor(e);
  }
  function focus(id: string) {
    if (!editor) return;
    const sid = createShapeId(id);
    if (!editor.getShape(sid)) {
      const issue = current.current?.issues.find((i) => i.id === id);
      if (!issue) return;
      const center = editor.getViewportPageBounds().center;
      editor.createShape<LinearIssueShape>({
        id: sid,
        type: "linear-issue",
        x: center.x - 141,
        y: center.y - 75,
        props: {
          identifier: issue.identifier,
          title: issue.title,
          status: issue.status,
          priority: issue.priority,
          labels: [(current.current && current.current.teams.length > 1 ? destinationLabel(current.current, issue.teamId) : ""), ...issue.labels].filter(Boolean).join(" · "),
          assignee: issue.assignee,
          dirty: dirty(issue),
          conflict: !!issue.conflicts.length,
          sample: !!issue.sample,
        },
      });
      known.current.add(id);
      saveLayout();
    }
    const bounds = editor.getShapePageBounds(sid);
    if (bounds) {
      editor.select(sid);
      editor.zoomToBounds(bounds, { inset: 180, animation: { duration: 250 } });
    }
  }
  async function refresh() {
    clearTimeout(timer.current);
    clearTimeout(cameraTimer.current);
    try {
      await queue.current;
      const next = await action("get");
      if (editor) {
        applying.current = true;
        try {
          const snapshot = next.snapshot as any;
          if (snapshot?.document)
            loadSnapshot(editor.store, { document: snapshot.document });
          if (snapshot?.document)
            known.current = new Set(snapshot.knownIds || []);
          layoutVersion.current = next.layoutRevision ?? 0;
        } finally {
          applying.current = false;
        }
      }
      accept(next);
      setError("");
      setNotice("Refreshed saved board. Unsaved issue forms are preserved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed");
    }
  }
  if (!board)
    return <div className="loading">{error || "Opening your canvas…"}</div>;
  return (
    <div className="app" onPointerLeave={() => { canvasPointer.current = null; }}>
      <header>
        <div className="actions">
          <button aria-expanded={connectionsOpen} onClick={() => setConnectionsOpen(!connectionsOpen)}>Connections</button>
          {!board.connected && <button
            onClick={() =>
              void connectLinear().catch((e) =>
                setError(
                  e instanceof Error
                    ? e.message
                    : "Could not open Linear setup.",
                ),
              )
            }
          >
            Connect Linear
          </button>}
          <button
            disabled={busy || unsaved}
            onClick={() => void run("pull").catch(() => {})}
          >
            ↓ Pull
          </button>
          <button
            className="primary"
            disabled={busy || unsaved || !board.connected}
            onClick={() => void run("push").catch(() => {})}
          >
            ↑ Push{" "}
            {board.issues.filter((i) => !i.sample && dirty(i)).length || ""}
          </button>
        </div>
      </header>
      {connectionsOpen && <ConnectionsPanel board={board} busy={busy} run={run} refresh={refresh}
        close={() => setConnectionsOpen(false)} connect={() => void connectLinear().catch(e => setError(e.message))} />}
      <div className="subbar">
        <div className="search">
          <span>⌕</span>
          <input
            aria-label="Find issue"
            placeholder="Find an issue…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <div className="search-results">
              {board.issues
                .filter((i) =>
                  (i.title + i.identifier)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .slice(0, 8)
                .map((i) => (
                  <button
                    key={i.id}
                    onClick={() => {
                      focus(i.id);
                      setQuery("");
                    }}
                  >
                    {i.identifier} · {i.title}
                    {board.teams.length > 1 && <small className="search-destination">{destinationLabel(board,i.teamId)}</small>}
                  </button>
                ))}
            </div>
          )}
        </div>
        <div className="sub-actions">
          <button
            disabled={busy}
            onClick={() => { setNewTeam(""); setCreating(true); }}
          >
            ＋ New issue
          </button>
          <button
            onClick={() => editor?.zoomToFit({ animation: { duration: 200 } })}
          >
            Fit all
          </button>
          <button onClick={() => void refresh()}>Refresh</button>
        </div>
      </div>
      {creating && (
        <form className="sub-actions" aria-label="New issue" onSubmit={(event) => {
          event.preventDefault();
          if (!newTitle.trim() || busy || (board.connected && !team)) return;
          void run("draft", { teamId: team, title: newTitle.trim() }).then(() => {
            setCreating(false);
            setNewTitle("");
          }).catch(() => {});
        }}>
          <input autoFocus aria-label="New issue title" placeholder="Issue title" maxLength={1000}
            value={newTitle} onChange={(event) => setNewTitle(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") { setCreating(false); setNewTitle(""); } }} />
          {board.connected && <select aria-label="New issue destination" value={team} onChange={e => setNewTeam(e.target.value)}>
            <option value="">Choose workspace / team</option>
            {board.teams.map(t => <option key={t.id} value={t.id}>{destinationLabel(board,t.id)}</option>)}
          </select>}
          <button type="submit" disabled={busy || !newTitle.trim() || (board.connected && !team)}>Create issue</button>
          <button type="button" disabled={busy} onClick={() => { setCreating(false); setNewTitle(""); }}>Cancel</button>
        </form>
      )}
      {unsaved && (
        <div className="save-first" role="status">
          Save your issue edits before Pull or Push.{" "}
          {Object.keys(drafts).map((id) => (
            <button key={id} onClick={() => focus(id)}>
              {board.issues.find((i) => i.id === id)?.identifier || "Draft"} ·
              unsaved
            </button>
          ))}
        </div>
      )}
      <main onPointerMove={(event) => {
        if ((event.target as HTMLElement).closest(".tl-canvas")) {
          canvasPointer.current = { x: event.clientX, y: event.clientY };
        }
      }}>
        <Tldraw onMount={mount} />
        {!board.issues.length && (
          <div className="empty">
            <div className="eyebrow">YOUR ISSUES, YOUR PERSPECTIVE</div>
            <h1>Make room for what matters.</h1>
            <p>
              Place issues freely. Bring the important ones together.
              <br />
              Your layout stays here; Linear changes only when you push.
            </p>
            <button
              className="primary"
              onClick={() =>
                void run(board.connected ? "pull" : "sample").catch(() => {})
              }
            >
              {board.connected
                ? "Pull your Linear issues"
                : "Explore a sample board"}
            </button>
            <small>Sample cards are never sent to Linear.</small>
          </div>
        )}
        {editor && (
          <>
            <Inspector
              drafts={drafts}
              setDraft={setDraft}
              editor={editor}
              board={board}
              run={run}
              busy={busy}
            />
          </>
        )}
        <div className="canvas-hint">
          Drag to arrange · Space + drag to pan · Scroll to zoom
        </div>
      </main>
      {(error || notice || !board.connected) && (
        <footer className={error ? "error" : ""}>
          {error ||
            notice ||
            "Local mode. Connect Linear to pull your issues; sample cards are never pushed."}
          {error && <button onClick={() => setError("")}>Dismiss</button>}
        </footer>
      )}
    </div>
  );
}
function Inspector({
  drafts,
  setDraft,
  editor,
  board,
  run,
  busy,
}: {
  drafts: Record<string, IssueDraft>;
  setDraft: (id: string, draft?: IssueDraft) => void;
  editor: Editor;
  board: Board;
  run: (name: string, input?: object) => Promise<void>;
  busy: boolean;
}) {
  const selected = useValue(
    "selection",
    () => editor.getOnlySelectedShapeId(),
    [editor],
  );
  const issue = board.issues.find((i) => createShapeId(i.id) === selected);
  return issue ? (
    <IssueEditor
      draft={drafts[issue.id]}
      setDraft={(draft) => setDraft(issue.id, draft)}
      key={issue.id}
      close={() => editor.selectNone()}
      issue={issue}
      board={board}
      run={run}
      busy={busy}
    />
  ) : null;
}
function IssueEditor({
  draft,
  setDraft,
  issue,
  board,
  run,
  busy,
  close,
}: {
  draft?: IssueDraft;
  setDraft: (draft?: IssueDraft) => void;
  issue: Issue;
  board: Board;
  run: (name: string, input?: object) => Promise<void>;
  busy: boolean;
  close: () => void;
}) {
  const form = { ...issue, ...draft?.patch };
  const conflicts = draftConflicts(draft, issue);
  function update(key: EditKey, value: string | number) {
    setDraft(changeDraft(draft, issue, key, value));
  }
  return (
    <aside className="inspector">
      <fieldset disabled={busy} className="inspector-fields">
      <button
        className="inspector-close"
        aria-label="Close issue details"
        onClick={close}
      >
        ×
      </button>
      <div className="eyebrow">
        {issue.identifier} {issue.sample ? "· SAMPLE" : ""}
      </div>
      <h2>Issue details</h2>
      {issue.teamId && <p className="issue-destination">{destinationLabel(board,issue.teamId)}</p>}
      {!issue.baseline && !issue.sample && (
        <label>
          Team
          <select
            value={form.teamId}
            onChange={(e) => update("teamId", e.target.value)}
          >
            <option value="">Choose team after Pull</option>
            {board.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {destinationLabel(board,t.id)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Title
        <input
          value={form.title}
          onChange={(e) => update("title", e.target.value)}
        />
      </label>
      <label>
        Description
        <textarea
          rows={6}
          value={form.description}
          onChange={(e) => update("description", e.target.value)}
        />
      </label>
      <div className="form-row">
        <label>
          Status
          <select
            value={form.stateId}
            onChange={(e) => update("stateId", e.target.value)}
          >
            {!issue.baseline && <option value="">Default</option>}
            {board.teams
              .find((t) => t.id === form.teamId)
              ?.states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Priority
          <select
            value={form.priority}
            onChange={(e) => update("priority", Number(e.target.value))}
          >
            {["None", "Urgent", "High", "Normal", "Low"].map((p, n) => (
              <option key={n} value={n}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        className="primary"
        disabled={busy || !draft || !!conflicts.length || !form.title.trim()}
        onClick={() =>
          void run("edit", {
            id: issue.id,
            ...draft?.patch,
            expected: draft?.expected,
          })
            .then(() => setDraft())
            .catch(() => {})
        }
      >
        Save to canvas
      </button>
      {draft && <button onClick={() => setDraft()}>Discard form edits</button>}
      {conflicts.length > 0 && (
        <div className="conflict-box">
          <b>This issue changed in another view</b>
          <p>
            {conflicts
              .map(
                (key) =>
                  `${key}: current “${issue[key]}” / yours “${draft?.patch[key]}”`,
              )
              .join("\n")}
          </p>
          <button
            onClick={() =>
              setDraft(
                draft
                  ? {
                      ...draft,
                      expected: Object.fromEntries(
                        Object.keys(draft.patch).map((key) => [
                          key,
                          issue[key as EditKey],
                        ]),
                      ),
                    }
                  : undefined,
              )
            }
          >
            Keep my edits
          </button>
          <button onClick={() => setDraft()}>Use current values</button>
        </div>
      )}
      <p className="muted">
        {issue.sample
          ? "Sample only. This card cannot be pushed."
          : "Saved edits stay local until you press Push."}
      </p>
      {issue.conflicts.length > 0 && (
        <div className="conflict-box">
          <b>Remote changes detected</b>
          <p>
            {issue.conflicts
              .map(
                (f) =>
                  `${f}: remote “${issue.remote?.[f]}” / local “${issue[f]}”`,
              )
              .join("\n")}
          </p>
          <button
            onClick={() =>
              void run("resolve", { id: issue.id, choice: "remote" }).catch(
                () => {},
              )
            }
          >
            Use remote
          </button>
          <button
            onClick={() =>
              void run("resolve", { id: issue.id, choice: "local" }).catch(
                () => {},
              )
            }
          >
            Keep local
          </button>
        </div>
      )}
      </fieldset>
    </aside>
  );
}
