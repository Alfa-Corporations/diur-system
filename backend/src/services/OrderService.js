const OrderRepository = require('../repositories/OrderRepository');
const ProductRepository = require('../repositories/ProductRepository');
const { Order, OrderItem, Product, Visit, Customer, Proforma } = require('../models');
const db = require('../utils/database');
const { v4: uuidv4 } = require('uuid');

/**
 * Servicio de Pedidos
 * Maneja la lógica de negocio para pedidos de compra y venta.
 * Incluye validaciones, cálculos de totales y gestión de estados.
 */
class OrderService {
  /**
   * Crea un nuevo pedido
   * @param {Object} orderData - Datos del pedido
   * @param {Array} items - Items del pedido
   * @returns {Promise<Object>} Pedido creado
   */
  async createOrder(orderData, items) {
    // Validaciones
    if (!orderData.userId || !orderData.type) {
      throw new Error('User ID and type are required');
    }

    if (!items || items.length === 0) {
      throw new Error('Order must have at least one item');
    }

    // Validar items y calcular total
    let total = 0;
    for (const item of items) {
      const product = await ProductRepository.findById(item.productId);
      if (!product) {
        throw new Error(`Product with ID ${item.productId} not found`);
      }
      if (item.quantityRequested <= 0) {
        throw new Error('Quantity must be greater than 0');
      }
      item.unitPrice = product.price;
      total += item.quantityRequested * product.price;
    }

    orderData.total = total;

    return await OrderRepository.create(orderData, items);
  }

  /**
   * Obtiene un pedido por ID
   * @param {number} id - ID del pedido
   * @returns {Promise<Object>} Pedido encontrado
   */
  async getOrderById(id) {
    const order = await OrderRepository.findById(id);
    if (!order) {
      throw new Error('Order not found');
    }
    return order;
  }

  /**
   * Lista pedidos con filtros
   * @param {Object} filters - Filtros
   * @param {number} limit - Límite
   * @param {number} offset - Desplazamiento
   * @returns {Promise<Array<Object>>} Lista de pedidos
   */
  async getOrders(filters = {}) {
    return await OrderRepository.findAll(filters);
  }

  /**
   * Vincula una venta existente a una visita y crea su snapshot de prefactura.
   * Bloquea la orden durante la operación y la restricción única por orderId
   * garantiza que las solicitudes repetidas no creen documentos duplicados.
   *
   * @param {number} visitId Visita comercial que originó o gestionó la orden.
   * @param {number} orderId Orden de venta seleccionada.
   * @param {number} userId Usuario responsable de la operación.
   * @param {string} role Rol que determina el alcance de la visita.
   * @returns {Promise<{proforma: object, order: object, created: boolean}>}
   */
  async linkOrderToVisitAndCreateProforma(visitId, orderId, userId, role) {
    return this.generateOrderProforma(orderId, userId, role, visitId, true);
  }

  /**
   * Generates an idempotent proforma for an existing sale order without
   * requiring a customer visit.
   *
   * @param {number} orderId Sale order identifier.
   * @param {number} userId Authenticated user creating or retrieving the proforma.
   * @param {string} role User role; the endpoint permission controls access.
   * @returns {Promise<{proforma: object, order: object, created: boolean}>}
   */
  async createOrderProforma(orderId, userId, role) {
    return this.generateOrderProforma(orderId, userId, role, null, false);
  }

