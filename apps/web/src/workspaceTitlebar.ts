// Room for the floating "open sidebar" button over a title bar. A desktop window whose folded
// sidebar leaves its rail of icons (`data-sidebar-rail`) has no floating button to clear.
export const COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS =
  "[[data-sidebar-state=collapsed]:not([data-sidebar-rail])_&]:pl-[var(--workspace-titlebar-content-left)] max-md:[[data-sidebar-state]_&]:pl-[var(--workspace-titlebar-content-left)]";
