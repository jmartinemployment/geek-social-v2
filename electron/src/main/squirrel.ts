import { spawn as spawnProcess, type ChildProcess } from "node:child_process";
import { basename, dirname, resolve } from "node:path";

/** What the Windows installer (Squirrel) starts the app to do, instead of opening it. */
export type SquirrelEvent = "install" | "updated" | "uninstall" | "obsolete";

const EVENTS: Readonly<Record<string, SquirrelEvent>> = {
  "--squirrel-install": "install",
  "--squirrel-updated": "updated",
  "--squirrel-uninstall": "uninstall",
  "--squirrel-obsolete": "obsolete",
};

/** The installer's event this start is for, or null for an ordinary start. Only Windows has one. */
export function squirrelEventOf(argv: readonly string[], platform: string): SquirrelEvent | null {
  if (platform !== "win32") return null;
  return EVENTS[argv[1] ?? ""] ?? null;
}

export interface SquirrelParts {
  execPath: string;
  /** Makes this copy of the app the one the geek-social-v2-uploader:// link opens. False when Windows did not take it. */
  registerLink: () => boolean;
  unregisterLink: () => boolean;
  spawn?: (command: string, args: string[], options: { detached: boolean }) => Pick<ChildProcess, "once">;
}

/**
 * Does what the installer started the app for: on install and update, the shortcuts and the link; on uninstall, their removal.
 * Both are always tried, so one failing does not leave the other undone. Resolves when both were done, and rejects with every
 * reason when either was not.
 */
export async function answerSquirrel(event: SquirrelEvent, parts: SquirrelParts): Promise<void> {
  if (event === "obsolete") return;
  const leaving = event === "uninstall";
  const failures: string[] = [];
  if (!(leaving ? parts.unregisterLink() : parts.registerLink())) {
    failures.push(leaving ? "Windows did not let the uploader remove its geek-social-v2-uploader:// link." : "Windows did not let the uploader register its geek-social-v2-uploader:// link.");
  }
  const target = basename(parts.execPath);
  const update = resolve(dirname(parts.execPath), "..", "Update.exe");
  const spawn = parts.spawn ?? ((command: string, args: string[], options: { detached: boolean }) => spawnProcess(command, args, options));
  try {
    await new Promise<void>((done, failed) => {
      const child = spawn(update, [leaving ? `--removeShortcut=${target}` : `--createShortcut=${target}`], { detached: true });
      child.once("error", failed);
      child.once("close", (code: number | null) => (code === 0 ? done() : failed(new Error(`The installer's Update.exe ended with code ${code ?? "none"} while ${leaving ? "removing" : "making"} the shortcuts.`))));
    });
  } catch (err) {
    failures.push(err instanceof Error ? err.message : String(err));
  }
  if (failures.length > 0) throw new Error(failures.join(" "));
}
