import { join } from "node:path";
import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  powerSaveBlocker,
  session,
  shell,
  type ContextMenuParams,
  type MenuItemConstructorOptions,
  type WebContents,
} from "electron";
import { CHANNEL, type LibraryChange, type ToldChange } from "../shared/desktop.ts";
import { ChosenFiles, EXTENSIONS } from "./chosen-file.ts";
import { volumeIdOf } from "./drive.ts";
import { registerCalls } from "./ipc.ts";
import { Library } from "./library.ts";
import { allowPermission, allowRequest, decide, decideNewWindow } from "./navigation.ts";
import { LIBRARY_SETTINGS_FILE, startOf, websiteOf } from "./settings.ts";
import { answerSquirrel, squirrelEventOf } from "./squirrel.ts";
import { showsUnreachable, unreachablePage } from "./unreachable.ts";
import { Uploader } from "./uploader.ts";

const PRELOAD = join(__dirname, "../preload/preload.cjs");
const NAME = "Geek-Social-v2";

let window: BrowserWindow | null = null;

const installerEvent = squirrelEventOf(process.argv, process.platform);
if (installerEvent) {
  // The Windows installer started the app to make or remove its shortcuts. It does that and quits; no window opens.
  answerSquirrel(installerEvent, { execPath: process.execPath }).then(
    () => app.quit(),
    (err: unknown) => {
      dialog.showErrorBox(`${NAME} could not finish installing`, err instanceof Error ? err.message : String(err));
      app.exit(1);
    },
  );
} else if (app.requestSingleInstanceLock()) {
  app.enableSandbox();
  // A second start brings the open window forward instead of opening another.
  app.on("second-instance", show);
  app.on("activate", show);
  app.on("web-contents-created", (_, contents) => guard(contents));
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(begin)
    .catch((err: unknown) => {
      dialog.showErrorBox(`${NAME} could not start`, err instanceof Error ? err.message : String(err));
      app.exit(1);
    });
} else {
  app.quit();
}

function begin(): void {
  const packaged = app.isPackaged;
  const website = websiteOf(packaged);
  const files = new ChosenFiles({ ask: askForMedia });
  const uploader = new Uploader({
    files,
    progress: (now) => window?.webContents.send(CHANNEL.uploadProgress, now),
    awake: keptAwake,
  });
  const library = new Library({
    // The app's own folder, never the library: nothing but original media is written there.
    settingsFile: join(app.getPath("userData"), LIBRARY_SETTINGS_FILE),
    askFolder: askForLibraryFolder,
    askFolderIn: askForFolderIn,
    volumeIdOf: (folder) => volumeIdOf(folder, process.platform),
    files,
    tell: (watchId: string, change: LibraryChange) => window?.webContents.send(CHANNEL.libraryChange, { watchId, change } satisfies ToldChange),
    // macOS mounts every drive in /Volumes, and says when one comes or goes. Windows has no such folder: the page checks again
    // when the window regains focus.
    volumes: process.platform === "darwin" ? "/Volumes" : null,
    trouble: (message) => dialog.showErrorBox(`${NAME} cannot follow the Media Library`, message),
    temporary: app.getPath("temp"),
  });

  const start = startOf(packaged);
  const unreachable = unreachablePage(start);
  limitSession(packaged, unreachable);
  registerCalls((channel, handler) => ipcMain.handle(channel, handler), { website: new URL(website).origin, files, uploader, library });
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu()));
  openWindow(uploader, library, start, unreachable);
}

/**
 * Every page the app shows is held to one policy (navigation.ts): a navigation, its redirects (the sign-in's 302s) and a frame's
 * navigation either stay, open in the computer's browser, or are refused; a new window is never opened in the app. Right-click
 * offers the editing commands.
 */
function guard(contents: WebContents): void {
  const packaged = app.isPackaged;
  const go = (event: Electron.Event, url: string, mainFrame: boolean) => {
    const move = decide(url, { packaged, mainFrame });
    if (move === "stay") return;
    event.preventDefault();
    if (move === "browser") openInBrowser(url);
  };
  // will-navigate is the main frame's; will-frame-navigate is heard here for the frames inside a page only, so a main-frame move
  // is decided, and opened, once.
  contents.on("will-navigate", (event) => go(event, event.url, true));
  contents.on("will-redirect", (event) => go(event, event.url, event.isMainFrame));
  contents.on("will-frame-navigate", (event) => {
    if (!event.isMainFrame) go(event, event.url, false);
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (decideNewWindow(url, packaged) === "browser") openInBrowser(url);
    return { action: "deny" };
  });
  contents.on("context-menu", (_, params) => editingMenu(params).popup());
}

/**
 * The window's session: requests only to the website and GeekOAuth, and the app's own page for when they cannot be reached; and no
 * permission but the website's writing to the clipboard.
 */
function limitSession(packaged: boolean, unreachable: string): void {
  const own = session.defaultSession;
  own.webRequest.onBeforeRequest((details, answer) => answer({ cancel: details.url !== unreachable && !allowRequest(details.url, packaged) }));
  own.setPermissionRequestHandler((_, permission, answer, details) => answer(allowPermission(permission, details.requestingUrl, packaged)));
  own.setPermissionCheckHandler((_, permission, requestingOrigin) => allowPermission(permission, requestingOrigin, packaged));
}

