/**
 * Tapping anywhere on a card presses its main button or link, the one marked `data-main`. Everything
 * else in the card keeps doing its own thing, and keyboard users use the main button itself.
 * Put it on the card as `data-tap onClick={pressMain}`.
 */
export function pressMain(event) {
  // Clicks from the card's own controls, menus and panels (and the one made below) are left alone.
  if (event.target.closest('a, button, input, select, textarea, label, summary, dialog, [role="menu"]')) return;
  // Someone selecting text is not asking to open anything.
  if (window.getSelection()?.toString()) return;
  event.currentTarget.querySelector('[data-main]')?.click();
}
