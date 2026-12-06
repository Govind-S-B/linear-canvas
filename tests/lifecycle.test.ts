import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from '../server/store';
import {Linear} from '../server/linear';
import {dirty,type Issue} from '../src/types';
import {inputSchema} from '../server/schema';
const act=(s:Store,name:string,input:object={})=>s.run(name,{revision:s.view().revision,...input}) as Promise<any>;
async function fixture(fn:(s:Store,remote:Map<string,Issue>,api:any,writes:string[],path:string)=>Promise<void>){
 const dir=await mkdtemp(join(tmpdir(),'lifecycle-')),path=join(dir,'board.json');
 const remote=new Map<string,Issue>(),writes:string[]=[];
 for(let n=0;n<2;n++){const id=randomUUID();remote.set(id,{id,identifier:`TEST-${n}`,title:`[TEST] ${n}`,description:'',priority:0,teamId:'team',stateId:'done',status:'Done',labels:[],labelIds:[],assignee:'',baseline:null,conflicts:[]});}
 const api={connected:true,all:async()=>structuredClone([...remote.values()].filter(i=>!i.archivedAt&&!i.trashed)),teams:async()=>[{id:'team',name:'Test',states:[{id:'done',name:'Done'}]}],get:async(id:string)=>structuredClone(remote.get(id)??null),assertNoChildren:async(_id:string)=>{},trash:async(id:string)=>{writes.push(id);remote.get(id)!.trashed=true;},update:async()=>{throw Error('unexpected update');}};
 try{const s=await new Store(path,api as unknown as Linear).init();await act(s,'pull');await fn(s,remote,api,writes,path);}finally{await rm(dir,{recursive:true,force:true});}
}
async function preview(s:Store,direction='push'){return (await act(s,'preview',{direction})).review;}
test('linked deletion is recoverable, selected, revision-bound and never bypasses review',()=>fixture(async(s,r,api,writes)=>{
 const [a,b]=s.view().issues;assert.equal(a.status,'Done');assert.equal(a.inactive,undefined);
 await act(s,'remove',{id:a.id});assert.equal(s.view().issues[0].pendingDelete,true);
 const bypass=await act(s,'push');assert.match(bypass.results[0].message,/valid Push review/);assert.equal(writes.length,0);
 await act(s,'restore',{id:a.id});assert.equal(dirty(s.view().issues[0]),false);
 await act(s,'remove',{id:a.id});await act(s,'remove',{id:b.id});
 const p=await preview(s);assert.equal(p.rows[0].operation,'delete');
 await act(s,'push',{reviewToken:p.token,issueIds:[a.id]});assert.deepEqual(writes,[a.id]);assert.equal(s.view().issues[0].inactive,'trashed');assert.equal(s.view().issues[1].pendingDelete,true);
 await assert.rejects(act(s,'restore',{id:a.id}),/cannot restore/);
 await assert.rejects(act(s,'push',{reviewToken:p.token,issueIds:[b.id]}),/out of date/);
}));
test('remote edit after delete review and children appearing after preview block mutation',()=>fixture(async(s,r,api,writes)=>{
 const a=s.view().issues[0];await act(s,'remove',{id:a.id});let p=await preview(s);
 r.get(a.id)!.description='new remote content';let result=await act(s,'push',{reviewToken:p.token,issueIds:[a.id]});assert.match(result.results[0].message,/since this review/);
 p=await preview(s);assert.equal(p.rows[0].remote.description,'new remote content');api.assertNoChildren=async()=>{throw Error('unarchived children');};
 result=await act(s,'push',{reviewToken:p.token,issueIds:[a.id]});assert.match(result.results[0].message,/unarchived children/);assert.equal(writes.length,0);
}));
test('permission failures stay pending while successful and uncertain deletions persist independently',()=>fixture(async(s,r,api,writes,path)=>{
 const [a,b]=s.view().issues;for(const i of [a,b])await act(s,'remove',{id:i.id});
 api.trash=async(id:string)=>{writes.push(id);if(id===b.id)throw Error('permission denied');r.get(id)!.trashed=true;};
 let p=await preview(s);const result=await act(s,'push',{reviewToken:p.token,issueIds:[a.id,b.id]});assert.match(result.results[1].message,/Deletion.*permission.*Settings.*retry/);
 const restarted=await new Store(path,api).init();assert.equal(restarted.view().issues[0].inactive,'trashed');assert.equal(restarted.view().issues[1].pendingDelete,true);
 r.get(b.id)!.trashed=true;p=await preview(restarted);await act(restarted,'push',{reviewToken:p.token,issueIds:[b.id]});assert.deepEqual(writes,[a.id,b.id]);assert.equal(restarted.view().issues[1].inactive,'trashed');
}));
test('incoming archive/trash require explicit conflict resolution; recover retains edits in a new draft only',()=>fixture(async(s,r,api,writes,path)=>{
 const [a,b]=s.view().issues;await act(s,'edit',{id:a.id,title:'[TEST] local edit'});r.get(a.id)!.archivedAt='2026-12-05';r.get(b.id)!.trashed=true;
 let p=await preview(s,'pull');assert.equal(p.rows.find((x:any)=>x.id===a.id).needsResolution,true);
 await assert.rejects(act(s,'pull',{reviewToken:p.token,issueIds:[a.id]}),/discard local edits or recover/);assert.equal(s.view().issues[0].title,'[TEST] local edit');
 p=await preview(s,'pull');await act(s,'pull',{reviewToken:p.token,issueIds:[a.id],resolutions:{[a.id]:'recover'}});
 assert.equal(s.view().issues[0].inactive,'archived');assert.equal(s.view().issues[0].title,a.title);assert.equal(s.view().issues[1].inactive,undefined,'skipped row remains active');
 const draft=s.view().issues.at(-1)!;assert.equal(draft.baseline,null);assert.notEqual(draft.id,a.id);assert.equal(draft.title,'[TEST] local edit');
 const restarted=await new Store(path,api).init();assert.equal(restarted.view().issues[0].inactive,'archived');
 r.get(a.id)!.archivedAt=null;p=await preview(restarted,'pull');await act(restarted,'pull',{reviewToken:p.token,issueIds:[a.id,b.id]});assert.equal(restarted.view().issues[0].inactive,undefined);assert.equal(restarted.view().issues[0].title,a.title);assert.equal(restarted.view().issues[1].inactive,'trashed');assert.equal(writes.length,0);
}));
test('null lookup is unavailable, not deletion, and failed push retains local edits',()=>fixture(async(s,r,api,writes)=>{
 const a=s.view().issues[0];await act(s,'edit',{id:a.id,priority:2});r.delete(a.id);
 const p=await preview(s,'pull');const row=p.rows.find((x:any)=>x.id===a.id);assert.equal(row.operation,'unavailable');await act(s,'pull',{reviewToken:p.token,issueIds:[a.id]});
 assert.equal(s.view().issues[0].unavailable,true);assert.equal(s.view().issues[0].inactive,undefined);assert.equal(s.view().issues[0].priority,2);
 assert.match((await preview(s)).rows[0].error,/unavailable/);assert.equal(writes.length,0);
}));
test('direct lookup normalizes only exact missing-entity errors; recoverable delete is explicit and children paginate',async()=>{
 const calls:any[]=[];let page=0;
 const api=new Linear('fixture',async(_url,init)=>{const body=JSON.parse(init!.body as string);calls.push(body);
 if(body.query.includes('children'))return Response.json({data:{issue:{children:{nodes:page++?[{archivedAt:null,autoArchivedAt:null,trashed:false}]:[{archivedAt:'date'}],pageInfo:{hasNextPage:page===1,endCursor:'next'}}}}});
 if(body.query.includes('issueDelete'))return Response.json({data:{issueDelete:{success:true}}});
 return Response.json({errors:[{message:'Entity not found: Issue',extensions:{code:'INPUT_ERROR'}}]});});
 assert.equal(await api.get('missing'),null);assert.equal(calls[0].variables.id,'missing');await api.trash('id');assert.match(calls[1].query,/permanentlyDelete:false/);
 await assert.rejects(api.assertNoChildren('id'),/unarchived children/);assert.equal(calls.at(-1).variables.after,'next');
 const denied=new Linear('fixture',async()=>Response.json({errors:[{message:'permission denied'}]}));await assert.rejects(denied.get('id'),/permissions/);
 assert.equal(inputSchema.parse({action:'restore',id:randomUUID()}).action,'restore');assert.equal(inputSchema.parse({action:'pull',resolutions:{id:'recover'}}).resolutions!.id,'recover');
});

