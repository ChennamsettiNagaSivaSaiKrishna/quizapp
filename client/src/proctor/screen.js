// Fullscreen, where the device has it. iPhones do not, and are never held to it.
export const canFullscreen = () => Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
export const inFullscreen = () => Boolean(document.fullscreenElement);

/** Must be called straight from a tap or click. Resolves to whether it worked. */
export async function enterFullscreen() {
  if (inFullscreen()) return true;
  if (!canFullscreen()) return false;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    return false;
  }
}

export function leaveFullscreen() {
  if (inFullscreen()) document.exitFullscreen().catch(() => {});
}
