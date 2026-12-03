import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Entry<T> = { storedAt: number; immutable: boolean; value: T };

/**
 * JSON-file cache. Each entry is one file: <dir>/<namespace>/<sha256(key)>.json.
 * Reads fall back to read-only `fixtureDirs` (same layout), which is how the committed
 * fixture dataset lets a backtest run without an API key.
 */
export class FileCache {
  constructor(
    private readonly dir: string,
    private readonly fixtureDirs: string[] = [],
    private readonly now: () => number = Date.now,
  ) {}

  static keyFile(namespace: string, key: string): string {
    return join(namespace, createHash("sha256").update(key).digest("hex").slice(0, 40) + ".json");
  }

  /** Returns the value if present and fresh. Immutable entries never expire. */
  async get<T>(namespace: string, key: string, ttlMs: number): Promise<T | undefined> {
    const rel = FileCache.keyFile(namespace, key);
    for (const base of [this.dir, ...this.fixtureDirs]) {
      try {
        const e = JSON.parse(await readFile(join(base, rel), "utf8")) as Entry<T>;
        const isFixture = base !== this.dir;
        if (e.immutable || isFixture || this.now() - e.storedAt <= ttlMs) return e.value;
      } catch {
        // missing or unreadable: try next location
      }
    }
    return undefined;
  }

  async set<T>(namespace: string, key: string, value: T, immutable: boolean): Promise<void> {
    const file = join(this.dir, FileCache.keyFile(namespace, key));
    await mkdir(join(file, ".."), { recursive: true });
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    const e: Entry<T> = { storedAt: this.now(), immutable, value };
    await writeFile(tmp, JSON.stringify(e));
    await rename(tmp, file);
  }
}
