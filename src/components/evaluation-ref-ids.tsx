import { formatEvaluationDbId } from "@/lib/evaluation-ref";

type Props = {
  id: string;
  chatId?: string | null;
  compact?: boolean;
  showDbId?: boolean;
};

/** فقط کد ارزیابی (EV-…) — برای ستون راست جدول */
export function EvaluationDbIdCell({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  return (
    <span
      className={`font-mono whitespace-nowrap tabular-nums text-muted-foreground ${
        compact ? "text-[11px]" : "text-sm"
      }`}
      title={id}
      dir="ltr"
    >
      {formatEvaluationDbId(id)}
    </span>
  );
}

/** شناسه چت (در صورت وجود) + کد ارزیابی در دیتابیس */
export function EvaluationRefIds({
  id,
  chatId,
  compact = false,
  showDbId = true,
}: Props) {
  const dbCode = formatEvaluationDbId(id);
  const textSize = compact ? "text-[11px]" : "text-sm";

  return (
    <div className={`space-y-0.5 ${textSize}`}>
      {chatId?.trim() && (
        <div className="font-mono font-medium whitespace-nowrap tabular-nums">
          <bdi dir="ltr">#{chatId.trim()}</bdi>
        </div>
      )}
      {showDbId && (
        <div
          className={`font-mono whitespace-nowrap tabular-nums ${
            chatId?.trim() ? "text-muted-foreground/80" : "text-muted-foreground"
          }`}
          title={id}
        >
          <bdi dir="ltr">{dbCode}</bdi>
        </div>
      )}
    </div>
  );
}
