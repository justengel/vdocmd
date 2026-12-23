// Built-in icon subset (Lucide, ISC). Documents name an icon; they never
// supply SVG. mountIcons() runs after sanitising and inserts only these paths.

import { escapeHtml as esc } from './util.js';

// 24x24 stroke paths, Lucide-style. Keep the set small so the lite viewer stays small.
export const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.4-8 6 6 0 0 1 11.5-1.5A4.5 4.5 0 0 1 17.5 18z"/>',
  star: '<path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.6 6.8 19.2l1-5.8L3.6 9.3l5.8-.8z"/>',
  sunrise: '<path d="M12 10V4M8 8l4-4 4 4M4 18h16M6.5 14.5A5.5 5.5 0 0 1 12 10a5.5 5.5 0 0 1 5.5 4.5"/>',
  sunset: '<path d="M12 4v6M8 8l4 4 4-4M4 18h16M6.5 14.5A5.5 5.5 0 0 1 12 10a5.5 5.5 0 0 1 5.5 4.5"/>',
  bed: '<path d="M3 18v-6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6M3 15h18M3 18v2M21 18v2"/><path d="M7 12V9h4v3"/>',
  shirt: '<path d="M8 4 4 7l2 3 2-1v11h8V9l2 1 2-3-4-3c0 1.5-1.5 3-4 3S8 5.5 8 4z"/>',
  utensils: '<path d="M4 3v8a2 2 0 0 0 2 2h0V21M8 3v7M4 7h4M16 3v18M16 3c2.5 0 4 2 4 5v3h-4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 3v18"/>',
  'book-open': '<path d="M12 6c-2-1.5-5-2-8-1v14c3-1 6-.5 8 1 2-1.5 5-2 8-1V5c-3-1-6-.5-8 1z"/><path d="M12 6v14"/>',
  paw: '<circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="5.5" cy="12.5" r="1.6"/><circle cx="18.5" cy="12.5" r="1.6"/><path d="M8.5 16.5c0-2 1.5-3.5 3.5-3.5s3.5 1.5 3.5 3.5-1.5 3-3.5 3-3.5-1-3.5-3z"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 10h.01M15.5 10h.01M8.5 14.5c1.2 1.4 2.6 2 3.5 2s2.3-.6 3.5-2"/>',
  sparkles: '<path d="M12 3l1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2zM18 13l.7 2.1L21 16l-2.3.7L18 19l-.7-2.3L15 16l2.3-.9zM6 14l.6 1.7L8.5 16.5 6.6 17.2 6 19l-.6-1.8L3.5 16.5l1.9-.8z"/>',
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/>',
  car: '<path d="M4 15l1.6-5A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.5L20 15v4h-2.5v-1.5h-11V19H4z"/><circle cx="7.5" cy="16" r="1.1"/><circle cx="16.5" cy="16" r="1.1"/>',
  backpack: '<path d="M8 8V6a4 4 0 0 1 8 0v2"/><rect x="5" y="8" width="14" height="13" rx="2"/><path d="M9 13h6"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  key: '<circle cx="8" cy="14" r="3.5"/><path d="M11 12.5 20 4.5M16.5 8l2 2"/>',
  heart: '<path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.6 12 20 12 20z"/>',
  check: '<path d="M5 12.5 10 17l9-10"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  clipboard: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5V4h6v1M9 11h6M9 15h4"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  droplet: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
  waves: '<path d="M3 8c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2 2 2 4 2M3 14c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2 2 2 4 2"/>',
  fish: '<path d="M3 12c4-5 10-6 14-3 2 1.4 3 3 4 3-1 0-2 1.6-4 3-4 3-10 2-14-3z"/><circle cx="15.5" cy="11" r=".8"/><path d="M3 12 1 9v6z"/>',
  leaf: '<path d="M5 19c8 0 14-6 14-14-8 0-14 6-14 14z"/><path d="M5 19c3-5 7-8 12-10"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="7" cy="18" r="2.2"/><circle cx="18" cy="16" r="2.2"/>',
  bike: '<circle cx="6.5" cy="16.5" r="3"/><circle cx="17.5" cy="16.5" r="3"/><path d="M6.5 16.5 10 8h4l3.5 8.5M10 8l2 8.5h5.5"/>',
  bus: '<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M4 11h16M8 17v2M16 17v2"/><circle cx="8" cy="14" r=".8"/><circle cx="16" cy="14" r=".8"/>',
  camera: '<path d="M4 8h3l2-2h6l2 2h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  wallet: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 10h18M16 14h2"/>',
  tent: '<path d="M12 4 3 20h18z"/><path d="M12 4v16M8 20l4-8 4 8"/>',
  bath: '<path d="M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M6 12V6a2 2 0 0 1 4 0"/>',
  tooth: '<path d="M8 4c-2 0-3.5 1.6-3.5 4 0 2.4 1.2 3.6 1.6 6 .3 1.8.5 5 1.8 5 1.2 0 1.2-3.4 2.1-3.4h2c.9 0 .9 3.4 2.1 3.4 1.3 0 1.5-3.2 1.8-5 .4-2.4 1.6-3.6 1.6-6C19.5 5.6 18 4 16 4c-1.4 0-2.2.8-4 .8S9.4 4 8 4z"/>',
  plant: '<path d="M12 13V21"/><path d="M12 13c-3 0-6-2-6-6 4 0 6 2 6 6zM12 11c3 0 6-2 6-6-4 0-6 2-6 6z"/><path d="M8 21h8"/>',
  gamepad: '<rect x="3" y="8" width="18" height="10" rx="4"/><path d="M8 13h4M10 11v4M16 12h.01M18 14h.01"/>',
};

export const ICON_NAMES = new Set(Object.keys(ICONS));

export function iconSvg(name) {
  const n = String(name || '').toLowerCase();
  const body = ICONS[n];
  if (!body) return '';
  return `<svg class="vd-icon-svg" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

const PLACEHOLDER = /<span class="vd-icon" data-icon="([a-z0-9-]+)" aria-hidden="true"><\/span>/g;

// Replace renderer placeholders with trusted SVG. Unknown names stay empty.
export function mountIcons(html) {
  return String(html ?? '').replace(PLACEHOLDER, (_, name) => {
    const svg = iconSvg(name);
    return svg ? `<span class="vd-icon" data-icon="${esc(name)}" aria-hidden="true">${svg}</span>` : `<span class="vd-icon" data-icon="${esc(name)}" aria-hidden="true"></span>`;
  });
}
