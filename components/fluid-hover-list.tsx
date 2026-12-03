"use client";

import {
  createContext,
  useContext,
  useRef,
  type ComponentPropsWithoutRef,
  type ElementType,
  type ReactNode,
} from "react";
import { FluidHoverHighlight } from "@/components/fluid-hover-highlight";
import { useFluidHover, useRegisterFluidHoverItem } from "@/hooks/use-fluid-hover";
import { cn } from "@/lib/utils";

/**
 * Une liste (menu, barre de navigation, pile de liens) dont le survol est
 * un seul fond `bg-hover` qui glisse d'un élément à l'autre (Fluid
 * Functionalism, « fluid hover »). Les éléments se touchent (gap 0) pour
 * que le fond glisse au lieu de clignoter, et seuls les éléments cliquables
 * s'inscrivent.
 *
 * ```tsx
 * <FluidHoverList axis="x" className="flex">
 *   {links.map((link, i) => (
 *     <FluidHoverItem key={link.href} index={i}>
 *       <Link href={link.href}>…</Link>
 *     </FluidHoverItem>
 *   ))}
 * </FluidHoverList>
 * ```
 */

type Register = (index: number, element: HTMLElement | null) => void;

const RegisterContext = createContext<Register | undefined>(undefined);

type FluidHoverListProps<T extends ElementType> = {
  as?: T;
  axis?: "x" | "y" | "xy";
  /** Rayon du fond de survol, aligné sur celui des éléments. */
  highlightClassName?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "children">;

export function FluidHoverList<T extends ElementType = "div">({
  as,
  axis = "y",
  highlightClassName,
  className,
  children,
  ...props
}: FluidHoverListProps<T>) {
  const Comp: ElementType = as ?? "div";
  const containerRef = useRef<HTMLElement>(null);
  const hover = useFluidHover(containerRef, { axis, gapClick: false });

  return (
    <Comp ref={containerRef} {...hover.handlers} {...props} className={cn("relative", className)}>
      <FluidHoverHighlight hover={hover} className={cn("rounded-lg", highlightClassName)} />
      <RegisterContext.Provider value={hover.registerItem}>{children}</RegisterContext.Provider>
    </Comp>
  );
}

type FluidHoverItemProps<T extends ElementType> = {
  as?: T;
  index: number;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "children">;

/** Élément inscrit dans la liste : son contenu passe au-dessus du fond. */
export function FluidHoverItem<T extends ElementType = "div">({
  as,
  index,
  className,
  children,
  ...props
}: FluidHoverItemProps<T>) {
  const Comp: ElementType = as ?? "div";
  const ref = useRef<HTMLElement>(null);
  const register = useContext(RegisterContext);
  useRegisterFluidHoverItem(register, index, ref);

  return (
    <Comp ref={ref} {...props} className={cn("relative", className)}>
      {children}
    </Comp>
  );
}
