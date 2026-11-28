import { useEffect, useState } from "react";

let cachedManifest: Set<string> | null = null;
let manifestPromise: Promise<Set<string>> | null = null;

async function loadAvatarManifest(): Promise<Set<string>> {
  if (cachedManifest) return cachedManifest;

  if (!manifestPromise) {
    manifestPromise = fetch("/avatars/manifest.json", { cache: "no-cache" })
      .then(async (res) => {
        if (!res.ok) return new Set<string>();
        const data = (await res.json()) as { files?: unknown };
        const files = Array.isArray(data.files)
          ? data.files.filter((f): f is string => typeof f === "string")
          : [];
        return new Set(files);
      })
      .catch(() => new Set<string>());
  }

  cachedManifest = await manifestPromise;
  return cachedManifest;
}

/** فهرست فایل‌های موجود در public/avatars (از manifest.json) */
export function useAvatarManifest(): Set<string> | null {
  const [files, setFiles] = useState<Set<string> | null>(cachedManifest);

  useEffect(() => {
    if (cachedManifest) {
      setFiles(cachedManifest);
      return;
    }
    let cancelled = false;
    loadAvatarManifest().then((set) => {
      if (!cancelled) setFiles(set);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return files;
}
