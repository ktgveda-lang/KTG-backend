'use strict';

const PDFDocument = require('pdfkit');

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

/**
 * Builds a clean, branded PDF invoice using PDFKit and pipes it to the destination stream.
 * @param {Object} order - Populated Order document
 * @param {NodeJS.WritableStream} outStream - Writable stream (e.g. Express res)
 * @returns {Promise<void>}
 */
function generateInvoicePdf(order, outStream) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        margin: 44,
        size: 'A4',
        info: {
          Title: `Order #${order.orderNumber || order._id}`,
          Author: 'JR Security Cameras',
          Subject: 'Order Receipt',
        },
      });

      doc.on('error', reject);
      outStream.on('error', reject);
      outStream.on('finish', resolve);

      doc.pipe(outStream);

      const currency = String(order.currency?.code || 'USD').toUpperCase();
      const orderNum = order.orderNumber || String(order._id);
      const isPaid = order.paymentStatus === 'paid';

      const cardW = 507; // 595.28 - 2 * 44

      // ─── 1. CLEAN MODERN HEADER ──────────────────────────────────
      // Brand on Left
      doc.fillColor('#0f172a').fontSize(20).font('Helvetica-Bold')
        .text('JR Security Cameras', 44, 46);

      doc.fillColor('#64748b').fontSize(9.5).font('Helvetica')
        .text('Premium Saltwater Angler Apparel  •  jrsecuritycameras.com', 44, 71);

      // Subtle brand accent bar
      doc.rect(44, 88, 64, 3).fill('#FBB701');

      // Right Side Header: Document Title & Order ID
      doc.fillColor('#0f172a').fontSize(16).font('Helvetica-Bold')
        .text('ORDER RECEIPT', 350, 46, { width: 201, align: 'right' });

      doc.fillColor('#FBB701').fontSize(11).font('Helvetica-Bold')
        .text(`Order ID: #${orderNum}`, 290, 68, { width: 261, align: 'right' });

      // Paid / Status pill badge on right (Standard Helvetica ASCII - no broken Unicode)
      const badgeW = 60;
      const badgeH = 19;
      const badgeX = 551 - badgeW;
      const badgeY = 87;
      const badgeBg = isPaid ? '#ecfdf5' : '#fffbeb';
      const badgeBorder = isPaid ? '#a7f3d0' : '#fde68a';
      const badgeColor = isPaid ? '#059669' : '#d97706';
      const badgeText = isPaid ? 'PAID' : (order.paymentStatus || 'PENDING').toUpperCase();

      doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 9).fillAndStroke(badgeBg, badgeBorder);
      doc.fillColor(badgeColor).fontSize(8.5).font('Helvetica-Bold')
        .text(badgeText, badgeX, badgeY + 5, { width: badgeW, align: 'center' });

      // Header Separator Line
      doc.strokeColor('#e2e8f0').lineWidth(1)
        .moveTo(44, 118).lineTo(551, 118).stroke();

      // ─── 2. ORDER INFO & ADDRESS CONTAINER (NO OVERLAPS) ─────────
      const cardY = 132;
      const cardH = 92;

      // Outer container
      doc.roundedRect(44, cardY, cardW, cardH, 8).fillAndStroke('#f8fafc', '#e2e8f0');

      // Column 1: Order Details
      doc.fillColor('#64748b').fontSize(7.5).font('Helvetica-Bold')
        .text('ORDER DETAILS', 60, cardY + 12);

      doc.fillColor('#64748b').fontSize(8.5).font('Helvetica')
        .text('Date:', 60, cardY + 30)
        .text('Payment:', 60, cardY + 48)
        .text('Status:', 60, cardY + 66);

      doc.fillColor('#0f172a').font('Helvetica-Bold')
        .text(formatDate(order.createdAt), 118, cardY + 30, { width: 95 })
        .text(order.paymentMethod ? String(order.paymentMethod).toUpperCase() : 'PAYPAL', 118, cardY + 48, { width: 95 });

      doc.fillColor(isPaid ? '#059669' : '#d97706').font('Helvetica-Bold')
        .text(isPaid ? 'Confirmed' : 'Pending', 118, cardY + 66, { width: 95 });

      // Vertical Divider 1
      doc.strokeColor('#e2e8f0').lineWidth(1)
        .moveTo(225, cardY + 12).lineTo(225, cardY + cardH - 12).stroke();

      // Column 2: Billed To
      doc.fillColor('#64748b').fontSize(7.5).font('Helvetica-Bold')
        .text('BILLED TO', 240, cardY + 12);

      const custName = order.user?.fullname || order.address?.fullname || order.guest?.fullname || 'Customer';
      doc.fillColor('#0f172a').fontSize(9.5).font('Helvetica-Bold')
        .text(custName, 240, cardY + 28, { width: 140 });

      doc.fillColor('#475569').fontSize(8.5).font('Helvetica')
        .text(order.user?.email || order.guest?.email || '—', 240, cardY + 44, { width: 140 })
        .text(order.address?.phone || order.user?.phone || order.guest?.phone || '—', 240, cardY + 58, { width: 140 });

      // Vertical Divider 2
      doc.strokeColor('#e2e8f0').lineWidth(1)
        .moveTo(390, cardY + 12).lineTo(390, cardY + cardH - 12).stroke();

      // Column 3: Shipped To
      doc.fillColor('#64748b').fontSize(7.5).font('Helvetica-Bold')
        .text('SHIPPED TO', 405, cardY + 12);

      const addr = order.address || {};
      const addrLine2 = [addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');

      doc.fillColor('#0f172a').fontSize(9.5).font('Helvetica-Bold')
        .text(addr.fullname || custName, 405, cardY + 28, { width: 135 });

      doc.fillColor('#475569').fontSize(8.5).font('Helvetica')
        .text(addr.line1 || '—', 405, cardY + 44, { width: 135 })
        .text(addrLine2, 405, cardY + 58, { width: 135 });

      if (order.shippingLabel) {
        doc.fillColor('#FBB701').fontSize(8).font('Helvetica-Bold')
          .text(`Carrier: ${order.shippingLabel}`, 405, cardY + 72, { width: 135 });
      }

      // ─── 3. ITEMS TABLE ──────────────────────────────────────────
      const tableY = 244;
      doc.rect(44, tableY, cardW, 26).fill('#f1f5f9');
      doc.strokeColor('#e2e8f0').lineWidth(1).rect(44, tableY, cardW, 26).stroke();

      doc.fillColor('#475569').fontSize(8).font('Helvetica-Bold');
      doc.text('ITEM & DESCRIPTION', 58, tableY + 9, { width: 230 });
      doc.text('QTY', 295, tableY + 9, { width: 45, align: 'center' });
      doc.text('UNIT PRICE', 355, tableY + 9, { width: 90, align: 'right' });
      doc.text('AMOUNT', 450, tableY + 9, { width: 88, align: 'right' });

      let curY = tableY + 26;
      const items = order.items || [];

      items.forEach((it) => {
        const rowTop = curY;
        const variantStr = [it.variant?.label, it.variant?.color].filter(Boolean).join(' · ');
        const unitPrice = Number(it.price) || 0;
        const qty = Number(it.quantity) || 1;
        const total = Number(it.total) || unitPrice * qty;

        const rowHeight = variantStr ? 42 : 32;

        doc.rect(44, rowTop, cardW, rowHeight).fill('#ffffff');

        doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold')
          .text(it.name || 'Item', 58, rowTop + 8, { width: 230 });

        if (variantStr) {
          doc.fillColor('#64748b').fontSize(8.5).font('Helvetica')
            .text(`Option: ${variantStr}`, 58, rowTop + 23, { width: 230 });
        }

        doc.fillColor('#334155').fontSize(9.5).font('Helvetica')
          .text(String(qty), 295, rowTop + 11, { width: 45, align: 'center' });

        doc.text(money(unitPrice, currency), 355, rowTop + 11, { width: 90, align: 'right' });

        doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold')
          .text(money(total, currency), 450, rowTop + 11, { width: 88, align: 'right' });

        curY = rowTop + rowHeight;
        doc.strokeColor('#e2e8f0').lineWidth(0.8)
          .moveTo(44, curY).lineTo(551, curY).stroke();
      });

      // ─── 4. LOWER SECTION: TOTALS SUMMARY (CLEAN & RIGHT-ALIGNED) ─
      // Guarantee box completely removed as requested!
      const bottomSectionY = curY + 24;

      const totalsBoxW = 250;
      const totalsBoxX = 551 - totalsBoxW;
      const totalsBoxH = 112;

      doc.roundedRect(totalsBoxX, bottomSectionY, totalsBoxW, totalsBoxH, 8).fillAndStroke('#ffffff', '#e2e8f0');

      const totalsLabelX = totalsBoxX + 16;
      const totalsValX = totalsBoxX + 120;
      const totalsValW = 100;

      const discount = (Number(order.couponDiscount) || 0) + (Number(order.manualDiscount?.amount) || 0);
      const subtotal = Number(order.subtotal) || 0;
      const shipping = Number(order.deliveryCharge) || 0;
      const grandTotal = Number(order.totalAmount) || (subtotal + shipping - discount);

      let tY = bottomSectionY + 16;

      // Subtotal
      doc.fillColor('#64748b').fontSize(9).font('Helvetica')
        .text('Subtotal', totalsLabelX, tY);
      doc.fillColor('#1e293b').font('Helvetica-Bold')
        .text(money(subtotal, currency), totalsValX, tY, { width: totalsValW, align: 'right' });

      tY += 18;

      // Discount (if any)
      if (discount > 0) {
        doc.fillColor('#059669').fontSize(9).font('Helvetica')
          .text(`Discount ${order.couponCode ? `(${order.couponCode})` : ''}`, totalsLabelX, tY);
        doc.font('Helvetica-Bold')
          .text(`−${money(discount, currency)}`, totalsValX, tY, { width: totalsValW, align: 'right' });
        tY += 18;
      }

      // Shipping
      doc.fillColor('#64748b').fontSize(9).font('Helvetica')
        .text('Shipping', totalsLabelX, tY);
      doc.fillColor('#1e293b').font('Helvetica-Bold')
        .text(shipping === 0 ? 'FREE' : money(shipping, currency), totalsValX, tY, { width: totalsValW, align: 'right' });

      tY += 22;

      // Divider inside totals
      doc.strokeColor('#cbd5e1').lineWidth(1)
        .moveTo(totalsBoxX + 12, tY).lineTo(totalsBoxX + totalsBoxW - 12, tY).stroke();

      tY += 10;

      // Grand Total
      doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold')
        .text('Total Paid', totalsLabelX, tY);
      doc.fillColor('#0f172a').fontSize(13)
        .text(money(grandTotal, currency), totalsValX, tY, { width: totalsValW, align: 'right' });

      // ─── 5. FOOTER (ONLY 1-2 CLEAN LINES AT BOTTOM) ──────────────
      const footerY = 755;
      doc.strokeColor('#e2e8f0').lineWidth(0.8)
        .moveTo(44, footerY).lineTo(551, footerY).stroke();

      doc.fillColor('#475569').fontSize(9).font('Helvetica-Bold')
        .text('Thank you for outfitting with JR Security Cameras!', 44, footerY + 14, { align: 'center', width: 507 });

      doc.fillColor('#94a3b8').fontSize(8).font('Helvetica')
        .text('Questions regarding your order? Contact our crew at support@jrsecuritycameras.com  •  jrsecuritycameras.com', 44, footerY + 28, { align: 'center', width: 507 });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { generateInvoicePdf };
