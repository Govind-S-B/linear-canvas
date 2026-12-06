import { forwardRef, useEffect, useRef, useState } from "react";
import { Tldraw as LegacyTldraw, TldrawApp, Rectangle } from "@tldraw/tldraw";
import { IssueCard } from "./LinearIssueShape";
import type { LinearIssueShape } from "./LinearIssueShape";
import { issueEdit, type IssueEdit } from "./issueHistory";
import type { Issue } from "./types";
import { preservePendingIssues, projectionRemoval } from "./nativeLifecycle";
import { Overview } from "./Overview";
import { readPreferences, preferencesKey } from "./canvasPreferences";

// v1 exposes a shared rectangle utility. Keep ordinary rectangles unchanged and
// render issue metadata through the same selectable, draggable shape primitive.
const RectangleComponent: any = Rectangle.Component;
Rectangle.Component = forwardRef<HTMLDivElement, any>((props, ref) => props.shape.issue
  ? <div ref={ref} {...props.events} data-issue-id={props.shape.id.slice(6)} onDoubleClick={event=>{event.stopPropagation();event.currentTarget.dispatchEvent(new CustomEvent('open-issue',{bubbles:true,detail:props.shape.id.slice(6)}));}} style={{position:"absolute",left:"var(--tl-padding)",top:"var(--tl-padding)",width:props.shape.size[0],height:props.shape.size[1],pointerEvents:"all"}}><IssueCard props={props.shape.issue}/></div>
  : <RectangleComponent {...props} ref={ref}/>);
