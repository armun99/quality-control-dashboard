import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { getTodayLocalDateKey } from "@/lib/persian";
import {
  type DashboardDatePreset,
  getDashboardDateRangeBounds,
  getDashboardRangeLabel,
} from "@/lib/dashboard-date-range";

type DashboardDateRangeContextValue = {
  preset: DashboardDatePreset;
  setPreset: (preset: DashboardDatePreset) => void;
  customFrom: string;
  customTo: string;
  setCustomRange: (from: string, to: string) => void;
  startKey: string;
  endKey: string;
  label: string;
};

const DashboardDateRangeContext = createContext<DashboardDateRangeContextValue | null>(null);

export function DashboardDateRangeProvider({
  children,
  defaultPreset = "7d",
}: {
  children: ReactNode;
  defaultPreset?: DashboardDatePreset;
}) {
  const today = getTodayLocalDateKey();
  const [preset, setPreset] = useState<DashboardDatePreset>(defaultPreset);
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);

  const { startKey, endKey } = useMemo(
    () => getDashboardDateRangeBounds(preset, customFrom, customTo),
    [preset, customFrom, customTo],
  );

  const label = useMemo(
    () => getDashboardRangeLabel(preset, startKey, endKey),
    [preset, startKey, endKey],
  );

  const setCustomRange = (from: string, to: string) => {
    setCustomFrom(from);
    setCustomTo(to);
    setPreset("custom");
  };

  const value = useMemo(
    () => ({
      preset,
      setPreset,
      customFrom,
      customTo,
      setCustomRange,
      startKey,
      endKey,
      label,
    }),
    [preset, customFrom, customTo, startKey, endKey, label],
  );

  return (
    <DashboardDateRangeContext.Provider value={value}>
      {children}
    </DashboardDateRangeContext.Provider>
  );
}

export function useDashboardDateRange() {
  const ctx = useContext(DashboardDateRangeContext);
  if (!ctx) {
    throw new Error("useDashboardDateRange must be used within DashboardDateRangeProvider");
  }
  return ctx;
}
