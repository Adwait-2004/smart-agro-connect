// ============================================
//  SMART AGRO CONNECT — main.js
//  General app logic: nav, cart, filters, UI
// ============================================

/* ── Hamburger / Mobile Menu ── */
document.addEventListener('DOMContentLoaded', async function () {
  // 1. Draw the correct navbar right away from the saved session.
  renderNavbarAuthLinks();
  initNavbar();
  initNavbarAuthUI();
  initCartBadge();
  initFilterChips();
  initToasts();
  initModals();
  highlightActiveNav();
  document.documentElement.classList.remove('nav-pending');

  // 2. Check with the server in the background; redraw only if something changed.
  const before = JSON.stringify(getCurrentUser());
  await syncAuthSession();
  if (JSON.stringify(getCurrentUser()) !== before) {
    renderNavbarAuthLinks();
    highlightActiveNav();
  }
});

function initNavbar() {
  const hamburger = document.querySelector('.hamburger');
  const mobileMenu = document.querySelector('.mobile-menu');
  if (!hamburger || !mobileMenu) return;

  hamburger.addEventListener('click', function () {
    mobileMenu.classList.toggle('open');
    // animate bars
    const bars = hamburger.querySelectorAll('span');
    const isOpen = mobileMenu.classList.contains('open');
    if (isOpen) {
      bars[0].style.transform = 'rotate(45deg) translate(5px, 5px)';
      bars[1].style.opacity = '0';
      bars[2].style.transform = 'rotate(-45deg) translate(5px, -5px)';
    } else {
      bars[0].style.transform = '';
      bars[1].style.opacity = '';
      bars[2].style.transform = '';
    }
  });

  // Close menu on outside click
  document.addEventListener('click', function (e) {
    if (!hamburger.contains(e.target) && !mobileMenu.contains(e.target)) {
      mobileMenu.classList.remove('open');
      hamburger.querySelectorAll('span').forEach(b => {
        b.style.transform = '';
        b.style.opacity = '';
      });
    }
  });
}

/** Sync sessionStorage user from JWT via GET /auth/user **/
async function syncAuthSession() {
  const token = localStorage.getItem('sac_token');
  if (!token) return null;
  if (typeof api === 'undefined' || typeof api.getAuthUser !== 'function') return getCurrentUser();
  try {
    const user = await api.getAuthUser();
    setCurrentUser(user);
    return user;
  } catch (err) {
    // Keep local session on transient/network errors so navbar does not flicker to guest links.
    // Only clear auth when backend explicitly says token is invalid/expired.
    const message = String((err && err.message) || '').toLowerCase();
    const isAuthFailure =
      (err && err.sessionExpired) ||
      message.includes('invalid or expired token') ||
      message.includes('missing auth token');
    if (isAuthFailure) {
      localStorage.removeItem('sac_token');
      clearCurrentUser();
      return null;
    }
    return getCurrentUser();
  }
}

/** Home + Marketplace; guest → Login/Register; user → Dashboard + Logout */
function renderNavbarAuthLinks() {
  const ul = document.querySelector('.navbar .nav-links');
  const mobile = document.querySelector('.navbar .mobile-menu');
  if (!ul) return;

  const user = getCurrentUser();
  const current = window.location.pathname.split('/').pop() || 'index.html';

  function appendLink(parent, href, text, isActive) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = href;
    a.textContent = text;
    if (isActive) a.classList.add('active');
    li.appendChild(a);
    parent.appendChild(li);
    return a;
  }

  ul.innerHTML = '';
  appendLink(ul, 'index.html', 'Home', current === 'index.html');
  appendLink(ul, 'products.html', 'Marketplace', current === 'products.html');

  if (!user) {
    appendLink(ul, 'login.html', 'Login', current === 'login.html');
    appendLink(ul, 'register.html', 'Register', current === 'register.html');
  } else {
    appendLink(ul, 'dashboard.html', 'Dashboard', current === 'dashboard.html');
    const loA = appendLink(ul, '#', 'Logout', false);
    loA.addEventListener('click', (e) => {
      e.preventDefault();
      logoutUser();
    });
  }

  if (mobile) {
    mobile.innerHTML = '';
    const rows = [
      ['index.html', '🏠 Home'],
      ['products.html', '🛒 Marketplace']
    ];
    if (!user) {
      rows.push(['login.html', '🔑 Login'], ['register.html', '✍ Register']);
    } else {
      rows.push(['dashboard.html', '📊 Dashboard']);
    }
    rows.push(['cart.html', '🛒 Cart']);
    if (user) {
      rows.push(['#', '🚪 Logout']);
    }
    rows.forEach(([href, label]) => {
      const a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      if (href === '#') {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          logoutUser();
        });
      }
      if (current && href.endsWith('.html') && href === current) {
        a.classList.add('active');
      }
      mobile.appendChild(a);
    });
  }
}

