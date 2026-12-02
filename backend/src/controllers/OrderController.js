const OrderService = require('../services/OrderService');

/**
 * Omits prices, order totals and prefactura snapshots from dispatcher responses.
 *
 * @param {object} order Sequelize order or plain JSON response.
 * @returns {object} Delivery-only projection.
 */
const toDispatchOrder = order => {
  const data = typeof order.toJSON === 'function' ? order.toJSON() : order;
  const safeOrder = { ...data };
  delete safeOrder.total;
  delete safeOrder.proforma;
  return {
    ...safeOrder,
    customer: data.customer ? {
      id: data.customer.id,
      name: data.customer.name,
      phone: data.customer.phone,
      address: data.customer.address,
      city: data.customer.city,
      province: data.customer.province,
    } : undefined,
    items: (data.items || []).map(item => {
      const safeItem = { ...item };
      delete safeItem.unitPrice;
      return {
        ...safeItem,
        product: item.product ? {
          id: item.product.id,
          name: item.product.name,
          partnumber: item.product.partnumber,
        } : undefined,
      };
    }),
  };
};

/**
 * Controlador de Pedidos
 * Maneja las rutas relacionadas con gestión de pedidos.
 */
class OrderController {
  /**
   * Crea un nuevo pedido
   * POST /orders
   */
  async createOrder(req, res) {
    try {
      const { type, items, customerId, note, customerAddress, deliveryDate } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({ message: 'User not authenticated' });
      }

      if (!type || !items || items.length === 0) {
        return res.status(400).json({ message: 'Type and items are required' });
      }
      if (note !== undefined && (typeof note !== 'string' || note.length > 2000)) {
        return res.status(400).json({ message: 'La nota debe ser texto de máximo 2000 caracteres' });
      }
      if (deliveryDate !== undefined && deliveryDate !== null && !isValidDateOnly(deliveryDate)) {
        return res.status(400).json({ message: 'deliveryDate debe usar el formato YYYY-MM-DD' });
      }
      if (customerAddress !== undefined && (typeof customerAddress !== 'string' || customerAddress.length > 1000)) {
        return res.status(400).json({ message: 'La dirección de entrega debe tener máximo 1000 caracteres' });
      }

      const orderData = {
        userId,
        type,
        customerId,
        customerAddress: typeof customerAddress === 'string' ? customerAddress.trim() || null : null,
        deliveryDate: deliveryDate || null,
        note: typeof note === 'string' ? note.trim() || null : null,
      };

      const order = await OrderService.createOrder(orderData, items);
      res.status(201).json({
        message: 'Order created successfully',
        order: req.user.role === 'despachador' ? toDispatchOrder(order) : order,
      });
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  }

  /**
   * Obtiene un pedido por ID
   * GET /orders/:id
   */
  async getOrder(req, res) {
    try {
      const { id } = req.params;
      const order = await OrderService.getOrderById(id);
      res.json({ order: req.user.role === 'despachador' ? toDispatchOrder(order) : order });
    } catch (error) {
      res.status(404).json({ message: error.message });
    }
  }

