import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Provider } from 'react-redux';
import { Toast, ToastContainer } from 'react-bootstrap';
import { store } from './redux/store';
import { useAppSelector, useAppDispatch } from './hooks/redux';
import { usePermissions } from './hooks/permissions';
import { logout, restoreSession } from './redux/slices/authSlice';
import { addNotification, loadFromStorage, setOnline, startSync, syncSuccess, syncFailure } from './redux/slices/syncSlice';
import apiService from './services/apiService';
import socketService from './services/socketService';
import offlineSyncService from './services/offlineSyncService';
import 'bootstrap/dist/css/bootstrap.min.css';
import './App.css';

// Componentes
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import ProductsPage from './pages/ProductsPage';
import InvoicesPage from './pages/InvoicesPage';
import AccountsReceivablePage from './pages/AccountsReceivablePage';
import UserManagementPage from './pages/UserManagementPage';
import OrdersDashboardPage from './pages/OrdersDashboardPage';
import POSPage from './pages/POSPage';
import PurchaseOrdersPage from './pages/PurchaseOrdersPage';
import SalesOrdersPage from './pages/SalesOrdersPage';
import LocalSalesOrdersPage from './pages/LocalSalesOrdersPage';
import PendingDeliveriesPage from './pages/PendingDeliveriesPage';
import PendingProductsPage from './pages/PendingProductsPage';
import PendingDeliveryInvoicesPage from './pages/PendingDeliveryInvoicesPage';
import OrderDispatchPage from './pages/OrderDispatchPage';
import FileImporter from './components/FileImporter';
import CustomerManager from './pages/CustomerManager';
import HistoryClient from './pages/HistoryClient';
import Sales from './pages/Sales';
import BackButton from './components/BackButton';
import { useLocation } from 'react-router-dom';
import DashboardVisitor from './pages/DashboardVisitor';
import VisitHistoryPage from './pages/VisitHistoryPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import OfflineSyncStatus from './components/OfflineSyncStatus';
import localDBService from './services/localDBService';
import type { RealtimeNotification } from '../../shared/types';

/**
 * Componente principal de la aplicación
 * Configura rutas y proveedores globales
 */
