import { safe } from './html.js';

const line = (d, width = 2.5) =>
  safe(
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`,
  );

export const down = line('M4 8.5l8 8 8-8', 3);
export const tick = line('M4 12.5l5.5 5.5L20 6.5', 3.5);
export const check = line('M5 12.5l4.5 4.5L19 7.5');
