/**
 * 内蔵SVGアイコン定義集（外部CDN・アイコンフォント不使用）
 * 統一ストロークデザイン（24x24, stroke-width: 1.85, round cap/join）
 */

export const CATEGORY_ICONS = [
  {
    id: 'utensils',
    label: '食事',
    paths: '<path d="M4 3v7a3 3 0 0 0 6 0V3"/><path d="M7 3v18"/><path d="M16 3v18"/><path d="M16 3c2.5 0 4 2.5 4 6 0 2.5-1.5 4-4 4"/>',
  },
  {
    id: 'coffee',
    label: 'カフェ',
    paths: '<path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v3"/><path d="M10 2v3"/><path d="M14 2v3"/>',
  },
  {
    id: 'train',
    label: '電車・交通',
    paths: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14"/><path d="M9 14h.01"/><path d="M15 14h.01"/><path d="M8 17l-2 4"/><path d="M16 17l2 4"/><path d="M7 20h10"/>',
  },
  {
    id: 'car',
    label: '車・燃料',
    paths: '<path d="M5 11l2-5h10l2 5"/><rect x="3" y="11" width="18" height="6" rx="2"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>',
  },
  {
    id: 'shopping-bag',
    label: '日用品・買物',
    paths: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  },
  {
    id: 'cart',
    label: 'スーパー',
    paths: '<circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 7H6"/>',
  },
  {
    id: 'home',
    label: '住居',
    paths: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/>',
  },
  {
    id: 'bolt',
    label: '水道光熱',
    paths: '<path d="M13 2L4.5 13h6.5L10 22l9.5-11H13l0-9Z"/>',
  },
  {
    id: 'droplet',
    label: '水道',
    paths: '<path d="M12 2.5C12 2.5 6 9.2 6 14a6 6 0 0 0 12 0c0-4.8-6-11.5-6-11.5Z"/>',
  },
  {
    id: 'wifi',
    label: '通信',
    paths: '<path d="M4.5 9.5a11.5 11.5 0 0 1 15 0"/><path d="M7.5 13a7.2 7.2 0 0 1 9 0"/><path d="M10.5 16.5a3 3 0 0 1 3 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
  },
  {
    id: 'smartphone',
    label: 'スマホ',
    paths: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18h2"/>',
  },
  {
    id: 'film',
    label: '娯楽',
    paths: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16"/><path d="M17 4v16"/><path d="M3 9h4"/><path d="M3 15h4"/><path d="M17 9h4"/><path d="M17 15h4"/>',
  },
  {
    id: 'music',
    label: '音楽・趣味',
    paths: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  },
  {
    id: 'gamepad',
    label: 'ゲーム',
    paths: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M8 10v4"/><path d="M6 12h4"/><circle cx="15.5" cy="11" r="0.9" fill="currentColor"/><circle cx="17.5" cy="13" r="0.9" fill="currentColor"/>',
  },
  {
    id: 'heart-pulse',
    label: '医療・健康',
    paths: '<path d="M12 20.5S4 15.2 4 9.5A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.9c0 5.7-8 11-8 11Z"/><path d="M7.5 11.5h2.2l1.3-2.5 2 5 1.3-2.5h2.2"/>',
  },
  {
    id: 'shirt',
    label: '衣服',
    paths: '<path d="M8 4l-4 2.5L6 10l2-1v11h8V9l2 1 2-3.5L16 4a4 4 0 0 1-8 0Z"/>',
  },
  {
    id: 'users',
    label: '交際',
    paths: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9" r="2.5"/><path d="M15.5 19a4.5 4.5 0 0 1 5-4.4"/>',
  },
  {
    id: 'plane',
    label: '旅行',
    paths: '<path d="M21 16v-2l-8-5V4.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z"/>',
  },
  {
    id: 'book',
    label: '教育・書籍',
    paths: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  },
  {
    id: 'sparkles',
    label: '美容',
    paths: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="M19 3l.7 2L22 5.7l-2.3.7-.7 2-.7-2L16 5.7l2.3-.7.7-2Z"/><path d="M5 16l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7Z"/>',
  },
  {
    id: 'paw',
    label: 'ペット',
    paths: '<circle cx="6.5" cy="9.5" r="1.7"/><circle cx="10.2" cy="6.5" r="1.7"/><circle cx="13.8" cy="6.5" r="1.7"/><circle cx="17.5" cy="9.5" r="1.7"/><path d="M12 11.5c-3 0-5.2 2.4-5.2 4.8 0 1.6 1.2 2.7 2.8 2.7 1 0 1.7-.4 2.4-.4s1.4.4 2.4.4c1.6 0 2.8-1.1 2.8-2.7 0-2.4-2.2-4.8-5.2-4.8Z"/>',
  },
  {
    id: 'repeat',
    label: 'サブスク',
    paths: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  },
  {
    id: 'briefcase',
    label: '給与',
    paths: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v2"/><path d="M3 12.5h18"/>',
  },
  {
    id: 'gift',
    label: '賞与・贈答',
    paths: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8.5h14V12"/><path d="M12 8v12.5"/><path d="M12 8H8.5a2.2 2.2 0 1 1 0-4.4C10.5 3.6 12 8 12 8Z"/><path d="M12 8h3.5a2.2 2.2 0 1 0 0-4.4C13.5 3.6 12 8 12 8Z"/>',
  },
  {
    id: 'laptop',
    label: '副業',
    paths: '<rect x="4" y="4.5" width="16" height="11" rx="1.8"/><path d="M2 18.5h20"/>',
  },
  {
    id: 'coins',
    label: '臨時・小遣い',
    paths: '<ellipse cx="9.5" cy="7.5" rx="5.5" ry="2.5"/><path d="M4 7.5v5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-5"/><path d="M15 11.5c2.8.2 5 1.2 5 2.5v3.5c0 1.4-2.5 2.5-5.5 2.5-2.6 0-4.8-.8-5.3-2"/>',
  },
  {
    id: 'trending-up',
    label: '投資',
    paths: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  },
  {
    id: 'piggy-bank',
    label: '貯金',
    paths: '<path d="M19 11c0-3.3-3.1-6-7-6-2.4 0-4.5 1-5.8 2.6L4 8.5v4l2.2.9c.7 1.3 1.9 2.3 3.3 2.9V19h2.5v-2h2v2h2.5v-2.6c1.5-.9 2.5-2.4 2.5-4.1V11Z"/><path d="M19 11.5h2"/><circle cx="15" cy="9.5" r="0.8" fill="currentColor"/>',
  },
  {
    id: 'wallet',
    label: '財布',
    paths: '<rect x="3" y="5.5" width="18" height="13.5" rx="2.5"/><path d="M15.5 10.5h5.5v4h-5.5a2 2 0 0 1 0-4Z"/><circle cx="16.2" cy="12.5" r="0.7" fill="currentColor"/>',
  },
  {
    id: 'tag',
    label: 'その他',
    paths: '<path d="M11.5 3.5H5a1.5 1.5 0 0 0-1.5 1.5v6.5l8.8 8.8a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8l-8.8-8.8Z"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/>',
  },
];

