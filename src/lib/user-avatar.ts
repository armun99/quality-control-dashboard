const AVATAR_EXTENSIONS = [".webp", ".png", ".jpg", ".jpeg"] as const;

function emailLocalPart(email: string): string {
  const local = email.split("@")[0]?.trim().toLowerCase() ?? "";
  return local.replace(/[^a-z0-9._-]/g, "");
}

/** مسیرهای احتمالی عکس در public/avatars — فقط موارد موجود در manifest لود شوند. */
export function buildPublicAvatarCandidates(profile: {
  id: string;
  email: string;
}): string[] {
  const bases = [profile.id, emailLocalPart(profile.email)].filter(Boolean);
  const seen = new Set<string>();
  const paths: string[] = [];

  for (const base of bases) {
    for (const ext of AVATAR_EXTENSIONS) {
      const path = `/avatars/${base}${ext}`;
      if (!seen.has(path)) {
        seen.add(path);
        paths.push(path);
      }
    }
  }

  return paths;
}

export function pickAvatarSources(
  profile: { id: string; email: string; avatar_url?: string | null },
  manifestFiles: Set<string> | null,
): string[] {
  const list: string[] = [];
  const remoteUrl = profile.avatar_url?.trim();
  if (remoteUrl) list.push(remoteUrl);

  if (manifestFiles) {
    for (const path of buildPublicAvatarCandidates({
      id: profile.id,
      email: profile.email,
    })) {
      const filename = path.slice("/avatars/".length);
      if (manifestFiles.has(filename)) list.push(path);
    }
  }

  return list;
}
