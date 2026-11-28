import { formatJalaliDate } from "@/lib/persian";

export function evaluationRegisteredDateKey(createdAt: string | null | undefined): string | null {
  if (!createdAt?.trim()) return null;
  return createdAt.slice(0, 10);
}

export function EvaluationRegisteredDate({
  createdAt,
  className,
}: {
  createdAt: string | null | undefined;
  className?: string;
}) {
  const key = evaluationRegisteredDateKey(createdAt);
  if (!key) return <span className={className}>—</span>;
  return <span className={className}>{formatJalaliDate(key)}</span>;
}
