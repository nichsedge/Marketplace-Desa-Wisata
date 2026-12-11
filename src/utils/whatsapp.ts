import { Product, CartItem } from '../types';
import { calculateNights, getCartItemNights, getCartItemTotal } from './booking';

export const WHATSAPP_PHONE = '6282122334455'; // Hotline Terpadu Saba Lembang

export const formatWhatsAppUrl = (phone: string, text: string) => {
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
};

const formatUnitLabel = (unit: string) => unit.replace(/^\/+/, '').trim();

const formatSellerLabel = (sellerName: string) =>
  sellerName.replace(/\(([^)]+)\)/g, '- $1').replace(/\s+/g, ' ').trim();

export const createProductWhatsAppMessage = (
  product: Product,
  params: {
    quantity?: number;
    bookingDateStart?: string;
    bookingDateEnd?: string;
    guestCount?: number;
    notes?: string;
  }
) => {
  const isHomestay = product.category === 'homestay' || product.category === 'penginapan-lokal';
  const isPackage = product.category === 'paket-wisata' || product.category === 'wisata-alam';
  const nights = isHomestay ? calculateNights(params.bookingDateStart, params.bookingDateEnd) : 1;
  const cleanUnit = formatUnitLabel(product.unit);

  const greetingTarget = product.sellerName
    ? `${formatSellerLabel(product.sellerName)} (${product.villageName})`
    : `Admin ${product.villageName}`;

  let message = `Halo ${greetingTarget},\n`;
  message += `Saya mau pesan lewat Saba Lembang:\n\n`;
  message += `Pesanan: ${product.title}\n`;
  message += `Harga: Rp ${product.price.toLocaleString('id-ID')} / ${cleanUnit}\n`;

  if (isHomestay) {
    if (params.bookingDateStart) message += `Check-In: ${params.bookingDateStart}\n`;
    if (params.bookingDateEnd) message += `Check-Out: ${params.bookingDateEnd}\n`;
    if (nights > 1) message += `Durasi: ${nights} malam\n`;
    if (params.guestCount) message += `Tamu: ${params.guestCount} orang\n`;
    if (params.quantity) message += `Jumlah Unit: ${params.quantity} unit\n`;
  } else if (isPackage) {
    if (params.bookingDateStart) message += `Tanggal Wisata: ${params.bookingDateStart}\n`;
    if (params.guestCount) message += `Peserta: ${params.guestCount} orang\n`;
    if (params.quantity) message += `Jumlah Paket: ${params.quantity} pax\n`;
  } else {
    if (params.quantity) message += `Jumlah: ${params.quantity} ${cleanUnit}\n`;
  }

  const total = product.price * (params.quantity || 1) * (isHomestay ? nights : 1);
  message += `Total: Rp ${total.toLocaleString('id-ID')}\n`;

  if (params.notes) {
    message += `Catatan: ${params.notes}\n`;
  }

  message += `\nMohon info ketersediaan dan cara pemesanannya ya. Hatur nuhun!`;

  return message;
};

export const createCartWhatsAppMessage = (
  items: CartItem[],
  customerInfo: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    notes?: string;
  }
) => {
  const targetVillage = items[0]?.product?.villageName || 'Kawasan Lembang';
  const targetSeller = items[0]?.product?.sellerName;
  const greetingTarget = targetSeller
    ? `${formatSellerLabel(targetSeller)} (${targetVillage})`
    : `Admin ${targetVillage}`;

  let message = `Halo ${greetingTarget},\n`;
  message += `Saya mau pesan lewat Saba Lembang:\n\n`;
  const customerDisplayName = customerInfo.name?.trim() || 'Wisatawan';
  message += `Nama: ${customerDisplayName}\n`;
  if (customerInfo.phone) message += `No. WA: ${customerInfo.phone}\n`;
  if (customerInfo.address) message += `Alamat: ${customerInfo.address}\n`;

  message += `\nRINCIAN PESANAN\n`;
  let subtotal = 0;

  items.forEach((item, index) => {
    const itemTotal = getCartItemTotal(item);
    const nights = getCartItemNights(item);
    const cleanUnit = formatUnitLabel(item.product.unit);
    subtotal += itemTotal;
    message += `${index + 1}. ${item.product.title}\n`;
    message += `   Jumlah: ${item.quantity} ${cleanUnit}${nights > 1 ? ` (${nights} malam)` : ''}\n`;
    if (item.bookingDateStart) message += `   Tanggal: ${item.bookingDateStart}${item.bookingDateEnd ? ` s.d. ${item.bookingDateEnd}` : ''}\n`;
    message += `   Subtotal: Rp ${itemTotal.toLocaleString('id-ID')}\n`;
  });

  message += `\nTotal: Rp ${subtotal.toLocaleString('id-ID')}\n`;

  if (customerInfo.notes) {
    message += `Catatan: ${customerInfo.notes}\n`;
  }

  message += `\nMohon konfirmasi ketersediaan dan proses selanjutnya ya. Terima kasih!`;

  return message;
};

export const createGeneralWhatsAppMessage = () => {
  return `Halo Admin Saba Lembang (Platform Interdesa Kawasan Lembang),\nsaya ingin bertanya mengenai info destinasi / homestay / paket wisata di Kawasan Lembang.`;
};