export const UI_ICONS = {
  calendar: '<rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M8 2.5v4"/><path d="M16 2.5v4"/><path d="M3.5 9.5h17"/>',
  folder: '<path d="M3 6.5A2 2 0 0 1 5 4.5h4.2l2 2.5H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11.5Z"/>',
  barChart: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="0.8"/><rect x="10.5" y="6" width="3" height="11.5" rx="0.8"/><rect x="15.5" y="9" width="3" height="8.5" rx="0.8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  chevronLeft: '<path d="M15 5l-7 7 7 7"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  arrowUp: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  edit: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z"/>',
  trash: '<path d="M4 6h16"/><path d="M9 6V4h6v2"/><path d="M6.5 6l1 14a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-14"/><path d="M10 10.5v6"/><path d="M14 10.5v6"/>',
  download: '<path d="M12 3v12"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17"/>',
  upload: '<path d="M12 15V3"/><path d="M7.5 7.5L12 3l4.5 4.5"/><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18"/><path d="M3 14.5h18"/><path d="M9.5 9.5V20"/>',
  alert: '<path d="M12 3.5L2.8 19.5a1.2 1.2 0 0 0 1 1.8h16.4a1.2 1.2 0 0 0 1-1.8L12 3.5Z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.5" r="0.8" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"/>',
  bookHelp: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/><path d="M9.5 8.5h6"/><path d="M9.5 12h4"/>',
  history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  backup: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/><path d="M4.5 12v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6"/>',
};

export const ICON_MAP = new Map(CATEGORY_ICONS.map((item) => [item.id, item]));

export function hasIconId(iconId) {
  return ICON_MAP.has(iconId);
}

/**
 * カテゴリアイコンのSVG文字列を返す
 */
export function renderCategoryIcon(iconId, className = 'icon-svg') {
  const entry = ICON_MAP.get(iconId) || ICON_MAP.get('tag');
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${entry.paths}</svg>`;
}

/**
 * UIアイコンのSVG文字列を返す
 */
export function renderUiIcon(name, className = 'icon-svg') {
  const paths = UI_ICONS[name] || '';
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
