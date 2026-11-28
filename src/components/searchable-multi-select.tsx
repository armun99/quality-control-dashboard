"use client";

import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toPersianDigits } from "@/lib/persian";
import type { SearchableSelectOption } from "@/components/searchable-select";

export type SearchableMultiSelectProps = {
  values: string[];
  onValuesChange: (values: string[]) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  id?: string;
  searchable?: boolean;
  /** Max agent names shown in trigger before switching to count label */
  maxLabelCount?: number;
};

function formatTriggerLabel(
  values: string[],
  options: SearchableSelectOption[],
  placeholder: string,
  maxLabelCount: number,
): string {
  if (values.length === 0) return placeholder;
  const labels = values
    .map((v) => options.find((o) => o.value === v)?.label)
    .filter(Boolean) as string[];
  if (labels.length === 0) return placeholder;
  if (labels.length <= maxLabelCount) return labels.join("، ");
  return `${toPersianDigits(labels.length)} کارشناس انتخاب‌شده`;
}

export function SearchableMultiSelect({
  values,
  onValuesChange,
  options,
  placeholder = "انتخاب کنید...",
  searchPlaceholder = "جستجو...",
  emptyText = "موردی یافت نشد",
  disabled = false,
  className,
  triggerClassName,
  contentClassName,
  id,
  searchable,
  maxLabelCount = 2,
}: SearchableMultiSelectProps) {
  const [open, setOpen] = React.useState(false);
  const selectableOptions = options.filter((o) => o.value !== "" && !o.disabled);
  const showSearch = searchable ?? selectableOptions.length > 4;

  const toggleValue = (value: string) => {
    if (values.includes(value)) {
      onValuesChange(values.filter((v) => v !== value));
    } else {
      onValuesChange([...values, value]);
    }
  };

  const triggerLabel = formatTriggerLabel(values, options, placeholder, maxLabelCount);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "h-10 w-full justify-between gap-2 px-3 font-normal shadow-sm bg-background hover:bg-background",
            values.length === 0 && "text-muted-foreground",
            triggerClassName,
            className,
          )}
        >
          <span className="truncate text-right flex-1 text-sm">{triggerLabel}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-[var(--radix-popover-trigger-width)] p-0 shadow-lg", contentClassName)}
        align="start"
        side="bottom"
        sideOffset={4}
        avoidCollisions={false}
        dir="rtl"
      >
        <Command dir="rtl" shouldFilter={showSearch}>
          {showSearch && <CommandInput placeholder={searchPlaceholder} className="h-9 text-sm" />}
          {values.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
              <span className="text-xs text-muted-foreground">
                {toPersianDigits(values.length)} انتخاب‌شده
              </span>
              <button
                type="button"
                onClick={() => onValuesChange([])}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="size-3" />
                پاک کردن
              </button>
            </div>
          )}
          <CommandList className="max-h-[280px] overflow-y-auto p-1">
            <CommandEmpty className="py-4 text-xs">{emptyText}</CommandEmpty>
            <CommandGroup>
              {selectableOptions.map((opt) => {
                const isSelected = values.includes(opt.value);
                return (
                  <CommandItem
                    key={opt.value + opt.label}
                    value={[opt.label, opt.keywords, opt.value].filter(Boolean).join(" ")}
                    onSelect={() => toggleValue(opt.value)}
                    className={cn(
                      "cursor-pointer rounded-md text-sm text-right aria-selected:bg-accent",
                      opt.className,
                    )}
                  >
                    <Check
                      className={cn("ml-2 size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                    />
                    <span className="flex-1 truncate">{opt.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
