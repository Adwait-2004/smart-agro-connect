# Mock payment gateway (test mode)

A fake gateway built into the project. **No real money moves**; nothing external is called.
It is meant for demos / college submissions. Turn it off with `MOCK_PAYMENTS=false`.

## How it works
1. Customer picks **UPI**, **Card** or **Net Banking** at checkout (Cash on Delivery skips this).
2. The order is saved as `payment_status = pending` (stock reserved).
3. A payment window (`public/mock-pay.js`) opens. The backend (`backend/src/routes/payments.js`)
   decides the result from the test values below. Amount and method come from the saved order.
4. Success -> `paid` + a `MOCK-XXXXXXXXXX` reference. Failure -> window stays open to retry.
   Cancel/close -> order cancelled and stock restored. Unpaid orders also expire after
   `UNPAID_EXPIRY_MINUTES` (default 15) and never advance in tracking.

## Test values
| Method | Succeeds | Fails |
|---|---|---|
| UPI | `success@mock` (any valid ID) | `fail@mock` |
| Card (any future expiry, 3-digit CVV) | `4242 4242 4242 4242` | `4000 0000 0000 0002` (declined), `4000 0000 0000 9995` (no funds) |
| Net Banking | Demo Bank, Demo State Bank | Test Bank (always fails) |

Card numbers, CVVs and UPI IDs are never stored, only a masked label like "Card ending 4242".

## Files
- `backend/src/routes/payments.js` - `POST /payments/:orderCode/pay`, `POST /payments/:orderCode/cancel`
- `backend/src/initDb.js` - new `payments` table + `orders.payment_status` column (auto-migrated)
- `public/mock-pay.js`, `public/api.js`, `public/validation.js`, `public/order.html` - checkout UI

## Going real later
Swap `simulate()` in `payments.js` for Razorpay/Stripe test-mode calls; the rest of the flow stays the same.
