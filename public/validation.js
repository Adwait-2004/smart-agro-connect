// ============================================
//  SMART AGRO CONNECT — validation.js
//  All form validation logic
// ============================================

/** Safe ?next= target for post-login redirect (same-site .html only). */
function readSafeNext(defaultPath = "dashboard.html") {
  try {
    const n = new URLSearchParams(window.location.search).get("next");
    if (!n || typeof n !== "string") return defaultPath;
    const t = n.trim();
    return /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.html$/.test(t) ? t : defaultPath;
  } catch (_e) {
    return defaultPath;
  }
}

/** Remove spaces, dashes and a +91 / 0 prefix so "98765 43210" and "9876543210" are the same number. */
function normalizePhone(value) {
  let v = String(value || '').replace(/[\s-]/g, '');
  if (/^\+91\d{10}$/.test(v)) v = v.slice(3);
  else if (/^0\d{10}$/.test(v)) v = v.slice(1);
  return v;
}

/* ── Field Validators ── */
const Validators = {
  required(value) {
    return value.trim().length > 0
      ? null
      : 'This field is required.';
  },

  minLength(min) {
    return value => value.trim().length >= min
      ? null
      : `Must be at least ${min} characters.`;
  },

  maxLength(max) {
    return value => value.trim().length <= max
      ? null
      : `Must not exceed ${max} characters.`;
  },

  phone(value) {
    const clean = normalizePhone(value);
    if (/[^\d]/.test(clean))     return 'Phone number can contain digits only (no letters or symbols).';
    if (clean.length < 10)        return `Phone number is too short: you entered ${clean.length} digit${clean.length === 1 ? '' : 's'}, we need 10.`;
    if (clean.length > 10)        return `Phone number is too long: you entered ${clean.length} digits, we need 10.`;
    if (!/^[6-9]/.test(clean))    return 'Indian mobile numbers start with 6, 7, 8 or 9.';
    return null;
  },

  personName(value) {
    return /^[\p{L}][\p{L}\p{M}\s.'-]*$/u.test(value.trim())
      ? null
      : 'Name can contain letters and spaces only (no numbers or symbols).';
  },

  maxValue(max, label = 'Value') {
    return value => {
      const n = parseFloat(value);
      return isNaN(n) || n <= max ? null : `${label} cannot be more than ${max.toLocaleString('en-IN')}.`;
    };
  },

  email(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      ? null
      : 'Enter a valid email address.';
  },

  numeric(value) {
    return /^\d+(\.\d+)?$/.test(value.trim())
      ? null
      : 'Must be a valid number.';
  },

  positiveNumber(value) {
    const n = parseFloat(value);
    if (isNaN(n))   return 'Must be a valid number.';
    if (n <= 0)     return 'Must be greater than zero.';
    return null;
  },

  integer(value) {
    const v = value.trim();
    if (/^\d+\.\d+$/.test(v)) return 'Quantity must be a whole number (no decimals).';
    return /^\d+$/.test(v) && parseInt(v, 10) > 0
      ? null
      : 'Enter a whole number greater than zero.';
  },

  password(value) {
    if (value.length < 8) return 'Password must be at least 8 characters.';
    return null;
  },

  strongPassword(value) {
    const missing = [];
    if (value.length < 8)     missing.push('8 or more characters');
    if (!/[A-Z]/.test(value)) missing.push('an uppercase letter');
    if (!/[0-9]/.test(value)) missing.push('a number');
    return missing.length ? 'Password still needs: ' + missing.join(', ') + '.' : null;
  },

  match(targetId, label = 'Passwords') {
    return value => {
      const target = document.getElementById(targetId);
      return target && target.value === value
        ? null
        : `${label} do not match.`;
    };
  },

  pincode(value) {
    return /^\d{6}$/.test(value.trim())
      ? null
      : 'Enter a valid 6-digit pincode.';
  },

  nonNegative(value) {
    const n = parseFloat(value);
    return !isNaN(n) && n >= 0
      ? null
      : 'Value cannot be negative.';
  },
};

/* ── Show / Hide Field Error ── */
function showFieldError(inputEl, message) {
  inputEl.classList.remove('success');
  inputEl.classList.add('error');
  let err = inputEl.parentElement.querySelector('.form-error');
  if (!err) {
    err = document.createElement('span');
    err.className = 'form-error';
    inputEl.insertAdjacentElement('afterend', err);
  }
  err.textContent = message;
  err.classList.add('show');
}

function clearFieldError(inputEl) {
  inputEl.classList.remove('error');
  inputEl.classList.add('success');
  const err = inputEl.parentElement.querySelector('.form-error');
  if (err) { err.textContent = ''; err.classList.remove('show'); }
}

function resetField(inputEl) {
  inputEl.classList.remove('error', 'success');
  const err = inputEl.parentElement.querySelector('.form-error');
  if (err) { err.textContent = ''; err.classList.remove('show'); }
}

/* ── Validate a Single Field ── */
function validateField(inputEl, rules) {
  const value = inputEl.value;
  for (const rule of rules) {
    const error = typeof rule === 'function' ? rule(value) : null;
    if (error) { showFieldError(inputEl, error); return false; }
  }
  clearFieldError(inputEl);
  return true;
}

/* ── Validate Entire Form ── */
function validateForm(fieldRules) {
  // fieldRules: Array of { id, rules: [fn, fn, …] }
  let allValid = true;
  for (const { id, rules } of fieldRules) {
    const el = document.getElementById(id);
    if (!el) continue;
    const ok = validateField(el, rules);
    if (!ok) allValid = false;
  }
  return allValid;
}

/* ── Attach Real-time Validation ── */
function attachLiveValidation(id, rules) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('blur', () => validateField(el, rules));
  el.addEventListener('input', () => {
    // Only clear error on input (validate fully on blur)
    if (el.classList.contains('error')) validateField(el, rules);
  });
}

