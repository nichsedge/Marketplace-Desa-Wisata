import { Order } from '../types';
import { formatRupiah } from '../components/ProductCard';
import { getCartItemTotal, getCartItemNights } from './booking';
import { getLocalizedProduct } from '../i18n/productTranslations';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Resolves the human-readable receipt status label.
 */
export function getReceiptStatusLabel(order: Order, language: 'id' | 'en'): string {
  if (order.status === 'selesai') {
    return language === 'en' ? 'Paid / Verified' : 'Lunas Terverifikasi';
  }
  if (order.source === 'midtrans_gateway' && order.status === 'menunggu') {
    return language === 'en' ? 'Pending Payment' : 'Menunggu Pembayaran';
  }
  return language === 'en' ? 'Confirmed by Village Admin' : 'Terkonfirmasi Admin Desa';
}

/**
 * Generates and downloads a high-resolution PNG E-Ticket receipt directly in the browser.
 * Works reliably on mobile browsers where window.print() is unsupported or blocked.
 */
export function downloadReceiptPng(order: Order, language: 'id' | 'en'): boolean {
  if (typeof document === 'undefined') return false;

  const width = 720;
  const pad = 40;
  const innerW = width - pad * 2;
  const scale = 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return false;

  mCtx.font = 'bold 16px sans-serif';
  const preparedItems = order.items.map((it) => {
    const prod = getLocalizedProduct(it.product, language);
    const nights = getCartItemNights(it);
    const titleLines = wrapText(mCtx, prod.title, innerW - 180);
    const sub = `${it.quantity} ${prod.unit}${nights > 1 ? ` • ${nights} ${language === 'en' ? 'nights' : 'malam'}` : ''}${it.bookingDateStart ? ` • ${language === 'en' ? 'Date' : 'Tgl'} ${it.bookingDateStart}` : ''}`;
    const boxH = 26 + titleLines.length * 22 + 20;
    return {
      titleLines,
      sub,
      price: formatRupiah(getCartItemTotal(it)),
      boxH,
    };
  });

  const itemsTotalH = preparedItems.reduce((acc, it) => acc + it.boxH + 10, 0);
  const midtransH = order.midtransTransactionId ? 84 : 0;
  const height = 560 + midtransH + itemsTotalH;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Outer subtle border
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 16, 16, width - 32, height - 32, 24);
  ctx.stroke();

  let y = 52;

  // Top badge
  const badgeText =
    language === 'en'
      ? 'SABA LEMBANG • LEMBANG INTER-VILLAGE PLATFORM'
      : 'SABA LEMBANG • PLATFORM INTERDESA KAWASAN LEMBANG';
  ctx.font = 'bold 11px sans-serif';
  const badgeW = Math.min(innerW, ctx.measureText(badgeText).width + 36);
  ctx.fillStyle = '#d1fae5';
  drawRoundedRect(ctx, (width - badgeW) / 2, y, badgeW, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#064e3b';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, width / 2, y + 18);
  y += 52;

  // Title
  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillText(
    language === 'en' ? 'Official E-Ticket & Receipt' : 'E-Ticket & Bukti Reservasi Resmi',
    width / 2,
    y
  );
  y += 22;

  ctx.fillStyle = '#78716c';
  ctx.font = '12px sans-serif';
  ctx.fillText(
    language === 'en'
      ? 'Integrated Tourism Network of Lembang Region, West Bandung'
      : 'Jaringan Pariwisata Terpadu Kawasan Lembang, Kab. Bandung Barat',
    width / 2,
    y
  );
  y += 28;

  // Reservation ID Card
  ctx.fillStyle = '#fffbeb';
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, pad, y, innerW, 74, 16);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#78350f';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(language === 'en' ? 'RESERVATION ID:' : 'ID RESERVASI:', pad + 18, y + 26);

  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(order.id, pad + 18, y + 52);

  // Status Pill
  const statusLabel = getReceiptStatusLabel(order, language);
  ctx.font = 'bold 12px sans-serif';
  const pillW = ctx.measureText(statusLabel).width + 28;
  ctx.fillStyle = order.status === 'selesai' ? '#047857' : '#d97706';
  drawRoundedRect(ctx, width - pad - pillW - 16, y + 21, pillW, 32, 16);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(statusLabel, width - pad - pillW / 2 - 16, y + 41);
  y += 90;

  // Midtrans TX box
  if (order.midtransTransactionId) {
    ctx.fillStyle = '#ecfdf5';
    ctx.strokeStyle = '#a7f3d0';
    drawRoundedRect(ctx, pad, y, innerW, 68, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#065f46';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('Gateway Midtrans Sandbox Terverifikasi', pad + 16, y + 25);

    ctx.fillStyle = '#57534e';
    ctx.font = '11px monospace';
    ctx.fillText(`TX ID: ${order.midtransTransactionId}`, pad + 16, y + 48);

    if (order.midtransPaymentType) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#065f46';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(order.midtransPaymentType.replace('_', ' ').toUpperCase(), width - pad - 16, y + 48);
    }
    y += 84;
  }

  // Divider
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 26;

  // Details rows
  const rows: Array<[string, string, string?]> = [
    [language === 'en' ? 'Customer Name:' : 'Nama Pemesan:', order.customerName],
    ['WhatsApp:', order.customerPhone],
    [language === 'en' ? 'Confirmation Method:' : 'Metode Konfirmasi:', order.paymentMethod, '#065f46'],
    [language === 'en' ? 'Transaction Date:' : 'Tanggal Transaksi:', order.createdAt],
  ];

  for (const [label, value, color] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#78716c';
    ctx.font = '14px sans-serif';
    ctx.fillText(label, pad, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = color || '#1c1917';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(value, width - pad, y);
    y += 28;
  }

  // Items header
  y += 6;
  ctx.strokeStyle = '#e7e5e4';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 26;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#292524';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(
    language === 'en' ? 'ITEM & SERVICE DETAILS:' : 'DAFTAR ITEM & LAYANAN:',
    pad,
    y
  );
  y += 16;

  for (const item of preparedItems) {
    ctx.fillStyle = '#fafaf9';
    ctx.strokeStyle = '#f5f5f4';
    drawRoundedRect(ctx, pad, y, innerW, item.boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1c1917';
    ctx.font = 'bold 15px sans-serif';
    item.titleLines.forEach((line, idx) => {
      ctx.fillText(line, pad + 14, y + 24 + idx * 22);
    });

    ctx.fillStyle = '#78716c';
    ctx.font = '12px sans-serif';
    ctx.fillText(item.sub, pad + 14, y + 24 + item.titleLines.length * 22);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#064e3b';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(item.price, width - pad - 14, y + item.boxH / 2 + 5);

    y += item.boxH + 10;
  }

  // Total
  y += 8;
  ctx.strokeStyle = '#e7e5e4';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 32;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(language === 'en' ? 'Total Amount:' : 'Total Biaya:', pad, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#065f46';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(formatRupiah(order.totalAmount), width - pad, y);
  y += 28;

  // WhatsApp Payment Status Warning
  ctx.fillStyle = '#fffbeb';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, pad, y, innerW, 52, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#92400e';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(
    language === 'en'
      ? '❗ Check payment status only via WhatsApp ❗'
      : '❗ Cek status pembayaran hanya melalui WhatsApp ❗',
    width / 2,
    y + 31
  );

  const fileName = `E-Ticket-${order.id}.png`;
  const triggerDownload = (url: string, revoke: boolean) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (revoke) {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(URL.createObjectURL(blob), true);
      } else {
        triggerDownload(canvas.toDataURL('image/png'), false);
      }
    }, 'image/png');
  } else {
    triggerDownload(canvas.toDataURL('image/png'), false);
  }

  return true;
}
