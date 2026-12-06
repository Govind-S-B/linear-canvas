import { SyncReview } from "./SyncReview";
import { historyInput } from "./issueHistory";
import { statusTone } from "./LinearIssueShape";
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
  availableTeams,
  changeDraft,
  draftConflicts,
  type EditKey,
  type IssueDraft,
  type Board,
  type Issue,
  type Review,
  type Field,
} from "./types";

export default function App() {
  const [board, setBoard] = useState<Board>();
  const current = useRef<Board | undefined>(undefined);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, IssueDraft>>({});
  const unsavedIds = Object.keys(drafts).filter(id=>board?.issues.some(i=>i.id===id&&!i.inactive));
  const unsaved = unsavedIds.length > 0;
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
  const [openIssue,setOpenIssue]=useState<string>();
  const [review,setReview]=useState<Review>();
  const [reviewBoard,setReviewBoard]=useState<Board>();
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
  function run(name: string, input: object = {}, recordHistory=true): Promise<void> {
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
        if(name==='edit'&&recordHistory&&editor){
          const previous=before?.issues.find(i=>i.id===(input as any).id), updated=next.issues.find(i=>i.id===(input as any).id);
          if(previous&&updated){applying.current=true;try{editor.recordIssueEdit(previous,updated);}finally{applying.current=false;}}
        }
        if (name === "layout") layoutVersion.current = next.layoutRevision ?? 0;
        if (["sample", "pull", "draft", "remove", "restore", "push"].includes(name))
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
        const failures=next.results?.filter(r=>!r.ok);
        if(failures?.length)setError(failures.map(r=>`${current.current?.issues.find(i=>i.id===r.id)?.identifier || "Issue"}: ${r.message || "Push failed"}`).join(" · "));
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
      const validIds = new Set(board.issues.filter(i=>!i.inactive).map((issue) => createShapeId(issue.id)));
      const removed=editor.getCurrentPageShapes().filter(shape=>shape.type === "linear-issue" && !validIds.has(shape.id)).map(shape=>shape.id);
      if(removed.length)changed=true;
      editor.deleteShapes(removed);
      for (const [n, i] of board.issues.entries()) {
        if(i.inactive)continue;
        const id = createShapeId(i.id);
        const missing=!editor.getShape(id);
        editor.restoreIssueShape(id);
        if(missing&&editor.getShape(id))changed=true;
        const existing = editor.getShape<LinearIssueShape>(id);
        const props = {
          identifier: i.identifier,
          title: i.title,
          status: i.status,
          priority: i.priority,
          labels: i.labels.join(" · "),
          source:board.teams.length>1?destinationLabel(board,i.teamId):"",
          statusType:board.teams.find(t=>t.id===i.teamId)?.states.find(s=>s.id===i.stateId)?.type,
          dirty: dirty(i),
          conflict: !!i.conflicts.length,
          sample: !!i.sample,
          pendingDelete:!!i.pendingDelete,
          unavailable:!!i.unavailable,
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
      focus(id);setOpenIssue(id);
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
          labels: issue.labels.join(" · "),
          source:current.current && current.current.teams.length>1?destinationLabel(current.current,issue.teamId):"",
          statusType:current.current?.teams.find(t=>t.id===issue.teamId)?.states.find(s=>s.id===issue.stateId)?.type,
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed");
    }
  }
  useEffect(()=>{
    if(!editor)return;
    const open=(event:Event)=>{const id=(event as CustomEvent<string>).detail;editor.app.setEditingId();editor.select(createShapeId(id));setOpenIssue(id);};
    editor.container.addEventListener('open-issue',open);
    return()=>editor.container.removeEventListener('open-issue',open);
  },[editor]);
  if(editor){
    editor.onDelete=async ids=>{for(const id of ids)await run('remove',{id},false);};
    editor.onLifecycleHistory=async(ids,direction)=>{for(const id of ids){
      const issue=current.current?.issues.find(i=>i.id===id);
      if(issue?.inactive && issue.inactive!=='local')continue;
      await run(direction==='undo'?'restore':'remove',{id},false);
    }};
    editor.onHistory=async(edit,direction)=>{if(edit&&!current.current?.issues.find(i=>i.id===edit.id)?.inactive)await run('edit',historyInput(edit,direction),false);};
    editor.onReconcile=()=>{if(current.current)accept({...current.current,issues:[...current.current.issues]});};
  }
  async function prepareReview(direction:'pull'|'push'){
    setBusy(true);setError('');
    try{await queue.current;const next=await action('preview',{direction,revision:current.current?.revision});setReviewBoard(next);setReview(next.review);}
    catch(e){setError(e instanceof Error?e.message:'Review failed');}
    finally{setBusy(false);}
  }
  async function revertReview(issue:Issue,key?:Field){
    if(key && issue.baseline)await run('edit',{id:issue.id,[key]:issue.baseline[key]??[],expected:{[key]:issue[key]??[]}});
    else await run(issue.pendingDelete?'restore':'remove',{id:issue.id});
    await prepareReview('push');
  }
  if (!board)
    return <div className="loading">{error || "Opening your canvas…"}</div>;
  return (
    <div className="app" onPointerLeave={() => { canvasPointer.current = null; }}>
      <header className="unified-toolbar">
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
              {board.issues.filter(i=>!i.inactive)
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
        <div className="actions">
          <button aria-expanded={connectionsOpen} onClick={() => setConnectionsOpen(!connectionsOpen)}>Settings</button>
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
            onClick={() => void prepareReview("pull")}
          >
            ↓ Pull
          </button>
          <button
            className="primary"
            disabled={busy || unsaved || !board.connected}
            onClick={() => void prepareReview("push")}
          >
            ↑ Push{" "}
            {board.issues.filter((i) => !i.sample && dirty(i)).length || ""}
          </button>
        </div>
      </header>
      {connectionsOpen && <ConnectionsPanel board={board} busy={busy} run={run} refresh={refresh}
        editor={editor} close={() => setConnectionsOpen(false)} connect={() => void connectLinear().catch(e => setError(e.message))} />}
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
            {availableTeams(board).map(t => <option key={t.id} value={t.id}>{destinationLabel(board,t.id)}</option>)}
          </select>}
          <button type="submit" disabled={busy || !newTitle.trim() || (board.connected && !team)}>Create issue</button>
          <button type="button" disabled={busy} onClick={() => { setCreating(false); setNewTitle(""); }}>Cancel</button>
        </form>
      )}
      {unsaved && (
        <div className="save-first" role="status">
          Save your issue edits before Pull or Push.{" "}
          {unsavedIds.map((id) => (
            <button key={id} onClick={() => {focus(id);setOpenIssue(id);}}>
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
                board.connected ? void prepareReview("pull") : void run("sample").catch(() => {})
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
            <Inspector openIssue={openIssue} close={()=>setOpenIssue(undefined)}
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
      {review && reviewBoard && <SyncReview board={reviewBoard} review={review} busy={busy} close={()=>setReview(undefined)} revert={(issue,key)=>void revertReview(issue,key).catch(()=>{})} confirm={(ids,resolutions)=>void run(review.direction,{reviewToken:review.token,issueIds:ids,resolutions}).then(()=>setReview(undefined)).catch(()=>{setReview(undefined);})}/>}
      {error && <div className="error-toast" role="alert"><span>{error}</span><button onClick={()=>setError("")} aria-label="Dismiss error">×</button></div>}

    </div>
  );
}
function Inspector({
  openIssue,close,
  drafts,
  setDraft,
  editor,
  board,
  run,
  busy,
}: {
  openIssue?:string;close:()=>void;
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
  useEffect(()=>{if(openIssue&&selected!==createShapeId(openIssue))close();},[selected,openIssue]);
  const issue = board.issues.find((i) => i.id===openIssue);
  return issue ? (
    <IssueEditor
      draft={drafts[issue.id]}
      setDraft={(draft) => setDraft(issue.id, draft)}
      key={issue.id}
      close={close}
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
  function update(key: EditKey, value: string | number | string[]) {
    setDraft(changeDraft(draft, issue, key, value));
  }
  return (
    <aside className="inspector" aria-label="Issue details">
      <fieldset disabled={busy} className="inspector-fields">
      <button
        className="inspector-close"
        aria-label="Close issue details"
        onClick={close}
      >
        ×
      </button>
      <div className="inspector-heading"><span className="issue-id">{issue.identifier}{issue.sample ? " · Sample" : ""}</span><span className="edit-status">{draft ? "Unsaved" : dirty(issue) ? "Unsynced" : "Synced"}</span></div>
      {issue.pendingDelete&&<div className="conflict-box"><b>Pending deletion</b><p>Push review will explicitly confirm recoverable Linear trash.</p><button onClick={()=>void run('restore',{id:issue.id})}>Restore</button></div>}
      {issue.unavailable&&<p className="conflict-box">Unavailable in Linear. Your content is retained. Check access in Settings and retry Pull; absence does not prove deletion.</p>}
      {issue.teamId && <p className="issue-destination">{destinationLabel(board,issue.teamId)}</p>}
      {!issue.baseline && !issue.sample && (
        <label>
          Team
          <select
            value={form.teamId}
            onChange={(e) => update("teamId", e.target.value)}
          >
            <option value="">Choose team after Pull</option>
            {availableTeams(board).map((t) => (
              <option key={t.id} value={t.id}>
                {destinationLabel(board,t.id)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span className="sr-only">Title</span>
        <textarea className="issue-title-input" rows={2}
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
          <span className="issue-status" data-tone={statusTone(board.teams.find(t=>t.id===form.teamId)?.states.find(s=>s.id===form.stateId)?.name||form.status,board.teams.find(t=>t.id===form.teamId)?.states.find(s=>s.id===form.stateId)?.type)}>Status</span>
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
      <fieldset className="issue-label-picker"><legend>Labels</legend>
        {(board.teams.find(t=>t.id===form.teamId)?.labels??[]).map(label=><label key={label.id}><input type="checkbox" checked={(form.labelIds??[]).includes(label.id)} onChange={e=>update('labelIds',e.target.checked?[...(form.labelIds??[]),label.id]:(form.labelIds??[]).filter(id=>id!==label.id))}/>{label.name}</label>)}
        {!board.teams.find(t=>t.id===form.teamId)?.labels?.length&&<p className="muted">{form.labels.length?form.labels.join(' · '):'No labels yet. Pull to load available labels.'}</p>}
      </fieldset>
      <div className="inspector-actions"><button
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
      {draft && <button onClick={() => setDraft()}>Discard edits</button>}</div>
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