/* ── Registration Form Validation ── */
function initRegisterValidation() {
  const form = document.getElementById('registerForm');
  if (!form) return;

  const pwdInput = document.getElementById('regPassword');

  // Live password strength
  if (pwdInput) {
    pwdInput.addEventListener('input', function () {
      if (typeof checkPasswordStrength === 'function') checkPasswordStrength(this.value);
    });
  }

  // Live validation
  attachLiveValidation('regName',     [Validators.required, Validators.minLength(2), Validators.maxLength(80), Validators.personName]);
  attachLiveValidation('regPhone',    [Validators.required, Validators.phone]);
  attachLiveValidation('regLocation', [Validators.required, Validators.minLength(3), Validators.maxLength(150)]);
  attachLiveValidation('regPassword', [Validators.required, Validators.strongPassword]);
  attachLiveValidation('regConfirm',  [Validators.required, Validators.match('regPassword')]);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();

    const terms = document.getElementById('agreeTerms');
    const termsErr = document.getElementById('termsError');
    if (terms && !terms.checked) {
      if (termsErr) {
        termsErr.textContent = 'You must agree to the terms to continue.';
        termsErr.classList.add('show');
      }
      showToast('Please accept Terms & Privacy Policy.', 'error');
      return;
    }
    if (termsErr) termsErr.classList.remove('show');

    const rules = [
      { id: 'regName',     rules: [Validators.required, Validators.minLength(2), Validators.maxLength(80), Validators.personName] },
      { id: 'regPhone',    rules: [Validators.required, Validators.phone] },
      { id: 'regLocation', rules: [Validators.required, Validators.minLength(3), Validators.maxLength(150)] },
      { id: 'regPassword', rules: [Validators.required, Validators.strongPassword] },
      { id: 'regConfirm',  rules: [Validators.required, Validators.match('regPassword')] },
    ];

    if (!validateForm(rules)) {
      showToast('Please fix the errors above.', 'error');
      return;
    }

    const role = document.getElementById('roleInput')?.value || 'consumer';
    const user = {
      name:     document.getElementById('regName').value.trim(),
      phone:    normalizePhone(document.getElementById('regPhone').value),
      location: document.getElementById('regLocation').value.trim(),
      role,
    };

    const regBtn = form.querySelector('[type="submit"]');
    const regBtnText = regBtn ? regBtn.textContent : '';
    if (regBtn) { regBtn.disabled = true; regBtn.textContent = 'Creating account…'; }

    try {
      if (typeof api !== 'undefined') {
        const data = await api.register({
          ...user,
          password: document.getElementById('regPassword').value
        });
        localStorage.setItem('sac_token', data.token);
        setCurrentUser(data.user);
      } else {
        setCurrentUser(user);
      }
      showToast('Account created! Redirecting…', 'success');
      setTimeout(() => {
        window.location.href = readSafeNext('dashboard.html');
      }, 1000);
    } catch (error) {
      if (regBtn) { regBtn.disabled = false; regBtn.textContent = regBtnText; }
      if (error && error.status === 409) {
        showFieldError(document.getElementById('regPhone'), 'This number is already registered. Try logging in instead.');
      }
      handleApiError(error, 'Registration failed. Please try again.');
    }
  });
}

