/**
 * Systemic z-index layers used across Unplan's public and member interfaces.
 * Keep stacking contexts explicit rather than scattering arbitrary z-values.
 */
export const Z_INDEX = {
  base: 0,
  stickyHeader: 30,
  dropdown: 40,
  mobileDrawer: 45,
  skipLink: 50,
} as const;
