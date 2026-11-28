"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";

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

const EMPTY_VALUE = "__searchable_select_empty__";

export type SearchableSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  keywords?: string;
  className?: string;
};

export type SearchableSelectProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  id?: string;
  /** نمایش باکس جستجو؛ پیش‌فرض: وقتی بیش از ۴ گزینه باشد */
  searchable?: boolean;
};

function toItemValue(value: string) {
  return value === "" ? EMPTY_VALUE : value;
}

function fromItemValue(value: string) {
  return value === EMPTY_VALUE ? "" : value;
}

export function SearchableSelect({
  value,
  onValueChange,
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
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const showSearch = searchable ?? options.length > 4;

  const selected = options.find((o) => o.value === value);
  const hasValue = value !== "" && selected != null;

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
            "h-9 w-full justify-between gap-2 px-3 font-normal shadow-sm bg-background hover:bg-background",
            !hasValue && "text-muted-foreground",
            selected?.className,
            triggerClassName,
            className,
          )}
        >
          <span className="truncate text-right flex-1 text-sm">
            {hasValue ? selected!.label : placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-[var(--radix-popover-trigger-width)] p-0 shadow-lg", contentClassName)}
        align="start"
        side="bottom"
        sideOffset={4}
        collisionPadding={12}
        avoidCollisions
        dir="rtl"
      >
        <Command dir="rtl" shouldFilter={showSearch}>
          {showSearch && <CommandInput placeholder={searchPlaceholder} className="h-9 text-sm" />}
          <CommandList className="max-h-[280px] overflow-y-auto p-1">
            <CommandEmpty className="py-4 text-xs">{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((opt) => {
                const itemValue = toItemValue(opt.value);
                const isSelected = value === opt.value;
                return (
                  <CommandItem
                    key={itemValue + opt.label}
                    value={[opt.label, opt.keywords, opt.value].filter(Boolean).join(" ")}
                    disabled={opt.disabled}
                    onSelect={() => {
                      onValueChange(fromItemValue(itemValue));
                      setOpen(false);
                    }}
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

/** تبدیل لیست رشته به گزینه + «همه» */
export function stringFilterOptions(
  items: readonly string[],
  allValue = "all",
  allLabel = "همه",
): SearchableSelectOption[] {
  return [
    { value: allValue, label: allLabel },
    ...items.map((item) => ({ value: item, label: item })),
  ];
}
