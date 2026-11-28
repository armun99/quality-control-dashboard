"use client";

import DatePicker, { type DateObject } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";

import { parseDateKeyLocal, toLocalDateKey } from "@/lib/persian";

type JalaliDatePickerProps = {
  value: string;
  onChange: (nextDateKey: string) => void;
  className?: string;
};

export function JalaliDatePicker({ value, onChange, className }: JalaliDatePickerProps) {
  const selectedDate = value ? parseDateKeyLocal(value) : null;

  return (
    <DatePicker
      value={selectedDate && !Number.isNaN(selectedDate.getTime()) ? selectedDate : undefined}
      onChange={(val) => {
        if (!val) return;
        const dateObject = val as DateObject;
        onChange(toLocalDateKey(dateObject.toDate()));
      }}
      calendar={persian}
      locale={persian_fa}
      calendarPosition="bottom-right"
      format="YYYY/MM/DD"
      inputClass={className}
      portal
      zIndex={10000}
    />
  );
}
