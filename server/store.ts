import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { Linear } from "./linear.js";
import {
  fields,
  values,
  merge,
  dirty,
  type Board,
  type Issue,
} from "../src/types.js";
export class Store {
  private board: Board = {
    revision: 0,
    issues: [],
    snapshot: null,
    teams: [],
    connected: false,
  };
  private clients = new Map<string, Linear>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private path: string,
    private linear = new Linear(),
    private disconnect?: (id: string)=>Promise<void>,
  ) {}
  async init() {
    try {
      this.board = JSON.parse(await readFile(this.path, "utf8"));
    } catch (e: any) {
      if (e.code !== "ENOENT") throw e;
    }
    return this;
  }
  register(workspace: { id: string; name: string; urlKey?: string }, teams: Board["teams"], linear: Linear) {
    const task = this.queue.then(async () => {
      this.clients.set(workspace.id, linear);
      this.board.workspaces = [...(this.board.workspaces ?? []).filter(w => w.id !== workspace.id), workspace];
      const ids = new Set(teams.map(t => t.id));
      // Adopt old cards only when the verified workspace actually contains their team.
      for (const issue of this.board.issues) {
        if (!issue.workspaceId && !issue.sample && ids.has(issue.teamId)) issue.workspaceId = workspace.id;
      }
      this.board.teams = [...this.board.teams.filter(t => t.workspaceId !== workspace.id && !ids.has(t.id)),
        ...teams.map(t => ({ ...t, workspaceId: workspace.id }))];
      const available = this.board.teams.filter(t => t.workspaceId && this.clients.has(t.workspaceId));
      if (!this.board.defaultTeamId && available.length === 1) this.board.defaultTeamId = available[0].id;
      if (this.board.importTeamIds === undefined) this.board.importTeamIds = teams.map(t => t.id);
      this.board.revision++;
      await this.save();
    });
    this.queue = task.catch(() => {});
    return task;
  }
  private clientFor(issue: Issue) {
    if (issue.workspaceId) {
      const client = this.clients.get(issue.workspaceId);
      if (!client) throw new Error("Connect this issue's original workspace before pushing.");
      return client;
    }
    if (this.clients.size) throw new Error("This issue has no verified workspace. Choose a destination for the draft first.");
    return this.linear;
  }
  view() {
    return structuredClone({ ...this.board, workspaces: this.board.workspaces?.map(w=>({...w,connected:this.clients.has(w.id)})), connected: this.clients.size > 0 || this.linear.connected });
  }
  async save() {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    const tmp = this.path + ".tmp";
    await writeFile(tmp, JSON.stringify(this.board), { mode: 0o600 });
    await rename(tmp, this.path);
  }
  run(action: string, input: any = {}) {
    const result = this.queue.then(() => this.execute(action, input));
    this.queue = result.catch(() => {});
    return result;
  }
  private async execute(action: string, input: any) {
    if (action === "get") return this.view();
    if (
      action === "layout" &&
      input.layoutRevision !== (this.board.layoutRevision ?? 0)
    )
      throw new Error(
        "Canvas layout changed in another view. Refresh to load that layout; your issue forms are preserved.",
      );
    if (
      !["layout", "camera"].includes(action) &&
      !(action === "edit" && input.expected) &&
      input.revision !== this.board.revision
    )
      throw new Error(
        "Board changed in another window. Reload before saving; your unsaved form is preserved.",
      );
    const previous = structuredClone(this.board);
    let results: unknown;
    try {
      if (action === "disconnect") {
        if(!this.disconnect || !this.clients.has(input.workspaceId))throw new Error("Workspace is not connected.");
        await this.disconnect(input.workspaceId);
        this.clients.delete(input.workspaceId);
        const ids=new Set(this.board.teams.filter(t=>t.workspaceId===input.workspaceId).map(t=>t.id));
        this.board.importTeamIds=this.board.importTeamIds?.filter(id=>!ids.has(id));
        if(ids.has(this.board.defaultTeamId ?? ""))this.board.defaultTeamId=undefined;
      } else if (action === "preferences") {
        const valid = (id: string) => this.board.teams.some(t => t.id === id && (!t.workspaceId || this.clients.has(t.workspaceId)));
        if (input.defaultTeamId !== undefined) {
          if (!valid(input.defaultTeamId)) throw new Error("Choose a team from a connected workspace.");
          this.board.defaultTeamId = input.defaultTeamId;
        }
        if (input.importTeamIds !== undefined) {
          if (!input.importTeamIds.every(valid)) throw new Error("Choose import teams from connected workspaces.");
          this.board.importTeamIds = [...new Set<string>(input.importTeamIds)];
        }
      } else if (action === "layout") {
        this.board.snapshot = input.snapshot;
        this.board.layoutRevision = (this.board.layoutRevision ?? 0) + 1;
      } else if (action === "camera") {
        this.board.snapshot = {
          ...((this.board.snapshot as object) || {}),
          camera: input.camera,
        };
      } else if (action === "sample") {
        if (this.board.issues.length)
          throw new Error("Sample board requires an empty board.");
        this.board.issues = [
          "Design the onboarding journey",
          "Simplify workspace navigation",
          "Ship the next release",
          "Resolve search edge cases",
          "Explore customer feedback",
          "Polish keyboard shortcuts",
        ].map((title, index) => ({
          id: randomUUID(),
          identifier: `DEMO-${index + 1}`,
          title,
          description: "Sample issue — no connection to Linear.",
          stateId: "",
          priority: (index % 4) + 1,
          teamId: "",
          status: ["In Progress", "Todo", "Backlog"][index % 3],
          labels: [["Design", "Product", "Engineering"][index % 3]],
          assignee: ["Alex Chen", "Sam Rivera", ""][index % 3],
          baseline: null,
          conflicts: [],
          sample: true,
        }));
      } else if (action === "draft") {
        input = { ...input, teamId: input.teamId ?? this.board.defaultTeamId ?? "" };
        if (!input.title?.trim()) throw new Error("Enter an issue title first.");
        if (
          input.teamId &&
          !this.board.teams.some((t) => t.id === input.teamId && (!t.workspaceId || this.clients.has(t.workspaceId)))
        )
          throw new Error("Pull teams from Linear and choose a team first.");
        this.board.issues.push({
          id: randomUUID(),
          identifier: "DRAFT",
          workspaceId: this.board.teams.find(t => t.id === input.teamId)?.workspaceId,
          title: input.title.trim(),
          description: "",
          stateId: "",
          priority: 0,
          teamId: input.teamId || "",
          status: "Draft",
          labels: [],
          assignee: "",
          baseline: null,
          conflicts: [],
        });
      } else if (action === "edit") {
        const i = this.find(input.id);
        if (input.expected) {
          for (const field of [...fields, "teamId"] as const) {
            if (
              input[field] !== undefined &&
              (!(field in input.expected) ||
                (input.expected[field] !== i[field] &&
                  input[field] !== i[field]))
            )
              throw new Error(
                "This issue changed in another view. Review the current values below before keeping your edits.",
              );
          }
        }
        if (!i.baseline && input.teamId !== undefined) {
          if (
            input.teamId &&
            !this.board.teams.some((t) => t.id === input.teamId && (!t.workspaceId || this.clients.has(t.workspaceId)))
          )
            throw new Error("Choose a valid team from Linear.");
          if (i.teamId !== input.teamId) i.stateId = "";
          i.teamId = input.teamId;
          i.workspaceId = this.board.teams.find(t => t.id === input.teamId)?.workspaceId;
        }
        for (const f of fields)
          if (input[f] !== undefined) (i as any)[f] = input[f];
        if (i.baseline && !i.stateId)
          throw new Error("Linked issues must have a workflow status.");
        const team = this.board.teams.find((t) => t.id === i.teamId);
        if (i.stateId && team && !team.states.some((s) => s.id === i.stateId))
          throw new Error("Status must belong to the chosen team.");
        i.status =
          this.board.teams
            .find((t) => t.id === i.teamId)
            ?.states.find((s) => s.id === i.stateId)?.name || i.status;
      } else if (action === "resolve") {
        const i = this.find(input.id);
        if (!i.remote) throw new Error("No conflict to resolve");
        if (!["local", "remote"].includes(input.choice))
          throw new Error("Choose local or remote values explicitly.");
        for (const f of i.conflicts)
          if (input.choice === "remote") (i as any)[f] = i.remote[f];
        i.conflicts = [];
        i.remote = undefined;
        i.status =
          this.board.teams
            .find((t) => t.id === i.teamId)
            ?.states.find((s) => s.id === i.stateId)?.name || i.status;
      } else if (action === "remove") {
        this.find(input.id);
        this.board.issues = this.board.issues.filter((i) => i.id !== input.id);
        const snapshot = this.board.snapshot as any;
        if (snapshot) {
          if (snapshot.document?.store) delete snapshot.document.store[`shape:${input.id}`];
          for (const page of Object.values(snapshot.document?.legacy?.pages ?? {}) as any[]) {
            delete page.shapes[`shape:${input.id}`];
          }
          if (snapshot.knownIds) snapshot.knownIds = snapshot.knownIds.filter((id: string) => id !== input.id);
          this.board.layoutRevision = (this.board.layoutRevision ?? 0) + 1;
        }
      } else if (action === "pull") {
        const targets = this.clients.size
          ? [...this.clients].map(([workspaceId, client]) => ({ workspaceId, client }))
          : [{ workspaceId: undefined, client: this.linear }];
        const selected = this.board.importTeamIds;
        if (selected && !selected.length) throw new Error("Choose at least one import team in Settings.");
        const map = new Map(this.board.issues.map(i => [i.id, i]));
        for (const { workspaceId, client } of targets) {
          const ids = selected?.filter(id => this.board.teams.some(t => t.id === id && t.workspaceId === workspaceId));
          if (ids && !ids.length) continue;
          const remote = await client.all(ids);
          const teams = await client.teams();
          for (const raw of remote) {
            if (ids && !ids.includes(raw.teamId)) continue;
            const r = { ...raw, workspaceId };
            const l = map.get(r.id);
            if (l?.workspaceId && l.workspaceId !== workspaceId) throw new Error("Issue identity conflicts across workspaces; nothing was imported.");
            map.set(r.id, l ? merge(l, r) : { ...r, baseline: values(r) });
          }
          this.board.teams = [...this.board.teams.filter(t => t.workspaceId !== workspaceId), ...teams.map(t => ({ ...t, workspaceId }))];
        }
        this.board.issues = [...map.values()];
      } else if (action === "push") {
        results = [];
        for (let index = 0; index < this.board.issues.length; index++) {
          let i = this.board.issues[index];
          if (i.sample || !dirty(i)) continue;
          try {
            if (i.conflicts.length)
              throw new Error("Resolve conflicts before pushing.");
            if (!i.baseline && !i.teamId)
              throw new Error(
                "Choose a team in issue details before pushing this draft.",
              );
            const client = this.clientFor(i);
            const scoped = (r: Issue): Issue => ({ ...r, workspaceId: i.workspaceId });
            const found = await client.get(i.id);
            let r = found ? scoped(found) : null;
            if (i.baseline) {
              if (!r) throw new Error("Issue unavailable; pull or reconnect.");
              i = merge(i, r);
              this.board.issues[index] = i;
              if (i.conflicts.length)
                throw new Error(
                  "Remote fields changed. Choose local or remote before pushing.",
                );
              const patch: Record<string, unknown> = {};
              for (const f of fields)
                if (i[f] !== i.baseline![f]) patch[f] = i[f];
              r = Object.keys(patch).length
                ? scoped(await client.update(i.id, patch))
                : r;
            } else if (!r) r = scoped(await client.create(i));
            else {
              // A previous create may have succeeded before the response was lost.
              // Reconcile first; retain subsequent edits for an explicit second push.
              this.board.issues[index] = {
                ...r,
                ...values(i),
                stateId: i.stateId || r.stateId,
                baseline: values(r),
                conflicts: [],
              };
              (results as any[]).push({
                id: i.id,
                ok: true,
                message: "Reconciled existing draft; review remaining edits.",
              });
              await this.save();
              continue;
            }
            this.board.issues[index] = { ...r, baseline: values(r) };
            (results as any[]).push({ id: i.id, ok: true });
            await this.save();
          } catch (e) {
            (results as any[]).push({
              id: i.id,
              ok: false,
              message: e instanceof Error ? e.message : "Push failed",
            });
          }
        }
      } else throw new Error("Unknown action");
      if (action !== "layout" && action !== "camera") this.board.revision++;
      await this.save();
      return { ...this.view(), results };
    } catch (e) {
      this.board = previous;
      throw e;
    }
  }
  private find(id: string) {
    const i = this.board.issues.find((i) => i.id === id);
    if (!i) throw new Error("Issue not found");
    return i;
  }
}
