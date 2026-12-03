import type { SVGProps } from "react"

// One hand-drawn set: 20px grid, 1.6 stroke, round caps. Decorative by default.
type IconProps = SVGProps<SVGSVGElement>

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export function ArrowDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10 4v12M5 11l5 5 5-5" />
    </Icon>
  )
}

export function SendIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10 16V4M5 9l5-5 5 5" />
    </Icon>
  )
}

export function StopIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false" {...props}>
      <rect x="6" y="6" width="8" height="8" rx="1.75" fill="currentColor" />
    </svg>
  )
}

export function NewChatIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.25 3.75H5.5a1.75 1.75 0 0 0-1.75 1.75v9a1.75 1.75 0 0 0 1.75 1.75h9a1.75 1.75 0 0 0 1.75-1.75v-3.75" />
      <path d="M14.4 3.1a1.5 1.5 0 0 1 2.12 2.12L10.6 11.15l-2.85.7.7-2.85z" />
    </Icon>
  )
}

export function LogoutIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 3.75H5.25a1.5 1.5 0 0 0-1.5 1.5v9.5a1.5 1.5 0 0 0 1.5 1.5H8" />
      <path d="M12.5 6.25 16.25 10l-3.75 3.75M16 10H7.75" />
    </Icon>
  )
}

export function CopyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="7" y="7" width="9.25" height="9.25" rx="2" />
      <path d="M13 4.5v-.25A1.5 1.5 0 0 0 11.5 2.75H5.25a1.5 1.5 0 0 0-1.5 1.5v6.25A1.5 1.5 0 0 0 5.25 12h.25" />
    </Icon>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </Icon>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
    </Icon>
  )
}

export function AlertIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 6.25v4.5M10 13.6v.15" />
    </Icon>
  )
}

export function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 6v4.25l2.75 1.75" />
    </Icon>
  )
}

export function EyeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 10s2.75-4.75 7.5-4.75S17.5 10 17.5 10s-2.75 4.75-7.5 4.75S2.5 10 2.5 10z" />
      <circle cx="10" cy="10" r="2.25" />
    </Icon>
  )
}

export function EyeOffIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 3.5 16.5 16.5" />
      <path d="M8.5 5.45A7.9 7.9 0 0 1 10 5.25c4.75 0 7.5 4.75 7.5 4.75a13.4 13.4 0 0 1-2.55 3.05" />
      <path d="M11.6 11.6a2.25 2.25 0 0 1-3.2-3.2" />
      <path d="M5.55 6.9A13.1 13.1 0 0 0 2.5 10s2.75 4.75 7.5 4.75c1.1 0 2.1-.25 3-.65" />
    </Icon>
  )
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 10h11M11 5.5 15.5 10 11 14.5" />
    </Icon>
  )
}

export function SidebarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="3.75" width="14" height="12.5" rx="2.25" />
      <path d="M7.75 3.75v12.5" />
    </Icon>
  )
}

export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.25 5.75h11.5" />
      <path d="M8 5.75v-1.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5" />
      <path d="M5.75 5.75 6.5 15.5a1.5 1.5 0 0 0 1.5 1.25h4a1.5 1.5 0 0 0 1.5-1.25l.75-9.75" />
    </Icon>
  )
}

/** A CV sheet with an empty line: the answer is not backed by the CV. */
export function MissingInCvIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 2.75h6.25l3.5 3.5v11H5.5z" />
      <path d="M11.75 2.75v3.5h3.5" />
      <path d="M8 10h4.5" />
      <path d="M8 13.25h1.25M11.25 13.25h1.25" />
    </Icon>
  )
}

/** The WK monogram from the favicon, drawn in the current accent. */
export function AgentMark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center rounded-[9px] bg-brand text-brand-ink ${className}`}
    >
      <svg viewBox="0 0 32 32" className="size-[78%]" focusable="false">
        <path
          d="M7 10.5l3 11 3-8 3 8 3-11M22 10.5v11M22 16l4-5.5M23.6 14l2.6 7.5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
