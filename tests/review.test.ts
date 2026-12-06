import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from '../server/store';
import {Linear} from '../server/linear';
import {dirty,values,sameValue,changeDraft,type Issue} from '../src/types';
import {issueEdit,historyInput} from '../src/issueHistory';
const act=(s:Store,name:string,input:object={})=>s.run(name,{revision:s.view().revision,...input});
async function setup(run:(s:Store,remote:Map<string,Issue>,writes:any[],team:any)=>Promise<void>){
 const dir=await mkdtemp(join(tmpdir(),'canvas-review-'));
 const team={id:randomUUID(),name:'Test',states:[{id:'todo',name:'Todo',type:'unstarted'},{id:'doing',name:'In Progress',type:'started'}],labels:[{id:'label-a',name:'Bug'},{id:'label-b',name:'Feature'}]};
 const remote=new Map<string,Issue>(),writes:any[]=[];
 for(let n=1;n<=2;n++){const id=randomUUID();remote.set(id,{id,identifier:`TEST-${n}`,teamId:team.id,title:`[TEST] issue ${n}`,description:'',stateId:'todo',status:'Todo',priority:0,labelIds:[],labels:[],assignee:'',baseline:null,conflicts:[]});}
 const normalize=(i:Issue)=>({...i,labels:(i.labelIds??[]).map(id=>team.labels.find(l=>l.id===id)!.name),status:team.states.find(s=>s.id===i.stateId)?.name||i.status});
 const api={connected:true,teams:async()=>[team],all:async()=>structuredClone([...remote.values()]),get:async(id:string)=>structuredClone(remote.get(id)??null),update:async(id:string,patch:any)=>{writes.push({id,patch});const i=normalize({...remote.get(id)!,...patch});remote.set(id,i);return structuredClone(i);},create:async(i:Issue)=>{writes.push({id:i.id,create:true});const next=normalize({...i,identifier:'TEST-3',stateId:i.stateId||'todo'});remote.set(i.id,next);return structuredClone(next);}} as unknown as Linear;
 try{const s=await new Store(join(dir,'board.json'),api).init();await run(s,remote,writes,team);}finally{await rm(dir,{recursive:true});}
}
test('pull preview is read-only, skip excludes issues, and applies the exact reviewed snapshot',()=>setup(async(s,remote,writes)=>{
 const preview:any=await act(s,'preview',{direction:'pull'});
 assert.equal(s.view().issues.length,0);assert.equal(s.view().revision,0);
 const row=preview.review.rows[0];remote.get(row.id)!.title='[TEST] changed after review';
 await act(s,'pull',{reviewToken:preview.review.token,issueIds:[row.id]});
 assert.equal(s.view().issues.length,1);assert.equal(s.view().issues[0].title,row.after.title);assert.equal(writes.length,0);
 await assert.rejects(act(s,'pull',{reviewToken:preview.review.token,issueIds:[row.id]}),/out of date/);
}));
test('push preview, field revert, selected writes and stale review protection',()=>setup(async(s,remote,writes)=>{
 await act(s,'pull');const [a,b]=s.view().issues;
 await act(s,'edit',{id:a.id,title:'[TEST] edited',priority:2});await act(s,'edit',{id:b.id,title:'[TEST] skip'});
 const p:any=await act(s,'preview',{direction:'push'});assert.equal(p.review.rows.length,2);assert.equal(writes.length,0);
 await act(s,'edit',{id:a.id,priority:a.priority,expected:{priority:2}});
 await assert.rejects(act(s,'push',{reviewToken:p.review.token,issueIds:[a.id]}),/out of date/);
 const next:any=await act(s,'preview',{direction:'push'});
 await act(s,'push',{reviewToken:next.review.token,issueIds:[a.id]});
 assert.deepEqual(writes,[{id:a.id,patch:{title:'[TEST] edited'}}]);assert.equal(remote.get(b.id)!.title,b.title);assert.ok(dirty(s.view().issues.find(i=>i.id===b.id)!));
}));
test('a remote edit after review prevents a write, including changes to unrelated fields',()=>setup(async(s,remote,writes)=>{
 await act(s,'pull');const a=s.view().issues[0];await act(s,'edit',{id:a.id,title:'[TEST] local'});
 const p:any=await act(s,'preview',{direction:'push'});remote.get(a.id)!.description='Remote edit';
 const result:any=await act(s,'push',{reviewToken:p.review.token,issueIds:[a.id]});assert.equal(result.results[0].ok,false);assert.match(result.results[0].message,/since this review/);assert.equal(writes.length,0);
}));
test('status and labels undo/redo feed the same dirty fields and push preview',()=>setup(async(s,remote,writes,team)=>{
 await act(s,'pull');const before=s.view().issues[0];
 await act(s,'edit',{id:before.id,stateId:'doing',labelIds:['label-a']});const after=s.view().issues[0];
 assert.deepEqual(after.labels,['Bug']);assert.equal(after.status,'In Progress');
 const edit=issueEdit(before,after);await act(s,'edit',historyInput(edit,'undo'));
 assert.equal(dirty(s.view().issues[0]),false);assert.deepEqual(s.view().issues[0].labels,[]);
 assert.equal((await act(s,'preview',{direction:'push'}) as any).review.rows.length,0);
 await act(s,'edit',historyInput(edit,'redo'));const p:any=await act(s,'preview',{direction:'push'});
 await act(s,'push',{reviewToken:p.review.token,issueIds:[before.id]});assert.deepEqual(writes[0].patch,{stateId:'doing',labelIds:['label-a']});
 await act(s,'edit',historyInput(edit,'undo'));assert.ok(dirty(s.view().issues[0]),'undo after a push becomes a pending inverse update');
 const inverse:any=await act(s,'preview',{direction:'push'});assert.deepEqual(inverse.review.rows[0].after.labelIds,[]);
 await assert.rejects(act(s,'edit',{id:before.id,labelIds:['wrong-team']}),/Choose labels/);
 assert.ok(sameValue(['b','a'],['a','b']));
}));
test('pull conflicts preserve local labels and never mutate Linear',()=>setup(async(s,remote,writes)=>{
 await act(s,'pull');const a=s.view().issues[0];await act(s,'edit',{id:a.id,labelIds:['label-a']});remote.get(a.id)!.labelIds=['label-b'];remote.get(a.id)!.labels=['Feature'];
 const p:any=await act(s,'preview',{direction:'pull'});const row=p.review.rows.find((r:any)=>r.id===a.id);
 assert.deepEqual(row.conflicts,['labelIds']);assert.deepEqual(row.after.labels,['Bug']);
 await act(s,'pull',{reviewToken:p.review.token,issueIds:[a.id]});assert.deepEqual(s.view().issues[0].labelIds,['label-a']);assert.equal(writes.length,0);
}));

test('legacy cards send an explicit empty expected label list over JSON',()=>setup(async(s)=>{
 await act(s,'pull');const issue=s.view().issues[0];delete issue.labelIds;
 const draft=changeDraft(undefined,issue,'labelIds',['label-a']);
 const payload=JSON.parse(JSON.stringify({id:issue.id,...draft.patch,expected:draft.expected}));
 assert.deepEqual(payload.expected.labelIds,[]);await act(s,'edit',payload);assert.deepEqual(s.view().issues[0].labels,['Bug']);
}));

test('restarting with older connection metadata preserves fetched labels and state appearance',()=>setup(async(s,_remote,_writes,team)=>{
 await act(s,'pull');
 await s.register({id:'workspace',name:'Test'},[{id:team.id,name:team.name,states:team.states.map(({id,name}:any)=>({id,name}))}],new Linear(''));
 const saved=s.view().teams.find(t=>t.id===team.id)!;
 assert.deepEqual(saved.labels,team.labels);
 assert.equal(saved.states.find(state=>state.id==='doing')?.type,'started');
}));
