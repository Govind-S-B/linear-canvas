import test from 'node:test';
import assert from 'node:assert/strict';
import {preservePendingIssues,projectionRemoval} from '../src/nativeLifecycle';
const issue={id:'shape:ticket',parentId:'group',issue:{pendingDelete:false},point:[30,40]};
function fixture(){return {id:'page',shapes:{'shape:ticket':structuredClone(issue),group:{id:'group',parentId:'page',children:['shape:ticket','drawing']},drawing:{id:'drawing',parentId:'group'},arrow:{id:'arrow',parentId:'page',handles:{end:{id:'end',point:[30,40],bindingId:'binding'}}}},bindings:{binding:{id:'binding',fromId:'arrow',toId:'shape:ticket'}}} as any;}
function command(page:any,removed:string[]):any{return {before:{document:{pages:{page:structuredClone(page)}}},after:{document:{pages:{page:{shapes:{...Object.fromEntries(removed.map(id=>[id,undefined])),arrow:{handles:{end:{bindingId:undefined}}}},bindings:{binding:undefined}}}}}};}
// tldraw applies partial records recursively, with undefined removing keys.
function apply(base:any,patch:any):any {
 const next=structuredClone(base);
 for(const [key,value] of Object.entries(patch)){
  if(value===undefined)delete next[key];
  else if(value&&typeof value==='object'&&!Array.isArray(value))next[key]=apply(next[key]??{},value);
  else next[key]=structuredClone(value);
 }
 return next;
}
test('native locked selected cards never create deletion intent even when another selected shape is removed',()=>{
 const page=fixture();page.shapes['shape:ticket'].isLocked=true;
 // Native removeShapesFromPage omits locked selected shapes from its patch.
 const native=command(page,['drawing']);
 assert.deepEqual(preservePendingIssues(native,page),[]);
 assert.equal(native.after.document.pages.page.shapes['shape:ticket'],undefined);
 assert.equal(Object.hasOwn(native.after.document.pages.page.shapes,'shape:ticket'),false);
});
test('pending group deletion preserves card parent and arrow binding; mixed drawing deletion and native Undo/Redo stay coherent',()=>{
 const page=fixture(),native=command(page,['group','shape:ticket','drawing']);
 assert.deepEqual(preservePendingIssues(native,page),['ticket']);
 const pending=apply(page,native.after.document.pages.page);
 assert.equal(pending.shapes['shape:ticket'].parentId,'group');
 assert.deepEqual(pending.shapes['shape:ticket'].point,[30,40]);
 assert.deepEqual(pending.shapes.group.children,['shape:ticket']);
 assert.equal(pending.shapes.drawing,undefined);
 assert.deepEqual(pending.bindings.binding,page.bindings.binding);
 assert.equal(pending.shapes.arrow.handles.end.bindingId,'binding');
 // Review Restore only changes issue metadata: geometry is already intact.
 pending.shapes['shape:ticket'].issue.pendingDelete=false;
 assert.equal(pending.shapes.arrow.handles.end.bindingId,'binding');
 const undone=apply(pending,native.before.document.pages.page);
 assert.deepEqual(undone,page);
 const redone=apply(undone,native.after.document.pages.page);
 assert.deepEqual(redone,pending);
});
test('deleting a card inside a surviving group keeps all original relationships on cancel',()=>{
 const page=fixture(),native=command(page,['shape:ticket']);
 native.after.document.pages.page.shapes.group={children:['drawing']};
 assert.deepEqual(preservePendingIssues(native,page),['ticket']);
 const pending=apply(page,native.after.document.pages.page);
 assert.deepEqual(pending,page);
 page.shapes['shape:ticket'].issue.pendingDelete=true;
 const repeated=command(page,['shape:ticket']);
 assert.deepEqual(preservePendingIssues(repeated,page),[],'repeat Delete adds no new lifecycle intent');
});
test('ordinary drawing deletion remains the native command unchanged',()=>{
 const page=fixture(),native=command(page,['drawing']),before=structuredClone(native);
 assert.deepEqual(preservePendingIssues(native,page),[]);assert.deepEqual(native,before);
});
test('projection atomically removes bindings and clears surviving arrow handles while retaining handle geometry',()=>{
 const page=fixture(),patch=projectionRemoval(page,['shape:ticket'],['shape:ticket','arrow']);
 const next=apply({document:{pages:{page},pageStates:{page:{selectedIds:['shape:ticket','arrow']}}}},patch);
 const after=next.document.pages.page;
 assert.equal(after.bindings.binding,undefined);assert.equal(after.shapes.arrow.handles.end.bindingId,undefined);
 assert.deepEqual(after.shapes.arrow.handles.end.point,[30,40]);
 assert.deepEqual(after.shapes.group.children,['drawing']);assert.deepEqual(next.document.pageStates.page.selectedIds,['arrow']);
 assert.equal(after.shapes['shape:ticket'],undefined);
});
