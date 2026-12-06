import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createMcp } from "../server/mcp.js";
test("MCP initializes, lists app tools, reads bundled UI and invokes safe board read", async () => {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const server = createMcp(async () => ({
    revision: 0,
    issues: [],
    snapshot: null,
    teams: [],
    connected: false,
  }));
  const client = new Client({ name: "fixture-client", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tools = await client.listTools();
    const open = tools.tools.find((t) => t.name === "open_canvas")!;
    assert.equal(open.title, "Linear Canvas");
    assert.deepEqual((open._meta?.["openai/ui"] as any).entrypoints, [
      { type: "global" }, { type: "thread" },
    ]);
    const result = await client.callTool({
      name: "open_canvas",
      arguments: {},
    });
    assert.equal((result.structuredContent as any)?.revision, 0);
    const resource = await client.readResource({
      uri: "ui://linear-canvas/app.html",
    });
    assert.match(String((resource.contents[0] as any).text), /Linear Canvas/);
    assert.equal(resource.contents[0].mimeType, "text/html;profile=mcp-app");
    const csp = (resource.contents[0]._meta as any).ui.csp;
    assert.deepEqual(csp.resourceDomains, ["https://cdn.tldraw.com", "blob:"]);
    assert.deepEqual(csp.connectDomains, ["https://cdn.tldraw.com"]);
    const invalid = await client.callTool({
      name: "canvas_action",
      arguments: { action: "delete_linear_issue" },
    });
    assert.equal(invalid.isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});

test('MCP app actions carry reviewed deletion, restore and archive recovery without dropping fields',async()=>{
 const {Store}=await import('../server/store.js');
 const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {randomUUID}=await import('node:crypto');
 const dir=await mkdtemp(join(tmpdir(),'mcp-lifecycle-'));const id=randomUUID();let writes=0;
 const remote:any={id,identifier:'TEST-1',title:'[TEST] MCP lifecycle',description:'',priority:0,teamId:'team',stateId:'todo',status:'Todo',labels:[],labelIds:[],assignee:'',baseline:null,conflicts:[]};
 const api:any={connected:true,all:async()=>remote.archivedAt?[]:[structuredClone(remote)],get:async()=>structuredClone(remote),teams:async()=>[{id:'team',name:'QA',states:[{id:'todo',name:'Todo'}]}],assertNoChildren:async()=>{},trash:async()=>{writes++;remote.trashed=true;}};
 const store=await new Store(join(dir,'board.json'),api).init();await store.run('pull',{revision:0});
 const [ct,st]=InMemoryTransport.createLinkedPair();const server=createMcp((action,input)=>store.run(action,input));const client=new Client({name:'embedded-fixture',version:'1.0.0'});await server.connect(st);await client.connect(ct);
 const act=async(action:string,extra:object={})=>{const r=await client.callTool({name:'canvas_action',arguments:{action,revision:store.view().revision,...extra}});assert.notEqual(r.isError,true,JSON.stringify(r.content));return r.structuredContent as any;};
 try{
  const tools=await client.listTools();assert.equal(tools.tools.find(t=>t.name==='canvas_action')!.annotations?.destructiveHint,true);
  await act('remove',{id});let p=await act('preview',{direction:'push'});assert.equal(p.review.rows[0].operation,'delete');
  await act('restore',{id});assert.equal(store.view().issues[0].pendingDelete,false);assert.equal(writes,0);
  await act('edit',{id,description:'Retain this draft'});remote.archivedAt='2026-12-05';p=await act('preview',{direction:'pull'});
  const b=await act('pull',{reviewToken:p.review.token,issueIds:[id],resolutions:{[id]:'recover'}});assert.equal(b.issues[0].inactive,'archived');assert.equal(b.issues[1].description,'Retain this draft');assert.equal(b.issues[1].baseline,null);assert.equal(writes,0);
 }finally{await client.close();await server.close();await rm(dir,{recursive:true,force:true});}
});
