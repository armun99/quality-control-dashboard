import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ExternalLink,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  User,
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
import { useRequireRole } from "@/hooks/use-require-role";
import { useAuth, isManagerLike } from "@/hooks/use-auth";
import { useApiQuery } from "@/hooks/use-api-query";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  mapInstructionArticle,
  type InstructionArticleDto,
  type InstructionCard,
} from "@/lib/instruction-cards";
export const Route = createFileRoute("/_app/instructions")({
  component: InstructionsPageGuard,
});

function InstructionsPageGuard() {
  const { allowed, loading } = useRequireRole(["manager", "supervisor", "qc_expert", "support_agent"]);
  if (loading || !allowed) return null;
  return <InstructionsPage />;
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

function InstructionsPage() {
  const { roles } = useAuth();
  const canManage = isManagerLike(roles) || roles.includes("qc_expert");
  const qc = useQueryClient();

  const { data: cards = [], isLoading } = useApiQuery({
    queryKey: ["instructions"],
    queryFn: async () => {
      const rows = await apiGet<InstructionArticleDto[]>("/api/instructions");
      return rows.map(mapInstructionArticle);
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [personName, setPersonName] = useState("");
  const [title, setTitle] = useState("");
  const [href, setHref] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setEditingId(null);
    setPersonName("");
    setTitle("");
    setHref("");
    setImagePreview(null);
    setImageBase64(null);
    setRemoveImage(false);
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

  const openEditForm = (card: InstructionCard) => {
    setEditingId(card.id);
    setPersonName(card.personName);
    setTitle(card.title);
    setHref(card.href);
    setImagePreview(card.imageUrl);
    setImageBase64(null);
    setRemoveImage(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setFormOpen(true);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast.error("فقط تصاویر JPG، PNG یا WebP مجاز است");
      e.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("حجم تصویر نباید بیشتر از ۲ مگابایت باشد");
      e.target.value = "";
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setImagePreview(dataUrl);
      setImageBase64(dataUrl);
      setRemoveImage(false);
    } catch {
      toast.error("خواندن تصویر ناموفق بود");
    }
  };

  const clearImage = () => {
    setImagePreview(null);
    setImageBase64(null);
    setRemoveImage(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {
        person_name: personName.trim(),
        title: title.trim(),
        href: href.trim(),
      };
      if (imageBase64) body.image_base64 = imageBase64;
      if (editingId && removeImage && !imageBase64) body.remove_image = true;

      if (editingId) {
        return apiPut<InstructionArticleDto>(`/api/instructions/${editingId}`, body);
      }
      return apiPost<InstructionArticleDto>("/api/instructions", body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["instructions"] });
      toast.success(editingId ? "مقاله به‌روزرسانی شد" : "مقاله اضافه شد");
      handleFormOpenChange(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "خطا در ذخیره");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/instructions/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["instructions"] });
      toast.success("مقاله حذف شد");
      handleFormOpenChange(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "خطا در حذف");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim() || !title.trim() || !href.trim()) {
      toast.error("نام، عنوان و لینک را پر کنید");
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="w-full space-y-8">
      {/* دکمه چپ (فیزیکی) + عنوان راست */}
      <header className="flex items-start gap-4 w-full" dir="ltr">
        {canManage && (
          <Button type="button" onClick={openCreateForm} size="sm" className="shrink-0 gap-1.5">
            <Plus className="size-4" aria-hidden />
            افزودن مقاله
          </Button>
        )}
        <div className="flex-1 min-w-0 text-right" dir="rtl">
          <h1 className="text-2xl font-bold tracking-tight">دستورالعمل‌ها</h1>

        </div>
      </header>

      <Dialog open={formOpen} onOpenChange={handleFormOpenChange}>
        <DialogContent className="sm:max-w-md gap-0 p-0 overflow-hidden " dir="rtl">
          <DialogHeader className="px-6 pt-6 pb-4 space-y-1 text-right sm:text-right items-start">
            <DialogTitle className="text-right w-full">
              {editingId ? "ویرایش مقاله" : "مقاله جدید"}
            </DialogTitle>
            <DialogDescription className="text-right w-full">
              عنوان، لینک داک و تصویر کارت را وارد کنید.
            </DialogDescription>
          </DialogHeader>
          <Separator />
          <form onSubmit={handleSubmit}>
            <div className="px-6 py-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="instruction-person" className="text-xs">
                    نام واحد
                  </Label>
                  <Input
                    id="instruction-person"
                    value={personName}
                    onChange={(e) => setPersonName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="instruction-title" className="text-xs">
                    عنوان
                  </Label>
                  <Input
                    id="instruction-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="عنوان دستورالعمل"
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="instruction-href" className="text-xs">
                    لینک داک
                  </Label>
                  <Input
                    id="instruction-href"
                    type="url"
                    dir="ltr"
                    className="text-left h-9 text-sm"
                    value={href}
                    onChange={(e) => setHref(e.target.value)}
                    placeholder="https://docs.google.com/..."
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">تصویر کارت</Label>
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
                  {imagePreview && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={clearImage}
                    >
                      حذف
                    </Button>
                  )}
                </div>
                {imagePreview ? (
                  <div className="relative h-28 w-full overflow-hidden rounded-lg border bg-muted">
                    <img src={imagePreview} alt="" className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <div className="flex h-20 items-center justify-center rounded-lg border border-dashed bg-muted/30 text-xs text-muted-foreground">
                    بدون تصویر
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">حداکثر ۲ مگابایت</p>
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
                    if (window.confirm("این مقاله حذف شود؟")) {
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

      {isLoading ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="size-6 animate-spin" aria-hidden />
        </div>
      ) : cards.length === 0 ? (
        <Card className="border-dashed shadow-none">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
              <BookOpen className="size-6 text-muted-foreground" aria-hidden />
            </div>
            <p className="text-sm font-medium text-foreground">هنوز دستورالعملی ثبت نشده است</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {canManage ? "با دکمهٔ افزودن مقاله، اولین مورد را بسازید." : "به‌زودی محتوا اضافه می‌شود."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cards.map((card) => (
            <InstructionCardItem
              key={card.id}
              card={card}
              canManage={canManage}
              onEdit={() => openEditForm(card)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function InstructionCardItem({
  card,
  canManage,
  onEdit,
}: {
  card: InstructionCard;
  canManage: boolean;
  onEdit: () => void;
}) {
  return (
    <Card className="group overflow-hidden transition-shadow hover:shadow-md">
      <a
        href={card.href}
        target="_blank"
        rel="noopener noreferrer"
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
          {card.imageUrl ? (
            <img
              src={card.imageUrl}
              alt=""
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/5 to-primary/10 text-primary/60">
              <User className="size-8" aria-hidden />
              <span className="text-xs text-muted-foreground">بدون تصویر</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
          <span className="absolute left-3 top-3 flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm opacity-0 transition-opacity group-hover:opacity-100">
            <ExternalLink className="size-4" aria-hidden />
          </span>
        </div>
      </a>
      <CardHeader className="p-4 pb-2">
        <Badge variant="secondary" className="mb-2 w-fit font-normal">
          {card.personName}
        </Badge>
        <CardTitle className="text-base leading-snug line-clamp-2">{card.title}</CardTitle>
        <CardDescription className="sr-only">لینک خارجی</CardDescription>
      </CardHeader>
      <CardFooter className="flex items-center justify-between gap-2 border-t bg-muted/20 px-4 py-3">
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" asChild>
          <a href={card.href} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-3.5" />
            باز کردن
          </a>
        </Button>
        {canManage && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-xs text-muted-foreground"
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
