/**
 * 南方米造 秈稻碗粿（麻豆老店）— 線上宅配預購互動邏輯（串接 RCS Group A1 公開宅配 API）
 * Route: /miricecake/
 */

// ============================================================================
// 可調整設定常數（Adjustable Configuration Constants）
// ============================================================================
const DEFAULT_RCS_API_BASE = 'https://rcs.secondfloorstay.com';
const MENU_REQUEST_TIMEOUT_MS = 5000;
const ORDER_REQUEST_TIMEOUT_MS = 10000;

let BOWLS_PER_BOX = 32;
let SHIPPING_FEE_PER_BOX = 290;
let COD_FEE = 60;

const FB_PAGE_URL = 'https://www.facebook.com/MIricecake';
const TRUSTPAY_URL = 'https://trustpay.hitrust.com.tw/TRUSTPAY/EasyPay2?checktoken=&storeid=68704';

const REMITTANCE_INFO = {
  bank: '臺灣銀行（004）南科分行',
  account: '146001005718',
  accountName: '南方米造商舖'
};

// 前端欄位 ID 與 RCS 後端 SKU 對照（維持純碗粿宅配三口味）
const DELIVERY_PRODUCTS = [
  { id: 'traditional', sku: 'classic_bowl', name: '古早味碗粿', price: 40, available: true },
  { id: 'herbs', sku: 'herb_bowl', name: '義式香草碗粿', price: 40, available: true },
  { id: 'spicy', sku: 'spicy_bowl', name: '川辣碗粿', price: 55, available: true }
];

// ============================================================================
// 工具函式（Utilities）
// ============================================================================
function resolveRcsApiBase() {
  try {
    const params = new URLSearchParams(window.location.search);
    const override = (params.get('rcs_api') || '').trim();
    if (override) {
      const parsed = new URL(override);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return override.replace(/\/+$/, '');
      }
    }
  } catch (_) {
    // 忽略格式不合法之 rcs_api 參數，回退預設正式網址
  }
  return DEFAULT_RCS_API_BASE.replace(/\/+$/, '');
}

const RCS_API_BASE = resolveRcsApiBase();

function formatTWD(amount) {
  return `NT$ ${Number(amount || 0).toLocaleString('zh-TW')}`;
}

