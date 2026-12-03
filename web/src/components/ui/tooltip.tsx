import { cloneElement, useId, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from "react"
import { cn } from "@/lib/utils"

type TooltipProps = {
  /** The trigger; it receives aria-describedby unless `labelOnly` is set. */
  children: ReactElement<{ "aria-describedby"?: string }>
  content: ReactNode
  side?: "top" | "bottom"
  align?: "center" | "start" | "end"
  /** The trigger already carries the same text as aria-label; keep the tip visual only. */
  labelOnly?: boolean
  className?: string
}

/**
 * CSS-only tooltip: shows on hover after a short delay and immediately on
 * keyboard focus. No portal and no inline styles, so it works under a strict CSP.
 */
export function Tooltip({ children, content, side = "bottom", align = "center", labelOnly = false, className }: TooltipProps) {
  const id = useId()
  const trigger = labelOnly ? children : cloneElement(children, { "aria-describedby": id })

  return (
    <span className="group/tip relative inline-flex">
      {trigger}
      <span
        id={id}
        role={labelOnly ? undefined : "tooltip"}
        aria-hidden={labelOnly || undefined}
        className={cn(
          "pointer-events-none absolute z-40 w-max max-w-72 rounded-[8px] bg-tip px-2.5 py-1.5 text-[0.8125rem] leading-snug font-medium text-tip-ink shadow-[0_6px_20px_var(--color-shade-strong)]",
          "invisible opacity-0 transition-[opacity,translate,visibility] duration-150 ease-out",
          "group-hover/tip:visible group-hover/tip:translate-y-0 group-hover/tip:opacity-100 group-hover/tip:delay-300",
          "group-has-[:focus-visible]/tip:visible group-has-[:focus-visible]/tip:translate-y-0 group-has-[:focus-visible]/tip:opacity-100 group-has-[:focus-visible]/tip:delay-0",
          side === "bottom" ? "top-full mt-2 -translate-y-0.5" : "bottom-full mb-2 translate-y-0.5",
          align === "center" && "left-1/2 -translate-x-1/2",
          align === "start" && "left-0",
          align === "end" && "right-0",
          className,
        )}
      >
        {content}
      </span>
    </span>
  )
}

/** Round icon button used in the header and under answers. */
export function IconButton({
  label,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        "inline-grid size-9 place-items-center rounded-[10px] text-ink-soft transition-[background-color,color,scale] duration-150 ease-out",
        "hover:bg-hover hover:text-ink active:scale-95 disabled:opacity-45 disabled:hover:bg-transparent disabled:active:scale-100",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
