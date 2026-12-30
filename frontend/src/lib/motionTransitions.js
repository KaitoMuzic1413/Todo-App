// Shared easing and sizing for the main sidebar, the public/auth sidebar, and
// the notification drawer so every sliding panel has the exact same feel.
export const SIDEBAR_TRANSITION = { duration: 0.42, ease: [0.42, 0, 0.58, 1] };
export const BRAND_TRANSITION = { duration: 0.3, ease: [0.42, 0, 0.58, 1] };

export const SIDEBAR_WIDTH = 320;
export const COLLAPSED_SIDEBAR_WIDTH = 84;

export const getExpandedSidebarWidth = (viewportWidth) => Math.min(
  SIDEBAR_WIDTH,
  (typeof viewportWidth === 'number'
    ? viewportWidth
    : (typeof window === 'undefined' ? SIDEBAR_WIDTH : window.innerWidth)) * 0.88
);
