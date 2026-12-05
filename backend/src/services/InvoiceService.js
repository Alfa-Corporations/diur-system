const InvoiceRepository = require('../repositories/InvoiceRepository');
const OrderRepository = require('../repositories/OrderRepository');
const ProductService = require('./ProductService');
const OrderService = require('./OrderService');
const { Customer, Invoice, InvoiceItem, Order, OrderItem, Product, AccountsReceivable, AccountsReceivablePayment } = require('../models');
const db = require('../utils/database');
const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');

/**
 * Servicio de Facturas
 * Maneja la lógica de negocio para gestión de facturas.
 * Incluye creación, cálculo de totales y validaciones de stock.
 */
class InvoiceService {
  /**
   * Lists all unfulfilled order quantities after subtracting quantities already
   * reserved by a pending direct-delivery invoice.
   *
   * @returns {Promise<Array<object>>} Pending order lines with customer and delay data.
   */
  async getPendingDeliveryProducts() {
    const orders = await OrderRepository.findAll();
    const orderItemIds = orders.flatMap(order => (order.items || []).map(item => item.id));
    const reservedRows = orderItemIds.length
      ? await InvoiceItem.findAll({
        attributes: ['orderItemId', 'quantity'],
        where: { orderItemId: { [Op.in]: orderItemIds } },
        include: [{
          model: Invoice,
          as: 'invoice',
          attributes: [],
          required: true,
          where: {
            pendingOrderDelivery: true,
            deliveryStatus: 'pending',
            status: { [Op.ne]: 'cancelled' },
          },
        }],
      })
      : [];
    const reservedByOrderItem = new Map();
    reservedRows.forEach(row => {
      const id = Number(row.orderItemId);
      reservedByOrderItem.set(id, (reservedByOrderItem.get(id) || 0) + Number(row.quantity));
    });

    return orders
      .filter(order => order.type !== 'compra' && order.status !== 'cancelado')
      .flatMap(order => (order.items || []).map(item => {
        const remaining = Math.max(
          0,
          Number(item.quantityRequested) - Number(item.quantityProcessed) - (reservedByOrderItem.get(Number(item.id)) || 0),
        );
        if (remaining === 0) return null;
        return {
          orderId: order.id,
          orderType: order.type,
          orderStatus: order.status,
          orderCreatedAt: order.createdAt,
          deliveryDate: order.deliveryDate,
          customerId: order.customerId,
          customerName: order.customer?.name || order.customerName || '',
          customerIdentification: order.customer?.identificationNumber || null,
          customerPhone: order.customer?.phone || null,
          customerEmail: order.customer?.email || null,
          customerAddress: order.customerAddress || order.customer?.address || null,
          customerCity: order.customer?.city || null,
          customerProvince: order.customer?.province || null,
          orderNote: order.note || null,
          item: {
            id: item.id,
            productId: item.productId,
            productName: item.product?.name || `Producto #${item.productId}`,
            partnumber: item.product?.partnumber || null,
            quantityRequested: Number(item.quantityRequested),
            quantityProcessed: Number(item.quantityProcessed),
            reservedForDelivery: reservedByOrderItem.get(Number(item.id)) || 0,
            remaining,
            unitPrice: Number(item.unitPrice || item.product?.price || 0),
            dispatchStatus: item.dispatchStatus,
          },
        };
      }))
      .filter(Boolean);
  }

