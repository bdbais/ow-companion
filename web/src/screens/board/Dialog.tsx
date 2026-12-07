// A modal on the native <dialog>: focus trapping, Escape and the backdrop come with it.
// Used by the board's map picker and the comic workshop's picture sheet.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

export function Dialog({
  title,
  onClose,
  children,
  actions,
  variant = "center",
}: {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  actions?: ComponentChildren;
  /** "sheet" docks to the bottom on phones, like Android's ModalBottomSheet. */
  variant?: "center" | "sheet";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    el.addEventListener("cancel", cancel);
    return () => {
      el.removeEventListener("cancel", cancel);
      if (el.open) el.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      class={`owc-dialog owc-dialog--${variant}`}
      aria-label={title}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself, outside its content box.
        if (e.target === ref.current) close.current();
      }}
    >
      <div class="owc-dialog__body">
        <h2 class="owc-dialog__title">{title}</h2>
        <div class="owc-dialog__content">{children}</div>
        {actions && <div class="owc-dialog__actions">{actions}</div>}
      </div>
    </dialog>
  );
}
