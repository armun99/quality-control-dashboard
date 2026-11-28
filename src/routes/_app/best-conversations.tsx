import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ExternalLink,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useRequireRole } from "@/hooks/use-require-role";
import { useAuth, isManagerLike } from "@/hooks/use-auth";
import { useApiQuery } from "@/hooks/use-api-query";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  mapBestConversation,
  type BestConversationCard,
  type BestConversationDto,
} from "@/lib/best-conversations";

export const Route = createFileRoute("/_app/best-conversations")({
  component: BestConversationsPageGuard,
});

function BestConversationsPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert", "support_agent"]);
  if (loading || !allowed) return null;
  return <BestConversationsPage />;
}

const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("خواندن فایل ناموفق بود"));
    reader.readAsDataURL(file);
  });
}

function BestConversationsPage() {
  const { roles } = useAuth();
  const canManage = isManagerLike(roles) || roles.includes("qc_expert");
  const qc = useQueryClient();

  const { data: cards = [], isLoading } = useApiQuery({
    queryKey: ["best-conversations"],
    queryFn: async () => {
      const rows = await apiGet<BestConversationDto[]>("/api/best-conversations");
      return rows.map(mapBestConversation);
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [agentLabel, setAgentLabel] = useState("");
  const [gapifyHref, setGapifyHref] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [viewing, setViewing] = useState<BestConversationCard | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setNote("");
    setAgentLabel("");
    setGapifyHref("");
    setImagePreview(null);
    setImageBase64(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFormOpenChange = (open: boolean) => {
    setFormOpen(open);
    if (!open) resetForm();
  };

  const openCreateForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (card: BestConversationCard) => {
    setEditingId(card.id);
    setTitle(card.title);
    setNote(card.note ?? "");
    setAgentLabel(card.agentLabel ?? "");
    setGapifyHref(card.gapifyHref ?? "");
    setImagePreview(card.imageUrl);
    setImageBase64(null);
    setFormOpen(true);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast.error("فقط JPEG، PNG یا WebP مجاز است");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("حجم تصویر حداکثر ۲ مگابایت است");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setImagePreview(dataUrl);
      setImageBase64(dataUrl);
    } catch {
      toast.error("خواندن تصویر ناموفق بود");
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        title: title.trim(),
        note: note.trim() || null,
        agent_label: agentLabel.trim() || null,
        gapify_href: gapifyHref.trim() || null,
        ...(imageBase64 ? { image_base64: imageBase64 } : {}),
      };
      if (editingId) {
        return apiPut<BestConversationDto>(`/api/best-conversations/${editingId}`, body);
      }
      if (!imageBase64) throw new Error("اسکرین‌شات گفتگو الزامی است");
      return apiPost<BestConversationDto>("/api/best-conversations", {
        ...body,
        image_base64: imageBase64,
      });
    },
    onSuccess: () => {
      toast.success(editingId ? "گفتگو به‌روز شد" : "گفتگو به کتابخانه اضافه شد");
      void qc.invalidateQueries({ queryKey: ["best-conversations"] });
      handleFormOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "خطا در ذخیره"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/best-conversations/${id}`),
    onSuccess: () => {
      toast.success("حذف شد");
      void qc.invalidateQueries({ queryKey: ["best-conversations"] });
      handleFormOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "خطا در حذف"),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("عنوان الزامی است");
      return;
    }
    if (!editingId && !imageBase64) {
      toast.error("اسکرین‌شات گفتگو الزامی است");
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="w-full space-y-8">
      <header className="flex items-start gap-4 w-full" dir="ltr">
        {canManage && (
          <Button type="button" onClick={openCreateForm} size="sm" className="shrink-0 gap-1.5">
            <Plus className="size-4" aria-hidden />
            افزودن گفتگو
          </Button>
        )}
        <div className="flex-1 min-w-0 text-right" dir="rtl">
          <h1 className="text-2xl font-bold tracking-tight">کتابخانه گفتگوهای برتر</h1>
          <p className="text-sm text-muted-foreground mt-1">
            نمونه‌های موفق چت برای یادگیری کارشناسان پشتیبانی
          </p>
        </div>
      </header>

      <Dialog open={formOpen} onOpenChange={handleFormOpenChange}>
        <DialogContent className="sm:max-w-md gap-0 p-0 overflow-hidden" dir="rtl">
          <DialogHeader className="px-6 pt-6 pb-4 space-y-1 text-right sm:text-right items-start">
            <DialogTitle className="text-right w-full">
              {editingId ? "ویرایش گفتگو" : "گفتگوی برتر جدید"}
            </DialogTitle>
            <DialogDescription className="text-right w-full">
              عنوان، اسکرین‌شات و در صورت نیاز لینک Gapify را وارد کنید.
            </DialogDescription>
          </DialogHeader>
          <Separator />
          <form onSubmit={handleSubmit}>
            <div className="px-6 py-4 space-y-4 max-h-[60vh] overflow-y-auto">
              <div className="space-y-1.5">
                <Label htmlFor="best-title" className="text-xs">
                  عنوان
                </Label>
                <Input
                  id="best-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثلاً: همدلی در پیگیری واریز"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="best-note" className="text-xs">
                  نکته آموزشی (اختیاری)
                </Label>
                <Textarea
                  id="best-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="چرا این گفتگو الگو است؟"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="best-agent" className="text-xs">
                  نام کارشناس (اختیاری)
                </Label>
                <Input
                  id="best-agent"
                  value={agentLabel}
                  onChange={(e) => setAgentLabel(e.target.value)}
                  placeholder="نام نمایشی کارشناس"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="best-gapify" className="text-xs">
                  لینک Gapify (اختیاری)
                </Label>
                <Input
                  id="best-gapify"
                  type="url"
                  dir="ltr"
                  className="text-left h-9 text-sm"
                  value={gapifyHref}
                  onChange={(e) => setGapifyHref(e.target.value)}
                  placeholder="https://app.gapify.ai/..."
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">اسکرین‌شات گفتگو {!editingId && "*"}</Label>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" asChild>
                    <label className="cursor-pointer">
                      <ImagePlus className="size-3.5" aria-hidden />
                      انتخاب
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={ACCEPTED_IMAGE_TYPES.join(",")}
                        className="sr-only"
                        onChange={handleImageChange}
                      />
                    </label>
                  </Button>
                </div>
                {imagePreview ? (
                  <div className="relative h-40 w-full overflow-hidden rounded-lg border bg-muted">
                    <img src={imagePreview} alt="" className="h-full w-full object-contain bg-muted" />
                  </div>
                ) : (
                  <div className="flex h-20 items-center justify-center rounded-lg border border-dashed bg-muted/30 text-xs text-muted-foreground">
                    بدون تصویر
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">JPEG / PNG / WebP · حداکثر ۲ مگابایت</p>
              </div>
            </div>
            <Separator />
            <DialogFooter className="px-6 py-4 gap-2 sm:gap-2 flex-row-reverse sm:flex-row-reverse">
              {editingId && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="gap-1.5 me-auto"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm("این گفتگو از کتابخانه حذف شود؟")) {
                      deleteMutation.mutate(editingId);
                    }
                  }}
                >
                  <Trash2 className="size-3.5" />
                  حذف
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => handleFormOpenChange(false)}>
                انصراف
              </Button>
              <Button type="submit" size="sm" disabled={saveMutation.isPending} className="gap-1.5">
                {saveMutation.isPending && <Loader2 className="size-3.5 animate-spin" />}
                {editingId ? "ذخیره" : "ثبت"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent
          className="sm:max-w-3xl gap-0 p-0 overflow-hidden max-h-[90vh] flex flex-col"
          dir="rtl"
        >
          {viewing && (
            <>
              <DialogHeader className="px-6 pt-6 pb-3 pe-12 text-right shrink-0">
                <DialogTitle className="text-right">{viewing.title}</DialogTitle>
                {viewing.agentLabel && (
                  <DialogDescription className="text-right">{viewing.agentLabel}</DialogDescription>
                )}
              </DialogHeader>
              <div className="px-6 pb-4 flex-1 min-h-0 overflow-y-auto space-y-3">
                <div className="rounded-lg border bg-muted overflow-hidden">
                  <img
                    src={viewing.imageUrl}
                    alt={viewing.title}
                    className="w-full max-h-[60vh] object-contain bg-muted"
                  />
                </div>
                {viewing.note && (
                  <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">
                    {viewing.note}
                  </p>
                )}
              </div>
              <Separator />
              <DialogFooter className="px-6 py-4 gap-2 flex-row-reverse sm:flex-row-reverse sm:justify-start">
                {viewing.gapifyHref && (
                  <Button asChild className="gap-1.5">
                    <a href={viewing.gapifyHref} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4" />
                      مشاهده در Gapify
                    </a>
                  </Button>
                )}
                <Button variant="outline" onClick={() => setViewing(null)} className="gap-1.5">
                  <X className="size-4" />
                  بستن
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {isLoading ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="size-6 animate-spin" aria-hidden />
        </div>
      ) : cards.length === 0 ? (
        <Card className="border-dashed shadow-none">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
              <Sparkles className="size-6 text-muted-foreground" aria-hidden />
            </div>
            <p className="text-sm font-medium text-foreground">هنوز گفتگوی برتری ثبت نشده است</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {canManage
                ? "با دکمهٔ افزودن گفتگو، اولین نمونه را بسازید."
                : "به‌زودی نمونه‌های آموزشی اضافه می‌شود."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cards.map((card) => (
            <BestConversationCardItem
              key={card.id}
              card={card}
              canManage={canManage}
              onEdit={() => openEditForm(card)}
              onView={() => setViewing(card)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function BestConversationCardItem({
  card,
  canManage,
  onEdit,
  onView,
}: {
  card: BestConversationCard;
  canManage: boolean;
  onEdit: () => void;
  onView: () => void;
}) {
  return (
    <Card className="group overflow-hidden transition-shadow hover:shadow-md">
      <button
        type="button"
        onClick={onView}
        className="block w-full text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
          <img
            src={card.imageUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
      </button>
      <CardHeader className="p-4 pb-2">
        {card.agentLabel && (
          <Badge variant="secondary" className="mb-2 w-fit font-normal">
            {card.agentLabel}
          </Badge>
        )}
        <CardTitle className="text-base leading-snug line-clamp-2">{card.title}</CardTitle>
        {card.note && (
          <CardDescription className="line-clamp-2 mt-1">{card.note}</CardDescription>
        )}
      </CardHeader>
      <CardFooter className="flex items-center justify-between gap-2 border-t bg-muted/20 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={onView}>
            مشاهده
          </Button>
          {card.gapifyHref && (
            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" asChild>
              <a href={card.gapifyHref} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" />
                Gapify
              </a>
            </Button>
          )}
        </div>
        {canManage && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
            ویرایش
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
