import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "../server/store.js";
import { changeDraft, draftConflicts, type IssueDraft } from "../src/types.js";
async function withStore(run: (store: Store) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "canvas-views-"));
  try {
    const store = await new Store(join(dir, "board.json"), {
      connected: false,
    } as any).init();
    await store.run("sample", { revision: 0 });
    await run(store);
  } finally {
    await rm(dir, { recursive: true });
  }
}
test("camera changes and layout saves do not invalidate an issue form; passive reads do not write", () =>
  withStore(async (s) => {
    const opening = s.view(),
      i = opening.issues[0];
    const draft = changeDraft(undefined, i, "title", "Kept while panning");
    await s.run("get");
    await s.run("get");
    assert.equal(s.view().revision, opening.revision);
    assert.equal(s.view().layoutRevision, undefined);
    await s.run("camera", { camera: { x: 44, y: 88, z: 1 } });
    await s.run("layout", {
      layoutRevision: 0,
      snapshot: { document: { shapes: ["a"] }, camera: { x: 44, y: 88, z: 1 } },
    });
    assert.equal(s.view().revision, opening.revision);
    await s.run("edit", {
      revision: opening.revision,
      id: i.id,
      ...draft.patch,
      expected: draft.expected,
    });
    assert.equal(s.view().issues[0].title, "Kept while panning");
  }));
test("stale layout cannot replace newer geometry; camera update never replaces document", () =>
  withStore(async (s) => {
    await s.run("layout", {
      layoutRevision: 0,
      snapshot: { document: { shapes: ["new"] }, knownIds: ["a"] },
    });
    await assert.rejects(
      s.run("layout", {
        layoutRevision: 0,
        snapshot: { document: { shapes: ["old"] } },
      }),
      /layout changed/,
    );
    await s.run("camera", { camera: { x: 12, y: 23, z: 2 } });
    assert.deepEqual((s.view().snapshot as any).document, { shapes: ["new"] });
    assert.equal(s.view().layoutRevision, 1);
  }));
test("independent field edits merge across views; conflicting form remains recoverable by explicit rebase", () =>
  withStore(async (s) => {
    const initial = s.view(),
      i = initial.issues[0];
    const title = changeDraft(undefined, i, "title", "View A title");
    const description = changeDraft(
      undefined,
      i,
      "description",
      "View B description",
    );
    await s.run("edit", {
      id: i.id,
      ...description.patch,
      expected: description.expected,
    });
    await s.run("edit", { id: i.id, ...title.patch, expected: title.expected });
    assert.equal(s.view().issues[0].description, "View B description");
    const stale = changeDraft(undefined, i, "title", "Stale view title");
    await assert.rejects(
      s.run("edit", { id: i.id, ...stale.patch, expected: stale.expected }),
      /changed in another view/,
    );
    assert.equal(stale.patch.title, "Stale view title");
    const latest = s.view().issues[0];
    assert.deepEqual(draftConflicts(stale, latest), ["title"]);
    await s.run("edit", {
      id: i.id,
      ...stale.patch,
      expected: { title: latest.title },
    });
    assert.equal(s.view().issues[0].title, "Stale view title");
  }));
test("draft maps preserve two independent issue forms through selection and refreshed issue data", () =>
  withStore(async (s) => {
    const [a, b] = s.view().issues;
    const forms: Record<string, IssueDraft> = {};
    forms[a.id] = changeDraft(undefined, a, "title", "Unsaved A");
    forms[b.id] = changeDraft(undefined, b, "description", "Unsaved B");
    const refreshed = { ...a, priority: 1 };
    assert.equal({ ...refreshed, ...forms[a.id].patch }.title, "Unsaved A");
    assert.equal({ ...refreshed, ...forms[a.id].patch }.priority, 1);
    assert.equal(forms[b.id].patch.description, "Unsaved B");
    const changed = changeDraft(forms[a.id], refreshed, "teamId", "another");
    assert.equal(changed.patch.stateId, "");
    assert.equal(changed.expected.title, a.title);
  }));
test("blank creation is rejected without adding cards; removal retains an inactive draft and its saved geometry for Undo", () =>
  withStore(async (s) => {
    for (const title of [undefined, "", "   "]) {
      await assert.rejects(s.run("draft", { revision: 1, title }), /title/);
      assert.equal(s.view().issues.length, 6);
      assert.equal(s.view().revision, 1);
    }
    await s.run("draft", { revision: 1, title: "  Named issue  " });
    const created = s.view().issues.at(-1)!;
    assert.equal(created.title, "Named issue");
    await s.run("layout", { layoutRevision: 0, snapshot: {
      document: { store: { [`shape:${created.id}`]: { type: "linear-issue" }, "shape:drawing": { type: "draw" } } },
      knownIds: [created.id],
    } });
    await s.run("remove", { revision: 2, id: created.id });
    assert.equal(s.view().issues.filter(i=>!i.inactive).length, 6);
    assert.equal(s.view().issues.at(-1)!.inactive,"local");
    assert.ok((s.view().snapshot as any).document.store[`shape:${created.id}`]);
    await s.run("restore",{revision:3,id:created.id});
    assert.equal(s.view().issues.at(-1)!.id,created.id);
    assert.equal(s.view().issues.at(-1)!.inactive,undefined);
  }));
test("removing a local issue retains legacy geometry for native Undo", () =>
  withStore(async (s) => {
    const id = s.view().issues[0].id;
    await s.run("layout", { layoutRevision: 0, snapshot: {
      document: { legacy: { pages: { page: { shapes: { [`shape:${id}`]: { issue: {} }, drawing: { type: "draw" } } } } } },
      knownIds: [id],
    } });
    await s.run("remove", { revision: 1, id });
    assert.equal(s.view().issues[0].inactive,"local");
    assert.ok((s.view().snapshot as any).document.legacy.pages.page.shapes[`shape:${id}`]);
  }));
