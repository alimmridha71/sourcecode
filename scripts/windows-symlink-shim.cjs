/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS preload loaded with node --require */
// Windows-only build helper for `opennextjs-cloudflare build`.
//
// Without Developer Mode, Windows refuses to create symlinks (EPERM). OpenNext
// re-creates the symlinks that Next.js puts in .next/standalone/node_modules.
// This preload retries a refused symlink as a directory junction (allowed without
// admin rights) or, for files, as a plain copy. The resulting bundle is identical.
//
// Used via:  node --require ./scripts/windows-symlink-shim.cjs ...   (npm run cf:build:win)
const fs = require("node:fs");
const path = require("node:path");
const { syncBuiltinESMExports } = require("node:module");

if (process.platform === "win32") {
  const original = fs.symlinkSync;
  fs.symlinkSync = function patchedSymlinkSync(target, linkPath, type) {
    try {
      return original.call(fs, target, linkPath, type);
    } catch (err) {
      if (err.code !== "EPERM") throw err;
      const absTarget = path.resolve(path.dirname(String(linkPath)), String(target));
      const stat = fs.statSync(absTarget);
      if (stat.isDirectory()) return original.call(fs, absTarget, linkPath, "junction");
      return fs.copyFileSync(absTarget, linkPath);
    }
  };
  // Make `import { symlinkSync } from "node:fs"` in ESM modules see the patch.
  syncBuiltinESMExports();
}
