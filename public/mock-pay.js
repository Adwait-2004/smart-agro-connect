/* MOCK payment window (test mode - no real money).
 *
 *   const result = await MockPay.open({ orderCode, method: 'upi'|'card'|'netbanking', amount });
 *   result -> { paid: true, reference } or { paid: false }  (false = customer closed the window)
 *
 * A failed attempt keeps the window open so the customer can retry.
 */
(function () {
  const CSS = `
  .mp-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:99999;padding:16px;font-family:inherit}
  .mp-box{background:#fff;border-radius:14px;width:100%;max-width:400px;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden}
  .mp-head{background:#1b4332;color:#fff;padding:16px 20px;display:flex;justify-content:space-between;align-items:center}
  .mp-head b{font-size:1rem}.mp-amt{font-size:1.3rem;font-weight:700}
  .mp-test{background:#fff3cd;color:#664d03;font-size:.78rem;padding:8px 20px;text-align:center}
  .mp-body{padding:20px}
  .mp-body label{display:block;font-size:.8rem;font-weight:600;margin:12px 0 4px;color:#333}
  .mp-body input,.mp-body select{width:100%;padding:10px 12px;border:1.5px solid #d8d8d8;border-radius:8px;font-size:.95rem;box-sizing:border-box}
  .mp-row{display:flex;gap:10px}.mp-row>div{flex:1}
  .mp-hint{font-size:.74rem;color:#666;margin-top:12px;line-height:1.5;background:#f6f6f6;padding:8px 10px;border-radius:8px}
  .mp-err{color:#b00020;font-size:.85rem;margin-top:12px;min-height:1em}
  .mp-actions{display:flex;gap:10px;margin-top:16px}
  .mp-btn{flex:1;padding:12px;border:0;border-radius:8px;font-size:.95rem;font-weight:700;cursor:pointer}
  .mp-pay{background:#2d6a4f;color:#fff}.mp-pay:disabled{opacity:.6;cursor:wait}
  .mp-cancel{background:#eee;color:#333;flex:.6}
  .mp-done{text-align:center;padding:30px 20px}.mp-done .tick{font-size:3rem}
  `;

  function el(tag, attrs, html) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if (html != null) e.innerHTML = html;
    return e;
  }

  const BANKS = { demo: 'Demo Bank', state_demo: 'Demo State Bank', fail: 'Test Bank (always fails)' };
  const TITLES = { upi: 'UPI Payment', card: 'Card Payment', netbanking: 'Net Banking' };

  function fields(method) {
    if (method === 'upi') {
      return `<label>UPI ID</label><input id="mpVpa" placeholder="success@mock" autocomplete="off" />
        <div class="mp-hint"><b>Test values:</b><br><code>success@mock</code> → payment succeeds<br><code>fail@mock</code> → payment fails</div>`;
    }
    if (method === 'card') {
      return `<label>Card number</label><input id="mpCard" placeholder="4242 4242 4242 4242" inputmode="numeric" maxlength="19" autocomplete="off" />
        <div class="mp-row"><div><label>Expiry (MM/YY)</label><input id="mpExp" placeholder="12/30" maxlength="5" autocomplete="off" /></div>
        <div><label>CVV</label><input id="mpCvv" placeholder="123" type="password" inputmode="numeric" maxlength="4" autocomplete="off" /></div></div>
        <div class="mp-hint"><b>Test cards</b> (any future expiry, any 3-digit CVV):<br><code>4242 4242 4242 4242</code> → succeeds<br><code>4000 0000 0000 0002</code> → declined<br><code>4000 0000 0000 9995</code> → insufficient funds</div>`;
    }
    const opts = Object.entries(BANKS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    return `<label>Choose your bank</label><select id="mpBank">${opts}</select>
      <div class="mp-hint">This is a fake bank page. Pick <b>Test Bank (always fails)</b> to see a failed payment.</div>`;
  }

  function collect(method, root) {
    const v = (id) => (root.querySelector(id) || {}).value || '';
    if (method === 'upi') return { vpa: v('#mpVpa') };
    if (method === 'card') return { cardNumber: v('#mpCard'), expiry: v('#mpExp'), cvv: v('#mpCvv') };
    return { bank: v('#mpBank') };
  }

  function open({ orderCode, method, amount }) {
    return new Promise((resolve) => {
      if (!document.getElementById('mpStyle')) {
        const st = el('style', { id: 'mpStyle' });
        st.textContent = CSS;
        document.head.appendChild(st);
      }
      const overlay = el('div', { class: 'mp-overlay' });
      const box = el('div', { class: 'mp-box', role: 'dialog', 'aria-modal': 'true' });
      overlay.appendChild(box);
      document.body.appendChild(overlay);

      function close(result) {
        overlay.remove();
        resolve(result);
      }

      box.innerHTML = `
        <div class="mp-head"><div><b>${TITLES[method] || 'Payment'}</b><div style="font-size:.75rem;opacity:.8">Smart Agro Connect</div></div>
          <div class="mp-amt">₹${Number(amount).toFixed(2)}</div></div>
        <div class="mp-test">🧪 TEST MODE — no real money is charged</div>
        <div class="mp-body">${fields(method)}<div class="mp-err" id="mpErr"></div>
          <div class="mp-actions"><button type="button" class="mp-btn mp-cancel" id="mpCancel">Cancel</button>
          <button type="button" class="mp-btn mp-pay" id="mpPay">Pay ₹${Number(amount).toFixed(2)}</button></div></div>`;

      const payBtn = box.querySelector('#mpPay');
      const errEl = box.querySelector('#mpErr');
      const cardEl = box.querySelector('#mpCard');
      if (cardEl) cardEl.addEventListener('input', () => {
        cardEl.value = cardEl.value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();
      });
      const expEl = box.querySelector('#mpExp');
      if (expEl) expEl.addEventListener('input', () => {
        let d = expEl.value.replace(/\D/g, '').slice(0, 4);
        expEl.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
      });

      box.querySelector('#mpCancel').addEventListener('click', () => {
        if (!payBtn.disabled) close({ paid: false });
      });

      payBtn.addEventListener('click', async () => {
        errEl.textContent = '';
        payBtn.disabled = true;
        payBtn.textContent = 'Processing…';
        try {
          // Short pause so it feels like a real gateway.
          await new Promise((r) => setTimeout(r, 1200));
          const res = await api.payOrder(orderCode, collect(method, box));
          if (res.paid) {
            box.innerHTML = `<div class="mp-done"><div class="tick">✅</div><h3>Payment successful</h3>
              <p style="color:#555;font-size:.9rem">Ref: <b>${res.reference}</b></p></div>`;
            setTimeout(() => close({ paid: true, reference: res.reference }), 1400);
          } else {
            errEl.textContent = '✕ ' + (res.message || 'Payment failed.') + ' You can try again.';
            payBtn.disabled = false;
            payBtn.textContent = 'Retry payment';
          }
        } catch (e) {
          errEl.textContent = '✕ ' + (e.message || 'Something went wrong.');
          payBtn.disabled = false;
          payBtn.textContent = 'Retry payment';
        }
      });
    });
  }

  window.MockPay = { open };
})();
