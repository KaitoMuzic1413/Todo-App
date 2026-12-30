import { useState } from 'react';

// Custom tooltip rendered to the right of collapsed items so the cursor never
// covers it. Native `title` tooltips are intentionally omitted.
export function useSidebarTooltip(isOpen) {
  const [tooltip, setTooltip] = useState(null);
  const showTooltip = (event, label, collapsedOnly = false) => {
    if (!label || (collapsedOnly && isOpen)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ label, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };
  const hideTooltip = () => setTooltip(null);
  return { tooltip, showTooltip, hideTooltip };
}