test('discarded archive edits do not return on reactivation, and ordinary pull cannot bypass removal review',()=>fixture(async(s,r,api,writes)=>{
 const a=s.view().issues[0];await act(s,'edit',{id:a.id,priority:2});r.get(a.id)!.archivedAt='date';
 await act(s,'pull');assert.equal(s.view().issues[0].inactive,undefined);assert.equal(s.view().issues[0].priority,2);
 let p=await preview(s,'pull');await act(s,'pull',{reviewToken:p.token,issueIds:[a.id],resolutions:{[a.id]:'discard'}});
 assert.equal(s.view().issues[0].priority,0);assert.equal(s.view().issues[0].inactive,'archived');
 r.get(a.id)!.archivedAt=null;p=await preview(s,'pull');assert.equal(p.rows.find((row:any)=>row.id===a.id).operation,'restore');await act(s,'pull',{reviewToken:p.token,issueIds:[a.id]});assert.equal(s.view().issues[0].priority,0);assert.equal(writes.length,0);
}));
test('draft deletion persists locally with stable identity and restore never writes remotely',()=>fixture(async(s,r,api,writes,path)=>{
 await act(s,'draft',{title:'[TEST] never pushed',teamId:'team'});const draft=s.view().issues.at(-1)!;
 await act(s,'remove',{id:draft.id});assert.equal((await preview(s)).rows.length,0);
 const restarted=await new Store(path,api).init();assert.equal(restarted.view().issues.at(-1)!.inactive,'local');await act(restarted,'restore',{id:draft.id});assert.equal(restarted.view().issues.at(-1)!.id,draft.id);assert.equal(restarted.view().issues.at(-1)!.inactive,undefined);assert.equal(writes.length,0);
}));
test('unavailable records reconnect through reviewed Pull without losing local edits',()=>fixture(async(s,r,api,writes)=>{
 const a=s.view().issues[0];await act(s,'edit',{id:a.id,priority:2});const remote=r.get(a.id)!;r.delete(a.id);
 let p=await preview(s,'pull');await act(s,'pull',{reviewToken:p.token,issueIds:[a.id]});r.set(a.id,remote);
 p=await preview(s,'pull');await act(s,'pull',{reviewToken:p.token,issueIds:[a.id]});assert.equal(s.view().issues[0].unavailable,false);assert.equal(s.view().issues[0].priority,2);assert.equal(writes.length,0);
}));

test('inactive tickets reject stale edits until explicitly restored',()=>fixture(async(s,r,api,writes)=>{
 const a=s.view().issues[0];r.get(a.id)!.archivedAt='date';const p=await preview(s,'pull');
 await act(s,'pull',{reviewToken:p.token,issueIds:[a.id]});
 await assert.rejects(act(s,'edit',{id:a.id,priority:1,expected:{priority:0}}),/inactive/);
 assert.equal(s.view().issues[0].priority,0);assert.equal(writes.length,0);
}));