  /**
   * Creates one invoice for pending lines of a single customer. Quantities are
   * reserved transactionally and remain unprocessed until delivery evidence is
   * confirmed, preventing duplicate invoices without marking goods delivered.
   *
   * @param {number} userId Authenticated user creating the invoice.
   * @param {number} customerId Customer shared by every selected order line.
   * @param {Array<{orderItemId:number, quantity:number}>} requestedItems Selected order lines.
   * @returns {Promise<object>} Created invoice with receipt number and items.
   */
  async createPendingDeliveryInvoice(userId, customerId, requestedItems) {
    if (!Array.isArray(requestedItems) || requestedItems.length === 0 || requestedItems.length > 100) {
      throw new Error('Selecciona entre 1 y 100 productos pendientes');
    }
    if (!Number.isSafeInteger(Number(customerId)) || Number(customerId) <= 0) {
      throw new Error('El cliente de la factura no es válido');
    }

    const normalizedItems = requestedItems.map(item => ({
      orderItemId: Number(item.orderItemId),
      quantity: Number(item.quantity),
    }));
    if (normalizedItems.some(item =>
      !Number.isSafeInteger(item.orderItemId) || item.orderItemId <= 0
      || !Number.isSafeInteger(item.quantity) || item.quantity <= 0
    )) {
      throw new Error('Cada producto debe tener una orden válida y una cantidad entera mayor a cero');
    }
    if (new Set(normalizedItems.map(item => item.orderItemId)).size !== normalizedItems.length) {
      throw new Error('No repitas un mismo producto de orden en la factura');
    }

    const invoiceId = await db.transaction(async transaction => {
      const orderItems = [];
      for (const requested of normalizedItems) {
        const orderItem = await OrderItem.findByPk(requested.orderItemId, {
          include: [
            { model: Order, as: 'order', include: [{ model: Customer, as: 'customer' }] },
            { model: Product, as: 'product' },
          ],
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!orderItem || !orderItem.order || !orderItem.product) {
          throw new Error(`No se encontró el producto de orden ${requested.orderItemId}`);
        }
        const order = orderItem.order;
        if (!order.customerId || Number(order.customerId) !== Number(customerId)) {
          throw new Error('Todos los productos seleccionados deben pertenecer al mismo cliente');
        }
        if (order.type === 'compra' || order.status === 'cancelado') {
          throw new Error(`La orden ${order.id} no está disponible para facturar`);
        }
        orderItems.push({ ...requested, orderItem, order });
      }

      const reservations = await InvoiceItem.findAll({
        attributes: ['orderItemId', 'quantity'],
        where: { orderItemId: { [Op.in]: normalizedItems.map(item => item.orderItemId) } },
        include: [{
          model: Invoice,
          as: 'invoice',
          attributes: [],
          required: true,
          where: {
            pendingOrderDelivery: true,
            deliveryStatus: 'pending',
            status: { [Op.ne]: 'cancelled' },
          },
        }],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const reservedById = new Map();
      reservations.forEach(row => {
        const id = Number(row.orderItemId);
        reservedById.set(id, (reservedById.get(id) || 0) + Number(row.quantity));
      });

      const customer = await Customer.findByPk(customerId, { transaction, lock: transaction.LOCK.SHARE });
      if (!customer) throw new Error('Cliente no encontrado');
      const invoiceItems = orderItems.map(({ orderItem, quantity }) => {
        const available = Number(orderItem.quantityRequested)
          - Number(orderItem.quantityProcessed)
          - (reservedById.get(Number(orderItem.id)) || 0);
        if (quantity > available) {
          throw new Error(`La cantidad seleccionada para ${orderItem.product.name} supera las ${Math.max(available, 0)} unidades pendientes sin facturar`);
        }
        const price = Number(orderItem.unitPrice || orderItem.product.price || 0);
        return {
          productId: orderItem.productId,
          orderItemId: orderItem.id,
          quantity,
          price,
          total: quantity * price,
        };
      });
      const invoiceNumber = `INV-${Date.now()}-${uuidv4().slice(0, 8).toUpperCase()}`;
      const externalNumber = `DIR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${uuidv4().slice(0, 8).toUpperCase()}`;
      const total = invoiceItems.reduce((sum, item) => sum + item.total, 0);
      const invoice = await Invoice.create({
        invoiceNumber,
        invoiceNumberExternal: externalNumber,
        userId,
        customerId: customer.id,
        documentType: 'sales_note',
        sriStatus: 'not_applicable',
        total,
        status: 'pending',
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerIdentificationType: customer.identificationType || 'none',
        customerIdentification: customer.identificationNumber,
        customerAddress: orderItems.find(item => item.order.customerAddress)?.order.customerAddress || customer.address,
        deliveryStatus: 'pending',
        pendingOrderDelivery: true,
      }, { transaction });
      await InvoiceItem.bulkCreate(
        invoiceItems.map(item => ({ ...item, invoiceId: invoice.id })),
        { transaction },
      );
      return invoice.id;
    });

    return this.getInvoiceById(invoiceId);
  }

  async saveDeliveryEvidence(id, filename, userRole) {
    const invoice = await Invoice.findByPk(id);
    if (!invoice) throw new Error('Factura no encontrada.');
    if (invoice.status === 'cancelled') throw new Error('No se puede adjuntar una foto a una factura eliminada.');
    if (userRole === 'despachador' && invoice.deliveryStatus === 'delivered') {
      throw new Error('No se puede reemplazar la evidencia de una entrega ya cerrada.');
    }

    const previousFilename = invoice.deliveryEvidence;
    await invoice.update({ deliveryEvidence: filename, hasDeliveryEvidence: true });
    return { invoice: await this.getInvoiceById(id), previousFilename };
  }

  async getDeliveryEvidenceReference(id) {
    return await Invoice.findByPk(id, {
      attributes: ['id', 'deliveryEvidence', 'hasDeliveryEvidence', 'status'],
    });
  }

  async resolveCustomer(customerData = {}, documentType = 'consumer_final') {
    if (documentType === 'consumer_final') {
      const [customer] = await Customer.findOrCreate({
        where: { name: 'Consumidor Final', isFinalConsumer: true },
        defaults: {
          email: null,
          phone: null,
          identificationType: 'none',
          identificationNumber: '9999999999999',
          address: 'N/A',
          isFinalConsumer: true,
        },
      });

      return customer;
    }

    const normalizedEmail = customerData.email?.trim()?.toLowerCase() || null;
    const normalizedIdentification = customerData.identificationNumber?.trim() || null;

    const where = normalizedIdentification
      ? { identificationNumber: normalizedIdentification }
      : normalizedEmail
        ? { email: normalizedEmail }
        : null;

    let customer = where ? await Customer.findOne({ where }) : null;

    const payload = {
      name: customerData.name?.trim() || 'Cliente ocasional',
      email: normalizedEmail,
      phone: customerData.phone?.trim() || null,
      identificationType: customerData.identificationType || 'none',
      identificationNumber: normalizedIdentification,
      address: customerData.address?.trim() || null,
      isFinalConsumer: false,
    };

    if (customer) {
      await customer.update(payload);
      return customer;
    }

    return await Customer.create(payload);
  }

  /**
   * Crea una nueva factura
   * @param {Object} invoiceData - Datos de la factura
   * @param {Array} items - Items de la factura
   * @returns {Promise<Object>} Factura creada
   */
  async createInvoice(invoiceData, items, userRole) {
    const { customer: customerData = {}, documentType = 'consumer_final', ...baseInvoiceData } = invoiceData;

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('La factura debe incluir al menos un producto');
    }

    const deliveryEvidence = baseInvoiceData.deliveryEvidence;
    if (deliveryEvidence !== undefined && deliveryEvidence !== null && deliveryEvidence !== '') {
      if (
        typeof deliveryEvidence !== 'string'
        || deliveryEvidence.length > 2800000
        || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(deliveryEvidence)
      ) {
        throw new Error('La foto de entrega no es válida o supera el tamaño permitido');
      }
    }
    baseInvoiceData.deliveryEvidence = deliveryEvidence || null;
    baseInvoiceData.hasDeliveryEvidence = Boolean(deliveryEvidence);
    baseInvoiceData.deliveryStatus = baseInvoiceData.deliveryStatus || 'pending';
    if (!['pending', 'delivered'].includes(baseInvoiceData.deliveryStatus)) {
      throw new Error('El estado de entrega no es válido');
    }
    const orderItemsById = new Map();
    const quantitiesByOrderItemId = new Map();
    const regularQuantitiesByProductId = new Map();
    for (const item of items) {
      if (!Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) <= 0) {
        throw new Error('La cantidad facturada debe ser un entero mayor a cero');
      }

      if (item.orderItemId === undefined || item.orderItemId === null) {
        regularQuantitiesByProductId.set(
          Number(item.productId),
          (regularQuantitiesByProductId.get(Number(item.productId)) || 0) + Number(item.quantity)
        );
        continue;
      }

      const orderItemId = Number(item.orderItemId);
      if (!Number.isSafeInteger(orderItemId) || orderItemId <= 0) {
        throw new Error('El producto de la orden asociado a la factura no es válido');
      }
      let orderItem = orderItemsById.get(orderItemId);
      if (!orderItem) {
        orderItem = await OrderItem.findByPk(orderItemId);
        if (!orderItem) throw new Error(`No se encontró el producto de orden ${orderItemId}`);
        if (Number(orderItem.productId) !== Number(item.productId)) {
          throw new Error('El producto facturado no coincide con el producto de la orden');
        }
        orderItemsById.set(orderItemId, orderItem);
      }
      quantitiesByOrderItemId.set(
        orderItemId,
        (quantitiesByOrderItemId.get(orderItemId) || 0) + Number(item.quantity)
      );
    }

    for (const [orderItemId, quantity] of quantitiesByOrderItemId) {
      const orderItem = orderItemsById.get(orderItemId);
      const order = await Order.findByPk(orderItem.orderId);
      if (!order || order.status === 'cancelado') {
        throw new Error(`La orden ${orderItem.orderId} no está disponible para despacho`);
      }
      if (orderItem.dispatchStatus !== 'en_local') {
        throw new Error(`El producto de la orden ${orderItem.orderId} debe cargarse y recibirse en el local antes de facturar`);
      }
      const remaining = Number(orderItem.quantityRequested) - Number(orderItem.quantityProcessed);
      if (quantity > remaining) {
        throw new Error(`La cantidad a despachar supera lo pendiente en la orden ${orderItem.orderId}`);
      }
      if (quantity > Number(orderItem.quantityLoaded)) {
        throw new Error(`La cantidad supera lo cargado en el vehículo para la orden ${orderItem.orderId}`);
      }
      if (userRole !== 'admin' && quantity !== Number(orderItem.quantityLoaded)) {
        throw new Error('Solo el administrador puede modificar la cantidad cargada para despacho');
      }
    }

    const invoiceNumber = `INV-${Date.now()}-${uuidv4().slice(0, 8).toUpperCase()}`;
    const customer = await this.resolveCustomer(customerData, documentType);

    let total = 0;
    for (const item of items) {
      const product = await ProductService.getProductById(item.productId);
      item.price = item.price ?? product.price;
      item.total = item.quantity * item.price;
      total += item.total;
    }

    for (const [productId, quantity] of regularQuantitiesByProductId) {
      const product = await ProductService.getProductById(productId);
      if (!await ProductService.checkStock(productId, quantity)) {
        throw new Error(`Insufficient stock for product ${product.name}`);
      }
    }

    const customerSnapshot = documentType === 'consumer_final'
      ? {
        customerName: 'Consumidor Final',
        customerEmail: null,
        customerPhone: null,
        customerIdentificationType: 'none',
        customerIdentification: '9999999999999',
        customerAddress: 'N/A',
      }
      : {
        customerName: customerData.name?.trim() || customer.name,
        customerEmail: customerData.email?.trim()?.toLowerCase() || customer.email,
        customerPhone: customerData.phone?.trim() || customer.phone,
        customerIdentificationType: customerData.identificationType || customer.identificationType || 'none',
        customerIdentification: customerData.identificationNumber?.trim() || customer.identificationNumber,
        customerAddress: customerData.address?.trim() || customer.address,
      };

    const invoice = await InvoiceRepository.create({
      ...baseInvoiceData,
      invoiceNumber,
      customerId: customer.id,
      documentType,
      sriStatus: documentType === 'sri_invoice' ? 'pending' : 'not_applicable',
      total,
      ...customerSnapshot,
    }, items);

    // Si el método de pago es crédito, crear una cuenta por cobrar
    // (incluso si creditAmount = 0, para permitir abonos posteriores)
    if (baseInvoiceData.paymentMethod === 'credit' && customer.id) {
      const paidNow = Number(baseInvoiceData.amountReceived || 0);
      const creditAmount = Math.max(0, Number(total) - paidNow);
      console.log('[DEBUG] Creating AR: total=', total, 'paidNow=', paidNow, 'creditAmount=', creditAmount);
      // Crear AR si hay saldo o si el usuario específicamente eligió crédito
      if (creditAmount > 0) {
        await this.createAccountReceivable(invoice.id, customer.id, creditAmount);
      } else if (creditAmount === 0 && paidNow > 0) {
        // Si pagó todo pero eligió método 'credit', crear AR con saldo 0 (permitirá abonos si se reversa)
        console.log('[DEBUG] Creating AR with 0 balance (payment method = credit, fully paid)');
        await this.createAccountReceivable(invoice.id, customer.id, 0);
      }
    }

    for (const [productId, quantity] of regularQuantitiesByProductId) {
      await ProductService.updateStock(productId, -quantity);
    }

    for (const [orderItemId, quantity] of quantitiesByOrderItemId) {
      const orderItem = orderItemsById.get(orderItemId);
      const newProcessed = Number(orderItem.quantityProcessed || 0) + quantity;
      const newQuantityLoaded = Number(orderItem.quantityLoaded || 0) - quantity;
      const isComplete = newProcessed === Number(orderItem.quantityRequested);
      const dispatchStatus = isComplete ? 'entregado' : newQuantityLoaded > 0 ? 'en_local' : 'pendiente';
      const status = isComplete ? 'facturado' : 'en_transito';
      await orderItem.update({
        quantityProcessed: newProcessed,
        quantityLoaded: newQuantityLoaded,
        dispatchStatus,
        status
      });
      await OrderService.checkOrderCompletion(orderItem.orderId);
    }

    return invoice;
  }

  /**
   * Obtiene una factura por ID
   * @param {number} id - ID de la factura
   * @returns {Promise<Object>} Factura encontrada
   */
  async getInvoiceById(id) {
    const invoice = await InvoiceRepository.findById(id);
    if (!invoice) {
      throw new Error('Invoice not found');
    }
    return invoice;
  }

  /**
   * Actualiza el estado de una factura
   * @param {number} id - ID de la factura
   * @param {string} status - Nuevo estado
   * @returns {Promise<Object>} Factura actualizada
   */
  async updateInvoiceStatus(id, status, paymentData = {}) {
    const validStatuses = ['pending', 'paid', 'cancelled'];
    if (!validStatuses.includes(status)) {
      throw new Error('Invalid status');
    }

    const updateData = { status };

    if (status === 'paid') {
      updateData.paidAt = new Date();
      if (paymentData.paymentMethod) updateData.paymentMethod = paymentData.paymentMethod;
      if (paymentData.paymentReference !== undefined) updateData.paymentReference = paymentData.paymentReference;
      if (paymentData.amountReceived !== undefined) updateData.amountReceived = paymentData.amountReceived;
      if (paymentData.changeAmount !== undefined) updateData.changeAmount = paymentData.changeAmount;
    }

    const invoice = await InvoiceRepository.update(id, updateData);

    if (paymentData.paymentMethod === 'credit' && invoice.customerId) {
      const paidNow = Number(paymentData.amountReceived || 0);
      const creditAmount = Math.max(0, Number(invoice.total || 0) - paidNow);
      const existingAR = await AccountsReceivable.findOne({ where: { invoiceId: invoice.id } });

      if (!existingAR) {
        await this.createAccountReceivable(invoice.id, invoice.customerId, creditAmount);
      } else if (existingAR.pendingAmount <= 0 && creditAmount > 0) {
        await existingAR.update({
          totalAmount: creditAmount,
          paidAmount: 0,
          pendingAmount: creditAmount,
          status: 'pending'
        });
      }
    }

    return invoice;
  }

  /**
   * Marca una factura como entregada solo cuando ya existe evidencia guardada.
   *
   * @param {number|string} id Factura entregada.
   * @returns {Promise<Object>} Factura con deliveryStatus delivered.
   */
  async closeInvoiceDelivery(id) {
    await db.transaction(async transaction => {
      const invoice = await Invoice.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!invoice) throw new Error('Invoice not found');
      if (invoice.status === 'cancelled') throw new Error('No se puede cerrar la entrega de una factura cancelada.');
      if (!invoice.hasDeliveryEvidence || !invoice.deliveryEvidence) {
        throw new Error('Adjunta primero la foto de entrega para cerrar la factura.');
      }
      if (invoice.deliveryStatus === 'delivered') return;

      if (invoice.pendingOrderDelivery) {
        const invoiceItems = await InvoiceItem.findAll({
          where: { invoiceId: invoice.id },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        const affectedOrderIds = new Set();
        for (const invoiceItem of invoiceItems) {
          if (!invoiceItem.orderItemId) continue;
          const orderItem = await OrderItem.findByPk(invoiceItem.orderItemId, {
            transaction,
            lock: transaction.LOCK.UPDATE,
          });
          if (!orderItem) throw new Error(`No se encontró el producto de orden ${invoiceItem.orderItemId}`);
          const requested = Number(orderItem.quantityRequested);
          const nextProcessed = Number(orderItem.quantityProcessed) + Number(invoiceItem.quantity);
          if (nextProcessed > requested) {
            throw new Error(`La entrega supera la cantidad pendiente del producto de orden ${orderItem.id}`);
          }
          const remaining = requested - nextProcessed;
          const loaded = Math.min(Number(orderItem.quantityLoaded || 0), remaining);
          const completed = remaining === 0;
          await orderItem.update({
            quantityProcessed: nextProcessed,
            quantityLoaded: loaded,
            status: completed ? 'facturado' : 'en_transito',
            dispatchStatus: completed ? 'entregado' : loaded > 0 ? 'en_local' : 'pendiente',
          }, { transaction });
          affectedOrderIds.add(Number(orderItem.orderId));
        }
        for (const orderId of affectedOrderIds) {
          const order = await Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
          if (!order || order.status === 'cancelado') continue;
          const orderItems = await OrderItem.findAll({ where: { orderId }, transaction });
          const allCompleted = orderItems.length > 0
            && orderItems.every(item => Number(item.quantityProcessed) >= Number(item.quantityRequested));
          const anyProcessed = orderItems.some(item => Number(item.quantityProcessed) > 0);
          const status = allCompleted ? 'completado' : anyProcessed ? 'parcial' : 'pendiente';
          if (order.status !== status) await order.update({ status }, { transaction });
        }
      }

      await invoice.update({ deliveryStatus: 'delivered' }, { transaction });
    });
    return this.getInvoiceById(id);
  }

  async markInvoiceEmailSent(id, email) {
    const invoice = await this.getInvoiceById(id);
    return await InvoiceRepository.update(id, {
      customerEmail: email || invoice.customerEmail,
      emailSentAt: new Date(),
    });
  }

  /**
   * Lista facturas con filtros
   * @param {Object} filters - Filtros opcionales
   * @param {number} limit - Límite
   * @param {number} offset - Desplazamiento
   * @returns {Promise<Array>} Lista de facturas
   */
  async getInvoices(filters = {}, limit = 10, offset = 0) {
    return await InvoiceRepository.findAll(filters, limit, offset);
  }

  async countInvoices(filters = {}) {
    return await InvoiceRepository.count(filters);
  }

  /**
   * Cancela una factura y restaura stock
   * @param {number} id - ID de la factura
   * @returns {Promise<Object>} Factura cancelada
   */
  async cancelInvoice(id) {
    const invoice = await this.getInvoiceById(id);
    if (invoice.status === 'cancelled') {
      throw new Error('Invoice already cancelled');
    }

    for (const item of invoice.items) {
      if (!item.orderItemId && !invoice.hasDeliveryEvidence) {
        await ProductService.updateStock(item.productId, item.quantity);
      }
    }

    // Si la factura tiene una cuenta por cobrar, también cancelarla
    const accountsReceivable = await AccountsReceivable.findOne({ where: { invoiceId: id } });
    if (accountsReceivable) {
      await accountsReceivable.destroy();
    }

    return await this.updateInvoiceStatus(id, 'cancelled');
  }

  /**
   * Crea una cuenta por cobrar para una factura con pago a crédito
   * @param {number} invoiceId - ID de la factura
   * @param {number} customerId - ID del cliente
   * @param {number} amount - Monto de la deuda
   * @returns {Promise<Object>} Cuenta por cobrar creada
   */
  async createAccountReceivable(invoiceId, customerId, amount) {
    const pendingAmount = Number(amount) || 0;
    const status = pendingAmount === 0 ? 'paid' : 'pending';
    return await AccountsReceivable.create({
      invoiceId,
      customerId,
      totalAmount: pendingAmount,
      paidAmount: 0,
      pendingAmount,
      status,
    });
  }

  /**
   * Registra un pago parcial o total de una cuenta por cobrar
   * @param {number} accountsReceivableId - ID de la cuenta por cobrar
   * @param {number} paymentAmount - Monto pagado
   * @returns {Promise<Object>} Cuenta actualizada
   */
  async recordPayment(accountsReceivableId, paymentAmount, options = {}) {
    const account = await AccountsReceivable.findByPk(accountsReceivableId);
    if (!account) {
      throw new Error('Accounts receivable record not found');
    }

    // registrar el abono en la tabla de pagos
    const payment = await AccountsReceivablePayment.create({
      accountsReceivableId,
      amount: paymentAmount,
      paymentMethod: options.paymentMethod || null,
      paymentReference: options.paymentReference || null,
      userId: options.userId || null,
      createdAt: new Date()
    });

    const newPaidAmount = Number(account.paidAmount) + Number(paymentAmount);
    const newPendingAmount = Math.max(0, Number(account.totalAmount) - newPaidAmount);
    const newStatus = newPendingAmount === 0 ? 'paid' : newPaidAmount > 0 ? 'partial' : 'pending';

    await account.update({
      paidAmount: newPaidAmount,
      pendingAmount: newPendingAmount,
      status: newStatus,
      lastPaymentDate: new Date(),
    });

    // devolver cuenta con el pago creado
    const updated = await AccountsReceivable.findByPk(accountsReceivableId, { include: [{ association: 'payments' }, { association: 'customer' }, { association: 'invoice' }] });
    return { account: updated, payment };
  }

  /**
   * Obtiene todas las cuentas por cobrar de un cliente
   * @param {number} customerId - ID del cliente
   * @returns {Promise<Array>} Cuentas por cobrar del cliente
   */
  async getCustomerAccountsReceivable(customerId) {
    return await AccountsReceivable.findAll({
      where: { customerId },
      include: [{ association: 'invoice', include: [{ association: 'items' }] }],
      order: [['createdAt', 'DESC']],
    });
  }
}

module.exports = new InvoiceService();