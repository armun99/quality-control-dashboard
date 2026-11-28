import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Where instruction images are stored on disk (not in MySQL). */
export function resolveInstructionsUploadDir(): string {
  const fromEnv = process.env.INSTRUCTIONS_UPLOAD_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);

  // Local dev: repo public/instructions (same tree as Vite static)
  const repoPublic = path.resolve(__dirname, "../../public/instructions");
  if (fs.existsSync(repoPublic)) return repoPublic;

  // Docker / production default: persistent dir inside backend container
  return path.resolve(process.cwd(), "uploads/instructions");
}

export const INSTRUCTIONS_PUBLIC_DIR = resolveInstructionsUploadDir();

/** Public URL prefix for uploaded images (must not match SPA route `/instructions`). */
export const INSTRUCTION_MEDIA_URL_PREFIX = "/instruction-media";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Maps legacy `/instructions/...` paths to `/instruction-media/...` for API responses. */
export function normalizeInstructionImageUrl(imagePath: string | null): string | null {
  if (!imagePath) return null;
  if (imagePath.startsWith("/instructions/")) {
    return `${INSTRUCTION_MEDIA_URL_PREFIX}/${imagePath.slice("/instructions/".length)}`;
  }
  return imagePath;
}

export function ensureInstructionsDir(): void {
  fs.mkdirSync(INSTRUCTIONS_PUBLIC_DIR, { recursive: true });
}

export function normalizeDocHref(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function parseImagePayload(raw: unknown): { ext: string; buffer: Buffer } | null {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim();
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i.exec(s);
  const b64 = match ? match[2]! : s;
  const ext = match ? (match[1]!.toLowerCase() === "jpg" ? "jpg" : match[1]!.toLowerCase()) : "jpg";
  let buffer: Buffer;
  try {
    buffer = Buffer.from(b64, "base64");
  } catch {
    return null;
  }
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
  return { ext: ext === "jpeg" ? "jpg" : ext, buffer };
}

export async function saveInstructionImage(
  articleId: string,
  raw: unknown,
): Promise<string | null> {
  const parsed = parseImagePayload(raw);
  if (!parsed) return null;
  ensureInstructionsDir();
  const filename = `${articleId}.${parsed.ext}`;
  const abs = path.join(INSTRUCTIONS_PUBLIC_DIR, filename);
  await fs.promises.writeFile(abs, parsed.buffer);
  return `${INSTRUCTION_MEDIA_URL_PREFIX}/${filename}`;
}

export async function removeInstructionImageFiles(articleId: string): Promise<void> {
  ensureInstructionsDir();
  const entries = await fs.promises.readdir(INSTRUCTIONS_PUBLIC_DIR).catch(() => [] as string[]);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(articleId))
      .map((name) => fs.promises.unlink(path.join(INSTRUCTIONS_PUBLIC_DIR, name)).catch(() => undefined)),
  );
}

export function newArticleId(): string {
  return crypto.randomUUID();
}
