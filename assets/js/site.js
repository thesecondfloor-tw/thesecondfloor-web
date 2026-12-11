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

  function setDefaultDates() {
    if (!inqCheckin || !inqCheckout) return;
    const today = new Date();
    const d1 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const d2 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!inqCheckin.value) inqCheckin.value = fmt(d1);
    if (!inqCheckout.value) inqCheckout.value = fmt(d2);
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

  function updateInquiryPreview() {
    if (!inqPreview || !openLineLink) return;
    const roomLabel = inqRoom ? inqRoom.options[inqRoom.selectedIndex].text : '';
    const ci = inqCheckin && inqCheckin.value ? inqCheckin.value : (isEn ? 'TBD' : '未定');
    const co = inqCheckout && inqCheckout.value ? inqCheckout.value : (isEn ? 'TBD' : '未定');

    const msg = isEn
      ? `Hello The Second Floor, I'd like to check availability & direct rates:\n• Room: ${roomLabel}\n• Dates: ${ci} to ${co}\n• Guests: ${guests}`
      : `您好，想詢問貳樓居空房與直訂房價：\n・偏好房型：${roomLabel}\n・入住／退房：${ci} ～ ${co}\n・入住人數：${guests} 位`;

    inqPreview.value = msg;
    openLineLink.href = `https://line.me/R/oaMessage/@tgg6256b/?${encodeURIComponent(msg)}`;
  }

  function openModal(presetRoom) {
    if (!lineModal) return;
    setDefaultDates();
    if (inqRoom && presetRoom) {
      inqRoom.value = presetRoom;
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