const AppContent: React.FC = () => {
  const dispatch = useAppDispatch();
  const { isAuthenticated, user } = useAppSelector(state => state.auth);
  const [adminNotification, setAdminNotification] = useState<RealtimeNotification | null>(null);
  const { hasPermission } = usePermissions();
  const canAccess = (permissionNames: string[]) => user?.role === 'admin' || permissionNames.some(hasPermission);
  const canAccessAll = (permissionNames: string[]) => user?.role === 'admin' || permissionNames.every(hasPermission);
  const canAccessWithRequirements = (requiredPermissions: string[], anyPermissions: string[]) =>
    user?.role === 'admin' || (
      requiredPermissions.every(hasPermission) && anyPermissions.some(hasPermission)
    );
  const permissionRoute = (permissionNames: string[], element: React.ReactElement) =>
    isAuthenticated ? canAccess(permissionNames) ? element : <Navigate to='/dashboard' replace /> : <Navigate to='/login' replace />;
  const permissionRouteAll = (permissionNames: string[], element: React.ReactElement) =>
    isAuthenticated ? canAccessAll(permissionNames) ? element : <Navigate to='/dashboard' replace /> : <Navigate to='/login' replace />;
  const permissionRouteWithRequirements = (
    requiredPermissions: string[],
    anyPermissions: string[],
    element: React.ReactElement
  ) => isAuthenticated
    ? canAccessWithRequirements(requiredPermissions, anyPermissions) ? element : <Navigate to='/dashboard' replace />
    : <Navigate to='/login' replace />;
  const { isOnline } = useAppSelector(state => state.sync);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const isSyncingPending = useRef(false);

  useEffect(() => {
    const handleOnline = () => dispatch(setOnline(true));
    const handleOffline = () => dispatch(setOnline(false));

    const initializeApp = async () => {
      dispatch(loadFromStorage());
      dispatch(setOnline(navigator.onLine));

      const storedToken = localStorage.getItem('token');
      const storedUser = localStorage.getItem('authUser');

      if (storedToken) {
        try {
          if (storedUser) {
            dispatch(restoreSession({ user: JSON.parse(storedUser), token: storedToken }));
          }

          if (navigator.onLine) {
            const profile = await apiService.getProfile();
            dispatch(restoreSession({ user: profile, token: storedToken }));
          }
        } catch (error) {
          console.error('Error restoring session:', error);
          dispatch(logout());
        }
      }

      setIsBootstrapping(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    void initializeApp();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [dispatch]);

  useEffect(() => {
    const handleSocketNotification = (event: Event) => {
      const customEvent = event as CustomEvent;
      dispatch(addNotification(customEvent.detail));
      if (user?.role === 'admin') {
        setAdminNotification(customEvent.detail as RealtimeNotification);
      }
    };

    window.addEventListener('socket-notification', handleSocketNotification);

    return () => {
      window.removeEventListener('socket-notification', handleSocketNotification);
    };
  }, [dispatch, user?.role]);

  useEffect(() => {
    if (!adminNotification) return;
    const timeout = window.setTimeout(() => setAdminNotification(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [adminNotification]);

  useEffect(() => {
    if (isAuthenticated && user && !user.mustChangePassword) {
      socketService.connect({ id: user.id, role: user.role });
      return;
    }

    socketService.disconnect();
  }, [isAuthenticated, user]);

  useEffect(() => {
    const syncPendingChanges = async () => {
      if (!isAuthenticated || !user || !isOnline || isSyncingPending.current) {
        return;
      }

      isSyncingPending.current = true;
      dispatch(startSync());

      try {
        await localDBService.ensureOwner(user.id);
        const { syncedEventIds, failedEvents } = await offlineSyncService.syncPendingChanges();
        const snapshotErrors = await offlineSyncService.refreshLocalSnapshots(user);
        dispatch(syncSuccess({ syncedEvents: syncedEventIds, lastSync: new Date().toISOString() }));

        if (failedEvents.length > 0) {
          dispatch(syncFailure(`No se pudieron sincronizar ${failedEvents.length} cambio(s) pendientes.`));
        } else if (snapshotErrors.length > 0) {
          dispatch(syncFailure(`Algunos datos no pudieron actualizarse: ${snapshotErrors.join('; ')}`));
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'No se pudo completar la sincronización pendiente.';
        dispatch(syncFailure(message));
      } finally {
        isSyncingPending.current = false;
      }
    };

    void syncPendingChanges();
  }, [dispatch, isAuthenticated, isOnline, user]);

  if (isBootstrapping) {
    return (
      <div className='min-vh-100 d-flex align-items-center justify-content-center bg-light'>
        <div className='text-center'>
          <div className='spinner-border text-primary mb-3' role='status' />
          <p className='mb-0 text-muted'>Restaurando sesión...</p>
        </div>
      </div>
    );
  }

  return (
    <Router>
      <div className='App'>
        {user?.role === 'admin' && (
          <ToastContainer position='top-end' className='p-3 admin-live-notifications'>
            <Toast
              show={Boolean(adminNotification)}
              onClose={() => setAdminNotification(null)}
              delay={8000}
              autohide
            >
              <Toast.Header>
                <strong className='me-auto'>DIUR · Actualización</strong>
                <small>{adminNotification ? new Date(adminNotification.timestamp).toLocaleTimeString() : ''}</small>
              </Toast.Header>
              <Toast.Body>{adminNotification?.message}</Toast.Body>
            </Toast>
          </ToastContainer>
        )}
        {/* Botón de retroceso minimalista: oculto en la pantalla principal y login */}
        <BackButtonWrapper />
        {isAuthenticated && !user?.mustChangePassword && <OfflineSyncStatus />}
        <PasswordChangeGuard>
          <Routes>
            <Route path='/login' element={isAuthenticated ? <Navigate to={user?.mustChangePassword ? '/change-password' : user?.role === 'vendedor' ? '/dashboard/visitor' : '/dashboard'} replace /> : <Login />} />
            <Route path='/change-password' element={isAuthenticated && user?.mustChangePassword ? <ChangePasswordPage /> : isAuthenticated ? <Navigate to={user?.role === 'vendedor' ? '/dashboard/visitor' : '/dashboard'} replace /> : <Navigate to='/login' replace />} />
            <Route path='/dashboard' element={isAuthenticated ? <Dashboard /> : <Navigate to='/login' />} />
            <Route path='/dashboard/visitor' element={isAuthenticated ? <DashboardVisitor /> : <Navigate to='/login' />} />
            <Route path='/visits' element={permissionRoute(['leer_visitas'], <VisitHistoryPage />)} />
            <Route path='/products' element={permissionRoute(['leer_producto', 'gestionar_productos'], <ProductsPage />)} />
            <Route path='/products/importer' element={permissionRoute(['crear_producto', 'gestionar_productos'], <FileImporter />)} />
            <Route path='/invoices' element={isAuthenticated && (user?.role === 'despachador' || canAccess(['leer_factura'])) ? <InvoicesPage /> : <Navigate to={isAuthenticated ? '/dashboard' : '/login'} replace />} />
            <Route path='/accounts-receivable' element={isAuthenticated && user?.role !== 'despachador' && canAccess(['leer_factura', 'actualizar_factura']) ? <AccountsReceivablePage /> : <Navigate to={isAuthenticated ? '/dashboard' : '/login'} replace />} />
            <Route path='/users' element={permissionRoute(['leer_usuario', 'gestionar_usuarios', 'crud_users'], <UserManagementPage />)} />
            <Route path='/customer' element={permissionRoute(['leer_clientes'], <CustomerManager />)} />
            <Route path='/customer/history/:customerId' element={user?.role === 'despachador' ? <Navigate to='/dashboard' replace /> : permissionRouteAll(['leer_clientes', 'leer_factura', 'leer_orden'], <HistoryClient />)} />
            <Route path='/orders/dashboard' element={permissionRoute(['leer_orden'], <OrdersDashboardPage />)} />
            <Route path='/orders/dispatch' element={permissionRoute(['leer_orden'], <PendingDeliveriesPage />)} />
            <Route path='/orders/pending-products' element={permissionRouteWithRequirements(['leer_orden', 'leer_clientes', 'crear_factura'], ['gestionar_items_orden', 'actualizar_orden'], <PendingProductsPage />)} />
            <Route path='/orders/pending-delivery-invoices' element={permissionRoute(['facturar_productos_pendientes'], <PendingDeliveryInvoicesPage />)} />
            <Route path='/orders/dispatch-center' element={permissionRouteWithRequirements(['leer_orden'], ['gestionar_items_orden', 'actualizar_orden'], <OrderDispatchPage />)} />
            <Route path='/orders/purchase' element={permissionRoute(['leer_orden'], <PurchaseOrdersPage />)} />
            <Route path='/orders/sale' element={permissionRoute(['leer_orden', 'crear_orden'], <SalesOrdersPage />)} />
            <Route path='/orders/local' element={permissionRoute(['leer_orden'], <LocalSalesOrdersPage />)} />
            <Route path='/sales' element={permissionRoute(['acceso_pos'], <Sales />)} />
            <Route path='/pos' element={permissionRoute(['acceso_pos'], <POSPage />)} />
            <Route path='/' element={<Navigate to={isAuthenticated ? '/dashboard' : '/login'} />} />
          </Routes>
        </PasswordChangeGuard>
      </div>
    </Router>
  );
};

const PasswordChangeGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAppSelector(state => state.auth);
  const location = useLocation();

  if (isAuthenticated && user?.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to='/change-password' replace />;
  }
  if (isAuthenticated && user && !user.mustChangePassword && location.pathname === '/change-password') {
    return <Navigate to={user.role === 'vendedor' ? '/dashboard/visitor' : '/dashboard'} replace />;
  }
  return <>{children}</>;
};

const BackButtonWrapper: React.FC = () => {
  const loc = useLocation();
  const path = loc.pathname || '';
  if (path === '/dashboard' || path === '/dashboard/visitor' || path === '/login' || path === '/') return null;
  return (
    <div style={{ position: 'fixed', top: 12, left: 12, zIndex: 1200 }}>
      <BackButton />
    </div>
  );
};

const App: React.FC = () => {
  return (
    <Provider store={store}>
      <AppContent />
    </Provider>
  );
};

export default App;
