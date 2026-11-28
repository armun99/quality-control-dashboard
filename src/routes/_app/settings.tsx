import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/components/dashboard-ui";
import { Sliders } from "lucide-react";
import {
  EVAL_CATEGORIES,
  type EvalCategoryKey,
  getEvalCategoriesEffective,
  persistEvalCategoryWeights,
} from "@/lib/eval-categories";
import {
  DEFAULT_SCORE_THRESHOLDS,
  fetchScoreThresholds,
  saveScoreThresholds,
  SCORE_THRESHOLDS_QUERY_KEY,
  SCORE_THRESHOLD_ROWS,
  type ScoreThresholdKey,
  type ScoreThresholds,
} from "@/lib/score-thresholds";
import { toPersianDigits } from "@/lib/persian";
import { useApiQuery } from "@/hooks/use-api-query";
import { useRequireRole } from "@/hooks/use-require-role";
import { toast } from "sonner";
export const Route = createFileRoute("/_app/settings")({
  component: SettingsPageGuard,
});

function SettingsPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert"]);
  if (loading || !allowed) return null;
  return <SettingsPage />;
}

function SettingsPage() {
  const queryClient = useQueryClient();
  const [categoryWeights, setCategoryWeights] = useState<
    Array<{ key: EvalCategoryKey; label: string; weight: number }>
  >(() => EVAL_CATEGORIES.map((c) => ({ key: c.key, label: c.label, weight: c.weight })));

  const { data: loadedThresholds } = useApiQuery({
    queryKey: SCORE_THRESHOLDS_QUERY_KEY,
    queryFn: fetchScoreThresholds,
  });

  const [scoreThresholds, setScoreThresholds] = useState<ScoreThresholds>(DEFAULT_SCORE_THRESHOLDS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCategoryWeights(getEvalCategoriesEffective());
  }, []);

  useEffect(() => {
    if (loadedThresholds) setScoreThresholds(loadedThresholds);
  }, [loadedThresholds]);

  const weightsSum = useMemo(
    () => categoryWeights.reduce((s, c) => s + c.weight, 0),
    [categoryWeights],
  );

  function updateCategoryWeight(key: EvalCategoryKey, raw: string) {
    const n = Number(raw);
    const weight = Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
    setCategoryWeights((prev) => prev.map((row) => (row.key === key ? { ...row, weight } : row)));
  }

  function updateScoreThreshold(key: ScoreThresholdKey, raw: string) {
    const n = Number(raw);
    const value = Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : 0;
    setScoreThresholds((prev) => ({ ...prev, [key]: value }));
  }

  async function saveSettings() {
    setSaving(true);
    try {
      persistEvalCategoryWeights(
        Object.fromEntries(categoryWeights.map((c) => [c.key, c.weight])) as Record<
          EvalCategoryKey,
          number
        >,
      );
      await saveScoreThresholds(scoreThresholds);
      await queryClient.invalidateQueries({ queryKey: SCORE_THRESHOLDS_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ["manager-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["qc-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["agent-dashboard"] });
      toast.success("تنظیمات ذخیره شد.", {
        description:
          weightsSum === 100
            ? "آستانه‌های امتیاز برای همه کاربران در سرور ذخیره شد."
            : `مجموع وزن‌ها ${toPersianDigits(weightsSum)}٪ است. آستانه‌ها برای همه کاربران ذخیره شد.`,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطا در ذخیره تنظیمات");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-1">تنظیمات سیستم</h2>
        <p className="text-sm text-muted-foreground">پیکربندی معیارها و آستانه‌ها</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title="پارامترهای ارزیابی عملکرد">
          <div className="space-y-3">
            {categoryWeights.map((c) => (
              <div
                key={c.key}
                className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border bg-muted/20"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-9 rounded-lg bg-primary/10 grid place-items-center shrink-0">
                    <Sliders className="size-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{c.label}</div>
                    <div className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                      {c.key}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-muted-foreground">وزن</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    step={1}
                    dir="ltr"
                    aria-label={`وزن ${c.label}`}
                    value={c.weight}
                    onChange={(e) => updateCategoryWeight(c.key, e.target.value)}
                    className="w-18 rounded-md border border-input bg-background px-2 py-1 text-sm text-center tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">٪</span>
                </div>
              </div>
            ))}
            <p
              className={`text-xs pt-1 ${weightsSum === 100 ? "text-muted-foreground" : "text-amber-600 dark:text-amber-500"}`}
            >
              مجموع وزن‌ها: {toPersianDigits(weightsSum)}٪
              {weightsSum !== 100 ? " — برای تفسیر درصد یابنده، مجموع ۱۰۰٪ توصیه می‌شود." : ""}
            </p>
          </div>
        </SectionCard>

        <SectionCard title="آستانه‌های امتیاز">
          <div className="space-y-3">
            {SCORE_THRESHOLD_ROWS.map((t) => (
              <div
                key={t.key}
                className="flex items-center justify-between p-3 rounded-lg border border-border"
              >
                <div className="flex items-center gap-3">
                  <div className={`size-3 rounded-full ${t.color}`} />
                  <span className="text-sm font-medium">{t.label}</span>
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={10}
                  step={0.1}
                  dir="ltr"
                  aria-label={t.label}
                  value={scoreThresholds[t.key]}
                  onChange={(e) => updateScoreThreshold(t.key, e.target.value)}
                  className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm text-center tabular-nums"
                />
              </div>
            ))}
            <p className="text-xs text-muted-foreground pt-1">
              این آستانه‌ها در سرور ذخیره می‌شوند و برای همه کاربران یکسان است. ارزیابی بحرانی یعنی
              حداقل یک پارامتر (لحن، همدلی، حل مسئله، یا وضوح) زیر{" "}
              {toPersianDigits(scoreThresholds.criticalBelow)} باشد.
            </p>
          </div>
        </SectionCard>
      </div>

      <div className="flex justify-start">
        <button
          type="button"
          onClick={() => void saveSettings()}
          disabled={saving}
          className="rounded-lg gradient-primary text-white px-6 py-2.5 text-sm font-medium shadow-soft disabled:opacity-60"
        >
          {saving ? "در حال ذخیره…" : "ذخیره تنظیمات"}
        </button>
      </div>
    </div>
  );
}
