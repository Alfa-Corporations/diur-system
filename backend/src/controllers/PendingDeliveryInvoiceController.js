const InvoiceService = require('../services/InvoiceService');

/**
 * Handles the dedicated pending-delivery invoice workflow.
 */
class PendingDeliveryInvoiceController {
  /**
   * Lists remaining quantities that have not already been reserved for a
   * direct-delivery invoice.
   *
   * @param {import('express').Request} req Authenticated user with module permission.
   * @param {import('express').Response} res Pending order lines.
   */
  async list(req, res) {
    try {
      const products = await InvoiceService.getPendingDeliveryProducts();
      return res.json({ products });
    } catch (error) {
      console.error('Could not list pending-delivery products:', error);
      return res.status(500).json({ message: 'No se pudieron consultar los productos pendientes de entrega.' });
    }
  }

  /**
   * Creates a single pending invoice for selected lines belonging to one customer.
   *
   * @param {import('express').Request} req Customer ID and order-line quantities.
   * @param {import('express').Response} res Created invoice with receipt number.
   */
  async create(req, res) {
    const customerId = Number(req.body?.customerId);
    if (!Number.isSafeInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ message: 'customerId debe ser un entero positivo.' });
    }
    if (!Array.isArray(req.body?.items)) {
      return res.status(400).json({ message: 'items debe ser una lista de productos pendientes.' });
    }

    try {
      const invoice = await InvoiceService.createPendingDeliveryInvoice(
        req.user.id,
        customerId,
        req.body.items,
      );
      return res.status(201).json({
        message: 'Factura creada. Las cantidades seguirán pendientes hasta confirmar la entrega.',
        invoice,
      });
    } catch (error) {
      const notFound = /no se encontró|cliente no encontrado/i.test(error.message);
      return res.status(notFound ? 404 : 400).json({ message: error.message });
    }
  }
}

module.exports = new PendingDeliveryInvoiceController();
