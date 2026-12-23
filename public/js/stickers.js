/* Vietnamese Sticker Pack for Tụ Họp */
(() => {
  function makeStickerDataUri(bg, accent, emoji, label, textColor = '#1C1917') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" width="140" height="140">
      <rect x="8" y="8" width="124" height="124" rx="28" fill="${bg}" stroke="${accent}" stroke-width="5"/>
      <circle cx="110" cy="30" r="9" fill="${accent}" opacity="0.25"/>
      <circle cx="28" cy="108" r="6" fill="${accent}" opacity="0.2"/>
      <text x="70" y="69" font-size="48" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
      <rect x="18" y="95" width="104" height="26" rx="13" fill="#FFFFFF" opacity="0.92"/>
      <text x="70" y="112" font-family="Be Vietnam Pro, Arial, sans-serif" font-size="12.5" font-weight="800" fill="${textColor}" text-anchor="middle">${label}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const STICKERS = [
    { id: 'ok', label: 'Chốt OK!', src: makeStickerDataUri('#E6F4F1', '#0F766E', '👌', 'OK luôn!', '#0F766E') },
    { id: 'cafe', label: 'Cà phê?', src: makeStickerDataUri('#FEF3C7', '#B45309', '☕', 'Cà phê đi!', '#92400E') },
    { id: 'chot_keo', label: 'Chốt kèo', src: makeStickerDataUri('#FEE2E2', '#DC2626', '🔥', 'Chốt kèo!', '#991B1B') },
    { id: 'cuoi_xiu', label: 'Cười xỉu', src: makeStickerDataUri('#FEF9C3', '#CA8A04', '🤣', 'Cười xỉu', '#854D0E') },
    { id: 'ua_gi_zo', label: 'Ủa gì zợ', src: makeStickerDataUri('#E0F2FE', '#0284C7', '🤔', 'Ủa gì zợ?', '#075985') },
    { id: 'dang_toi', label: 'Đang tới', src: makeStickerDataUri('#DCFCE7', '#16A34A', '🛵', 'Đang tới!', '#166534') },
    { id: 'yeu_thuong', label: 'Thương nè', src: makeStickerDataUri('#FCE7F3', '#DB2777', '🥰', 'Thương nè', '#9D174D') },
    { id: 'ngu_ngon', label: 'Ngủ ngon', src: makeStickerDataUri('#E0E7FF', '#4F46E5', '😴', 'Ngủ ngon', '#3730A3') },
    { id: 'quay_len', label: 'Quẩy lên', src: makeStickerDataUri('#FFEDD5', '#EA580C', '🎉', 'Quẩy lên!', '#9A3412') },
    { id: 'hong_hot', label: 'Hóng hớt', src: makeStickerDataUri('#F3E8FF', '#9333EA', '🍿', 'Đang hóng', '#6B21A8') },
    { id: 'hao_han', label: 'Quá đỉnh', src: makeStickerDataUri('#CCFBF1', '#0D9488', '😎', 'Quá đỉnh!', '#115E59') },
    { id: 'ga_qua', label: 'Gà quá', src: makeStickerDataUri('#FEE2E2', '#EA580C', '🐣', 'Gà quá đi', '#9A3412') },
  ];

  const MAP = new Map(STICKERS.map((s) => [s.id, s]));

  function getStickerById(id) {
    return MAP.get(id) || null;
  }

  function createStickerElement(id, size = 128) {
    const sticker = getStickerById(id);
    if (!sticker) {
      const fallback = document.createElement('span');
      fallback.textContent = `[Sticker: ${id}]`;
      return fallback;
    }
    const img = document.createElement('img');
    img.src = sticker.src;
    img.alt = sticker.label;
    img.title = sticker.label;
    img.className = 'msg-sticker-img';
    img.style.width = `${size}px`;
    img.style.height = `${size}px`;
    img.draggable = false;
    return img;
  }

  window.TUHOP_STICKERS = STICKERS;
  window.getStickerById = getStickerById;
  window.createStickerElement = createStickerElement;
})();
