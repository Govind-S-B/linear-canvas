export type MapPoint = { x: number; y: number };
export type MapBounds = MapPoint & { w: number; h: number };
export type Projection = {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
};

export function mapProjection(
  bounds: MapBounds,
  width = 240,
  height = 140,
  padding = 12,
): Projection {
  const scale = Math.min(
    (width - padding * 2) / Math.max(bounds.w, 1),
    (height - padding * 2) / Math.max(bounds.h, 1),
  );
  return {
    scale,
    offsetX: (width - bounds.w * scale) / 2 - bounds.x * scale,
    offsetY: (height - bounds.h * scale) / 2 - bounds.y * scale,
    width,
    height,
  };
}
export function toMap(point: MapPoint, p: Projection): MapPoint {
  return { x: point.x * p.scale + p.offsetX, y: point.y * p.scale + p.offsetY };
}
export function toWorld(point: MapPoint, p: Projection): MapPoint {
  return {
    x: (point.x - p.offsetX) / p.scale,
    y: (point.y - p.offsetY) / p.scale,
  };
}
export function projectBounds(bounds: MapBounds, p: Projection): MapBounds {
  return { ...toMap(bounds, p), w: bounds.w * p.scale, h: bounds.h * p.scale };
}
export function grabOffset(point: MapPoint, viewport: MapBounds): MapPoint {
  const inside =
    point.x >= viewport.x &&
    point.x <= viewport.x + viewport.w &&
    point.y >= viewport.y &&
    point.y <= viewport.y + viewport.h;
  return inside
    ? {
        x: viewport.x + viewport.w / 2 - point.x,
        y: viewport.y + viewport.h / 2 - point.y,
      }
    : { x: 0, y: 0 };
}
export function dragCenter(
  point: MapPoint,
  projection: Projection,
  offset: MapPoint,
): MapPoint {
  const world = toWorld(
    {
      x: Math.max(0, Math.min(projection.width, point.x)),
      y: Math.max(0, Math.min(projection.height, point.y)),
    },
    projection,
  );
  return { x: world.x + offset.x, y: world.y + offset.y };
}
