import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Store } from "../server/store.js";
import { Linear } from "../server/linear.js";
import { merge, values, type Issue } from "../src/types.js";
function issue(title = "Remote"): Issue {
  return {
    id: randomUUID(),
    identifier: "ENG-1",
    title,
    description: "",
    priority: 3,
    stateId: "todo",
    teamId: "team",
    status: "Todo",
    labels: [],
    assignee: "",
    baseline: null,
    conflicts: [],
  };
}
test("field merge preserves dirty values, updates clean fields and retains unresolved conflicts", () => {
  const original = issue();
  const local = { ...original, baseline: values(original), title: "Local" };
  const remote = { ...original, title: "Changed remotely", priority: 1 };
  const result = merge(local, remote);
  assert.equal(result.title, "Local");
  assert.equal(result.priority, 1);
  assert.deepEqual(result.conflicts, ["title"]);
  assert.deepEqual(merge(result, remote).conflicts, ["title"]);
});
test("Linear pagination follows every cursor and excludes archived issues", async () => {
  const calls: any[] = [];
  const raw = (id: string) => ({
    id,
    identifier: id,
    title: id,
    description: null,
    priority: 0,
    team: { id: "t" },
    state: { id: "s", name: "Todo" },
    labels: { nodes: [] },
    assignee: null,
  });
  const api = new Linear("fixture", async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    calls.push(body);
    return new Response(
      JSON.stringify({
        data: {
          issues: {
            nodes: [raw(String(calls.length))],
            pageInfo: { hasNextPage: calls.length === 1, endCursor: "cursor" },
          },
        },
      }),
    );
  });
  assert.equal((await api.all()).length, 2);
  assert.equal(calls[1].variables.after, "cursor");
  assert.match(calls[0].query, /includeArchived:false/);
});
test("failed pull is atomic, layout persists, stale revisions rejected", async () => {
  const dir = await mkdtemp(join(tmpdir(), "canvas-"));
  try {
    const file = join(dir, "board.json");
    const api = {
      connected: true,
      all: async () => {
        throw new Error("offline");
      },
    } as any;
    const store = await new Store(file, api).init();
    await store.run("sample", { revision: 0 });
    await store.run("layout", {
      layoutRevision: 0,
      snapshot: { positions: { x: 133, y: -87 } },
    });
    await assert.rejects(store.run("pull", { revision: 1 }), /offline/);
    assert.equal(store.view().revision, 1);
    assert.equal(store.view().layoutRevision, 1);
    const restored = await new Store(file, api).init();
    assert.deepEqual(restored.view().snapshot, {
      positions: { x: 133, y: -87 },
    });
    assert.equal(restored.view().issues.length, 6);
    await assert.rejects(
      store.run("edit", {
        revision: 0,
        id: store.view().issues[0].id,
        title: "Oops",
      }),
      /another window/,
    );
  } finally {
    await rm(dir, { recursive: true });
  }
});
test("partial push updates only dirty fields and retains failures", async () => {
  const dir = await mkdtemp(join(tmpdir(), "canvas-"));
  try {
    const first = issue("First"),
      second = issue("Second");
    const edits: any[] = [];
    const api = {
      connected: true,
      all: async () => [first, second],
      teams: async () => [],
      get: async (id: string) => [first, second].find((i) => i.id === id),
      update: async (id: string, patch: any) => {
        if (id === second.id) throw new Error("denied");
        edits.push(patch);
        return { ...first, ...patch };
      },
    } as any;
    const s = await new Store(join(dir, "board.json"), api).init();
    await s.run("pull", { revision: 0 });
    await s.run("edit", { revision: 1, id: first.id, title: "First edit" });
    await s.run("edit", { revision: 2, id: second.id, title: "Second edit" });
    const result: any = await s.run("push", { revision: 3 });
    assert.deepEqual(edits, [{ title: "First edit" }]);
    assert.equal(result.results[0].ok, true);
    assert.equal(result.results[1].ok, false);
    assert.equal(result.issues[1].baseline.title, "Second");
    assert.equal(result.issues[1].title, "Second edit");
  } finally {
    await rm(dir, { recursive: true });
  }
});
test("uncertain create reconciles stable ID without duplicate and remote conflict prevents write", async () => {
  const dir = await mkdtemp(join(tmpdir(), "canvas-"));
  try {
    let created: Issue | null = null,
      creates = 0,
      updates = 0;
    const api = {
      connected: true,
      all: async () => [],
      teams: async () => [
        { id: "team", name: "Team", states: [{ id: "todo", name: "Todo" }] },
      ],
      get: async () => created,
      create: async (i: Issue) => {
        creates++;
        created = { ...i, identifier: "ENG-9", stateId: "todo" };
        throw new Error("response lost");
      },
      update: async () => {
        updates++;
        return created;
      },
    } as any;
    const s = await new Store(join(dir, "board.json"), api).init();
    await s.run("pull", { revision: 0 });
    await s.run("draft", { revision: 1, teamId: "team", title: "Draft" });
    let result: any = await s.run("push", { revision: 2 });
    assert.equal(result.results[0].ok, false);
    result = await s.run("push", { revision: 3 });
    assert.equal(creates, 1);
    assert.equal(result.issues[0].identifier, "ENG-9");
    await s.run("edit", {
      revision: 4,
      id: result.issues[0].id,
      title: "Local",
    });
    created = { ...created!, title: "Remote" };
    result = await s.run("push", { revision: 5 });
    assert.equal(updates, 0);
    assert.deepEqual(result.issues[0].conflicts, ["title"]);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("uncertain draft pull preserves later local edits as a conflict", () => {
  const remote = issue("Created title");
  const local = {
    ...remote,
    title: "Later local edit",
    stateId: "",
    baseline: null,
  };
  const result = merge(local, remote);
  assert.equal(result.title, "Later local edit");
  assert.equal(result.stateId, "todo");
  assert.deepEqual(result.conflicts, ["title"]);
});
test("offline drafts and sample edits persist without a team or Linear writes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "canvas-"));
  try {
    const s = await new Store(join(dir, "board.json"), {
      connected: false,
    } as any).init();
    await s.run("sample", { revision: 0 });
    const id = s.view().issues[0].id;
    await s.run("edit", {
      revision: 1,
      id,
      title: "Edited sample",
      teamId: "",
    });
    assert.equal(s.view().issues[0].title, "Edited sample");
    await s.run("draft", { revision: 2, title: "Draft" });
    const draft = s.view().issues.at(-1)!;
    await s.run("edit", {
      revision: 3,
      id: draft.id,
      title: "Offline draft",
      teamId: "",
    });
    assert.equal(s.view().issues.at(-1)!.title, "Offline draft");
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("status belongs to team, linked status cannot be cleared, draft team change resets status", async () => {
  const dir = await mkdtemp(join(tmpdir(), "canvas-"));
  try {
    const remote = issue();
    const api = {
      connected: true,
      all: async () => [remote],
      teams: async () => [
        { id: "team", name: "A", states: [{ id: "todo", name: "Todo" }] },
        {
          id: "other",
          name: "B",
          states: [{ id: "other-state", name: "Other" }],
        },
      ],
    } as any;
    const s = await new Store(join(dir, "board.json"), api).init();
    await s.run("pull", { revision: 0 });
    await assert.rejects(
      s.run("edit", { revision: 1, id: remote.id, stateId: "" }),
      /must have/,
    );
    await assert.rejects(
      s.run("edit", { revision: 1, id: remote.id, stateId: "other-state" }),
      /belong/,
    );
    await s.run("draft", { revision: 1, teamId: "team", title: "Draft" });
    const draft = s.view().issues.at(-1)!;
    await s.run("edit", { revision: 2, id: draft.id, stateId: "todo" });
    await s.run("edit", { revision: 3, id: draft.id, teamId: "other" });
    assert.equal(s.view().issues.at(-1)!.stateId, "");
  } finally {
    await rm(dir, { recursive: true });
  }
});
test("expired authorization gives an explicit reconnect instruction", async () => {
  const api = new Linear(
    "expired",
    async () => new Response("", { status: 401 }),
  );
  await assert.rejects(
    api.query("query{viewer{id}}"),
    /Choose Reconnect Linear/,
  );
});
