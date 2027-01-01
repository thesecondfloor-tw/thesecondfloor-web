(function () {
  'use strict';

  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  const isDark = document.documentElement.dataset.theme === 'dark';
  const apiMeta = document.querySelector('meta[name="pms-api-base"]');
  const API_BASE = ((apiMeta && apiMeta.content) || window.PMS_API_BASE || '').trim().replace(/\/+$/, '');
  const guestMeta = document.querySelector('meta[name="pms-guest-base"]');
  const GUEST_BASE = ((guestMeta && guestMeta.content) || 'https://checkin.secondfloorstay.com').trim().replace(/\/+$/, '');
  const DEFAULT_ORDER_LOOKUP_URL = `${GUEST_BASE}/order/lookup?lang=${isEn ? 'en' : 'zh'}`;
  const LINE_ID = '@tgg6256b';
  const LINE_URL = 'https://line.me/R/oaMessage/%40tgg6256b/';
  const STORAGE_DRAFT_KEY = 'tsf_booking_draft_v1';
  const STORAGE_BOOKING_PREFIX = 'tsf_booking_result_v1_';
  const STORAGE_PENDING_KEY = 'tsf_pending_booking';

  function buildLineDeepLink(message) {
    if (window.TSFLineHelper) return window.TSFLineHelper.buildLineWebUrl(message);
    return `${LINE_URL}?${encodeURIComponent(message)}`;
  }

  function triggerLineAction(event, message, hintEl) {
    if (window.TSFLineHelper) {
      window.TSFLineHelper.handleLineButtonClick(event, message, hintEl);
      return;
    }
    copyText(message, isEn ? 'Message copied' : '已自動複製訊息');
  }

  const FINALIZED_BOOKING_STATUSES = new Set([
    'PAID',
    'CONFIRMED',
    'CHECKED_OUT',
    'CANCELLED',
    'CANCELED',
    'EXPIRED',
    'NO_SHOW',
  ]);

  function isBookingFinalized(status) {
    return FINALIZED_BOOKING_STATUSES.has(String(status || '').trim().toUpperCase());
  }

  function isHoldExpired(isoStr) {
    if (!isoStr) return false;
    const expMs = Date.parse(isoStr);
    return !Number.isNaN(expMs) && Date.now() > expMs;
  }

  function clearPendingBooking() {
    try {
      localStorage.removeItem(STORAGE_PENDING_KEY);
    } catch {
      // ignore storage errors
    }
  }

  function readPendingBooking() {
    try {
      const raw = localStorage.getItem(STORAGE_PENDING_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.code) {
        clearPendingBooking();
        return null;
      }
      if (isHoldExpired(parsed.expires_at)) {
        clearPendingBooking();
        return null;
      }
      return parsed;
    } catch {
      clearPendingBooking();
      return null;
    }
  }

  function savePendingBooking(data) {
    if (!data || !data.booking_code) return;
    if (isBookingFinalized(data.status) || isHoldExpired(data.hold_expires_at)) {
      clearPendingBooking();
      return;
    }
    const record = {
      code: String(data.booking_code),
      checkin: String(data.check_in || ''),
      checkout: String(data.check_out || ''),
      amount: String(data.total_amount_twd ?? ''),
      expires_at: String(data.hold_expires_at || ''),
    };
    try {
      localStorage.setItem(STORAGE_PENDING_KEY, JSON.stringify(record));
    } catch {
      // ignore storage quota errors
    }
  }

  const ROOM_META = {
    R1: {
      zh: '豪華陽台雙人雙床房',
      en: 'Twin Room with Balcony',
      extraBedAllowed: true,
    },
    R2: {
      zh: '豪華陽台雙人大床房',
      en: 'Deluxe Double Room with Balcony',
      extraBedAllowed: true,
    },
    R3: {
      zh: '豪華雙人大床房',
      en: 'Double Room with Private Bathroom',
      extraBedAllowed: false,
    },
  };

  function taipeiTodayStr() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    return `${map.year}-${map.month}-${map.day}`;
  }

  function addDays(isoDate, delta) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  function formatTwd(amount) {
    if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
    return `NT$ ${Number(amount).toLocaleString('en-US')}`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg || (isEn ? 'Copied' : '已複製'));
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(successMsg || (isEn ? 'Copied' : '已複製'));
    }
  }

  function apiUrl(path) {
    return `${API_BASE}${path}`;
  }

  // =========================================================================
  // 0. Pending Booking Top Banner (Homepage & Checkout/Booking Pages)
  // =========================================================================
  function initPendingBookingBanner() {
    if (document.getElementById('bookingPayRoot')) return;
    const pending = readPendingBooking();
    if (!pending) return;

    const headerEl = document.querySelector('header');
    if (!headerEl || !headerEl.parentNode) return;

    const banner = document.createElement('div');
    banner.id = 'tsfPendingBookingBanner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', isEn ? 'Pending booking reminder' : '未付款訂房提醒');
    banner.className = isDark
      ? 'bg-amber-950/90 border-b border-amber-700/60 text-amber-100'
      : 'bg-amber-50 border-b border-amber-300 text-amber-950';

    const inner = document.createElement('div');
    inner.className = 'max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm';

    const msgEl = document.createElement('p');
    msgEl.className = 'leading-relaxed';
    msgEl.textContent = isEn
      ? `You have a held booking (Check-in: ${pending.checkin}, Code: ${pending.code}). Please complete payment and report your payment digits before the hold expires.`
      : `您有一筆保留中的訂房（入住日：${pending.checkin}，編號：${pending.code}），請於保留期限內完成付款與後五碼回報。`;

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-2 shrink-0';

    const payLink = document.createElement('a');
    const payPath = isEn ? '/en/booking/pay/' : '/booking/pay/';
    payLink.href = `${payPath}?code=${encodeURIComponent(pending.code)}`;
    payLink.className = isDark
      ? 'inline-flex items-center px-3.5 py-1.5 rounded-full bg-amber-300 hover:bg-amber-200 text-amber-950 text-xs font-semibold transition-colors'
      : 'inline-flex items-center px-3.5 py-1.5 rounded-full bg-charcoal hover:bg-oak text-warmwhite text-xs font-semibold transition-colors';
    payLink.textContent = isEn ? 'Proceed to Payment →' : '前往付款 / 回報後五碼 →';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', isEn ? 'Dismiss reminder' : '關閉提醒');
    closeBtn.className = isDark
      ? 'p-1.5 rounded-lg text-amber-200 hover:bg-amber-900/80 transition-colors leading-none text-base font-semibold'
      : 'p-1.5 rounded-lg text-amber-900 hover:bg-amber-200/70 transition-colors leading-none text-base font-semibold';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      clearPendingBooking();
      banner.remove();
    });

    actions.appendChild(payLink);
    actions.appendChild(closeBtn);
    inner.appendChild(msgEl);
    inner.appendChild(actions);
    banner.appendChild(inner);
    headerEl.insertAdjacentElement('afterend', banner);

    // Background lightweight status verification so finalized/expired/missing orders auto-clear.
    fetch(apiUrl(`/api/public/bookings/${encodeURIComponent(pending.code)}`), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
      .then((resp) => {
        if (resp.status === 404 || resp.status === 410) {
          clearPendingBooking();
          banner.remove();
          return null;
        }
        return resp.ok ? resp.json() : null;
      })
      .then((live) => {
        if (!live) return;
        if (isBookingFinalized(live.status) || isHoldExpired(live.hold_expires_at)) {
          clearPendingBooking();
          banner.remove();
        }
      })
      .catch(() => {
        // Keep banner if offline/unreachable; expiry check still guards locally.
      });
  }

  initPendingBookingBanner();

  // =========================================================================
  // 1. Homepage: Availability Search + Multi-Room Selection
  // =========================================================================
  const searchForm = document.getElementById('heroSearchForm');
  if (searchForm) {
    const ciInput = document.getElementById('searchCheckin');
    const coInput = document.getElementById('searchCheckout');
    const searchBtn = document.getElementById('searchSubmitBtn');
    const noticeBox = document.getElementById('heroSearchNotice');
    const roomsNoticeBox = document.getElementById('roomsSearchNotice');
    const roomsBanner = document.getElementById('roomsAvailabilityBanner');
    const summaryBar = document.getElementById('selectionSummaryBar');
    const summaryRoomsEl = document.getElementById('selectionSummaryRooms');
    const summaryTotalEl = document.getElementById('selectionSummaryTotal');
    const proceedBtn = document.getElementById('proceedCheckoutBtn');

    const todayStr = taipeiTodayStr();
    const minCheckIn = addDays(todayStr, 1);
    const defaultCheckOut = addDays(todayStr, 2);

    if (ciInput && !ciInput.value) ciInput.value = minCheckIn;
    if (coInput && !coInput.value) coInput.value = defaultCheckOut;

    if (ciInput && coInput) {
      ciInput.addEventListener('change', () => {
        if (ciInput.value && (!coInput.value || coInput.value <= ciInput.value)) {
          coInput.value = addDays(ciInput.value, 1);
        }
      });
    }

    document.querySelectorAll('[data-scroll-search]').forEach((btn) => {
      btn.addEventListener('click', () => {
        searchForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (ciInput) setTimeout(() => ciInput.focus(), 350);
      });
    });

    let latestAvailability = null;
    const selectedRooms = new Set();

    function renderNoticeInto(targetEl, message, showLineBtn) {
      if (!targetEl) return;
      targetEl.textContent = '';
      targetEl.classList.remove('hidden');

      const wrap = document.createElement('div');
      wrap.className = 'flex flex-col sm:flex-row sm:items-center justify-between gap-3';

      const textP = document.createElement('p');
      textP.className = 'text-xs sm:text-sm leading-relaxed';
      textP.textContent = message;
      wrap.appendChild(textP);

      if (showLineBtn) {
        const lineA = document.createElement('a');
        const ciVal = (ciInput && ciInput.value) || minCheckIn;
        const coVal = (coInput && coInput.value) || defaultCheckOut;
        const selectedNames = Array.from(selectedRooms)
          .map((c) => (ROOM_META[c] ? (isEn ? ROOM_META[c].en : ROOM_META[c].zh) : ''))
          .filter(Boolean)
          .join('、');
        const roomText = selectedNames || (isEn ? 'Not specified' : '尚未指定');
        const msg = isEn
          ? `Hello The Second Floor, inquiring from the official website:\n・Preferred Room: ${roomText}\n・Check-in / Check-out: ${ciVal} ～ ${coVal}\n・Guests: 2`
          : `您好，從貳樓居官網詢問：\n・偏好房型：${roomText}\n・入住／退房：${ciVal} ～ ${coVal}\n・入住人數：2 位`;
        lineA.href = buildLineDeepLink(msg);
        lineA.dataset.lineMessage = msg;
        lineA.target = '_blank';
        lineA.rel = 'noopener noreferrer';
        lineA.className =
          'shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-linegreen hover:bg-linegreenhover text-white text-xs font-semibold transition-colors';
        lineA.textContent = isEn ? `Message LINE ${LINE_ID}` : `聯繫官方 LINE ${LINE_ID}`;
        lineA.addEventListener('click', (ev) => triggerLineAction(ev, lineA.dataset.lineMessage || msg, null));
        wrap.appendChild(lineA);
      }
      targetEl.appendChild(wrap);
    }

    function showNotice(kind, message, showLineBtn) {
      renderNoticeInto(noticeBox, message, showLineBtn);
      renderNoticeInto(roomsNoticeBox, message, showLineBtn);
    }

    function hideNotice() {
      [noticeBox, roomsNoticeBox].forEach((el) => {
        if (el) {
          el.classList.add('hidden');
          el.textContent = '';
        }
      });
    }

    function updateSummaryBar() {
      if (!summaryBar || !latestAvailability) return;
      const picked = latestAvailability.rooms.filter((r) => selectedRooms.has(r.room_code));
      if (picked.length === 0) {
        summaryBar.classList.add('hidden');
        return;
      }
      const total = picked.reduce((acc, r) => acc + (Number(r.total_price_twd) || 0), 0);
      const names = picked.map((r) => (isEn ? r.name_en : r.name_zh)).join(' + ');
      if (summaryRoomsEl) {
        summaryRoomsEl.textContent = isEn
          ? `${picked.length} room(s) · ${latestAvailability.check_in} → ${latestAvailability.check_out} (${latestAvailability.nights}N): ${names}`
          : `已選 ${picked.length} 間房・${latestAvailability.check_in} ～ ${latestAvailability.check_out}（${latestAvailability.nights} 晚）：${names}`;
      }
      if (summaryTotalEl) {
        summaryTotalEl.textContent = formatTwd(total);
      }
      summaryBar.classList.remove('hidden');
    }

    function renderRoomStates() {
      if (!latestAvailability) return;
      const byCode = {};
      latestAvailability.rooms.forEach((r) => { byCode[r.room_code] = r; });

      document.querySelectorAll('[data-room-card]').forEach((card) => {
        const code = card.dataset.roomCard;
        const info = byCode[code];
        const statusEl = card.querySelector('[data-room-status]');
        const priceEl = card.querySelector('[data-room-price]');
        const extraBedEl = card.querySelector('[data-room-extrabed]');
        const btn = card.querySelector('[data-select-room]');
        if (!info || !btn) return;

        if (extraBedEl) {
          extraBedEl.textContent = info.extra_bed_allowed
            ? (isEn ? '1–2 Guests · +1 Extra Bed' : '標準 1–2 人・可加 1 床')
            : (isEn ? '1–2 Guests Only' : '限住 1–2 人');
        }

        const isSelected = selectedRooms.has(code);
        if (priceEl) {
          priceEl.classList.remove('hidden');
          priceEl.textContent = info.total_price_twd !== null
            ? (isEn
                ? `${formatTwd(info.total_price_twd)} / ${info.nights} night(s)`
                : `${formatTwd(info.total_price_twd)}（共 ${info.nights} 晚）`)
            : (isEn ? 'Rate via LINE' : '房價請洽 LINE');
        }

        if (statusEl) {
          statusEl.classList.remove('hidden');
          if (info.available) {
            statusEl.textContent = isEn ? 'Available' : '可預訂';
            statusEl.className = isDark
              ? 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-950/70 text-emerald-300 border border-emerald-700/50'
              : 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200';
          } else {
            statusEl.textContent = isEn ? 'Booked' : '已訂滿';
            statusEl.className = isDark
              ? 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-800 text-zinc-400 border border-zinc-700'
              : 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stonecard text-muted border border-concrete';
          }
        }

        if (!info.available || info.total_price_twd === null) {
          selectedRooms.delete(code);
          btn.disabled = true;
          btn.textContent = !info.available
            ? (isEn ? 'Unavailable for Selected Dates' : '此日期已訂滿')
            : (isEn ? 'Inquire via LINE' : '請洽 LINE 確認房價');
          btn.className = isDark
            ? 'w-full py-2.5 px-4 rounded-xl border border-subtle bg-secondary text-muted text-xs font-medium cursor-not-allowed opacity-60'
            : 'w-full py-2.5 px-4 rounded-xl border border-concrete bg-stonecard text-muted text-xs font-medium cursor-not-allowed opacity-60';
          card.classList.remove('ring-2', 'ring-charcoal', 'ring-primary');
        } else {
          btn.disabled = false;
          if (isSelected) {
            btn.textContent = isEn ? 'Selected ✓ (Click to Remove)' : '已勾選此房型 ✓（點擊取消）';
            btn.className = isDark
              ? 'w-full py-2.5 px-4 rounded-xl border border-primary bg-primary text-bgbase text-xs font-semibold transition-colors'
              : 'w-full py-2.5 px-4 rounded-xl border border-charcoal bg-charcoal text-warmwhite text-xs font-semibold transition-colors';
            card.classList.add('ring-2', isDark ? 'ring-primary' : 'ring-charcoal');
          } else {
            btn.textContent = isEn ? 'Select This Room' : '勾選此房型';
            btn.className = isDark
              ? 'w-full py-2.5 px-4 rounded-xl border border-subtle bg-bgbase hover:bg-primary hover:text-bgbase text-primary text-xs font-medium transition-colors'
              : 'w-full py-2.5 px-4 rounded-xl border border-concrete bg-warmwhite hover:bg-charcoal hover:text-warmwhite text-charcoal text-xs font-medium transition-colors';
            card.classList.remove('ring-2', 'ring-charcoal', 'ring-primary');
          }
        }
      });
      updateSummaryBar();
      const presetMap = { R1: 'twin', R2: 'deluxe', R3: 'double' };
      const pickedArr = Array.from(selectedRooms);
      window.__tsfSelectedRoomPreset = pickedArr.length === 1 ? (presetMap[pickedArr[0]] || 'any') : 'any';
    }

    async function runAvailabilitySearch(options) {
      const opts = options || {};
      const scrollToRooms = opts.scrollToRooms !== false;
      const autoSelectRoom = opts.autoSelectRoom || null;
      const triggerBtn = opts.triggerBtn || null;
      hideNotice();

      const ci = (ciInput && ciInput.value) || '';
      const co = (coInput && coInput.value) || '';
      if (!ci || !co || co <= ci) {
        showNotice(
          'error',
          isEn ? 'Please choose a valid check-in and check-out date.' : '請選擇有效的入住與退房日期（退房日需晚於入住日）。',
          false
        );
        return;
      }

      if (ci < minCheckIn) {
        showNotice(
          'line',
          isEn
            ? `For same-day check-in or immediate availability, please message our official LINE ${LINE_ID}.`
            : `當日入住或即時房況確認，請直接聯繫官方 LINE ${LINE_ID} 由管家為您協助。`,
          true
        );
        return;
      }

      if (searchBtn) {
        searchBtn.disabled = true;
        searchBtn.dataset.origText = searchBtn.dataset.origText || searchBtn.textContent;
        searchBtn.textContent = isEn ? 'Checking...' : '查詢中...';
      }
      if (triggerBtn) {
        triggerBtn.disabled = true;
        triggerBtn.dataset.origText = triggerBtn.dataset.origText || triggerBtn.textContent;
        triggerBtn.textContent = isEn ? 'Checking...' : '查詢中...';
      }

      try {
        const qs = new URLSearchParams({ check_in: ci, check_out: co });
        const resp = await fetch(apiUrl(`/api/public/availability?${qs.toString()}`), {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('application/json')) {
          throw new Error('non_json_response');
        }
        const data = await resp.json();

        if (!resp.ok) {
          const detail = typeof data.detail === 'string' ? data.detail : (isEn ? 'Unable to load availability.' : '無法查詢空房，請稍後再試。');
          showNotice('error', detail, true);
          return;
        }

        if (data.status === 'same_day_line_required') {
          showNotice('line', isEn ? data.message_en : data.message_zh, true);
          return;
        }

        latestAvailability = data;
        window.__tsfLatestAvailability = data;
        selectedRooms.clear();

        if (autoSelectRoom && Array.isArray(data.rooms)) {
          const matched = data.rooms.find((r) => r.room_code === autoSelectRoom && r.available && r.total_price_twd !== null);
          if (matched) selectedRooms.add(autoSelectRoom);
        }

        if (roomsBanner) {
          roomsBanner.classList.remove('hidden');
          roomsBanner.textContent = isEn
            ? `Showing live direct rates for ${data.check_in} → ${data.check_out} (${data.nights} night(s)) · ${data.available_count} of 3 rooms available`
            : `即時直訂房況：${data.check_in} ～ ${data.check_out}（共 ${data.nights} 晚）｜目前可訂 ${data.available_count} / 3 間`;
        }

        renderRoomStates();
        if (scrollToRooms) {
          const roomsSection = document.getElementById('rooms');
          if (roomsSection) {
            roomsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      } catch {
        showNotice(
          'error',
          isEn
            ? `Live availability service is temporarily unreachable. Please message our official LINE ${LINE_ID} for instant confirmation.`
            : `即時訂房 API 暫時無法連線，請直接聯繫官方 LINE ${LINE_ID} 由管家為您即時確認空房。`,
          true
        );
      } finally {
        if (searchBtn) {
          searchBtn.disabled = false;
          if (searchBtn.dataset.origText) searchBtn.textContent = searchBtn.dataset.origText;
        }
        if (triggerBtn && !latestAvailability) {
          triggerBtn.disabled = false;
          if (triggerBtn.dataset.origText) triggerBtn.textContent = triggerBtn.dataset.origText;
        }
      }
    }

    document.querySelectorAll('[data-select-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.selectRoom;
        if (!latestAvailability) {
          runAvailabilitySearch({ scrollToRooms: false, autoSelectRoom: code, triggerBtn: btn });
          return;
        }
        if (selectedRooms.has(code)) {
          selectedRooms.delete(code);
        } else {
          selectedRooms.add(code);
        }
        renderRoomStates();
      });
    });

    if (proceedBtn) {
      proceedBtn.addEventListener('click', () => {
        if (!latestAvailability || selectedRooms.size === 0) return;
        const pickedRooms = latestAvailability.rooms.filter((r) => selectedRooms.has(r.room_code));
        const draft = {
          check_in: latestAvailability.check_in,
          check_out: latestAvailability.check_out,
          nights: latestAvailability.nights,
          rooms: pickedRooms,
          lang: isEn ? 'en' : 'zh',
        };
        try {
          sessionStorage.setItem(STORAGE_DRAFT_KEY, JSON.stringify(draft));
        } catch {
          // Ignore storage quota errors; query params carry essentials too.
        }
        const params = new URLSearchParams({
          check_in: draft.check_in,
          check_out: draft.check_out,
          rooms: pickedRooms.map((r) => r.room_code).join(','),
        });
        const target = isEn ? `/en/checkout/?${params.toString()}` : `/checkout/?${params.toString()}`;
        window.location.href = target;
      });
    }

    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runAvailabilitySearch({ scrollToRooms: true });
    });
  }

  // =========================================================================
  // 2. Checkout Page (/checkout/ & /en/checkout/)
  // =========================================================================
  const checkoutForm = document.getElementById('checkoutForm');
  if (checkoutForm) {
    const params = new URLSearchParams(window.location.search);
    let draft = null;
    try {
      const raw = sessionStorage.getItem(STORAGE_DRAFT_KEY);
      if (raw) draft = JSON.parse(raw);
    } catch {
      draft = null;
    }

    const checkIn = params.get('check_in') || (draft && draft.check_in) || '';
    const checkOut = params.get('check_out') || (draft && draft.check_out) || '';
    const roomCodesParam = params.get('rooms') || '';
    let roomCodes = roomCodesParam
      ? roomCodesParam.split(',').map((s) => s.trim().toUpperCase()).filter((c) => ROOM_META[c])
      : ((draft && Array.isArray(draft.rooms)) ? draft.rooms.map((r) => r.room_code) : []);
    roomCodes = Array.from(new Set(roomCodes));

    const summaryList = document.getElementById('checkoutRoomList');
    const summaryDates = document.getElementById('checkoutDates');
    const summaryTotal = document.getElementById('checkoutTotal');
    const extraBedSection = document.getElementById('extraBedSection');
    const extraBedCheckbox = document.getElementById('extraBedRequested');
    const termsCheckbox = document.getElementById('termsAccepted');
    const errorBox = document.getElementById('checkoutError');
    const submitBtn = document.getElementById('checkoutSubmitBtn');
    const checkoutLineBtn = document.getElementById('checkoutLineBtn');
    const checkoutLineHint = document.getElementById('checkoutLineCopyHint');
    const guestNameInput = document.getElementById('guestName');
    const guestPhoneInput = document.getElementById('guestPhone');
    let checkoutRoomsData = (draft && draft.check_in === checkIn && draft.check_out === checkOut && Array.isArray(draft.rooms))
      ? draft.rooms
      : null;

    function updateCheckoutLineLink() {
      if (!checkoutLineBtn) return;
      const roomItems = (Array.isArray(checkoutRoomsData) && checkoutRoomsData.length > 0)
        ? checkoutRoomsData
        : roomCodes.map((c) => ({
            room_code: c,
            name_zh: ROOM_META[c] ? ROOM_META[c].zh : '',
            name_en: ROOM_META[c] ? ROOM_META[c].en : '',
            total_price_twd: null,
          }));
      const formattedRooms = roomItems
        .map((r) => {
          const name = isEn ? r.name_en : r.name_zh;
          if (!name) return '';
          if (r.total_price_twd !== null && r.total_price_twd !== undefined && !Number.isNaN(Number(r.total_price_twd)) && Number(r.total_price_twd) > 0) {
            return `${name} (NT$ ${Number(r.total_price_twd).toLocaleString('en-US')})`;
          }
          return name;
        })
        .filter(Boolean);
      const roomText = formattedRooms.join(isEn ? ', ' : '、');
      const totalAmount = roomItems.reduce((acc, r) => acc + (Number(r.total_price_twd) || 0), 0);
      const gName = (guestNameInput && guestNameInput.value || '').trim();
      const gPhone = (guestPhoneInput && guestPhoneInput.value || '').trim();
      const lines = isEn
        ? [
            'Hello The Second Floor, inquiring from the booking page:',
            `・Preferred Room: ${roomText || 'Not specified'}`,
            `・Check-in / Check-out: ${checkIn || 'TBD'} ～ ${checkOut || 'TBD'}`,
            '・Guests: 2',
          ]
        : [
            '您好，從貳樓居官網預訂頁詢問：',
            `・偏好房型：${roomText || '尚未指定'}`,
            `・入住／退房：${checkIn || '尚未選擇'} ～ ${checkOut || '尚未選擇'}`,
            '・入住人數：2 位',
          ];
      if (totalAmount > 0) {
        lines.push(
          isEn
            ? `・Estimated Total: NT$ ${totalAmount.toLocaleString('en-US')}`
            : `・預估總金額：NT$ ${totalAmount.toLocaleString('en-US')}`
        );
      }
      if (gName) lines.push(isEn ? `・Contact Name: ${gName}` : `・聯絡姓名：${gName}`);
      if (gPhone) lines.push(isEn ? `・Contact Phone: ${gPhone}` : `・聯絡電話：${gPhone}`);
      const msg = lines.join('\n');
      checkoutLineBtn.href = buildLineDeepLink(msg);
      checkoutLineBtn.dataset.lineMessage = msg;
    }

    updateCheckoutLineLink();
    if (guestNameInput) guestNameInput.addEventListener('input', updateCheckoutLineLink);
    if (guestPhoneInput) guestPhoneInput.addEventListener('input', updateCheckoutLineLink);
    if (checkoutLineBtn) {
      checkoutLineBtn.addEventListener('click', (ev) => {
        updateCheckoutLineLink();
        triggerLineAction(ev, checkoutLineBtn.dataset.lineMessage || '', checkoutLineHint);
      });
    }

    function setCheckoutError(msg) {
      if (!errorBox) return;
      if (!msg) {
        errorBox.classList.add('hidden');
        errorBox.textContent = '';
        return;
      }
      errorBox.textContent = msg;
      errorBox.classList.remove('hidden');
    }

    async function loadCheckoutSummary() {
      if (!checkIn || !checkOut || roomCodes.length === 0) {
        setCheckoutError(
          isEn
            ? 'No rooms selected. Please return to the homepage to search availability.'
            : '尚未選擇房型與日期，請返回首頁查詢空房並勾選房型。'
        );
        if (submitBtn) submitBtn.disabled = true;
        return;
      }

      // Show extra bed option ONLY when R1 or R2 is included.
      const hasExtraBedEligible = roomCodes.some((c) => ROOM_META[c] && ROOM_META[c].extraBedAllowed);
      if (extraBedSection) {
        if (hasExtraBedEligible) {
          extraBedSection.classList.remove('hidden');
        } else {
          extraBedSection.classList.add('hidden');
          if (extraBedCheckbox) extraBedCheckbox.checked = false;
        }
      }

      let roomsData = (draft && draft.check_in === checkIn && draft.check_out === checkOut && Array.isArray(draft.rooms))
        ? draft.rooms
        : null;

      try {
        const qs = new URLSearchParams({ check_in: checkIn, check_out: checkOut });
        const resp = await fetch(apiUrl(`/api/public/availability?${qs.toString()}`));
        if (resp.ok) {
          const live = await resp.json();
          if (live.status === 'ok' && Array.isArray(live.rooms)) {
            roomsData = live.rooms.filter((r) => roomCodes.includes(r.room_code));
            const unavailable = roomsData.filter((r) => !r.available);
            if (unavailable.length > 0) {
              setCheckoutError(
                isEn
                  ? 'One or more selected rooms are no longer available. Please return to choose again.'
                  : '部分所選房型剛已被預訂，請返回首頁重新選擇日期或房型。'
              );
              if (submitBtn) submitBtn.disabled = true;
            }
          }
        }
      } catch {
        // Keep sessionStorage draft preview if offline.
      }

      if (!roomsData) {
        roomsData = roomCodes.map((code) => ({
          room_code: code,
          name_zh: ROOM_META[code].zh,
          name_en: ROOM_META[code].en,
          total_price_twd: null,
        }));
      }

      const nights = Math.max(1, Math.round((new Date(checkOut) - new Date(checkIn)) / 86400000));
      if (summaryDates) {
        summaryDates.textContent = isEn
          ? `${checkIn} → ${checkOut} (${nights} night(s))`
          : `${checkIn} ～ ${checkOut}（共 ${nights} 晚）`;
      }
      if (summaryList) {
        summaryList.textContent = '';
        roomsData.forEach((r) => {
          const li = document.createElement('li');
          li.className = 'flex items-center justify-between gap-3 py-2 text-sm';
          const nameSpan = document.createElement('span');
          nameSpan.textContent = isEn ? r.name_en : r.name_zh;
          const priceSpan = document.createElement('span');
          priceSpan.className = 'font-medium';
          priceSpan.textContent = formatTwd(r.total_price_twd);
          li.appendChild(nameSpan);
          li.appendChild(priceSpan);
          summaryList.appendChild(li);
        });
      }
      const total = roomsData.reduce((acc, r) => acc + (Number(r.total_price_twd) || 0), 0);
      if (summaryTotal) {
        summaryTotal.textContent = total > 0 ? formatTwd(total) : '—';
      }
      checkoutRoomsData = roomsData;
      updateCheckoutLineLink();
    }

    loadCheckoutSummary();

    checkoutForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setCheckoutError('');

      if (!termsCheckbox || !termsCheckbox.checked) {
        setCheckoutError(
          isEn
            ? 'Please agree to the house rules and 3-day cancellation policy before submitting.'
            : '請先勾選同意住宿須知與入住前 3 天內不可取消改期條款。'
        );
        return;
      }

      const guestName = (document.getElementById('guestName')?.value || '').trim();
      const phone = (document.getElementById('guestPhone')?.value || '').trim();
      const email = (document.getElementById('guestEmail')?.value || '').trim();
      const notes = (document.getElementById('guestNotes')?.value || '').trim();
      const paymentEl = checkoutForm.querySelector('input[name="payment_method"]:checked');
      const paymentMethod = paymentEl ? paymentEl.value : 'bank_transfer';
      const hasEligible = roomCodes.some((c) => ROOM_META[c] && ROOM_META[c].extraBedAllowed);
      const extraBedRequested = Boolean(hasEligible && extraBedCheckbox && extraBedCheckbox.checked);

      if (!guestName || !phone || !email) {
        setCheckoutError(isEn ? 'Please fill in name, phone, and email.' : '請完整填寫訂購人姓名、手機與 Email。');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = isEn ? 'Submitting...' : '建立訂單中...';
      }

      try {
        const resp = await fetch(apiUrl('/api/public/bookings'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            rooms: roomCodes,
            check_in: checkIn,
            check_out: checkOut,
            guest_name: guestName,
            phone,
            email,
            notes: notes || null,
            extra_bed_requested: extraBedRequested,
            payment_method: paymentMethod,
            lang: isEn ? 'en' : 'zh',
            locale: isEn ? 'en' : 'zh',
            terms_accepted: true,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          const msg = typeof data.detail === 'string'
            ? data.detail
            : (data.detail && data.detail.message) || (isEn ? 'Booking failed. Please check your input.' : '建單失敗，請確認資料後重試。');
          setCheckoutError(msg);
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = isEn ? 'Confirm & Proceed to Payment' : '確認預訂並前往付款';
          }
          return;
        }

        try {
          sessionStorage.setItem(`${STORAGE_BOOKING_PREFIX}${data.booking_code}`, JSON.stringify(data));
          sessionStorage.removeItem(STORAGE_DRAFT_KEY);
        } catch {
          // ignore
        }
        savePendingBooking(data);

        const qs = new URLSearchParams({ code: data.booking_code });
        window.location.href = isEn ? `/en/booking/pay/?${qs.toString()}` : `/booking/pay/?${qs.toString()}`;
      } catch {
        setCheckoutError(
          isEn
            ? `Network error. Please retry or contact LINE ${LINE_ID}.`
            : `連線發生錯誤，請重試或聯繫官方 LINE ${LINE_ID}。`
        );
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = isEn ? 'Confirm & Proceed to Payment' : '確認預訂並前往付款';
        }
      }
    });
  }

  // =========================================================================
  // 3. Payment Guidance Page (/booking/pay/ & /en/booking/pay/)
  // =========================================================================
  const payRoot = document.getElementById('bookingPayRoot');
  if (payRoot) {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('code') || '').trim();
    const errorEl = document.getElementById('payError');
    const bookingCodeEl = document.getElementById('payBookingCode');
    const stayDatesEl = document.getElementById('payStayDates');
    const roomsListEl = document.getElementById('payRoomsList');
    const totalEl = document.getElementById('payTotalAmount');
    const countdownEl = document.getElementById('payCountdown');
    const bankPanel = document.getElementById('bankTransferPanel');
    const cardPanel = document.getElementById('creditCardPanel');
    const easypayLink = document.getElementById('easypayLink');
    const copyAmountBtns = document.querySelectorAll('[data-copy-amount]');
    const copyAccountBtn = document.getElementById('copyBankAccountBtn');
    const reportForm = document.getElementById('paymentReportForm');
    const digitsInput = document.getElementById('reportLastDigits');
    const digitsLabel = document.getElementById('reportDigitsLabel');
    const reportStatusEl = document.getElementById('paymentReportStatus');
    const reportSubmitBtn = document.getElementById('paymentReportSubmitBtn');
    const payLineBtn = document.getElementById('payLineBtn');
    const payLineHint = document.getElementById('payLineCopyHint');
    const openOrderPortalBtn = document.getElementById('openOrderPortalBtn');
    const copyOrderPortalBtn = document.getElementById('copyOrderPortalBtn');
    const copyOrderPortalLabel = document.getElementById('copyOrderPortalLabel');
    const orderPortalUrlPreview = document.getElementById('orderPortalUrlPreview');

    let bookingData = null;
    let currentOrderPortalUrl = DEFAULT_ORDER_LOOKUP_URL;
    let copyPortalResetTimer = null;

    if (copyOrderPortalBtn) {
      copyOrderPortalBtn.addEventListener('click', () => {
        copyText(currentOrderPortalUrl, isEn ? 'Booking portal link copied' : '已複製專屬訂單頁連結');
        if (copyOrderPortalLabel) {
          copyOrderPortalLabel.textContent = isEn ? 'Copied ✓' : '已複製 ✓';
          if (copyPortalResetTimer) clearTimeout(copyPortalResetTimer);
          copyPortalResetTimer = setTimeout(() => {
            copyOrderPortalLabel.textContent = isEn ? 'Copy Link' : '複製連結';
          }, 2500);
        }
      });
    }

    if (payLineBtn) {
      payLineBtn.addEventListener('click', (ev) => {
        if (bookingData) updatePayLineLink(bookingData);
        triggerLineAction(ev, payLineBtn.dataset.lineMessage || '', payLineHint);
      });
    }

    function updatePayLineLink(data, explicitDigits) {
      if (!payLineBtn || !data) return;
      const roomNames = Array.isArray(data.rooms)
        ? data.rooms.map((r) => (isEn ? r.name_en : r.name_zh)).filter(Boolean).join('、')
        : '';
      const amountNum = data.total_amount_twd !== undefined && data.total_amount_twd !== null
        ? Number(data.total_amount_twd).toLocaleString('en-US')
        : '—';
      const lastDigits = (explicitDigits || data.payment_last_digits || '').trim();
      const lines = isEn
        ? [
            'Hello The Second Floor, here are my website booking details:',
            `・Booking Code: ${data.booking_code || ''}`,
            `・Guest Name: ${data.guest_name || ''}`,
            `・Check-in / Check-out: ${data.check_in || ''} ～ ${data.check_out || ''}`,
            `・Room(s): ${roomNames || '—'}`,
            `・Amount Due: NT$ ${amountNum}`,
          ]
        : [
            '您好，我已在官網預訂貳樓居，提供我的訂單資訊：',
            `・訂單編號：${data.booking_code || ''}`,
            `・訂房姓名：${data.guest_name || ''}`,
            `・入住／退房：${data.check_in || ''} ～ ${data.check_out || ''}`,
            `・預訂房型：${roomNames || '—'}`,
            `・應付金額：NT$ ${amountNum}`,
          ];
      if (lastDigits) {
        if (isEn) {
          lines.push(
            data.payment_method === 'credit_card_easypay'
              ? `I have completed card payment. Last 4 card digits: ${lastDigits}. Please verify, thank you!`
              : `I have completed the bank transfer. Last 5 account digits: ${lastDigits}. Please verify, thank you!`
          );
        } else {
          lines.push(
            data.payment_method === 'credit_card_easypay'
              ? `我已完成刷卡，卡號後四碼為：${lastDigits}，請協助核帳，謝謝！`
              : `我已完成轉帳，帳號後五碼為：${lastDigits}，請協助核帳，謝謝！`
          );
        }
      }
      const msg = lines.join('\n');
      payLineBtn.href = buildLineDeepLink(msg);
      payLineBtn.dataset.lineMessage = msg;
    }

    function startCountdown(isoDeadline) {
      if (!countdownEl || !isoDeadline) return;
      const targetMs = Date.parse(isoDeadline);
      if (Number.isNaN(targetMs)) return;
      function tick() {
        const diff = targetMs - Date.now();
        if (diff <= 0) {
          countdownEl.textContent = isEn ? 'Hold expired — contact LINE @tgg6256b' : '24 小時保留已到期，請聯繫 LINE @tgg6256b';
          return;
        }
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        const pad = (n) => String(n).padStart(2, '0');
        countdownEl.textContent = `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
      }
      tick();
      setInterval(tick, 1000);
    }

    function renderBooking(data) {
      bookingData = data;
      savePendingBooking(data);
      updatePayLineLink(data);
      if (bookingCodeEl) bookingCodeEl.textContent = data.booking_code;
      if (stayDatesEl) {
        stayDatesEl.textContent = isEn
          ? `${data.check_in} → ${data.check_out} (${data.nights} night(s))`
          : `${data.check_in} ～ ${data.check_out}（共 ${data.nights} 晚）`;
      }
      if (roomsListEl && Array.isArray(data.rooms)) {
        roomsListEl.textContent = data.rooms.map((r) => (isEn ? r.name_en : r.name_zh)).join(' + ');
      }
      if (totalEl) totalEl.textContent = formatTwd(data.total_amount_twd);
      startCountdown(data.hold_expires_at);

      const portalUrl = (data.order_portal_url || data.order_lookup_url || DEFAULT_ORDER_LOOKUP_URL).trim();
      currentOrderPortalUrl = portalUrl;
      if (openOrderPortalBtn) openOrderPortalBtn.href = portalUrl;
      if (orderPortalUrlPreview) orderPortalUrlPreview.textContent = portalUrl;

      copyAmountBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          copyText(String(data.total_amount_twd), isEn ? 'Amount copied' : '已複製應付金額');
        });
      });

      if (copyAccountBtn && data.payment && data.payment.bank) {
        copyAccountBtn.addEventListener('click', () => {
          copyText(data.payment.bank.account_number, isEn ? 'Account number copied' : '已複製銀行帳號');
        });
      }

      if (data.payment_method === 'credit_card_easypay') {
        if (bankPanel) bankPanel.classList.add('hidden');
        if (cardPanel) cardPanel.classList.remove('hidden');
        if (easypayLink && data.payment && data.payment.checkout_url) {
          easypayLink.href = data.payment.checkout_url;
        }
        if (digitsLabel) {
          digitsLabel.textContent = isEn ? 'Last 4 digits of your credit card' : '刷卡卡號後四碼';
        }
        if (digitsInput) {
          digitsInput.maxLength = 4;
          digitsInput.minLength = 4;
          digitsInput.placeholder = '1234';
        }
      } else {
        if (cardPanel) cardPanel.classList.add('hidden');
        if (bankPanel) bankPanel.classList.remove('hidden');
        if (digitsLabel) {
          digitsLabel.textContent = isEn ? 'Last 5 digits of your bank account' : '轉帳帳號後五碼';
        }
        if (digitsInput) {
          digitsInput.maxLength = 5;
          digitsInput.minLength = 5;
          digitsInput.placeholder = '12345';
        }
      }

      if (data.payment_reported && reportStatusEl) {
        reportStatusEl.classList.remove('hidden');
        reportStatusEl.textContent = isEn
          ? 'Payment report received. Our host will verify and send your Check-in link shortly.'
          : '已收到您的付款後碼回報！管家核對入帳後將為您確認訂單並提供線上 Check-in 連結。';
      }
    }

    async function loadBooking() {
      if (!code) {
        if (errorEl) {
          errorEl.textContent = isEn ? 'Missing booking code.' : '缺少訂單查詢碼，請確認網址是否完整。';
          errorEl.classList.remove('hidden');
        }
        return;
      }

      let cached = null;
      try {
        const raw = sessionStorage.getItem(`${STORAGE_BOOKING_PREFIX}${code}`);
        if (raw) cached = JSON.parse(raw);
      } catch {
        cached = null;
      }
      if (cached) renderBooking(cached);

      try {
        const resp = await fetch(apiUrl(`/api/public/bookings/${encodeURIComponent(code)}`));
        if (resp.status === 404 || resp.status === 410) {
          clearPendingBooking();
          try {
            sessionStorage.removeItem(`${STORAGE_BOOKING_PREFIX}${code}`);
          } catch {
            // ignore storage errors
          }
          if (!cached && errorEl) {
            errorEl.textContent = isEn ? 'Booking not found.' : '查無此訂單查詢碼，請確認或聯繫官方 LINE @tgg6256b。';
            errorEl.classList.remove('hidden');
          }
        } else if (resp.ok) {
          const live = await resp.json();
          renderBooking(live);
        } else if (!cached && errorEl) {
          errorEl.textContent = isEn ? 'Unable to load booking details.' : '暫時無法讀取訂單資訊，請稍後重試。';
          errorEl.classList.remove('hidden');
        }
      } catch {
        if (!cached && errorEl) {
          errorEl.textContent = isEn ? 'Unable to load booking details.' : '暫時無法讀取訂單資訊，請稍後重試。';
          errorEl.classList.remove('hidden');
        }
      }
    }

    loadBooking();

    if (reportForm) {
      reportForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!bookingData || !digitsInput) return;
        const digits = digitsInput.value.trim();
        const expectedLen = bookingData.payment_method === 'credit_card_easypay' ? 4 : 5;
        if (!/^[0-9]+$/.test(digits) || digits.length !== expectedLen) {
          showToast(
            isEn
              ? `Please enter exactly ${expectedLen} digits.`
              : `請輸入正確的 ${expectedLen} 位數字。`
          );
          return;
        }

        if (reportSubmitBtn) {
          reportSubmitBtn.disabled = true;
          reportSubmitBtn.textContent = isEn ? 'Submitting...' : '送出回報中...';
        }

        try {
          const resp = await fetch(apiUrl(`/api/public/bookings/${encodeURIComponent(bookingData.booking_code)}/payment-report`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ last_digits: digits }),
          });
          const data = await resp.json();
          if (!resp.ok) {
            showToast(typeof data.detail === 'string' ? data.detail : (isEn ? 'Submission failed.' : '回報失敗，請重試。'));
            if (reportSubmitBtn) {
              reportSubmitBtn.disabled = false;
              reportSubmitBtn.textContent = isEn ? 'Submit Payment Report' : '送出付款回報';
            }
            return;
          }
          if (reportStatusEl) {
            reportStatusEl.classList.remove('hidden');
            reportStatusEl.textContent = isEn
              ? 'Payment report submitted! Our host will verify your payment and issue your Check-in link.'
              : '已成功送出付款回報！管家核帳確認收款後，將為您開通線上 Check-in 連結。';
          }
          bookingData.payment_reported = true;
          bookingData.payment_last_digits = digits;
          updatePayLineLink(bookingData, digits);
          if (reportSubmitBtn) {
            reportSubmitBtn.textContent = isEn ? 'Submitted ✓' : '已完成回報 ✓';
          }
        } catch {
          showToast(isEn ? 'Network error. Please retry.' : '連線失敗，請稍後再試。');
          if (reportSubmitBtn) {
            reportSubmitBtn.disabled = false;
            reportSubmitBtn.textContent = isEn ? 'Submit Payment Report' : '送出付款回報';
          }
        }
      });
    }
  }
})();
