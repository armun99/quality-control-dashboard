import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const avatarsDir = path.join(__dirname, "..", "public", "avatars");
const exts = new Set([".webp", ".png", ".jpg", ".jpeg"]);

const files = fs
  .readdirSync(avatarsDir)
  .filter((name) => {
    if (name === "manifest.json" || name.startsWith(".")) return false;
    return exts.has(path.extname(name).toLowerCase());
  })
  .sort();

const outPath = path.join(avatarsDir, "manifest.json");
fs.writeFileSync(outPath, `${JSON.stringify({ files }, null, 2)}\n`, "utf8");
console.log(`Avatar manifest: ${files.length} file(s) → ${outPath}`);
