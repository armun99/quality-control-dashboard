/** Client-safe labels for evaluation external links (URLs stay on the server). */

export function evaluationExternalLinkPath(evaluationId: string): string {
  return `/api/external/evaluation/${encodeURIComponent(evaluationId)}`;
}

export function canShowEvaluationExternalLink(params: {
  refId: string | null | undefined;
  contactChannel?: string | null;
}): boolean {
  const id = params.refId?.trim();
  if (!id) return false;
  const channel = params.contactChannel?.trim();
  return channel === "چت" || channel === "تیکت";
}

export function evaluationExternalLinkLabel(contactChannel?: string | null): string {
  const channel = contactChannel?.trim();
  if (channel === "تیکت") return "مشاهده تیکت";
  if (channel === "چت") return "مشاهده چت";
  return "مشاهده در سامانه";
}
