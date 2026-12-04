import test from "node:test";
import assert from "node:assert/strict";
import {
  mapProjection,
  toMap,
  toWorld,
  projectBounds,
  grabOffset,
  dragCenter,
} from "../src/minimapMath.js";
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
}
test("projection preserves aspect ratio, pads and round-trips offset/negative bounds", () => {
  for (const bounds of [
    { x: -500, y: 700, w: 1000, h: 200 },
    { x: 10, y: -900, w: 100, h: 1600 },
  ]) {
    const p = mapProjection(bounds);
    const b = projectBounds(bounds, p);
    near(b.w / b.h, bounds.w / bounds.h);
    assert.ok(b.x >= 12 - 1e-8 && b.y >= 12 - 1e-8);
    assert.ok(b.x + b.w <= 228 + 1e-8 && b.y + b.h <= 128 + 1e-8);
    const point = { x: bounds.x + 17, y: bounds.y + 23 };
    const actual = toWorld(toMap(point, p), p);
    near(actual.x, point.x);
    near(actual.y, point.y);
  }
});
test("viewport drag preserves grab offset and repeated stationary events never drift", () => {
  const viewport = { x: 100, y: 100, w: 200, h: 100 };
  const p = mapProjection({ x: 0, y: 0, w: 1000, h: 600 });
  const grab = { x: 125, y: 120 },
    offset = grabOffset(grab, viewport);
  const start = toMap(grab, p);
  const stationary = dragCenter(start, p, offset);
  near(stationary.x, 200);
  near(stationary.y, 150);
  const target = { x: start.x + 30, y: start.y - 10 };
  const expected = dragCenter(target, p, offset);
  for (let n = 0; n < 100; n++) {
    const result = dragCenter(target, p, offset);
    near(result.x, expected.x);
    near(result.y, expected.y);
  }
  near(expected.x, 200 + 30 / p.scale);
  near(expected.y, 150 - 10 / p.scale);
});
test("click outside viewport centers exactly and distant camera does not alter content projection", () => {
  const content = { x: -100, y: -200, w: 800, h: 600 };
  const p = mapProjection(content);
  const click = { x: 400, y: 300 };
  const offset = grabOffset(click, { x: 0, y: -118000, w: 100, h: 100 });
  assert.deepEqual(offset, { x: 0, y: 0 });
  const result = dragCenter(toMap(click, p), p, offset);
  near(result.x, click.x);
  near(result.y, click.y);
  assert.deepEqual(mapProjection(content), p);
});
test("captured drag is bounded outside SVG and degenerate content remains finite", () => {
  const p = mapProjection({ x: 0, y: 0, w: 0, h: 0 });
  const a = dragCenter({ x: 1e12, y: -1e12 }, p, { x: 0, y: 0 });
  const b = toWorld({ x: 240, y: 0 }, p);
  assert.deepEqual(a, b);
  assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y));
});