  /**
   * Generates or returns the unique non-tax proforma associated with an order.
   *
   * @param {import('express').Request} req Order ID and authenticated manager.
   * @param {import('express').Response} res Proforma snapshot and idempotency result.
   */
  async createOrderProforma(req, res) {
    const orderId = Number(req.params.id);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ message: 'El identificador de orden debe ser un entero positivo' });
    }

    try {
      const result = await OrderService.createOrderProforma(orderId, req.user.id, req.user.role);
      return res.status(result.created ? 201 : 200).json(result);
    } catch (error) {
      const status = error.message.includes('no encontrada') || error.message.includes('no encontrado') ? 404 : 400;
      return res.status(status).json({ message: error.message });
    }
  }

  /**
   * Lista pedidos con filtros
   * GET /orders
   */
  async getOrders(req, res) {
    try {
      const { type, status, userId, customerId, createdFrom, createdTo, sortOrder } = req.query;
      const filters = {};
      if (type) filters.type = type;
      if (status) filters.status = status;
      if (userId) filters.userId = parseInt(userId);
      if (customerId !== undefined) {
        const parsedCustomerId = Number(customerId);
        if (!Number.isInteger(parsedCustomerId) || parsedCustomerId <= 0) {
          return res.status(400).json({ message: 'customerId must be a positive integer' });
        }
        filters.customerId = parsedCustomerId;
      }
      if (createdFrom !== undefined) {
        if (!isValidDateOnly(createdFrom)) {
          return res.status(400).json({ message: 'createdFrom debe usar el formato YYYY-MM-DD' });
        }
        filters.createdFrom = createdFrom;
      }
      if (createdTo !== undefined) {
        if (!isValidDateOnly(createdTo)) {
          return res.status(400).json({ message: 'createdTo debe usar el formato YYYY-MM-DD' });
        }
        filters.createdTo = createdTo;
      }
      if (filters.createdFrom && filters.createdTo && filters.createdFrom > filters.createdTo) {
        return res.status(400).json({ message: 'createdFrom no puede ser posterior a createdTo' });
      }
      if (sortOrder !== undefined && !['asc', 'desc'].includes(String(sortOrder).toLowerCase())) {
        return res.status(400).json({ message: 'sortOrder debe ser asc o desc' });
      }
      filters.sortOrder = String(sortOrder || 'desc').toLowerCase();

      const orders = await OrderService.getOrders(filters);
      res.json({
        orders: req.user.role === 'despachador' ? orders.map(toDispatchOrder) : orders,
      });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  }

  /**
   * Actualiza el estado de un item de pedido
   * PATCH /orders/:orderId/items/:productId/status
   */
  async updateOrderItemStatus(req, res) {
    try {
      const { orderId, productId } = req.params;
      const { quantityProcessed } = req.body;
      const parsedOrderId = Number(orderId);
      const parsedProductId = Number(productId);

      if (!Number.isSafeInteger(parsedOrderId) || parsedOrderId <= 0 || !Number.isSafeInteger(parsedProductId) || parsedProductId <= 0) {
        return res.status(400).json({ message: 'orderId y productId deben ser enteros positivos' });
      }

      if (quantityProcessed === undefined) {
        return res.status(400).json({
          message: 'quantityProcessed es requerido'
        });
      }

      if (!Number.isSafeInteger(quantityProcessed) || quantityProcessed <= 0) {
        return res.status(400).json({
          message: 'quantityProcessed debe ser un entero mayor a 0'
        });
      }

      const updatedItem = await OrderService.updateOrderItemStatus(
        parsedOrderId,
        parsedProductId,
        { quantityProcessed }
      );

      res.json({
        message: 'Item actualizado correctamente',
        item: updatedItem
      });

    } catch (error) {
      console.error(error); // 🔥 DEBUG
      res.status(400).json({
        message: error.message || 'Error al actualizar item'
      });
    }
  }

  async updateDispatchLoad(req, res) {
    const orderId = Number(req.params.orderId);
    const orderItemId = Number(req.params.orderItemId);
    const { quantityLoaded } = req.body;
    if (!Number.isSafeInteger(orderId) || orderId <= 0 || !Number.isSafeInteger(orderItemId) || orderItemId <= 0) {
      return res.status(400).json({ message: 'Identificadores de orden y producto no válidos' });
    }
    if (!Number.isSafeInteger(quantityLoaded) || quantityLoaded < 0) {
      return res.status(400).json({ message: 'quantityLoaded debe ser un entero igual o mayor a cero' });
    }
    try {
      const item = await OrderService.loadOrderItem(orderId, orderItemId, quantityLoaded);
      return res.json({ item });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  }

  async markDispatchArrived(req, res) {
    const orderId = Number(req.params.orderId);
    const orderItemId = Number(req.params.orderItemId);
    if (!Number.isSafeInteger(orderId) || orderId <= 0 || !Number.isSafeInteger(orderItemId) || orderItemId <= 0) {
      return res.status(400).json({ message: 'Identificadores de orden y producto no válidos' });
    }
    try {
      const item = await OrderService.markOrderItemArrived(orderId, orderItemId);
      return res.json({ item });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  }

  /**
   * Cancela un pedido
   * PUT /orders/:id/cancel
   */
  async cancelOrder(req, res) {
    try {
      const { id } = req.params;
      const order = await OrderService.cancelOrder(Number(id));
      res.json({
        message: 'Order cancelled successfully',
        order,
      });
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  }
}

/**
 * Valida una fecha ISO sin aceptar fechas normalizadas como 2026-02-31.
 *
 * @param {unknown} value Fecha que llega del request.
 * @returns {boolean} True si es una fecha calendario YYYY-MM-DD válida.
 */
const isValidDateOnly = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

module.exports = new OrderController();