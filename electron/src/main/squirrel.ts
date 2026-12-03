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
  spawn?: (command: string, args: string[], options: { detached: boolean }) => Pick<ChildProcess, "once">;
}

/**
 * Does what the installer started the app for: on install and update, the shortcuts; on uninstall, their removal. Resolves when
 * the installer's Update.exe did it, and rejects with its reason when it did not.
 */
export async function answerSquirrel(event: SquirrelEvent, parts: SquirrelParts): Promise<void> {
  if (event === "obsolete") return;
  const leaving = event === "uninstall";
  const target = basename(parts.execPath);
  const update = resolve(dirname(parts.execPath), "..", "Update.exe");
  const spawn = parts.spawn ?? ((command: string, args: string[], options: { detached: boolean }) => spawnProcess(command, args, options));
  await new Promise<void>((done, failed) => {
    const child = spawn(update, [leaving ? `--removeShortcut=${target}` : `--createShortcut=${target}`], { detached: true });
    child.once("error", failed);
    child.once("close", (code: number | null) =>
      code === 0 ? done() : failed(new Error(`The installer's Update.exe ended with code ${code ?? "none"} while ${leaving ? "removing" : "making"} the shortcuts.`)),
    );
  });
}
