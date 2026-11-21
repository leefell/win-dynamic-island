import { app } from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import type { HubAction } from "../shared/hub";
export class NativeBridge {
  private child?: ChildProcessWithoutNullStreams;
  private sequence = 0;
  private pending = new Map<
    number,
    { resolve: (v: unknown) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private fail() {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.resolve({ status: "unavailable", items: [] });
    }
    this.pending.clear();
    this.child = undefined;
  }
  request(action: HubAction): Promise<unknown> {
    const file = join(app.getAppPath(), "native-bin", "IslandBridge.exe");
    if (!existsSync(file))
      return Promise.resolve({ status: "unavailable", items: [] });
    if (!this.child) {
      const child = spawn(file, [], { windowsHide: true, stdio: "pipe" });
      this.child = child;
      child.on("error", () => {
        if (this.child === child) this.fail();
      });
      child.on("exit", () => {
        if (this.child === child) this.fail();
      });
      child.stderr.resume();
      createInterface({ input: child.stdout }).on("line", (line) => {
        if (line.length > 2000000) return;
        try {
          const message = JSON.parse(line) as { id: number; result: unknown };
          const p = this.pending.get(message.id);
          if (p) {
            clearTimeout(p.timer);
            this.pending.delete(message.id);
            p.resolve(message.result);
          }
        } catch {
          /* Never log notification content. */
        }
      });
    }
    return new Promise((resolve) => {
      const id = ++this.sequence;
      const timer = setTimeout(
        () => {
          this.pending.delete(id);
          resolve({ status: "unavailable", items: [] });
        },
        action === "notifications-request" ? 120000 : 12000,
      );
      this.pending.set(id, { resolve, timer });
      this.child?.stdin.write(
        JSON.stringify({ id, action }) + "\n",
        (error) => {
          if (error) this.fail();
        },
      );
    });
  }
  close() {
    this.child?.kill();
    this.fail();
  }
}
