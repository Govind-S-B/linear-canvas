import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { type Editor, useValue } from "./legacyCanvas";
import { overviewBounds, mapPoint, zoomCamera, dragCamera, type Camera, type Point } from "./overviewMath";
import type { Bounds } from "./layout";
export function Overview({editor}:{editor:Editor}) {
  const [open,setOpen]=useState(false);
  const toggle=useRef<HTMLButtonElement>(null);
  const [dock,setDock]=useState<HTMLElement | null>(null);
  useEffect(()=>{
    const findDock=()=>setDock(editor.container.querySelector<HTMLElement>('#TD-PrimaryTools'));
    findDock();
    const observer=new MutationObserver(findDock);
    observer.observe(editor.container,{childList:true,subtree:true});
    return ()=>observer.disconnect();
  },[editor]);
  const [dragging,setDragging]=useState(false);
  const [frozen,setFrozen]=useState<Bounds | null>(null);
  const svg=useRef<SVGSVGElement>(null);
  const drag=useRef<{id:number;point:Point;camera:Camera;frame:Bounds} | null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  const animation=useRef<number>();
  useValue("overview",()=>editor.getCamera(),[editor]);
  const side=editor.app.settings.dockPosition;
  const viewport=editor.getViewportPageBounds();
  const shapes=editor.getCurrentPageShapes().map(s=>editor.getShapePageBounds(s)).filter(b=>!!b);
  const frame=frozen ?? overviewBounds(shapes,viewport);
  const latest=useRef({frame,viewport}); latest.current={frame,viewport};
  function cancelAnimation(){if(animation.current!==undefined)cancelAnimationFrame(animation.current);}
  function settle(){clearTimeout(timer.current);timer.current=setTimeout(()=>setFrozen(null),220);}
  function zoom(to:number, animate=true){
    cancelAnimation();
    setFrozen(latest.current.frame); settle();
    const from=editor.getCamera(), anchor=editor.getViewportPageBounds().center;
    const target=zoomCamera(from,to,anchor);
    if(!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches){editor.setCamera(target);return;}
    const start=performance.now();
    const tick=(now:number)=>{
      const t=Math.min(1,(now-start)/150), ease=1-(1-t)**3;
      editor.setCamera(zoomCamera(from,from.z+(target.z-from.z)*ease,anchor));
      if(t<1)animation.current=requestAnimationFrame(tick);
    };
    animation.current=requestAnimationFrame(tick);
  }
  useEffect(()=>()=>{clearTimeout(timer.current);cancelAnimation();},[]);
  useEffect(()=>{
    const element=svg.current;
    if(!element)return;
    const wheel=(event:WheelEvent)=>{
      event.preventDefault();event.stopPropagation();
      if(drag.current)return;
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?140:1);
      zoom(editor.getCamera().z*Math.exp(-Math.max(-100,Math.min(100,delta))*(event.ctrlKey?0.008:0.002)),false);
    };
    element.addEventListener('wheel',wheel,{passive:false});
    return ()=>element.removeEventListener('wheel',wheel);
  },[open,editor,dock]);
  function point(event:{clientX:number;clientY:number}, bounds:Bounds){
    const r=svg.current!.getBoundingClientRect();
    return mapPoint({x:event.clientX,y:event.clientY},{x:r.x,y:r.y,w:r.width,h:r.height},bounds);
  }
  function finish(){drag.current=null;setDragging(false);setFrozen(null);}
  if(!dock)return null;
  return createPortal(<div className="overview" data-side={side} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setOpen(false);toggle.current?.focus();}}} onPointerDown={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    {open && <div className="overview-panel">
      <svg ref={svg} aria-label="Minimap: drag to pan, scroll to zoom" role="img" tabIndex={0}
        className={dragging ? "is-dragging" : ""} viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
        onKeyDown={e=>{
          const step=e.shiftKey?0.5:0.1,c=editor.getCamera(),v=editor.getViewportPageBounds();
          const directions:Record<string,Point>={ArrowLeft:{x:v.w*step,y:0},ArrowRight:{x:-v.w*step,y:0},ArrowUp:{x:0,y:v.h*step},ArrowDown:{x:0,y:-v.h*step}};
          if(directions[e.key]){e.preventDefault();e.stopPropagation();editor.setCamera({...c,x:c.x+directions[e.key].x,y:c.y+directions[e.key].y});}
          if(['+','=','-','0'].includes(e.key)){e.preventDefault();e.stopPropagation();zoom(e.key==='0'?1:c.z*(e.key==='-'?1/1.25:1.25));}
        }}
        onPointerDown={e=>{
          if(e.button!==0)return;
          e.preventDefault();cancelAnimation();clearTimeout(timer.current);
          const p=point(e,frame),v=editor.getViewportPageBounds();
          const inside=p.x>=v.x&&p.x<=v.x+v.w&&p.y>=v.y&&p.y<=v.y+v.h;
          const c=inside?editor.getCamera():{x:v.w/2-p.x,y:v.h/2-p.y,z:editor.getCamera().z};
          setFrozen(frame);drag.current={id:e.pointerId,point:p,camera:c,frame};setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.focus();
          if(!inside)editor.setCamera(c);
        }}
        onPointerMove={e=>{const d=drag.current;if(d&&d.id===e.pointerId)editor.setCamera(dragCamera(d.camera,d.point,point(e,d.frame)));}}
        onPointerUp={e=>{if(drag.current?.id===e.pointerId){e.currentTarget.releasePointerCapture(e.pointerId);finish();}}}
        onPointerCancel={finish} onLostPointerCapture={finish}>
        {shapes.map((b,n)=><rect key={n} x={b.x} y={b.y} width={b.w} height={b.h} rx={Math.min(b.w,b.h)*0.08} className="overview-shape"/>)}
        <path d={`M${frame.x},${frame.y}h${frame.w}v${frame.h}h-${frame.w}Z M${viewport.x},${viewport.y}h${viewport.w}v${viewport.h}h-${viewport.w}Z`} className="overview-mask" fillRule="evenodd" pointerEvents="none"/>
        <rect className="overview-viewport" x={viewport.x} y={viewport.y} width={viewport.w} height={viewport.h}  strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none"/>
      </svg>
      <div className="overview-caption">Drag to pan · Scroll to zoom</div>
    </div>}
    <div className="overview-dock">
      <button ref={toggle} aria-label="Toggle minimap" title={open?"Hide minimap":"Show minimap"} aria-expanded={open} onClick={()=>setOpen(!open)}><span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 7h5v4H7zM14 13h3v4h-3zM7 14h4v3H7z"/></svg></span></button>
    </div>
  </div>,dock);
}
