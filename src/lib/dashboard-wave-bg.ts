/** Recolored wave-haikei assets (#F0F8F0 base, #CEECD1 wave). */
export const DASHBOARD_WAVE_BACKGROUNDS = [
  "/wave-taraz-0.svg",
  "/wave-taraz-1.svg",
  "/wave-taraz-2.svg",
  "/wave-taraz-3.svg",
  "/wave-taraz-4.svg",
] as const;

/** Stable wave per route — same page keeps the same background. */
export function getDashboardWaveUrl(pathname: string): (typeof DASHBOARD_WAVE_BACKGROUNDS)[number] {
  let hash = 0;
  for (let i = 0; i < pathname.length; i++) {
    hash = (hash * 31 + pathname.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % DASHBOARD_WAVE_BACKGROUNDS.length;
  return DASHBOARD_WAVE_BACKGROUNDS[index];
}
