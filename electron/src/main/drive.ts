import { execFile } from "node:child_process";
import { posix, win32 } from "node:path";
import { codeOf } from "./errors.ts";

/**
 * The identity of the drive a folder is on, so another drive mounted at the same path is never taken for it: macOS's Volume UUID,
 * Windows' volume GUID. Each is asked of the system's own tool, started directly with its arguments and never through a shell, so
 * no path is ever read as a command.
 */

/** Why a drive's identity could not be had. Its message is said to the person and never holds a path. */
export class DriveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriveError";
  }
}

export interface RunOptions {
  env?: NodeJS.ProcessEnv;
}

/** Starts a program with its arguments, and answers what it wrote, or rejects as execFile does. */
export type Run = (file: string, args: readonly string[], options: RunOptions) => Promise<string>;

/** How long one of the system's tools may take: a drive asleep can take a while to answer. */
export const TOOL_WAIT_MS = 60_000;

const runFile: Run = (file, args, options) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { env: options.env, encoding: "utf8", windowsHide: true, timeout: TOOL_WAIT_MS, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (!err) return resolve(stdout);
      // What is said of the failure is its exit code, the system's code, or that it was stopped; never its words, which can
      // hold the path.
      reject(Object.assign(new Error("The program failed."), { code: err.code, killed: err.killed }));
    });
  });

/** Where the folder's path is handed to PowerShell: in its environment, so it is a value and never part of the command. */
export const FOLDER_VARIABLE = "GEEK_SOCIAL_V2_FOLDER";
/** Asks Windows for the volume holding the folder named in the environment, and writes its UniqueId. A failure ends it with code 1. */
export const POWERSHELL_COMMAND = `$ErrorActionPreference = 'Stop'; (Get-Volume -FilePath $env:${FOLDER_VARIABLE}).UniqueId`;

/** The identity of the drive `folder` is on. `folder` is an absolute path to a folder that exists. */
export async function volumeIdOf(folder: string, platform: NodeJS.Platform, run: Run = runFile): Promise<string> {
  const absolute = platform === "win32" ? win32.isAbsolute(folder) : posix.isAbsolute(folder);
  if (!absolute) throw new DriveError("The library's folder is not a whole path, so its drive cannot be known.");
  if (platform === "darwin") {
    const mountPoint = mountPointFromDf(await ran(run, "df", "/bin/df", ["-P", folder], {}));
    return volumeUuidFromPlist(await ran(run, "diskutil", "/usr/sbin/diskutil", ["info", "-plist", mountPoint], {}), mountPoint);
  }
  if (platform === "win32") {
    const powershell = win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const output = await ran(run, "PowerShell", powershell, ["-NoProfile", "-NonInteractive", "-Command", POWERSHELL_COMMAND], {
      env: { ...process.env, [FOLDER_VARIABLE]: folder },
    });
    return volumeGuidFromPowerShell(output);
  }
  throw new DriveError("The Media Library knows a drive by its identity on macOS and Windows only.");
}

async function ran(run: Run, name: string, file: string, args: readonly string[], options: RunOptions): Promise<string> {
  try {
    return await run(file, args, options);
  } catch (err) {
    // A program that ran and failed has an exit code; one that could not be started has the system's code. Its own words can
    // hold the path, so they are never said.
    const exit = err && typeof err === "object" ? (err as { code?: unknown; killed?: unknown }) : {};
    const how = exit.killed === true ? "did not answer in time" : typeof exit.code === "number" ? `ended with code ${exit.code}` : `could not be started (${codeOf(err)})`;
    throw new DriveError(`The drive's identity could not be read: ${name} ${how}.`);
  }
}

/**
 * The mount point in `df -P`'s answer for one path: the last column, which may hold spaces, after the four counts and the
 * capacity. The device in the first column may hold spaces too (a network share), which is why the counts anchor the line.
 */
export function mountPointFromDf(output: string): string {
  const lines = output.split("\n").filter((line) => line.trim() !== "");
  const match = lines.length === 2 ? /^(.+?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+%|-)\s+(\/.*)$/.exec(lines[1]) : null;
  if (!match) throw new DriveError("The drive's identity could not be read: df answered in a form the app does not know.");
  return match[6];
}

const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

