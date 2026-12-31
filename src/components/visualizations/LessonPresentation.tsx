import { useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize, Minimize } from "lucide-react";
import { Button } from "@/components/ui/button";

export type PresentationControls = {
  fullscreen: boolean;
  toggle: (trigger: HTMLElement) => void;
};

type Mode = "inline" | "native" | "expanded";

export function LessonPresentation({
  label,
  children,
}: {
  label: string;
  children: (controls: PresentationControls) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const entering = useRef(false);
  const [mode, setMode] = useState<Mode>("inline");
  const fullscreen = mode !== "inline";

  function restoreFocus() {
    requestAnimationFrame(() => {
      const control =
        dialog.current?.querySelector<HTMLElement>("[data-fullscreen-exit]") ?? trigger.current;
      control?.focus({ preventScroll: true });
    });
  }

  function finishExpansion() {
    const element = dialog.current;
    if (!element?.open) element?.setAttribute("open", "");
    setMode("inline");
    restoreFocus();
  }

  useEffect(() => {
    const element = dialog.current;
    function onFullscreenChange() {
      if (document.fullscreenElement === element) {
        setMode("native");
      } else if (mode === "native") {
        setMode("inline");
        requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
      }
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [mode]);

  useEffect(() => {
    if (mode !== "expanded") return;
    const body = document.body;
    const before = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = before;
    };
  }, [mode]);

  async function toggle(button: HTMLElement) {
    const element = dialog.current;
    if (!element || entering.current) return;
    if (mode === "native") {
      if (document.fullscreenElement === element) await document.exitFullscreen();
      else finishExpansion();
      return;
    }
    if (mode === "expanded") {
      if (element.matches(":modal")) element.close();
      finishExpansion();
      return;
    }

    trigger.current = button;
    entering.current = true;
    try {
      if (element.requestFullscreen && document.fullscreenEnabled) {
        try {
          await element.requestFullscreen();
          if (!element.isConnected) return;
          setMode("native");
          element.scrollTop = 0;
          restoreFocus();
          return;
        } catch {
          // Some mobile browsers only accept native fullscreen for media.
        }
      }
      if (!element.isConnected) return;
      if (element.showModal) {
        element.removeAttribute("open");
        try {
          element.showModal();
        } catch {
          element.setAttribute("open", "");
        }
      }
      setMode("expanded");
      element.scrollTop = 0;
      restoreFocus();
    } finally {
      entering.current = false;
    }
  }

  return (
    <dialog
      ref={dialog}
      open
      role={fullscreen ? "dialog" : "presentation"}
      aria-label={fullscreen ? label + " fullscreen" : undefined}
      aria-modal={mode === "expanded" ? true : undefined}
      data-lesson-presentation={mode}
      className="lesson-presentation"
      onCancel={(event) => {
        if (mode !== "expanded") return;
        event.preventDefault();
        if (dialog.current?.matches(":modal")) dialog.current.close();
        finishExpansion();
      }}
      onClose={() => {
        if (mode === "expanded" && !dialog.current?.open) finishExpansion();
      }}
      onKeyDown={(event) => {
        if (mode !== "expanded" || event.key !== "Escape" || dialog.current?.matches(":modal"))
          return;
        event.preventDefault();
        event.stopPropagation();
        finishExpansion();
      }}
    >
      <div className="lesson-presentation-content">
        {children({ fullscreen, toggle: (button) => void toggle(button) })}
      </div>
    </dialog>
  );
}

export function FullscreenButton({
  presentation,
  disabled,
}: {
  presentation: PresentationControls;
  disabled?: boolean;
}) {
  const { fullscreen, toggle } = presentation;
  return (
    <Button
      type="button"
      size={fullscreen ? "icon" : "sm"}
      variant={fullscreen ? "secondary" : "outline"}
      disabled={disabled}
      className={fullscreen ? "lesson-fullscreen-exit" : "min-h-10 shrink-0 gap-1.5 px-2.5"}
      data-fullscreen-exit={fullscreen ? "" : undefined}
      title={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
      aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
      onClick={(event) => toggle(event.currentTarget)}
    >
      {fullscreen ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
      {!fullscreen && "Fullscreen"}
    </Button>
  );
}
