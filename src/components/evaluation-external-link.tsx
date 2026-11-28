import { ExternalLink } from "lucide-react";

import {
  canShowEvaluationExternalLink,
  evaluationExternalLinkLabel,
  evaluationExternalLinkPath,
} from "@/lib/evaluation-external-url";
import { cn } from "@/lib/utils";

type Props = {
  evaluationId: string;
  /** Stored in `chat_id` — Gapify conversation id or Dana ticket id. */
  chatId: string | null | undefined;
  contactChannel?: string | null;
  /** icon = compact table action; button = labeled CTA */
  variant?: "icon" | "button";
  className?: string;
};

/** Authenticated redirect to Gapify chat or Dana ticket (URLs configured on server only). */
export function EvaluationExternalLink({
  evaluationId,
  chatId,
  contactChannel,
  variant = "icon",
  className,
}: Props) {
  if (!canShowEvaluationExternalLink({ refId: chatId, contactChannel })) return null;

  const href = evaluationExternalLinkPath(evaluationId);
  const label = evaluationExternalLinkLabel(contactChannel);

  if (variant === "button") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium",
          "text-foreground hover:bg-muted hover:border-primary/40 transition-colors",
          className,
        )}
      >
        <ExternalLink className="size-3.5 shrink-0" />
        {label}
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "p-1.5 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary inline-flex",
        className,
      )}
      title={label}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
    >
      <ExternalLink className="size-4" />
    </a>
  );
}