const originalShouldRender = Rectangle.shouldRender;
Rectangle.shouldRender = (a: any, b: any) => a.issue !== b.issue || originalShouldRender(a,b);
export const createShapeId = (id: string) => `shape:${id}`;
const asShape = (s: any): any => s && ({...s, type:s.issue ? "linear-issue" : s.type, x:s.point[0], y:s.point[1], props:s.issue ?? {}});
function box(x:number,y:number,w:number,h:number) {
  return {x,y,w,h,center:{x:x+w/2,y:y+h/2},containsPoint:(p:{x:number;y:number})=>p.x>=x&&p.y>=y&&p.x<=x+w&&p.y<=y+h};
}
export class Editor {
  store: {listen:(fn:()=>void, options:any)=>()=>void; editor:Editor};
  onHistory?: (edit:IssueEdit|undefined,direction:'undo'|'redo')=>Promise<void>;
  onReconcile?:()=>void;
  onDelete?: (ids:string[])=>Promise<void>;
  onLifecycleHistory?: (ids:string[],direction:"undo"|"redo")=>Promise<void>;
  private internalDelete:(ids:string[])=>TldrawApp;
  issueShapes=new Map<string,any>();
  historyBusy=false;
  user = {updateUserPreferences: (_:any)=>{}};
  constructor(public app:TldrawApp, public container:HTMLElement) {
    // Native toolbar buttons capture undo/redo before onMount. Observe the
    // lifecycle callbacks so toolbar, menu and keyboard all use this bridge.
    this.internalDelete=app.delete.bind(app);
    const descendants=(ids:string[]):any[]=>ids.flatMap(id=>{const s:any=app.getShape(id);return s?[s,...descendants(s.children??[])]:[];});
    app.delete=(ids=app.selectedIds)=>{
      if(this.historyBusy)return app;
      const native=app as any;
      const setState=native.setState;
      let lifecycleIds:string[]=[];
      // Inspect the actual native command, including its locked-shape rules,
      // before applying it. Pending deletion never removes ticket geometry.
      native.setState=((command:any,...args:any[])=>{
        lifecycleIds=preservePendingIssues(command,app.page);
        if(lifecycleIds.length)command.linearLifecycle=lifecycleIds;
        return (setState as any).call(app,command,...args);
      });
      try{this.internalDelete(ids);}finally{native.setState=setState;}
      if(lifecycleIds.length){
        this.historyBusy=true;
        void Promise.resolve(this.onDelete?.(lifecycleIds)).finally(()=>{this.historyBusy=false;this.onReconcile?.();}).catch(()=>{});
      }
      return app;
    };
    // The eraser bypasses app.delete. Protect issue cards and groups containing
    // them while retaining native erasing for ordinary drawings.
    const start=app.startSession.bind(app);
    app.startSession=((...args:any[])=>{
      (start as any)(...args);
      const session=app.session as any;
      if(session?.erasableShapes)session.erasableShapes=new Set([...session.erasableShapes].filter((s:any)=>!descendants([s.id]).some(child=>child.issue)));
      return app;
    }) as typeof app.startSession;
    const undo=app.undo.bind(app),redo=app.redo.bind(app);
    const onUndo=app.onUndo.bind(app),onRedo=app.onRedo.bind(app);
    let previousHistory=app.history,undone:any;
    app.useStore.subscribe(()=>{
      const history=app.history;
      if(history.length<previousHistory.length)undone=previousHistory.at(-1);
      previousHistory=history;
    });
    const travel=(command:any,direction:'undo'|'redo')=>{
      if(this.historyBusy)return;
      this.historyBusy=true;app.pause();
      void Promise.resolve(command?.linearLifecycle ? this.onLifecycleHistory?.(command.linearLifecycle,direction) : this.onHistory?.(command?.linearEdit,direction)).catch(()=>{
        app.resume();if(direction==='undo')redo();else undo();
      }).finally(()=>{app.resume();this.historyBusy=false;this.onReconcile?.();});
    };
    app.onUndo=()=>{onUndo();travel(undone,'undo');};
    app.onRedo=()=>{onRedo();travel(app.history.at(-1),'redo');};
    this.store={editor:this,listen:(fn,options)=>app.useStore.subscribe((next,prev)=>{
      if(options.scope === "document") {
        if(next.document.pages!==prev.document.pages || next.document.assets!==prev.document.assets) fn();
      } else if(next.document.pageStates!==prev.document.pageStates) fn();
    })};
  }
  getCamera(){ const c=this.app.camera; return {x:c.point[0],y:c.point[1],z:c.zoom}; }
  setCamera(c:any){this.app.setCamera([c.x,c.y],c.z,"restore");}
  getViewportScreenBounds(){const r=this.container.getBoundingClientRect();return box(r.x,r.y,r.width,r.height);}
  screenToPage(p:{x:number;y:number}){ const r=this.getViewportScreenBounds(), c=this.getCamera();return {x:(p.x-r.x)/c.z-c.x,y:(p.y-r.y)/c.z-c.y}; }
  getViewportPageBounds(){ const r=this.getViewportScreenBounds(),c=this.getCamera(); return box(-c.x,-c.y,r.w/c.z,r.h/c.z); }
  getCurrentPageShapes(){return this.app.shapes.map(asShape);}
  getShape<T = any>(id:string):T|undefined{return asShape(this.app.getShape(id));}
  getShapePageBounds(shape:any){const id=typeof shape==="string"?shape:shape.id;if(!this.app.getShape(id))return;const b=this.app.getShapeBounds(id);return box(b.minX,b.minY,b.width,b.height);}
  createShape<T>(s:any){this.app.patchCreate([{...Rectangle.create({id:s.id,parentId:this.app.currentPageId,point:[s.x,s.y],size:[282,150],childIndex:this.app.shapes.length+1}),issue:{w:282,h:150,...s.props}} as any]);}
  updateShape<T>(s:any){const old:any=this.app.getShape(s.id);this.app.patchState({document:{pages:{[this.app.currentPageId]:{shapes:{[s.id]:{issue:{...old.issue,...s.props}}}}}}} as any);}
  recordIssueEdit(before:Issue,after:Issue){
    const change=issueEdit(before,after),id=createShapeId(before.id);
    if(!Object.keys(change.after).length || !this.app.getShape(id))return;
    this.app.updateShapes({id,issueHistoryNonce:crypto.randomUUID()} as any);
    (this.app.history.at(-1) as any).linearEdit=change;
  }
  restoreIssueShape(id:string){const saved=this.issueShapes.get(id);if(saved&&!this.app.getShape(id))this.app.patchCreate([saved]);}
  deleteShapes(ids:string[]){
    if(!ids.length)return;
    for(const id of ids){const shape=this.app.getShape(id);if(shape)this.issueShapes.set(id,structuredClone({...shape,parentId:this.app.currentPageId}));}
    // Selection, groups, bindings and surviving arrow handles change together.
    this.app.patchState(projectionRemoval(this.app.page,ids,this.app.selectedIds) as any);
  }
  select(id:string){this.app.select(id);}
  selectNone(){this.app.selectNone();}
  getOnlySelectedShapeId(){return this.app.selectedIds.length===1?this.app.selectedIds[0]:undefined;}
  zoomToFit(_:any = {}){this.app.zoomToFit();}
  zoomToBounds(_:any, _options:any){this.app.zoomToSelection();}
}
export function getSnapshot(store:Editor["store"]){return {document:{legacy:structuredClone(store.editor.app.state.document),lifecycleShapes:Object.fromEntries(store.editor.issueShapes)}};}
export function loadSnapshot(store:Editor["store"], snapshot:any){
  const app=store.editor.app;
  store.editor.issueShapes=new Map(Object.entries(snapshot.document?.lifecycleShapes??{}));
  if(snapshot.document?.legacy){app.loadDocument(structuredClone(snapshot.document.legacy));app.selectNone();return;}
  // The live v5 board is backed up before conversion. Refuse unknown drawing
  // types instead of silently discarding them during the one-time migration.
  const records=Object.values(snapshot.document?.store ?? {}) as any[];
  const shapes=records.filter(r=>r.typeName==="shape");
  const unsupported=shapes.filter(s=>s.type!=="linear-issue");
  if(unsupported.length)throw Error("This board contains drawings requiring manual migration. The original board is unchanged.");
  app.deleteAll();
  for(const s of shapes)store.editor.createShape<LinearIssueShape>(s);
  app.selectNone();
  app.history = [];
}
export function useValue<T>(_name:string, read:()=>T, [editor]:[Editor]):T {
  const [,update]=useState(0);
  useEffect(()=>editor.app.useStore.subscribe(()=>update(n=>n+1)),[editor]);
  return read();
}
export function Tldraw({onMount}:{onMount:(editor:Editor)=>void}) {
  const [preferences]=useState(()=>{
    const systemDark=window.matchMedia('(prefers-color-scheme: dark)').matches;
    try{return readPreferences(window.localStorage,systemDark);}catch{return {isDarkMode:systemDark,dockPosition:'bottom' as const};}
  });
  const container=useRef<HTMLDivElement>(null);
  const [editor,setEditor]=useState<Editor>();
  useEffect(()=>{
    if(!editor)return;
    const sync=()=>{
      document.documentElement.dataset.theme=editor.app.settings.isDarkMode ? "dark" : "light";
      document.documentElement.dataset.dock=editor.app.settings.dockPosition;
      try { localStorage.setItem(preferencesKey,JSON.stringify({isDarkMode:editor.app.settings.isDarkMode,dockPosition:editor.app.settings.dockPosition})); } catch {}

    };
    sync();
    return editor.app.useStore.subscribe((next,prev)=>{if(next.settings!==prev.settings)sync();});
  },[editor]);
  return <div className="tl-canvas legacy-canvas" ref={container}>
    <LegacyTldraw darkMode={preferences.isDarkMode} showMultiplayerMenu={false} onMount={app=>{
      app.setSetting("dockPosition",preferences.dockPosition);
      const e=new Editor(app,container.current!);onMount(e);setEditor(e);
    }}/>
    {editor && <Overview editor={editor}/>}
  </div>;
}