/* ── Navbar actions: cart only (auth links live in .nav-links) ── */
function initNavbarAuthUI() {
  const navActions = document.querySelector('.navbar .nav-actions');
  if (!navActions) return;

  const cartBadge = navActions.querySelector('.cart-badge');
  [...navActions.children].forEach(child => {
    if (cartBadge && child === cartBadge) return;
    child.remove();
  });
}

/* ── Highlight Active Nav Link ── */
function highlightActiveNav() {
  const current = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-links a, .mobile-menu a').forEach(link => {
    const href = link.getAttribute('href');
    if (href === current) link.classList.add('active');
  });
}

/* ── Cart Badge Counter ── */
function initCartBadge() {
  updateCartBadge();
}

function updateCartBadge() {
  const badge = document.querySelector('.cart-badge .badge');
  if (!badge) return;
  const cart = getCart();
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  badge.textContent = count > 99 ? '99+' : count;
  badge.style.display = count === 0 ? 'none' : 'flex';
}

/* ── LocalStorage Cart ── */
function getCart() {
  try { return JSON.parse(localStorage.getItem('sac_cart') || '[]'); }
  catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem('sac_cart', JSON.stringify(cart));
  updateCartBadge();
}

function addToCart(product) {
  const user = getCurrentUser();
  if (!user) {
    showToast('Please create an account to add items to cart.', 'warning');
    const next = encodeURIComponent(window.location.pathname.split('/').pop() || 'products.html');
    setTimeout(() => {
      window.location.href = `register.html?next=${next}`;
    }, 600);
    return;
  }
  const cart = getCart();
  const idx = cart.findIndex(i => i.id === product.id);
  if (idx >= 0) {
    cart[idx].qty += 1;
  } else {
    cart.push({ ...product, qty: 1 });
  }
  saveCart(cart);
  showToast('🛒 ' + product.name + ' added to cart!', 'success');
}

function removeFromCart(productId) {
  const cart = getCart().filter(i => i.id !== productId);
  saveCart(cart);
}

function updateQty(productId, delta) {
  const cart = getCart();
  const idx = cart.findIndex(i => i.id === productId);
  if (idx < 0) return;
  cart[idx].qty = Math.max(1, cart[idx].qty + delta);
  saveCart(cart);
  return cart[idx].qty;
}

function clearCart() {
  saveCart([]);
}

function getCartTotal() {
  return getCart().reduce((sum, item) => sum + item.price * item.qty, 0);
}

/* ── Promo State ── */
const SAC_PROMO_STORAGE_KEY = 'sac_cart_promo';

function getCartPromo() {
  try {
    const promo = JSON.parse(localStorage.getItem(SAC_PROMO_STORAGE_KEY) || 'null');
    if (!promo || typeof promo !== 'object') return null;
    if (!promo.applied || !promo.code) return null;
    const discountPercent = Number(promo.discountPercent);
    if (!Number.isFinite(discountPercent) || discountPercent <= 0) return null;
    return {
      applied: true,
      code: String(promo.code).toUpperCase(),
      discountPercent
    };
  } catch (_e) {
    return null;
  }
}

function setCartPromo(promo) {
  if (!promo || !promo.applied) {
    localStorage.removeItem(SAC_PROMO_STORAGE_KEY);
    return;
  }
  const payload = {
    applied: true,
    code: String(promo.code || '').toUpperCase(),
    discountPercent: Number(promo.discountPercent) || 0
  };
  if (!payload.code || payload.discountPercent <= 0) {
    localStorage.removeItem(SAC_PROMO_STORAGE_KEY);
    return;
  }
  localStorage.setItem(SAC_PROMO_STORAGE_KEY, JSON.stringify(payload));
}

function clearCartPromo() {
  localStorage.removeItem(SAC_PROMO_STORAGE_KEY);
}

