import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Store } from "../server/store.js";
import { Linear } from "../server/linear.js";
import { values, type Issue } from "../src/types.js";
function fixture(name: string) {
  const workspace = { id: randomUUID(), name };
  const team = { id: randomUUID(), name: "Engineering", key: "ENG", states: [{ id: randomUUID(), name: "Todo" }] };
  const issue: Issue = { id: randomUUID(), identifier: "ENG-1", title: `[TEST] ${name}`, description: "", priority: 0, teamId: team.id, stateId: team.states[0].id, status: "Todo", labels: [], assignee: "", baseline: null, conflicts: [] };
  const remote = new Map([[issue.id, issue]]);
  const calls: { kind: string; id?: string; teams?: string[] }[] = [];
  const api = {
    connected: true,
    teams: async () => [team],
    all: async (teams?: string[]) => { calls.push({ kind: "pull", teams }); return [...remote.values()].map(i => structuredClone(i)); },
    get: async (id: string) => { calls.push({ kind: "get", id }); return structuredClone(remote.get(id) ?? null); },
    create: async (i: Issue) => { calls.push({ kind: "create", id: i.id }); const r = { ...i, stateId: team.states[0].id, identifier: "ENG-2" }; remote.set(i.id, r); return r; },
    update: async (id: string, patch: any) => { calls.push({ kind: "update", id }); assert.ok(remote.has(id), "wrong workspace used"); const r = { ...remote.get(id)!, ...patch }; remote.set(id, r); return r; },
  } as unknown as Linear;
  return { workspace, team, issue, calls, api };
}
async function setup(run: (s: Store, a: ReturnType<typeof fixture>, b: ReturnType<typeof fixture>, path: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "canvas-workspaces-"));
  try {
    const path = join(dir, "board.json");
    const s = await new Store(path, new Linear("")).init(), a = fixture("Workspace A"), b = fixture("Workspace B");
    await s.register(a.workspace, [a.team], a.api);
    await s.register(b.workspace, [b.team], b.api);
    await run(s, a, b, path);
  } finally { await rm(dir, { recursive: true }); }
}
const act = (s: Store, action: string, input: object = {}) => s.run(action, { revision: s.view().revision, ...input });
test("one board imports selected teams across workspaces, preserves layout, and pushes each issue to its source", () => setup(async (s,a,b,path) => {
  await act(s,"preferences", { importTeamIds: [a.team.id,b.team.id], defaultTeamId:b.team.id });
  await s.run("layout", { layoutRevision:0,snapshot:{positions:{kept:true}} });
  await act(s,"pull");
  assert.equal(s.view().issues.length,2);
  assert.deepEqual(s.view().snapshot,{positions:{kept:true}});
  assert.deepEqual(a.calls[0].teams,[a.team.id]);
  assert.deepEqual(b.calls[0].teams,[b.team.id]);
  for(const i of s.view().issues)await act(s,"edit",{id:i.id,title:i.title+" edited"});
  const result: any = await act(s,"push");
  assert.ok(result.results.every((r:any)=>r.ok));
  assert.deepEqual(a.calls.filter(c=>c.kind==="update").map(c=>c.id),[a.issue.id]);
  assert.deepEqual(b.calls.filter(c=>c.kind==="update").map(c=>c.id),[b.issue.id]);
  assert.equal(s.view().issues.find(i=>i.id===a.issue.id)?.workspaceId,a.workspace.id);
  await act(s,"draft",{title:"[TEST] default B"});
  const draft=s.view().issues.at(-1)!;
  assert.equal(draft.teamId,b.team.id);
  await act(s,"push");
  assert.equal(b.calls.filter(c=>c.kind==="create").length,1);
  assert.equal(a.calls.filter(c=>c.kind==="create").length,0);
  await act(s,"preferences",{importTeamIds:[a.team.id]});
  const before=b.calls.length;
  await act(s,"pull");
  assert.equal(b.calls.length,before);
  assert.equal(s.view().issues.length,3);
  const saved=JSON.parse(await readFile(path,"utf8"));
  assert.equal(saved.defaultTeamId,b.team.id);
  assert.deepEqual(saved.importTeamIds,[a.team.id]);
}));
test("missing workspace never falls back to a different credential", () => setup(async (s,a,b,path) => {
  await act(s,"preferences",{importTeamIds:[a.team.id,b.team.id]});await act(s,"pull");
  await act(s,"edit",{id:b.issue.id,title:"[TEST] pending B"});
  const reopened=await new Store(path,a.api).init();
  await reopened.register(a.workspace,[a.team],a.api);
  const result: any=await act(reopened,"push");
  assert.equal(result.results[0].ok,false);
  assert.match(result.results[0].message,/original workspace/);
  assert.equal(a.calls.filter(c=>c.kind==="get").length,0);
}));
test("team override resets draft workspace and status; invalid defaults rejected", () => setup(async(s,a,b)=>{
  await act(s,"draft",{title:"[TEST] override",teamId:a.team.id});
  const id=s.view().issues[0].id;
  await act(s,"edit",{id,teamId:b.team.id});
  assert.equal(s.view().issues[0].workspaceId,b.workspace.id);
  assert.equal(s.view().issues[0].stateId,"");
  await assert.rejects(act(s,"preferences",{defaultTeamId:"missing"}),/connected workspace/);
  await act(s,"push");
  assert.equal(b.calls.filter(c=>c.kind==="create").length,1);
}));
test("a failed second workspace pull rolls back all imports",()=>setup(async(s,a,b)=>{
  await act(s,"preferences",{importTeamIds:[a.team.id,b.team.id]});
  b.api.all=async()=>{throw Error("offline B");};
  await assert.rejects(act(s,"pull"),/offline B/);
  assert.equal(s.view().issues.length,0);
}));
test("legacy issues are assigned only by a verified matching team", async()=>{
 const dir=await mkdtemp(join(tmpdir(),"canvas-legacy-"));
 try{
  const a=fixture("Existing"),b=fixture("Unrelated");
  const s=await new Store(join(dir,"board.json"),a.api).init();
  await act(s,"pull");
  await s.register(b.workspace,[b.team],b.api);
  assert.equal(s.view().issues[0].workspaceId,undefined);
  await s.register(a.workspace,[a.team],a.api);
  assert.equal(s.view().issues[0].workspaceId,a.workspace.id);
  assert.deepEqual(s.view().issues[0].baseline,values(a.issue));
 }finally{await rm(dir,{recursive:true});}
});
test("disconnect retains cards and layout, clears destinations, and cannot push with another key",async()=>{
 const dir=await mkdtemp(join(tmpdir(),'canvas-disconnect-'));
 try{
  const removed:string[]=[],a=fixture('A'),b=fixture('B');
  const s=await new Store(join(dir,'board.json'),new Linear(''),async id=>{removed.push(id);}).init();
  await s.register(a.workspace,[a.team],a.api);await s.register(b.workspace,[b.team],b.api);
  await act(s,'preferences',{defaultTeamId:a.team.id,importTeamIds:[a.team.id,b.team.id]});
  await act(s,'pull');await act(s,'edit',{id:a.issue.id,title:'[TEST] pending edit'});
  await s.run('layout',{layoutRevision:0,snapshot:{positions:{kept:true}}});
  const issues=s.view().issues;
  await act(s,'disconnect',{workspaceId:a.workspace.id});
  assert.deepEqual(removed,[a.workspace.id]);
  assert.deepEqual(s.view().issues,issues);assert.deepEqual(s.view().snapshot,{positions:{kept:true}});
  assert.equal(s.view().defaultTeamId,undefined);assert.deepEqual(s.view().importTeamIds,[b.team.id]);
  assert.equal(s.view().workspaces?.find(w=>w.id===a.workspace.id)?.connected,false);
  await assert.rejects(act(s,'draft',{title:'[TEST] stale destination',teamId:a.team.id}),/choose a team/);
  const result:any=await act(s,'push');
  assert.equal(result.results[0].ok,false);assert.match(result.results[0].message,/original workspace/);
  assert.equal(b.calls.filter(c=>c.kind==='update').length,0);
  await s.register(a.workspace,[a.team],a.api);
  assert.equal(s.view().workspaces?.find(w=>w.id===a.workspace.id)?.connected,true);
  assert.equal(s.view().issues.length,2);
 }finally{await rm(dir,{recursive:true});}
});