/* ── Login Form Validation ── */
function initLoginValidation() {
  const form = document.getElementById('loginForm');
  if (!form) return;
  const phoneInput = document.getElementById('loginPhone');

  if (phoneInput) {
    const sanitizePhone = () => {
      phoneInput.value = (phoneInput.value || '').replace(/\D/g, '').slice(0, 10);
    };
    phoneInput.addEventListener('input', sanitizePhone);
    // Pasting (Ctrl+V) is handled by initPasteCleanup(), which understands +91 / spaces.
    // Clean browser autofill artifacts when field gains focus.
    phoneInput.addEventListener('focus', sanitizePhone);
    sanitizePhone();
  }

  attachLiveValidation('loginPhone',    [Validators.required, Validators.phone]);
  attachLiveValidation('loginPassword', [Validators.required]);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const rules = [
      { id: 'loginPhone',    rules: [Validators.required, Validators.phone] },
      { id: 'loginPassword', rules: [Validators.required] },
    ];
    if (!validateForm(rules)) {
      showToast('Please enter valid credentials.', 'error');
      return;
    }

    const role = document.getElementById('roleInput')?.value || 'consumer';
    const loginBtn = form.querySelector('[type="submit"]');
    const loginBtnText = loginBtn ? loginBtn.textContent : '';
    if (loginBtn) { loginBtn.disabled = true; loginBtn.textContent = 'Signing in…'; }
    try {
      if (typeof api !== 'undefined') {
        const data = await api.login({
          phone: normalizePhone(document.getElementById('loginPhone').value),
          password: document.getElementById('loginPassword').value,
          role
        });
        localStorage.setItem('sac_token', data.token);
        setCurrentUser(data.user);
      } else {
        setCurrentUser({
          name: 'User',
          phone: document.getElementById('loginPhone').value.trim(),
          role,
        });
      }

      showToast('Login successful! Redirecting…', 'success');
      setTimeout(() => {
        window.location.href = readSafeNext('dashboard.html');
      }, 900);
    } catch (error) {
      if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = loginBtnText; }
      handleApiError(error, 'Login failed. Please try again.');
    }
  });
}

