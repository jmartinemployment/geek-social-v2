import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DriveError, FOLDER_VARIABLE, POWERSHELL_COMMAND, mountPointFromDf, parsePlist, volumeGuidFromPowerShell, volumeIdOf, volumeUuidFromPlist, type Run } from "./drive.ts";

/**
 * What df and diskutil answered on a Mac with an external library drive in, 3 Dec 2026. The repo is public, so each volume's own
 * identity in them is replaced with a made-up one; Apple's partition-type GUIDs are left as they are.
 */
const captured = (name: string) => readFileSync(join(import.meta.dirname, "..", "test", "captured", name), "utf8");
const SEAGATE_UUID = "0A1B2C3D-4E5F-4061-8273-9A8B7C6D5E4F";
/** The library folder those outputs were captured for. */
const LIBRARY = "/Volumes/Seagate/library";

const plist = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${body}\n</plist>\n`;

test("df's answer gives the folder's mount point: an external drive, and the Mac's own data volume", () => {
  assert.equal(mountPointFromDf(captured("df-seagate-library.txt")), "/Volumes/Seagate");
  assert.equal(mountPointFromDf(captured("df-home.txt")), "/System/Volumes/Data");
});

test("a mount point or a device with spaces in it is read whole", () => {
  const header = "Filesystem   512-blocks     Used  Available Capacity  Mounted on\n";
  assert.equal(mountPointFromDf(`${header}/dev/disk6s1  3906619488 74630128 3831403744     2%    /Volumes/My Drive 2\n`), "/Volumes/My Drive 2");
  assert.equal(mountPointFromDf(`${header}//jeff@nas._smb._tcp.local/Media Share  3906619488 74630128 3831403744  2%  /Volumes/Media Share\n`), "/Volumes/Media Share");
});

test("a df answer in any other form is refused, not guessed at", () => {
  for (const output of ["", "Filesystem 512-blocks Used Available Capacity Mounted on\n", "df: /nowhere: No such file or directory\n", "header\n/dev/disk5s2 lots used free 2% /Volumes/Seagate\n"]) {
    assert.throws(() => mountPointFromDf(output), DriveError, JSON.stringify(output));
  }
});

test("diskutil's property list gives the Volume UUID, after the mount point is checked to be the one asked about", () => {
  assert.equal(volumeUuidFromPlist(captured("diskutil-info-seagate.plist"), "/Volumes/Seagate"), SEAGATE_UUID);
  assert.equal(volumeUuidFromPlist(captured("diskutil-info-data.plist"), "/System/Volumes/Data"), "6E5D4C3B-2A19-4876-9543-210FEDCBA987");
  assert.throws(() => volumeUuidFromPlist(captured("diskutil-info-seagate.plist"), "/Volumes/Seagate 1"), /described another volume/);
});

test("diskutil's refusal, a volume with no UUID, and an answer that is not a property list are each said", () => {
  assert.throws(() => volumeUuidFromPlist(captured("diskutil-info-not-a-mount-point.plist"), LIBRARY), /diskutil could not find the drive/);
  const network = plist("<dict>\n\t<key>MountPoint</key>\n\t<string>/Volumes/Media Share</string>\n\t<key>VolumeName</key>\n\t<string>Media Share</string>\n</dict>");
  assert.throws(() => volumeUuidFromPlist(network, "/Volumes/Media Share"), /has no Volume UUID \(a network drive has none\)/);
  const badUuid = plist("<dict><key>MountPoint</key><string>/Volumes/X</string><key>VolumeUUID</key><string>not-a-uuid</string></dict>");
  assert.throws(() => volumeUuidFromPlist(badUuid, "/Volumes/X"), /has no Volume UUID/);
  for (const output of ["", "Could not find disk", plist("<string>alone</string>"), plist("<dict><key>MountPoint</key>"), "<plist><dict><key>A</key><blob/></dict></plist>"]) {
    assert.throws(() => volumeUuidFromPlist(output, "/Volumes/X"), DriveError, JSON.stringify(output).slice(0, 80));
  }
});

test("the property list is read as Apple writes it: nested dicts and arrays, empty elements, numbers, and escaped text", () => {
  const read = parsePlist(
    plist(
      "<dict><key>Stores</key><array><dict><key>Store</key><string>disk4s2</string></dict></array><key>Empty</key><dict/><key>Nothing</key><string/>" +
        "<key>Size</key><integer>2000189177856</integer><key>Yes</key><true/><key>No</key><false/><key>MountPoint</key><string>/Volumes/A &amp; B &lt;1&gt;</string>" +
        "<key>__proto__</key><string>a key like any other</string></dict>",
    ),
  );
  assert.deepEqual(JSON.parse(JSON.stringify(read)), {
    Stores: [{ Store: "disk4s2" }],
    Empty: {},
    Nothing: "",
    Size: 2000189177856,
    Yes: true,
    No: false,
    MountPoint: "/Volumes/A & B <1>",
    ["__proto__"]: "a key like any other",
  });
  assert.equal(volumeUuidFromPlist(plist(`<dict><key>MountPoint</key><string>/Volumes/A &amp; B</string><key>VolumeUUID</key><string>${SEAGATE_UUID}</string></dict>`), "/Volumes/A & B"), SEAGATE_UUID);
});

