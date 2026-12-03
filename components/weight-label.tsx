import type { ReactNode } from "react";
import { fontWeights } from "@/lib/font-weight";
import { cn } from "@/lib/utils";

/**
 * Libellé qui passe de normal à demi-gras quand il devient actif, sans
 * décaler ses voisins (Fluid Functionalism, « ghost span ») : une copie
 * invisible au demi-gras réserve la largeur, la copie visible anime
 * `font-variation-settings`.
 */
export function WeightLabel({
  active,
  children,
  className,
}: {
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-grid min-w-0 flex-1", className)}>
      <span
        className="col-start-1 row-start-1 truncate transition-[color,font-variation-settings] duration-80"
        style={{ fontVariationSettings: active ? fontWeights.semibold : fontWeights.normal }}
      >
        {children}
      </span>
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 truncate"
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        {children}
      </span>
    </span>
  );
}
