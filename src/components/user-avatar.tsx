import { useCallback, useEffect, useMemo, useState } from "react";

import { cn } from "@/lib/utils";
import { pickAvatarSources } from "@/lib/user-avatar";
import { useAvatarManifest } from "@/hooks/use-avatar-manifest";

function profileInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "؟";
}

const sizeClasses = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-base",
  xl: "size-20 text-xl",
} as const;

export function UserAvatar({
  profile,
  size = "md",
  className,
}: {
  profile: { id: string; email: string; full_name: string; avatar_url?: string | null };
  size?: keyof typeof sizeClasses;
  className?: string;
}) {
  const manifestFiles = useAvatarManifest();

  const sources = useMemo(
    () => pickAvatarSources(profile, manifestFiles),
    [profile, manifestFiles],
  );

  const [srcIndex, setSrcIndex] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrcIndex(0);
    setFailed(false);
  }, [profile.id, sources]);

  const currentSrc = !failed && srcIndex < sources.length ? sources[srcIndex] : null;

  const handleError = useCallback(() => {
    setSrcIndex((i) => {
      const next = i + 1;
      if (next >= sources.length) setFailed(true);
      return next;
    });
  }, [sources.length]);

  const displayName = profile.full_name?.trim() || "کاربر";

  return (
    <div
      className={cn(
        "shrink-0 overflow-hidden rounded-full grid place-items-center font-semibold",
        "bg-primary/15 text-primary ring-2 ring-border/80",
        sizeClasses[size],
        className,
      )}
      title={displayName}
    >
      {currentSrc ? (
        <img
          key={currentSrc}
          src={currentSrc}
          alt={displayName}
          className="size-full object-cover"
          onError={handleError}
          draggable={false}
        />
      ) : (
        profileInitials(displayName)
      )}
    </div>
  );
}
