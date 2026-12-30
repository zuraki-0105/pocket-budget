/**
 * 内蔵SVGアイコン定義集（全160種・外部CDN・アイコンフォント不使用）
 * 統一ストロークデザイン（24x24, stroke-width: 1.9, round cap/join）
 */

export const ICON_GROUPS = [
  { id: 'all', label: 'すべて' },
  { id: 'food', label: '食・飲' },
  { id: 'life', label: '暮らし' },
  { id: 'move', label: '交通・旅' },
  { id: 'shop', label: '買物・美容' },
  { id: 'hobby', label: '趣味・学び' },
  { id: 'health', label: '健康・人' },
  { id: 'money', label: 'お金・仕事' },
];

export const CATEGORY_ICONS = [
  // =========================================================================
  // 食・飲 (food)
  // =========================================================================
  {
    id: 'utensils',
    label: '食事',
    group: 'food',
    paths: '<path d="M4 3v7a3 3 0 0 0 6 0V3"/><path d="M7 3v18"/><path d="M16 3v18"/><path d="M16 3c2.5 0 4 2.5 4 6 0 2.5-1.5 4-4 4"/>',
  },
  {
    id: 'coffee',
    label: 'カフェ',
    group: 'food',
    paths: '<path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v3"/><path d="M10 2v3"/><path d="M14 2v3"/>',
  },
  {
    id: 'beer',
    label: 'お酒・居酒屋',
    group: 'food',
    paths: '<path d="M16 10h2a3 3 0 0 1 0 6h-2"/><path d="M5 9h11v9.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9Z"/><path d="M5 9a2.5 2.5 0 0 1 2-4.2 3 3 0 0 1 5.5-.3A2.4 2.4 0 0 1 16 9"/><path d="M8.5 13v4"/><path d="M12.5 13v4"/>',
  },
  {
    id: 'wine',
    label: 'ワイン・バー',
    group: 'food',
    paths: '<path d="M8 3h8l1 5.5a5 5 0 0 1-10 0L8 3Z"/><path d="M7.4 8h9.2"/><path d="M12 13.5V21"/><path d="M8.5 21h7"/>',
  },
  {
    id: 'cake',
    label: 'スイーツ',
    group: 'food',
    paths: '<rect x="3.5" y="11" width="17" height="9" rx="2"/><path d="M3.5 15.5c2 0 2-1.5 4.25-1.5s2.25 1.5 4.25 1.5 2-1.5 4.25-1.5 2.25 1.5 4.25 1.5"/><path d="M8 11V8"/><path d="M12 11V7"/><path d="M16 11V8"/><circle cx="12" cy="4.5" r="1" fill="currentColor"/>',
  },
  {
    id: 'pizza',
    label: '外食・軽食',
    group: 'food',
    paths: '<path d="M12 3L3.5 19.5a14 14 0 0 0 17 0L12 3Z"/><path d="M5.5 16a11 11 0 0 0 13 0"/><circle cx="10.5" cy="11.5" r="0.9" fill="currentColor"/><circle cx="14" cy="13" r="0.9" fill="currentColor"/>',
  },
  {
    id: 'apple',
    label: '生鮮・果物',
    group: 'food',
    paths: '<path d="M12 7c-2.5-1.8-6.5-.8-7 3.5-.5 4.5 2.5 9.5 5 9.5 1 0 1.4-.5 2-.5s1 .5 2 .5c2.5 0 5.5-5 5-9.5-.5-4.3-4.5-5.3-7-3.5Z"/><path d="M12 7c0-2 1-3.5 3-4"/>',
  },
  {
    id: 'bowl',
    label: '麺・お弁当',
    group: 'food',
    paths: '<path d="M3.5 12h17a8.5 8.5 0 0 1-17 0Z"/><path d="M8.5 20.5h7"/><path d="M11 12l4-8"/><path d="M15 12l4-7"/>',
  },
  {
    id: 'bread',
    label: 'パン・菓子',
    group: 'food',
    paths: '<path d="M6 10a4 4 0 0 1 1.5-7h9a4 4 0 0 1 1.5 7v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-8Z"/><path d="M9.5 11v4"/><path d="M14.5 11v4"/>',
  },
  {
    id: 'bottle',
    label: '飲料・自販機',
    group: 'food',
    paths: '<path d="M10 3h4v2.5l2 2.5v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8l2-2.5V3Z"/><path d="M8 12h8"/><path d="M8 16h8"/>',
  },
  {
    id: 'chef',
    label: '自炊・料理',
    group: 'food',
    paths: '<path d="M6 14.5h12v4a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-4Z"/><path d="M6 14.5a3.5 3.5 0 0 1-.5-6.9 4.5 4.5 0 0 1 8.5-1.6 3.8 3.8 0 0 1 4 8.5"/><path d="M8.5 17.5h7"/>',
  },
  {
    id: 'rice-ball',
    label: 'おにぎり・和食',
    group: 'food',
    paths: '<path d="M12 4.5c2.2 0 7.5 8.2 7.5 12.2a3.3 3.3 0 0 1-3.3 3.3H7.8a3.3 3.3 0 0 1-3.3-3.3C4.5 12.7 9.8 4.5 12 4.5Z"/><path d="M8.5 20v-4.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1V20"/>',
  },
  {
    id: 'burger',
    label: 'ハンバーガー',
    group: 'food',
    paths: '<path d="M4 11a8 6.5 0 0 1 16 0H4Z"/><path d="M3.5 14.5h17"/><path d="M4.5 14.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5"/><path d="M9 8h.01"/><path d="M12 7h.01"/><path d="M15 8h.01"/>',
  },
  {
    id: 'ice-cream',
    label: 'アイス・デザート',
    group: 'food',
    paths: '<path d="M7.5 11.5L12 21l4.5-9.5"/><path d="M7 11.5a3 3 0 0 1 1-5.8 4 4 0 0 1 8 0 3 3 0 0 1 1 5.8H7Z"/>',
  },
  {
    id: 'tea',
    label: 'お茶・抹茶',
    group: 'food',
    paths: '<path d="M5 9.5h14v5a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6v-5Z"/><path d="M8 20.5h8"/><path d="M9 4.5c0 1.2 1 1.8 1 3"/><path d="M14 4.5c0 1.2 1 1.8 1 3"/>',
  },
  {
    id: 'sushi',
    label: '寿司・魚',
    group: 'food',
    paths: '<path d="M3.5 12c2.5-4 7-5.5 11.5-3.5 2.5 1.1 4.2 2.4 5.5 3.5-1.3 1.1-3 2.4-5.5 3.5-4.5 2-9 .5-11.5-3.5Z"/><path d="M3.5 12L2 9.5"/><path d="M3.5 12L2 14.5"/><circle cx="15.5" cy="11.5" r="0.9" fill="currentColor"/>',
  },
  {
    id: 'meat',
    label: '肉・焼肉',
    group: 'food',
    paths: '<path d="M15.5 5a5 5 0 0 1 3.5 8.5l-5.5 5.5a4.5 4.5 0 0 1-6.4-6.4l5.5-5.5A5 5 0 0 1 15.5 5Z"/><circle cx="15.5" cy="9.5" r="1.5"/>',
  },
  {
    id: 'carrot',
    label: '野菜・食材',
    group: 'food',
    paths: '<path d="M15.5 8.5c2 2 2 5 0 7L6.5 20c-.8.4-1.7-.5-1.3-1.3l4.5-9c2-2 5-2 5.8-1.2Z"/><path d="M15 8l3-4"/><path d="M16 9l4-1"/><path d="M14 7l-1-4"/><path d="M10.5 12.5l2 2"/>',
  },
  {
    id: 'milk',
    label: '乳製品・朝食',
    group: 'food',
    paths: '<path d="M8.5 3.5h7v2.5l2 3v10a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V9l2-3V3.5Z"/><path d="M6.5 9h11"/><path d="M14 9v11.5"/>',
  },
  {
    id: 'cocktail',
    label: 'カクテル・飲み会',
    group: 'food',
    paths: '<path d="M4.5 5h15L12 13.5 4.5 5Z"/><path d="M12 13.5V20.5"/><path d="M8.5 20.5h7"/><path d="M15.5 5l2.5-2.5"/>',
  },
  {
    id: 'bento',
    label: '弁当・テイクアウト',
    group: 'food',
    paths: '<rect x="3.5" y="6" width="17" height="12.5" rx="2.5"/><path d="M11 6v12.5"/><path d="M11 12.5h9.5"/><circle cx="7.2" cy="12.2" r="1.5"/>',
  },

  // =========================================================================
  // 暮らし・住まい・インフラ (life)
  // =========================================================================
  {
    id: 'home',
    label: '住居',
    group: 'life',
    paths: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/>',
  },
  {
    id: 'bolt',
    label: '水道光熱・電気',
    group: 'life',
    paths: '<path d="M13 2L4.5 13h6.5L10 22l9.5-11H13l0-9Z"/>',
  },
  {
    id: 'droplet',
    label: '水道',
    group: 'life',
    paths: '<path d="M12 2.5C12 2.5 6 9.2 6 14a6 6 0 0 0 12 0c0-4.8-6-11.5-6-11.5Z"/>',
  },
  {
    id: 'flame',
    label: 'ガス・暖房',
    group: 'life',
    paths: '<path d="M12 3c2.5 3.2 6 6.2 6 11a6 6 0 1 1-12 0c0-2.7 1.2-5 2.8-6.8.2 1.6 1 2.8 2.2 3.3C10.5 7.5 11.5 5 12 3Z"/>',
  },
  {
    id: 'wifi',
    label: '通信',
    group: 'life',
    paths: '<path d="M4.5 9.5a11.5 11.5 0 0 1 15 0"/><path d="M7.5 13a7.2 7.2 0 0 1 9 0"/><path d="M10.5 16.5a3 3 0 0 1 3 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
  },
  {
    id: 'smartphone',
    label: 'スマホ',
    group: 'life',
    paths: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18h2"/>',
  },
  {
    id: 'sofa',
    label: '家具・インテリア',
    group: 'life',
    paths: '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><path d="M3 13a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v1h8v-1a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v4a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17v-4Z"/><path d="M5.5 18.5V20"/><path d="M18.5 18.5V20"/>',
  },
  {
    id: 'tv',
    label: '家電・テレビ',
    group: 'life',
    paths: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 17v3"/>',
  },
  {
    id: 'wrench',
    label: '修理・DIY',
    group: 'life',
    paths: '<path d="M14.7 6.3a4.5 4.5 0 0 0-5.9 5.9l-5 5a1.8 1.8 0 0 0 2.6 2.6l5-5a4.5 4.5 0 0 0 5.9-5.9l-2.4 2.4-2.6-2.6 2.4-2.4Z"/>',
  },
  {
    id: 'broom',
    label: '掃除・洗濯',
    group: 'life',
    paths: '<path d="M14 3L9.5 12"/><path d="M5.5 12.5l8 2.5L11 21H3.5l2-8.5Z"/><path d="M6.5 17.5l1 3.5"/>',
  },
  {
    id: 'key',
    label: '家賃・管理費',
    group: 'life',
    paths: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9"/><path d="M17.5 12v3"/><path d="M20.5 12v2.5"/>',
  },
  {
    id: 'package',
    label: '通販・宅配',
    group: 'life',
    paths: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/><path d="M12 12L4 7.5"/><path d="M8 5.25l8 4.5"/>',
  },
  {
    id: 'mail',
    label: '郵便・送料',
    group: 'life',
    paths: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/>',
  },
  {
    id: 'trash-bin',
    label: '処分費・ゴミ',
    group: 'life',
    paths: '<path d="M4 6.5h16"/><path d="M9 6.5V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6.5 6.5l1 13a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  },
  {
    id: 'flower',
    label: '花・園芸',
    group: 'life',
    paths: '<circle cx="12" cy="9.5" r="2.2"/><path d="M12 7.3a2.4 2.4 0 1 0-2.2-3.4A2.4 2.4 0 0 0 12 7.3Z"/><path d="M14.2 9.5a2.4 2.4 0 1 0 3.4-2.2A2.4 2.4 0 0 0 14.2 9.5Z"/><path d="M9.8 9.5a2.4 2.4 0 1 1-3.4-2.2A2.4 2.4 0 0 1 9.8 9.5Z"/><path d="M12 11.7V21"/><path d="M12 17c-2.5 0-4-1.2-4.5-2.8"/><path d="M12 16.5c2.5 0 4-1.2 4.5-2.8"/>',
  },
  {
    id: 'repeat',
    label: 'サブスク',
    group: 'life',
    paths: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  },
  {
    id: 'washer',
    label: '洗濯機・ランドリー',
    group: 'life',
    paths: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 7.5h16"/><circle cx="7.5" cy="5.2" r="0.7" fill="currentColor"/><circle cx="10.5" cy="5.2" r="0.7" fill="currentColor"/><circle cx="12" cy="14" r="4.2"/><path d="M9.5 14c1-1 2-1 2.5 0s1.5 1 2.5 0"/>',
  },
  {
    id: 'lamp',
    label: '照明・ライト',
    group: 'life',
    paths: '<path d="M8 4h8l2.5 7.5h-13L8 4Z"/><path d="M12 11.5V20"/><path d="M8.5 20h7"/><path d="M15 11.5v3"/>',
  },
  {
    id: 'aircon',
    label: '空調・冷暖房',
    group: 'life',
    paths: '<rect x="3" y="5" width="18" height="8" rx="2"/><path d="M6.5 10h11"/><path d="M8 16.5c0 1.2-1 2-1 3"/><path d="M12 16.5c0 1.2-1 2-1 3"/><path d="M16 16.5c0 1.2-1 2-1 3"/>',
  },
  {
    id: 'fan',
    label: '換気・扇風機',
    group: 'life',
    paths: '<circle cx="12" cy="12" r="2"/><path d="M12 10C10.5 6.5 12 4 14.5 4.5S16.5 9 13.8 11"/><path d="M14 12c3.5-1.5 6 0 5.5 2.5S15 16.5 13 13.8"/><path d="M12 14c1.5 3.5 0 6-2.5 5.5S7.5 15 10.2 13"/><path d="M10 12c-3.5 1.5-6 0-5.5-2.5S9 7.5 11 10.2"/>',
  },
  {
    id: 'bed-single',
    label: '寝具・布団',
    group: 'life',
    paths: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 11h16"/><rect x="7" y="6.5" width="10" height="2.5" rx="1"/>',
  },
  {
    id: 'bath-tub',
    label: 'バス用品・洗剤',
    group: 'life',
    paths: '<path d="M9.5 4.5h5"/><path d="M12 4.5V8"/><path d="M8.5 8h7l1 11a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 19l1-11Z"/><path d="M10 13.5h4"/>',
  },
  {
    id: 'phone',
    label: '電話・通話',
    group: 'life',
    paths: '<path d="M5.5 4h3.5l1.5 4-2 1.8a11 11 0 0 0 5.7 5.7l1.8-2 4 1.5v3.5a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 3.5 6.2 2 2 0 0 1 5.5 4Z"/>',
  },
  {
    id: 'scissors-plant',
    label: '観葉植物・緑',
    group: 'life',
    paths: '<path d="M7.5 14h9l-1 6.5h-7l-1-6.5Z"/><path d="M12 14V8"/><path d="M12 11c-3 0-5-2-5-5 3 0 5 2 5 5Z"/><path d="M12 9c3 0 5-2 5-5-3 0-5 2-5 5Z"/>',
  },
  {
    id: 'box-storage',
    label: '収納・保管',
    group: 'life',
    paths: '<rect x="3" y="4.5" width="18" height="4.5" rx="1"/><path d="M4.5 9v10a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V9"/><path d="M10 13h4"/>',
  },

  // =========================================================================
  // 交通・移動・旅行 (move)
  // =========================================================================
  {
    id: 'train',
    label: '電車・交通',
    group: 'move',
    paths: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14"/><path d="M9 14h.01"/><path d="M15 14h.01"/><path d="M8 17l-2 4"/><path d="M16 17l2 4"/><path d="M7 20h10"/>',
  },
  {
    id: 'car',
    label: '車・マイカー',
    group: 'move',
    paths: '<path d="M5 11l2-5h10l2 5"/><rect x="3" y="11" width="18" height="6" rx="2"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>',
  },
  {
    id: 'bus',
    label: 'バス',
    group: 'move',
    paths: '<rect x="4" y="4" width="16" height="13.5" rx="2.5"/><path d="M4 11h16"/><path d="M8 14.5h.01"/><path d="M16 14.5h.01"/><path d="M7 17.5V20"/><path d="M17 17.5V20"/>',
  },
  {
    id: 'bike',
    label: '自転車',
    group: 'move',
    paths: '<circle cx="6.5" cy="16.5" r="3.5"/><circle cx="17.5" cy="16.5" r="3.5"/><path d="M6.5 16.5L10.5 9h4l3 7.5"/><path d="M10.5 9l1.5 7.5h5.5"/><path d="M9 6.5h3"/><path d="M15 6.5h2.5"/>',
  },
  {
    id: 'fuel',
    label: 'ガソリン',
    group: 'move',
    paths: '<rect x="4" y="4" width="10" height="16" rx="1.5"/><path d="M6.5 7.5h5v4h-5Z"/><path d="M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9.5L18.5 6"/>',
  },
  {
    id: 'parking',
    label: '駐車場・ETC',
    group: 'move',
    paths: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M9.5 16.5v-9h3.5a2.7 2.7 0 0 1 0 5.4H9.5"/>',
  },
  {
    id: 'plane',
    label: '旅行・飛行機',
    group: 'move',
    paths: '<path d="M21 16v-2l-8-5V4.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z"/>',
  },
  {
    id: 'ship',
    label: '船・フェリー',
    group: 'move',
    paths: '<path d="M4 14l2 5h12l2-5-8-2.5L4 14Z"/><path d="M7 13V7.5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 17 7.5V13"/><path d="M12 3v3"/><path d="M3 20.5c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1"/>',
  },
  {
    id: 'bed',
    label: '宿泊・ホテル',
    group: 'move',
    paths: '<path d="M3 7v12"/><path d="M21 13v6"/><path d="M3 15h18"/><path d="M3 12h15a3 3 0 0 1 3 3"/><circle cx="7.5" cy="9.5" r="1.5"/>',
  },
  {
    id: 'luggage',
    label: '出張・スーツケース',
    group: 'move',
    paths: '<rect x="6" y="7" width="12" height="13" rx="2"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/><path d="M10 11v5"/><path d="M14 11v5"/><path d="M8.5 20v1.5"/><path d="M15.5 20v1.5"/>',
  },
  {
    id: 'tent',
    label: 'キャンプ・自然',
    group: 'move',
    paths: '<path d="M3 20L12 4l9 16H3Z"/><path d="M12 12v8"/><path d="M9.5 20l2.5-5 2.5 5"/>',
  },
  {
    id: 'map-pin',
    label: 'おでかけ・観光',
    group: 'move',
    paths: '<path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  },
  {
    id: 'taxi',
    label: 'タクシー',
    group: 'move',
    paths: '<path d="M9.5 6V4h5v2"/><path d="M5 11l2-5h10l2 5"/><rect x="3" y="11" width="18" height="6" rx="2"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>',
  },
  {
    id: 'subway',
    label: '新幹線・特急',
    group: 'move',
    paths: '<path d="M4 16V8a4 4 0 0 1 4-4h6.5a5.5 5.5 0 0 1 5.1 3.5L21 11v5H4Z"/><path d="M4 11h17"/><path d="M3 19.5h18"/>',
  },
  {
    id: 'motorcycle',
    label: 'バイク・原付',
    group: 'move',
    paths: '<circle cx="6" cy="16.5" r="3"/><circle cx="18" cy="16.5" r="3"/><path d="M9 16.5h4.5l2.5-6h-5l-2 2.5"/><path d="M14 7.5h3.5l1 3"/>',
  },
  {
    id: 'compass',
    label: '旅行・散策',
    group: 'move',
    paths: '<circle cx="12" cy="12" r="9"/><path d="M15.8 8.2l-2 5.6-5.6 2 2-5.6 5.6-2Z"/>',
  },
  {
    id: 'beach',
    label: '海・リゾート',
    group: 'move',
    paths: '<path d="M4 11.5a8 8 0 0 1 15.5-2.5L4 11.5Z"/><path d="M12.5 10.2L15 20"/><path d="M3 20c3-1.5 6-1.5 9 0s6 1.5 9 0"/>',
  },
  {
    id: 'bridge',
    label: '高速・通行料',
    group: 'move',
    paths: '<path d="M3 15.5h18"/><path d="M5 15.5V7"/><path d="M19 15.5V7"/><path d="M5 8.5c4.5 5 9.5 5 14 0"/><path d="M8.5 11.5v4"/><path d="M12 12.2v3.3"/><path d="M15.5 11.5v4"/>',
  },
  {
    id: 'passport',
    label: '海外旅行・パスポート',
    group: 'move',
    paths: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10.5" r="3.5"/><path d="M8.5 10.5h7"/><path d="M12 7a5.5 5.5 0 0 1 0 7"/><path d="M9 17h6"/>',
  },
  {
    id: 'walking',
    label: '徒歩・お散歩',
    group: 'move',
    paths: '<circle cx="12.5" cy="4.5" r="1.8"/><path d="M9 11l3-2.5 2.5 2 3 1"/><path d="M12 8.5l-1 5.5-3 6"/><path d="M11 14l4 2.5 1.5 3.5"/>',
  },

  // =========================================================================
  // 買物・ファッション・美容 (shop)
  // =========================================================================
  {
    id: 'shopping-bag',
    label: '日用品・買物',
    group: 'shop',
    paths: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  },
  {
    id: 'cart',
    label: 'スーパー',
    group: 'shop',
    paths: '<circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 7H6"/>',
  },
  {
    id: 'store',
    label: 'コンビニ・商店',
    group: 'shop',
    paths: '<path d="M4 9.5V20h16V9.5"/><path d="M3 9.5l1.5-5h15l1.5 5a2.5 2.5 0 0 1-4.5 1.2 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 9.5Z"/><path d="M9.5 20v-5.5h5V20"/>',
  },
  {
    id: 'shirt',
    label: '衣服',
    group: 'shop',
    paths: '<path d="M8 4l-4 2.5L6 10l2-1v11h8V9l2 1 2-3.5L16 4a4 4 0 0 1-8 0Z"/>',
  },
  {
    id: 'sparkles',
    label: '美容・コスメ',
    group: 'shop',
    paths: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="M19 3l.7 2L22 5.7l-2.3.7-.7 2-.7-2L16 5.7l2.3-.7.7-2Z"/><path d="M5 16l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6.6-1.7Z"/>',
  },
  {
    id: 'scissors',
    label: '美容院・理髪',
    group: 'shop',
    paths: '<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.5 8.5L20 17"/><path d="M8.5 15.5L20 7"/>',
  },
  {
    id: 'glasses',
    label: 'メガネ・視力',
    group: 'shop',
    paths: '<circle cx="6.5" cy="13.5" r="3.5"/><circle cx="17.5" cy="13.5" r="3.5"/><path d="M10 13.5h4"/><path d="M3 13l1.5-5h2"/><path d="M21 13l-1.5-5h-2"/>',
  },
  {
    id: 'watch',
    label: '時計・小物',
    group: 'shop',
    paths: '<circle cx="12" cy="12" r="5"/><path d="M9.5 7.5L10 3.5h4l.5 4"/><path d="M9.5 16.5l.5 4h4l.5-4"/><path d="M12 9.5V12l1.8 1.2"/>',
  },
  {
    id: 'shoe',
    label: '靴・シューズ',
    group: 'shop',
    paths: '<path d="M3.5 15.5V9.5l3.5 2 3.5-2.5 4 3.5h4a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1Z"/><path d="M3.5 15h17"/>',
  },
  {
    id: 'gem',
    label: 'アクセ・贅沢品',
    group: 'shop',
    paths: '<path d="M6 4h12l3 5-9 11L3 9l3-5Z"/><path d="M3 9h18"/><path d="M12 20L8.5 9 12 4l3.5 5L12 20Z"/>',
  },
  {
    id: 'umbrella',
    label: '傘・季節用品',
    group: 'shop',
    paths: '<path d="M12 3v15.5a2 2 0 0 1-4 0"/><path d="M3.5 12a8.5 8.5 0 0 1 17 0H3.5Z"/>',
  },
  {
    id: 'backpack',
    label: 'バッグ・鞄',
    group: 'shop',
    paths: '<path d="M6 10a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9Z"/><path d="M9.5 4.5V3.5a2.5 2.5 0 0 1 5 0v1"/><rect x="8.5" y="13" width="7" height="5" rx="1"/>',
  },
  {
    id: 'lipstick',
    label: '化粧品・メイク',
    group: 'shop',
    paths: '<rect x="8" y="13" width="8" height="8" rx="1.5"/><path d="M9.5 13V6.5L14.5 4v9"/>',
  },
  {
    id: 'perfume',
    label: '香水・フレグランス',
    group: 'shop',
    paths: '<rect x="9.5" y="3.5" width="5" height="3" rx="1"/><path d="M12 6.5V9"/><rect x="6" y="9" width="12" height="11.5" rx="3"/><rect x="9.5" y="12.5" width="5" height="4.5" rx="1"/>',
  },
  {
    id: 'hat',
    label: '帽子・ファッション',
    group: 'shop',
    paths: '<path d="M6.5 14.5a5.5 5.5 0 0 1 11 0"/><path d="M3 15.5c2.5 1.5 5.5 2 9 2s6.5-.5 9-2"/><path d="M6.5 13h11"/>',
  },
  {
    id: 'ring',
    label: '指輪・ジュエリー',
    group: 'shop',
    paths: '<circle cx="12" cy="14" r="6"/><path d="M9.5 7.5L12 4.5l2.5 3-2.5 1.5-2.5-1.5Z"/>',
  },
  {
    id: 'handbag',
    label: 'ハンドバッグ',
    group: 'shop',
    paths: '<path d="M4.5 9.5h15l-1 10a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5l-1-10Z"/><path d="M8.5 9.5V7a3.5 3.5 0 0 1 7 0v2.5"/><path d="M9.5 14h5"/>',
  },
  {
    id: 'coat',
    label: 'クリーニング・衣類',
    group: 'shop',
    paths: '<path d="M12 4a2 2 0 1 1 2 2c0 1-2 1.5-2 3"/><path d="M12 9L3.5 15.5a1.5 1.5 0 0 0 .9 2.7h15.2a1.5 1.5 0 0 0 .9-2.7L12 9Z"/>',
  },
  {
    id: 'barcode',
    label: 'レジ・購入',
    group: 'shop',
    paths: '<path d="M4 6v12"/><path d="M8 6v12"/><path d="M11 6v12"/><path d="M15 6v12"/><path d="M18 6v12"/><path d="M20 6v12"/>',
  },
  {
    id: 'coupon',
    label: 'クーポン・割引',
    group: 'shop',
    paths: '<path d="M4 7a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 7v3a2 2 0 0 0 0 4v3a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17v-3a2 2 0 0 0 0-4V7Z"/><path d="M9.5 14.5l5-5"/><circle cx="9.5" cy="9.5" r="0.8" fill="currentColor"/><circle cx="14.5" cy="14.5" r="0.8" fill="currentColor"/>',
  },

  // =========================================================================
  // 趣味・娯楽・学び・推し活 (hobby)
  // =========================================================================
  {
    id: 'film',
    label: '娯楽・映画',
    group: 'hobby',
    paths: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16"/><path d="M17 4v16"/><path d="M3 9h4"/><path d="M3 15h4"/><path d="M17 9h4"/><path d="M17 15h4"/>',
  },
  {
    id: 'music',
    label: '音楽',
    group: 'hobby',
    paths: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  },
  {
    id: 'gamepad',
    label: 'ゲーム',
    group: 'hobby',
    paths: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M8 10v4"/><path d="M6 12h4"/><circle cx="15.5" cy="11" r="0.9" fill="currentColor"/><circle cx="17.5" cy="13" r="0.9" fill="currentColor"/>',
  },
  {
    id: 'book',
    label: '書籍・漫画',
    group: 'hobby',
    paths: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  },
  {
    id: 'ticket',
    label: 'ライブ・推し活',
    group: 'hobby',
    paths: '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h15A1.5 1.5 0 0 1 21 8.5V10a2 2 0 0 0 0 4v1.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5V14a2 2 0 0 0 0-4V8.5Z"/><path d="M13 7v10"/>',
  },
  {
    id: 'camera',
    label: 'カメラ・写真',
    group: 'hobby',
    paths: '<path d="M4 8.5A2 2 0 0 1 6 6.5h2.2l1.3-2h5l1.3 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9Z"/><circle cx="12" cy="13" r="3.2"/>',
  },
  {
    id: 'dumbbell',
    label: 'ジム・筋トレ',
    group: 'hobby',
    paths: '<path d="M6.5 7.5v9"/><path d="M17.5 7.5v9"/><path d="M4 9.5v5"/><path d="M20 9.5v5"/><path d="M6.5 12h11"/>',
  },
  {
    id: 'trophy',
    label: 'スポーツ・習い事',
    group: 'hobby',
    paths: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v5"/><path d="M8.5 19h7"/>',
  },
  {
    id: 'palette',
    label: 'アート・制作',
    group: 'hobby',
    paths: '<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a1.5 1.5 0 0 1 0-3h4a5 5 0 0 0 5-5 9 9 0 0 0-9-5Z"/><circle cx="7.5" cy="10.5" r="0.9" fill="currentColor"/><circle cx="10.5" cy="7.5" r="0.9" fill="currentColor"/><circle cx="14.5" cy="7.5" r="0.9" fill="currentColor"/>',
  },
  {
    id: 'pen',
    label: '文房具',
    group: 'hobby',
    paths: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8.5 17.5l-4.5 1.5 1.5-4.5L16.5 3.5Z"/><path d="M14 6l3 3"/>',
  },
  {
    id: 'graduation',
    label: '教育・資格',
    group: 'hobby',
    paths: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14 2.5 9.5Z"/><path d="M6.5 11.5v5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-5"/><path d="M21 10v5.5"/>',
  },
  {
    id: 'headphones',
    label: 'オーディオ',
    group: 'hobby',
    paths: '<path d="M4 13a8 8 0 0 1 16 0"/><rect x="3.5" y="13" width="3.5" height="6.5" rx="1.5"/><rect x="17" y="13" width="3.5" height="6.5" rx="1.5"/>',
  },
  {
    id: 'mic',
    label: 'カラオケ・配信',
    group: 'hobby',
    paths: '<rect x="9" y="3" width="6" height="10" rx="3"/><path d="M6 10.5a6 6 0 0 0 12 0"/><path d="M12 16.5V21"/><path d="M8.5 21h7"/>',
  },
  {
    id: 'dice',
    label: 'エンタメ・遊戯',
    group: 'hobby',
    paths: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="0.9" fill="currentColor"/><circle cx="15" cy="9" r="0.9" fill="currentColor"/><circle cx="12" cy="12" r="0.9" fill="currentColor"/><circle cx="9" cy="15" r="0.9" fill="currentColor"/><circle cx="15" cy="15" r="0.9" fill="currentColor"/>',
  },
  {
    id: 'mountain',
    label: '登山・アウトドア',
    group: 'hobby',
    paths: '<path d="M3 19l6.5-11 4.5 7 2.5-3.5L21 19H3Z"/>',
  },
  {
    id: 'sun',
    label: 'レジャー・季節',
    group: 'hobby',
    paths: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2"/><path d="M12 19v2"/><path d="M3 12h2"/><path d="M19 12h2"/><path d="M5.6 5.6l1.5 1.5"/><path d="M16.9 16.9l1.5 1.5"/><path d="M18.4 5.6l-1.5 1.5"/><path d="M7.1 16.9l-1.5 1.5"/>',
  },
  {
    id: 'guitar',
    label: '楽器・バンド',
    group: 'hobby',
    paths: '<path d="M19.5 4.5l-7 7"/><path d="M17 3.5l3.5 3.5"/><path d="M12.5 11.5c-1.8-1-4.2-.2-5 1.5-.6 1.2-2.2 1.8-2.8 3.2a3.5 3.5 0 0 0 4.9 4.7c1.4-.6 2-2.2 3.2-2.8 1.7-.8 2.5-3.2 1.5-5"/>',
  },
  {
    id: 'soccer',
    label: 'サッカー・球技',
    group: 'hobby',
    paths: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8l3.5 2.5-1.3 4h-4.4l-1.3-4L12 8Z"/><path d="M12 3.5V8"/><path d="M15.5 10.5l4.5-1"/><path d="M14.2 14.5l3 4"/><path d="M9.8 14.5l-3 4"/><path d="M8.5 10.5l-4.5-1"/>',
  },
  {
    id: 'swim',
    label: '水泳・プール',
    group: 'hobby',
    paths: '<circle cx="16" cy="7.5" r="2"/><path d="M6.5 13l4-3.5 3.5 2.5 3-1"/><path d="M3 17.5c2-1.3 4-1.3 6 0s4 1.3 6 0 4-1.3 6 0"/>',
  },
  {
    id: 'book-open',
    label: '勉強・参考書',
    group: 'hobby',
    paths: '<path d="M2.5 6.5A2.5 2.5 0 0 1 5 4h5a2.5 2.5 0 0 1 2 2.5v13a2 2 0 0 0-2-1.5H5a2.5 2.5 0 0 1-2.5-2.5v-9Z"/><path d="M21.5 6.5A2.5 2.5 0 0 0 19 4h-5a2.5 2.5 0 0 0-2 2.5v13a2 2 0 0 1 2-1.5h5a2.5 2.5 0 0 0 2.5-2.5v-9Z"/>',
  },
  {
    id: 'school',
    label: '学校・学費',
    group: 'hobby',
    paths: '<path d="M3 10.5L12 5l9 5.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-5h5v5"/><circle cx="12" cy="10.5" r="1.3"/>',
  },
  {
    id: 'piano',
    label: 'ピアノ・鍵盤',
    group: 'hobby',
    paths: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M8 5v8.5"/><path d="M12 5v8.5"/><path d="M16 5v8.5"/><path d="M9.2 13.5V19"/><path d="M14.8 13.5V19"/>',
  },
  {
    id: 'tv-play',
    label: '動画配信',
    group: 'hobby',
    paths: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 9l5.5 3-5.5 3V9Z"/>',
  },
  {
    id: 'puzzle',
    label: 'ボードゲーム・パズル',
    group: 'hobby',
    paths: '<path d="M6 8h3.5a2 2 0 1 1 5 0H18v3.5a2 2 0 1 1 0 5V20H6v-3.5a2 2 0 1 0 0-5V8Z"/>',
  },
  {
    id: 'fishing',
    label: '釣り・アウトドア',
    group: 'hobby',
    paths: '<path d="M15 4v11.5a4 4 0 0 1-8 0v-2l2 2"/><circle cx="15" cy="4" r="1.5"/>',
  },
  {
    id: 'snowflake',
    label: 'スキー・冬レジャー',
    group: 'hobby',
    paths: '<path d="M12 3v18"/><path d="M4.2 7.5l15.6 9"/><path d="M19.8 7.5l-15.6 9"/><path d="M9.5 5.5L12 8l2.5-2.5"/><path d="M9.5 18.5L12 16l2.5 2.5"/>',
  },

  // =========================================================================
  // 健康・医療・家族・人間関係 (health)
  // =========================================================================
  {
    id: 'heart-pulse',
    label: '医療・健康',
    group: 'health',
    paths: '<path d="M12 20.5S4 15.2 4 9.5A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.9c0 5.7-8 11-8 11Z"/><path d="M7.5 11.5h2.2l1.3-2.5 2 5 1.3-2.5h2.2"/>',
  },
  {
    id: 'pill',
    label: '薬・ドラッグストア',
    group: 'health',
    paths: '<path d="M10.5 20.5a4.5 4.5 0 0 1-6.4-6.4l9.5-9.5a4.5 4.5 0 0 1 6.4 6.4l-9.5 9.5Z"/><path d="M8.8 8.8l6.4 6.4"/>',
  },
  {
    id: 'stethoscope',
    label: '病院・診察',
    group: 'health',
    paths: '<path d="M5 4v5a5 5 0 0 0 10 0V4"/><path d="M10 14v2a4 4 0 0 0 8 0v-2"/><circle cx="18" cy="12" r="2"/><path d="M4 4h2"/><path d="M14 4h2"/>',
  },
  {
    id: 'tooth',
    label: '歯科・歯医者',
    group: 'health',
    paths: '<path d="M7.5 4C5 4 4 6.2 4 8.5c0 2.8 1.2 4.5 1.7 7 .4 2 1 4.5 2.5 4.5 1.2 0 1.8-2.2 2.3-4 .4-1.3 2.6-1.3 3 0 .5 1.8 1.1 4 2.3 4 1.5 0 2.1-2.5 2.5-4.5.5-2.5 1.7-4.2 1.7-7C20 6.2 19 4 16.5 4c-1.8 0-3 1-4.5 1S9.3 4 7.5 4Z"/>',
  },
  {
    id: 'bath',
    label: '温泉・サウナ',
    group: 'health',
    paths: '<path d="M3 12h18v2.5A4.5 4.5 0 0 1 16.5 19h-9A4.5 4.5 0 0 1 3 14.5V12Z"/><path d="M6 12V6.5a2 2 0 0 1 4 0"/><path d="M7 19l-1 2"/><path d="M17 19l1 2"/>',
  },
  {
    id: 'massage',
    label: '整体・リラク',
    group: 'health',
    paths: '<circle cx="12" cy="5.5" r="2"/><path d="M6 19c1-3.5 3.5-6 6-6s5 2.5 6 6"/><path d="M4.5 12c2.5-1.5 5-2 7.5-2s5 .5 7.5 2"/>',
  },
  {
    id: 'users',
    label: '交際・友人',
    group: 'health',
    paths: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9" r="2.5"/><path d="M15.5 19a4.5 4.5 0 0 1 5-4.4"/>',
  },
  {
    id: 'baby',
    label: '子ども・育児',
    group: 'health',
    paths: '<circle cx="12" cy="12.5" r="7"/><path d="M12 5.5c0-1.5 1.2-2.5 2.5-2"/><circle cx="9.5" cy="11.5" r="0.8" fill="currentColor"/><circle cx="14.5" cy="11.5" r="0.8" fill="currentColor"/><path d="M9.8 15a2.6 2.6 0 0 0 4.4 0"/>',
  },
  {
    id: 'heart',
    label: 'デート・記念日',
    group: 'health',
    paths: '<path d="M12 20.5S4 15.2 4 9.5A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.9c0 5.7-8 11-8 11Z"/>',
  },
  {
    id: 'handshake',
    label: '冠婚葬祭・祝儀',
    group: 'health',
    paths: '<path d="M3 12l4-4 4 2 4-2 6 4-4 5-3-1-2 2-3-1-2 1-4-6Z"/>',
  },
  {
    id: 'paw',
    label: 'ペット',
    group: 'health',
    paths: '<circle cx="6.5" cy="9.5" r="1.7"/><circle cx="10.2" cy="6.5" r="1.7"/><circle cx="13.8" cy="6.5" r="1.7"/><circle cx="17.5" cy="9.5" r="1.7"/><path d="M12 11.5c-3 0-5.2 2.4-5.2 4.8 0 1.6 1.2 2.7 2.8 2.7 1 0 1.7-.4 2.4-.4s1.4.4 2.4.4c1.6 0 2.8-1.1 2.8-2.7 0-2.4-2.2-4.8-5.2-4.8Z"/>',
  },
  {
    id: 'shield',
    label: '保険・保障',
    group: 'health',
    paths: '<path d="M12 3l7.5 3v5.5c0 4.8-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.7-7.5-9.5V6L12 3Z"/><path d="M9 12l2 2 4-4"/>',
  },
  {
    id: 'hospital',
    label: 'クリニック・入院',
    group: 'health',
    paths: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8"/><path d="M8 12h8"/>',
  },
  {
    id: 'bandage',
    label: '衛生用品・救急',
    group: 'health',
    paths: '<path d="M10.5 20.5a4.5 4.5 0 0 1-6.4-6.4l9.5-9.5a4.5 4.5 0 0 1 6.4 6.4l-9.5 9.5Z"/><path d="M8.5 10.5l5 5"/><path d="M10.5 8.5l5 5"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/>',
  },
  {
    id: 'eye-care',
    label: '眼科・コンタクト',
    group: 'health',
    paths: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.8"/>',
  },
  {
    id: 'dog',
    label: '犬・ペット用品',
    group: 'health',
    paths: '<path d="M7 10V6.5L4.5 9.5c-.7.8-.5 2 .3 2.6L7 13.5V17a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3v-3.5l2.2-1.4c.8-.6 1-1.8.3-2.6L17 6.5V10"/><circle cx="10" cy="13" r="0.8" fill="currentColor"/><circle cx="14" cy="13" r="0.8" fill="currentColor"/><path d="M11 16h2"/>',
  },
  {
    id: 'cat',
    label: '猫・ペット用品',
    group: 'health',
    paths: '<path d="M5.5 11.5V5.5l4 3h5l4-3v6a6.5 6.5 0 0 1-13 0Z"/><circle cx="9.5" cy="12.5" r="0.8" fill="currentColor"/><circle cx="14.5" cy="12.5" r="0.8" fill="currentColor"/><path d="M11 15l1 1 1-1"/>',
  },
  {
    id: 'family',
    label: '家族・仕送り',
    group: 'health',
    paths: '<circle cx="7" cy="7.5" r="2.2"/><path d="M3.5 19v-3a3.5 3.5 0 0 1 7 0v3"/><circle cx="17" cy="7.5" r="2.2"/><path d="M13.5 19v-3a3.5 3.5 0 0 1 7 0v3"/><circle cx="12" cy="11.5" r="1.7"/><path d="M9.5 19v-1.5a2.5 2.5 0 0 1 5 0V19"/>',
  },
  {
    id: 'cake-party',
    label: '誕生日・お祝い',
    group: 'health',
    paths: '<path d="M4.5 19.5l4-11 7 7-11 4Z"/><path d="M14 5l1.5 1.5"/><path d="M18 9l1.5 1.5"/><path d="M17.5 4.5l.5 2"/><path d="M10.5 11.5l2 2"/>',
  },

  // =========================================================================
  // お金・仕事・手続き・その他 (money)
  // =========================================================================
  {
    id: 'expense',
    label: '支出',
    group: 'money',
    paths: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  },
  {
    id: 'income',
    label: '収入',
    group: 'money',
    paths: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8"/><path d="M8 12h8"/>',
  },
  {
    id: 'trending-down',
    label: '支出・下落',
    group: 'money',
    paths: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
  },
  {
    id: 'banknote',
    label: '現金・紙幣',
    group: 'money',
    paths: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v5"/><path d="M17.5 9.5v5"/>',
  },
  {
    id: 'yen',
    label: '円・お金',
    group: 'money',
    paths: '<path d="M7 4.5L12 11l5-6.5"/><path d="M12 11v9"/><path d="M8 13.5h8"/><path d="M8 17h8"/>',
  },
  {
    id: 'safe',
    label: '金庫・資産管理',
    group: 'money',
    paths: '<rect x="3.5" y="4" width="17" height="15" rx="2"/><circle cx="12" cy="11.5" r="3"/><path d="M12 8.5v6"/><path d="M9 11.5h6"/><path d="M6.5 19v1.5"/><path d="M17.5 19v1.5"/>',
  },
  {
    id: 'handshake-biz',
    label: 'フリーランス・請求',
    group: 'money',
    paths: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8.5h8"/><path d="M8 12.5h5"/><path d="M15 16l1.5 1.5 2.5-3"/>',
  },
  {
    id: 'document',
    label: '契約・書類',
    group: 'money',
    paths: '<path d="M6 3.5h8.5L19 8v12.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h5"/><path d="M8.5 12h7"/><path d="M8.5 16h5"/>',
  },
  {
    id: 'briefcase',
    label: '給与・仕事',
    group: 'money',
    paths: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v2"/><path d="M3 12.5h18"/>',
  },
  {
    id: 'gift',
    label: '賞与・贈答',
    group: 'money',
    paths: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8.5h14V12"/><path d="M12 8v12.5"/><path d="M12 8H8.5a2.2 2.2 0 1 1 0-4.4C10.5 3.6 12 8 12 8Z"/><path d="M12 8h3.5a2.2 2.2 0 1 0 0-4.4C13.5 3.6 12 8 12 8Z"/>',
  },
  {
    id: 'laptop',
    label: '副業・PC',
    group: 'money',
    paths: '<rect x="4" y="4.5" width="16" height="11" rx="1.8"/><path d="M2 18.5h20"/>',
  },
  {
    id: 'coins',
    label: '臨時・小遣い',
    group: 'money',
    paths: '<ellipse cx="9.5" cy="7.5" rx="5.5" ry="2.5"/><path d="M4 7.5v5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-5"/><path d="M15 11.5c2.8.2 5 1.2 5 2.5v3.5c0 1.4-2.5 2.5-5.5 2.5-2.6 0-4.8-.8-5.3-2"/>',
  },
  {
    id: 'trending-up',
    label: '投資・配当',
    group: 'money',
    paths: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  },
  {
    id: 'piggy-bank',
    label: '貯金・積立',
    group: 'money',
    paths: '<path d="M19 11c0-3.3-3.1-6-7-6-2.4 0-4.5 1-5.8 2.6L4 8.5v4l2.2.9c.7 1.3 1.9 2.3 3.3 2.9V19h2.5v-2h2v2h2.5v-2.6c1.5-.9 2.5-2.4 2.5-4.1V11Z"/><path d="M19 11.5h2"/><circle cx="15" cy="9.5" r="0.8" fill="currentColor"/>',
  },
  {
    id: 'wallet',
    label: '財布・生活費',
    group: 'money',
    paths: '<rect x="3" y="5.5" width="18" height="13.5" rx="2.5"/><path d="M15.5 10.5h5.5v4h-5.5a2 2 0 0 1 0-4Z"/><circle cx="16.2" cy="12.5" r="0.7" fill="currentColor"/>',
  },
  {
    id: 'credit-card',
    label: 'カード・引落',
    group: 'money',
    paths: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>',
  },
  {
    id: 'bank',
    label: '銀行・手数料',
    group: 'money',
    paths: '<path d="M3 9.5L12 4l9 5.5H3Z"/><path d="M5.5 9.5V17"/><path d="M9.8 9.5V17"/><path d="M14.2 9.5V17"/><path d="M18.5 9.5V17"/><path d="M3 20h18"/>',
  },
  {
    id: 'receipt',
    label: '税金・領収書',
    group: 'money',
    paths: '<path d="M5 3.5h14v17l-2.3-1.6-2.3 1.6-2.4-1.6-2.4 1.6-2.3-1.6L5 20.5v-17Z"/><path d="M8.5 8.5h7"/><path d="M8.5 12h7"/><path d="M8.5 15.5h4.5"/>',
  },
  {
    id: 'calculator',
    label: '精算・立替',
    group: 'money',
    paths: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><circle cx="9" cy="11.5" r="0.8" fill="currentColor"/><circle cx="12" cy="11.5" r="0.8" fill="currentColor"/><circle cx="15" cy="11.5" r="0.8" fill="currentColor"/><circle cx="9" cy="15" r="0.8" fill="currentColor"/><circle cx="12" cy="15" r="0.8" fill="currentColor"/><path d="M15 14v3"/>',
  },
  {
    id: 'percent',
    label: 'ポイント・還元',
    group: 'money',
    paths: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
  },
  {
    id: 'chart-pie',
    label: '資産・NISA',
    group: 'money',
    paths: '<path d="M12 3v9h9a9 9 0 1 1-9-9Z"/><path d="M15 3.6A8.5 8.5 0 0 1 20.4 9H15V3.6Z"/>',
  },
  {
    id: 'building',
    label: '会社・経費',
    group: 'money',
    paths: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M9 7.5h1.5"/><path d="M13.5 7.5H15"/><path d="M9 11.5h1.5"/><path d="M13.5 11.5H15"/><path d="M10 20.5v-4h4v4"/>',
  },
  {
    id: 'printer',
    label: '事務・印刷',
    group: 'money',
    paths: '<path d="M6.5 9V4h11v5"/><rect x="3.5" y="9" width="17" height="7.5" rx="2"/><rect x="7" y="14" width="10" height="6" rx="1"/>',
  },
  {
    id: 'cloud',
    label: 'クラウド・IT',
    group: 'money',
    paths: '<path d="M6.5 18h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.6 8.5 4.2 4.2 0 0 0 6.5 18Z"/>',
  },
  {
    id: 'scale',
    label: '年金・手続き',
    group: 'money',
    paths: '<path d="M12 4v16"/><path d="M7 20h10"/><path d="M5 8h14"/><path d="M5 8l-2.5 5a2.8 2.8 0 0 0 5 0L5 8Z"/><path d="M19 8l-2.5 5a2.8 2.8 0 0 0 5 0L19 8Z"/>',
  },
  {
    id: 'bell',
    label: '会費・固定費',
    group: 'money',
    paths: '<path d="M18 15.5H6l1.5-2.2V10a4.5 4.5 0 1 1 9 0v3.3l1.5 2.2Z"/><path d="M10 18.5a2 2 0 0 0 4 0"/>',
  },
  {
    id: 'star',
    label: '特別費・ご褒美',
    group: 'money',
    paths: '<path d="M12 3.5l2.6 5.3 5.9.8-4.2 4.1 1 5.8L12 16.8l-5.3 2.7 1-5.8-4.2-4.1 5.9-.8L12 3.5Z"/>',
  },
  {
    id: 'flag',
    label: '目標・イベント',
    group: 'money',
    paths: '<path d="M5.5 3.5v17"/><path d="M5.5 4.5h11.5l-2.2 4 2.2 4H5.5"/>',
  },
  {
    id: 'tag',
    label: 'その他',
    group: 'money',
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
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.4 6.36L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.4-6.36L21 8"/><path d="M21 3v5h-5"/>',
  flag: '<path d="M5.5 3.5v17"/><path d="M5.5 4.5h11.5l-2.2 4 2.2 4H5.5"/>',
  flagFilled: '<path d="M5.5 3.5v17"/><path d="M5.5 4.5h11.5l-2.2 4 2.2 4H5.5Z" fill="currentColor"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.8-4.2 4.1 1 5.8L12 16.8l-5.3 2.7 1-5.8-4.2-4.1 5.9-.8L12 3.5Z"/>',
  starFilled: '<path d="M12 3.5l2.6 5.3 5.9.8-4.2 4.1 1 5.8L12 16.8l-5.3 2.7 1-5.8-4.2-4.1 5.9-.8L12 3.5Z" fill="currentColor"/>',
  grip: '<path d="M5 7.5h14"/><path d="M5 12h14"/><path d="M5 16.5h14"/>',
  bookmark: '<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.5L6 21V4.5Z"/>',
  bookmarkPlus: '<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.5L6 21V4.5Z"/><path d="M12 7.5v5"/><path d="M9.5 10h5"/>',
  filter: '<path d="M3.5 5h17l-6.5 7.5V19l-4-2v-4.5L3.5 5Z"/>',
  cloudUpload: '<path d="M7 18h10a4 4 0 0 0 .9-7.9A5.5 5.5 0 0 0 7.4 8.7 4 4 0 0 0 7 18Z"/><path d="M12 16v-5"/><path d="M9.5 13.5L12 11l2.5 2.5"/>',
  cloudDownload: '<path d="M7 18h10a4 4 0 0 0 .9-7.9A5.5 5.5 0 0 0 7.4 8.7 4 4 0 0 0 7 18Z"/><path d="M12 11v5"/><path d="M9.5 13.5L12 16l2.5-2.5"/>',
  eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.7"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 10.6a2.7 2.7 0 0 0 3.8 3.8"/><path d="M9.4 5.4A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a16.8 16.8 0 0 1-3.3 4.1"/><path d="M6.3 6.3C3.9 8 2.5 12 2.5 12s3.5 7 9.5 7c1.6 0 3-.4 4.3-1.1"/>',
  calculator: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7h7"/><circle cx="9" cy="11.5" r="0.8" fill="currentColor"/><circle cx="12" cy="11.5" r="0.8" fill="currentColor"/><circle cx="15" cy="11.5" r="0.8" fill="currentColor"/><circle cx="9" cy="15.5" r="0.8" fill="currentColor"/><circle cx="12" cy="15.5" r="0.8" fill="currentColor"/><path d="M15 14v3"/>',
  repeat: '<path d="M17 3.5l3 3-3 3"/><path d="M4 11V9a2.5 2.5 0 0 1 2.5-2.5H20"/><path d="M7 20.5l-3-3 3-3"/><path d="M20 13v2a2.5 2.5 0 0 1-2.5 2.5H4"/>',
  continuous: '<rect x="8" y="8" width="12.5" height="12.5" rx="2.5"/><path d="M5.5 16H5a2 2 0 0 1-2-2V5.5A2 2 0 0 1 5 3.5h8.5a2 2 0 0 1 2 2V6"/><path d="M14.25 11.5v5.5"/><path d="M11.5 14.25h5.5"/>',
  backspace: '<path d="M20 6H9.5L4 12l5.5 6H20a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 20 6Z"/><path d="M12.5 9.5l5 5"/><path d="M17.5 9.5l-5 5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  share: '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/>',
  camera: '<path d="M4 8.5A2 2 0 0 1 6 6.5h2.2l1.4-2h4.8l1.4 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9Z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.2" r="1.6" fill="currentColor" stroke="none"/><path d="M3.5 17.2l4.2-4.2a1.2 1.2 0 0 1 1.7 0l2.1 2.1 3.6-3.8a1.2 1.2 0 0 1 1.75 0l3.65 3.9"/>',
  rotateCw: '<path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5"/><path d="M20 3.5v5h-5"/>',
  receipt: '<path d="M5.5 3.5h13v17l-2.2-1.5-2.1 1.5L12 19l-2.2 1.5-2.1-1.5-2.2 1.5v-17Z"/><path d="M8.5 8.5h7"/><path d="M8.5 12h7"/><path d="M8.5 15.5h4.5"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8"/><path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8"/><path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16"/><path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  maximize: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>',
};

export const ICON_MAP = new Map(CATEGORY_ICONS.map((item) => [item.id, item]));

export const TAG_ICON_CHOICES = [
  {
    id: 'repeat',
    label: '繰り返し（固定費）',
    group: 'money',
    paths: UI_ICONS.repeat,
  },
  ...CATEGORY_ICONS,
];

export const TAG_ICON_MAP = new Map(TAG_ICON_CHOICES.map((item) => [item.id, item]));

export function hasIconId(iconId) {
  return ICON_MAP.has(iconId);
}

export function isValidTagIconId(iconId) {
  return TAG_ICON_MAP.has(iconId);
}

/**
 * カテゴリアイコンのSVG文字列を返す
 */
export function renderCategoryIcon(iconId, className = 'icon-svg') {
  const entry = ICON_MAP.get(iconId) || ICON_MAP.get('tag');
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${entry.paths}</svg>`;
}

/**
 * タグアイコンのSVG文字列を返す（repeat / flag / star / 全160カテゴリアイコン対応）
 */
export function renderTagIcon(iconId, className = 'icon-svg', { filled = false } = {}) {
  if (iconId === 'repeat') {
    return renderUiIcon('repeat', className);
  }
  if (iconId === 'flag') {
    return renderUiIcon(filled ? 'flagFilled' : 'flag', className);
  }
  if (iconId === 'star') {
    return renderUiIcon(filled ? 'starFilled' : 'star', className);
  }
  const entry = TAG_ICON_MAP.get(iconId) || TAG_ICON_MAP.get('tag');
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${entry.paths}</svg>`;
}

/**
 * UIアイコンのSVG文字列を返す
 */
export function renderUiIcon(name, className = 'icon-svg') {
  const paths = UI_ICONS[name] || '';
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
