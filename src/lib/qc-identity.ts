export const QC_IDENTITY_FALLBACK = "کارشناس QC";

export function displayQcName(name: string | null | undefined): string {
  const t = name?.trim();
  return t ? t : QC_IDENTITY_FALLBACK;
}
