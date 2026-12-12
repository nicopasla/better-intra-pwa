let started = false;

function isEditable(el: Element | null): boolean {
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

/**
 * Exposes the on-screen keyboard height as `--kbd-h` on <html>.
 *
 * iOS does not shrink the layout viewport when the keyboard opens (unlike
 * Chrome's `interactive-widget=resizes-content`), and `env(keyboard-inset-*)`
 * is not available there. The visual viewport is: the keyboard height is the
 * gap between the layout viewport and the part of it the visual viewport
 * covers. Non-zero `offsetTop` happens when iOS scrolls the page to reveal a
 * focused input.
 *
 * The inset is only published while a field is actually focused. iOS can keep
 * a stale visual viewport after the keyboard is dismissed (for example while
 * rubber-banding the page); publishing that stale height would leave the
 * fixed bottom bar floating above the bottom on every tab.
 */
export function initKeyboardInset(): void {
  if (started) return;
  const viewport = window.visualViewport;
  if (!viewport) return;
  started = true;

  let frame = 0;
  let poll = 0;
  let last = -1;
  const apply = () => {
    frame = 0;
    const inset = isEditable(document.activeElement)
      ? Math.max(
          0,
          window.innerHeight - viewport.height - viewport.offsetTop,
        )
      : 0;
    if (inset === last) return;
    last = inset;
    document.documentElement.style.setProperty("--kbd-h", `${inset}px`);
  };
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(apply);
  };
  const startPoll = () => {
    if (poll) return;
    poll = window.setInterval(schedule, 250);
  };
  const stopPoll = () => {
    if (!poll) return;
    window.clearInterval(poll);
    poll = 0;
  };

  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  document.addEventListener("focusin", () => {
    startPoll();
    schedule();
  });
  document.addEventListener("focusout", () => {
    stopPoll();
    schedule();
  });
  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  apply();
}