function openWindow(uploader: Uploader, library: Library, start: string, unreachable: string): void {
  const opened = new BrowserWindow({
    title: NAME,
    width: 1280,
    height: 860,
    minWidth: 720,
    minHeight: 560,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#16181d" : "#f6f7f9",
    // The window names no partition, so it uses session.defaultSession, the one limitSession holds to the policy.
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, devTools: !app.isPackaged },
  });
  window = opened;
  opened.once("ready-to-show", () => opened.show());
  opened.on("closed", () => {
    window = null;
    library.unwatchAll();
  });
  // The page's watches go with its renderer; a page that loads again asks anew.
  opened.webContents.on("render-process-gone", () => library.unwatchAll());
  opened.on("close", (event) => {
    if (uploader.busy) {
      const choice = dialog.showMessageBoxSync(opened, {
        type: "question",
        message: "A file is being uploaded.",
        detail: `If you close ${NAME} now, the upload stops and the file is not stored.`,
        buttons: ["Keep uploading", "Close"],
        defaultId: 0,
        cancelId: 0,
      });
      if (choice === 0) return event.preventDefault();
      uploader.cancel();
    }
    if (library.saving) {
      // A save stopped part way removes its hidden temporary file from the library before the window closes.
      event.preventDefault();
      library.cancelSaves().then(
        () => opened.close(),
        (err: unknown) => {
          dialog.showErrorBox(`${NAME} could not stop saving into the Media Library`, err instanceof Error ? err.message : String(err));
          opened.destroy();
        },
      );
    }
  });
  // The website out of reach, at the start or later, shows the app's own page saying so, with Reload, never a blank window.
  opened.webContents.on("did-fail-load", (_event, errorCode, _description, address, isMainFrame) => {
    if (!showsUnreachable({ errorCode, isMainFrame, address }, unreachable)) return;
    opened.loadURL(unreachable).catch(() => undefined);
    opened.show();
  });
  // A first load that fails is answered by did-fail-load, which shows the page.
  opened.loadURL(start).catch(() => undefined);
}

function show(): void {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function openInBrowser(url: string): void {
  shell.openExternal(url).catch((err: unknown) => {
    dialog.showErrorBox("The page could not be opened in your browser", err instanceof Error ? err.message : String(err));
  });
}

/** The Edit menu's roles are on every platform, so Cmd/Ctrl+C, V, X and A work in the website. */
function menu(): MenuItemConstructorOptions[] {
  const common: MenuItemConstructorOptions[] = [{ role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }];
  return process.platform === "darwin" ? [{ role: "appMenu" }, ...common] : [{ role: "fileMenu" }, ...common];
}

/** Cut, Copy, Paste and Select All, each offered where the page says it can be done. */
function editingMenu(params: ContextMenuParams): Menu {
  const flags = params.editFlags;
  return Menu.buildFromTemplate([
    { role: "cut", enabled: flags.canCut },
    { role: "copy", enabled: flags.canCopy },
    { role: "paste", enabled: flags.canPaste },
    { type: "separator" },
    { role: "selectAll", enabled: flags.canSelectAll },
  ]);
}

async function askForMedia(): Promise<string | null> {
  return askForPath({
    title: "Choose a file to upload",
    buttonLabel: "Choose",
    properties: ["openFile"],
    filters: [
      { name: "Videos, images and PDFs", extensions: [...EXTENSIONS.video, ...EXTENSIONS.image, ...EXTENSIONS.pdf] },
      { name: "Videos", extensions: [...EXTENSIONS.video] },
      { name: "Images", extensions: [...EXTENSIONS.image] },
      { name: "PDFs", extensions: [...EXTENSIONS.pdf] },
    ],
  });
}

/** The app's own folder window: the only way a folder becomes the Media Library on this computer. */
async function askForLibraryFolder(): Promise<string | null> {
  return askForPath({
    title: "Choose the Media Library's folder",
    message: "Videos, images, documents and ads are kept in their own folders inside it.",
    buttonLabel: "Choose",
    properties: ["openDirectory", "createDirectory"],
  });
}

/** The app's folder window opened inside the library, to choose the folder the logos are kept in. */
async function askForFolderIn(start: string): Promise<string | null> {
  return askForPath({
    title: "Choose your Logos folder",
    message: "Choose the folder inside your Media Library your logos are in.",
    buttonLabel: "Choose",
    defaultPath: start,
    properties: ["openDirectory", "createDirectory"],
  });
}

async function askForPath(options: Electron.OpenDialogOptions): Promise<string | null> {
  const answer = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  return answer.canceled ? null : (answer.filePaths[0] ?? null);
}

/** The computer does not go to sleep while a file is being uploaded. */
async function keptAwake<T>(work: () => Promise<T>): Promise<T> {
  const blocker = powerSaveBlocker.start("prevent-app-suspension");
  try {
    return await work();
  } finally {
    powerSaveBlocker.stop(blocker);
  }
}
