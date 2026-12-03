import { join } from "node:path";
import { FuseV1Options, FuseVersion } from "@electron/fuses";
import { MakerDMG } from "@electron-forge/maker-dmg";
import { MakerSquirrel } from "@electron-forge/maker-squirrel";
import { MakerZIP } from "@electron-forge/maker-zip";
import { FusesPlugin } from "@electron-forge/plugin-fuses";
import { build } from "vite";

const here = import.meta.dirname;
const NAME = "Geek-Social-v2";
/** Without an ending: the Mac build takes the .icns and the Windows build the .ico beside it. */
const ICON = join(here, "icon", "Geek-Social-v2");

/**
 * The certificate the Mac app is signed with, by its name in Keychain Access. With none named the app is signed for this build
 * only ("-"), which lets it run on Apple silicon; macOS asks again for its permissions after each rebuild. Signing it for other
 * people to install, and notarizing it, are not done here.
 */
const identity = process.env.GEEK_SOCIAL_V2_SIGNING_IDENTITY ?? "-";

const KEPT = [/^\/dist(\/|$)/, /^\/package\.json$/];

export default {
  packagerConfig: {
    name: NAME,
    executableName: "geek-social-v2",
    appBundleId: "com.geekatyourspot.geeksocialv2",
    appCategoryType: "public.app-category.business",
    appCopyright: "Copyright (C) 2026 Geek @ Your Spot",
    icon: ICON,
    asar: true,
    // Everything the app runs is built into dist, so nothing else is packaged.
    ignore: (path) => path !== "" && !KEPT.some((kept) => kept.test(path)),
    osxSign: { identity, identityValidation: identity !== "-", optionsForFile: () => ({ hardenedRuntime: false, timestamp: "none" }) },
    extendInfo: {
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: false },
      // What macOS says when it asks the person to let the app reach the Media Library on a drive plugged into the Mac.
      NSRemovableVolumesUsageDescription: "Geek-Social-v2 keeps your Media Library in the folder you chose on this drive.",
    },
    win32metadata: { CompanyName: "Geek @ Your Spot", ProductName: NAME, FileDescription: NAME },
  },
  makers: [
    new MakerZIP({}, ["darwin"]),
    new MakerDMG({ name: NAME, icon: `${ICON}.icns`, format: "ULFO" }, ["darwin"]),
    // Squirrel's package id may not hold spaces or dashes, so it has its own name; people see NAME.
    new MakerSquirrel({ name: "GeekSocialV2", title: NAME, authors: "Geek @ Your Spot", description: "Geek-Social-v2, with uploading from this computer.", setupExe: `${NAME} Setup.exe`, setupIcon: `${ICON}.ico` }, ["win32"]),
  ],
  hooks: {
    // The app is built before every package, so `electron-forge make` on its own packages what is in src now.
    prePackage: async () => {
      for (const config of ["vite.main.config.ts", "vite.preload.config.ts"]) await build({ configFile: join(here, config) });
    },
  },
  plugins: [
    new FusesPlugin({
      version: FuseVersion.V1,
      strictlyRequireAllFuses: false,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
      [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
    }),
  ],
};