function getTaipeiDateStamp() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}${month}${day}`;
}

function generateRandomCode(length = 4) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) {
      result += chars[bytes[i] % chars.length];
    }
    return result;
  }
  for (let i = 0; i < length; i += 1) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

function generateOfflineOrderId() {
  return `MRC-${getTaipeiDateStamp()}-${generateRandomCode(4)}`;
}

function generateUuidV4() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function isValidTaiwanPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  // Taiwan mobile: 09XXXXXXXX (10 digits)
  // Taiwan landline: 0[2-8]XXXXXXX or 0[2-8]XXXXXXXX (9-10 digits)
  return /^09\d{8}$/.test(cleaned) || /^0[2-8]\d{7,8}$/.test(cleaned);
}

function mapPaymentTypeToRcs(paymentType) {
  if (paymentType === 'credit_card') return 'trustpay';
  if (paymentType === 'cod') return 'cod';
  return 'bank_transfer';
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // Fallback below
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = MENU_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      cache: 'no-store',
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return { detail: text };
  }
}

function formatShortageError(data) {
  if (data && Array.isArray(data.shortages) && data.shortages.length > 0) {
    const details = data.shortages.map((s) => {
      const prod = DELIVERY_PRODUCTS.find((p) => p.sku === s.sku);
      const label = s.product_name || s.name || (prod ? prod.name : s.sku) || '碗粿';
      const remaining = Number(s.remaining ?? 0);
      return `${label}（目前剩餘 ${remaining} 碗）`;
    });
    return `部分口味配額不足，請調整數量後重新送出：${details.join('、')}。`;
  }
  return (data && data.detail) || '部分口味配額不足，已為您更新最新剩餘數量，請調整後重新送出。';
}

// ============================================================================
// 主頁面互動初始化
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('preorder-form');
  if (!form) return;

  const qtyInputs = Array.from(document.querySelectorAll('.stepper-input[data-product-id]'));
  const subtotalEl = document.getElementById('summary-subtotal');
  const shippingLabelEl = document.getElementById('summary-shipping-label');
  const shippingFeeEl = document.getElementById('summary-shipping-fee');
  const codRowEl = document.getElementById('summary-cod-row');
  const codFeeEl = document.getElementById('summary-cod-fee');
  const grandTotalEl = document.getElementById('summary-grand-total');
  const boxTipEl = document.getElementById('summary-box-tip');
  const mobileBarTotalEl = document.getElementById('mobile-bar-total');
  const mobileBarCountEl = document.getElementById('mobile-bar-count');

  const menuNoticeEl = document.getElementById('rcs-menu-notice');
  const deliveryClosedBannerEl = document.getElementById('rcs-delivery-closed-banner');
  const submitFallbackEl = document.getElementById('rcs-submit-fallback');
  const retrySubmitBtn = document.getElementById('btn-retry-submit');
  const offlineFallbackBtn = document.getElementById('btn-offline-fallback');
  const submitBtn = document.getElementById('preorder-submit-btn') || form.querySelector('button[type="submit"]');

  const globalErrorEl = document.getElementById('form-global-error');
  const qtyErrorEl = document.getElementById('error-qty');
  const nameInput = document.getElementById('recipient-name');
  const phoneInput = document.getElementById('recipient-phone');
  const addressInput = document.getElementById('recipient-address');
  const notesInput = document.getElementById('order-notes');
  const nameErrorEl = document.getElementById('error-name');
  const phoneErrorEl = document.getElementById('error-phone');
  const addressErrorEl = document.getElementById('error-address');

  const modalBackdrop = document.getElementById('order-modal');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalOrderIdEl = document.getElementById('modal-order-id');
  const modalModeNoteEl = document.getElementById('modal-mode-note');
  const modalSummaryTextEl = document.getElementById('modal-summary-text');
  const modalRemittanceBox = document.getElementById('modal-remittance-box');
  const modalCreditCardBox = document.getElementById('modal-credit-card-box');
  const modalCcAmountEl = document.getElementById('modal-cc-amount');
  const modalCcOrderRefEl = document.getElementById('modal-cc-order-ref');
  const modalTrustpayLink = document.getElementById('modal-trustpay-link');
  const copyAmountBtn = document.getElementById('copy-amount-btn');
  const modalCodHint = document.getElementById('modal-cod-hint');
  const creditCardFormHint = document.getElementById('credit-card-form-hint');
  const copyAccountBtn = document.getElementById('copy-account-btn');
  const copyOrderBtn = document.getElementById('copy-order-btn');
  const fbMessengerLink = document.getElementById('modal-fb-link');
  const fbMessengerLabel = document.getElementById('modal-fb-label');
  const toastEl = document.getElementById('site-toast');

  let latestOrderText = '';
  let latestGrandTotal = 0;
  let toastTimer = null;

  let menuOnline = false;
  let deliveryOpen = true;
  let isSubmitting = false;
  let currentIdempotencyKey = null;
  let pendingOfflineDraft = null;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 2600);
  }

  function invalidateIdempotencyKey() {
    currentIdempotencyKey = null;
    pendingOfflineDraft = null;
    if (submitFallbackEl) submitFallbackEl.hidden = true;
  }

  function syncSubmitButtonState() {
    if (!submitBtn) return;
    if (isSubmitting) {
      submitBtn.disabled = true;
      submitBtn.textContent = '訂單傳送中...';
      return;
    }
    if (menuOnline && !deliveryOpen) {
      submitBtn.disabled = true;
      submitBtn.textContent = '目前暫停接單中';
      return;
    }
    if (menuOnline && DELIVERY_PRODUCTS.every((p) => !p.available)) {
      submitBtn.disabled = true;
      submitBtn.textContent = '目前暫無可預購品項';
      return;
    }
    submitBtn.disabled = false;
    submitBtn.textContent = '送出宅配預購單';
  }

  function setSubmittingState(submitting) {
    isSubmitting = submitting;
    syncSubmitButtonState();
    if (retrySubmitBtn) {
      retrySubmitBtn.disabled = submitting;
      retrySubmitBtn.textContent = submitting ? '重試傳送中...' : '重試送出';
    }
  }

  // Graceful photo slot loading: always attach load listener (safe for loading="lazy")
  document.querySelectorAll('.photo-slot__img').forEach((img) => {
    const slot = img.closest('.photo-slot');
    if (!slot) return;
    const markLoaded = () => {
      if (img.naturalWidth > 0) {
        slot.classList.add('is-loaded');
      }
    };
    img.addEventListener('load', markLoaded);
    img.addEventListener('error', () => {
      slot.classList.remove('is-loaded');
    });
    if (img.complete && img.naturalWidth > 0) {
      markLoaded();
    }
  });

  // Mobile navigation drawer toggle
  const navToggleBtn = document.getElementById('nav-toggle-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');
  if (navToggleBtn && mobileDrawer) {
    navToggleBtn.addEventListener('click', () => {
      const open = mobileDrawer.classList.toggle('is-open');
      navToggleBtn.setAttribute('aria-expanded', String(open));
    });
    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileDrawer.classList.remove('is-open');
        navToggleBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  function getProductMaxQty(prod) {
    if (menuOnline && (!deliveryOpen || !prod.available)) return 0;
    return 200;
  }

  function renderAvailabilityUI() {
    if (deliveryClosedBannerEl) {
      deliveryClosedBannerEl.hidden = !menuOnline || deliveryOpen;
    }

    if (menuNoticeEl) {
      if (!menuOnline) {
        menuNoticeEl.hidden = false;
        menuNoticeEl.classList.remove('is-closed');
        menuNoticeEl.textContent = '線上接單系統連線忙碌中，您仍可先填寫預購清單並透過 FB 私訊確認出貨排程。';
      } else if (!deliveryOpen) {
        menuNoticeEl.hidden = false;
        menuNoticeEl.classList.add('is-closed');
        menuNoticeEl.textContent = '目前官網宅配暫停接單中，暫無法線上送出預購單；最新開放接單與出貨日期請追蹤南方米造 Facebook 粉專。';
      } else {
        menuNoticeEl.hidden = true;
        menuNoticeEl.classList.remove('is-closed');
      }
    }

    DELIVERY_PRODUCTS.forEach((prod) => {
      const cardPriceEl = document.querySelector(`[data-price-label="${prod.id}"]`);
      if (cardPriceEl) cardPriceEl.textContent = `${formatTWD(prod.price)} / 碗`;

      const qtyPriceEl = document.querySelector(`[data-qty-price="${prod.id}"]`);
      if (qtyPriceEl) qtyPriceEl.textContent = `${formatTWD(prod.price)} / 碗`;

      const cardBadgeEl = document.querySelector(`[data-quota-badge="${prod.id}"]`);
      const qtyBadgeEl = document.querySelector(`[data-qty-quota="${prod.id}"]`);
      const qtyRowEl = document.querySelector(`[data-qty-row="${prod.id}"]`);
      const quickAddBtn = document.querySelector(`[data-quick-add="${prod.id}"]`);
      const input = form.querySelector(`.stepper-input[data-product-id="${prod.id}"]`);
      const incBtn = form.querySelector(`.stepper-btn[data-target="${prod.id}"][data-delta="1"]`);
      const decBtn = form.querySelector(`.stepper-btn[data-target="${prod.id}"][data-delta="-1"]`);

      if (!menuOnline) {
        if (cardBadgeEl) cardBadgeEl.hidden = true;
        if (qtyBadgeEl) qtyBadgeEl.hidden = true;
        if (qtyRowEl) qtyRowEl.classList.remove('is-soldout');
        if (quickAddBtn) {
          quickAddBtn.disabled = false;
          quickAddBtn.textContent = '加入預購單（+1 碗）';
        }
        if (input) {
          input.disabled = false;
          input.max = '200';
        }
        if (incBtn) incBtn.disabled = false;
        if (decBtn) decBtn.disabled = false;
        return;
      }

      const isClosed = !deliveryOpen;
      const isUnavailable = isClosed || !prod.available;
      const labelText = isClosed
        ? '目前暫停接單'
        : !prod.available
          ? '暫時停售'
          : '開放排程預購';

      [cardBadgeEl, qtyBadgeEl].forEach((el) => {
        if (!el) return;
        el.hidden = false;
        el.textContent = labelText;
        el.classList.toggle('is-soldout', isUnavailable);
        el.classList.remove('is-low');
      });

      if (qtyRowEl) qtyRowEl.classList.toggle('is-soldout', isUnavailable);
      if (quickAddBtn) {
        quickAddBtn.disabled = isUnavailable;
        quickAddBtn.textContent = isClosed
          ? '目前暫停接單'
          : !prod.available
            ? '暫時停售'
            : '加入預購單（+1 碗）';
      }

      if (input) {
        input.max = isUnavailable ? '0' : '200';
        input.disabled = isUnavailable;
        if (isUnavailable) {
          input.value = '0';
        }
      }
      if (incBtn) incBtn.disabled = isUnavailable;
      if (decBtn) decBtn.disabled = isUnavailable;
    });

    syncSubmitButtonState();
    updateSummaryUI();
  }

  async function loadDeliveryMenu() {
    try {
      const response = await fetchWithTimeout(
        `${RCS_API_BASE}/api/public/delivery-menu`,
        { method: 'GET' },
        MENU_REQUEST_TIMEOUT_MS
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await parseJsonSafe(response);
      if (!data || !Array.isArray(data.items)) {
        throw new Error('Invalid delivery menu payload');
      }

      if (data.box_rule) {
        if (Number.isFinite(Number(data.box_rule.bowls_per_box))) {
          BOWLS_PER_BOX = Number(data.box_rule.bowls_per_box);
        }
        if (Number.isFinite(Number(data.box_rule.shipping_fee_per_box))) {
          SHIPPING_FEE_PER_BOX = Number(data.box_rule.shipping_fee_per_box);
        }
        if (Number.isFinite(Number(data.box_rule.cod_fee))) {
          COD_FEE = Number(data.box_rule.cod_fee);
        }
      }

      deliveryOpen = data.delivery_open !== false;
      const bySku = new Map(data.items.map((item) => [item.sku, item]));

      DELIVERY_PRODUCTS.forEach((prod) => {
        const remote = bySku.get(prod.sku);
        if (!remote) {
          prod.available = false;
          return;
        }
        if (Number.isFinite(Number(remote.price))) {
          prod.price = Number(remote.price);
        }
        prod.available = deliveryOpen && remote.available !== false;
      });

      menuOnline = true;
      renderAvailabilityUI();
    } catch (_) {
      menuOnline = false;
      deliveryOpen = true;
      DELIVERY_PRODUCTS.forEach((prod) => {
        prod.available = true;
      });
      renderAvailabilityUI();
    }
  }

  function getSelectedPaymentType() {
    const paymentRadio = form.querySelector('input[name="paymentMethod"]:checked');
    return paymentRadio ? paymentRadio.value : 'bank_transfer';
  }

  function getOrderCalculation() {
    const items = DELIVERY_PRODUCTS.map((prod) => {
      const input = form.querySelector(`.stepper-input[data-product-id="${prod.id}"]`);
      const parsed = parseInt(input ? input.value : '0', 10);
      const maxQty = getProductMaxQty(prod);
      const qty = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, maxQty) : 0;
      return {
        ...prod,
        qty,
        lineTotal: qty * prod.price
      };
    });

    const paymentType = getSelectedPaymentType();
    const totalBowls = items.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
    const boxes = totalBowls > 0 ? Math.ceil(totalBowls / BOWLS_PER_BOX) : 0;
    const shippingFee = boxes * SHIPPING_FEE_PER_BOX;
    const codFee = paymentType === 'cod' ? COD_FEE : 0;
    const grandTotal = subtotal + shippingFee + codFee;

    return { items, totalBowls, subtotal, boxes, shippingFee, paymentType, codFee, grandTotal };
  }

  function updateSummaryUI() {
    const calc = getOrderCalculation();

    subtotalEl.textContent = formatTWD(calc.subtotal);
    shippingLabelEl.textContent = `黑貓低溫冷藏運費（${calc.boxes} 箱 × $${SHIPPING_FEE_PER_BOX}）`;
    shippingFeeEl.textContent = formatTWD(calc.shippingFee);
    if (codRowEl && codFeeEl) {
      codRowEl.hidden = calc.codFee === 0;
      codFeeEl.textContent = formatTWD(calc.codFee);
    }
    if (creditCardFormHint) {
      creditCardFormHint.hidden = calc.paymentType !== 'credit_card';
    }
    grandTotalEl.textContent = formatTWD(calc.grandTotal);

    if (calc.totalBowls === 0) {
      boxTipEl.textContent = `每箱最多可裝 ${BOWLS_PER_BOX} 碗（黑貓低溫冷藏運費每箱 NT$ ${SHIPPING_FEE_PER_BOX}），請先選擇碗粿數量。`;
    } else {
      const remainder = calc.totalBowls % BOWLS_PER_BOX;
      if (remainder === 0) {
        boxTipEl.textContent = `目前共 ${calc.totalBowls} 碗，剛好裝滿 ${calc.boxes} 箱黑貓低溫冷藏宅配箱。`;
      } else {
        const remainingSlots = BOWLS_PER_BOX - remainder;
        boxTipEl.textContent = `目前共 ${calc.totalBowls} 碗（${calc.boxes} 箱）；本箱還可多加 ${remainingSlots} 碗，運費維持 NT$ ${calc.shippingFee.toLocaleString('zh-TW')}。`;
      }
      qtyErrorEl.classList.remove('is-visible');
    }

    if (mobileBarCountEl && mobileBarTotalEl) {
      mobileBarCountEl.textContent =
        calc.totalBowls > 0
          ? calc.codFee > 0
            ? `已選 ${calc.totalBowls} 碗（含運與代收）`
            : `已選 ${calc.totalBowls} 碗（含運）`
          : '黑貓低溫冷藏宅配';
      mobileBarTotalEl.textContent = calc.totalBowls > 0 ? formatTWD(calc.grandTotal) : 'NT$ 40 起 / 碗';
    }
  }

  // Stepper buttons (+/-)
  form.querySelectorAll('.stepper-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const productId = btn.dataset.target;
      const delta = parseInt(btn.dataset.delta || '0', 10);
      const prod = DELIVERY_PRODUCTS.find((p) => p.id === productId);
      const input = form.querySelector(`.stepper-input[data-product-id="${productId}"]`);
      if (!input || !prod) return;
      const maxQty = getProductMaxQty(prod);
      const current = parseInt(input.value || '0', 10) || 0;
      const next = Math.max(0, Math.min(maxQty, current + delta));
      input.value = String(next);
      invalidateIdempotencyKey();
      updateSummaryUI();
    });
  });

  // Direct numeric typing
  qtyInputs.forEach((input) => {
    input.addEventListener('input', () => {
      const prod = DELIVERY_PRODUCTS.find((p) => p.id === input.dataset.productId);
      const maxQty = prod ? getProductMaxQty(prod) : 200;
      const parsed = parseInt(input.value, 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        input.value = '0';
      } else if (parsed > maxQty) {
        input.value = String(maxQty);
      }
      invalidateIdempotencyKey();
      updateSummaryUI();
    });
  });

  // Payment method change updates COD fee & total live
  form.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      invalidateIdempotencyKey();
      updateSummaryUI();
    });
  });

  // Quick-add buttons on Section 05 Product Cards
  document.querySelectorAll('[data-quick-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const productId = btn.dataset.quickAdd;
      const prod = DELIVERY_PRODUCTS.find((p) => p.id === productId);
      const input = form.querySelector(`.stepper-input[data-product-id="${productId}"]`);
      if (input && prod) {
        const maxQty = getProductMaxQty(prod);
        const current = parseInt(input.value || '0', 10) || 0;
        if (current >= maxQty) {
          showToast(`「${prod.name}」單筆預購上限為 ${maxQty} 碗`);
        } else {
          input.value = String(current + 1);
          invalidateIdempotencyKey();
          updateSummaryUI();
          showToast(`已加入 1 碗「${prod.name}」至預購單`);
        }
      }
      const preorderSection = document.getElementById('preorder');
      if (preorderSection) {
        preorderSection.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

  function setFieldError(el, visible) {
    if (!el) return;
    el.classList.toggle('is-visible', visible);
  }

  nameInput.addEventListener('input', () => {
    setFieldError(nameErrorEl, false);
    invalidateIdempotencyKey();
  });
  phoneInput.addEventListener('input', () => {
    setFieldError(phoneErrorEl, false);
    invalidateIdempotencyKey();
  });
  addressInput.addEventListener('input', () => {
    setFieldError(addressErrorEl, false);
    invalidateIdempotencyKey();
  });
  notesInput.addEventListener('input', () => {
    invalidateIdempotencyKey();
  });

  function buildOrderCopyText(payload) {
    const itemLines = payload.items
      .filter((item) => item.qty > 0)
      .map((item) => `・${item.name} × ${item.qty} 碗（${formatTWD(item.lineTotal)}）`)
      .join('\n');

    const notesText = payload.notes ? payload.notes : '無';
    const headerTitle = payload.isOffline
      ? '【南方米造 秈稻碗粿・線上宅配預購單（離線暫存）】'
      : '【南方米造 秈稻碗粿・線上宅配預購單】';

    const lines = [
      headerTitle,
      `訂單編號：${payload.orderId}`,
      '--------------------',
      '訂購品項：',
      itemLines,
      '--------------------',
      `碗粿小計：${formatTWD(payload.pricing.subtotal)}`,
      `黑貓低溫冷藏運費（${payload.pricing.boxes} 箱 × $${SHIPPING_FEE_PER_BOX}）：${formatTWD(payload.pricing.shippingFee)}`
    ];

    if (payload.pricing.codFee > 0) {
      lines.push(`貨到付款手續費：${formatTWD(payload.pricing.codFee)}`);
    }

    lines.push(
      `應付總金額：${formatTWD(payload.pricing.grandTotal)}`,
      `付款方式：${payload.paymentMethod}`,
      '--------------------',
      `收件人：${payload.recipient.name}`,
      `聯絡電話：${payload.recipient.phone}`,
      `冷藏配送地址：${payload.recipient.address}`,
      `備註：${notesText}`
    );

    if (payload.paymentType === 'bank_transfer') {
      lines.push(
        '--------------------',
        `匯款銀行：${REMITTANCE_INFO.bank}`,
        `匯款帳號：${REMITTANCE_INFO.account}`,
        `戶名：${REMITTANCE_INFO.accountName}`,
        '（匯款後請私訊告知帳號後五碼並確認出貨日期）'
      );
    } else if (payload.paymentType === 'credit_card') {
      lines.push(
        '--------------------',
        `線上刷卡：永豐銀行 TrustPay（${TRUSTPAY_URL}）`,
        '（刷卡完成後請私訊告知「訂單編號 ＋ 刷卡卡號後四碼 ＋ 應付金額」，以確認出貨／取貨日期）'
      );
    }

    return lines.join('\n');
  }

  function openModal() {
    modalBackdrop.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    modalCloseBtn.focus();
  }

  function closeModal() {
    modalBackdrop.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function presentConfirmationModal(payload) {
    latestOrderText = buildOrderCopyText(payload);
    latestGrandTotal = payload.pricing.grandTotal;
    modalOrderIdEl.textContent = payload.orderId;
    modalSummaryTextEl.textContent = latestOrderText;

    if (modalModeNoteEl) {
      modalModeNoteEl.hidden = false;
      modalModeNoteEl.classList.toggle('is-offline', Boolean(payload.isOffline));
      modalModeNoteEl.textContent = payload.isOffline
        ? '此為離線預購暫存單（尚未寫入線上系統），請務必複製明細私訊 FB 粉專，由專人為您確認出貨排程。'
        : '已寫入南方米造線上宅配系統，將依訂單順序安排出貨排程；請依下方指引完成付款與出貨日確認。';
    }

    if (payload.paymentType === 'bank_transfer') {
      modalRemittanceBox.hidden = false;
      if (modalCreditCardBox) modalCreditCardBox.hidden = true;
      modalCodHint.hidden = true;
      if (fbMessengerLabel) fbMessengerLabel.textContent = '前往 FB 粉專私訊確認宅配日期';
    } else if (payload.paymentType === 'credit_card') {
      modalRemittanceBox.hidden = true;
      if (modalCreditCardBox) modalCreditCardBox.hidden = false;
      modalCodHint.hidden = true;
      if (modalCcAmountEl) modalCcAmountEl.textContent = formatTWD(payload.pricing.grandTotal);
      if (modalCcOrderRefEl) modalCcOrderRefEl.textContent = `訂單編號 ${payload.orderId}`;
      if (copyAmountBtn) copyAmountBtn.textContent = '複製金額';
      if (fbMessengerLabel) fbMessengerLabel.textContent = '前往 FB 粉專私訊回報卡號後四碼';
    } else {
      modalRemittanceBox.hidden = true;
      if (modalCreditCardBox) modalCreditCardBox.hidden = true;
      modalCodHint.hidden = false;
      if (fbMessengerLabel) fbMessengerLabel.textContent = '前往 FB 粉專私訊確認宅配日期';
    }

    openModal();
  }

  modalCloseBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (event) => {
    if (event.target === modalBackdrop) {
      closeModal();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modalBackdrop.classList.contains('is-open')) {
      closeModal();
    }
  });

  if (copyAccountBtn) {
    copyAccountBtn.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(REMITTANCE_INFO.account);
      if (ok) {
        copyAccountBtn.textContent = '已複製！';
        showToast('已複製臺灣銀行帳號 146001005718');
        setTimeout(() => {
          copyAccountBtn.textContent = '複製帳號';
        }, 2000);
      }
    });
  }

  if (copyOrderBtn) {
    copyOrderBtn.addEventListener('click', async () => {
      if (!latestOrderText) return;
      const ok = await copyTextToClipboard(latestOrderText);
      if (ok) {
        copyOrderBtn.textContent = '已複製！';
        showToast('訂單明細已複製，可直接貼上至 FB 粉專私訊');
        setTimeout(() => {
          copyOrderBtn.textContent = '一鍵複製訂單明細';
        }, 2200);
      }
    });
  }

  if (copyAmountBtn) {
    copyAmountBtn.addEventListener('click', async () => {
      const amountStr = String(latestGrandTotal);
      const ok = await copyTextToClipboard(amountStr);
      if (ok) {
        copyAmountBtn.textContent = '已複製';
        showToast(`已複製應付總金額 ${amountStr}（${formatTWD(latestGrandTotal)}）`);
        setTimeout(() => {
          copyAmountBtn.textContent = '複製金額';
        }, 2000);
      }
    });
  }

  if (fbMessengerLink) fbMessengerLink.href = FB_PAGE_URL;
  if (modalTrustpayLink) modalTrustpayLink.href = TRUSTPAY_URL;

  function validateAndBuildDraft() {
    globalErrorEl.classList.remove('is-visible');

    const calc = getOrderCalculation();
    const recipientName = nameInput.value.trim();
    const recipientPhone = phoneInput.value.trim();
    const recipientAddress = addressInput.value.trim();
    const notes = notesInput.value.trim();

    let hasError = false;

    if (calc.totalBowls < 1) {
      setFieldError(qtyErrorEl, true);
      hasError = true;
    } else {
      setFieldError(qtyErrorEl, false);
    }

    if (!recipientName) {
      setFieldError(nameErrorEl, true);
      hasError = true;
    } else {
      setFieldError(nameErrorEl, false);
    }

    if (!isValidTaiwanPhone(recipientPhone)) {
      setFieldError(phoneErrorEl, true);
      hasError = true;
    } else {
      setFieldError(phoneErrorEl, false);
    }

    if (!recipientAddress) {
      setFieldError(addressErrorEl, true);
      hasError = true;
    } else {
      setFieldError(addressErrorEl, false);
    }

    if (hasError) {
      globalErrorEl.textContent = '請檢查上方標示欄位（至少選擇 1 碗碗粿，並填寫完整收件資訊與有效臺灣聯絡電話）。';
      globalErrorEl.classList.add('is-visible');
      return null;
    }

    const paymentType = calc.paymentType;
    const paymentMethod =
      paymentType === 'bank_transfer'
        ? '銀行匯款（先匯款後出貨）'
        : paymentType === 'credit_card'
          ? '線上信用卡付款（永豐銀行 TrustPay）'
          : `黑貓冷藏貨到付款（另加收代收手續費 ${formatTWD(COD_FEE)}）`;

    return {
      createdAt: new Date().toISOString(),
      items: calc.items.filter((item) => item.qty > 0),
      totalBowls: calc.totalBowls,
      recipient: {
        name: recipientName,
        phone: recipientPhone,
        address: recipientAddress
      },
      paymentType,
      paymentMethod,
      notes,
      pricing: {
        subtotal: calc.subtotal,
        boxes: calc.boxes,
        shippingFeePerBox: SHIPPING_FEE_PER_BOX,
        shippingFee: calc.shippingFee,
        codFee: calc.codFee,
        grandTotal: calc.grandTotal
      }
    };
  }

  async function submitOrderToRcs(reuseKey = false) {
    if (isSubmitting) return;
    if (menuOnline && !deliveryOpen) {
      globalErrorEl.textContent = '目前官網宅配暫停接單中，暫無法送出預購單。';
      globalErrorEl.classList.add('is-visible');
      return;
    }
    const draft = validateAndBuildDraft();
    if (!draft) return;

    if (!reuseKey || !currentIdempotencyKey) {
      currentIdempotencyKey = generateUuidV4();
    }
    pendingOfflineDraft = draft;
    if (submitFallbackEl) submitFallbackEl.hidden = true;

    const apiBody = {
      items: draft.items.map((item) => ({ sku: item.sku, qty: item.qty })),
      customer_name: draft.recipient.name,
      customer_phone: draft.recipient.phone,
      customer_address: draft.recipient.address,
      payment_method: mapPaymentTypeToRcs(draft.paymentType),
      bank_last5: null
    };

    setSubmittingState(true);
    try {
      const response = await fetchWithTimeout(
        `${RCS_API_BASE}/api/public/delivery-orders`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': currentIdempotencyKey
          },
          body: JSON.stringify(apiBody)
        },
        ORDER_REQUEST_TIMEOUT_MS
      );

      const data = await parseJsonSafe(response);

      if (response.status === 409) {
        // 暫停接單或品項狀態異動：不產生假單號，清楚顯示原因並自動刷新最新菜單狀態
        currentIdempotencyKey = null;
        globalErrorEl.textContent =
          data && Array.isArray(data.shortages) && data.shortages.length > 0
            ? formatShortageError(data)
            : (data && data.detail) || '目前官網宅配暫停接單，請稍後再試。';
        globalErrorEl.classList.add('is-visible');
        await loadDeliveryMenu();
        return;
      }

      if (response.status >= 400 && response.status < 500) {
        currentIdempotencyKey = null;
        globalErrorEl.textContent = (data && data.detail) || `送單資料驗證失敗（${response.status}），請檢查填寫內容。`;
        globalErrorEl.classList.add('is-visible');
        return;
      }

      if (!response.ok || !data || !data.order_no) {
        throw new Error(`RCS API unavailable (${response.status})`);
      }

      // 以後端精算結果與正式單號 MRC-YYYYMMDD-XXXX 呈現確認彈窗
      const remoteItems = Array.isArray(data.items) && data.items.length > 0
        ? data.items.map((it) => ({
            name: it.product_name_snapshot,
            qty: Number(it.qty),
            lineTotal: Number(it.line_total)
          }))
        : draft.items;

      const confirmedPayload = {
        ...draft,
        orderId: data.order_no,
        isOffline: false,
        items: remoteItems,
        pricing: {
          subtotal: Number(data.subtotal_amount ?? draft.pricing.subtotal),
          boxes: Number(data.box_count ?? draft.pricing.boxes),
          shippingFeePerBox: SHIPPING_FEE_PER_BOX,
          shippingFee: Number(data.shipping_fee ?? draft.pricing.shippingFee),
          codFee: Number(data.cod_fee ?? draft.pricing.codFee),
          grandTotal: Number(data.total_amount ?? draft.pricing.grandTotal)
        }
      };

      // 成功後重設 Idempotency-Key 供下一筆新訂單使用，並自動刷新即時剩餘配額
      currentIdempotencyKey = null;
      pendingOfflineDraft = null;
      presentConfirmationModal(confirmedPayload);
      loadDeliveryMenu();
    } catch (_) {
      // 網路中斷、逾時或 5xx：保留同把 Idempotency-Key 供重試，並提供降級離線預購選項
      if (submitFallbackEl) {
        submitFallbackEl.hidden = false;
      } else {
        globalErrorEl.textContent = '目前無法連線至線上接單系統，請稍後重試或私訊 FB 粉專。';
        globalErrorEl.classList.add('is-visible');
      }
    } finally {
      setSubmittingState(false);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitOrderToRcs(false);
  });

  if (retrySubmitBtn) {
    retrySubmitBtn.addEventListener('click', () => {
      submitOrderToRcs(true);
    });
  }

  if (offlineFallbackBtn) {
    offlineFallbackBtn.addEventListener('click', () => {
      const draft = pendingOfflineDraft || validateAndBuildDraft();
      if (!draft) return;
      const offlinePayload = {
        ...draft,
        orderId: generateOfflineOrderId(),
        isOffline: true
      };
      if (submitFallbackEl) submitFallbackEl.hidden = true;
      currentIdempotencyKey = null;
      presentConfirmationModal(offlinePayload);
    });
  }

  // Initial calculation + live RCS delivery menu fetch on load
  updateSummaryUI();
  loadDeliveryMenu();
});
