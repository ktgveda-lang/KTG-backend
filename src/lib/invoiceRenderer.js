'use strict';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (val, currency = 'USD') => {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: String(currency || 'USD').toUpperCase(),
  }).format(num);
};

const formatDate = (date) => {
  if (!date) return '—';
  try {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(date);
  }
};

function renderInvoiceHtml(order) {
  const currency = String(order.currency?.code || 'USD').toUpperCase();
  const orderNum = order.orderNumber || String(order._id);
  const dateStr = formatDate(order.createdAt);
  const isPaid = order.paymentStatus === 'paid';

  const items = (order.items || []).map((it) => {
    const variantStr = [it.variant?.label, it.variant?.color].filter(Boolean).join(' · ');
    const unitPrice = Number(it.price) || 0;
    const qty = Number(it.quantity) || 1;
    const total = Number(it.total) || unitPrice * qty;
    return `
      <tr>
        <td style="padding: 14px 18px; border-bottom: 1px solid #e2e8f0;">
          <div style="font-weight: 700; color: #0f172a; font-size: 14px;">${esc(it.name)}</div>
          ${variantStr ? `<div style="color: #64748b; font-size: 12px; margin-top: 3px;">Option: ${esc(variantStr)}</div>` : ''}
        </td>
        <td style="padding: 14px 18px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #334155; font-size: 14px;">${qty}</td>
        <td style="padding: 14px 18px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #334155; font-size: 14px;">${money(unitPrice, currency)}</td>
        <td style="padding: 14px 18px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; color: #0f172a; font-size: 14px;">${money(total, currency)}</td>
      </tr>
    `;
  }).join('');

  const discount = (Number(order.couponDiscount) || 0) + (Number(order.manualDiscount?.amount) || 0);
  const subtotal = Number(order.subtotal) || 0;
  const shipping = Number(order.deliveryCharge) || 0;
  const tax = Number(order.tax) || 0;
  const grandTotal = Number(order.totalAmount) || (subtotal + shipping + tax - discount);

  const customerName = order.address?.fullname || order.user?.fullname || order.guest?.fullname || 'Customer';
  const customerEmail = order.user?.email || order.guest?.email || '';
  const customerPhone = order.address?.phone || order.user?.phone || order.guest?.phone || '';

  const addressLines = [
    order.address?.line1,
    order.address?.line2,
    [order.address?.city, order.address?.state, order.address?.pincode].filter(Boolean).join(', '),
    order.address?.country,
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Order #${esc(orderNum)} – JR Security Cameras</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #f1f5f9;
      color: #1e293b;
      padding: 32px 16px;
      line-height: 1.5;
    }
    .container {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 14px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.05);
      border: 1px solid #e2e8f0;
      overflow: hidden;
    }
    .header-bar {
      background: #ffffff;
      border-bottom: 2px solid #e2e8f0;
      padding: 28px 36px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 16px;
    }
    .logo-area h1 {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0f172a;
    }
    .logo-area p {
      font-size: 13px;
      color: #64748b;
      margin-top: 3px;
    }
    .accent-bar {
      width: 60px;
      height: 3px;
      background: #FBB701;
      border-radius: 2px;
      margin-top: 8px;
    }
    .header-right {
      text-align: right;
    }
    .doc-title {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.01em;
    }
    .doc-order-id {
      font-size: 13px;
      font-weight: 700;
      color: #FBB701;
      margin-top: 3px;
    }
    .badge {
      display: inline-block;
      margin-top: 8px;
      padding: 4px 12px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .badge-paid {
      background: #ecfdf5;
      color: #059669;
      border: 1px solid #a7f3d0;
    }
    .badge-pending {
      background: #fffbeb;
      color: #d97706;
      border: 1px solid #fde68a;
    }
    .content {
      padding: 32px 36px;
    }
    .info-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 20px 24px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 24px;
    }
    .info-block h3 {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
      margin-bottom: 10px;
      font-weight: 700;
    }
    .info-block p {
      font-size: 13px;
      color: #334155;
      line-height: 1.6;
    }
    .table-container {
      margin-top: 28px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      overflow: hidden;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    th {
      background: #f1f5f9;
      padding: 12px 18px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #475569;
      border-bottom: 1px solid #e2e8f0;
    }
    .lower-section {
      margin-top: 28px;
      display: flex;
      justify-content: flex-end;
    }
    .totals-box {
      width: 320px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 16px 20px;
    }
    .totals-table {
      width: 100%;
    }
    .totals-table td {
      padding: 6px 0;
      font-size: 13px;
    }
    .totals-table tr.grand-total td {
      border-top: 2px solid #0f172a;
      padding-top: 10px;
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
    }
    .footer {
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      padding: 22px 36px;
      font-size: 12px;
      color: #64748b;
      text-align: center;
      line-height: 1.6;
    }
    .action-bar {
      max-width: 820px;
      margin: 0 auto 18px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #0f172a;
      color: white;
      padding: 9px 18px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      border: none;
      transition: background 0.15s ease;
    }
    .btn:hover { background: #1e293b; }
    .btn-secondary {
      background: #e2e8f0;
      color: #334155;
    }
    .btn-secondary:hover { background: #cbd5e1; }

    @media print {
      body { background: #ffffff !important; padding: 0 !important; }
      .action-bar { display: none !important; }
      .container { box-shadow: none !important; border: none !important; border-radius: 0 !important; max-width: 100% !important; }
      .header-bar { border-bottom: 2px solid #cbd5e1 !important; }
    }
  </style>
</head>
<body>
  <div class="action-bar no-print">
    <div style="display: flex; gap: 8px;">
      <a id="btnDownloadPdf" href="#" class="btn" style="background: #FBB701; color: white;">
        <span>⬇</span> Download PDF
      </a>
      <button onclick="window.print()" class="btn">
        <span>🖨️</span> Print
      </button>
    </div>
    <button onclick="handleClose()" class="btn btn-secondary">
      ✕ Close
    </button>
  </div>

  <div class="container">
    <div class="header-bar">
      <div class="logo-area">
        <h1>JR Security Cameras</h1>
        <p>Premium Saltwater Angler Apparel • jrsecuritycameras.com</p>
        <div class="accent-bar"></div>
      </div>
      <div class="header-right">
        <div class="doc-title">ORDER RECEIPT</div>
        <div class="doc-order-id">Order ID: #${esc(orderNum)}</div>
        <div>
          <span class="badge ${isPaid ? 'badge-paid' : 'badge-pending'}">
            ${isPaid ? 'PAID' : (order.paymentStatus || 'PAYMENT PENDING').toUpperCase()}
          </span>
        </div>
      </div>
    </div>

    <div class="content">
      <div class="info-card">
        <div class="info-block">
          <h3>Order Details</h3>
          <p><strong>Date:</strong> ${esc(dateStr)}</p>
          <p><strong>Payment:</strong> ${esc(String(order.paymentMethod || 'PayPal').toUpperCase())}</p>
          <p><strong>Status:</strong> ${isPaid ? '<span style="color: #059669; font-weight: 600;">Confirmed</span>' : '<span style="color: #d97706; font-weight: 600;">Pending</span>'}</p>
        </div>

        <div class="info-block">
          <h3>Billed To</h3>
          <p><strong>${esc(customerName)}</strong></p>
          <p>${esc(customerEmail || '—')}</p>
          <p>${esc(customerPhone || '')}</p>
        </div>

        <div class="info-block">
          <h3>Shipped To</h3>
          <p><strong>${esc(customerName)}</strong></p>
          ${addressLines.map((line) => `<p>${esc(line)}</p>`).join('')}
          ${order.shippingLabel ? `<p style="margin-top: 6px; font-size: 11px; color: #FBB701; font-weight: 600;">Carrier: ${esc(order.shippingLabel)}</p>` : ''}
        </div>
      </div>

      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Item & Description</th>
              <th style="text-align: center;">Qty</th>
              <th style="text-align: right;">Unit Price</th>
              <th style="text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${items}
          </tbody>
        </table>
      </div>

      <div class="lower-section">
        <div class="totals-box">
          <table class="totals-table">
            <tr>
              <td style="color: #64748b;">Subtotal</td>
              <td style="text-align: right; font-weight: 600; color: #1e293b;">${money(subtotal, currency)}</td>
            </tr>
            ${discount > 0 ? `
            <tr>
              <td style="color: #059669;">Discount ${order.couponCode ? `(${esc(order.couponCode)})` : ''}</td>
              <td style="text-align: right; color: #059669; font-weight: 600;">−${money(discount, currency)}</td>
            </tr>` : ''}
            <tr>
              <td style="color: #64748b;">Shipping</td>
              <td style="text-align: right; font-weight: 600; color: #1e293b;">${shipping === 0 ? 'FREE' : money(shipping, currency)}</td>
            </tr>
            ${tax > 0 ? `
            <tr>
              <td style="color: #64748b;">Tax</td>
              <td style="text-align: right; font-weight: 600; color: #1e293b;">${money(tax, currency)}</td>
            </tr>` : ''}
            <tr class="grand-total">
              <td>Total Paid</td>
              <td style="text-align: right;">${money(grandTotal, currency)}</td>
            </tr>
          </table>
        </div>
      </div>
    </div>

    <div class="footer">
      <p style="font-weight: 600; color: #475569;">Thank you for outfitting with JR Security Cameras!</p>
      <p style="margin-top: 3px;">Questions regarding your order? Contact our crew at <strong>support@jrsecuritycameras.com</strong> • jrsecuritycameras.com</p>
    </div>
  </div>
  <script>
    (function() {
      var dlBtn = document.getElementById('btnDownloadPdf');
      if (dlBtn) {
        var params = new URLSearchParams(window.location.search);
        dlBtn.href = '/orders/' + ${JSON.stringify(String(order._id))} + '/invoice/download?' + params.toString();
        dlBtn.setAttribute('download', 'invoice-' + ${JSON.stringify(orderNum)} + '.pdf');
      }

      var searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('autoPrint') === '1' || searchParams.get('print') === '1') {
        setTimeout(function() {
          window.print();
        }, 400);
      }
    })();

    function handleClose() {
      window.close();
      setTimeout(function() {
        if (window.history.length > 1) {
          window.history.back();
        } else {
          window.location.href = '/';
        }
      }, 150);
    }
  </script>
</body>
</html>`;
}

module.exports = { renderInvoiceHtml };
