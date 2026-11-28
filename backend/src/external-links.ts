/** Resolve external chat/ticket URLs from server env (never expose in frontend bundle). */

function trimBase(value: string | undefined): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}

export function gapifyConversationUrlFromEnv(chatId: string): string | null {
  const base = trimBase(process.env.GAPIFY_CONVERSATIONS_BASE);
  const id = chatId.trim();
  if (!base || !id) return null;
  return `${base}/${encodeURIComponent(id)}`;
}

export function danaTicketUrlFromEnv(ticketId: string): string | null {
  const base = trimBase(process.env.DANA_TICKET_BASE);
  const id = ticketId.trim();
  if (!base || !id) return null;
  return `${base}/${encodeURIComponent(id)}`;
}

export function evaluationExternalUrlFromEnv(params: {
  refId: string | null | undefined;
  contactChannel: string | null | undefined;
}): string | null {
  const id = params.refId?.trim();
  if (!id) return null;

  const channel = params.contactChannel?.trim();
  if (channel === "تیکت") return danaTicketUrlFromEnv(id);
  if (channel === "چت") return gapifyConversationUrlFromEnv(id);
  return null;
}
