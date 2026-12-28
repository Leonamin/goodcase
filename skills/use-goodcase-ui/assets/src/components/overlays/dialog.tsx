import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Dialog as RDialog } from "radix-ui";
import { X } from "lucide-react";

export type DialogProps = {
  trigger?: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  shouldCloseOnOutsideClick?: boolean;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
  shouldCloseOnEscape?: boolean;
  isSwipeDismissible?: boolean;
};

function loopModalFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (
    event.key !== "Tab" ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.defaultPrevented ||
    !event.currentTarget.contains(event.target as Node)
  )
    return;
  const modal = event.currentTarget;
  const candidates = Array.from(
    modal.querySelectorAll<HTMLElement>("*"),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(":disabled") &&
      !element.closest("[hidden], [inert]") &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === "visible",
  );
  const first = candidates[0];
  const last = candidates.at(-1);
  if (!first || !last) {
    event.preventDefault();
    modal.focus();
    return;
  }
  const edge = event.shiftKey ? first : last;
  if (modal.ownerDocument.activeElement !== edge) return;
  // A nested Popover temporarily pauses Radix's parent scope until deferred cleanup.
  // Keep only the modal's Tab boundaries synchronous; portalled child scopes own their keys.
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

function Modal({
  trigger,
  title,
  description,
  children,
  footer,
  shouldCloseOnOutsideClick = true,
  isOpen,
  onOpenChange,
  initialFocusRef,
  className,
  shouldCloseOnEscape = true,
  isSwipeDismissible = true,
  isDrawer = false,
}: DialogProps & { isDrawer?: boolean }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = isOpen !== undefined;
  const isCurrentOpen = isControlled ? isOpen : internalOpen;
  const contentRef = useRef<HTMLDivElement>(null);
  const dragStartYRef = useRef(0);
  const dragOffsetYRef = useRef(0);
  const isDraggingRef = useRef(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!isControlled) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  useEffect(() => {
    if (!isDrawer || !isCurrentOpen) return;
    document.documentElement.dataset.gcSheetOpen = "true";
    return () => {
      delete document.documentElement.dataset.gcSheetOpen;
    };
  }, [isDrawer, isCurrentOpen]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDrawer || !isSwipeDismissible) return;
    isDraggingRef.current = true;
    dragStartYRef.current = event.clientY;
    dragOffsetYRef.current = 0;
    contentRef.current?.classList.add("is-dragging");
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !contentRef.current) return;
    const offsetY = Math.max(0, event.clientY - dragStartYRef.current);
    dragOffsetYRef.current = offsetY;
    contentRef.current.style.transform = `translate(0, ${offsetY}px)`;
  };

  const handlePointerEnd = () => {
    if (!isDraggingRef.current || !contentRef.current) return;
    isDraggingRef.current = false;
    contentRef.current.classList.remove("is-dragging");
    contentRef.current.style.transform = "";
    if (dragOffsetYRef.current > 72) {
      handleOpenChange(false);
    }
    dragOffsetYRef.current = 0;
  };

  return (
    <RDialog.Root open={isCurrentOpen} onOpenChange={handleOpenChange}>
      {trigger && <RDialog.Trigger asChild>{trigger}</RDialog.Trigger>}
      <RDialog.Portal>
        <RDialog.Overlay
          className={`gc-modal-overlay${isDrawer ? " gc-drawer-overlay" : ""}`}
        />
        <RDialog.Content
          ref={contentRef}
          className={`gc-modal ${isDrawer ? "gc-drawer" : ""} ${className ?? ""}`}
          {...(!description ? { "aria-describedby": undefined } : {})}
          onKeyDownCapture={loopModalFocus}
          onOpenAutoFocus={(event) => {
            if (initialFocusRef?.current) {
              event.preventDefault();
              initialFocusRef.current.focus();
            }
          }}
          onEscapeKeyDown={(event) => {
            if (!shouldCloseOnEscape) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (!shouldCloseOnOutsideClick) event.preventDefault();
          }}
        >
          {isDrawer && isSwipeDismissible && (
            <div
              className="gc-drawer-handle-area"
              aria-hidden="true"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
            >
              <span className="gc-drawer-handle" />
            </div>
          )}
          <header>
            <RDialog.Title>{title}</RDialog.Title>
            {description && (
              <RDialog.Description>{description}</RDialog.Description>
            )}
            <RDialog.Close className="gc-overlay-close" aria-label="닫기">
              <X size={20} />
            </RDialog.Close>
          </header>
          <div className="gc-modal-body">{children}</div>
          {footer && <footer>{footer}</footer>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
export function Dialog(props: DialogProps) {
  return <Modal {...props} />;
}
export function Drawer(props: DialogProps) {
  return <Modal {...props} isDrawer />;
}
export function DialogClose({ children }: { children: ReactNode }) {
  return <RDialog.Close asChild>{children}</RDialog.Close>;
}
