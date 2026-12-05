import type { Invoice, Order, Proforma } from '../../../shared/types';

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

/**
 * Prepares a factory-directed, non-tax proforma message and leaves recipient
 * selection to the user when opening WhatsApp.
 *
 * @param order Saved order data with its creation date and delivery note.
 * @param proforma Server-generated snapshot of pending quantities and prices.
 * @returns Professional text and a wa.me link with no preset destination number.
 */
export const buildFactoryProformaWhatsAppMessage = (order: Order, proforma: Proforma) => {
  const customer = proforma.customerSnapshot;
  const addressParts = [customer.deliveryAddress]
    .map(value => String(value || '').trim())
    .filter(Boolean);
  let addressSearch = addressParts.join(', ').toLocaleLowerCase();
  [customer.city, customer.province].forEach(value => {
    const part = String(value || '').trim();
    if (part && !addressSearch.includes(part.toLocaleLowerCase())) {
      addressParts.push(part);
      addressSearch = addressParts.join(', ').toLocaleLowerCase();
    }
  });
  const products = proforma.itemsSnapshot.map(item =>
    `• ${item.productName} (${item.partnumber || `código ${item.productId}`}): ${item.quantity} × $${Number(item.unitPrice).toFixed(2)} = $${Number(item.total).toFixed(2)}`
  );
  const message = [
    'SOLICITUD DE ENTREGA DIRECTA A FÁBRICA',
    `Prefactura: ${proforma.proformaNumber}`,
    `Orden: #${order.id}`,
    `Cliente: ${customer.name}`,
    customer.identificationNumber ? `Identificación: ${customer.identificationNumber}` : '',
    `Entrega: ${addressParts.length ? addressParts.join(', ') : 'Dirección pendiente de confirmar'}`,
    `Fecha del pedido: ${new Date(order.createdAt).toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })}`,
    '',
    'Productos y cantidades pendientes:',
    ...products,
    `Total de prefactura: $${Number(proforma.total).toFixed(2)}`,
    order.note ? `Observaciones: ${order.note}` : '',
    '',
    'Documento informativo no tributario. Favor coordinar la entrega directa al cliente.',
  ].filter(Boolean).join('\n');

  return {
    message,
    url: `https://wa.me/?text=${encodeURIComponent(message)}`,
  };
};

/**
 * Builds a WhatsApp message containing the invoice receipt and products while
 * leaving contact selection to the operator in WhatsApp.
 *
 * @param invoice Newly created invoice and its product lines.
 * @param orderIds Distinct customer order IDs represented by the invoice.
 * @returns Invoice text and a recipient-free WhatsApp deep link.
 */
export const buildPendingDeliveryInvoiceWhatsAppMessage = (invoice: Invoice, orderIds: number[]) => {
  const productLines = (invoice.items || []).map(item => {
    const quantity = Number(item.quantity);
    const price = Number(item.price);
    return `• ${item.product?.name || `Producto #${item.productId}`} — ${quantity} × $${price.toFixed(2)} = $${Number(item.total).toFixed(2)}`;
  });
  const message = [
    'COMPROBANTE DE VENTA · ENTREGA PENDIENTE',
    `Comprobante: ${invoice.invoiceNumber || `#${invoice.id}`}`,
    invoice.invoiceNumberExternal ? `Referencia: ${invoice.invoiceNumberExternal}` : '',
    `Cliente: ${invoice.customerName || 'Cliente'}`,
    invoice.customerIdentification ? `Identificación: ${invoice.customerIdentification}` : '',
    `Órdenes: ${orderIds.map(id => `#${id}`).join(', ')}`,
    invoice.customerAddress ? `Dirección: ${invoice.customerAddress}` : '',
    '',
    'Productos:',
    ...productLines,
    `Total: $${Number(invoice.total).toFixed(2)}`,
    `Fecha: ${new Date(invoice.createdAt).toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })}`,
    '',
    'La entrega todavía está pendiente de confirmación. Este mensaje prepara la información del comprobante; no adjunta un archivo ni se envía hasta que confirmes el contacto en WhatsApp.',
  ].filter(Boolean).join('\n');

  return {
    message,
    url: `https://wa.me/?text=${encodeURIComponent(message)}`,
  };
};