/** The Volume UUID in `diskutil info -plist`'s answer for the volume mounted at `mountPoint`. */
export function volumeUuidFromPlist(plist: string, mountPoint: string): string {
  let info: PlistValue;
  try {
    info = parsePlist(plist);
  } catch {
    throw new DriveError("The drive's identity could not be read: diskutil answered in a form the app does not know.");
  }
  if (!isDict(info)) throw new DriveError("The drive's identity could not be read: diskutil answered in a form the app does not know.");
  if (info.Error === true) throw new DriveError("The drive's identity could not be read: diskutil could not find the drive.");
  if (info.MountPoint !== mountPoint) throw new DriveError("The drive's identity could not be read: diskutil described another volume than the folder's.");
  const uuid = info.VolumeUUID;
  if (typeof uuid !== "string" || !UUID.test(uuid)) {
    throw new DriveError("This folder's drive has no Volume UUID (a network drive has none), so it cannot hold the Media Library. Choose a folder on a drive of this Mac or one plugged into it.");
  }
  return uuid;
}

const VOLUME_GUID = /^\\\\\?\\Volume\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}\\$/i;

/** The volume GUID path PowerShell wrote for `(Get-Volume -FilePath ...).UniqueId`: `\\?\Volume{...}\`. */
export function volumeGuidFromPowerShell(output: string): string {
  const answer = output.trim();
  if (!VOLUME_GUID.test(answer)) {
    throw new DriveError("This folder's drive has no volume GUID Windows can give (a network drive has none), so it cannot hold the Media Library. Choose a folder on a drive of this computer or one plugged into it.");
  }
  return answer;
}

/** A property list's values, as far as diskutil writes them. */
type PlistValue = string | number | boolean | PlistValue[] | { [key: string]: PlistValue };

function isDict(value: PlistValue): value is { [key: string]: PlistValue } {
  return typeof value === "object" && !Array.isArray(value);
}

type Token = { kind: "open" | "close" | "empty"; name: string } | { kind: "text"; text: string };

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) return String.fromCodePoint(parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(parseInt(entity.slice(1), 10));
    return ENTITIES[entity.toLowerCase()] ?? "";
  });
}

function tokens(xml: string): Token[] {
  const body = xml.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[^>]*>/i, "").replace(/<!--[\s\S]*?-->/g, "");
  const found: Token[] = [];
  const tag = /<(\/?)([A-Za-z]+)[^>]*?(\/?)>/g;
  let at = 0;
  for (const match of body.matchAll(tag)) {
    const text = body.slice(at, match.index);
    if (text.trim() !== "") found.push({ kind: "text", text: decode(text) });
    found.push({ kind: match[1] ? "close" : match[3] ? "empty" : "open", name: match[2] });
    at = match.index + match[0].length;
  }
  if (body.slice(at).trim() !== "") throw new Error("text after the property list");
  return found;
}

/** A property list in Apple's XML form, read into its values. Anything it does not know is refused. */
export function parsePlist(xml: string): PlistValue {
  const list = tokens(xml);
  let at = 0;
  const next = (): Token => {
    const token = list[at++];
    if (!token) throw new Error("the property list ended early");
    return token;
  };
  const expectClose = (name: string) => {
    const token = next();
    if (token.kind !== "close" || token.name !== name) throw new Error(`expected </${name}>`);
  };
  const textUntil = (name: string): string => {
    const token = next();
    if (token.kind === "close" && token.name === name) return "";
    if (token.kind !== "text") throw new Error(`expected the text of <${name}>`);
    expectClose(name);
    return token.text;
  };
  const value = (token: Token): PlistValue => {
    if (token.kind === "text" || token.kind === "close") throw new Error("expected a value");
    if (token.kind === "empty") {
      if (token.name === "true") return true;
      if (token.name === "false") return false;
      if (token.name === "string" || token.name === "data") return "";
      if (token.name === "dict") return {};
      if (token.name === "array") return [];
      throw new Error(`unknown <${token.name}/>`);
    }
    switch (token.name) {
      case "string":
      case "date":
      case "data":
        return textUntil(token.name);
      case "integer":
      case "real": {
        const number = Number(textUntil(token.name));
        if (!Number.isFinite(number)) throw new Error("a number that is not one");
        return number;
      }
      case "array": {
        const items: PlistValue[] = [];
        for (let item = next(); !(item.kind === "close" && item.name === "array"); item = next()) items.push(value(item));
        return items;
      }
      case "dict": {
        // No prototype, so a key named __proto__ is a key like any other.
        const dict = Object.create(null) as { [key: string]: PlistValue };
        for (let key = next(); !(key.kind === "close" && key.name === "dict"); key = next()) {
          if (key.kind !== "open" || key.name !== "key") throw new Error("expected <key>");
          dict[textUntil("key")] = value(next());
        }
        return dict;
      }
      default:
        throw new Error(`unknown <${token.name}>`);
    }
  };
  const root = next();
  if (root.kind !== "open" || root.name !== "plist") throw new Error("expected <plist>");
  const answer = value(next());
  expectClose("plist");
  if (at !== list.length) throw new Error("more after </plist>");
  return answer;
}
