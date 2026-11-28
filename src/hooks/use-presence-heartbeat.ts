import { useEffect } from "react";

import { apiPost } from "@/lib/api";

const HEARTBEAT_MS = 60_000;

function sendHeartbeat() {
  void apiPost("/api/presence/heartbeat").catch(() => {
    /* ignore — user may be offline or session expired */
  });
}

/** Keeps last_seen_at updated while the user has the dashboard open. */
export function usePresenceHeartbeat(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;

    sendHeartbeat();

    const interval = window.setInterval(sendHeartbeat, HEARTBEAT_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") sendHeartbeat();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);
}
