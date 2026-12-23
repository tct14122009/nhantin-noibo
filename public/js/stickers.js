/* Expanded Vietnamese Sticker Library for Tụ Họp (3 Packs, 28 Stickers) */
(() => {
  function makeStickerDataUri(bg, accent, emoji, label, textColor = '#1C1917') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" width="140" height="140">
      <rect x="8" y="8" width="124" height="124" rx="28" fill="${bg}" stroke="${accent}" stroke-width="5"/>
      <circle cx="110" cy="30" r="9" fill="${accent}" opacity="0.25"/>
      <circle cx="28" cy="108" r="6" fill="${accent}" opacity="0.2"/>
      <text x="70" y="69" font-size="48" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
      <rect x="16" y="95" width="108" height="26" rx="13" fill="#FFFFFF" opacity="0.94"/>
      <text x="70" y="112" font-family="Be Vietnam Pro, Arial, sans-serif" font-size="12" font-weight="800" fill="${textColor}" text-anchor="middle">${label}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const PACKS = [
    {
      id: 'friends',
      label: 'Hội bạn',
      stickers: [
        { id: 'ok', label: 'OK luôn!', anim: 'anim-bounce', src: makeStickerDataUri('#E6F4F1', '#0F766E', '👌', 'OK luôn!', '#0F766E') },
        { id: 'cafe', label: 'Cà phê đi!', anim: 'anim-float', src: makeStickerDataUri('#FEF3C7', '#B45309', '☕', 'Cà phê đi!', '#92400E') },
        { id: 'chot_keo', label: 'Chốt kèo!', anim: 'anim-pulse', src: makeStickerDataUri('#FEE2E2', '#DC2626', '🔥', 'Chốt kèo!', '#991B1B') },
        { id: 'cuoi_xiu', label: 'Cười xỉu', anim: 'anim-wiggle', src: makeStickerDataUri('#FEF9C3', '#CA8A04', '🤣', 'Cười xỉu', '#854D0E') },
        { id: 'ua_gi_zo', label: 'Ủa gì zợ?', anim: 'anim-wiggle', src: makeStickerDataUri('#E0F2FE', '#0284C7', '🤔', 'Ủa gì zợ?', '#075985') },
        { id: 'dang_toi', label: 'Đang tới!', anim: 'anim-bounce', src: makeStickerDataUri('#DCFCE7', '#16A34A', '🛵', 'Đang tới!', '#166534') },
        { id: 'yeu_thuong', label: 'Thương nè', anim: 'anim-pulse', src: makeStickerDataUri('#FCE7F3', '#DB2777', '🥰', 'Thương nè', '#9D174D') },
        { id: 'ngu_ngon', label: 'Ngủ ngon', anim: 'anim-float', src: makeStickerDataUri('#E0E7FF', '#4F46E5', '😴', 'Ngủ ngon', '#3730A3') },
        { id: 'quay_len', label: 'Quẩy lên!', anim: 'anim-bounce', src: makeStickerDataUri('#FFEDD5', '#EA580C', '🎉', 'Quẩy lên!', '#9A3412') },
        { id: 'hong_hot', label: 'Đang hóng', anim: 'anim-float', src: makeStickerDataUri('#F3E8FF', '#9333EA', '🍿', 'Đang hóng', '#6B21A8') },
        { id: 'hao_han', label: 'Quá đỉnh!', anim: 'anim-pulse', src: makeStickerDataUri('#CCFBF1', '#0D9488', '😎', 'Quá đỉnh!', '#115E59') },
        { id: 'ga_qua', label: 'Gà quá đi', anim: 'anim-wiggle', src: makeStickerDataUri('#FEE2E2', '#EA580C', '🐣', 'Gà quá đi', '#9A3412') },
      ],
    },
    {
      id: 'mood',
      label: 'Cảm xúc',
      stickers: [
        { id: 'het_tien', label: 'Hết tiền rồi', anim: 'anim-wiggle', src: makeStickerDataUri('#F3F4F6', '#6B7280', '💸', 'Hết tiền rồi', '#374151') },
        { id: 'cuu_be', label: 'Cứu bé!', anim: 'anim-bounce', src: makeStickerDataUri('#FEE2E2', '#EF4444', '🆘', 'Cứu bé!', '#991B1B') },
        { id: 'xiu_ngang', label: 'Xỉu ngang', anim: 'anim-wiggle', src: makeStickerDataUri('#EDE9FE', '#7C3AED', '😵', 'Xỉu ngang', '#5B21B6') },
        { id: 'que_qua', label: 'Quê quá', anim: 'anim-pulse', src: makeStickerDataUri('#FCE7F3', '#E11D48', '😳', 'Quê quá!', '#9F1239') },
        { id: 'toi_cong_chuyen', label: 'Tới chuyện!', anim: 'anim-pulse', src: makeStickerDataUri('#FFEDD5', '#DC2626', '🚨', 'Tới chuyện', '#991B1B') },
        { id: 'tram_cam', label: 'Mệt xỉu', anim: 'anim-float', src: makeStickerDataUri('#E2E8F0', '#475569', '😩', 'Mệt xỉu', '#334155') },
        { id: 'xin_loi', label: 'Xin lỗi mà', anim: 'anim-float', src: makeStickerDataUri('#FEF3C7', '#D97706', '🙏', 'Xin lỗi mà', '#92400E') },
        { id: 'khoc_rong', label: 'Khóc ròng', anim: 'anim-wiggle', src: makeStickerDataUri('#DBEAFE', '#2563EB', '😭', 'Khóc ròng', '#1E40AF') },
      ],
    },
    {
      id: 'hangout',
      label: 'Ăn chơi',
      stickers: [
        { id: 'tra_sua', label: 'Trà sữa đê!', anim: 'anim-bounce', src: makeStickerDataUri('#FEF3C7', '#A16207', '🥤', 'Trà sữa đê!', '#854D0E') },
        { id: 'lam_van_game', label: 'Làm ván game?', anim: 'anim-pulse', src: makeStickerDataUri('#E0E7FF', '#4338CA', '🎮', 'Vào game!', '#312E81') },
        { id: 'di_nhau', label: 'Làm ly nhé', anim: 'anim-bounce', src: makeStickerDataUri('#FEF9C3', '#D97706', '🍻', 'Dô 100%!', '#92400E') },
        { id: 'doi_bung', label: 'Đói bụng quá', anim: 'anim-wiggle', src: makeStickerDataUri('#FFEDD5', '#EA580C', '🍜', 'Đói quá!', '#9A3412') },
        { id: 'ngu_gat', label: 'Buồn ngủ', anim: 'anim-float', src: makeStickerDataUri('#F1F5F9', '#64748B', '🥱', 'Buồn ngủ', '#334155') },
        { id: 'bay_mau', label: 'Bay màu!', anim: 'anim-pulse', src: makeStickerDataUri('#FCE7F3', '#C026D3', '💨', 'Bay màu!', '#86198F') },
        { id: 'ganh_team', label: 'Gánh team!', anim: 'anim-bounce', src: makeStickerDataUri('#DCFCE7', '#15803D', '💪', 'Gánh team!', '#166534') },
        { id: 'chot_don', label: 'Chốt đơn!', anim: 'anim-pulse', src: makeStickerDataUri('#ECFDF5', '#059669', '🛒', 'Chốt đơn!', '#065F46') },
      ],
    },
  ];

  const ALL_STICKERS = PACKS.flatMap((p) => p.stickers);
  const MAP = new Map(ALL_STICKERS.map((s) => [s.id, s]));

  function getStickerById(id) {
    return MAP.get(id) || null;
  }

  function createStickerElement(id, size = 128, customUrl = '', customLabel = '') {
    if (customUrl && customUrl.startsWith('/uploads/')) {
      const img = document.createElement('img');
      img.src = customUrl;
      img.alt = customLabel || 'Sticker tự tạo';
      img.title = customLabel || 'Sticker tự tạo';
      img.className = 'msg-sticker-img is-custom anim-bounce';
      img.style.width = `${size}px`;
      img.style.height = `${size}px`;
      img.draggable = false;
      return img;
    }

    const sticker = getStickerById(id);
    if (!sticker) {
      const fallback = document.createElement('span');
      fallback.textContent = customLabel ? `[Sticker: ${customLabel}]` : `[Sticker: ${id}]`;
      return fallback;
    }
    const img = document.createElement('img');
    img.src = sticker.src;
    img.alt = sticker.label;
    img.title = sticker.label;
    img.className = `msg-sticker-img ${sticker.anim || ''}`;
    img.style.width = `${size}px`;
    img.style.height = `${size}px`;
    img.draggable = false;
    return img;
  }

  window.TUHOP_STICKER_PACKS = PACKS;
  window.TUHOP_STICKERS = ALL_STICKERS;
  window.getStickerById = getStickerById;
  window.createStickerElement = createStickerElement;
})();
