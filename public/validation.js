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
    const clean = value.replace(/\s|-/g, '');
    return /^[6-9]\d{9}$/.test(clean)
      ? null
      : 'Enter a valid 10-digit Indian mobile number.';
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
    return /^\d+$/.test(value.trim()) && parseInt(value) > 0
      ? null
      : 'Must be a positive whole number.';
  },

  password(value) {
    if (value.length < 8) return 'Password must be at least 8 characters.';
    return null;
  },

  strongPassword(value) {
    if (value.length < 8)           return 'Password must be at least 8 characters.';
    if (!/[A-Z]/.test(value))       return 'Include at least one uppercase letter.';
    if (!/[0-9]/.test(value))       return 'Include at least one number.';
    return null;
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
  attachLiveValidation('regName',     [Validators.required, Validators.minLength(2)]);
  attachLiveValidation('regPhone',    [Validators.required, Validators.phone]);
  attachLiveValidation('regLocation', [Validators.required, Validators.minLength(3)]);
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
      { id: 'regName',     rules: [Validators.required, Validators.minLength(2)] },
      { id: 'regPhone',    rules: [Validators.required, Validators.phone] },
      { id: 'regLocation', rules: [Validators.required, Validators.minLength(3)] },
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
      phone:    document.getElementById('regPhone').value.trim(),
      location: document.getElementById('regLocation').value.trim(),
      role,
    };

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
      showToast(error.message || 'Registration failed.', 'error');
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
    phoneInput.addEventListener('paste', () => setTimeout(sanitizePhone, 0));
    // Clean browser autofill artifacts when field gains focus.
    phoneInput.addEventListener('focus', sanitizePhone);
    sanitizePhone();
  }

  attachLiveValidation('loginPhone',    [Validators.required, Validators.phone]);
  attachLiveValidation('loginPassword', [Validators.required, Validators.minLength(8)]);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const rules = [
      { id: 'loginPhone',    rules: [Validators.required, Validators.phone] },
      { id: 'loginPassword', rules: [Validators.required, Validators.minLength(8)] },
    ];
    if (!validateForm(rules)) {
      showToast('Please enter valid credentials.', 'error');
      return;
    }

    const role = document.getElementById('roleInput')?.value || 'consumer';
    try {
      if (typeof api !== 'undefined') {
        const data = await api.login({
          phone: document.getElementById('loginPhone').value.trim(),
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
      showToast(error.message || 'Login failed.', 'error');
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

  attachLiveValidation('cropName',    [Validators.required, Validators.minLength(2)]);
  attachLiveValidation('cropPrice',   [Validators.required, Validators.positiveNumber]);
  attachLiveValidation('cropQty',     [Validators.required, Validators.integer]);
  attachLiveValidation('cropDesc',    [Validators.required, Validators.minLength(10)]);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const rules = [
      { id: 'cropName',  rules: [Validators.required, Validators.minLength(2)] },
      { id: 'cropPrice', rules: [Validators.required, Validators.positiveNumber] },
      { id: 'cropQty',   rules: [Validators.required, Validators.integer] },
      { id: 'cropDesc',  rules: [Validators.required, Validators.minLength(10)] },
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
      showToast(error.message || 'Could not save product.', 'error');
    }
  });
}

/* ── Order Checkout Validation ── */
function initCheckoutValidation() {
  const form = document.getElementById('checkoutForm');
  if (!form) return;

  attachLiveValidation('deliveryName',    [Validators.required, Validators.minLength(2)]);
  attachLiveValidation('deliveryPhone',   [Validators.required, Validators.phone]);
  attachLiveValidation('deliveryAddress', [Validators.required, Validators.minLength(10)]);
  attachLiveValidation('deliveryPincode', [Validators.required, Validators.pincode]);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const rules = [
      { id: 'deliveryName',    rules: [Validators.required, Validators.minLength(2)] },
      { id: 'deliveryPhone',   rules: [Validators.required, Validators.phone] },
      { id: 'deliveryAddress', rules: [Validators.required, Validators.minLength(10)] },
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
            phone: document.getElementById('deliveryPhone').value.trim(),
            address: document.getElementById('deliveryAddress').value.trim(),
            pincode: document.getElementById('deliveryPincode').value.trim(),
          }
        });
      }

      sessionStorage.setItem('sac_last_order', JSON.stringify({
        id: order?.id || generateOrderId(),
        items: getCart(),
        total: order?.total ?? (subtotal - discountAmount + (subtotal >= 500 ? 0 : 40)),
        name: document.getElementById('deliveryName').value.trim(),
        phone: document.getElementById('deliveryPhone').value.trim(),
        address: document.getElementById('deliveryAddress').value.trim(),
        pincode: document.getElementById('deliveryPincode').value.trim(),
        date: new Date().toISOString(),
      }));

      clearCart();
      if (typeof clearCartPromo === 'function') clearCartPromo();
      showToast('Order placed! Redirecting…', 'success');
      setTimeout(() => window.location.href = 'order.html', 900);
    } catch (error) {
      showToast(error.message || 'Failed to place order.', 'error');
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

/* ── Auto-init on DOM ready ── */
document.addEventListener('DOMContentLoaded', function () {
  initRegisterValidation();
  initLoginValidation();
  initAddProductValidation();
  initCheckoutValidation();
  initAdminLoginValidation();
  if (typeof initPasswordToggle === 'function') initPasswordToggle();
  if (typeof initRoleToggle === 'function')     initRoleToggle();
  if (typeof initImageUpload === 'function')    initImageUpload();
});
