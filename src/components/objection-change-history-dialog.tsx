import { ClipboardList, History, Pencil } from "lucide-react";
import { useState } from "react";

import { DataEmpty, DataError, DataLoading } from "@/components/data-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { useApiQuery } from "@/hooks/use-api-query";
import { apiGet } from "@/lib/api";
import {
  formatHistoryValue,
  historyFieldLabel,
  type HistoryChange,
  type HistoryEntry,
  type ObjectionHistoryResponse,
} from "@/lib/evaluation-change-history";
import { formatJalaliDate, formatJalaliDateTime, toPersianDigits } from "@/lib/persian";
import { displayQcName } from "@/lib/qc-identity";
import { cn } from "@/lib/utils";

const SCORE_FIELDS = [
  "tone",
  "empathy_assurance",
  "problem_solving",
  "clarity",
  "final_score",
] as const;

const TEXT_FIELDS = new Set(["notes", "internal_notes"]);

function isEmptyValue(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

function displayValue(field: string, value: unknown): string {
  if (isEmptyValue(value)) return "—";
  if (field === "period_date") {
    const key = String(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(key) ? formatJalaliDate(key) : toPersianDigits(key);
  }
  const formatted = formatHistoryValue(field, value);
  if (formatted === "—") return formatted;
  return toPersianDigits(formatted);
}

function changeMap(entry: HistoryEntry): Map<string, HistoryChange> {
  return new Map(entry.changes.map((c) => [c.field, c]));
}

function ScoreGrid({
  getValue,
}: {
  getValue: (field: string) => unknown;
}) {
  const params = SCORE_FIELDS.filter((f) => f !== "final_score");
  const final = getValue("final_score");
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {params.map((field) => (
          <div
            key={field}
            className="rounded-lg border border-border/70 bg-muted/40 px-2.5 py-2 text-center"
          >
            <div className="text-[10px] leading-tight text-muted-foreground mb-1">
              {historyFieldLabel(field)}
            </div>
            <div className="text-base font-bold tabular-nums text-foreground">
              {displayValue(field, getValue(field))}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2.5 flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{historyFieldLabel("final_score")}</span>
        <span className="text-xl font-bold tabular-nums text-primary">
          {displayValue("final_score", final)}
          <span className="text-xs font-normal text-muted-foreground"> / ۱۰</span>
        </span>
      </div>
    </div>
  );
}

function MetaChips({
  changes,
  valueKey,
}: {
  changes: HistoryChange[];
  valueKey: "from" | "to";
}) {
  const items = changes.filter(
    (c) =>
      !SCORE_FIELDS.includes(c.field as (typeof SCORE_FIELDS)[number]) &&
      !TEXT_FIELDS.has(c.field) &&
      !isEmptyValue(c[valueKey]),
  );
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((c) => (
        <Badge key={c.field} variant="secondary" className="font-normal gap-1 max-w-full">
          <span className="text-muted-foreground">{historyFieldLabel(c.field)}:</span>
          <span className="truncate">{displayValue(c.field, c[valueKey])}</span>
        </Badge>
      ))}
    </div>
  );
}

function TextBlock({ label, value }: { label: string; value: unknown }) {
  if (isEmptyValue(value)) return null;
  return (
    <div className="rounded-lg border bg-muted/30 px-3 py-2.5 space-y-1">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-sm leading-relaxed whitespace-pre-wrap">{displayValue("notes", value)}</p>
    </div>
  );
}

function BaselineBlock({ entry }: { entry: HistoryEntry }) {
  const map = changeMap(entry);
  const get = (field: string) => map.get(field)?.to;
  const notes = get("notes");
  const internal = get("internal_notes");
  const metaChanges = entry.changes.filter(
    (c) =>
      !SCORE_FIELDS.includes(c.field as (typeof SCORE_FIELDS)[number]) &&
      !TEXT_FIELDS.has(c.field),
  );

  return (
    <div className="relative pe-4">
      <div className="absolute top-3 end-0 size-2.5 rounded-full bg-primary ring-4 ring-background" />
      <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ClipboardList className="size-3.5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold">وضعیت هنگام ثبت اعتراض</p>
            <p className="text-[11px] text-muted-foreground">نقطهٔ شروع برای مقایسه با ویرایش‌ها</p>
          </div>
        </div>
        <ScoreGrid getValue={get} />
        <MetaChips changes={metaChanges} valueKey="to" />
        <TextBlock label="بازخورد" value={notes} />
        <TextBlock label="یادداشت داخلی" value={internal} />
      </div>
    </div>
  );
}

function ScoreDiffRow({ change }: { change: HistoryChange }) {
  return (
    <div className="rounded-lg border border-border/60 bg-background px-3 py-2 space-y-1.5">
      <p className="text-xs text-muted-foreground">{historyFieldLabel(change.field)}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md bg-muted/60 px-2 py-1.5 text-center">
          <p className="text-[10px] text-muted-foreground mb-0.5">قبل</p>
          <p className="text-sm font-medium tabular-nums text-muted-foreground">
            {displayValue(change.field, change.from)}
          </p>
        </div>
        <div className="rounded-md bg-primary/10 px-2 py-1.5 text-center">
          <p className="text-[10px] text-primary mb-0.5">بعد</p>
          <p className="text-sm font-bold tabular-nums text-primary">
            {displayValue(change.field, change.to)}
          </p>
        </div>
      </div>
    </div>
  );
}

function TextDiff({ change }: { change: HistoryChange }) {
  return (
    <div className="rounded-lg border border-border/60 overflow-hidden">
      <p className="text-[11px] text-muted-foreground px-3 py-1.5 bg-muted/40 border-b">
        {historyFieldLabel(change.field)}
      </p>
      <div className="grid gap-0 sm:grid-cols-2">
        <div className="px-3 py-2.5 space-y-1 border-b sm:border-b-0 sm:border-e border-border/60">
          <p className="text-[10px] font-medium text-muted-foreground">قبل</p>
          <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">
            {displayValue(change.field, change.from)}
          </p>
        </div>
        <div className="px-3 py-2.5 space-y-1 bg-primary/[0.04]">
          <p className="text-[10px] font-medium text-primary">بعد</p>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            {displayValue(change.field, change.to)}
          </p>
        </div>
      </div>
    </div>
  );
}

function EditBlock({ entry }: { entry: HistoryEntry }) {
  const name = displayQcName(entry.changed_by_name);
  const when = formatJalaliDateTime(entry.created_at);
  const scoreChanges = entry.changes.filter((c) =>
    SCORE_FIELDS.includes(c.field as (typeof SCORE_FIELDS)[number]),
  );
  const textChanges = entry.changes.filter((c) => TEXT_FIELDS.has(c.field));
  const metaChanges = entry.changes.filter(
    (c) =>
      !SCORE_FIELDS.includes(c.field as (typeof SCORE_FIELDS)[number]) &&
      !TEXT_FIELDS.has(c.field),
  );

  return (
    <div className="relative pe-4">
      <div className="absolute top-3 end-0 size-2.5 rounded-full bg-amber-500 ring-4 ring-background" />
      <div className="rounded-xl border border-amber-500/25 bg-card p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
              <Pencil className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">ویرایش توسط {name}</p>
              <p className="text-[11px] text-muted-foreground">{when}</p>
            </div>
          </div>
          <Badge variant="outline" className="shrink-0 text-[10px] font-normal">
            {toPersianDigits(entry.changes.length)} تغییر
          </Badge>
        </div>

        {scoreChanges.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">نمرات</p>
            <div className="space-y-1.5">
              {scoreChanges.map((c) => (
                <ScoreDiffRow key={c.field} change={c} />
              ))}
            </div>
          </div>
        )}

        {metaChanges.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">سایر فیلدها</p>
            <div className="space-y-1.5">
              {metaChanges.map((c) => (
                <div
                  key={c.field}
                  className="rounded-lg border border-border/60 px-3 py-2 space-y-1.5"
                >
                  <p className="text-xs text-muted-foreground">{historyFieldLabel(c.field)}</p>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-md bg-muted/60 px-2 py-1.5">
                      <p className="text-[10px] text-muted-foreground mb-0.5">قبل</p>
                      <p className="text-muted-foreground break-words">
                        {displayValue(c.field, c.from)}
                      </p>
                    </div>
                    <div className="rounded-md bg-primary/10 px-2 py-1.5">
                      <p className="text-[10px] text-primary mb-0.5">بعد</p>
                      <p className="font-medium break-words">{displayValue(c.field, c.to)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {textChanges.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">متن‌ها</p>
            {textChanges.map((c) => (
              <TextDiff key={c.field} change={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ObjectionChangeHistoryButton({
  objectionId,
}: {
  objectionId: string;
}) {
  const [open, setOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useApiQuery({
    queryKey: ["objection-history", objectionId] as const,
    queryFn: () =>
      apiGet<ObjectionHistoryResponse>(`/api/objections/${objectionId}/history`),
    enabled: open,
  });

  const entries = data?.entries ?? [];
  const hasEdits = entries.some((e) => e.event_type === "edit");

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1"
        onClick={() => setOpen(true)}
      >
        <History className="size-3.5 shrink-0" />
        تاریخچه تغییرات
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir="rtl"
          className={cn(
            "max-w-lg max-h-[90vh] gap-0 p-0 overflow-hidden flex flex-col sm:text-right",
          )}
        >
          <DialogHeader className="shrink-0 space-y-1 px-5 pt-5 pb-3 pe-12 text-right sm:text-right border-b border-border/60">
            <DialogTitle className="text-right">تاریخچه تغییرات ارزیابی</DialogTitle>
            <DialogDescription className="text-right text-xs">
              ابتدا وضعیت هنگام اعتراض، سپس هر ویرایش بعدی
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
            {isLoading ? (
              <DataLoading message="در حال بارگذاری تاریخچه..." className="py-8" />
            ) : isError ? (
              <DataError
                message="خطا در دریافت تاریخچه"
                onRetry={() => void refetch()}
                className="py-8"
              />
            ) : entries.length === 0 ? (
              <DataEmpty message="تاریخچه‌ای برای این اعتراض ثبت نشده است" className="py-8" />
            ) : (
              <div className="relative space-y-4">
                <div
                  className="absolute top-4 bottom-4 end-[3px] w-px bg-border"
                  aria-hidden
                />
                {entries.map((entry, i) => (
                  <div key={entry.id}>
                    {i > 0 && <Separator className="mb-4 opacity-0" />}
                    {entry.event_type === "baseline" ? (
                      <BaselineBlock entry={entry} />
                    ) : (
                      <EditBlock entry={entry} />
                    )}
                  </div>
                ))}
                {!hasEdits && (
                  <p className="text-sm text-muted-foreground pe-4 pt-1">
                    هنوز تغییری پس از اعتراض ثبت نشده است
                  </p>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
