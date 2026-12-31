// Keeps the app shell the size of what the user can actually see. On a phone or tablet the
// on-screen keyboard covers the bottom of the page without resizing it (iOS), and the browser
// then scrolls the page to show the focused field, dragging the shell off the top. This sizes the
// shell to the visible area instead (styles/platform.css reads --app-height) and keeps it still.

/** Starts following the visible viewport. Returns a function that stops. */
export function followViewport(): () => void {
  const view = window.visualViewport;
  const root = document.documentElement;
  if (!view) return () => undefined;
  const fit = (): void => {
    // A keyboard takes far more than this; browser bars sliding away take less.
    const covered = window.innerHeight - view.height > 120;
    if (covered) root.style.setProperty('--app-height', `${Math.round(view.height)}px`);
    else root.style.removeProperty('--app-height');
    root.classList.toggle('keyboard-open', covered);
    if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
  };
  view.addEventListener('resize', fit);
  view.addEventListener('scroll', fit);
  // Safari zooms the whole page on a pinch outside the map; the map has its own pinch.
  const noZoom = (event: Event): void => event.preventDefault();
  document.addEventListener('gesturestart', noZoom);
  fit();
  return () => {
    view.removeEventListener('resize', fit);
    view.removeEventListener('scroll', fit);
    document.removeEventListener('gesturestart', noZoom);
  };
}
