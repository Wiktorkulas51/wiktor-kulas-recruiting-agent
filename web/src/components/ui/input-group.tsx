import * as React from "react"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

// Adapted from 21st.dev Login Card (mohammadshehadeh / Hirael, id 28353):
// https://21st.dev/@mohammadshehadeh/components/login-01
// Groups an input with an inline trailing action (such as show/hide password)
// using the project's focus ring and error tokens.

function InputGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        "group/input-group relative flex h-12 w-full min-w-0 items-center rounded-[12px] border border-input bg-surface transition-[border-color,box-shadow] duration-200 ease-out",
        "has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:shadow-[0_0_0_3px_var(--color-ring-soft)]",
        "has-[[data-slot=input-group-control][aria-invalid=true]]:border-danger has-[[data-slot=input-group-control][aria-invalid=true]:focus-visible]:shadow-[0_0_0_3px_var(--color-danger-soft)]",
        className,
      )}
      {...props}
    />
  )
}

function InputGroupInput({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        "h-full flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:border-0 focus-visible:shadow-none aria-invalid:border-0 aria-invalid:focus-visible:shadow-none",
        className,
      )}
      {...props}
    />
  )
}

function InputGroupAddon({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-group-addon"
      className={cn("flex shrink-0 items-center pr-1.5", className)}
      {...props}
    />
  )
}

function InputGroupButton({ className, type = "button", ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type={type}
      className={cn(
        "inline-grid size-9 place-items-center rounded-[8px] text-ink-muted transition-colors duration-150 hover:bg-hover hover:text-ink disabled:opacity-45",
        className,
      )}
      {...props}
    />
  )
}

export { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput }
