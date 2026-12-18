/**
 * 南方米造 秈稻碗粿（麻豆老店）— 線上宅配預購互動邏輯
 * Route: /miricecake
 */

// ============================================================================
// 可調整設定常數（Adjustable Configuration Constants）
// ============================================================================
const BOWLS_PER_BOX = 32;
const SHIPPING_FEE_PER_BOX = 290;
const COD_FEE = 60;
const FUTURE_ORDER_API_ENDPOINT = '/api/public/miricecake/orders';
const ENABLE_REMOTE_ORDER_API = false;
const FB_PAGE_URL = 'https://www.facebook.com/MIricecake';
const TRUSTPAY_URL = 'https://trustpay.hitrust.com.tw/TRUSTPAY/EasyPay2?checktoken=&storeid=68704';

const REMITTANCE_INFO = {
  bank: '臺灣銀行（004）南科分行',
  account: '146001005718',
  accountName: '南方米造商舖'
};

const DELIVERY_PRODUCTS = [
  { id: 'traditional', name: '古早味碗粿', price: 40 },
  { id: 'herbs', name: '義式香草碗粿', price: 40 },
  { id: 'spicy', name: '川辣碗粿', price: 55 }
];

// ============================================================================
// 工具函式（Utilities）
// ============================================================================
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

function generateOrderId() {
  return `MRC-${getTaipeiDateStamp()}-${generateRandomCode(4)}`;
}

function isValidTaiwanPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  // Taiwan mobile: 09XXXXXXXX (10 digits)
  // Taiwan landline: 0[2-8]XXXXXXX or 0[2-8]XXXXXXXX (9-10 digits)
  return /^09\d{8}$/.test(cleaned) || /^0[2-8]\d{7,8}$/.test(cleaned);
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

/**
 * 未來串接後端 API 之介面預留（不阻擋現行靜態表單流程）
 * @param {object} payload - 結構化預購訂單資料
 * @returns {Promise<{mode: string, accepted: boolean, orderId: string}>}
 */
async function submitOrderPayload(payload) {
  if (!ENABLE_REMOTE_ORDER_API) {
    return {
      mode: 'static',
      accepted: true,
      orderId: payload.orderId
    };
  }

  const response = await fetch(FUTURE_ORDER_API_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`Order API responded with ${response.status}`);
  }
  return response.json();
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

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 2400);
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

  function getSelectedPaymentType() {
    const paymentRadio = form.querySelector('input[name="paymentMethod"]:checked');
    return paymentRadio ? paymentRadio.value : 'bank_transfer';
  }

  function getOrderCalculation() {
    const items = DELIVERY_PRODUCTS.map((prod) => {
      const input = form.querySelector(`.stepper-input[data-product-id="${prod.id}"]`);
      const parsed = parseInt(input ? input.value : '0', 10);
      const qty = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 200) : 0;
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
      const input = form.querySelector(`.stepper-input[data-product-id="${productId}"]`);
      if (!input) return;
      const current = parseInt(input.value || '0', 10) || 0;
      const next = Math.max(0, Math.min(200, current + delta));
      input.value = String(next);
      updateSummaryUI();
    });
  });

  // Direct numeric typing
  qtyInputs.forEach((input) => {
    input.addEventListener('input', () => {
      const parsed = parseInt(input.value, 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        input.value = '0';
      } else if (parsed > 200) {
        input.value = '200';
      }
      updateSummaryUI();
    });
  });

  // Payment method change updates COD fee & total live
  form.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
    radio.addEventListener('change', updateSummaryUI);
  });

  // Quick-add buttons on Section 05 Product Cards
  document.querySelectorAll('[data-quick-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const productId = btn.dataset.quickAdd;
      const input = form.querySelector(`.stepper-input[data-product-id="${productId}"]`);
      if (input) {
        const current = parseInt(input.value || '0', 10) || 0;
        input.value = String(Math.min(200, current + 1));
        updateSummaryUI();
        const product = DELIVERY_PRODUCTS.find((p) => p.id === productId);
        showToast(`已加入 1 碗「${product ? product.name : '碗粿'}」至預購單`);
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

  nameInput.addEventListener('input', () => setFieldError(nameErrorEl, false));
  phoneInput.addEventListener('input', () => setFieldError(phoneErrorEl, false));
  addressInput.addEventListener('input', () => setFieldError(addressErrorEl, false));

  function buildOrderCopyText(payload) {
    const itemLines = payload.items
      .filter((item) => item.qty > 0)
      .map((item) => `・${item.name} × ${item.qty} 碗（${formatTWD(item.lineTotal)}）`)
      .join('\n');

    const notesText = payload.notes ? payload.notes : '無';

    const lines = [
      '【南方米造 秈稻碗粿・線上宅配預購單】',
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
      `預估總金額：${formatTWD(payload.pricing.grandTotal)}`,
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

  if (fbMessengerLink) {
    fbMessengerLink.href = FB_PAGE_URL;
  }

  if (modalTrustpayLink) {
    modalTrustpayLink.href = TRUSTPAY_URL;
  }

  // Form submission
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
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
      return;
    }

    const paymentType = calc.paymentType;
    const paymentMethod =
      paymentType === 'bank_transfer'
        ? '銀行匯款（先匯款後出貨）'
        : paymentType === 'credit_card'
          ? '線上信用卡付款（待回報卡號後四碼）'
          : '黑貓冷藏貨到付款（另加收代收手續費 NT$ 60）';

    const orderId = generateOrderId();
    const payload = {
      orderId,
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

    try {
      await submitOrderPayload(payload);
    } catch (_) {
      // Static fallback: still allow confirmation modal even if future API is unavailable
    }

    latestOrderText = buildOrderCopyText(payload);
    latestGrandTotal = calc.grandTotal;
    modalOrderIdEl.textContent = orderId;
    modalSummaryTextEl.textContent = latestOrderText;

    if (paymentType === 'bank_transfer') {
      modalRemittanceBox.hidden = false;
      if (modalCreditCardBox) modalCreditCardBox.hidden = true;
      modalCodHint.hidden = true;
      if (fbMessengerLabel) fbMessengerLabel.textContent = '前往 FB 粉專私訊確認宅配日期';
    } else if (paymentType === 'credit_card') {
      modalRemittanceBox.hidden = true;
      if (modalCreditCardBox) modalCreditCardBox.hidden = false;
      modalCodHint.hidden = true;
      if (modalCcAmountEl) modalCcAmountEl.textContent = formatTWD(calc.grandTotal);
      if (modalCcOrderRefEl) modalCcOrderRefEl.textContent = `訂單編號 ${orderId}`;
      if (copyAmountBtn) copyAmountBtn.textContent = '複製金額';
      if (fbMessengerLabel) fbMessengerLabel.textContent = '前往 FB 粉專私訊回報卡號後四碼';
    } else {
      modalRemittanceBox.hidden = true;
      if (modalCreditCardBox) modalCreditCardBox.hidden = true;
      modalCodHint.hidden = false;
      if (fbMessengerLabel) fbMessengerLabel.textContent = '前往 FB 粉專私訊確認宅配日期';
    }

    openModal();
  });

  // Initial calculation on load
  updateSummaryUI();
});
