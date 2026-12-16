(function () {
  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  const isDark = document.documentElement.dataset.theme === 'dark';

  if (window.lucide) {
    window.lucide.createIcons();
  }

  // Mobile menu toggle
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileMenu = document.getElementById('mobileMenu');
  if (mobileMenuBtn && mobileMenu) {
    mobileMenuBtn.addEventListener('click', () => {
      const hidden = mobileMenu.classList.toggle('hidden');
      mobileMenuBtn.setAttribute('aria-expanded', String(!hidden));
    });
    document.querySelectorAll('.mobile-nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Toast helper
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
  }

  // Shared LINE Deep Link + Clipboard Dual-Fallback Helper (iOS/Android native scheme + desktop web)
  const LINE_WEB_BASE = 'https://line.me/R/oaMessage/%40tgg6256b/';
  const LINE_NATIVE_BASE = 'line://oaMessage/%40tgg6256b/';
  const LINE_COPY_HINT_TEXT = isEn
    ? 'Message copied! If the LINE input box is empty after opening, simply tap and Paste to send.'
    : '已自動複製訂單訊息，開啟 LINE 後若未自動帶入，請在輸入框長按「貼上」即可送出。';

  function isMobileDevice() {
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  }

  function buildLineWebUrl(message) {
    return `${LINE_WEB_BASE}?${encodeURIComponent(message)}`;
  }

  function buildLineNativeUrl(message) {
    return `${LINE_NATIVE_BASE}?${encodeURIComponent(message)}`;
  }

  function copyMessageToClipboard(message) {
    if (!message) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(message).catch(() => {
        fallbackCopyText(message);
      });
    } else {
      fallbackCopyText(message);
    }
  }

  function fallbackCopyText(message) {
    try {
      const ta = document.createElement('textarea');
      ta.value = message;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {
      // ignore
    }
  }

  function handleLineButtonClick(event, message, hintEl) {
    const text = String(message || '').trim();
    if (!text) return;
    copyMessageToClipboard(text);
    if (hintEl) {
      hintEl.textContent = LINE_COPY_HINT_TEXT;
      hintEl.classList.remove('hidden');
    }
    showToast(isEn ? 'Message copied — opening LINE' : '已自動複製訊息，正在開啟 LINE');

    if (isMobileDevice()) {
      event.preventDefault();
      const webUrl = buildLineWebUrl(text);
      const nativeUrl = buildLineNativeUrl(text);
      let cancelled = false;
      const cleanup = () => {
        cancelled = true;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pagehide', cleanup);
      };
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') cleanup();
      };
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pagehide', cleanup);
      const timer = setTimeout(() => {
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pagehide', cleanup);
        if (!cancelled && document.visibilityState !== 'hidden') {
          window.location.href = webUrl;
        }
      }, 1200);
      window.location.href = nativeUrl;
    }
  }

  window.TSFLineHelper = {
    isMobileDevice,
    buildLineWebUrl,
    buildLineNativeUrl,
    copyMessageToClipboard,
    handleLineButtonClick,
    hintText: LINE_COPY_HINT_TEXT,
  };

  // LINE Direct Inquiry Modal
  const lineModal = document.getElementById('lineModal');
  const inqRoom = document.getElementById('inqRoom');
  const inqCheckin = document.getElementById('inqCheckin');
  const inqCheckout = document.getElementById('inqCheckout');
  const inqPreview = document.getElementById('inqPreview');
  const openLineLink = document.getElementById('openLineLink');
  const copyInqBtn = document.getElementById('copyInqBtn');
  const closeLineModalBtn = document.getElementById('closeLineModalBtn');
  const guestBtns = Array.from(document.querySelectorAll('.guest-btn'));

  let guests = 2;

  function taipeiTomorrowDates() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    const base = new Date(Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day)));
    const fmt = (delta) => {
      const dt = new Date(base.getTime() + delta * 86400000);
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    };
    return { tomorrow: fmt(1), dayAfter: fmt(2) };
  }

  function setDefaultDates() {
    if (!inqCheckin || !inqCheckout) return;
    const { tomorrow, dayAfter } = taipeiTomorrowDates();
    const heroCi = document.getElementById('searchCheckin');
    const heroCo = document.getElementById('searchCheckout');
    if (heroCi && heroCi.value) {
      inqCheckin.value = heroCi.value;
    } else if (!inqCheckin.value) {
      inqCheckin.value = tomorrow;
    }
    if (heroCo && heroCo.value) {
      inqCheckout.value = heroCo.value;
    } else if (!inqCheckout.value) {
      inqCheckout.value = dayAfter;
    }
  }

  function renderGuestButtons() {
    guestBtns.forEach((btn) => {
      const val = Number(btn.dataset.guests);
      const active = val === guests;
      if (isDark) {
        btn.className = active
          ? 'guest-btn py-2 rounded-xl border border-[#EFECE6] bg-[#EFECE6] text-[#1B1B1B] text-sm font-medium transition-colors'
          : 'guest-btn py-2 rounded-xl border border-[rgba(239,236,230,0.18)] bg-[#242422] text-[#EFECE6] hover:bg-[#2E2E2B] text-sm font-medium transition-colors';
      } else {
        btn.className = active
          ? 'guest-btn py-2 rounded-xl border border-charcoal bg-charcoal text-warmwhite text-sm font-medium transition-colors'
          : 'guest-btn py-2 rounded-xl border border-concrete bg-white text-charcoal hover:bg-stonecard text-sm font-medium transition-colors';
      }
    });
  }

  const INQ_ROOM_TO_CODE = { twin: 'R1', deluxe: 'R2', double: 'R3' };
  const inqPriceCache = {};

  function lookupModalRoomPrice(roomKey, ci, co) {
    const code = INQ_ROOM_TO_CODE[roomKey];
    if (!code || !ci || !co) return null;
    const avail = window.__tsfLatestAvailability;
    const source = (avail && avail.check_in === ci && avail.check_out === co && Array.isArray(avail.rooms))
      ? avail
      : inqPriceCache[`${ci}|${co}`];
    if (!source || !Array.isArray(source.rooms)) return null;
    const matched = source.rooms.find((r) => r.room_code === code);
    if (!matched || matched.total_price_twd === null || matched.total_price_twd === undefined) return null;
    const num = Number(matched.total_price_twd);
    return Number.isNaN(num) || num <= 0 ? null : num;
  }

  function prefetchModalPrices(ci, co) {
    if (!ci || !co || co <= ci) return;
    const cacheKey = `${ci}|${co}`;
    const avail = window.__tsfLatestAvailability;
    if ((avail && avail.check_in === ci && avail.check_out === co) || inqPriceCache[cacheKey]) return;
    const apiMeta = document.querySelector('meta[name="pms-api-base"]');
    const apiBase = ((apiMeta && apiMeta.content) || window.PMS_API_BASE || '').trim().replace(/\/+$/, '');
    const qs = new URLSearchParams({ check_in: ci, check_out: co });
    fetch(`${apiBase}/api/public/availability?${qs.toString()}`, { headers: { Accept: 'application/json' } })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data) => {
        if (data && data.status === 'ok' && Array.isArray(data.rooms)) {
          inqPriceCache[cacheKey] = data;
          updateInquiryPreview();
        }
      })
      .catch(() => {
        // ignore network errors in modal price prefetch
      });
  }

  function updateInquiryPreview() {
    if (!inqPreview || !openLineLink) return;
    const { tomorrow, dayAfter } = taipeiTomorrowDates();
    const rawRoomVal = inqRoom ? inqRoom.value : 'any';
    const ci = (inqCheckin && inqCheckin.value) ? inqCheckin.value : tomorrow;
    const co = (inqCheckout && inqCheckout.value) ? inqCheckout.value : dayAfter;
    let roomLabel = (!inqRoom || rawRoomVal === 'any')
      ? (isEn ? 'Not specified' : '尚未指定')
      : inqRoom.options[inqRoom.selectedIndex].text;
    if (rawRoomVal !== 'any') {
      const roomPrice = lookupModalRoomPrice(rawRoomVal, ci, co);
      if (roomPrice !== null) {
        roomLabel = `${roomLabel} (NT$ ${roomPrice.toLocaleString('en-US')})`;
      } else {
        prefetchModalPrices(ci, co);
      }
    }
    const guestCount = guests || 2;

    const msg = isEn
      ? `Hello The Second Floor, inquiring from the official website:\n・Preferred Room: ${roomLabel}\n・Check-in / Check-out: ${ci} ～ ${co}\n・Guests: ${guestCount}`
      : `您好，從貳樓居官網詢問：\n・偏好房型：${roomLabel}\n・入住／退房：${ci} ～ ${co}\n・入住人數：${guestCount} 位`;

    inqPreview.value = msg;
    openLineLink.href = buildLineWebUrl(msg);
    openLineLink.dataset.lineMessage = msg;
  }

  if (openLineLink) {
    const modalHintEl = document.getElementById('openLineCopyHint');
    openLineLink.addEventListener('click', (e) => {
      const msg = openLineLink.dataset.lineMessage || (inqPreview && inqPreview.value) || '';
      handleLineButtonClick(e, msg, modalHintEl);
    });
  }

  function openModal(presetRoom) {
    if (!lineModal) return;
    setDefaultDates();
    if (inqRoom) {
      if (presetRoom && presetRoom !== 'any') {
        inqRoom.value = presetRoom;
      } else if (window.__tsfSelectedRoomPreset) {
        inqRoom.value = window.__tsfSelectedRoomPreset;
      } else {
        inqRoom.value = 'any';
      }
    }
    renderGuestButtons();
    updateInquiryPreview();
    lineModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    if (!lineModal) return;
    lineModal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  document.querySelectorAll('[data-open-line]').forEach((el) => {
    el.addEventListener('click', () => openModal(el.dataset.room || 'any'));
  });

  if (closeLineModalBtn) closeLineModalBtn.addEventListener('click', closeModal);
  if (lineModal) {
    lineModal.addEventListener('click', (e) => {
      if (e.target === lineModal) closeModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  guestBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      guests = Number(btn.dataset.guests);
      renderGuestButtons();
      updateInquiryPreview();
    });
  });

  [inqRoom, inqCheckin, inqCheckout].forEach((el) => {
    if (el) el.addEventListener('change', updateInquiryPreview);
  });

  if (copyInqBtn) {
    copyInqBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(inqPreview.value);
        showToast(isEn ? 'Copied to clipboard' : '已複製到剪貼簿');
      } catch {
        inqPreview.select();
        document.execCommand('copy');
        showToast(isEn ? 'Copied to clipboard' : '已複製到剪貼簿');
      }
    });
  }
})();
