import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../hooks/redux';
import { Button, Table, Badge, Alert, Row, Col, Form } from 'react-bootstrap';
import type { RootState } from '../redux/store';
import { fetchOrdersStart, fetchOrdersSuccess, fetchOrdersFailure } from '../redux/slices/orderSlice';
import type { Order, OrderItem, RealtimeNotification } from '../../../shared/types';
import apiService from '../services/apiService';
import socketService from '../services/socketService';

/**
 * Dashboard de Pedidos
 * Vista global de todos los pedidos con estados individuales
 */
const OrdersDashboardPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const dispatch = useAppDispatch();
  const { orders, loading, error } = useAppSelector((state: RootState) => state.orders);
  const { user } = useAppSelector(state => state.auth);
  const canViewOrderTotals = user?.role !== 'despachador';

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [filterType, setFilterType] = useState<'all' | 'compra' | 'venta'>('all');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const requestedCustomerId = Number(searchParams.get('customerId'));
  const customerFilterId = Number.isSafeInteger(requestedCustomerId) && requestedCustomerId > 0 ? requestedCustomerId : undefined;

  const loadOrders = useCallback(async () => {
    dispatch(fetchOrdersStart());
    try {
      const { orders: ordersData } = await apiService.getOrders({
        customerId: customerFilterId,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        sortOrder,
      });
      dispatch(fetchOrdersSuccess({ orders: ordersData, totalCount: ordersData.length }));
    } catch {
      dispatch(fetchOrdersFailure('Error al cargar pedidos'));
    }
  }, [createdFrom, createdTo, customerFilterId, dispatch, sortOrder]);

  useEffect(() => {
    void loadOrders();

    const handleOnline = () => {
      setIsOnline(true);
      void loadOrders();
    };
    const handleOffline = () => {
      setIsOnline(false);
      void loadOrders();
    };
    const handleNotification = (notification: RealtimeNotification) => {
      const data = notification.data as { resource?: string } | null;
      if (data?.resource === 'orders') void loadOrders();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    socketService.on('notification', handleNotification);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      socketService.off('notification', handleNotification);
    };
  }, [loadOrders]);

  const rawStatus = searchParams.get('status');
  const statuses: Order['status'][] = ['pendiente', 'parcial', 'completado', 'cancelado'];
  const requestedStatus = statuses.includes(rawStatus as Order['status']) ? rawStatus : null;
  const filteredOrders = orders.filter(order =>
    (customerFilterId === undefined || order.customerId === customerFilterId) &&
    (filterType === 'all' || (filterType === 'compra' ? order.type === 'compra' : order.type !== 'compra')) &&
    (!requestedStatus || order.status === requestedStatus)
  );
  const filterByStatus = (status?: Order['status']) => {
    const params = new URLSearchParams(searchParams);
    if (status) params.set('status', status);
    else params.delete('status');
    setSearchParams(params);
  };
  const filterByType = (type: 'all' | 'compra' | 'venta') => {
    setFilterType(type);
    const params = new URLSearchParams(searchParams);
    params.delete('status');
    setSearchParams(params);
  };

  const getStatusBadge = (status: Order['status']) => {
    const variants: Record<Order['status'], string> = {
      pendiente: 'warning',
      parcial: 'info',
      completado: 'success',
      cancelado: 'danger'
    };
    return <Badge bg={variants[status]}>{status.replace('_', ' ')}</Badge>;
  };

  const getItemStatusBadge = (status: OrderItem['status']) => {
    const variants: Record<OrderItem['status'], string> = {
      pendiente: 'secondary',
      en_transito: 'info',
      en_bodega: 'success',
      repartidor: 'success',
      facturado: 'primary'
    };
    return <Badge bg={variants[status]}>{status.replace('_', ' ')}</Badge>;
  };

  const getTypeBadge = (type: Order['type']) => {
    return <Badge bg={type === 'compra' ? 'info' : 'success'}>{type}</Badge>;
  };

  // Estadísticas
  const stats = {
    total: orders.length,
    pending: orders.filter(o => o.status === 'pendiente').length,
    partial: orders.filter(o => o.status === 'parcial').length,
    completed: orders.filter(o => o.status === 'completado').length,
    compra: orders.filter(o => o.type === 'compra').length,
    venta: orders.filter(o => o.type !== 'compra').length
  };

  return (
    <div className='container mt-4'>
      <div className='orders-dashboard-header'>
        <div>
          <span className='pending-products-eyebrow'>OPERACIONES · RESUMEN</span>
          <h1>Dashboard de pedidos</h1>
          <p>Selecciona un indicador para consultar los pedidos que lo componen.</p>
        </div>
      </div>

      {!isOnline && (
        <Alert variant='warning' className='mb-3'>
          Modo offline - Algunos datos pueden estar desactualizados
        </Alert>
      )}

      {/* Estadísticas */}
      <Row className='orders-dashboard-stats mb-4 g-3'>
        <Col xs={6} md={4} xl={2}>
          <button type='button' className='stat-card stat-card-button text-center' onClick={() => filterByType('all')} aria-pressed={!requestedStatus && filterType === 'all'}>
            <div className='metric-value text-primary'>{stats.total}</div>
            <div>Total pedidos</div>
          </button>
        </Col>
        <Col xs={6} md={4} xl={2}>
          <button type='button' className='stat-card stat-card-button text-center' onClick={() => filterByStatus('pendiente')} aria-pressed={requestedStatus === 'pendiente'}>
            <div className='metric-value text-warning'>{stats.pending}</div>
            <div>Pendientes</div>
          </button>
        </Col>
        <Col xs={6} md={4} xl={2}>
          <button type='button' className='stat-card stat-card-button text-center' onClick={() => filterByStatus('parcial')} aria-pressed={requestedStatus === 'parcial'}>
            <div className='metric-value text-info'>{stats.partial}</div>
            <div>Parciales</div>
          </button>
        </Col>
        <Col xs={6} md={4} xl={2}>
          <button type='button' className='stat-card stat-card-button text-center' onClick={() => filterByStatus('completado')} aria-pressed={requestedStatus === 'completado'}>
            <div className='metric-value text-success'>{stats.completed}</div>
            <div>Completados</div>
          </button>
        </Col>
        <Col xs={6} md={4} xl={2}>
          <button type='button' className='stat-card stat-card-button text-center' onClick={() => filterByType('compra')} aria-pressed={filterType === 'compra'}>
            <div className='metric-value text-info'>{stats.compra}</div>
            <div>Compras</div>
          </button>
        </Col>
        <Col xs={6} md={4} xl={2}>
          <button type='button' className='stat-card stat-card-button text-center' onClick={() => filterByType('venta')} aria-pressed={filterType === 'venta'}>
            <div className='metric-value text-success'>{stats.venta}</div>
            <div>Ventas</div>
          </button>
        </Col>
      </Row>

      {/* Filtros */}
      <div className='orders-dashboard-filters mb-3'>
        <Button variant={filterType === 'all' ? 'primary' : 'outline-primary'} onClick={() => filterByType('all')}>
          Todos
        </Button>
        <Button variant={filterType === 'compra' ? 'primary' : 'outline-primary'} onClick={() => filterByType('compra')}>
          Compras
        </Button>
        <Button variant={filterType === 'venta' ? 'primary' : 'outline-primary'} onClick={() => filterByType('venta')}>
          Ventas
        </Button>
        {requestedStatus && <Button variant='outline-secondary' onClick={() => filterByStatus()}>Quitar filtro de estado</Button>}
      </div>
      <Form className='orders-dashboard-date-filters mb-3'>
        <Form.Group>
          <Form.Label>Desde la fecha de orden</Form.Label>
          <Form.Control type='date' value={createdFrom} max={createdTo || undefined} onChange={event => setCreatedFrom(event.target.value)} />
        </Form.Group>
        <Form.Group>
          <Form.Label>Hasta la fecha de orden</Form.Label>
          <Form.Control type='date' value={createdTo} min={createdFrom || undefined} onChange={event => setCreatedTo(event.target.value)} />
        </Form.Group>
        <Form.Group>
          <Form.Label>Orden de fecha</Form.Label>
          <Form.Select value={sortOrder} onChange={event => setSortOrder(event.target.value as 'asc' | 'desc')}>
            <option value='desc'>Más reciente a más antigua</option>
            <option value='asc'>Más antigua a más reciente</option>
          </Form.Select>
        </Form.Group>
      </Form>

      {error && <Alert variant='danger'>{error}</Alert>}

      {loading ? (
        <div className='text-center'>Cargando pedidos...</div>
      ) : (
        <Table striped bordered hover responsive>
          <thead>
            <tr>
              <th>ID</th>
              <th>Tipo</th>
              <th>Estado General</th>
              <th>Cliente/Proveedor</th>
              {canViewOrderTotals && <th>Total</th>}
              <th>Estados de Productos</th>
              <th>Fecha y hora</th>
              <th>Entrega comprometida</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.length === 0 && (
              <tr>              <td colSpan={canViewOrderTotals ? 8 : 7} className='text-center text-muted py-4'>No hay pedidos para este filtro.</td></tr>
            )}
            {filteredOrders.map(order => (
              <tr key={order.id}>
                <td>{order.id}</td>
                <td>{getTypeBadge(order.type)}</td>
                <td>{getStatusBadge(order.status)}</td>
                <td>{order.customerName || 'N/A'}</td>
                {canViewOrderTotals && <td>${order.total}</td>}
                <td>
                  <div className='d-flex flex-wrap gap-1'>
                    {order.items?.map(item => (
                      <small key={item.id} className='me-1'>
                        {item.product?.name}: {getItemStatusBadge(item.status)}
                      </small>
                    ))}
                  </div>
                </td>
                <td>{new Date(order.createdAt).toLocaleString()}</td>
                <td>{order.deliveryDate ? new Date(`${order.deliveryDate}T00:00:00`).toLocaleDateString() : 'Sin fecha'}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
};

export default OrdersDashboardPage;
