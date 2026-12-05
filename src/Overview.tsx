import { useState } from "react";
import { type Editor, useValue } from "./legacyCanvas";
export function Overview({editor}:{editor:Editor}) {
  const [open,setOpen]=useState(false);
  useValue("overview",()=>editor.getCamera(),[editor]);
  const viewport=editor.getViewportPageBounds();
  const shapes=editor.getCurrentPageShapes().map(s=>editor.getShapePageBounds(s)).filter(b=>!!b);
  const bounds=[viewport,...shapes];
  const x=Math.min(...bounds.map(b=>b.x))-60,y=Math.min(...bounds.map(b=>b.y))-60;
  const w=Math.max(...bounds.map(b=>b.x+b.w))-x+60,h=Math.max(...bounds.map(b=>b.y+b.h))-y+60;
  // Match the SVG's aspect ratio so clicks map exactly to page coordinates.
  const width=Math.max(w,h*1.6),height=width/1.6;
  return <div className="overview" onPointerDown={e=>e.stopPropagation()}>
    {open && <svg aria-label="Minimap" role="img" viewBox={`${x} ${y} ${width} ${height}`} onPointerDown={e=>{
      const r=e.currentTarget.getBoundingClientRect();
      const px=x+(e.clientX-r.left)/r.width*width,py=y+(e.clientY-r.top)/r.height*height;
      editor.setCamera({x:viewport.w/2-px,y:viewport.h/2-py,z:editor.getCamera().z});
    }}>
      {shapes.map((b,n)=><rect key={n} x={b.x} y={b.y} width={b.w} height={b.h} fill="#b9bbc9"/>)}
      <rect x={viewport.x} y={viewport.y} width={viewport.w} height={viewport.h} fill="#6463c315" stroke="#6463c3" strokeWidth={width/160}/>
    </svg>}
    <button aria-label="Toggle minimap" aria-expanded={open} onClick={()=>setOpen(!open)}>▧</button>
  </div>;
}
