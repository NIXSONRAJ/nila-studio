import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const distDir = path.join(root, "dist");
const wwwDir = path.join(root, "android", "app", "src", "main", "assets", "www");
const androidDir = path.join(root, "android");

console.log("[NilaAndroid] 1/3 Building Vite production bundle...");
execSync("npx vite build --logLevel silent", { cwd: root, stdio: "inherit" });

console.log("[NilaAndroid] 2/3 Staging dist/ into android/app/src/main/assets/www...");
fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });
fs.cpSync(distDir, wwwDir, { recursive: true });

console.log("[NilaAndroid] 3/3 Building Android debug APK via Gradle...");
execSync("gradle assembleDebug --no-daemon", { cwd: androidDir, stdio: "inherit" });

const apk = path.join(androidDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
if (!fs.existsSync(apk)) {
  throw new Error(`Expected APK missing at ${apk}`);
}
const mb = (fs.statSync(apk).size / (1024 * 1024)).toFixed(1);
console.log(`[NilaAndroid] Built ${apk} (${mb} MB)`);
