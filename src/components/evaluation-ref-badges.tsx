import { Badge } from "@/components/ui/badge";
import { formatEvaluationDbId } from "@/lib/evaluation-ref";
import { evaluationTicketLabel, shortRefId, type EvaluationObjection } from "@/lib/objections";
import { formatJalaliDate, toPersianDigits } from "@/lib/persian";

type Props = {
  objectionId?: string;
  evaluationId: string;
  chatId: string | null;
  chatTopic: string | null;
  periodDate?: string | null;
  finalScore?: number | null;
  compact?: boolean;
};

/** شناسه‌های ارزیابی و اعتراض برای نمایش در کارت‌ها و جدول */
export function EvaluationRefBadges({
  objectionId,
  evaluationId,
  chatId,
  chatTopic,
  periodDate,
  finalScore,
  compact = false,
}: Props) {
  const ticket = evaluationTicketLabel({
    chat_id: chatId,
    evaluation_id: evaluationId,
    chat_topic: chatTopic,
  });

  return (
    <div className={`flex flex-wrap items-center gap-2 ${compact ? "text-xs" : "text-sm"}`}>
      {chatId?.trim() ? (
        <Badge variant="outline" className="font-mono font-semibold">
          شناسه چت: {ticket}
        </Badge>
      ) : null}
      <Badge variant="outline" className="font-mono text-[11px]">
        کد ارزیابی: {formatEvaluationDbId(evaluationId)}
      </Badge>
      {objectionId && (
        <Badge variant="secondary" className="font-mono text-[11px]">
          اعتراض: {shortRefId(objectionId)}
        </Badge>
      )}
      {periodDate && (
        <span className="text-muted-foreground text-xs">{formatJalaliDate(periodDate)}</span>
      )}
      {finalScore != null && (
        <span className="text-muted-foreground text-xs">
          · {toPersianDigits(finalScore.toFixed(1))} / ۱۰
        </span>
      )}
      {chatTopic && (
        <span className="text-muted-foreground text-xs truncate max-w-[200px]" title={chatTopic}>
          · {chatTopic}
        </span>
      )}
    </div>
  );
}

export function SelectedEvaluationPreview({
  ev,
}: {
  ev: {
    id: string;
    period_date: string;
    final_score: number;
    chat_id: string | null;
    chat_topic: string | null;
  };
}) {
  return (
    <EvaluationRefBadges
      evaluationId={ev.id}
      chatId={ev.chat_id}
      chatTopic={ev.chat_topic}
      periodDate={ev.period_date}
      finalScore={ev.final_score}
    />
  );
}

export function ObjectionRefFromRow({ o }: { o: EvaluationObjection }) {
  return (
    <EvaluationRefBadges
      objectionId={o.id}
      evaluationId={o.evaluation_id}
      chatId={o.chat_id}
      chatTopic={o.chat_topic}
      periodDate={o.period_date}
      finalScore={o.final_score}
    />
  );
}
