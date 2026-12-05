import test from 'node:test';
import assert from 'node:assert/strict';
import { overviewBounds,mapPoint,zoomCamera,dragCamera } from '../src/overviewMath.js';
test('overview frame centers and contains extreme content and viewport with exact aspect ratio',()=>{
 const viewport={x:100,y:200,w:800,h:600},shape={x:-12000,y:-400,w:282,h:150};
 const f=overviewBounds([shape],viewport);
 assert.equal(f.w/f.h,1.6);
 for(const b of [viewport,shape])assert.ok(b.x>=f.x&&b.y>=f.y&&b.x+b.w<=f.x+f.w&&b.y+b.h<=f.y+f.h);
 assert.deepEqual(mapPoint({x:120,y:75},{x:0,y:0,w:240,h:150},f),{x:f.x+f.w/2,y:f.y+f.h/2});
});
test('zoom preserves its screen anchor at fractional zoom and clamps both ends',()=>{
 const c={x:120,y:-900,z:0.45},p={x:400,y:1234};
 for(const zoom of [0.001,0.9,100]){
  const n=zoomCamera(c,zoom,p);
  assert.ok(n.z>=0.1&&n.z<=5);
  assert.ok(Math.abs((p.x+c.x)*c.z-(p.x+n.x)*n.z)<1e-9);
  assert.ok(Math.abs((p.y+c.y)*c.z-(p.y+n.y)*n.z)<1e-9);
 }
});
test('drag preserves the grabbed offset and moves viewport with pointer',()=>{
 const c={x:-100,y:500,z:0.5};
 assert.deepEqual(dragCamera(c,{x:200,y:300},{x:200,y:300}),c);
 assert.deepEqual(dragCamera(c,{x:200,y:300},{x:240,y:270}),{x:-140,y:530,z:0.5});
});