/* ── Add Product Form Validation ── */
function initAddProductValidation() {
  const form = document.getElementById('addProductForm');
  if (!form) return;

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read image file'));
      reader.readAsDataURL(file);
    });
  }

  const priceRules = [Validators.required, Validators.positiveNumber, Validators.maxValue(100000, 'Price')];
  const qtyRules   = [Validators.required, Validators.integer, Validators.maxValue(100000, 'Quantity')];
  const nameRules  = [Validators.required, Validators.minLength(2), Validators.maxLength(120)];
  const descRules  = [Validators.required, Validators.minLength(10), Validators.maxLength(1000)];
  attachLiveValidation('cropName',    nameRules);
  attachLiveValidation('cropPrice',   priceRules);
  attachLiveValidation('cropQty',     qtyRules);
  attachLiveValidation('cropDesc',    descRules);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const rules = [
      { id: 'cropName',  rules: nameRules },
      { id: 'cropPrice', rules: priceRules },
      { id: 'cropQty',   rules: qtyRules },
      { id: 'cropDesc',  rules: descRules },
    ];
    if (!validateForm(rules)) {
      showToast('Please correct the highlighted fields.', 'error');
      return;
    }

    const submitBtn = form.querySelector('[type="submit"]');
    const origText = submitBtn.textContent;
    submitBtn.textContent = 'Saving…';
    submitBtn.disabled = true;

    try {
      const previewImage = document.getElementById('imgPreview');
      const fileInput = document.getElementById('imageUpload');
      const selectedFile = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
      const MAX_BYTES = 5 * 1024 * 1024; // 5MB

      if (selectedFile && selectedFile.size > MAX_BYTES) {
        showToast('Image too large. Please upload up to 5MB.', 'error');
        submitBtn.textContent = origText;
        submitBtn.disabled = false;
        return;
      }

      // Ensure first-time selection is available before submit (avoids "upload twice" issue)
      if (selectedFile && previewImage && (!previewImage.getAttribute('src') || !previewImage.src)) {
        try {
          const dataUrl = await readFileAsDataUrl(selectedFile);
          if (dataUrl) {
            previewImage.src = dataUrl;
            previewImage.style.display = 'block';
          }
        } catch (_err) {
          // If image read fails, continue without image
        }
      }

      const uploadedImage = previewImage && previewImage.src && previewImage.style.display !== 'none'
              && previewImage.getAttribute('src')
        ? previewImage.src
        : '';

      const editEl = document.getElementById('editProductId');
      const editIdRaw = editEl && editEl.value ? editEl.value.trim() : '';
      const editId = editIdRaw ? Number(editIdRaw) : NaN;
      const isEdit = Number.isFinite(editId) && editId > 0;

      if (typeof api !== 'undefined') {
        const cat = document.getElementById('cropCategory').value || 'other';
        const emoji = (typeof CATEGORY_EMOJIS !== 'undefined' && CATEGORY_EMOJIS[cat]) ? CATEGORY_EMOJIS[cat] : '🌾';
        const payload = {
          name: document.getElementById('cropName').value.trim(),
          category: cat,
          price: Number(document.getElementById('cropPrice').value),
          qty: Number(document.getElementById('cropQty').value),
          unit: document.getElementById('cropUnit').value || 'kg',
          emoji,
          image: uploadedImage || null,
          desc: document.getElementById('cropDesc').value.trim()
        };

        if (isEdit) {
          await api.updateProduct(editId, payload);
          showToast('Product updated successfully! 🌾', 'success');
          form.dispatchEvent(new CustomEvent('sac-product-saved', { bubbles: true, detail: { edit: true } }));
        } else {
          const createdProduct = await api.createProduct(payload);
          showToast('Product listed successfully! 🌾', 'success');
          form.dispatchEvent(new CustomEvent('sac-product-saved', { bubbles: true, detail: { edit: false } }));
          form.reset();
          if (editEl) editEl.value = '';
          document.querySelectorAll('.form-control').forEach(resetField);
          const preview = document.querySelector('.upload-preview');
          if (preview) { preview.style.display = 'none'; preview.src = ''; }
          const uploadText = document.querySelector('.upload-box p');
          if (uploadText) uploadText.textContent = 'Click to upload or drag & drop';
          if (typeof setAddProductPageChrome === 'function') setAddProductPageChrome('add');
        }
      } else if (!isEdit) {
        showToast('Product listed (demo — connect API to persist).', 'success');
        form.dispatchEvent(new CustomEvent('sac-product-saved', { bubbles: true, detail: { edit: false } }));
        form.reset();
        document.querySelectorAll('.form-control').forEach(resetField);
        const preview = document.querySelector('.upload-preview');
        if (preview) { preview.style.display = 'none'; preview.src = ''; }
        const uploadText = document.querySelector('.upload-box p');
        if (uploadText) uploadText.textContent = 'Click to upload or drag & drop';
      } else {
        showToast('Cannot update — API not available.', 'error');
        submitBtn.textContent = origText;
        submitBtn.disabled = false;
        return;
      }

      submitBtn.textContent = origText;
      submitBtn.disabled = false;
    } catch (error) {
      submitBtn.textContent = origText;
      submitBtn.disabled = false;
      handleApiError(error, 'Could not save the product. Please try again.');
    }
  });
}

/* ── Order Checkout Validation ── */
function initCheckoutValidation() {
  const form = document.getElementById('checkoutForm');
  if (!form) return;

  attachLiveValidation('deliveryName',    [Validators.required, Validators.minLength(2), Validators.maxLength(100), Validators.personName]);
  attachLiveValidation('deliveryPhone',   [Validators.required, Validators.phone]);
  attachLiveValidation('deliveryAddress', [Validators.required, Validators.minLength(10), Validators.maxLength(300)]);
  attachLiveValidation('deliveryPincode', [Validators.required, Validators.pincode]);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const rules = [
      { id: 'deliveryName',    rules: [Validators.required, Validators.minLength(2), Validators.maxLength(100), Validators.personName] },
      { id: 'deliveryPhone',   rules: [Validators.required, Validators.phone] },
      { id: 'deliveryAddress', rules: [Validators.required, Validators.minLength(10), Validators.maxLength(300)] },
      { id: 'deliveryPincode', rules: [Validators.required, Validators.pincode] },
    ];
    if (!validateForm(rules)) {
      showToast('Please fill in all delivery details correctly.', 'error');
      return;
    }
    if (getCart().length === 0) {
      showToast('Your cart is empty!', 'warning');
      return;
    }

    // An order can only be saved for a logged-in user. Never show a fake "Order placed!".
    if (!localStorage.getItem('sac_token')) {
      showToast('Please log in to place your order. Your cart will be kept.', 'warning', 4500);
      setTimeout(() => { window.location.href = 'login.html?next=order.html'; }, 1200);
      return;
    }

    const orderBtn = form.querySelector('[type="submit"]');
    const orderBtnText = orderBtn ? orderBtn.textContent : '';
    if (orderBtn) { orderBtn.disabled = true; orderBtn.textContent = 'Placing order…'; }

    try {
      let order = null;
      const subtotal = getCartTotal();
      const promo = typeof getCartPromo === 'function' ? getCartPromo() : null;
      const discountPercent = promo ? Number(promo.discountPercent) : 0;
      const discountAmount = promo ? Math.floor(subtotal * (discountPercent / 100)) : 0;
      if (typeof api !== 'undefined' && localStorage.getItem('sac_token')) {
        order = await api.createOrder({
          items: getCart(),
          payment: document.querySelector('input[name="payment"]:checked')?.value || 'cod',
          promo: promo ? { code: promo.code, discountPercent } : null,
          delivery: {
            name: document.getElementById('deliveryName').value.trim(),
            phone: normalizePhone(document.getElementById('deliveryPhone').value),
            address: document.getElementById('deliveryAddress').value.trim(),
            pincode: document.getElementById('deliveryPincode').value.trim(),
          }
        });
      }

      // Online payment: open the (mock) payment window. Cash on delivery skips this.
      let paymentRef = '';
      if (order && order.paymentStatus === 'pending') {
        if (typeof MockPay === 'undefined') throw new Error('Payment window failed to load. Please refresh and try again.');
        const payResult = await MockPay.open({ orderCode: order.id, method: order.payment, amount: order.total });
        if (!payResult.paid) {
          // Customer closed the window: cancel the unpaid order (stock is restored); the cart is kept.
          try { await api.cancelPayment(order.id); } catch (_e) { /* the server also expires unpaid orders */ }
          if (orderBtn) { orderBtn.disabled = false; orderBtn.textContent = orderBtnText; }
          showToast('Payment cancelled. Your cart is still saved.', 'warning', 4500);
          return;
        }
        paymentRef = payResult.reference;
      }

      // Save everything the confirmation page needs (it must be read BEFORE the cart is cleared).
      const cartNow = getCart();
      const savedItems = (order && Array.isArray(order.items) && order.items.length ? order.items : cartNow)
        .map(i => ({
          ...i,
          emoji: i.emoji || (cartNow.find(c => String(c.id) === String(i.id)) || {}).emoji || '🌾',
        }));
      const chosenPayment = document.querySelector('input[name="payment"]:checked')?.value || 'cod';
      sessionStorage.setItem('sac_last_order', JSON.stringify({
        id: order?.id || generateOrderId(),
        items: savedItems,
        subtotal: order?.subtotal ?? subtotal,
        discount: order?.discount ?? discountAmount,
        deliveryCharge: order?.deliveryCharge ?? (subtotal >= 500 ? 0 : 40),
        total: order?.total ?? (subtotal - discountAmount + (subtotal >= 500 ? 0 : 40)),
        promoCode: promo ? promo.code : '',
        payment: chosenPayment,
        paymentRef,
        name: document.getElementById('deliveryName').value.trim(),
        phone: normalizePhone(document.getElementById('deliveryPhone').value),
        address: document.getElementById('deliveryAddress').value.trim(),
        pincode: document.getElementById('deliveryPincode').value.trim(),
        date: new Date().toISOString(),
      }));

      clearCart();
      if (typeof clearCartPromo === 'function') clearCartPromo();
      showToast('Order placed! Redirecting…', 'success');
      setTimeout(() => window.location.href = 'order.html', 900);
    } catch (error) {
      if (orderBtn) { orderBtn.disabled = false; orderBtn.textContent = orderBtnText; }
      handleApiError(error, 'Could not place your order. Please try again.');
    }
  });
}

