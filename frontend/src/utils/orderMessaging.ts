import type { Order } from '../../../shared/types';

/**
 * Builds a WhatsApp deep link from the saved customer and order data.
 * The link only opens a prepared message; it does not send anything automatically.
 *
 * @param order Saved sale order with customer and product details.
 * @returns Normalized WhatsApp phone, address and encoded deep link data.
 */
export const buildOrderWhatsAppMessage = (order: Order) => {
  const customer = order.customer;
  const phone = String(customer?.phone || '').trim();
  const digits = phone.replace(/\D/g, '');
  const whatsappPhone = digits.startsWith('593')
    ? digits
    : digits.startsWith('0') && digits.length === 10
      ? `593${digits.slice(1)}`
      : digits.length === 9
        ? `593${digits}`
        : digits;
  const deliveryAddress = String(order.customerAddress || '').trim();
  const addressParts = [deliveryAddress || customer?.address]
    .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()));
  let deliveryAddressLower = addressParts.join(', ').toLocaleLowerCase();
  [customer?.city, customer?.province].forEach(value => {
    if (typeof value === 'string' && value.trim() && !deliveryAddressLower.includes(value.trim().toLocaleLowerCase())) {
      addressParts.push(value.trim());
      deliveryAddressLower = addressParts.join(', ').toLocaleLowerCase();
    }
  });
  const address = addressParts.join(', ');
  const productLines = (order.items || []).map(item => {
    const quantity = Number(item.quantityRequested || 0);
    const unitPrice = Number(item.unitPrice || 0);
    return `• ${item.product?.name || `Producto #${item.productId}`} — ${quantity} × $${unitPrice.toFixed(2)} = $${(quantity * unitPrice).toFixed(2)}`;
  });
  const message = [
    `Hola ${customer?.name || order.customerName || 'cliente'}, te compartimos el detalle de tu pedido.`,
    `Cliente: ${customer?.name || order.customerName || 'No registrado'}`,
    customer?.identificationNumber ? `Identificación: ${customer.identificationNumber}` : '',
    `Pedido: #${order.id}`,
    `Teléfono: ${phone || 'No registrado'}`,
    `Dirección de entrega: ${address || 'No registrada'}`,
    '',
    'Productos solicitados:',
    ...productLines,
    `Total del pedido: $${Number(order.total || 0).toFixed(2)}`,
    order.note ? `Observaciones: ${order.note}` : '',
    `Fecha del pedido: ${new Date(order.createdAt).toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })}`,
    '',
    'Gracias por tu compra.',
  ].filter(Boolean).join('\n');

  return { phone, whatsappPhone, address, message };
};
