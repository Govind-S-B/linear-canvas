import type { Bounds } from "./layout";
export type Point = { x: number; y: number };
export type Camera = Point & { z: number };
export const MIN_ZOOM = 0.1, MAX_ZOOM = 5;
export function overviewBounds(shapes: Bounds[], viewport: Bounds): Bounds {
  const all = [...shapes, viewport];
  const left = Math.min(...all.map(b => b.x)), top = Math.min(...all.map(b => b.y));
  const right = Math.max(...all.map(b => b.x + b.w)), bottom = Math.max(...all.map(b => b.y + b.h));
  const w = Math.max(320, (right-left)*1.16, (bottom-top)*1.16*1.6);
  const h = w / 1.6;
  return { x: (left+right-w)/2, y: (top+bottom-h)/2, w, h };
}
export function mapPoint(point: Point, rect: Bounds, frame: Bounds): Point {
  return { x: frame.x+(point.x-rect.x)/rect.w*frame.w, y: frame.y+(point.y-rect.y)/rect.h*frame.h };
}
/** Keep the same page point at the same screen position while zooming. */
export function zoomCamera(camera: Camera, zoom: number, anchor: Point): Camera {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  return { x: (anchor.x+camera.x)*camera.z/z-anchor.x, y: (anchor.y+camera.y)*camera.z/z-anchor.y, z };
}
export function dragCamera(camera: Camera, from: Point, to: Point): Camera {
  return { ...camera, x: camera.x-(to.x-from.x), y: camera.y-(to.y-from.y) };
}