/* ── Admin Login Validation ── */
function initAdminLoginValidation() {
  const form = document.getElementById('adminLoginForm');
  if (!form) return;

  attachLiveValidation('adminEmail',    [Validators.required, Validators.email]);
  attachLiveValidation('adminPassword', [Validators.required, Validators.minLength(6)]);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    const rules = [
      { id: 'adminEmail',    rules: [Validators.required, Validators.email] },
      { id: 'adminPassword', rules: [Validators.required, Validators.minLength(6)] },
    ];
    if (!validateForm(rules)) { showToast('Invalid credentials.', 'error'); return; }

    const email = document.getElementById('adminEmail').value.trim();
    const pwd   = document.getElementById('adminPassword').value;
    // Demo check
    if (email === 'admin@agro.com' && pwd === 'Admin@123') {
      setCurrentUser({ name: 'Admin', role: 'admin', email });
      showToast('Welcome, Admin! Redirecting…', 'success');
      setTimeout(() => { window.location.href = 'dashboard.html'; }, 900);
    } else {
      showToast('Incorrect email or password.', 'error');
      showFieldError(document.getElementById('adminPassword'), 'Incorrect credentials.');
    }
  });
}

/* ── Clean up pasted (Ctrl+V) phone numbers and pincodes ── */
function initPasteCleanup() {
  const clean = {
    // "+91 98765 43210", "098765-43210", "98765 43210" all become 9876543210
    phone:   t => normalizePhone(t).replace(/\D/g, '').slice(0, 10),
    pincode: t => String(t).replace(/\D/g, '').slice(0, 6),
  };
  const map = {
    loginPhone: 'phone', regPhone: 'phone', deliveryPhone: 'phone',
    deliveryPincode: 'pincode',
  };
  Object.keys(map).forEach(id => {
    const el = document.getElementById(id);
    if (!el || el.dataset.pasteBound === '1') return;
    el.dataset.pasteBound = '1';
    // The browser's maxlength would cut "+91 98765 43210" before we can clean it.
    el.removeAttribute('maxlength');
    el.addEventListener('paste', e => {
      const text = (e.clipboardData || window.clipboardData).getData('text');
      e.preventDefault();
      el.value = clean[map[id]](text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Typing is still limited to the right length.
    const max = map[id] === 'phone' ? 10 : 6;
    el.addEventListener('input', () => {
      if (el.value.length > max && !/[+\s-]/.test(el.value)) el.value = el.value.slice(0, max);
    });
  });
}

/* ── Auto-init on DOM ready ── */
document.addEventListener('DOMContentLoaded', function () {
  initRegisterValidation();
  initLoginValidation();
  initAddProductValidation();
  initCheckoutValidation();
  initAdminLoginValidation();
  initPasteCleanup();
  if (typeof initPasswordToggle === 'function') initPasswordToggle();
  if (typeof initRoleToggle === 'function')     initRoleToggle();
  if (typeof initImageUpload === 'function')    initImageUpload();
});
