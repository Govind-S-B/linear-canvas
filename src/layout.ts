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
    const x = center.x + ((slot % 4) - 1.5) * (width + gap) - width / 2;
    const y = center.y + Math.floor(slot / 4) * (height + gap) - height / 2;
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
