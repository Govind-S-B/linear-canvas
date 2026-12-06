import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Connections } from "../server/connections.js";
test("connections are verified, additive, privately stored and safely refreshed", async()=>{
 const dir=await mkdtemp(join(tmpdir(),"canvas-keys-")), path=join(dir,"connections.json"), original=globalThis.fetch;
 globalThis.fetch=async(_url,init)=>{
  const key=(init?.headers as Record<string,string>).Authorization;
  if(key==="invalid")return new Response("",{status:401});
  const id=key.startsWith("a-")?"workspace-a":"workspace-b";
  const query=JSON.parse(init!.body as string).query;
  return new Response(JSON.stringify({data:query.includes("issueLabels(")?{issueLabels:{nodes:[],pageInfo:{hasNextPage:false}}}:query.includes("organization{")?{organization:{id,name:id,urlKey:id}}:{teams:{nodes:[{id:`team-${id}`,name:"Team",states:{nodes:[]}}],pageInfo:{hasNextPage:false}}}}));
 };
 try{
  const c=await new Connections(path).init("a-secret");
  await c.add("b-secret");await c.add("a-rotated");
  assert.equal(c.list().length,2);
  assert.ok(!JSON.stringify(c.list()).includes("secret"));
  assert.ok(!JSON.stringify(c.list()).includes("rotated"));
  await assert.rejects(c.add("invalid"),/authorization/);
  assert.equal(c.list().length,2);
  const saved=JSON.parse(await readFile(path,"utf8"));
  assert.equal(saved.find((s:any)=>s.id==="workspace-a").key,"a-rotated");
  assert.equal((await stat(path)).mode & 0o777,0o600);
  const reopened=await new Connections(path).init("unused-legacy-key");
  assert.deepEqual(reopened.list(),c.list());
  await reopened.remove("workspace-a");
  assert.throws(()=>reopened.client("workspace-a"),/original workspace/);
  assert.equal(reopened.list().length,1);
  await reopened.remove("workspace-b");
  const empty=await new Connections(path).init("a-secret");
  assert.deepEqual(empty.list(),[],"a removed key must not return from legacy env on restart");
  assert.equal(await readFile(path,"utf8"),"[]");
 }finally{globalThis.fetch=original;await rm(dir,{recursive:true});}
});
