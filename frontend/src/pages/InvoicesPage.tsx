import React, { useCallback, useEffect, useMemo, useState } from 'react';
//import { useNavigate } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Modal, ProgressBar, Spinner } from 'react-bootstrap';
import { useAppDispatch, useAppSelector } from '../hooks/redux';
import { usePermissions } from '../hooks/permissions';
import { fetchInvoicesStart, fetchInvoicesSuccess, fetchInvoicesFailure, createInvoiceSuccess, updateInvoiceSuccess, cancelInvoiceSuccess } from '../redux/slices/invoiceSlice';
import { fetchProductsStart, fetchProductsSuccess, fetchProductsFailure } from '../redux/slices/productSlice';
import apiService from '../services/apiService';
import localDBService from '../services/localDBService';
import type { CreateInvoiceRequest, Invoice, InvoiceItem } from '../../../shared/types';
import { Accordion } from 'react-bootstrap';

const PAYMENT_OPTIONS = [
  { value: 'credit', label: 'Crédito' },
  { value: 'cash', label: 'Efectivo' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'check', label: 'Cheque' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'other', label: 'Otro' }
] as const;

const DOCUMENT_OPTIONS = [
  { value: 'consumer_final', label: 'Consumidor final' },
  { value: 'sales_note', label: 'Nota de venta con datos' }
] as const;

const IDENTIFICATION_OPTIONS = [
  { value: 'none', label: 'Sin identificación' },
  { value: 'cedula', label: 'Cédula' },
  { value: 'ruc', label: 'RUC' },
  { value: 'passport', label: 'Pasaporte' }
] as const;

type PaymentMethod = (typeof PAYMENT_OPTIONS)[number]['value'];
type InvoiceDocumentType = Extract<NonNullable<Invoice['documentType']>, 'consumer_final' | 'sales_note'>;
type CustomerIdentificationType = NonNullable<Invoice['customerIdentificationType']>;

/**
 * Removes cached financial and identification fields before a dispatch-only
 * user sees an invoice while offline or during a network fallback.
 *
 * @param invoice Cached invoice record.
 * @returns Operational projection with no financial amounts.
 */
const stripInvoiceFinancialData = (invoice: Invoice): Invoice => ({
  id: invoice.id,
  invoiceNumber: invoice.invoiceNumber,
  invoiceNumberExternal: invoice.invoiceNumberExternal,
  userId: invoice.userId,
  customerId: invoice.customerId,
  total: 0,
  status: invoice.status,
  documentType: invoice.documentType,
  customerName: invoice.customerName,
  customerPhone: invoice.customerPhone,
  customerIdentificationType: 'none',
  customerIdentification: undefined,
  customerEmail: undefined,
  customerAddress: undefined,
  deliveryStatus: invoice.deliveryStatus,
  hasDeliveryEvidence: invoice.hasDeliveryEvidence,
  items: invoice.items?.map(item => ({
    ...item,
    price: 0,
    total: 0,
    product: item.product ? {
      id: item.product.id,
      name: item.product.name,
      partnumber: item.product.partnumber,
    } as InvoiceItem['product'] : undefined,
  })),
  createdAt: invoice.createdAt,
  updatedAt: invoice.updatedAt,
});

const InvoicesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  //const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { invoices, loading, error } = useAppSelector(state => state.invoices);
  const { products } = useAppSelector(state => state.products);
  const { isOnline } = useAppSelector(state => state.sync);
  const { user } = useAppSelector(state => state.auth);
  const { hasPermission } = usePermissions();
  const isAdmin = user?.role === 'admin';
  const isDispatcher = user?.role === 'despachador';
  const canCreateInvoices = !isDispatcher && (isAdmin || hasPermission('crear_factura'));
  const canPayInvoices = isAdmin
    || (!isDispatcher && hasPermission('actualizar_factura'))
    || (isDispatcher && hasPermission('registrar_pago_factura') && hasPermission('ver_totales'));
  const canEditInvoices = !isDispatcher && (isAdmin || hasPermission('actualizar_factura'));
  const canCancelInvoices = !isDispatcher && (isAdmin || hasPermission('cancelar_factura'));
  const canViewTotals = isDispatcher ? canPayInvoices : isAdmin || hasPermission('ver_totales');
  const canUploadEvidence = isDispatcher
    ? hasPermission('cerrar_entrega_factura')
    : isAdmin || hasPermission('actualizar_factura') || hasPermission('gestionar_items_orden') || hasPermission('actualizar_orden');
  const hasInvoiceActions = canPayInvoices || canUploadEvidence;
  const invoiceTableColumnCount = 7 + (canViewTotals ? 2 : 0) + (hasInvoiceActions ? 1 : 0);
  const requestedCustomerId = Number(searchParams.get('customerId'));
  const customerFilterId = Number.isSafeInteger(requestedCustomerId) && requestedCustomerId > 0 ? requestedCustomerId : undefined;

  const [showModal, setShowModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [invoiceToPay, setInvoiceToPay] = useState<Invoice | null>(null);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [productSearch, setProductSearch] = useState('');
  const [invoiceStatusSelection, setInvoiceStatusSelection] = useState<Invoice['status']>('pending');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('credit');
  const [paymentReference, setPaymentReference] = useState('');
  const [amountReceived, setAmountReceived] = useState('');
  const [printAfterPayment, setPrintAfterPayment] = useState(true);
  const [documentType, setDocumentType] = useState<InvoiceDocumentType>('consumer_final');
  const [customerName, setCustomerName] = useState('Consumidor Final');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerIdentificationType, setCustomerIdentificationType] = useState<CustomerIdentificationType>('none');
  const [customerIdentification, setCustomerIdentification] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState<NonNullable<Invoice['deliveryStatus']>>('pending');
  const [sendingEmailId, setSendingEmailId] = useState<number | null>(null);
  const [evidenceInvoice, setEvidenceInvoice] = useState<Invoice | null>(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState('');
  const [evidenceRefreshKey, setEvidenceRefreshKey] = useState(0);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUploading, setEvidenceUploading] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [closingDeliveryId, setClosingDeliveryId] = useState<number | null>(null);
  const adjustLocalProductStock = async (items: InvoiceItem[], multiplier: 1 | -1) => {
    const currentProducts = await localDBService.getProducts();
    const updatedProducts = currentProducts
      .map(product => {
        const relatedItems = items.filter(item => item.productId === product.id);
        if (relatedItems.length === 0) {
          return null;
        }

        const stockDelta = relatedItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0) * multiplier;

        return {
          ...product,
          stock: Math.max(0, Number(product.stock || 0) + stockDelta),
          updatedAt: new Date().toISOString()
        };
      })
      .filter((product): product is (typeof currentProducts)[number] => product !== null);

    await Promise.all(updatedProducts.map(product => localDBService.saveProduct(product)));
  };

  const toNumber = (value: unknown): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const formatCurrency = (value: unknown) => `$${toNumber(value).toFixed(2)}`;

  const loadInvoices = useCallback(
    async (includeDeleted = false) => {
      dispatch(fetchInvoicesStart());

      try {
        const pendingEvents = await localDBService.getPendingEvents();
        const shouldPreferLocal = !isOnline || pendingEvents.length > 0;

        if (!shouldPreferLocal) {
          const fetchAllInvoices = async (status?: string) => {
            const firstPage = await apiService.getInvoices({ status, customerId: customerFilterId, limit: 1000, offset: 0 });
            const allInvoices = [...firstPage.invoices];
            for (let offset = allInvoices.length; offset < firstPage.totalCount; offset += 1000) {
              const nextPage = await apiService.getInvoices({ status, customerId: customerFilterId, limit: 1000, offset });
              allInvoices.push(...nextPage.invoices);
            }
            return allInvoices;
          };
          const activeInvoices = await fetchAllInvoices();
          const deletedInvoices = includeDeleted ? await fetchAllInvoices('cancelled') : [];
          const apiInvoices = [...activeInvoices, ...deletedInvoices];
          await localDBService.saveInvoices(apiInvoices);
          dispatch(fetchInvoicesSuccess({ invoices: apiInvoices, totalCount: apiInvoices.length }));
          return;
        }

        const localInvoices = await localDBService.getInvoices();
        const filteredInvoices = localInvoices.filter(invoice =>
          (includeDeleted || invoice.status !== 'cancelled') &&
          (customerFilterId === undefined || Number(invoice.customerId) === customerFilterId)
        );
        const safeInvoices = isDispatcher ? filteredInvoices.map(stripInvoiceFinancialData) : filteredInvoices;
        dispatch(fetchInvoicesSuccess({ invoices: safeInvoices, totalCount: safeInvoices.length }));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error al cargar facturas';
        dispatch(fetchInvoicesFailure(message));

        try {
          const localInvoices = await localDBService.getInvoices();
          const filteredInvoices = localInvoices.filter(invoice =>
            (includeDeleted || invoice.status !== 'cancelled') &&
            (customerFilterId === undefined || Number(invoice.customerId) === customerFilterId)
          );
          const safeInvoices = isDispatcher ? filteredInvoices.map(stripInvoiceFinancialData) : filteredInvoices;
          dispatch(fetchInvoicesSuccess({ invoices: safeInvoices, totalCount: safeInvoices.length }));
        } catch {
          dispatch(fetchInvoicesFailure(message));
        }
      }
    },
    [customerFilterId, dispatch, isDispatcher, isOnline]
  );

  const loadProducts = useCallback(async () => {
    dispatch(fetchProductsStart());

    try {
      const pendingEvents = await localDBService.getPendingEvents();
      const shouldPreferLocal = !isOnline || pendingEvents.length > 0;

      if (!shouldPreferLocal) {
        const { products: apiProducts } = await apiService.getProducts();
        await localDBService.saveProducts(apiProducts);
        dispatch(fetchProductsSuccess({ products: apiProducts, totalCount: apiProducts.length }));
        return;
      }

      const localProducts = await localDBService.getProducts();
      dispatch(fetchProductsSuccess({ products: localProducts, totalCount: localProducts.length }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al cargar productos';
      dispatch(fetchProductsFailure(message));

      try {
        const localProducts = await localDBService.getProducts();
        dispatch(fetchProductsSuccess({ products: localProducts, totalCount: localProducts.length }));
      } catch {
        dispatch(fetchProductsFailure(message));
      }
    }
  }, [dispatch, isOnline]);

  useEffect(() => {
    void Promise.all([loadInvoices(isAdmin), loadProducts()]);
  }, [isAdmin, loadInvoices, loadProducts]);

  useEffect(() => {
    if (!evidenceInvoice?.hasDeliveryEvidence || !evidenceInvoice.id) {
      setEvidencePreviewUrl('');
      setEvidenceLoading(false);
      return;
    }

    let active = true;
    let previewUrl = '';
    setEvidenceLoading(true);
    apiService
      .getInvoiceDeliveryEvidence(evidenceInvoice.id)
      .then(blob => {
        if (!active) return;
        previewUrl = URL.createObjectURL(blob);
        setEvidencePreviewUrl(previewUrl);
      })
      .catch(loadError => {
        if (active) {
          setEvidenceError(loadError instanceof Error ? loadError.message : 'No se pudo cargar la foto.');
        }
      })
      .finally(() => {
        if (active) setEvidenceLoading(false);
      });

    return () => {
      active = false;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [evidenceInvoice?.id, evidenceInvoice?.hasDeliveryEvidence, evidenceRefreshKey]);

  const openEvidenceModal = (invoice: Invoice) => {
    setEvidenceError('');
    setEvidencePreviewUrl('');
    setEvidenceInvoice(invoice);
  };

  const closeEvidenceModal = () => {
    setEvidenceInvoice(null);
    setEvidencePreviewUrl('');
    setEvidenceError('');
  };

  const handleEvidenceUpload = async (image: File | undefined) => {
    if (!image || !evidenceInvoice) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) {
      setEvidenceError('Selecciona una imagen JPEG, PNG o WebP.');
      return;
    }
    if (image.size > 8 * 1024 * 1024) {
      setEvidenceError('La imagen debe pesar 8 MB o menos.');
      return;
    }

    setEvidenceUploading(true);
    setEvidenceError('');
    try {
      const updatedInvoice = await apiService.uploadInvoiceDeliveryEvidence(evidenceInvoice.id, image);
      dispatch(updateInvoiceSuccess(updatedInvoice));
      setEvidenceInvoice(updatedInvoice);
      setEvidenceRefreshKey(current => current + 1);
    } catch (uploadError) {
      setEvidenceError(uploadError instanceof Error ? uploadError.message : 'No se pudo guardar la foto.');
    } finally {
      setEvidenceUploading(false);
    }
  };

  const calculateTotal = (items: InvoiceItem[]) => items.reduce((sum, item) => sum + (toNumber(item.total) || toNumber(item.price) * toNumber(item.quantity)), 0);

  const filteredProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();

    return products.filter(product => {
      const searchableText = `${product.name} ${product.partnumber} ${product.category ?? ''}`.toLowerCase();
      return product.isActive && searchableText.includes(term);
    });
  }, [products, productSearch]);

  const handleDocumentTypeChange = (value: InvoiceDocumentType) => {
    setDocumentType(value);

    if (value === 'consumer_final') {
      setCustomerName('Consumidor Final');
      setCustomerEmail('');
      setCustomerPhone('');
      setCustomerIdentificationType('none');
      setCustomerIdentification('');
      setCustomerAddress('');
    }
  };

  const buildCustomerPayload = () => {
    if (documentType === 'consumer_final') {
      return {
        name: 'Consumidor Final',
        email: '',
        phone: '',
        identificationType: 'none' as const,
        identificationNumber: '9999999999999',
        address: 'N/A'
      };
    }

    return {
      name: customerName.trim(),
      email: customerEmail.trim(),
      phone: customerPhone.trim(),
      identificationType: customerIdentificationType,
      identificationNumber: customerIdentification.trim(),
      address: customerAddress.trim()
    };
  };

  const resetPaymentState = () => {
    setInvoiceStatusSelection('pending');
    setPaymentMethod('credit');
    setPaymentReference('');
    setAmountReceived('');
    setPrintAfterPayment(true);
    setInvoiceToPay(null);
    setShowPaymentModal(false);
  };

  const resetForm = () => {
    setEditingInvoice(null);
    setInvoiceItems([]);
    setSelectedProductId('');
    setQuantity('1');
    setProductSearch('');
    setDocumentType('consumer_final');
    setCustomerName('Consumidor Final');
    setCustomerEmail('');
    setCustomerPhone('');
    setCustomerIdentificationType('none');
    setCustomerIdentification('');
    setCustomerAddress('');
    setDeliveryStatus('pending');
    resetPaymentState();
  };

  const persistInvoiceLocally = async (invoice: Invoice) => {
    await localDBService.saveInvoice({
      ...invoice,
      total: toNumber(invoice.total),
      items: invoice.items?.map(item => ({
        ...item,
        price: toNumber(item.price),
        total: toNumber(item.total)
      }))
    } as Invoice);
  };

  /**
   * Completes the delivery only after the backend confirms saved photo evidence.
   * The endpoint does not change payment or tax status.
   *
   * @param invoice Invoice whose delivery is ready to close.
   */
  const handleCloseDelivery = async (invoice: Invoice) => {
    if (!canUploadEvidence || !invoice.hasDeliveryEvidence || invoice.deliveryStatus === 'delivered') return;
    setClosingDeliveryId(invoice.id);
    try {
      const updatedInvoice = await apiService.closeInvoiceDelivery(invoice.id);
      await persistInvoiceLocally(updatedInvoice);
      dispatch(updateInvoiceSuccess(updatedInvoice));
    } catch (closeError) {
      alert(closeError instanceof Error ? closeError.message : 'No se pudo cerrar la entrega.');
    } finally {
      setClosingDeliveryId(null);
    }
  };

  const handleAddItem = () => {
    const selectedProduct = products.find(product => product.id === Number(selectedProductId));
    const qty = Number(quantity);

    if (!selectedProduct || qty <= 0) return;

    const unitPrice = toNumber(selectedProduct.price);
    const timestamp = new Date().toISOString();
    const newItem: InvoiceItem = {
      id: new Date(timestamp).getTime(),
      invoiceId: editingInvoice?.id ?? 0,
      productId: selectedProduct.id,
      quantity: qty,
      price: unitPrice,
      total: unitPrice * qty,
      product: {
        ...selectedProduct,
        price: unitPrice
      },
      createdAt: timestamp,
      updatedAt: timestamp
    };

    setInvoiceItems(prev => [...prev, newItem]);
    setSelectedProductId('');
    setQuantity('1');
    setProductSearch('');
  };

  const handleRemoveItem = (index: number) => {
    setInvoiceItems(prev => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (editingInvoice ? !canEditInvoices : !canCreateInvoices) {
      alert('No tienes permiso para guardar esta factura.');
      return;
    }

    if (invoiceItems.length === 0 || !user) {
      return;
    }

    const targetStatus = invoiceStatusSelection === 'paid' ? 'paid' : 'pending';
    if (targetStatus === 'paid' && !canPayInvoices) {
      alert('No tienes permiso para registrar pagos.');
      return;
    }
    const invoiceTotal = calculateTotal(invoiceItems);
    // Para crédito permitimos ingresar un monto en efectivo (parte pagada ahora) y el resto queda a crédito.
    let receivedAmount: number | undefined;
    if (targetStatus === 'paid') {
      receivedAmount = toNumber(amountReceived) || (paymentMethod === 'credit' ? 0 : invoiceTotal);
    } else {
      receivedAmount = paymentMethod === 'credit' ? toNumber(amountReceived) : undefined;
    }

    const computedChange = targetStatus === 'paid' ? Math.max((receivedAmount || 0) - invoiceTotal, 0) : undefined;
    const customerPayload = buildCustomerPayload();
    const eventTimestamp = new Date();
    const eventTimestampIso = eventTimestamp.toISOString();
    const eventId = eventTimestamp.getTime();

    if (documentType !== 'consumer_final' && !customerPayload.name) {
      alert('Ingresa al menos el nombre del cliente para emitir la nota de venta.');
      return;
    }

    if (targetStatus === 'paid' && (receivedAmount === undefined || receivedAmount < invoiceTotal)) {
      alert('El monto recibido no puede ser menor al total de la factura.');
      return;
    }

    const invoiceData: CreateInvoiceRequest = {
      documentType,
      customer: customerPayload,
      customerName: customerPayload.name,
      customerEmail: customerPayload.email,
      deliveryStatus,
      items: invoiceItems.map(item => ({
        productId: item.productId,
        quantity: item.quantity
      }))
    };

    // Siempre incluir método de pago y monto recibido cuando se use crédito;
    // si la factura queda pagada, también enviar método y montos.
    if (paymentMethod === 'credit') {
      invoiceData.paymentMethod = 'credit';
      invoiceData.amountReceived = toNumber(amountReceived);
      invoiceData.changeAmount = computedChange;
    } else if (targetStatus === 'paid') {
      invoiceData.paymentMethod = paymentMethod;
      invoiceData.amountReceived = receivedAmount;
      invoiceData.changeAmount = computedChange;
    }

    try {
      let savedInvoice: Invoice;

      if (editingInvoice) {
        savedInvoice = isOnline
          ? await apiService.updateInvoice(editingInvoice.id, invoiceData)
          : ({
              ...editingInvoice,
              documentType,
              items: invoiceItems,
              total: invoiceTotal,
              customerName: customerPayload.name,
              customerEmail: customerPayload.email,
              customerPhone: customerPayload.phone,
              customerIdentificationType: customerPayload.identificationType,
              customerIdentification: customerPayload.identificationNumber,
              customerAddress: customerPayload.address,
              deliveryStatus,
              updatedAt: eventTimestampIso,
              paymentMethod: invoiceData.paymentMethod,
              amountReceived: invoiceData.amountReceived,
              changeAmount: invoiceData.changeAmount
            } as Invoice);

        if (!isOnline) {
          await localDBService.addPendingEvent({
            id: `actualizar_factura_${eventId}`,
            type: 'actualizar_factura',
            data: { id: editingInvoice.id, ...invoiceData, status: targetStatus, paymentMethod: invoiceData.paymentMethod, paymentReference, amountReceived: invoiceData.amountReceived, changeAmount: invoiceData.changeAmount },
            timestamp: eventTimestampIso,
            synced: false,
            status: 'pending',
            baseUpdatedAt: editingInvoice.updatedAt
          });
          await adjustLocalProductStock(editingInvoice.items || [], 1);
          await adjustLocalProductStock(invoiceItems, -1);
        }
      } else {
        savedInvoice = isOnline
          ? await apiService.createInvoice(invoiceData)
          : ({
              id: eventId,
              invoiceNumber: `TMP-${eventId}`,
              userId: user.id,
              status: targetStatus,
              documentType,
              sriStatus: 'not_applicable',
              total: invoiceTotal,
              paymentMethod: invoiceData.paymentMethod,
              paymentReference: targetStatus === 'paid' ? paymentReference : undefined,
              amountReceived: invoiceData.amountReceived,
              changeAmount: invoiceData.changeAmount,
              customerName: customerPayload.name,
              customerEmail: customerPayload.email,
              customerPhone: customerPayload.phone,
              customerIdentificationType: customerPayload.identificationType,
              customerIdentification: customerPayload.identificationNumber,
              customerAddress: customerPayload.address,
              deliveryStatus,
              items: invoiceItems,
              createdAt: eventTimestampIso,
              updatedAt: eventTimestampIso
            } as Invoice);

        if (!isOnline) {
          await localDBService.addPendingEvent({
            id: `crear_factura_${eventId}`,
            type: 'crear_factura',
            data: { localId: eventId, ...invoiceData, status: targetStatus, paymentMethod, paymentReference, amountReceived: receivedAmount, changeAmount: computedChange },
            timestamp: eventTimestampIso,
            synced: false
          });
          await adjustLocalProductStock(invoiceItems, -1);
        }
      }

      if (targetStatus === 'paid') {
        savedInvoice = isOnline
          ? await apiService.updateInvoiceStatus(savedInvoice.id, 'paid', {
              paymentMethod,
              paymentReference,
              amountReceived: receivedAmount,
              changeAmount: computedChange
            })
          : ({
              ...savedInvoice,
              status: 'paid',
              paidAt: eventTimestampIso,
              paymentMethod,
              paymentReference,
              amountReceived: receivedAmount,
              changeAmount: computedChange
            } as Invoice);
      }

      const normalizedInvoice: Invoice = {
        ...savedInvoice,
        total: toNumber(savedInvoice.total || invoiceTotal),
        items: savedInvoice.items?.length ? savedInvoice.items : invoiceItems,
        documentType,
        customerName: savedInvoice.customerName || customerPayload.name,
        customerEmail: savedInvoice.customerEmail || customerPayload.email,
        customerPhone: savedInvoice.customerPhone || customerPayload.phone,
        customerIdentificationType: savedInvoice.customerIdentificationType || customerPayload.identificationType,
        customerIdentification: savedInvoice.customerIdentification || customerPayload.identificationNumber,
        customerAddress: savedInvoice.customerAddress || customerPayload.address,
        deliveryStatus: savedInvoice.deliveryStatus || deliveryStatus,
        paymentMethod: invoiceData.paymentMethod ?? savedInvoice.paymentMethod,
        paymentReference: targetStatus === 'paid' ? paymentReference : savedInvoice.paymentReference,
        amountReceived: invoiceData.amountReceived ?? savedInvoice.amountReceived,
        changeAmount: invoiceData.changeAmount ?? savedInvoice.changeAmount,
        paidAt: targetStatus === 'paid' ? savedInvoice.paidAt || eventTimestampIso : savedInvoice.paidAt
      };

      await persistInvoiceLocally(normalizedInvoice);

      if (editingInvoice) {
        dispatch(updateInvoiceSuccess(normalizedInvoice));
      } else {
        dispatch(createInvoiceSuccess(normalizedInvoice));
      }

      if (targetStatus === 'paid' && printAfterPayment) {
        handlePrintInvoice(normalizedInvoice);
      }

      setShowModal(false);
      resetForm();
      await loadInvoices(isAdmin);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al guardar la factura';
      alert(message);
    }
  };

  const handleEdit = (invoice: Invoice) => {
    setEditingInvoice(invoice);
    setInvoiceItems(invoice.items ?? []);
    handleDocumentTypeChange((invoice.documentType as InvoiceDocumentType) || 'consumer_final');
    setCustomerName(invoice.customerName || 'Consumidor Final');
    setCustomerEmail(invoice.customerEmail || '');
    setCustomerPhone(invoice.customerPhone || '');
    setCustomerIdentificationType((invoice.customerIdentificationType as CustomerIdentificationType) || 'none');
    setCustomerIdentification(invoice.customerIdentification || '');
    setCustomerAddress(invoice.customerAddress || '');
    setDeliveryStatus(invoice.deliveryStatus || 'pending');
    setInvoiceStatusSelection(invoice.status);
    setPaymentMethod((invoice.paymentMethod as PaymentMethod) || 'cash');
    setPaymentReference(invoice.paymentReference || '');
    setAmountReceived(invoice.amountReceived !== undefined ? String(toNumber(invoice.amountReceived)) : String(toNumber(invoice.total)));
    setPrintAfterPayment(true);
    setShowModal(true);
  };

  const handleDelete = async (invoice: Invoice) => {
    if (!canCancelInvoices) {
      alert('No tienes permiso para cancelar facturas.');
      return;
    }
    const confirmed = window.confirm('¿Está seguro de marcar esta factura como eliminada?');
    if (!confirmed) return;

    try {
      const deleteTimestamp = new Date();
      const deletedAtIso = deleteTimestamp.toISOString();
      const deletedInvoice = isOnline
        ? await apiService.deleteInvoice(invoice.id)
        : ({
            ...invoice,
            status: 'cancelled',
            updatedAt: deletedAtIso
          } as Invoice);

      if (!isOnline) {
        await localDBService.addPendingEvent({
          id: `delete_invoice_${invoice.id}_${deleteTimestamp.getTime()}`,
          type: 'delete_invoice',
          data: { id: invoice.id, status: 'cancelled' },
          timestamp: deletedAtIso,
          synced: false,
          status: 'pending',
          baseUpdatedAt: invoice.updatedAt
        });
        await adjustLocalProductStock(invoice.items || [], 1);
      }

      await persistInvoiceLocally(deletedInvoice);
      dispatch(cancelInvoiceSuccess(deletedInvoice));
      await loadInvoices(isAdmin);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al eliminar la factura';
      alert(message);
    }
  };

  const openPaymentModal = (invoice: Invoice) => {
    setInvoiceToPay(invoice);
    setPaymentMethod((invoice.paymentMethod as PaymentMethod) || 'cash');
    setPaymentReference(invoice.paymentReference || '');
    setAmountReceived(invoice.amountReceived !== undefined ? String(toNumber(invoice.amountReceived)) : String(toNumber(invoice.total)));
    setPrintAfterPayment(true);
    setShowPaymentModal(true);
  };

  const handlePayInvoice = async () => {
    if (!invoiceToPay) return;

    const invoiceTotal = toNumber(invoiceToPay.total);
    const receivedAmount = paymentMethod === 'cash' ? toNumber(amountReceived) : paymentMethod === 'credit' ? 0 : invoiceTotal;
    const computedChange = Math.max(receivedAmount - invoiceTotal, 0);
    const paymentTimestamp = new Date();
    const paymentTimestampIso = paymentTimestamp.toISOString();

    if (paymentMethod === 'cash' && receivedAmount < invoiceTotal) {
      alert('El dinero recibido no puede ser menor al total a pagar.');
      return;
    }

    try {
      const updatedInvoice = isOnline
        ? await apiService.updateInvoiceStatus(invoiceToPay.id, 'paid', {
            paymentMethod,
            paymentReference,
            amountReceived: receivedAmount,
            changeAmount: computedChange
          })
        : ({
            ...invoiceToPay,
            status: 'paid',
            paidAt: paymentTimestampIso,
            paymentMethod,
            paymentReference,
            amountReceived: receivedAmount,
            changeAmount: computedChange,
            updatedAt: paymentTimestampIso
          } as Invoice);

      const normalizedInvoice: Invoice = {
        ...updatedInvoice,
        total: toNumber(updatedInvoice.total),
        paymentMethod,
        paymentReference,
        amountReceived: receivedAmount,
        changeAmount: computedChange,
        paidAt: updatedInvoice.paidAt || paymentTimestampIso
      };

      if (!isOnline) {
        await localDBService.addPendingEvent({
          id: `pay_invoice_${invoiceToPay.id}_${paymentTimestamp.getTime()}`,
          type: 'actualizar_factura',
          data: { id: invoiceToPay.id, status: 'paid', paymentMethod, paymentReference, amountReceived: receivedAmount, changeAmount: computedChange },
          timestamp: paymentTimestampIso,
          synced: false,
          status: 'pending',
          baseUpdatedAt: invoiceToPay.updatedAt
        });
      }

      await persistInvoiceLocally(normalizedInvoice);
      dispatch(updateInvoiceSuccess(normalizedInvoice));

      if (printAfterPayment) {
        handlePrintInvoice(normalizedInvoice);
      }

      resetPaymentState();
      await loadInvoices(isAdmin);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo pagar la factura';
      alert(message);
    }
  };

  const handleSendInvoiceEmail = async (invoice: Invoice) => {
    const recipient = invoice.customerEmail || window.prompt('Ingresa el correo del cliente para enviar la nota de venta:', '');

    if (!recipient) {
      return;
    }

    try {
      setSendingEmailId(invoice.id);
      const updatedInvoice = await apiService.sendInvoiceEmail(invoice.id, recipient);
      await persistInvoiceLocally(updatedInvoice);
      dispatch(updateInvoiceSuccess(updatedInvoice));
      alert(`Nota de venta enviada correctamente a ${recipient}.`);
      await loadInvoices(isAdmin);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo enviar el correo';
      alert(message);
    } finally {
      setSendingEmailId(null);
    }
  };

  const handlePrintInvoice = (invoice: Invoice) => {
    const invoiceLines = (invoice.items ?? [])
      .map(
        item => `
          <tr>
            <td>${item.product?.name ?? `Producto #${item.productId}`}</td>
            <td style="text-align:center;">${item.quantity}</td>
            <td style="text-align:right;">${formatCurrency(item.total)}</td>
          </tr>`
      )
      .join('');

    const documentLabel = invoice.documentType === 'sales_note' ? 'NOTA DE VENTA' : 'RECIBO';
    const printWindow = window.open('', '_blank', 'width=420,height=700');
    if (!printWindow) {
      alert('Permite las ventanas emergentes para imprimir la factura.');
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>${documentLabel} ${invoice.invoiceNumber || invoice.id}</title>
          <style>
            @page { size: 80mm auto; margin: 3mm; }
            body { font-family: 'Courier New', monospace; width: 72mm; margin: 0 auto; color: #111827; font-size: 12px; }
            .center { text-align: center; }
            .divider { border-top: 1px dashed #111827; margin: 8px 0; }
            table { width: 100%; border-collapse: collapse; }
            th, td { padding: 4px 0; vertical-align: top; }
            .totals td { padding-top: 4px; }
            .strong { font-weight: bold; }
            .small { font-size: 11px; }
          </style>
        </head>
        <body>
          <div class="center">
            <div class="strong">DIUR SYSTEM</div>
            <div>${documentLabel}</div>
            <div class="small">Documento referencial no válido como factura electrónica SRI</div>
          </div>

          <div class="divider"></div>
          <div><span class="strong">Nro:</span> ${invoice.invoiceNumber || `#${invoice.id}`}</div>
          <div><span class="strong">Fecha:</span> ${new Date(invoice.createdAt).toLocaleString()}</div>
          <div><span class="strong">Cliente:</span> ${invoice.customerName || 'Consumidor Final'}</div>
          <div><span class="strong">Doc:</span> ${invoice.customerIdentification || '9999999999999'}</div>
          <div><span class="strong">Correo:</span> ${invoice.customerEmail || 'No registrado'}</div>
          <div><span class="strong">Estado:</span> ${invoice.status === 'paid' ? 'Pagada' : invoice.status === 'pending' ? 'Creada' : 'Eliminada'}</div>

          <div class="divider"></div>
          <table>
            <thead>
              <tr>
                <th>Detalle</th>
                <th style="text-align:center;">Cant.</th>
                <th style="text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${invoiceLines}</tbody>
          </table>

          <div class="divider"></div>
          <table class="totals">
            <tr><td>Método</td><td style="text-align:right;">${invoice.paymentMethod || 'No indicado'}</td></tr>
            <tr><td>Referencia</td><td style="text-align:right;">${invoice.paymentReference || '—'}</td></tr>
            <tr><td>Recibido</td><td style="text-align:right;">${formatCurrency(invoice.amountReceived)}</td></tr>
            <tr><td>Vuelto</td><td style="text-align:right;">${formatCurrency(invoice.changeAmount)}</td></tr>
            <tr class="strong"><td>TOTAL</td><td style="text-align:right;">${formatCurrency(invoice.total)}</td></tr>
          </table>

          <div class="divider"></div>
          <div class="center small">Gracias por su compra</div>
          <div class="center small">App preparada para futura integración con SRI Ecuador</div>
        </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  };

  const scopedInvoices = invoices.filter(invoice =>
    customerFilterId === undefined || Number(invoice.customerId) === customerFilterId
  );
  const pendingInvoices = scopedInvoices.filter(invoice => invoice.status === 'pending');
  const paidInvoices = scopedInvoices.filter(invoice => invoice.status === 'paid');
  const deletedInvoices = isAdmin ? scopedInvoices.filter(invoice => invoice.status === 'cancelled') : [];
  const visibleInvoices = [...pendingInvoices, ...paidInvoices, ...deletedInvoices];
  const requestedStatus = searchParams.get('status');
  const filteredInvoices = requestedStatus === 'pending' || requestedStatus === 'paid' || (requestedStatus === 'cancelled' && isAdmin) ? visibleInvoices.filter(invoice => invoice.status === requestedStatus) : visibleInvoices;
  const totalBilled = [...pendingInvoices, ...paidInvoices].reduce((sum, invoice) => sum + toNumber(invoice.total), 0);
  const draftTotal = calculateTotal(invoiceItems);
  const paymentPreviewTotal = invoiceToPay ? toNumber(invoiceToPay.total) : draftTotal;
  const receivedPreview = amountReceived === '' ? 0 : toNumber(amountReceived);
  const changePreview = Math.max(receivedPreview - paymentPreviewTotal, 0);

  const getInvoiceStatusLabel = (status: Invoice['status']) => {
    if (status === 'paid') return 'Pagada';
    if (status === 'pending') return 'Pendiente';
    return 'Eliminada';
  };

  const getInvoiceStatusClass = (status: Invoice['status']) => {
    if (status === 'paid') return 'bg-success';
    if (status === 'pending') return 'bg-warning';
    return 'bg-danger';
  };

  const getInvoiceGroupLabel = (status: Invoice['status']) => {
    if (status === 'pending') return 'Pendientes';
    if (status === 'paid') return 'Pagadas';
    return 'Eliminadas';
  };

  const getInvoiceGroupCount = (status: Invoice['status']) => {
    if (status === 'pending') return pendingInvoices.length;
    if (status === 'paid') return paidInvoices.length;
    return deletedInvoices.length;
  };

  const getDocumentLabel = (invoice: Invoice) => (invoice.documentType === 'sales_note' ? 'Nota de venta' : 'Consumidor final');
  const filterInvoicesByStatus = (status?: Invoice['status']) => {
    const params = new URLSearchParams(searchParams);
    if (status) params.set('status', status);
    else params.delete('status');
    setSearchParams(params);
  };

  return (
    <div className='page-shell container-fluid p-4'>
      <div className='page-header'>
        <div>
          <span className='eyebrow mb-2'>Facturación</span>
          <h2 className='mb-1'>Gestión de Facturas</h2>
          <p className='mb-0'>Las facturas se agrupan por estado: pendientes, pagadas y, para administración, eliminadas.</p>
        </div>
        <div className='page-actions d-grid' style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button className='btn btn-outline-secondary' onClick={() => void Promise.all([loadInvoices(isAdmin), loadProducts()])}>
            Actualizar
          </button>
          {canCreateInvoices && (
            <button
              className='btn btn-primary'
              onClick={() => {
                resetForm();
                setShowModal(true);
              }}
            >
              ➕ Nueva Factura
            </button>
          )}
        </div>
      </div>

      <div className='d-grid mb-4' style={{gridTemplateColumns: '1fr 1fr', gap: '1rem'}}>
        <div className='col-12 col-md-3'>
          <button type='button' className='stat-card stat-card-button' onClick={() => filterInvoicesByStatus('pending')} aria-pressed={requestedStatus === 'pending'}>
            <div className='metric-label'>Facturas pendientes</div>
            <div className='metric-value'>{pendingInvoices.length}</div>
          </button>
        </div>
        <div className='col-12 col-md-3'>
          <button type='button' className='stat-card stat-card-button' onClick={() => filterInvoicesByStatus('paid')} aria-pressed={requestedStatus === 'paid'}>
            <div className='metric-label'>Facturas pagadas</div>
            <div className='metric-value'>{paidInvoices.length}</div>
          </button>
        </div>
        {isAdmin && (
          <div className='col-12 col-md-3'>
            <button type='button' className='stat-card stat-card-button' onClick={() => filterInvoicesByStatus('cancelled')} aria-pressed={requestedStatus === 'cancelled'}>
              <div className='metric-label'>Facturas eliminadas</div>
              <div className='metric-value'>{deletedInvoices.length}</div>
            </button>
          </div>
        )}
        {canViewTotals && (
          <div className='col-12 col-md-3'>
            <button type='button' className='stat-card stat-card-button' onClick={() => filterInvoicesByStatus()}>
              <div className='metric-label'>Monto total</div>
              <div className='metric-value'>{formatCurrency(totalBilled)}</div>
            </button>
          </div>
        )}
      </div>

      {!isOnline && <div className='alert offline-banner'>⚠️ Modo offline activo. Los cambios se sincronizarán luego.</div>}
      {error && <div className='alert alert-danger'>{error}</div>}

      <div className='section-card'>
        {loading ? (
          <div className='text-center py-4'>Cargando facturas...</div>
        ) : filteredInvoices.length === 0 ? (
          <div className='text-center py-4 text-muted'>{requestedStatus ? 'No hay facturas para este filtro.' : 'No hay facturas registradas todavía.'}</div>
        ) : (
          <>
            <div className='invoice-mobile-list d-grid gap-3 d-lg-none'>
              {filteredInvoices.map((invoice, index) => (
                <React.Fragment key={invoice.id}>
                  {(index === 0 || filteredInvoices[index - 1].status !== invoice.status) && (
                    <h3 className='h6 text-uppercase text-muted mt-3 mb-0'>
                      {getInvoiceGroupLabel(invoice.status)} ({getInvoiceGroupCount(invoice.status)})
                    </h3>
                  )}
                  <article className='invoice-mobile-card'>
                    <div className='invoice-mobile-card__header'>
                      <div>
                        <div className='invoice-mobile-card__number'>{invoice.invoiceNumber || `#${invoice.id}`}</div>
                        <div className='invoice-mobile-card__number'>N° {invoice.invoiceNumberExternal || `#${invoice.id}`}</div>
                        <small className='text-muted'>{new Date(invoice.createdAt).toLocaleString()}</small>
                      </div>
                      <span>{invoice.customerName}</span>
                      <span className={`badge ${getInvoiceStatusClass(invoice.status)}`}>{getInvoiceStatusLabel(invoice.status)}</span>
                    </div>

                    {canViewTotals && <div className='invoice-mobile-card__amount'>{formatCurrency(invoice.total)}</div>}
                    <Accordion>
                      <Accordion.Item eventKey='0'>
                        <Accordion.Header>Detalle</Accordion.Header>
                        <Accordion.Body>
                          <div className='invoice-mobile-meta'>
                            <div className='invoice-mobile-meta__item'>
                              <span className='invoice-mobile-meta__label'>Cliente</span>
                              <strong>{invoice.customerName || 'Consumidor Final'}</strong>
                              {!isDispatcher && <small>{invoice.customerIdentification || '9999999999999'}</small>}
                            </div>
                            <div className='invoice-mobile-meta__item'>
                              <span className='invoice-mobile-meta__label'>Documento</span>
                              <strong>{getDocumentLabel(invoice)}</strong>
                              {!isDispatcher && <small>{invoice.paymentMethod || 'Sin método'}</small>}
                            </div>
                            <div className='invoice-mobile-meta__item'>
                              <span className='invoice-mobile-meta__label'>Items</span>
                              <strong>{invoice.items?.length ?? 0}</strong>
                              <small>{invoice.customerEmail || 'Sin correo registrado'}</small>
                            </div>
                            {!isDispatcher && <div className='invoice-mobile-meta__item'>
                              <span className='invoice-mobile-meta__label'>Pago</span>
                              <strong>{invoice.paymentReference || 'Sin referencia'}</strong>
                              <small>Vuelto: {formatCurrency(invoice.changeAmount)}</small>
                            </div>}
                            <div className='invoice-mobile-meta__item'>
                              <span className='invoice-mobile-meta__label'>Entrega</span>
                              <strong>{invoice.deliveryStatus === 'delivered' ? 'Entregada' : 'Pendiente'}</strong>
                            </div>
                          </div>
                        </Accordion.Body>
                      </Accordion.Item>
                    </Accordion>

                    {(canPayInvoices || (!isDispatcher && canEditInvoices)) && (
                      <div className='invoice-action-grid d-flex'>
                        {invoice.status === 'pending' && (
                          <button className='btn btn-sm' onClick={() => openPaymentModal(invoice)}>
                            <svg xmlns='http://www.w3.org/2000/svg' height='30px' viewBox='0 -960 960 960' width='30px' fill='#bebb00'>
                              <path d='M880-720v480q0 33-23.5 56.5T800-160H160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720Zm-720 80h640v-80H160v80Zm0 160v240h640v-240H160Zm0 240v-480 480Z' />
                            </svg>
                          </button>
                        )}
                        {(canPayInvoices || !isDispatcher) && <button className='btn btn-sm' onClick={() => handlePrintInvoice(invoice)}>
                          <svg xmlns='http://www.w3.org/2000/svg' height='30px' viewBox='0 -960 960 960' width='30px' fill='#1f1f1f'>
                            <path d='M320-120q-33 0-56.5-23.5T240-200v-80h-80q-33 0-56.5-23.5T80-360v-160q0-51 35-85.5t85-34.5h560q51 0 85.5 34.5T880-520v160q0 33-23.5 56.5T800-280h-80v80q0 33-23.5 56.5T640-120H320ZM160-360h80q0-33 23.5-56.5T320-440h320q33 0 56.5 23.5T720-360h80v-160q0-17-11.5-28.5T760-560H200q-17 0-28.5 11.5T160-520v160Zm480-280v-120H320v120h-80v-120q0-33 23.5-56.5T320-840h320q33 0 56.5 23.5T720-760v120h-80Zm80 180q17 0 28.5-11.5T760-500q0-17-11.5-28.5T720-540q-17 0-28.5 11.5T680-500q0 17 11.5 28.5T720-460Zm-80 260v-160H320v160h320ZM160-560h640-640Z' />
                          </svg>
                        </button>}
                        {!isDispatcher && invoice.status !== 'cancelled' && (
                          <button className='btn btn-sm' onClick={() => void handleSendInvoiceEmail(invoice)} disabled={sendingEmailId === invoice.id}>
                            {sendingEmailId === invoice.id ? (
                              'Enviando...'
                            ) : (
                              <svg xmlns='http://www.w3.org/2000/svg' height='30px' viewBox='0 -960 960 960' width='30px' fill='#1f1f1f'>
                                <path d='M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H160Zm640-480L501-453q-5 3-10.5 4.5T480-447q-5 0-10.5-1.5T459-453L160-640v400h640v-400ZM480-520l320-200H160l320 200ZM160-640v10-59 1-32 32-.5 58.5-10 400-400Z' />
                              </svg>
                            )}
                          </button>
                        )}
                        {canEditInvoices && invoice.status !== 'cancelled' && (
                          <>
                            <button disabled={invoice.status === 'paid'} className='btn btn-sm' onClick={() => handleEdit(invoice)}>
                              <svg xmlns='http://www.w3.org/2000/svg' height='30px' viewBox='0 -960 960 960' width='30px' fill='#314D1C'>
                                <path d='M200-200h57l391-391-57-57-391 391v57Zm-40 80q-17 0-28.5-11.5T120-160v-97q0-16 6-30.5t17-25.5l505-504q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L313-143q-11 11-25.5 17t-30.5 6h-97Zm600-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z' />
                              </svg>
                            </button>
                            {canCancelInvoices && (
                              <button className='btn btn-sm' onClick={() => handleDelete(invoice)}>
                                <svg xmlns='http://www.w3.org/2000/svg' height='30px' viewBox='0 -960 960 960' width='30px' fill='#5D0E07'>
                                  <path d='M280-120q-33 0-56.5-23.5T200-200v-520q-17 0-28.5-11.5T160-760q0-17 11.5-28.5T200-800h160q0-17 11.5-28.5T400-840h160q17 0 28.5 11.5T600-800h160q17 0 28.5 11.5T800-760q0 17-11.5 28.5T760-720v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM428.5-291.5Q440-303 440-320v-280q0-17-11.5-28.5T400-640q-17 0-28.5 11.5T360-600v280q0 17 11.5 28.5T400-280q17 0 28.5-11.5Zm160 0Q600-303 600-320v-280q0-17-11.5-28.5T560-640q-17 0-28.5 11.5T520-600v280q0 17 11.5 28.5T560-280q17 0 28.5-11.5ZM280-720v520-520Z' />
                                </svg>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {canUploadEvidence && invoice.status !== 'cancelled' && (
                      <Button variant={invoice.hasDeliveryEvidence ? 'outline-success' : 'outline-primary'} className='w-100 mt-2' onClick={() => openEvidenceModal(invoice)}>
                        {invoice.hasDeliveryEvidence ? 'Ver / cambiar foto de entrega' : 'Adjuntar foto de entrega'}
                      </Button>
                    )}
                    {isDispatcher && canUploadEvidence && invoice.hasDeliveryEvidence && invoice.deliveryStatus !== 'delivered' && (
                      <Button
                        variant='success'
                        className='w-100 mt-2'
                        onClick={() => void handleCloseDelivery(invoice)}
                        disabled={!isOnline || closingDeliveryId === invoice.id}
                      >
                        {closingDeliveryId === invoice.id ? 'Cerrando entrega...' : 'Confirmar entrega y cerrar'}
                      </Button>
                    )}
                  </article>
                </React.Fragment>
              ))}
            </div>

            <div className='table-responsive d-none d-lg-block'>
              <table className='table table-hover table-modern mb-0'>
                <thead>
                  <tr>
                    <th>Número</th>
                    <th>Fecha y hora</th>
                    <th>Cliente</th>
                    <th>Documento</th>
                    {canViewTotals && <th>Total</th>}
                    <th>Estado</th>
                    <th>Entrega</th>
                    {canViewTotals && <th>Método</th>}
                    <th>Items</th>
                    {hasInvoiceActions && <th>Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((invoice, index) => (
                    <React.Fragment key={invoice.id}>
                      {(index === 0 || filteredInvoices[index - 1].status !== invoice.status) && (
                        <tr className='table-light'>
                          <th colSpan={invoiceTableColumnCount}>
                            {getInvoiceGroupLabel(invoice.status)} ({getInvoiceGroupCount(invoice.status)})
                          </th>
                        </tr>
                      )}
                      <tr>
                        <td className='fw-semibold'>{invoice.invoiceNumber || `#${invoice.id}`}</td>
                        <td>{new Date(invoice.createdAt).toLocaleString()}</td>
                        <td>
                          <div className='fw-semibold'>{invoice.customerName || 'Consumidor Final'}</div>
                          {!isDispatcher && <small className='text-muted'>{invoice.customerIdentification || '9999999999999'}</small>}
                        </td>
                        <td>{getDocumentLabel(invoice)}</td>
                        {canViewTotals && <td>{formatCurrency(invoice.total)}</td>}
                        <td>
                          <span className={`badge ${getInvoiceStatusClass(invoice.status)}`}>{getInvoiceStatusLabel(invoice.status)}</span>
                        </td>
                        <td>
                          <span className={`badge ${invoice.deliveryStatus === 'delivered' ? 'bg-success' : 'bg-secondary'}`}>{invoice.deliveryStatus === 'delivered' ? 'Entregada' : 'Pendiente'}</span>
                        </td>
                        {canViewTotals && <td>{invoice.paymentMethod || '—'}</td>}
                        <td>{invoice.items?.length ?? 0}</td>
                        {hasInvoiceActions && (
                          <td>
                            <div className='d-flex flex-wrap gap-2'>
                              {canPayInvoices && invoice.status === 'pending' && (
                                <button className='btn btn-sm' onClick={() => openPaymentModal(invoice)}>
                                  💳 Pagar
                                </button>
                              )}
                              {(canPayInvoices || !isDispatcher) && (
                                <button className='btn btn-sm' onClick={() => handlePrintInvoice(invoice)}>
                                  🖨️ Imprimir
                                </button>
                              )}
                              {!isDispatcher && canPayInvoices && invoice.status !== 'cancelled' && (
                                <button className='btn btn-sm' onClick={() => void handleSendInvoiceEmail(invoice)} disabled={sendingEmailId === invoice.id}>
                                  {sendingEmailId === invoice.id ? 'Enviando...' : '✉️ Correo'}
                                </button>
                              )}
                              {canPayInvoices && canEditInvoices && invoice.status !== 'cancelled' && (
                                <>
                                  <button className='btn btn-sm' onClick={() => handleEdit(invoice)}>
                                    <svg xmlns='http://www.w3.org/2000/svg' height='30px' viewBox='0 -960 960 960' width='30px' fill='#314D1C'>
                                      <path d='M200-200h57l391-391-57-57-391 391v57Zm-40 80q-17 0-28.5-11.5T120-160v-97q0-16 6-30.5t17-25.5l505-504q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L313-143q-11 11-25.5 17t-30.5 6h-97Zm600-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z' />
                                    </svg>
                                  </button>
                                  {canCancelInvoices && (
                                    <button className='btn btn-sm' onClick={() => handleDelete(invoice)}>
                                      🗑️ Eliminar
                                    </button>
                                  )}
                                </>
                              )}
                              {canUploadEvidence && invoice.status !== 'cancelled' && (
                                <button className='btn btn-sm btn-outline-primary' onClick={() => openEvidenceModal(invoice)}>
                                  {invoice.hasDeliveryEvidence ? '📷 Ver / cambiar' : '📷 Adjuntar foto'}
                                </button>
                              )}
                              {isDispatcher && canUploadEvidence && invoice.hasDeliveryEvidence && invoice.deliveryStatus !== 'delivered' && (
                                <button
                                  className='btn btn-sm btn-success'
                                  onClick={() => void handleCloseDelivery(invoice)}
                                  disabled={!isOnline || closingDeliveryId === invoice.id}
                                >
                                  {closingDeliveryId === invoice.id ? 'Cerrando...' : 'Confirmar entrega'}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {showModal && (
        <div className='modal show d-block' tabIndex={-1}>
          <div className='modal-dialog modal-lg modal-dialog-centered'>
            <div className='modal-content'>
              <div className='modal-header'>
                <h5 className='modal-title'>{editingInvoice ? 'Editar Factura' : 'Nueva Factura'}</h5>
                <button type='button' className='btn-close' onClick={() => setShowModal(false)}></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className='modal-body'>
                  <div className='stat-card mb-4'>
                    <div className='metric-label'>Total actual</div>
                    <div className='metric-value'>{formatCurrency(draftTotal)}</div>
                  </div>

                  <div className='row g-3 mb-4'>
                    <div className='col-12 col-md-4'>
                      <label className='form-label'>Tipo de comprobante</label>
                      <select className='form-select' value={documentType} onChange={e => handleDocumentTypeChange(e.target.value as InvoiceDocumentType)}>
                        {DOCUMENT_OPTIONS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {documentType === 'consumer_final' ? (
                      <div className='col-12 col-md-8 d-flex align-items-end'>
                        <div className='alert alert-secondary w-100 mb-0'>
                          La venta se emitirá a <strong>Consumidor Final</strong> con formato de recibo.
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className='col-12 col-md-4'>
                          <label className='form-label'>Nombre del cliente</label>
                          <input type='text' className='form-control' value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder='Ej: Juan Pérez' required={documentType === 'sales_note'} />
                        </div>
                        <div className='col-12 col-md-4'>
                          <label className='form-label'>Correo</label>
                          <input type='email' className='form-control' value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder='cliente@correo.com' />
                        </div>
                        <div className='col-12 col-md-4'>
                          <label className='form-label'>Teléfono</label>
                          <input type='text' className='form-control' value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder='0999999999' />
                        </div>
                        <div className='col-12 col-md-4'>
                          <label className='form-label'>Tipo de identificación</label>
                          <select className='form-select' value={customerIdentificationType} onChange={e => setCustomerIdentificationType(e.target.value as CustomerIdentificationType)}>
                            {IDENTIFICATION_OPTIONS.map(option => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className='col-12 col-md-4'>
                          <label className='form-label'>Número de identificación</label>
                          <input type='text' className='form-control' value={customerIdentification} onChange={e => setCustomerIdentification(e.target.value)} placeholder='Cédula o RUC' />
                        </div>
                        <div className='col-12 col-md-4'>
                          <label className='form-label'>Dirección</label>
                          <input type='text' className='form-control' value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} placeholder='Dirección del cliente' />
                        </div>
                      </>
                    )}
                  </div>

                  <div className='row g-2 mb-3'>
                    <div className='col-12 col-md-5'>
                      <input type='text' className='form-control' placeholder='Buscar producto por código/partnumber, nombre o categoría...' value={productSearch} onChange={e => setProductSearch(e.target.value)} />
                    </div>
                    <div className='col-12 col-md-4'>
                      <select className='form-select' value={selectedProductId} onChange={e => setSelectedProductId(e.target.value)}>
                        <option value=''>Seleccionar producto...</option>
                        {filteredProducts.length === 0 ? (
                          <option value='' disabled>
                            No hay productos disponibles
                          </option>
                        ) : (
                          filteredProducts.map(product => (
                            <option key={product.id} value={product.id}>
                              [{product.partnumber}] {product.name} - {formatCurrency(product.price)} (Stock: {product.stock})
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div className='col-6 col-md-1'>
                      <input type='number' className='form-control' min='1' value={quantity} onChange={e => setQuantity(e.target.value)} />
                    </div>
                    <div className='col-6 col-md-2'>
                      <button type='button' className='btn btn-outline-primary w-100' onClick={handleAddItem}>
                        Agregar
                      </button>
                    </div>
                  </div>

                  <div className='row g-3 mb-4'>
                    <div className='col-12 col-md-3'>
                      <label className='form-label'>Estado de cobro</label>
                      <select className='form-select' value={invoiceStatusSelection} onChange={e => setInvoiceStatusSelection(e.target.value as Invoice['status'])}>
                        <option value='pending'>Creada</option>
                        <option value='paid'>Pagada</option>
                      </select>
                    </div>
                    {invoiceStatusSelection === 'paid' && (
                      <>
                        <div className='col-12 col-md-3'>
                          <label className='form-label'>Método de pago</label>
                          <select className='form-select' value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as PaymentMethod)}>
                            {PAYMENT_OPTIONS.map(option => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {paymentMethod !== 'credit' && (
                          <>
                            <div className='col-12 col-md-3'>
                              <label className='form-label'>Dinero recibido</label>
                              <input type='number' className='form-control' min='0' step='0.01' placeholder='0.00' value={amountReceived} onChange={e => setAmountReceived(e.target.value)} />
                            </div>
                            <div className='col-12 col-md-3'>
                              <label className='form-label'>Cambio / Vuelto</label>
                              <input type='text' className='form-control' value={formatCurrency(changePreview)} readOnly />
                            </div>
                          </>
                        )}
                        {paymentMethod === 'credit' && (
                          <div className='col-12 col-md-6 alert alert-info'>
                            <small>Se creará una cuenta por cobrar. El cliente podrá pagar esta factura más tarde.</small>
                          </div>
                        )}
                        <div className='col-12 col-md-8'>
                          <label className='form-label'>Referencia</label>
                          <input type='text' className='form-control' placeholder='Últimos 4 dígitos, banco, nro. cheque...' value={paymentReference} onChange={e => setPaymentReference(e.target.value)} />
                        </div>
                        <div className='col-12 col-md-4 d-flex align-items-end'>
                          <div className='form-check ms-md-2'>
                            <input className='form-check-input' type='checkbox' id='printAfterCreatePayment' checked={printAfterPayment} onChange={e => setPrintAfterPayment(e.target.checked)} />
                            <label className='form-check-label' htmlFor='printAfterCreatePayment'>
                              Imprimir al pagar
                            </label>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  <div className='row g-3 mb-4'>
                    <div className='col-12 col-md-4'>
                      <label className='form-label' htmlFor='invoice-delivery-status'>
                        Estado de entrega
                      </label>
                      <select id='invoice-delivery-status' className='form-select' value={deliveryStatus} onChange={event => setDeliveryStatus(event.target.value as NonNullable<Invoice['deliveryStatus']>)}>
                        <option value='pending'>Pendiente</option>
                        <option value='delivered'>Entregada</option>
                      </select>
                    </div>
                  </div>

                  {invoiceItems.length === 0 ? (
                    <p className='text-muted'>No hay productos agregados.</p>
                  ) : (
                    <div className='table-responsive'>
                      <table className='table table-sm table-modern'>
                        <thead>
                          <tr>
                            <th>Producto</th>
                            <th>Cantidad</th>
                            <th>Precio</th>
                            <th>Total</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoiceItems.map((item, index) => (
                            <tr key={`${item.id}-${index}`}>
                              <td>{item.product?.name ?? item.productId}</td>
                              <td>{item.quantity}</td>
                              <td>{formatCurrency(item.price)}</td>
                              <td>{formatCurrency(item.total)}</td>
                              <td>
                                <button type='button' className='btn btn-sm btn-outline-danger' onClick={() => handleRemoveItem(index)}>
                                  ✕
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th colSpan={3}>Total</th>
                            <th>{formatCurrency(draftTotal)}</th>
                            <th></th>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
                <div className='modal-footer'>
                  <button type='button' className='btn btn-secondary' onClick={() => setShowModal(false)}>
                    Cancelar
                  </button>
                  <button type='submit' className='btn btn-primary' disabled={invoiceItems.length === 0}>
                    {editingInvoice ? 'Guardar factura' : 'Crear factura'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {showPaymentModal && invoiceToPay && (
        <div className='modal show d-block' tabIndex={-1}>
          <div className='modal-dialog modal-dialog-centered'>
            <div className='modal-content'>
              <div className='modal-header'>
                <h5 className='modal-title'>Pagar factura {invoiceToPay.invoiceNumber || `#${invoiceToPay.id}`}</h5>
                <button type='button' className='btn-close' onClick={resetPaymentState}></button>
              </div>
              <div className='modal-body'>
                <p className='mb-3'>Selecciona cómo deseas registrar el pago de esta factura.</p>
                <div className='mb-3'>
                  <label className='form-label'>Método de pago</label>
                  <select className='form-select' defaultValue='credit' value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as PaymentMethod)}>
                    {PAYMENT_OPTIONS.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                {paymentMethod !== 'credit' && (
                  <div className='row g-3'>
                    <div className='col-12 col-md-6'>
                      <label className='form-label'>Dinero recibido</label>
                      <input type='number' className='form-control' min='0' step='0.01' placeholder='0.00' value={amountReceived} onChange={e => setAmountReceived(e.target.value)} />
                    </div>
                    <div className='col-12 col-md-6'>
                      <label className='form-label'>Cambio / Vuelto</label>
                      <input type='text' className='form-control' value={formatCurrency(changePreview)} readOnly />
                    </div>
                  </div>
                )}
                {paymentMethod === 'credit' && (
                  <div className='alert alert-info'>
                    <small>Esta factura se marcará como pagada pero no se recibirá dinero en este momento. El cliente tiene una cuenta por cobrar.</small>
                  </div>
                )}
                <div className='mb-3 mt-3'>
                  <label className='form-label'>Referencia / Nota</label>
                  <input type='text' className='form-control' placeholder='Ej: VISA 4455, cheque 1021, transferencia móvil...' value={paymentReference} onChange={e => setPaymentReference(e.target.value)} />
                </div>
                <div className='form-check mb-3'>
                  <input className='form-check-input' type='checkbox' id='printAfterPayment' checked={printAfterPayment} onChange={e => setPrintAfterPayment(e.target.checked)} />
                  <label className='form-check-label' htmlFor='printAfterPayment'>
                    Imprimir al confirmar el pago
                  </label>
                </div>
                <div className='stat-card'>
                  <div className='metric-label'>Monto a pagar</div>
                  <div className='metric-value'>{formatCurrency(invoiceToPay.total)}</div>
                </div>
              </div>
              <div className='modal-footer'>
                <button type='button' className='btn btn-secondary' onClick={resetPaymentState}>
                  Cancelar
                </button>
                <button type='button' className='btn btn-success' onClick={() => void handlePayInvoice()}>
                  Confirmar pago
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Modal show={Boolean(evidenceInvoice)} onHide={closeEvidenceModal} centered size='lg'>
        <Modal.Header closeButton>
          <Modal.Title>Foto de entrega · {evidenceInvoice?.invoiceNumber || `#${evidenceInvoice?.id}`}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className='text-muted'>
            {isDispatcher && evidenceInvoice?.deliveryStatus === 'delivered'
              ? 'La entrega ya fue cerrada; la evidencia está disponible solo para consulta.'
              : 'Puedes tomar una foto con la cámara o seleccionar una imagen del dispositivo. Se comprime antes de guardarse.'}
          </p>
          {evidenceError && <Alert variant='danger'>{evidenceError}</Alert>}
          {evidenceLoading && (
            <div className='text-center py-3'>
              <Spinner animation='border' role='status' />
            </div>
          )}
          {evidencePreviewUrl && <img className='invoice-evidence-preview mb-3' src={evidencePreviewUrl} alt='Evidencia fotográfica de entrega' />}
          <div className='d-grid d-sm-flex gap-2'>
            <label className='btn btn-outline-primary mb-0'>
              Tomar foto
              <input
                className='visually-hidden'
                type='file'
                accept='image/jpeg,image/png,image/webp'
                capture='environment'
                disabled={evidenceUploading || !isOnline || (isDispatcher && evidenceInvoice?.deliveryStatus === 'delivered')}
                onChange={event => {
                  const image = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  void handleEvidenceUpload(image);
                }}
              />
            </label>
            <label className='btn btn-primary mb-0'>
              Subir foto
              <input
                className='visually-hidden'
                type='file'
                accept='image/jpeg,image/png,image/webp'
                disabled={evidenceUploading || !isOnline || (isDispatcher && evidenceInvoice?.deliveryStatus === 'delivered')}
                onChange={event => {
                  const image = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  void handleEvidenceUpload(image);
                }}
              />
            </label>
          </div>
          {evidenceUploading && <ProgressBar animated now={100} label='Optimizando y guardando...' className='mt-3' />}
          {!isOnline && <small className='text-warning d-block mt-2'>Se requiere conexión para guardar la foto.</small>}
        </Modal.Body>
        <Modal.Footer>
          <Button variant='secondary' onClick={closeEvidenceModal} disabled={evidenceUploading}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default InvoicesPage;