test("PowerShell's UniqueId is Windows' volume GUID path, and nothing else is taken for one", () => {
  const guid = "\\\\?\\Volume{4c1b02c1-d990-11dc-99ae-806e6f6e6963}\\";
  assert.equal(volumeGuidFromPowerShell(`${guid}\r\n`), guid);
  assert.equal(volumeGuidFromPowerShell(`\uFEFF${guid}\r\n`), guid);
  for (const output of ["", "\r\n", "Get-Volume : No MSFT_Volume objects found with property 'FilePath' equal to 'Z:\\'.", `${guid}\r\n${guid}\r\n`, "\\\\?\\Volume{not-a-guid}\\", "C:\\"]) {
    assert.throws(() => volumeGuidFromPowerShell(output), /has no volume GUID Windows can give/, JSON.stringify(output));
  }
});

test("on a Mac, df is asked for the folder's mount point and diskutil for that volume, each started directly with its arguments", async () => {
  const runs: { file: string; args: readonly string[] }[] = [];
  const run: Run = async (file, args) => {
    runs.push({ file, args });
    return file === "/bin/df" ? captured("df-seagate-library.txt") : captured("diskutil-info-seagate.plist");
  };
  assert.equal(await volumeIdOf(LIBRARY, "darwin", run), SEAGATE_UUID);
  assert.deepEqual(runs, [
    { file: "/bin/df", args: ["-P", LIBRARY] },
    { file: "/usr/sbin/diskutil", args: ["info", "-plist", "/Volumes/Seagate"] },
  ]);
});

test("on Windows, the folder reaches PowerShell in its environment and never in the command", async () => {
  const folder = "C:\\Users\\someone\\Media'; Remove-Item -Recurse C:\\ ; '";
  const seen: { file: string; args: readonly string[]; env: NodeJS.ProcessEnv | undefined }[] = [];
  const run: Run = async (file, args, options) => {
    seen.push({ file, args, env: options.env });
    return "\\\\?\\Volume{4c1b02c1-d990-11dc-99ae-806e6f6e6963}\\\r\n";
  };
  assert.equal(await volumeIdOf(folder, "win32", run), "\\\\?\\Volume{4c1b02c1-d990-11dc-99ae-806e6f6e6963}\\");
  assert.equal(seen.length, 1);
  assert.match(seen[0].file, /WindowsPowerShell[\\/]v1\.0[\\/]powershell\.exe$/);
  assert.deepEqual(seen[0].args, ["-NoProfile", "-NonInteractive", "-Command", POWERSHELL_COMMAND]);
  assert.equal(POWERSHELL_COMMAND, "$ErrorActionPreference = 'Stop'; (Get-Volume -FilePath $env:GEEK_SOCIAL_V2_FOLDER).UniqueId");
  assert.equal(seen[0].env?.[FOLDER_VARIABLE], folder);
  assert.equal(seen[0].args.join(" ").includes("someone"), false);
});

test("a tool that fails, cannot start or does not answer is said, and its own words, which can hold the path, never are", async () => {
  const folder = "/Volumes/Secret Client/library";
  for (const [err, words] of [
    [Object.assign(new Error(`Command failed: diskutil info -plist ${folder}`), { code: 1 }), /^The drive's identity could not be read: df ended with code 1\.$/],
    [Object.assign(new Error(`spawn /bin/df ENOENT ${folder}`), { code: "ENOENT" }), /^The drive's identity could not be read: df could not be started \(ENOENT\)\.$/],
    [Object.assign(new Error(`timed out ${folder}`), { killed: true, code: null, signal: "SIGTERM" }), /^The drive's identity could not be read: df did not answer in time\.$/],
  ] as const) {
    const failed = volumeIdOf(folder, "darwin", async () => Promise.reject(err));
    await assert.rejects(failed, (thrown: unknown) => thrown instanceof DriveError && words.test(thrown.message) && !thrown.message.includes("Secret"));
  }
});

test("a folder given as no whole path, or on a system with no drive identity the app knows, is refused", async () => {
  const run: Run = async () => assert.fail("a tool was started");
  await assert.rejects(volumeIdOf("library", "darwin", run), /not a whole path/);
  await assert.rejects(volumeIdOf("/home/someone/library", "linux", run), /on macOS and Windows only/);
});

test("this Mac answers a Volume UUID for its own temporary folder", { skip: process.platform !== "darwin" }, async () => {
  assert.match(await volumeIdOf(tmpdir(), "darwin"), /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
});