  /**
   * Creates or returns the unique pending proforma for an order in a transaction.
   * Visit-linked calls also validate visit ownership and the customer relationship.
   *
   * @param {number} orderId Sale order identifier.
   * @param {number} userId Authenticated user.
   * @param {string} role User role used for legacy visit ownership checks.
   * @param {?number} visitId Optional visit to associate with the order.
   * @param {boolean} enforceVisitOwnership Whether to enforce visit/order ownership.
   * @returns {Promise<{proforma: object, order: object, created: boolean}>}
   */
  async generateOrderProforma(orderId, userId, role, visitId = null, enforceVisitOwnership = false) {
    return db.transaction(async transaction => {
      let visit = null;
      if (visitId !== null) {
        visit = await Visit.findByPk(visitId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!visit || (enforceVisitOwnership && role !== 'admin' && Number(visit.userId) !== Number(userId))) {
          throw new Error('Visita no encontrada o no autorizada');
        }
      }

      const order = await Order.findByPk(orderId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!order) throw new Error('Orden no encontrada');
      if (enforceVisitOwnership && role !== 'admin' && Number(order.userId) !== Number(userId)) {
        throw new Error('Orden no encontrada o no autorizada');
      }
      if (order.type === 'compra' || order.status === 'cancelado') {
        throw new Error('Selecciona una orden de venta activa');
      }
      if (visit && Number(order.customerId) !== Number(visit.customerId)) {
        throw new Error('La orden debe pertenecer al mismo cliente de la visita');
      }
      if (visit && order.visitId && Number(order.visitId) !== Number(visit.id)) {
        throw new Error('La orden ya está vinculada a otra visita');
      }

      const existing = await Proforma.findOne({
        where: { orderId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (existing) {
        if (existing.status === 'cancelled') {
          throw new Error('La prefactura de esta orden fue cancelada y no puede reutilizarse');
        }
        if (visit && existing.visitId && Number(existing.visitId) !== Number(visit.id)) {
          throw new Error('La prefactura ya está asociada a otra visita');
        }
        if (visit && !existing.visitId) {
          await existing.update({ visitId: visit.id }, { transaction });
          await order.update({ visitId: visit.id }, { transaction });
        }
        return {
          proforma: existing,
          order,
          created: false,
        };
      }

      const customer = await Customer.findByPk(order.customerId, { transaction });
      const orderItems = await OrderItem.findAll({
        where: { orderId },
        include: ['product'],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (orderItems.length === 0 || orderItems.some(item =>
        !Number.isSafeInteger(Number(item.quantityRequested)) ||
        Number(item.quantityRequested) <= 0 ||
        !Number.isSafeInteger(Number(item.quantityProcessed)) ||
        Number(item.quantityProcessed) < 0 ||
        Number(item.quantityProcessed) > Number(item.quantityRequested) ||
        !Number.isFinite(Number(item.unitPrice)) ||
        Number(item.unitPrice) < 0 ||
        !item.product
      )) {
        throw new Error('La orden contiene productos, cantidades o precios inválidos');
      }

      const itemsSnapshot = orderItems.map(item => ({
        orderItemId: item.id,
        productId: item.productId,
        productName: item.product.name,
        partnumber: item.product.partnumber,
        quantity: Math.max(0, Number(item.quantityRequested) - Number(item.quantityProcessed)),
        unitPrice: Number(item.unitPrice),
        total: Math.max(0, Number(item.quantityRequested) - Number(item.quantityProcessed)) * Number(item.unitPrice),
      })).filter(item => item.quantity > 0);
      if (itemsSnapshot.length === 0) {
        throw new Error('La orden no tiene cantidades pendientes para generar una prefactura');
      }
      const proformaTotal = itemsSnapshot.reduce((sum, item) => sum + item.total, 0);
      const customerSnapshot = {
        id: customer?.id ?? null,
        name: customer?.name || order.customerName || 'Cliente',
        identificationType: customer?.identificationType || 'none',
        identificationNumber: customer?.identificationNumber || null,
        phone: customer?.phone || null,
        deliveryAddress: order.customerAddress || customer?.address || null,
        city: customer?.city || null,
        province: customer?.province || null,
      };

      if (visit) await order.update({ visitId: visit.id }, { transaction });
      const proforma = await Proforma.create({
        proformaNumber: `PRE-${new Date().getFullYear()}-${uuidv4().slice(0, 8).toUpperCase()}`,
        orderId: order.id,
        visitId: visit?.id || null,
        createdBy: userId,
        status: 'pending',
        total: proformaTotal,
        customerSnapshot,
        itemsSnapshot,
      }, { transaction });
      return {
        proforma,
        order,
        created: true,
      };
    });
  }

  async loadOrderItem(orderId, orderItemId, quantityLoaded) {
    return db.transaction(async transaction => {
      const [order, item] = await Promise.all([
        Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE }),
        OrderItem.findOne({ where: { id: orderItemId, orderId }, transaction, lock: transaction.LOCK.UPDATE }),
      ]);
      if (!order || !item) throw new Error('Orden o producto de orden no encontrado');
      if (order.type === 'compra' || order.status === 'cancelado') {
        throw new Error('Esta orden no está disponible para despacho');
      }
      if (item.dispatchStatus === 'en_local' || item.dispatchStatus === 'entregado') {
        throw new Error('El producto ya salió de la etapa de carga en bodega');
      }

      const remaining = Number(item.quantityRequested) - Number(item.quantityProcessed);
      if (quantityLoaded > remaining) {
        throw new Error(`La cantidad cargada no puede superar las ${remaining} unidades pendientes`);
      }

      const currentLoaded = Number(item.quantityLoaded || 0);
      const difference = quantityLoaded - currentLoaded;
      const product = await Product.findByPk(item.productId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!product) throw new Error('Producto no encontrado');
      if (difference > Number(product.stock)) {
        throw new Error(`Stock físico insuficiente de ${product.name}. Disponible: ${product.stock}`);
      }

      if (difference !== 0) {
        await product.update({ stock: Number(product.stock) - difference }, { transaction });
      }

      return item.update({
        quantityLoaded,
        dispatchStatus: quantityLoaded > 0 ? 'cargando' : 'pendiente',
      }, { transaction });
    });
  }

  async markOrderItemArrived(orderId, orderItemId) {
    const item = await OrderItem.findOne({ where: { id: orderItemId, orderId } });
    if (!item) throw new Error('Producto de orden no encontrado');
    if (item.dispatchStatus !== 'cargando' || Number(item.quantityLoaded) <= 0) {
      throw new Error('Registra primero la cantidad cargada en bodega');
    }
    return item.update({ dispatchStatus: 'en_local' });
  }

  /**
   * Actualiza el estado de un item de pedido
   * @param {number} orderId - ID del pedido
   * @param {number} productId - ID del producto
   * @param {Object} updateData - Datos a actualizar
   * @returns {Promise<Object>} Item actualizado
   */
  async updateOrderItemStatus(orderId, productId, updateData) {
    const order = await OrderRepository.findById(orderId);
    if (!order) {
      throw new Error('Order not found');
    }

    const item = order.items.find(i => i.productId === productId);
    if (!item) {
      throw new Error('Item no encontrado');
    }

    // 🔢 Cantidad actual procesada
    const currentProcessed = item.quantityProcessed || 0;

    // 🔥 SOLO lo que llega AHORA
    const incoming = updateData.quantityProcessed || 0;

    // 🔢 Nuevo acumulado
    const newProcessed = currentProcessed + incoming;

    // 🚨 Validación
    if (newProcessed > item.quantityRequested) {
      throw new Error('La cantidad excede lo solicitado');
    }

    // 🎯 Estado automático
    let newStatus = 'pendiente';

    if (newProcessed === 0) {
      newStatus = 'pendiente';
    } else if (newProcessed < item.quantityRequested) {
      newStatus = 'en_transito';
    } else if (newProcessed === item.quantityRequested) {
      newStatus = 'en_bodega';
    }

    // 📦 ACTUALIZAR STOCK SOLO LO QUE LLEGÓ
    if (order.type === 'compra' && incoming > 0) {
      const product = await ProductRepository.findById(productId);

      await ProductRepository.update(productId, {
        stock: product.stock + incoming
      });
    }

    // 💾 Guardar
    const updatedItem = await OrderRepository.updateOrderItem(orderId, productId, {
      quantityProcessed: newProcessed,
      status: newStatus
    });

    // 🔄 Estado general del pedido
    await this.checkOrderCompletion(orderId);

    return updatedItem;
  }

  /**
   * Verifica y actualiza el estado general del pedido
   * @param {number} orderId - ID del pedido
   * @returns {Promise<void>}
   */
  async checkOrderCompletion(orderId) {
    const order = await OrderRepository.findById(orderId);
    if (!order || order.status === 'cancelado') return;

    const items = order.items || [];
    const allCompleted = items.length > 0 && items.every(item => Number(item.quantityProcessed) >= Number(item.quantityRequested));
    const someProcessed = items.some(item => Number(item.quantityProcessed) > 0);

    let newStatus = 'pendiente';

    if (allCompleted) {
      newStatus = 'completado';
    } else if (someProcessed) {
      newStatus = 'parcial';
    }

    if (order.status !== newStatus) {
      await OrderRepository.update(orderId, {
        status: newStatus
      });
    }
  }

  /**
   * Cancela un pedido
   * @param {number} id - ID del pedido
   * @returns {Promise<Object>} Pedido cancelado
   */
  async cancelOrder(id) {
    return db.transaction(async transaction => {
      const order = await Order.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!order) throw new Error('Order not found');
      if (order.status === 'cancelado') return order;

      const loadedItems = await OrderItem.findAll({
        where: { orderId: id },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      for (const item of loadedItems) {
        const quantityLoaded = Number(item.quantityLoaded || 0);
        if (quantityLoaded > 0) {
          const product = await Product.findByPk(item.productId, { transaction, lock: transaction.LOCK.UPDATE });
          if (!product) throw new Error(`Product ${item.productId} not found`);
          await product.update({ stock: Number(product.stock) + quantityLoaded }, { transaction });
        }
        await item.update({
          quantityLoaded: 0,
          dispatchStatus: 'pendiente',
        }, { transaction });
      }

      return order.update({ status: 'cancelado' }, { transaction });
    });
  }
}

module.exports = new OrderService();