/* ── Filter Chips ── */
function initFilterChips() {
  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', function () {
      // If belongs to a group, deactivate siblings
      const group = this.dataset.group;
      if (group) {
        document.querySelectorAll(`.filter-chip[data-group="${group}"]`)
          .forEach(c => c.classList.remove('active'));
      }
      this.classList.toggle('active');
      if (typeof filterProducts === 'function') filterProducts();
    });
  });
}

/* ── Toast Notifications ── */
let toastContainer = null;

function initToasts() {
  toastContainer = document.querySelector('.toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
}

function showToast(message, type = 'info', duration = 3000) {
  if (!toastContainer) initToasts();
  const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  const iconEl = document.createElement('span');
  iconEl.textContent = icons[type] || 'ℹ';
  const textEl = document.createElement('span');
  textEl.textContent = message;
  toast.appendChild(iconEl);
  toast.appendChild(textEl);

  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'slideUp 0.3s ease reverse';
    setTimeout(() => toast.remove(), 280);
  }, duration);
}

/* ── Modals ── */
function initModals() {
  document.querySelectorAll('[data-modal]').forEach(trigger => {
    trigger.addEventListener('click', function () {
      const target = document.getElementById(this.dataset.modal);
      if (target) openModal(target);
    });
  });
  document.querySelectorAll('.modal-close, [data-modal-close]').forEach(btn => {
    btn.addEventListener('click', function () {
      const overlay = this.closest('.modal-overlay');
      if (overlay) closeModal(overlay);
    });
  });
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', function (e) {
      if (e.target === this) closeModal(this);
    });
  });
}

