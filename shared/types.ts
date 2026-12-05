/**
 * Interfaces compartidas entre frontend y backend
 * Define tipos de datos comunes para el sistema de facturación
 */

// Usuario
export interface User {
  id: number;
  username: string;
  email: string;
  role: 'admin' | 'caja' | 'despachador' | 'vendedor';
  permissions?: Permission[];
  mustChangePassword?: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: number;
  name: string;
}

// Producto
export interface Product {
  codigo1?: any;
  codigo2: any;
  codigo3: any;
  codigo4: any;
  codigo5?: any;
  id: number;
  name: string;
  description?: string;
  price: number;
  stock: number;
  category?: string;
  foto?: string | null;
  partnumber: string;
  barcode?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  supplier: Supplier;
}

// Item de factura
export interface InvoiceItem {
  id: number;
  invoiceId: number;
  productId: number;
  quantity: number;
  price: number;
  total: number;
  product?: Product;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: number;
  name: string;

  identificationType?: 'none' | 'cedula' | 'ruc' | 'passport';
  identificationNumber?: string;
  address?: string;
  city?: string;
  province?: string;
  email?: string;
  phone?: string;
  isFinalConsumer?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Visit {
  id: number;
  userId: number;
  customerId: number;
  visitDate: string;
  arrivalAt: string;
  departureAt?: string | null;
  durationSeconds?: number | null;
  latitude: number;
  longitude: number;
  street: string;
  city: string;
  province: string;
  country: string;
  user?: Pick<User, 'id' | 'username' | 'email'>;
  customer?: Customer;
  orders?: Order[];
  createdAt: string;
  updatedAt: string;
}

export type InvoiceDocumentType = 'consumer_final' | 'sales_note' | 'sri_invoice';

// Factura
export interface Invoice {
  id: number;
  invoiceNumber: string;
  invoiceNumberExternal: string;
  userId: number;
  customerId?: number | null;
  total: number;
  status: 'pending' | 'paid' | 'cancelled';
  documentType?: InvoiceDocumentType;
  sriStatus?: 'not_applicable' | 'pending' | 'authorized' | 'rejected';
  sriAuthorizationNumber?: string;
  paymentMethod?: 'cash' | 'card' | 'check' | 'transfer' | 'credit' | 'other';
  paymentReference?: string;
  amountReceived?: number;
  changeAmount?: number;
  paidAt?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerIdentificationType?: 'none' | 'cedula' | 'ruc' | 'passport';
  customerIdentification?: string;
  customerAddress?: string;
  deliveryStatus?: 'pending' | 'delivered';
  pendingOrderDelivery?: boolean;
  deliveryEvidence?: string;
  hasDeliveryEvidence?: boolean;
  emailSentAt?: string;
  user?: User;
  customer?: Customer;
  items?: InvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

// Pedido
export interface Order {
  customer?: any;
  customerId?: number;
  id: number;
  userId: number;
  type: 'compra' | 'venta' | 'venta al mayor';
  status: 'pendiente' | 'parcial' | 'completado' | 'cancelado';
  total: number;
  supplier?: number;
  customerName?: string;
  customerAddress?: string;
  deliveryDate?: string | null;
  visitId?: number | null;
  proforma?: Proforma | null;
  note?: string | null;
  deliveryUserId?: number;
  user?: User;
  deliveryUser?: User;
  items?: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface Proforma {
  id: number;
  proformaNumber: string;
  orderId: number;
  visitId: number | null;
  createdBy: number;
  status: 'pending' | 'cancelled';
  total: number;
  customerSnapshot: {
    id: number | null;
    name: string;
    identificationType: Customer['identificationType'];
    identificationNumber: string | null;
    phone: string | null;
    deliveryAddress: string | null;
    city: string | null;
    province: string | null;
  };
  itemsSnapshot: Array<{
    orderItemId: number;
    productId: number;
    productName: string;
    partnumber: string | null;
    quantity: number;
    unitPrice: number;
    total: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface PendingDeliveryProduct {
  orderId: number;
  orderType: Order['type'];
  orderStatus: Order['status'];
  orderCreatedAt: string;
  deliveryDate: string | null;
  customerId: number;
  customerName: string;
  customerIdentification: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  customerCity: string | null;
  customerProvince: string | null;
  orderNote: string | null;
  item: {
    id: number;
    productId: number;
    productName: string;
    partnumber: string | null;
    quantityRequested: number;
    quantityProcessed: number;
    reservedForDelivery: number;
    remaining: number;
    unitPrice: number;
    dispatchStatus: string;
  };
}

// Item de pedido
export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  quantityRequested: number;
  quantityProcessed: number;
  quantityLoaded: number;
  dispatchStatus: 'pendiente' | 'cargando' | 'en_local' | 'entregado';
  status: 'pendiente' | 'en_transito' | 'en_bodega' | 'repartidor' | 'facturado';
  unitPrice: number;
  product?: Product;
  createdAt: string;
  updatedAt: string;
}

export type CreateOrderDTO = {
  type: 'compra' | 'venta' | 'venta al mayor';
  items: {
    productId: number;
    quantityRequested: number;
  }[];
  customerName?: string;
  customerId?: number;
  supplier?: number;
  customerAddress?: string;
  deliveryDate?: string | null;
  note?: string;
};

// Permiso
export interface Permission {
  id: number;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

// Notificación
export interface Notification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  timestamp: string;
  read?: boolean;
}

// DTOs para API
export interface LoginRequest {
  identifier: string; // email o username
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
  role?: User['role'];
}

export interface CreateProductRequest {
  name: string;
  description?: string;
  price: number;
  stock: number;
  category?: string;
  partnumber: string;
  codigo1?: string;
  codigo2?: string;
  codigo3?: string;
  codigo4?: string;
  codigo5?: string;
}

export interface CreateInvoiceRequest {
  items: Array<{
    productId: number;
    quantity: number;
    price?: number;
    orderItemId?: number;
  }>;
  invoiceNumberExternal?: string;
  documentType?: InvoiceDocumentType;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    identificationType?: 'none' | 'cedula' | 'ruc' | 'passport';
    identificationNumber?: string;
    address?: string;
  };
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerIdentificationType?: 'none' | 'cedula' | 'ruc' | 'passport';
  customerIdentification?: string;
  customerAddress?: string;
  paymentMethod?: 'cash' | 'card' | 'check' | 'transfer' | 'credit' | 'other';
  paymentReference?: string;
  amountReceived?: number;
  changeAmount?: number;
  deliveryStatus?: 'pending' | 'delivered';
  deliveryEvidence?: string;
}

export interface UpdateStockRequest {
  quantity: number; // cantidad a agregar/restar
}

// Eventos de sincronización
export interface SyncEvent {
  id: string;
  type:
    | 'crear_producto' | 'actualizar_producto' | 'eliminar_producto' | 'actualizar_stock'
    | 'crear_factura' | 'actualizar_factura' | 'delete_invoice'
    | 'crear_orden' | 'actualizar_orden' | 'delete_order' | 'cancelar_orden' | 'actualizar_item_orden'
    | 'crear_cliente' | 'actualizar_cliente' | 'eliminar_cliente'
    | 'iniciar_visita' | 'finalizar_visita' | 'pagar_cuenta'
    | 'crear_usuario' | 'actualizar_usuario' | 'eliminar_usuario' | 'asignar_permisos';
  data: unknown;
  timestamp: string;
  synced: boolean;
  status?: 'pending' | 'conflict';
  baseUpdatedAt?: string;
  error?: string;
}

// Notificaciones en tiempo real
export interface RealtimeNotification {
  type: 'invoice_created' | 'invoice_paid' | 'invoice_deleted' | 'inventory_updated' | 'order_created' | 'order_updated' | 'order_assigned' | 'system_change' | 'visit_started' | 'visit_finished';
  message: string;
  data: unknown;
  timestamp: string | Date;
}

// Estado de la aplicación
export interface AppState {
  user: User | null;
  isAuthenticated: boolean;
  isOnline: boolean;
  pendingSync: SyncEvent[];
  notifications: Notification[];
}
