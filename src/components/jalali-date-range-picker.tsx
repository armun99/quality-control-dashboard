"use client";

import DatePicker, { type DateObject } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";

import { normalizeDateRangeKeys, parseDateKeyLocal, toLocalDateKey } from "@/lib/persian";

type JalaliDateRangePickerProps = {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  placeholder?: string;
  className?: string;
};

function dateObjectToKey(obj: DateObject | undefined): string {
  if (!obj) return "";
  return toLocalDateKey(obj.toDate());
}

export function JalaliDateRangePicker({
  from,
  to,
  onChange,
  placeholder = "از تاریخ — تا تاریخ",
  className,
}: JalaliDateRangePickerProps) {
  const range = normalizeDateRangeKeys(from, to);
  const values: Date[] = [];
  if (range) {
    const start = parseDateKeyLocal(range.lo);
    const end = parseDateKeyLocal(range.hi);
    if (start) values.push(start);
    if (end && range.hi !== range.lo) values.push(end);
  }

  return (
    <DatePicker
      value={values.length > 0 ? values : undefined}
      onChange={(val) => {
        if (!val) {
          onChange("", "");
          return;
        }
        const arr = (Array.isArray(val) ? val : [val]) as DateObject[];
        const keys = arr.map(dateObjectToKey).filter(Boolean);
        if (keys.length === 0) return;

        // Range mode: wait until both ends are chosen before applying filter
        if (keys.length < 2) return;

        const sorted = normalizeDateRangeKeys(keys[0], keys[1]);
        if (!sorted) return;
        onChange(sorted.lo, sorted.hi);
      }}
      range
      rangeHover
      calendar={persian}
      locale={persian_fa}
      calendarPosition="bottom-right"
      format="YYYY/MM/DD"
      placeholder={placeholder}
      inputClass={className}
      // Render calendar on document.body so parent overflow/z-index cannot hide it
      portal
      zIndex={10000}
      containerClassName="w-full"
    />
  );
}
