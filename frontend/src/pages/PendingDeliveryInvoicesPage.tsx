import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Form, Spinner } from 'react-bootstrap';
import type { Invoice, PendingDeliveryProduct } from '../../../shared/types';
import apiService from '../services/apiService';
import { getDeliveryTiming, useBusinessDate } from '../utils/orderDelivery';
import { buildPendingDeliveryInvoiceWhatsAppMessage } from '../utils/orderMessaging';

type CreatedInvoice = {
  invoice: Invoice;
  whatsappUrl: string;
};

/**
 * Shows outstanding products across orders and creates a single pending-delivery
 * invoice for selected products belonging to the same customer.
 */
const PendingDeliveryInvoicesPage: React.FC = () => {
  const [products, setProducts] = useState<PendingDeliveryProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [refreshKey, setRefreshKey] = useState(0);
  const [customerId, setCustomerId] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [createdInvoice, setCreatedInvoice] = useState<CreatedInvoice | null>(null);
  const today = useBusinessDate();

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadProducts = async () => {
      setLoading(true);
      setError('');
      try {
        const pending = await apiService.getPendingDeliveryProducts();
        if (active) setProducts(pending);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar los pendientes.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProducts();
    return () => {
      active = false;
    };
  }, [online, refreshKey]);

  const customers = useMemo(() => {
    const unique = new Map<number, string>();
    products.forEach(row => unique.set(row.customerId, row.customerName || `Cliente #${row.customerId}`));
    return Array.from(unique, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return products.filter(row => {
      if (customerId && String(row.customerId) !== customerId) return false;
      if (!query) return true;
      return [
        row.customerName,
        row.customerIdentification,
        row.item.productName,
        row.item.partnumber,
        row.orderId,
      ].some(value => String(value ?? '').toLocaleLowerCase().includes(query));
    });
  }, [customerId, products, search]);

  const selectedProducts = useMemo(() => products.flatMap(row => {
    const value = selected[row.item.id];
    if (value === undefined) return [];
    const quantity = Number(value);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > row.item.remaining) return [];
    return [{ row, quantity }];
  }), [products, selected]);

  const selectedCount = Object.keys(selected).length;
  const hasInvalidSelection = selectedProducts.length !== selectedCount;
  const selectedTotal = selectedProducts.reduce((sum, entry) => sum + entry.quantity * entry.row.item.unitPrice, 0);
  const selectedUnits = selectedProducts.reduce((sum, entry) => sum + entry.quantity, 0);

  /**
   * Selects or removes a product while keeping every invoice limited to one
   * customer, even when its products come from multiple orders.
   *
   * @param row Pending product line selected in the table.
   * @param checked Whether the checkbox should be selected.
   */
  const updateSelection = (row: PendingDeliveryProduct, checked: boolean) => {
    if (checked && customerId && Number(customerId) !== row.customerId) {
      setError('Una factura solo puede incluir productos de un mismo cliente.');
      return;
    }
    if (checked && !customerId) setCustomerId(String(row.customerId));
    setError('');
    setCreatedInvoice(null);
    setSelected(current => {
      const next = { ...current };
      if (checked) next[row.item.id] = String(row.item.remaining);
      else delete next[row.item.id];
      return next;
    });
  };

  /**
   * Creates the invoice for the selected customer, then opens a prepared
   * WhatsApp message in a user-controlled tab. The order lines remain pending.
   */
  const handleCreateInvoice = async () => {
    if (!online || creating || !customerId || selectedProducts.length === 0) return;
    const popup = window.open('about:blank', '_blank');
    setCreating(true);
    setError('');
    setSuccess('');
    try {
      const invoice = await apiService.createPendingDeliveryInvoice(Number(customerId), selectedProducts.map(({ row, quantity }) => ({
        orderItemId: row.item.id,
        quantity,
      })));
      const orderIds = Array.from(new Set(selectedProducts.map(({ row }) => row.orderId)));
      const whatsapp = buildPendingDeliveryInvoiceWhatsAppMessage(invoice, orderIds);
      setCreatedInvoice({ invoice, whatsappUrl: whatsapp.url });
      setSuccess(`Comprobante ${invoice.invoiceNumber} creado para ${invoice.customerName}. Los productos continúan pendientes hasta confirmar la entrega.`);
      if (popup) {
        popup.opener = null;
        popup.location.href = whatsapp.url;
      }
      setSelected({});
      setCustomerId('');
      setRefreshKey(value => value + 1);
    } catch (createError) {
      if (popup && !popup.closed) popup.close();
      setError(createError instanceof Error ? createError.message : 'No se pudo crear el comprobante.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className='container-fluid py-4 px-3 px-lg-5'>
      <header className='d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4'>
        <div>
          <span className='text-uppercase text-muted small fw-semibold'>Facturación · Entrega pendiente</span>
          <h1 className='h2 mt-2 mb-1'>Productos pendientes de entregar</h1>
          <p className='text-muted mb-0'>Selecciona productos del mismo cliente, incluso de distintas órdenes, crea el comprobante y compártelo por WhatsApp.</p>
        </div>
        <Button variant='outline-primary' onClick={() => setRefreshKey(value => value + 1)} disabled={loading || creating}>
          Actualizar
        </Button>
      </header>

      {!online && <Alert variant='warning'>Sin conexión: puedes revisar la información guardada en pantalla, pero debes conectarte para actualizar o facturar.</Alert>}
      {error && <Alert variant='danger' dismissible onClose={() => setError('')}>{error}</Alert>}
      {success && <Alert variant='success' dismissible onClose={() => setSuccess('')}>{success}</Alert>}
      {createdInvoice && (
        <Alert variant='info'>
          <div><strong>Comprobante:</strong> {createdInvoice.invoice.invoiceNumber}</div>
          <div className='small text-muted'>WhatsApp abre el mensaje preparado y permite elegir el contacto. El sistema no adjunta un archivo ni lo envía automáticamente.</div>
          <Button as='a' href={createdInvoice.whatsappUrl} target='_blank' rel='noopener noreferrer' variant='success' size='sm' className='mt-2'>
            Abrir WhatsApp
          </Button>
        </Alert>
      )}

      <section className='row g-3 mb-4' aria-label='Filtros de pendientes'>
        <Form.Group className='col-12 col-md-5'>
          <Form.Label htmlFor='pending-invoice-customer'>Cliente de la factura</Form.Label>
          <Form.Select
            id='pending-invoice-customer'
            value={customerId}
            onChange={event => {
              setCustomerId(event.target.value);
              setSelected({});
              setCreatedInvoice(null);
              setError('');
            }}
          >
            <option value=''>Selecciona un cliente para filtrar y facturar</option>
            {customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name} · #{customer.id}</option>)}
          </Form.Select>
        </Form.Group>
        <Form.Group className='col-12 col-md-5'>
          <Form.Label htmlFor='pending-invoice-search'>Buscar</Form.Label>
          <Form.Control
            id='pending-invoice-search'
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder='Producto, identificación u orden'
          />
        </Form.Group>
        <div className='col-12 col-md-2 d-flex align-items-end'>
          <div className='small text-muted'>{selectedUnits} unidad(es) · ${selectedTotal.toFixed(2)}</div>
        </div>
      </section>

      {customerId && selectedProducts.length > 0 && (
        <section className='bg-light border rounded p-3 mb-4'>
          <div className='d-flex justify-content-between align-items-center flex-wrap gap-2'>
            <div>
              <strong>Comprobante para {customers.find(customer => String(customer.id) === customerId)?.name}</strong>
              <div className='small text-muted'>Órdenes: {Array.from(new Set(selectedProducts.map(({ row }) => row.orderId))).map(id => `#${id}`).join(', ')}</div>
            </div>
            <Button variant='primary' onClick={() => void handleCreateInvoice()} disabled={!online || creating || hasInvalidSelection}>
              {creating ? <><Spinner animation='border' size='sm' className='me-2' />Creando comprobante...</> : 'Crear comprobante y abrir WhatsApp'}
            </Button>
          </div>
          {hasInvalidSelection && <div className='text-danger small mt-2'>Revisa las cantidades: deben ser números enteros mayores que cero y no superar el pendiente.</div>}
        </section>
      )}

      {loading ? (
        <div className='text-center py-5'><Spinner animation='border' role='status' /><span className='visually-hidden'>Cargando productos...</span></div>
      ) : filteredProducts.length === 0 ? (
        <Alert variant='info'>{products.length ? 'No hay resultados para los filtros seleccionados.' : 'No hay productos pendientes de entrega sin facturar.'}</Alert>
      ) : (
        <div className='table-responsive'>
          <table className='table table-hover align-middle'>
            <thead>
              <tr>
                <th scope='col'>Seleccionar</th>
                <th scope='col'>Cliente</th>
                <th scope='col'>Orden</th>
                <th scope='col'>Producto</th>
                <th scope='col'>Pendiente</th>
                <th scope='col'>Atraso</th>
                <th scope='col'>Estado</th>
                <th scope='col'>Cantidad a facturar</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map(row => {
                const checked = selected[row.item.id] !== undefined;
                const timing = getDeliveryTiming(row.deliveryDate, row.item.remaining, today);
                return (
                  <tr key={row.item.id}>
                    <td>
                      <Form.Check
                        type='checkbox'
                        aria-label={`Seleccionar ${row.item.productName} de la orden ${row.orderId}`}
                        checked={checked}
                        onChange={event => updateSelection(row, event.target.checked)}
                        disabled={!customerId || Number(customerId) !== row.customerId || creating}
                      />
                    </td>
                    <td>
                      <div className='fw-semibold'>{row.customerName}</div>
                      <small className='text-muted'>{row.customerIdentification || `Cliente #${row.customerId}`}</small>
                    </td>
                    <td>
                      <div>#{row.orderId}</div>
                      <small className='text-muted'>{new Date(row.orderCreatedAt).toLocaleDateString('es-EC')}</small>
                    </td>
                    <td>
                      <div>{row.item.productName}</div>
                      {row.item.partnumber && <small className='text-muted'>{row.item.partnumber}</small>}
                    </td>
                    <td>{row.item.remaining}</td>
                    <td>{timing ? <Badge bg={timing.variant}>{timing.label}</Badge> : <span className='text-muted'>Sin fecha</span>}</td>
                    <td><Badge bg='secondary'>{row.item.dispatchStatus || 'pendiente'}</Badge></td>
                    <td>
                      {checked ? (
                        <Form.Control
                          type='number'
                          min={1}
                          max={row.item.remaining}
                          step={1}
                          value={selected[row.item.id]}
                          aria-label={`Cantidad de ${row.item.productName}`}
                          onChange={event => setSelected(current => ({ ...current, [row.item.id]: event.target.value }))}
                          disabled={creating}
                          style={{ maxWidth: 140 }}
                        />
                      ) : <span className='text-muted'>—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
};

export default PendingDeliveryInvoicesPage;
