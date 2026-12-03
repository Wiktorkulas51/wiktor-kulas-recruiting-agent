// Message Thread from Hirael <https://hirael.com/blocks/ai/message-thread>
// MIT · Mohammad Shehadeh · https://github.com/MohammadShehadeh/hirael

"use client";

import * as React from "react";

import { AnimatePresence, motion } from "motion/react";

import { cn } from "@/lib/utils";
import { ArrowDownIcon } from "@/components/icons";

export type MessageRole = "user" | "assistant" | "system";

interface MessageThreadContextValue {
  atBottom: boolean;
  scrollToBottom: () => void;
}

const MessageThreadContext =
  React.createContext<MessageThreadContextValue | null>(null);

const useMessageThread = () => {
  const context = React.useContext(MessageThreadContext);
  if (!context) {
    throw new Error(
      "MessageThread parts must be rendered inside <MessageThread>.",
    );
  }

  return context;
};

const prefersReducedMotion = () => {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
};

interface MessageThreadProps extends React.ComponentProps<"div"> {
  /** Keep the newest message in view while content streams in. */
  follow?: boolean;
  /** How close to the bottom (px) still counts as "at the bottom". */
  threshold?: number;
  /** Rendered over the bottom edge of the viewport, e.g. the scroll button. */
  overlay?: React.ReactNode;
}

const MessageThread = ({
  follow = true,
  threshold = 48,
  overlay,
  className,
  children,
  ...props
}: MessageThreadProps) => {
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const pinnedRef = React.useRef(true);
  const autoScrollingRef = React.useRef(false);
  const [atBottom, setAtBottom] = React.useState(true);

  const scrollToBottom = React.useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    pinnedRef.current = true;
    autoScrollingRef.current = true;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  const onScroll = React.useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const pinned = el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
    // Ignore intermediate positions of a programmatic smooth scroll so the pill doesn't flicker.
    if (autoScrollingRef.current) {
      if (!pinned) return;
      autoScrollingRef.current = false;
    }
    pinnedRef.current = pinned;
    setAtBottom(pinned);
  }, [threshold]);

  // Streaming children grow without re-rendering this container, so watch
  // the content box instead of relying on a render.
  React.useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content || !follow) return;
    viewport.scrollTop = viewport.scrollHeight;
    const observer = new ResizeObserver(() => {
      if (pinnedRef.current) viewport.scrollTop = viewport.scrollHeight;
    });
    observer.observe(content);
    // The viewport also shrinks when the composer grows; keep the newest message in view.
    observer.observe(viewport);

    return () => observer.disconnect();
  }, [follow]);

  const context = React.useMemo(
    () => ({ atBottom, scrollToBottom }),
    [atBottom, scrollToBottom],
  );

  return (
    <MessageThreadContext.Provider value={context}>
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={viewportRef}
        data-slot="message-thread"
        role="log"
        aria-live="polite"
        onScroll={onScroll}
        className={cn(
          "relative flex flex-col overflow-y-auto overscroll-contain",
          className,
        )}
        {...props}
      >
        <div
          ref={contentRef}
          data-slot="message-thread-content"
          className="mx-auto flex min-h-full w-full max-w-[45rem] shrink-0 flex-col gap-8 px-5 pt-8 pb-10 sm:px-6"
        >
          {children}
        </div>
      </div>
      {/* Soft edges so text fades out under the header and above the composer. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-linear-to-b from-canvas to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-linear-to-t from-canvas to-transparent" />
      {overlay && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center [&>*]:pointer-events-auto">
          {overlay}
        </div>
      )}
      </div>
    </MessageThreadContext.Provider>
  );
};

type MessageThreadScrollButtonProps = { className?: string; label?: string };

/** Round "scroll to latest" button; render it outside the scrolling viewport. */
const MessageThreadScrollButton = ({
  className,
  label = "Przewiń w dół",
}: MessageThreadScrollButtonProps) => {
  const { atBottom, scrollToBottom } = useMessageThread();

  return (
    <AnimatePresence>
      {!atBottom && (
        <motion.button
          key="scroll"
          type="button"
          aria-label={label}
          data-slot="message-thread-scroll-button"
          onClick={scrollToBottom}
          initial={{ opacity: 0, y: 8, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.9 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            "grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-soft shadow-[0_4px_14px_var(--color-shade-strong)] transition-colors hover:text-ink",
            className,
          )}
        >
          <ArrowDownIcon className="size-4" />
        </motion.button>
      )}
    </AnimatePresence>
  );
};

const MessageRoleContext = React.createContext<MessageRole>("assistant");

interface MessageProps extends React.ComponentProps<"div"> {
  role?: MessageRole;
}

const Message = ({ role = "assistant", className, ...props }: MessageProps) => {
  return (
    <MessageRoleContext.Provider value={role}>
      <div
        data-slot="message"
        data-role={role}
        className={cn(
          "group/message flex w-full items-start gap-3",
          role === "user" && "flex-row-reverse",
          role === "system" && "justify-center",
          className,
        )}
        {...props}
      />
    </MessageRoleContext.Provider>
  );
};

type MessageBodyProps = React.ComponentProps<"div">;

const MessageBody = ({ className, ...props }: MessageBodyProps) => {
  const role = React.useContext(MessageRoleContext);

  return (
    <div
      data-slot="message-body"
      className={cn(
        "flex min-w-0 flex-col gap-1.5",
        role === "user" && "max-w-[85%] items-end",
        role === "assistant" && "flex-1 items-start",
        role === "system" && "items-center",
        className,
      )}
      {...props}
    />
  );
};

type MessageContentProps = React.ComponentProps<"div">;

const MessageContent = ({ className, ...props }: MessageContentProps) => {
  const role = React.useContext(MessageRoleContext);

  return (
    <div
      data-slot="message-content"
      className={cn(
        "text-sm leading-relaxed break-words text-foreground [&_p+p]:mt-3",
        role === "user" && "rounded-2xl rounded-ee-sm bg-muted px-4 py-2.5",
        role === "assistant" && "bg-transparent py-1",
        role === "system" &&
          "rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground uppercase",
        className,
      )}
      {...props}
    />
  );
};

export {
  MessageThread,
  MessageThreadScrollButton,
  Message,
  MessageBody,
  MessageContent,
};
