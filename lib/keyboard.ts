let started = false;

/**
 * Exposes the on-screen keyboard height as `--kbd-h` on <html>.
 *
 * iOS does not shrink the layout viewport when the keyboard opens (unlike
 * Chrome's `interactive-widget=resizes-content`), and `env(keyboard-inset-*)`
 * is not available there. The visual viewport is: the keyboard height is the
 * gap between the layout viewport and the part of it the visual viewport
 * covers. Non-zero `offsetTop` happens when iOS scrolls the page to reveal a
 * focused input.
 */
export function initKeyboardInset(): void {
  if (started) return;
  const viewport = window.visualViewport;
  if (!viewport) return;
  started = true;

  let scheduled = false;
  const update = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const inset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      document.documentElement.style.setProperty("--kbd-h", `${inset}px`);
    });
  };

  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  update();
}
