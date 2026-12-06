import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { Linear } from "./linear.js";
import {
  fields,
  remoteRemoval,
  sameValue,
  type Review,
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
  private reviews=new Map<string,{revision:number;created:number;review:Review;teams:Board["teams"]}>();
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
        ...teams.map(t => {
          const cached=this.board.teams.find(old=>old.id===t.id);
          return { ...t, labels:t.labels??cached?.labels, states:t.states.map(state=>({...cached?.states.find(old=>old.id===state.id),...state})), workspaceId:workspace.id };
        })];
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
    if(action==='preview')return this.preview(input.direction);
    let plan: ReturnType<typeof this.reviews.get>;
    if(input.reviewToken){
      plan=this.reviews.get(input.reviewToken);
      if(!plan || plan.review.direction!==action || plan.revision!==this.board.revision || Date.now()-plan.created>600000)throw new Error('This review is out of date. Review changes again.');
      if(!Array.isArray(input.issueIds) || input.issueIds.some((id:string)=>!plan!.review.rows.some(r=>r.id===id)))throw new Error('Choose issues from this review.');
      this.reviews.delete(input.reviewToken);
    }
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
          labelIds: [],
          assignee: "",
          baseline: null,
          conflicts: [],
        });
      } else if (action === "edit") {
        const i = this.find(input.id);
        if(i.inactive)throw new Error("This ticket is inactive. Restore it before editing; archived or trashed tickets must be restored in Linear first.");
        if (input.expected) {
          for (const field of [...fields, "teamId"] as const) {
            if (
              input[field] !== undefined &&
              (!(field in input.expected) ||
                (!sameValue(input.expected[field], i[field]) &&
                  !sameValue(input[field], i[field])))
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
          if (i.teamId !== input.teamId) { i.stateId = "";i.labelIds=[];i.labels=[]; }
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
        if(input.labelIds!==undefined){
          const catalog=team?.labels ?? [];
          if(input.labelIds.some((id:string)=>!catalog.some(l=>l.id===id) && !previous.issues.find(p=>p.id===i.id)?.labelIds?.includes(id)))throw new Error('Choose labels belonging to this issue’s team. Pull to refresh labels.');
          i.labelIds=[...new Set<string>(input.labelIds)];
          i.labels=i.labelIds.map(id=>catalog.find(l=>l.id===id)?.name ?? previous.issues.find(p=>p.id===i.id)?.labels[previous.issues.find(p=>p.id===i.id)!.labelIds!.indexOf(id)] ?? id);
        }
        i.status =
          this.board.teams
            .find((t) => t.id === i.teamId)
            ?.states.find((s) => s.id === i.stateId)?.name || i.status;
      } else if (action === "resolve") {
        const i = this.find(input.id);
        if(i.inactive)throw new Error("This ticket is inactive. Restore it before resolving edits.");
        if (!i.remote) throw new Error("No conflict to resolve");
        if (!["local", "remote"].includes(input.choice))
          throw new Error("Choose local or remote values explicitly.");
        for (const f of i.conflicts)
          if (input.choice === "remote") (i as any)[f] = i.remote[f];
        if(i.conflicts.includes('labelIds') && input.choice==='remote')i.labels=(i.labelIds??[]).map(id=>this.board.teams.find(t=>t.id===i.teamId)?.labels?.find(l=>l.id===id)?.name??id);
        i.conflicts = [];
        i.remote = undefined;
        i.status =
          this.board.teams
            .find((t) => t.id === i.teamId)
            ?.states.find((s) => s.id === i.stateId)?.name || i.status;
      } else if (action === "remove" || action === "restore") {
        const i=this.find(input.id);
        if(i.inactive && i.inactive!=='local')throw new Error('This ticket is no longer active. Undo cannot restore a completed Linear deletion.');
        if(action==='restore'){i.pendingDelete=false;i.inactive=undefined;}
        else if(i.baseline&&!i.sample)i.pendingDelete=true;
        else i.inactive='local';
      } else if (action === "pull" && plan) {
        const map=new Map(this.board.issues.map(i=>[i.id,i]));
        for(const row of plan.review.rows)if(input.issueIds.includes(row.id)){
          if(row.error && row.operation!=='unavailable')continue;
          let after=structuredClone(row.after);
          if(row.needsResolution){
            const choice=input.resolutions?.[row.id];
            if(!['discard','recover'].includes(choice))throw new Error('Choose discard local edits or recover as a new draft before applying this removal.');
            if(choice==='recover'){
              const draft={...row.before!,id:randomUUID(),identifier:'DRAFT',baseline:null,remote:undefined,conflicts:[],pendingDelete:false,inactive:undefined,removalConflict:undefined,unavailable:false,archivedAt:undefined,autoArchivedAt:undefined,trashed:false};
              map.set(draft.id,draft);
            }
            after={...row.remote!,baseline:values(row.remote!),inactive:remoteRemoval(row.remote!),removalConflict:undefined,pendingDelete:false};
          }
          map.set(row.id,after);
        }
        this.board.issues=[...map.values()];
        this.board.teams=plan.teams;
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
            if(l?.inactive || remoteRemoval(r))continue;
            map.set(r.id, l ? merge(l, r) : { ...r, baseline: values(r) });
          }
          this.board.teams = [...this.board.teams.filter(t => t.workspaceId !== workspaceId), ...teams.map(t => ({ ...t, workspaceId }))];
        }
        this.board.issues = [...map.values()];
      } else if (action === "push") {
        results = [];
        for (let index = 0; index < this.board.issues.length; index++) {
          let i = this.board.issues[index];
          if (i.sample || !dirty(i) || (plan && !input.issueIds.includes(i.id))) continue;
          try {
            if(i.pendingDelete && !plan)throw new Error("Deletion requires a selected row and a valid Push review.");
            if (i.conflicts.length && !i.pendingDelete)
              throw new Error("Resolve conflicts before pushing.");
            if (!i.baseline && !i.teamId)
              throw new Error(
                "Choose a team in issue details before pushing this draft.",
              );
            const client = this.clientFor(i);
            const scoped = (r: Issue): Issue => ({ ...r, workspaceId: i.workspaceId });
            const found = await client.get(i.id);
            let r = found ? scoped(found) : null;
            if(plan){
              const reviewed=plan.review.rows.find(row=>row.id===i.id)!;
              if(reviewed.error)throw new Error(reviewed.error);
              if((!r !== !reviewed.remote) || (r && reviewed.remote && ([...fields,'archivedAt','autoArchivedAt','trashed'] as const).some(f=>!sameValue(r![f],reviewed.remote![f]))))throw new Error('Linear changed since this review. Review again before pushing.');
            }
            if(i.pendingDelete){
              if(!r)throw new Error('Deletion blocked: issue unavailable; check permission in Settings and retry.');
              if(!r.trashed){
                if(remoteRemoval(r))throw new Error('Issue was archived. Pull and review its lifecycle before deleting.');
                await client.assertNoChildren(i.id);
                await client.trash(i.id);
              }
              this.board.issues[index]={...i,pendingDelete:false,inactive:'trashed',trashed:true};
              (results as any[]).push({id:i.id,ok:true});
              await this.save();
              continue;
            }
            if(r && remoteRemoval(r))throw new Error('Issue is archived or trashed. Pull and resolve local edits before pushing.');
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
                if (!sameValue(i[f], i.baseline![f])) patch[f] = i[f];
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
              message: (i.pendingDelete ? "Deletion failed; check permission in Settings and retry. " : "") + (e instanceof Error ? e.message : "Push failed"),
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
  private async preview(direction: 'pull'|'push') {
    if(!['pull','push'].includes(direction))throw new Error('Choose Pull or Push.');
    const review:Review={token:randomUUID(),direction,rows:[]};
    let teams=structuredClone(this.board.teams);
    if(direction==='pull'){
      const selected=this.board.importTeamIds;
      if(selected && !selected.length)throw new Error('Choose at least one import team in Settings.');
      const targets=this.clients.size?[...this.clients].map(([workspaceId,client])=>({workspaceId,client})):[{workspaceId:undefined,client:this.linear}];
      for(const {workspaceId,client} of targets){
        const ids=selected?.filter(id=>teams.some(t=>t.id===id&&t.workspaceId===workspaceId));
        if(ids&&!ids.length)continue;
        const remote=await client.all(ids), nextTeams=await client.teams();
        teams=[...teams.filter(t=>t.workspaceId!==workspaceId),...nextTeams.map(t=>({...t,workspaceId}))];
        const seen=new Set(remote.map(i=>i.id));
        for(const local of this.board.issues.filter(i=>i.baseline&&!i.inactive&&i.workspaceId===workspaceId&&!seen.has(i.id))){
          try{
            const found=await client.get(local.id);
            if(found)remote.push(found);
            else review.rows.push({id:local.id,before:local,after:{...local,unavailable:true},remote:null,conflicts:[],operation:'unavailable'});
          }catch{
            review.rows.push({id:local.id,before:local,after:{...local,unavailable:true},remote:null,conflicts:[],operation:'unavailable'});
          }
        }
        for(const raw of remote){
          if(ids&&!ids.includes(raw.teamId)&&!this.board.issues.some(i=>i.id===raw.id))continue;
          const r={...raw,workspaceId}, local=this.board.issues.find(i=>i.id===r.id);
          if(local?.workspaceId && local.workspaceId!==workspaceId)throw new Error('Issue identity conflicts across workspaces.');
          if(local?.inactive==='local')continue;
          if(local?.inactive && remoteRemoval(r))continue;
          const removal=remoteRemoval(r);
          if(removal){
            if(!local)continue;
            const needsResolution=dirty({...local,pendingDelete:false});
            review.rows.push({id:r.id,before:local,after:{...local,...(needsResolution?{removalConflict:removal}:{inactive:removal,pendingDelete:false}),unavailable:false},remote:r,conflicts:[],operation:removal==='archived'?'archive':'trash',needsResolution});
            continue;
          }
          const after=local?{...merge(local,r),inactive:undefined,unavailable:false}:{...r,baseline:values(r)};
          if(!local || local.inactive || local.unavailable || fields.some(f=>!sameValue(local[f],after[f])) || JSON.stringify(local.labels)!==JSON.stringify(after.labels) || (!local.baseline!==!after.baseline) || (local.baseline&&after.baseline&&fields.some(f=>!sameValue(local.baseline![f],after.baseline![f]))) || JSON.stringify(local.conflicts)!==JSON.stringify(after.conflicts))review.rows.push({id:r.id,before:local??null,after,remote:r,conflicts:after.conflicts,operation:local?.inactive?"restore":undefined});
        }
      }
    } else {
      for(const issue of this.board.issues.filter(i=>!i.sample&&dirty(i))){
        const before=issue.baseline?{...issue,...issue.baseline}:null;
        const row:Review['rows'][number]={id:issue.id,before,after:issue,conflicts:issue.pendingDelete?[]:[...issue.conflicts],operation:issue.pendingDelete?"delete":undefined};
        try{
          row.remote=await this.clientFor(issue).get(issue.id);
          if(issue.baseline&&!row.remote)throw new Error('Issue is unavailable in Linear.');
          if(row.remote && issue.pendingDelete){
            if(!row.remote.trashed){
              if(remoteRemoval(row.remote))throw new Error('Issue is archived. Pull before deleting.');
              await this.clientFor(issue).assertNoChildren(issue.id);
            }
          }else if(row.remote){
            if(remoteRemoval(row.remote))throw new Error('Issue is archived or trashed. Pull to resolve local edits.');
            row.conflicts=merge(issue,row.remote).conflicts;
          }
          if(!issue.baseline&&!issue.teamId)throw new Error('Choose a team before pushing this draft.');
        }catch(e){row.error=e instanceof Error?e.message:'Could not check Linear.';}
        review.rows.push(row);
      }
    }
    for(const [token,plan] of this.reviews)if(Date.now()-plan.created>600000)this.reviews.delete(token);
    while(this.reviews.size>=20)this.reviews.delete(this.reviews.keys().next().value!);
    this.reviews.set(review.token,{revision:this.board.revision,created:Date.now(),review:structuredClone(review),teams});
    return {...this.view(),teams,review};
  }
  private find(id: string) {
    const i = this.board.issues.find((i) => i.id === id);
    if (!i) throw new Error("Issue not found");
    return i;
  }
}
