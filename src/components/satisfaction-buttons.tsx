import { ThumbsDown, ThumbsUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AgentSatisfaction } from "@/lib/agent-satisfaction";

type Props = {
  value: AgentSatisfaction | null;
  onSelect: (value: AgentSatisfaction) => void;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
};

export function SatisfactionButtons({
  value,
  onSelect,
  disabled = false,
  loading = false,
  label = "رضایت شما از پاسخ",
}: Props) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant={value === "satisfied" ? "default" : "outline"}
          size="icon"
          className="size-8 shrink-0"
          disabled={disabled || loading}
          onClick={() => onSelect("satisfied")}
          title="راضی"
          aria-label="راضی"
          aria-pressed={value === "satisfied"}
        >
          <ThumbsUp className="size-4" />
        </Button>
        <Button
          type="button"
          variant={value === "dissatisfied" ? "destructive" : "outline"}
          size="icon"
          className="size-8 shrink-0"
          disabled={disabled || loading}
          onClick={() => onSelect("dissatisfied")}
          title="ناراضی"
          aria-label="ناراضی"
          aria-pressed={value === "dissatisfied"}
        >
          <ThumbsDown className="size-4" />
        </Button>
      </div>
    </div>
  );
}
