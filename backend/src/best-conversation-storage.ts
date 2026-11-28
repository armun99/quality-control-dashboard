import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseImagePayload } from "./instruction-storage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Where best-conversation screenshots are stored on disk. */
export function resolveBestConversationsUploadDir(): string {
  const fromEnv = process.env.BEST_CONVERSATIONS_UPLOAD_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);

  const repoPublic = path.resolve(__dirname, "../../public/best-conversations");
  if (fs.existsSync(path.dirname(repoPublic))) {
    return repoPublic;
  }

  return path.resolve(process.cwd(), "uploads/best-conversations");
}

export const BEST_CONVERSATIONS_PUBLIC_DIR = resolveBestConversationsUploadDir();

/** Public URL prefix — must not collide with SPA routes. */
export const BEST_CONVERSATION_MEDIA_URL_PREFIX = "/best-conversation-media";

export function ensureBestConversationsDir(): void {
  fs.mkdirSync(BEST_CONVERSATIONS_PUBLIC_DIR, { recursive: true });
}

export async function saveBestConversationImage(
  id: string,
  raw: unknown,
): Promise<string | null> {
  const parsed = parseImagePayload(raw);
  if (!parsed) return null;
  ensureBestConversationsDir();
  const filename = `${id}.${parsed.ext}`;
  const abs = path.join(BEST_CONVERSATIONS_PUBLIC_DIR, filename);
  await fs.promises.writeFile(abs, parsed.buffer);
  return `${BEST_CONVERSATION_MEDIA_URL_PREFIX}/${filename}`;
}

export async function removeBestConversationImageFiles(id: string): Promise<void> {
  ensureBestConversationsDir();
  const entries = await fs.promises.readdir(BEST_CONVERSATIONS_PUBLIC_DIR).catch(() => [] as string[]);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(id))
      .map((name) =>
        fs.promises.unlink(path.join(BEST_CONVERSATIONS_PUBLIC_DIR, name)).catch(() => undefined),
      ),
  );
}

export function newBestConversationId(): string {
  return crypto.randomUUID();
}