function openModal(overlayOrId) {
  const overlay = typeof overlayOrId === 'string'
    ? document.getElementById(overlayOrId)
    : overlayOrId;
  if (overlay) {
    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function closeModal(overlayOrId) {
  const overlay = typeof overlayOrId === 'string'
    ? document.getElementById(overlayOrId)
    : overlayOrId;
  if (overlay) {
    overlay.classList.remove('open');
    document.body.style.overflow = '';
  }
}

/* ── Password Toggle ── */
const EYE_OPEN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF  = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

function initPasswordToggle() {
  document.querySelectorAll('.pwd-toggle').forEach(btn => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.innerHTML = EYE_OPEN;
    btn.setAttribute('aria-label', 'Show password');
    btn.addEventListener('click', function () {
      const input = document.querySelector(this.dataset.target);
      if (!input) return;
      const isText = input.type === 'text';
      input.type = isText ? 'password' : 'text';
      this.innerHTML = isText ? EYE_OPEN : EYE_OFF;
      this.setAttribute('aria-label', isText ? 'Show password' : 'Hide password');
    });
  });
}

/* ── Password Strength ── */
function checkPasswordStrength(password) {
  const fill = document.querySelector('.pwd-strength-fill');
  const text = document.querySelector('.pwd-strength-text');
  if (!fill || !text) return;

  let score = 0;
  if (password.length >= 8)  score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  const levels = [
    { pct: 0,   color: '#ccc',             label: '' },
    { pct: 25,  color: 'var(--error)',      label: 'Weak' },
    { pct: 50,  color: 'var(--warning)',    label: 'Fair' },
    { pct: 75,  color: 'var(--green-light)',label: 'Good' },
    { pct: 100, color: 'var(--green-main)', label: 'Strong' },
  ];
  const lvl = levels[score];
  fill.style.width  = lvl.pct + '%';
  fill.style.background = lvl.color;
  text.textContent  = lvl.label;
  text.style.color  = lvl.color;
}

/* ── Image Upload Preview ── */
function initImageUpload() {
  const uploadInput = document.getElementById('imageUpload');
  const uploadBox   = document.querySelector('.upload-box');
  const preview     = document.querySelector('.upload-preview');
  if (!uploadInput) return;

  // Guard: this function is called from more than one place, so only bind once.
  if (uploadInput.dataset.bound === '1') return;
  uploadInput.dataset.bound = '1';

  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const MAX_BYTES = 5 * 1024 * 1024; // 5MB (matches UI)

  function resetUpload() {
    uploadInput.value = '';
    if (preview) { preview.style.display = 'none'; preview.src = ''; }
    const uploadText = uploadBox && uploadBox.querySelector('p');
    if (uploadText) uploadText.textContent = 'Click to upload or drag & drop';
  }

  uploadBox && uploadBox.addEventListener('click', () => uploadInput.click());

  uploadInput.addEventListener('change', function () {
    if (!this.files || !this.files[0]) return;
    const file = this.files[0];

    if (!ALLOWED_TYPES.includes(file.type)) {
      showToast('Please choose a JPG, PNG, WEBP or GIF image.', 'error');
      resetUpload();
      return;
    }
    if (file.size > MAX_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      showToast('This image is ' + mb + ' MB. Please choose one under 5 MB.', 'error');
      resetUpload();
      return;
    }

    const reader = new FileReader();
    reader.onload = e => {
      if (preview) {
        preview.src = e.target.result;
        preview.style.display = 'block';
      }
      const uploadText = uploadBox && uploadBox.querySelector('p');
      if (uploadText) uploadText.textContent = '✓ ' + file.name;
    };
    reader.onerror = () => {
      showToast('Could not read this image. Please try another file.', 'error');
      resetUpload();
    };
    reader.readAsDataURL(file);
  });

  // Drag & drop
  if (uploadBox) {
    uploadBox.addEventListener('dragover', e => {
      e.preventDefault();
      uploadBox.style.borderColor = 'var(--green-main)';
    });
    uploadBox.addEventListener('dragleave', () => {
      uploadBox.style.borderColor = '';
    });
    uploadBox.addEventListener('drop', e => {
      e.preventDefault();
      uploadBox.style.borderColor = '';
      const file = e.dataTransfer.files[0];
      if (!file) return;
      if (ALLOWED_TYPES.includes(file.type)) {
        const dt = new DataTransfer();
        dt.items.add(file);
        uploadInput.files = dt.files;
        uploadInput.dispatchEvent(new Event('change'));
      } else {
        showToast('Only JPG, PNG, WEBP or GIF images can be uploaded.', 'error');
      }
    });
  }
}

/* ── Role Toggle (Login / Register) ── */
function initRoleToggle() {
  const roleBtns = document.querySelectorAll('.role-btn');
  const roleInput = document.getElementById('roleInput');
  roleBtns.forEach(btn => {
    btn.addEventListener('click', function () {
      roleBtns.forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      if (roleInput) roleInput.value = this.dataset.role;
      // Update form fields if needed
      const farmerFields = document.querySelectorAll('.farmer-only');
      farmerFields.forEach(f => {
        f.style.display = this.dataset.role === 'farmer' ? '' : 'none';
      });
    });
  });
}

/* ── Simple Search Filter (Product Listing) ── */
function initSearch() {
  const searchInput = document.getElementById('searchInput');
  if (!searchInput) return;
  searchInput.addEventListener('input', debounce(filterProducts, 300));
}

function filterProducts() {
  const query = (document.getElementById('searchInput')?.value || '').toLowerCase();
  const activeCategory = document.querySelector('.filter-chip[data-group="category"].active')?.dataset.value || 'all';
  const sortVal = document.getElementById('sortSelect')?.value || 'default';
  const cards = document.querySelectorAll('.product-card[data-name]');

  let visible = [];
  cards.forEach(card => {
    const name = card.dataset.name.toLowerCase();
    const cat  = card.dataset.category || '';
    const matchSearch = name.includes(query);
    const matchCat    = activeCategory === 'all' || cat === activeCategory;
    card.style.display = (matchSearch && matchCat) ? '' : 'none';
    if (matchSearch && matchCat) visible.push(card);
  });

  // Sort
  const grid = document.querySelector('.products-grid');
  if (grid && sortVal !== 'default' && visible.length) {
    visible.sort((a, b) => {
      const pA = parseFloat(a.dataset.price || 0);
      const pB = parseFloat(b.dataset.price || 0);
      if (sortVal === 'price-asc')  return pA - pB;
      if (sortVal === 'price-desc') return pB - pA;
      return 0;
    });
    visible.forEach(c => grid.appendChild(c));
  }

  // Show empty state
  const empty = document.getElementById('emptyState');
  if (empty) empty.style.display = visible.length === 0 ? 'block' : 'none';
}

/* ── Order ID Generator ── */
function generateOrderId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let id = 'SAC-';
  for (let i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

/* ── LocalStorage User Session ── */
function getCurrentUser() {
  try {
    const fromTab = sessionStorage.getItem('sac_user');
    if (fromTab) return JSON.parse(fromTab);
    // New tab / reopened browser: reuse the saved copy so the navbar is right on first paint.
    if (localStorage.getItem('sac_token')) {
      return JSON.parse(localStorage.getItem('sac_user_cache') || 'null');
    }
    return null;
  } catch { return null; }
}

function setCurrentUser(user) {
  const json = JSON.stringify(user);
  sessionStorage.setItem('sac_user', json);
  try { localStorage.setItem('sac_user_cache', json); } catch (_e) { /* storage full: fine */ }
}

function clearCurrentUser() {
  sessionStorage.removeItem('sac_user');
  try { localStorage.removeItem('sac_user_cache'); } catch (_e) { /* ignore */ }
}

function getProductImageMap() {
  try { return JSON.parse(localStorage.getItem('sac_product_images') || '{}'); }
  catch { return {}; }
}

function saveProductImageMapping(productId, imageDataUrl) {
  if (!productId || !imageDataUrl) return;
  const imageMap = getProductImageMap();
  imageMap[String(productId)] = imageDataUrl;
  try {
    localStorage.setItem('sac_product_images', JSON.stringify(imageMap));
  } catch (err) {
    // Base64 images can easily exceed browser storage quota.
    // Backend already persists `product.image`, so cache is optional.
    try { localStorage.removeItem('sac_product_images'); } catch (_e) {}
    if (typeof showToast === 'function') {
      showToast('Image saved, but local cache is full. Continuing without caching.', 'warning');
    }
  }
}

async function logoutUser() {
  try {
    if (localStorage.getItem('sac_token') && typeof api !== 'undefined' && api.logoutServer) {
      await api.logoutServer();
    }
  } catch (_e) {
    /* still clear client session */
  }
  clearCurrentUser();
  localStorage.removeItem('sac_token');
  showToast('You have been logged out.', 'info');
  setTimeout(() => { window.location.href = 'index.html'; }, 800);
}

// Demo products removed: listings must come from backend API.

/* ── Render Product Cards ── */
function renderProductCards(products, container) {
  if (!container) return;
  container.innerHTML = '';
  const imageMap = getProductImageMap();
  products.forEach((p, i) => {
    const cardImage = p.image || imageMap[String(p.id)] || '';
    const name = p.name != null ? String(p.name) : '';
    const rawDesc = p.desc != null ? p.desc : p.description;
    const desc = rawDesc != null ? String(rawDesc) : '';
    const unit = p.unit != null ? String(p.unit) : 'unit';
    const emoji = p.emoji != null ? String(p.emoji) : '🌾';
    const seller = p.seller != null ? String(p.seller) : '';
    const price = Number(p.price);
    const qty = p.qty != null ? p.qty : '';
    const card = document.createElement('div');
    card.className = 'card product-card slide-up';
    card.dataset.name = name.toLowerCase();
    card.dataset.category = p.category != null ? String(p.category) : '';
    card.dataset.price = Number.isFinite(price) ? String(price) : '0';
    card.style.animationDelay = (i * 0.06) + 's';
    card.innerHTML = `
      ${cardImage
        ? `<img class="card-img-placeholder" src="" alt="" style="object-fit:cover;" />`
        : `<div class="card-img-placeholder"></div>`
      }
      <div class="card-body">
        <div class="product-meta">
          <span class="crop-name"></span>
          <span class="price"></span>
        </div>
        <div class="quantity-tag"></div>
        <p class="description"></p>
        <p class="seller-tag"></p>
        <button type="button" class="btn btn-primary btn-full btn-sm add-to-cart-btn">
          🛒 Add to Cart
        </button>
      </div>`;
    if (cardImage) {
      const img = card.querySelector('img');
      img.src = cardImage;
      img.alt = name;
    } else {
      card.querySelector('.card-img-placeholder').textContent = emoji;
    }
    card.querySelector('.crop-name').textContent = name;
    card.querySelector('.price').textContent = '₹' + (Number.isFinite(price) ? price : 0) + '/' + unit;
    card.querySelector('.quantity-tag').textContent = '📦 ' + qty + ' ' + unit + ' available';
    card.querySelector('.description').textContent = desc;
    card.querySelector('.seller-tag').textContent = seller ? '🌾 by ' + seller : '';
    card.querySelector('.add-to-cart-btn').addEventListener('click', () => {
      addToCart({
        id: p.id,
        name,
        price: Number.isFinite(price) ? price : 0,
        unit,
        emoji
      });
    });
    container.appendChild(card);
  });
}

/* ── Utility: Debounce ── */
function debounce(fn, delay) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
}

/* ── Utility: Format Currency ── */
function formatINR(amount) {
  return '₹' + Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

/* ── Utility: Format Date ── */
function formatDate(date = new Date()) {
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
