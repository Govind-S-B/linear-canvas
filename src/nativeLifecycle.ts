// Adapt the native command before it reaches the store: its deletion patch is
// the authority for lock/group semantics, while pending tickets keep geometry.
export function preservePendingIssues(command:any,page:any) {
 const patch=command.after?.document?.pages?.[page.id];
 if(!patch?.shapes)return [] as string[];
 const removedIssues=Object.keys(patch.shapes).filter(id=>patch.shapes[id]===undefined&&page.shapes[id]?.issue);
 if(!removedIssues.length)return [] as string[];
 const retained=new Set(removedIssues);
 for(const id of removedIssues){
  let parent=page.shapes[id].parentId;
  while(page.shapes[parent]){retained.add(parent);parent=page.shapes[parent].parentId;}
 }
 const survives=(id:string)=>retained.has(id)||!(id in patch.shapes)||patch.shapes[id]!==undefined;
 for(const id of retained){
  const shape=page.shapes[id];
  patch.shapes[id]={...shape,...(shape.children?{children:shape.children.filter(survives)}:{})};
 }
 for(const binding of Object.values(page.bindings) as any[]){
  if(!(binding.id in (patch.bindings??{}))||!survives(binding.fromId)||!survives(binding.toId))continue;
  patch.bindings[binding.id]=binding;
  for(const id of [binding.fromId,binding.toId]){
   const shape=page.shapes[id];
   for(const handle of Object.values(shape?.handles??{}) as any[])if(handle.bindingId===binding.id){
    patch.shapes[id]={...patch.shapes[id],handles:{...patch.shapes[id]?.handles,[handle.id]:{...handle}}};
   }
  }
 }
 return removedIssues.filter(id=>!page.shapes[id].issue.pendingDelete).map(id=>id.slice(6));
}

export function projectionRemoval(page:any,ids:string[],selectedIds:string[]) {
 const removed=new Set(ids),shapes:Record<string,any>={};
 let changed=true;
 while(changed){
  changed=false;
  for(const shape of Object.values(page.shapes) as any[])if(shape.children&&!removed.has(shape.id)&&shape.children.every((id:string)=>removed.has(id))){removed.add(shape.id);changed=true;}
 }
 for(const shape of Object.values(page.shapes) as any[])if(shape.children&&!removed.has(shape.id)&&shape.children.some((id:string)=>removed.has(id)))shapes[shape.id]={children:shape.children.filter((id:string)=>!removed.has(id))};
 const bindings:Record<string,undefined>={};
 for(const binding of Object.values(page.bindings) as any[])if(removed.has(binding.fromId)||removed.has(binding.toId))bindings[binding.id]=undefined;
 for(const shape of Object.values(page.shapes) as any[])if(!removed.has(shape.id)){
  for(const handle of Object.values(shape.handles??{}) as any[])if(handle.bindingId&&handle.bindingId in bindings){
   shapes[shape.id]={...shapes[shape.id],handles:{...shapes[shape.id]?.handles,[handle.id]:{bindingId:undefined}}};
  }
 }
 for(const id of removed)shapes[id]=undefined;
 return {document:{pages:{[page.id]:{shapes,bindings}},pageStates:{[page.id]:{selectedIds:selectedIds.filter(id=>!removed.has(id)),editingId:undefined,hoveredId:undefined}}}};
}
