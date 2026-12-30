/**
 * Lets the app show this family before it opens the page. Somebody may be in two, for example the child of separated
 * parents, and the app may be showing the other one. See "Links" in `docs/api/device.md`.
 */
export const linkInFamily = (link: string, familyId: string): string =>
  `${link}${link.includes('?') ? '&' : '?'}family=${familyId}`;
