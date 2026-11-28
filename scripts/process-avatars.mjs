/**
 * Resize + rename public/avatars photos to email-local-part.webp
 * Usage: node scripts/process-avatars.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const avatarsDir = path.join(__dirname, "..", "public", "avatars");
const backupDir = path.join(avatarsDir, "_originals");
const SIZE = 256;

/** Latin filename (without ext) → email local-part */
const FILE_TO_EMAIL_LOCAL = {
  "Ali Gh": "a.ghodrati",
  "Alireza A": "a.ahmad",
  "Amir S": "a.sanaye",
  "Amirhossein P": "ah.pourhassan",
  "Amirmohammad M": "am.mahmoodpour",
  "Arshia Ch": "a.chavoshi",
  "Arshia SH": "a.shakour",
  "Ava H 2": "a.hadizadeh",
  "Elham P 2": "e.pouyanfar",
  "Farhan N": "ah.norouzi",
  "Farid P": "f.pavand",
  "Farzam F": "f.fallahnia",
  "Fatemeh E": "f.eghbali",
  "Fatemeh R": "f.ramezani",
  "Ghazaleh F": "gh.fallah",
  "Hana S": "h.seyedreza",
  "Hedyeh K": "h.karimi",
  jahani: "jahani",
  "Kiana M": "k.mahjoub",
  "Mahsa H 1": "m.hassanpour",
  "Makan I": "m.irajbakht",
  mardani: "mardani",
  "Maryam Y": "m.younespour",
  "Melika S": "m.sayyad",
  "Mobarake A": "m.azarbahram",
  "Mojtaba R": "m.rouhibakhsh",
  "Negar S 2": "n.sayyadi",
  "Negin S": "n.saeedi",
  "Nima E": "n.ebrahimi",
  "Parisa S": "p.sayyad",
  "Parya H": "p.heravi",
  "Parya S 2": "pa.sayyad",
  "r mohammadpour": "r.mohammadpour",
  "Razyeh T": "r.teymouri",
  "Sajede Kh": "sa.khaleghi",
  "Sajede M": "s.moradi",
  "Sara B": "s.bagheri",
  "Sara H 2": "s.hajipour",
  "Shahab T": "sh.tavakoli",
  "Tahereh P": "t.poureshagh",
  "Tara M": "t.mashhadi",
  "Tina R": "y.ranjkesh",
  "Tooba H": "t.heydari",
  "Yasaman H": "y.hassas",
};

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".JPG", ".JPEG", ".PNG", ".WEBP"]);

fs.mkdirSync(backupDir, { recursive: true });

const entries = fs.readdirSync(avatarsDir);
const unmatched = [];
const processed = [];

for (const name of entries) {
  if (name === "manifest.json" || name === ".gitkeep" || name.startsWith(".")) continue;
  const abs = path.join(avatarsDir, name);
  if (fs.statSync(abs).isDirectory()) continue;
  const ext = path.extname(name);
  if (!IMAGE_EXTS.has(ext)) continue;

  const stem = path.basename(name, ext);
  const local = FILE_TO_EMAIL_LOCAL[stem];
  if (!local) {
    unmatched.push(name);
    continue;
  }

  const backupPath = path.join(backupDir, name);
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(abs, backupPath);
  }

  const outName = `${local}.webp`;
  const outPath = path.join(avatarsDir, outName);

  await sharp(abs)
    .rotate()
    .resize(SIZE, SIZE, { fit: "cover", position: "attention" })
    .webp({ quality: 82 })
    .toFile(outPath + ".tmp");

  fs.renameSync(outPath + ".tmp", outPath);

  if (path.resolve(abs) !== path.resolve(outPath) && fs.existsSync(abs)) {
    fs.unlinkSync(abs);
  }

  const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
  processed.push({ from: name, to: outName, sizeKb });
  console.log(`✓ ${name} → ${outName} (${sizeKb} KB)`);
}

// Regenerate manifest (only final avatar files at root)
const files = fs
  .readdirSync(avatarsDir)
  .filter((n) => {
    if (n === "manifest.json" || n === ".gitkeep" || n.startsWith(".")) return false;
    if (fs.statSync(path.join(avatarsDir, n)).isDirectory()) return false;
    return [".webp", ".png", ".jpg", ".jpeg"].includes(path.extname(n).toLowerCase());
  })
  .sort();

fs.writeFileSync(
  path.join(avatarsDir, "manifest.json"),
  `${JSON.stringify({ files }, null, 2)}\n`,
  "utf8",
);

console.log(`\nDone: ${processed.length} processed, manifest ${files.length} file(s).`);
if (unmatched.length) {
  console.log("\nUnmatched (left as-is — no profile email mapping):");
  for (const u of unmatched) console.log(`  - ${u}`);
}
