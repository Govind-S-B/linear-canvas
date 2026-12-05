export type Bounds = { x: number; y: number; w: number; h: number };
/** Only choose a position for a newly imported card; never rearrange existing shapes. */
export function nextCardPosition(
  center: { x: number; y: number },
  occupied: Bounds[],
  start = 0,
) {
  const gap = 28,
    width = 282,
    height = 150;
  for (let slot = start; slot < start + occupied.length * 8 + 100; slot++) {
    // Search outward from the requested point, beginning with a centered card.
    const ring = Math.ceil((Math.sqrt(slot + 1) - 1) / 2);
    const side = ring * 2;
    const offset = slot - (side - 1) ** 2;
    const edge = side ? Math.floor(offset / side) : 0;
    const step = side ? offset % side : 0;
    const [column, row] = ring === 0 ? [0, 0]
      : edge === 0 ? [ring, -ring + step]
      : edge === 1 ? [ring - step, ring]
      : edge === 2 ? [-ring, ring - step]
      : [-ring + step, -ring];
    const x = center.x + column * (width + gap) - width / 2;
    const y = center.y + row * (height + gap) - height / 2;
    if (
      !occupied.some(
        (b) =>
          x < b.x + b.w + gap &&
          x + width + gap > b.x &&
          y < b.y + b.h + gap &&
          y + height + gap > b.y,
      )
    )
      return { x, y };
  }
  // Large drawings may cover the candidate grid. Place outside the rightmost bounds.
  return {
    x: Math.max(center.x, ...occupied.map((b) => b.x + b.w)) + gap,
    y: center.y - height / 2,
  };
}
