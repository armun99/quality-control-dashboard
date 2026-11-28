import { Galaxy } from "@/components/galaxy";
import { isImmersiveTheme, useTheme } from "@/hooks/use-theme";

/** Full-viewport Galaxy background for Galaxy mode. */
export function ImmersiveThemeBackground() {
  const { theme } = useTheme();
  if (!isImmersiveTheme(theme) || theme !== "legendary") return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#08090f]"
      aria-hidden
    >
      <Galaxy
        className="h-full w-full"
        density={1.15}
        glowIntensity={0.42}
        saturation={0.48}
        hueShift={8}
        twinkleIntensity={0.4}
        rotationSpeed={0.06}
        speed={1}
        mouseInteraction={false}
        transparent={false}
      />
    </div>
  );
}
