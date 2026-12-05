import test from "node:test";
import assert from "node:assert/strict";
import { hostSizing } from "../src/hostSizing.js";

test("inline sizing ignores echoed host updates and resizes once on return from fullscreen", () => {
  const modes: string[] = [];
  let requests = 0;
  const update = hostSizing((mode) => modes.push(mode), () => {
    requests++;
    update("inline"); // host acknowledges the size synchronously
  });
  update();
  for (let n = 0; n < 100; n++) update("inline");
  assert.equal(requests, 1);
  update("fullscreen");
  update("fullscreen");
  update("inline");
  assert.equal(requests, 2);
  assert.deepEqual(modes, ["inline", "fullscreen", "inline"]);
});
