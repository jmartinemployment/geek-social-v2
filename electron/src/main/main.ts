import { join } from "node:path";
import { BrowserWindow, Menu, app, dialog, ipcMain, nativeTheme, powerSaveBlocker, protocol, safeStorage, session, shell, type MenuItemConstructorOptions } from "electron";
import * as oidc from "openid-client";
import { CHANNEL } from "../shared/desktop.ts";
import { ChosenFiles, VIDEO_EXTENSIONS } from "./chosen-file.ts";
import { uploadTokens } from "./geekapi.ts";
import { registerCalls } from "./ipc.ts";
import { LockedFile } from "./locked-file.ts";
import { SCREEN_ORIGIN, SCREEN_SCHEME, answerScreen } from "./screen.ts";
import { CLIENT_ID, DEEP_LINK_SCHEME, ISSUER, LINKS, isOnIssuer } from "./settings.ts";
import { SignIn, keptSignIn } from "./sign-in.ts";
import { answerSquirrel, squirrelEventOf } from "./squirrel.ts";
import { Uploader } from "./uploader.ts";

const SCREEN = join(__dirname, "../screen");
const PRELOAD = join(__dirname, "../preload/preload.cjs");
const NAME = "Geek-Social-v2 Uploader";

let window: BrowserWindow | null = null;

const installerEvent = squirrelEventOf(process.argv, process.platform);
if (installerEvent) {
  // The Windows installer started the app to make or remove its shortcuts and its link. It does that and quits; no window opens.
  answerSquirrel(installerEvent, {
    execPath: process.execPath,
    registerLink: () => app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME),
    unregisterLink: () => app.removeAsDefaultProtocolClient(DEEP_LINK_SCHEME),
  }).then(
    () => app.quit(),
    (err: unknown) => {
      dialog.showErrorBox(`${NAME} could not finish installing`, err instanceof Error ? err.message : String(err));
      app.exit(1);
    },
  );
} else if (app.requestSingleInstanceLock()) {
  app.enableSandbox();
  protocol.registerSchemesAsPrivileged([{ scheme: SCREEN_SCHEME, privileges: { standard: true, secure: true } }]);
  // The geek-social-v2-uploader:// link opens the app, or brings it forward. Nothing in the link is read: on Windows it arrives
  // in the second start's arguments, and on a Mac as open-url, and either way the app is only shown.
  app.on("second-instance", show);
  app.on("open-url", (event) => {
    event.preventDefault();
    show();
  });
  app.on("activate", show);
  app.on("web-contents-created", (_, contents) => {
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.on("will-frame-navigate", (event) => event.preventDefault());
    contents.on("will-attach-webview", (event) => event.preventDefault());
    // The window opens nothing itself. A listed page is opened by name, through the main process.
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
  });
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

async function begin(): Promise<void> {
  const own = (name: string) => join(app.getPath("userData"), name);
  const tell = (channel: string, value: unknown) => window?.webContents.send(channel, value);
  const signIn = new SignIn({
    configuration: () => oidc.discovery(ISSUER, CLIENT_ID, undefined, oidc.None(), { execute: [oidc.enableNonRepudiationChecks] }),
    kept: new LockedFile(own("sign-in.locked"), safeStorage, keptSignIn),
    openBrowser: openSignInPage,
    changed: (state) => {
      tell(CHANNEL.signInChanged, state);
      // Back from the browser: the app comes forward again.
      if (state.kind === "signed-in") show();
    },
  });
  const files = new ChosenFiles({ ask: askForVideo });
  const uploader = new Uploader({
    files,
    askForTicket: uploadTokens((renew) => signIn.accessToken(renew)),
    progress: (now) => tell(CHANNEL.uploadProgress, now),
    awake: keptAwake,
  });

  protocol.handle(SCREEN_SCHEME, (request) => answerScreen(request, SCREEN));
  allowOnlyOurs();
  registerCalls((channel, handler) => ipcMain.handle(channel, handler), {
    signIn,
    files,
    uploader,
    openLink: (name) => shell.openExternal(LINKS[name]),
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu()));
  // What is kept is read before the window asks for it.
  await signIn.open();
  openWindow(uploader);
}

function openWindow(uploader: Uploader): void {
  const opened = new BrowserWindow({
    title: NAME,
    width: 560,
    height: 600,
    minWidth: 420,
    minHeight: 480,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#16181d" : "#f6f7f9",
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, devTools: !app.isPackaged },
  });
  window = opened;
  opened.once("ready-to-show", () => opened.show());
  opened.on("closed", () => {
    window = null;
  });
  opened.on("close", (event) => {
    if (!uploader.busy) return;
    const choice = dialog.showMessageBoxSync(opened, {
      type: "question",
      message: "A video is being uploaded.",
      detail: "If you close the uploader now, the upload stops and the file is not stored.",
      buttons: ["Keep uploading", "Close"],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 0) event.preventDefault();
    else uploader.cancel();
  });
  opened.loadURL(`${SCREEN_ORIGIN}/index.html`).catch((err: unknown) => {
    dialog.showErrorBox(`${NAME} could not open its window`, err instanceof Error ? err.message : String(err));
    app.exit(1);
  });
}

function show(): void {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function menu(): MenuItemConstructorOptions[] {
  return process.platform === "darwin" ? [{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }] : [{ role: "fileMenu" }, { role: "editMenu" }, { role: "windowMenu" }];
}

async function askForVideo(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: "Choose a video to upload",
    buttonLabel: "Choose",
    properties: ["openFile"],
    filters: [{ name: "Videos", extensions: [...VIDEO_EXTENSIONS] }],
  };
  const answer = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  return answer.canceled ? null : (answer.filePaths[0] ?? null);
}

/** Only GeekOAuth's own pages are opened to sign in. */
async function openSignInPage(address: string): Promise<void> {
  if (!isOnIssuer(address)) throw new Error("The sign-in page is not on GeekOAuth, so it was not opened.");
  await shell.openExternal(address);
}

/**
 * The window reaches the app's own files and nothing on the network: GeekOAuth, GeekAPI and the media server are called by the
 * main process alone. The window is granted nothing.
 */
function allowOnlyOurs(): void {
  const ours = new Set([`${SCREEN_SCHEME}:`, "devtools:"]);
  session.defaultSession.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !URL.canParse(details.url) || !ours.has(new URL(details.url).protocol) }));
  session.defaultSession.setPermissionRequestHandler((_, __, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

/** The computer does not go to sleep while a video is being uploaded. */
async function keptAwake<T>(work: () => Promise<T>): Promise<T> {
  const blocker = powerSaveBlocker.start("prevent-app-suspension");
  try {
    return await work();
  } finally {
    powerSaveBlocker.stop(blocker);
  }
}
