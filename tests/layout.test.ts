import test from "node:test";
import assert from "node:assert/strict";
import { nextCardPosition, type Bounds } from "../src/layout.js";
test("new cards avoid existing irregular cards and each other beyond six issues", () => {
  const existing: Bounds[] = [
    { x: -350, y: 80, w: 282, h: 150 },
    { x: 345, y: 170, w: 282, h: 150 },
  ];
  const original = structuredClone(existing);
  for (let n = 0; n < 100; n++) {
    const p = nextCardPosition({ x: 0, y: 0 }, existing, n);
    assert.ok(
      existing.every(
        (b) =>
          p.x >= b.x + b.w ||
          p.x + 282 <= b.x ||
          p.y >= b.y + b.h ||
          p.y + 150 <= b.y,
      ),
    );
    existing.push({ ...p, w: 282, h: 150 });
  }
  assert.deepEqual(existing.slice(0, 2), original);
});

test("first imported card is centered at the requested cursor or viewport point", () => {
  for (const center of [{ x: 0, y: 0 }, { x: 1843, y: -721 }]) {
    const position = nextCardPosition(center, []);
    assert.deepEqual(position, { x: center.x - 141, y: center.y - 75 });
  }
});
