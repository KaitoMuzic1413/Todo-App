import { useEffect, useRef } from 'react';
import { COLLAPSED_SIDEBAR_WIDTH, getExpandedSidebarWidth } from '@/lib/motionTransitions';

// Shared left-edge swipe gesture for every sidebar so touch behavior matches
// the in-app sidebar everywhere.
export function useSidebarSwipe({
  shellRef,
  sidebarWidth,
  isOpen,
  onOpenChange,
  setIsDragging,
  disabled = false,
  viewportWidth,
}) {
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const startWidth = useRef(COLLAPSED_SIDEBAR_WIDTH);
  const isEligibleSwipe = useRef(false);
  const isHorizontalSwipe = useRef(false);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || disabled) return undefined;

    const handleTouchStart = (event) => {
      const touchX = event.touches[0].clientX;
      const touchY = event.touches[0].clientY;

      if (event.target?.closest?.('[data-calendar-gesture-zone]')) {
        isEligibleSwipe.current = false;
        return;
      }
      isEligibleSwipe.current = true;
      isHorizontalSwipe.current = false;
      touchStartX.current = touchX;
      touchStartY.current = touchY;
      startWidth.current = sidebarWidth.get();
    };

    const handleTouchMove = (event) => {
      if (!isEligibleSwipe.current) return;

      const currentX = event.touches[0].clientX;
      const currentY = event.touches[0].clientY;
      const deltaX = currentX - touchStartX.current;
      const deltaY = currentY - touchStartY.current;

      if (!isHorizontalSwipe.current) {
        if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 6) {
          isEligibleSwipe.current = false;
          return;
        }
        if (Math.abs(deltaX) <= 6) return;
        if ((!isOpen && deltaX < 0) || (isOpen && deltaX > 0)) {
          isEligibleSwipe.current = false;
          return;
        }
        isHorizontalSwipe.current = true;
        setIsDragging(true);
      }

      if (event.cancelable) event.preventDefault();

      const expandedWidth = getExpandedSidebarWidth(viewportWidth);
      const nextWidth = Math.max(
        COLLAPSED_SIDEBAR_WIDTH,
        Math.min(expandedWidth, startWidth.current + deltaX)
      );
      sidebarWidth.set(nextWidth);
    };

    const handleTouchEnd = () => {
      if (!isEligibleSwipe.current || !isHorizontalSwipe.current) return;

      setIsDragging(false);
      isEligibleSwipe.current = false;
      isHorizontalSwipe.current = false;

      const expandedWidth = getExpandedSidebarWidth(viewportWidth);
      const midpoint = (COLLAPSED_SIDEBAR_WIDTH + expandedWidth) / 2;
      onOpenChange(sidebarWidth.get() > midpoint);
    };

    shell.addEventListener('touchstart', handleTouchStart, { passive: true });
    shell.addEventListener('touchmove', handleTouchMove, { passive: false });
    shell.addEventListener('touchend', handleTouchEnd, { passive: true });
    shell.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      shell.removeEventListener('touchstart', handleTouchStart);
      shell.removeEventListener('touchmove', handleTouchMove);
      shell.removeEventListener('touchend', handleTouchEnd);
      shell.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [shellRef, sidebarWidth, isOpen, onOpenChange, setIsDragging, disabled, viewportWidth]);
}
