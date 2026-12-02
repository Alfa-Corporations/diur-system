import React, { useEffect, useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import { Alert, Badge, Button, Form, Spinner } from 'react-bootstrap';
import type { Order, OrderItem } from '../../../shared/types';
import { useAppSelector } from '../hooks/redux';
import { usePermissions } from '../hooks/permissions';
import apiService from '../services/apiService';
import { getDeliveryTiming, useBusinessDate } from '../utils/orderDelivery';

type PendingDelivery = {
  order: Order;
  item: OrderItem;
  remaining: number;
  availableToDeliver: number;
};

type DraftInvoiceItem = {
  order: Order;
  orderItem: OrderItem;
  quantity: number;
  price: number;
};

const normalizeCustomerValue = (value?: string | null) => value?.trim().toLocaleLowerCase() || '';

/** Returns the display name used to group outstanding deliveries by customer. */
const getCustomerName = (order: Order) => order.customer?.name || order.customerName || 'Cliente sin nombre';

const isSameCustomer = (firstOrder: Order, secondOrder: Order) => {
  const firstCustomerId = firstOrder.customer?.id;
  const secondCustomerId = secondOrder.customer?.id;
  if (firstCustomerId != null && secondCustomerId != null) {
    return String(firstCustomerId) === String(secondCustomerId);
  }

  const firstIdentification = normalizeCustomerValue(firstOrder.customer?.identificationNumber);
  const secondIdentification = normalizeCustomerValue(secondOrder.customer?.identificationNumber);
  if (firstIdentification && secondIdentification) {
    return firstIdentification === secondIdentification;
  }

  const firstName = normalizeCustomerValue(firstOrder.customer?.name || firstOrder.customerName);
  const secondName = normalizeCustomerValue(secondOrder.customer?.name || secondOrder.customerName);
  return Boolean(firstName && secondName && firstName === secondName);
};

const PendingDeliveriesPage: React.FC = () => {
  const { hasPermission } = usePermissions();
  const { user } = useAppSelector(state => state.auth);
  const isAdmin = user?.role === 'admin';
  const canDispatch = hasPermission('actualizar_orden') || hasPermission('gestionar_items_orden') || user?.role === 'admin';
  const canCreateInvoice = user?.role !== 'despachador' && (hasPermission('crear_factura') || user?.role === 'admin');
  const [orders, setOrders] = useState<Order[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [loading, setLoading] = useState(true);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [invoiceItems, setInvoiceItems] = useState<DraftInvoiceItem[]>([]);
  const [invoiceNumberExternal, setInvoiceNumberExternal] = useState('');
  const [expandedItems, setExpandedItems] = useState<Set<number>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'customer' | 'product' | 'orderDate' | 'deliveryDate' | 'delay' | 'status'>('delay');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [statusFilter, setStatusFilter] = useState('');
  const today = useBusinessDate();

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadOrders = async () => {
      setLoading(true);
      setError(null);
      try {
        const orderData = (await apiService.getOrders()).orders;
        if (active) setOrders(orderData);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar las órdenes.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadOrders();
    return () => {
      active = false;
    };
  }, [isOnline, refreshKey]);

  const pendingDeliveries = useMemo<PendingDelivery[]>(() => {
    return orders
      .filter(order => order.type !== 'compra' && order.status !== 'cancelado')
      .flatMap(order =>
        (order.items || [])
          .map(item => {
            const remaining = Math.max(0, Number(item.quantityRequested) - Number(item.quantityProcessed));
            return {
              order,
              item,
              remaining,
              availableToDeliver: Math.min(remaining, Number(item.quantityLoaded || 0)),
            };
          })
          .filter(delivery => delivery.remaining > 0 && delivery.item.dispatchStatus !== 'entregado')
      );
  }, [orders]);

  /**
   * Combina búsqueda, estado y ordenamiento sin modificar las órdenes originales.
   * El orden por retraso prioriza los compromisos vencidos.
   */
  const filteredDeliveries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return pendingDeliveries.filter(({ order, item }) => {
      if (statusFilter && item.dispatchStatus !== statusFilter) return false;
      if (!query) return true;
      return [
        order.customer?.name,
        order.customer?.identificationNumber,
        order.customerName,
        item.product?.name,
      ].some(value => String(value || '').toLocaleLowerCase().includes(query));
    }).slice().sort((first, second) => {
      let comparison = 0;
      if (sortBy === 'customer') {
        comparison = getCustomerName(first.order).localeCompare(getCustomerName(second.order), 'es', { sensitivity: 'base' });
      } else if (sortBy === 'product') {
        comparison = String(first.item.product?.name || '').localeCompare(String(second.item.product?.name || ''), 'es', { sensitivity: 'base' });
      } else if (sortBy === 'orderDate') {
        comparison = new Date(first.order.createdAt).getTime() - new Date(second.order.createdAt).getTime();
      } else if (sortBy === 'deliveryDate') {
        comparison = String(first.order.deliveryDate || '9999-12-31').localeCompare(String(second.order.deliveryDate || '9999-12-31'));
      } else if (sortBy === 'delay') {
        const firstDelay = getDeliveryTiming(first.order.deliveryDate, first.remaining, today)?.lateDays ?? -1;
        const secondDelay = getDeliveryTiming(second.order.deliveryDate, second.remaining, today)?.lateDays ?? -1;
        comparison = firstDelay - secondDelay;
      } else {
        comparison = first.item.dispatchStatus.localeCompare(second.item.dispatchStatus);
      }
      return (sortDirection === 'asc' ? comparison : -comparison) || first.item.id - second.item.id;
    });
  }, [pendingDeliveries, search, sortBy, sortDirection, statusFilter, today]);

  const deliveriesByCustomer = useMemo(() => {
    const groups = new Map<string, { name: string; deliveries: PendingDelivery[] }>();
    filteredDeliveries.forEach(delivery => {
      const name = delivery.order.customer?.name || delivery.order.customerName || 'Cliente sin nombre';
      const normalizedName = name.trim().toLocaleLowerCase();
      const key = delivery.order.customer?.id
        ? `customer-${delivery.order.customer.id}`
        : name === 'Cliente sin nombre'
          ? `order-${delivery.order.id}`
          : `name-${normalizedName}`;
      const group = groups.get(key) || { name, deliveries: [] as PendingDelivery[] };
      group.deliveries.push(delivery);
      groups.set(key, group);
    });
    return Array.from(groups.values());
  }, [filteredDeliveries]);

  const activeOrdersCount = orders.filter(order => order.type !== 'compra' && order.status !== 'cancelado').length;
  const pendingOrdersCount = new Set(filteredDeliveries.map(delivery => delivery.order.id)).size;
  const pendingUnitsCount = filteredDeliveries.reduce((total, delivery) => total + delivery.remaining, 0);

  const updateQuantity = (itemId: number, value: string) => {
    setQuantities(current => ({ ...current, [itemId]: value }));
  };

  const toggleItemDetails = (itemId: number) => {
    setExpandedItems(current => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleAddToInvoice = (delivery: PendingDelivery) => {
    if (!isOnline || !canDispatch || !canCreateInvoice || invoiceLoading) return;

    const quantity = Number(quantities[delivery.item.id] || delivery.availableToDeliver);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > delivery.availableToDeliver) {
      setError(`Ingresa una cantidad entera entre 1 y ${delivery.availableToDeliver} cargadas y recibidas.`);
      setSuccess(null);
      return;
    }

    if (invoiceOrder && !isSameCustomer(invoiceOrder, delivery.order)) {
      setError('La pre-factura solo puede incluir productos del mismo cliente.');
      setSuccess(null);
      return;
    }

    if (invoiceItems.some(item => item.orderItem.id === delivery.item.id)) {
      setError('Este producto ya está agregado a la pre-factura.');
      setSuccess(null);
      return;
    }

    setError(null);
    setSuccess(null);
    setInvoiceOrder(delivery.order);
    setInvoiceItems(current => [
      ...current,
      {
        order: delivery.order,
        orderItem: delivery.item,
        quantity,
        price: Number(delivery.item.unitPrice || delivery.item.product?.price || 0)
      }
    ]);
    setQuantities(current => ({ ...current, [delivery.item.id]: '' }));
  };

  const handleRemoveInvoiceItem = (orderItemId: number) => {
    const remainingItems = invoiceItems.filter(item => item.orderItem.id !== orderItemId);
    setInvoiceItems(remainingItems);
    if (remainingItems.length === 0) setInvoiceOrder(null);
  };

  const handleCreateInvoice = async () => {
    if (!isOnline || !canDispatch || !canCreateInvoice || !invoiceOrder || invoiceItems.length === 0 || invoiceLoading) return;

    const externalNumber = invoiceNumberExternal.trim();
    if (!externalNumber) {
      setError('Ingresa el número de referencia de la factura.');
      setSuccess(null);
      return;
    }

    setInvoiceLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const customerOrder = invoiceItems.find(item => item.order.customer)?.order || invoiceOrder;
      const customer = customerOrder.customer;
      const invoice = await apiService.createInvoice({
        invoiceNumberExternal: `001-011-${String(externalNumber).padStart(10, '0')}`,
        documentType: customer?.name || customerOrder.customerName ? 'sales_note' : 'consumer_final',
        customer: {
          name: customer?.name || customerOrder.customerName || 'Cliente ocasional',
          email: customer?.email || undefined,
          phone: customer?.phone || undefined,
          identificationType: customer?.identificationType || 'none',
          identificationNumber: customer?.identificationNumber || undefined,
          address: customer?.address || customerOrder.customerAddress || undefined
        },
        items: invoiceItems.map(({ orderItem, quantity, price }) => ({
          productId: orderItem.productId,
          quantity,
          price,
          orderItemId: orderItem.id
        }))
      });

      const affectedOrderIds = Array.from(new Set(invoiceItems.map(item => item.order.id)));
      setSuccess(`Factura ${invoice.invoiceNumber || `#${invoice.id}`} creada con referencia ${externalNumber}. Se actualizaron el inventario y las órdenes ${affectedOrderIds.map(id => `#${id}`).join(', ')}.`);
      setInvoiceOrder(null);
      setInvoiceItems([]);
      setInvoiceNumberExternal('');
      setQuantities({});
      setRefreshKey(current => current + 1);
    } catch (invoiceError) {
      setError(
        isAxiosError<{ message?: string }>(invoiceError)
          ? invoiceError.response?.data?.message || invoiceError.message
          : invoiceError instanceof Error
            ? invoiceError.message
            : 'No se pudo crear la factura.'
      );
    } finally {
      setInvoiceLoading(false);
    }
  };

  return (
    <main className='container-fluid pending-deliveries-page'>
      <header className='pending-deliveries-header'>
        <div>
          <span className='eyebrow'>Operaciones</span>
          <h1 className='mt-2 mb-1'>Despachos pendientes</h1>
          <p className='mb-0'>Vista global de los productos por entregar, agrupados por cliente y orden.</p>
        </div>
        <Button variant='outline-primary' onClick={() => setRefreshKey(current => current + 1)} disabled={loading} aria-label='Actualizar órdenes'>
          Actualizar
        </Button>
      </header>

      {!isOnline && <Alert variant='warning'>Modo sin conexión: puedes consultar los datos guardados, pero no despachar.</Alert>}
      {!canDispatch && <Alert variant='info'>Tu usuario puede consultar los pendientes, pero no tiene permiso para despachar.</Alert>}
      {user?.role === 'despachador' && <Alert variant='info'>El despachador puede consultar órdenes, preparar la carga y registrar entregas con fotografía.</Alert>}
      {canDispatch && !canCreateInvoice && user?.role !== 'despachador' && <Alert variant='info'>Para despachar productos desde este módulo también necesitas permiso para crear facturas.</Alert>}
      {canDispatch && canCreateInvoice && !isAdmin && <Alert variant='info'>Solo se muestran productos recibidos y cantidades cargadas. Solo un administrador puede modificar la cantidad.</Alert>}
      {error && <Alert variant='danger' dismissible onClose={() => setError(null)}>{error}</Alert>}
      {success && <Alert variant='success' dismissible onClose={() => setSuccess(null)}>{success}</Alert>}

      {invoiceOrder && invoiceItems.length > 0 && (
        <section className='border rounded bg-white p-3 mb-4' aria-label='Pre-factura'>
          <div className='d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3'>
            <div>
              <span className='pending-section-label'>Pre-factura</span>
              <h2 className='h5 mb-1'>{invoiceOrder.customer?.name || invoiceOrder.customerName || 'Cliente sin nombre'}</h2>
              <small className='text-muted'>
                Órdenes incluidas: {Array.from(new Set(invoiceItems.map(item => item.order.id))).map(id => `#${id}`).join(', ')}
              </small>
            </div>
            <strong>
              Total: ${invoiceItems.reduce((total, item) => total + item.quantity * item.price, 0).toFixed(2)}
            </strong>
          </div>
          <div className='table-responsive'>
            <table className='table table-sm align-middle'>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Orden</th>
                  <th>Cantidad</th>
                  <th>Precio unitario</th>
                  <th>Subtotal</th>
                  <th><span className='visually-hidden'>Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {invoiceItems.map(({ order, orderItem, quantity, price }) => (
                  <tr key={orderItem.id}>
                    <td>{orderItem.product?.name || `Producto #${orderItem.productId}`}</td>
                    <td>#{order.id}</td>
                    <td>{quantity}</td>
                    <td>${price.toFixed(2)}</td>
                    <td>${(quantity * price).toFixed(2)}</td>
                    <td>
                      <Button variant='outline-danger' size='sm' onClick={() => handleRemoveInvoiceItem(orderItem.id)} disabled={invoiceLoading}>
                        Retirar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Form.Group className='mb-3' controlId='invoiceNumberExternal'>
            <Form.Label>Número de referencia de la factura</Form.Label>
            <Form.Control
              value={invoiceNumberExternal}
              onChange={event => setInvoiceNumberExternal(event.target.value)}
              placeholder='123'
              required
              disabled={invoiceLoading}
            />
          </Form.Group>
          <Button variant='success' onClick={() => void handleCreateInvoice()} disabled={!isOnline || invoiceLoading || !invoiceNumberExternal.trim()}>
            {invoiceLoading ? <><Spinner animation='border' size='sm' className='me-2' />Creando factura...</> : 'Crear factura y confirmar despacho'}
          </Button>
        </section>
      )}

      <section className='pending-deliveries-stats' aria-label='Resumen de despachos'>
        <div className='pending-stat-card'>
          <span>Órdenes activas</span>
          <strong>{activeOrdersCount}</strong>
        </div>
        <div className='pending-stat-card'>
          <span>Órdenes con pendientes</span>
          <strong>{pendingOrdersCount}</strong>
        </div>
        <div className='pending-stat-card pending-stat-card--highlight'>
          <span>Unidades por entregar</span>
          <strong>{pendingUnitsCount}</strong>
        </div>
      </section>
      <Form className='pending-deliveries-filters'>
        <Form.Group>
          <Form.Label>Buscar cliente o producto</Form.Label>
          <Form.Control value={search} onChange={event => setSearch(event.target.value)} placeholder='Nombre, identificación o producto' />
        </Form.Group>
        <Form.Group>
          <Form.Label>Estado de entrega</Form.Label>
          <Form.Select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value=''>Todos los estados</option>
            <option value='pendiente'>Pendiente de carga</option>
            <option value='cargando'>Cargando</option>
            <option value='en_local'>Recibido en local</option>
          </Form.Select>
        </Form.Group>
        <Form.Group>
          <Form.Label>Ordenar por</Form.Label>
          <Form.Select value={sortBy} onChange={event => setSortBy(event.target.value as typeof sortBy)}>
            <option value='customer'>Cliente</option>
            <option value='product'>Producto</option>
            <option value='orderDate'>Fecha de orden</option>
            <option value='deliveryDate'>Fecha comprometida</option>
            <option value='delay'>Mayor retraso</option>
            <option value='status'>Estado de entrega</option>
          </Form.Select>
        </Form.Group>
        <Button variant='outline-secondary' onClick={() => setSortDirection(current => current === 'asc' ? 'desc' : 'asc')}>
          {sortDirection === 'asc' ? 'Ascendente ↑' : 'Descendente ↓'}
        </Button>
      </Form>

      {loading ? (
        <div className='pending-deliveries-loading'><Spinner animation='border' role='status' /><span>Cargando órdenes...</span></div>
      ) : filteredDeliveries.length === 0 ? (
        <section className='pending-deliveries-empty'>
          <span aria-hidden='true'>✓</span>
          <h2 className='h5'>{pendingDeliveries.length ? 'Sin resultados' : 'Todo al día'}</h2>
          <p className='mb-0'>{pendingDeliveries.length ? 'Ajusta los filtros para ver productos pendientes.' : 'No hay productos pendientes de entrega.'}</p>
        </section>
      ) : (
        <section className='pending-customer-list' aria-label='Productos pendientes por cliente'>
          {deliveriesByCustomer.map(customer => (
            <article className='pending-customer-card' key={customer.name + customer.deliveries[0].order.id}>
              <header className='pending-customer-heading'>
                <div>
                  <span className='pending-section-label'>Cliente</span>
                  <h2>{customer.name}</h2>
                </div>
                <Badge bg='primary'>{customer.deliveries.reduce((total, delivery) => total + delivery.remaining, 0)} pendientes</Badge>
              </header>

              <div className='pending-delivery-list'>
                {customer.deliveries.map(delivery => {
                  const expanded = expandedItems.has(delivery.item.id);
                  return (
                    <div className='pending-delivery-row' key={delivery.item.id}>
                      <div className='pending-delivery-main'>
                        <div className='pending-delivery-product'>
                          <strong>{delivery.item.product?.name || `Producto #${delivery.item.productId}`}</strong>
                          <span>{delivery.remaining} pendientes · {delivery.availableToDeliver} cargadas y recibidas</span>
                          {(() => {
                            const timing = getDeliveryTiming(delivery.order.deliveryDate, delivery.remaining, today);
                            return timing ? <Badge bg={timing.variant}>{timing.label}</Badge> : null;
                          })()}
                        </div>
                        <div className='pending-delivery-order'>
                          <span>Orden #{delivery.order.id}</span>
                          <span>{delivery.order.type === 'venta al mayor' ? 'Venta al mayor' : 'Venta'}</span>
                        </div>
                        <div className='pending-delivery-actions'>
                          <Button variant='link' size='sm' className='pending-details-toggle' onClick={() => toggleItemDetails(delivery.item.id)} aria-expanded={expanded}>
                            {expanded ? 'Ver menos' : 'Ver más'}
                          </Button>
                          {canCreateInvoice && <Form.Control
                            className='pending-quantity-input'
                            type='number'
                            min={1}
                            max={delivery.availableToDeliver}
                            step={1}
                            aria-label={`Cantidad a despachar de ${delivery.item.product?.name || 'producto'}`}
                            value={quantities[delivery.item.id] ?? String(delivery.availableToDeliver)}
                            onChange={event => updateQuantity(delivery.item.id, event.target.value)}
                            disabled={!isOnline || !canDispatch || invoiceLoading || !isAdmin || delivery.availableToDeliver === 0}
                          />}
                          {canCreateInvoice && <Button
                            variant='primary'
                            onClick={() => handleAddToInvoice(delivery)}
                            disabled={!isOnline || !canDispatch || invoiceLoading || delivery.availableToDeliver === 0}
                          >
                            Agregar a factura
                          </Button>}
                        </div>
                      </div>
                      <div className={`pending-delivery-details${expanded ? ' is-expanded' : ''}`}>
                        <span>Solicitado: <strong>{delivery.item.quantityRequested}</strong></span>
                        <span>Despachado: <strong>{delivery.item.quantityProcessed}</strong></span>
                        <span>Cargado en camión: <strong>{delivery.item.quantityLoaded}</strong></span>
                        <span>Estado de entrega: <Badge bg={delivery.item.dispatchStatus === 'en_local' ? 'success' : delivery.item.dispatchStatus === 'cargando' ? 'warning' : 'secondary'} text={delivery.item.dispatchStatus === 'cargando' ? 'dark' : undefined}>{delivery.item.dispatchStatus}</Badge></span>
                        <span>Fecha y hora: <strong>{new Date(delivery.order.createdAt).toLocaleString()}</strong></span>
                        <span>Fecha comprometida: <strong>{delivery.order.deliveryDate ? new Date(`${delivery.order.deliveryDate}T00:00:00`).toLocaleDateString() : 'Sin fecha'}</strong></span>
                        {user?.role !== 'despachador' && <>
                          <span>Precio unitario: <strong>${Number(delivery.item.unitPrice || 0).toFixed(2)}</strong></span>
                          <span>Total de la orden: <strong>${Number(delivery.order.total || 0).toFixed(2)}</strong></span>
                        </>}
                        {delivery.item.product?.partnumber && <span>Código: <strong>{delivery.item.product.partnumber}</strong></span>}
                        {delivery.order.note && <span>Nota de la orden: <strong>{delivery.order.note}</strong></span>}
                        {(delivery.order.customer?.phone || delivery.order.customerAddress || delivery.order.customer?.address) && (
                          <span className='pending-delivery-contact'>
                            Contacto: <strong>{delivery.order.customer?.phone || '—'}</strong>
                            {(delivery.order.customerAddress || delivery.order.customer?.address) && ` · ${delivery.order.customerAddress || delivery.order.customer.address}`}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
};

export default PendingDeliveriesPage;
