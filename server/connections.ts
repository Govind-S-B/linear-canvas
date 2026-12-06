import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { Linear } from "./linear.js";
import type { Board } from "../src/types.js";
type SavedConnection = { id: string; name: string; urlKey: string; key: string; teams: Board["teams"] };
/** Credentials are server-only and never included in board/tool responses. */
export class Connections {
  private entries: SavedConnection[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private path: string) {}
  async init(legacyKey?: string) {
    try { this.entries = JSON.parse(await readFile(this.path, "utf8")); }
    catch (e: any) { if (e.code !== "ENOENT") throw e; }
    if (!this.entries.length && legacyKey) await this.add(legacyKey);
    return this;
  }
  list() { return this.entries.map(({ key, teams, ...workspace }) => ({ workspace, teams })); }
  client(id: string) {
    const connection = this.entries.find(c => c.id === id);
    if (!connection) throw new Error("Connect this issue's original workspace before pushing.");
    return new Linear(connection.key);
  }
  add(key: string) {
    const task = this.queue.then(async () => {
      const linear = new Linear(key);
      const [workspace, teams] = await Promise.all([linear.organization(), linear.teams()]);
      const entry = { ...workspace, key, teams };
      const next = [...this.entries.filter(c => c.id !== workspace.id), entry];
      await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
      await writeFile(this.path + ".tmp", JSON.stringify(next), { mode: 0o600 });
      await rename(this.path + ".tmp", this.path);
      this.entries = next;
      return { workspace, teams };
    });
    this.queue = task.catch(() => {});
    return task;
  }
}
