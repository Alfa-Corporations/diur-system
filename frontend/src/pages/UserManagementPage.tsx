import React, { useEffect, useState } from 'react';
//import { useNavigate } from 'react-router-dom';
import { useAppSelector } from '../hooks/redux';
import { usePermissions } from '../hooks/permissions';
import apiService from '../services/apiService';
import type { User, Permission } from '../../../shared/types';
import { groupPermissions, permissionLabels, roleLabels, rolePermissionReferences } from '../utils/permissionCatalog';
import { Accordion } from 'react-bootstrap';

const UserManagementPage: React.FC = () => {
  //const navigate = useNavigate();
  const { user } = useAppSelector(state => state.auth);
  const { isOnline } = useAppSelector(state => state.sync);
  const { hasPermission } = usePermissions();

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [formState, setFormState] = useState({ username: '', email: '', role: 'caja' as User['role'], isActive: true });

  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedPermissionUser, setSelectedPermissionUser] = useState<User | null>(null);
  const [selectedPermissionIds, setSelectedPermissionIds] = useState<number[]>([]);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [permissionSearch, setPermissionSearch] = useState('');
  const [referenceRole, setReferenceRole] = useState<User['role']>('vendedor');

  const isAdmin = user?.role === 'admin';
  const canCreateUsers = isAdmin || hasPermission('crear_usuario') || hasPermission('gestionar_usuarios') || hasPermission('crud_users');
  const canUpdateUsers = isAdmin || hasPermission('actualizar_usuario') || hasPermission('gestionar_usuarios') || hasPermission('crud_users');
  const canDeleteUsers = isAdmin || hasPermission('eliminar_usuario') || hasPermission('gestionar_usuarios') || hasPermission('crud_users');
  const canManagePermissions = isAdmin || hasPermission('gestionar_permisos');

  const loadUsers = async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await apiService.getUsers();
      setUsers(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al cargar usuarios';
      setError(message);

      if (!isOnline) {
        setError('No está conectado. Intente de nuevo cuando vuelva la red.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, [isOnline]);

  useEffect(() => {
    const loadPermissions = async () => {
      if (!canManagePermissions) return;
      try {
        const allPermissions = await apiService.getPermissions();
        setPermissions(allPermissions);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Error cargando el catálogo de permisos.';
        setPermissionError(message);
      }
    };

    void loadPermissions();
  }, [canManagePermissions]);

  const resetForm = () => {
    setEditingUser(null);
    setFormState({ username: '', email: '', role: 'caja', isActive: true });
  };

  const handleUserClick = (selected: User) => {
    setEditingUser(selected);
    setFormState({ username: selected.username, email: selected.email, role: selected.role, isActive: selected.isActive });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (editingUser ? !canUpdateUsers : !canCreateUsers) {
      setError('No tienes permiso para realizar esta acción sobre usuarios.');
      return;
    }

    try {
      if (editingUser) {
        const updated = await apiService.updateUser(editingUser.id, {
          username: formState.username,
          email: formState.email,
          role: formState.role,
          isActive: formState.isActive
        });
        setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
      } else {
        const created = await apiService.createUser({
          username: formState.username,
          email: formState.email,
          role: formState.role
        });
        setUsers(prev => [created, ...prev]);
      }

      resetForm();
      setShowForm(false);
      setError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error guardando usuario';
      setError(message);
    }
  };

  const handleDelete = async (id: number) => {
    if (!canDeleteUsers) {
      setError('No tienes permiso para eliminar usuarios.');
      return;
    }

    if (!window.confirm('¿Eliminar usuario?')) return;

    try {
      await apiService.deleteUser(id);
      setUsers(prev => prev.filter(user => user.id !== id));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error eliminando usuario';
      setError(message);
    }
  };

  const startPermissionSession = async (targetUser: User) => {
    if (!canManagePermissions) {
      setPermissionError('No tienes permiso para gestionar accesos.');
      return;
    }

    setPermissionLoading(true);
    setPermissionError(null);
    setPermissionSearch('');
    setReferenceRole(targetUser.role);
    setSelectedPermissionUser(targetUser);

    try {
      const userPermissions = await apiService.getUserPermissions(targetUser.id);
      setSelectedPermissionIds(userPermissions.map(p => p.id));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al cargar permisos del usuario.';
      setPermissionError(message);
    } finally {
      setPermissionLoading(false);
    }
  };

  const togglePermission = (permissionId: number) => {
    setSelectedPermissionIds(prev => (prev.includes(permissionId) ? prev.filter(id => id !== permissionId) : [...prev, permissionId]));
  };

  const applyRoleReference = () => {
    const suggestedNames = new Set(rolePermissionReferences[referenceRole]);
    setSelectedPermissionIds(permissions.filter(permission => suggestedNames.has(permission.name)).map(permission => permission.id));
  };

  const filteredPermissionGroups = groupPermissions(permissions)
    .map(group => ({
      ...group,
      permissions: group.permissions.filter(permission => {
        const search = permissionSearch.trim().toLocaleLowerCase();
        return !search || `${permission.name} ${permission.description || ''} ${permissionLabels[permission.name] || ''}`.toLocaleLowerCase().includes(search);
      })
    }))
    .filter(group => group.permissions.length > 0);

  const savePermissions = async () => {
    if (!selectedPermissionUser) return;
    if (!canManagePermissions) {
      setPermissionError('No tienes permiso para gestionar accesos.');
      return;
    }

    setPermissionLoading(true);
    setPermissionError(null);

    try {
      await apiService.assignPermissions(selectedPermissionUser.id, selectedPermissionIds);
      setError(null);
      setSelectedPermissionUser(null);
      setSelectedPermissionIds([]);
      await loadUsers();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error guardando permisos.';
      setPermissionError(message);
    } finally {
      setPermissionLoading(false);
    }
  };

  const cancelPermissionSession = () => {
    setSelectedPermissionUser(null);
    setSelectedPermissionIds([]);
    setPermissionError(null);
  };

  return (
    <div className='page-shell container-fluid p-4'>
      <div className='page-header'>
        <div>
          <span className='eyebrow mb-2'>Usuarios</span>
          <h2 className='mb-1'>Gestión de Usuarios</h2>
          <p className='mb-0'>Administra las cuentas y, si tienes autorización, sus permisos de acceso.</p>
        </div>
        <div className='page-actions'>
          {/*<button className='btn btn-outline-dark' onClick={() => navigate(-1)}>
            <svg xmlns='http://www.w3.org/2000/svg' height='24px' viewBox='0 -960 960 960' width='24px' fill='#000000'>
              <path d='m142-480 294 294q15 15 14.5 35T435-116q-15 15-35 15t-35-15L57-423q-12-12-18-27t-6-30q0-15 6-30t18-27l308-308q15-15 35.5-14.5T436-844q15 15 15 35t-15 35L142-480Z' />
            </svg>
          </button>*/}
          <button className='btn btn-outline-secondary' onClick={() => void loadUsers()}>
            Actualizar
          </button>
          {canCreateUsers && (
            <button
              className='btn btn-primary'
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
            >
              ➕ Nuevo Usuario
            </button>
          )}
        </div>
      </div>

      {!isOnline && <div className='alert offline-banner'>⚠️ Modo offline: solo puede ver la caché de usuarios (no hay soporte offline completo aún).</div>}
      {error && <div className='alert alert-danger'>{error}</div>}

      <div className='section-card mb-3'>
        {showForm && (
          <form onSubmit={handleSubmit} className='row g-3'>
            <div className='col-12 col-md-3'>
              <label className='form-label'>Usuario</label>
              <input value={formState.username} onChange={e => setFormState(prev => ({ ...prev, username: e.target.value }))} required className='form-control' />
            </div>
            <div className='col-12 col-md-3'>
              <label className='form-label'>Email</label>
              <input type='email' value={formState.email} onChange={e => setFormState(prev => ({ ...prev, email: e.target.value }))} required className='form-control' />
            </div>
            <div className='col-12 col-md-3'>
              <label className='form-label'>Rol</label>
              <select value={formState.role} onChange={e => setFormState(prev => ({ ...prev, role: e.target.value as User['role'] }))} className='form-select'>
                <option value='admin'>admin</option>
                <option value='caja'>caja</option>
                <option value='despachador'>despachador</option>
                <option value='vendedor'>vendedor</option>
              </select>
            </div>
            <div className='col-12 col-md-2'>
              <label className='form-label'>Estado</label>
              <select value={formState.isActive ? 'active' : 'inactive'} onChange={e => setFormState(prev => ({ ...prev, isActive: e.target.value === 'active' }))} className='form-select'>
                <option value='active'>Activo</option>
                <option value='inactive'>Inactivo</option>
              </select>
            </div>
            <div className='col-12 col-md-1 d-flex align-items-end'>
              <button type='submit' className='btn btn-success w-100'>
                {editingUser ? 'Guardar' : 'Crear'}
              </button>
            </div>
          </form>
        )}
      </div>

      {selectedPermissionUser && (
        <div className='section-card permission-manager mb-3'>
          <div className='permission-manager-header'>
            <div>
              <span className='eyebrow mb-2'>Accesos individuales</span>
              <h4 className='mb-1'>Permisos de {selectedPermissionUser.username}</h4>
              <p className='mb-0'>
                Rol actual: <strong>{roleLabels[selectedPermissionUser.role]}</strong>. La referencia por rol solo propone un punto de partida; cada permiso se puede cambiar de forma independiente.
              </p>
            </div>
            <button className='btn btn-sm btn-outline-secondary' onClick={cancelPermissionSession}>
              Cerrar
            </button>
          </div>

          {permissionError && <div className='alert alert-danger'>{permissionError}</div>}

          {permissionLoading ? (
            <div className='permission-loading'>Cargando permisos del usuario...</div>
          ) : (
            <>
              <div className='permission-reference-panel'>
                <div>
                  <label htmlFor='permission-reference-role' className='form-label mb-1'>
                    Referencia de permisos por rol
                  </label>
                  <select id='permission-reference-role' className='form-select' value={referenceRole} onChange={event => setReferenceRole(event.target.value as User['role'])}>
                    {Object.entries(roleLabels).map(([role, label]) => (
                      <option key={role} value={role}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <button type='button' className='btn btn-outline-primary' onClick={applyRoleReference}>
                  Aplicar referencia
                </button>
                <small>Al aplicarla reemplaza la selección temporal. Puedes editarla antes de guardar.</small>
              </div>

              <div className='permission-toolbar'>
                <div className='permission-selection-count'>
                  {selectedPermissionIds.length} permisos seleccionados de {permissions.length}
                </div>
                <div className='permission-toolbar-actions'>
                  <input className='form-control' type='search' placeholder='Buscar permiso o módulo...' aria-label='Buscar permisos' value={permissionSearch} onChange={event => setPermissionSearch(event.target.value)} />
                  <button type='button' className='btn btn-sm btn-outline-secondary' onClick={() => setSelectedPermissionIds(permissions.map(permission => permission.id))}>
                    Seleccionar todos
                  </button>
                  <button type='button' className='btn btn-sm btn-outline-secondary' onClick={() => setSelectedPermissionIds([])}>
                    Limpiar
                  </button>
                </div>
              </div>

              {filteredPermissionGroups.length === 0 ? (
                <div className='permission-empty'>No se encontraron permisos para esta búsqueda.</div>
              ) : (
                <div className='permission-groups'>
                  {filteredPermissionGroups.map(group => (
                    <Accordion defaultActiveKey='1'>
                      <Accordion.Item eventKey={group.id}>
                        <Accordion.Header>
                          <h5>{group.title}</h5>
                          <p>{group.description}</p>
                        </Accordion.Header>
                        <Accordion.Body>
                          <div className='permission-options'>
                            {group.permissions.map(permission => {
                              const suggestedFor = (Object.keys(rolePermissionReferences) as User['role'][]).filter(role => rolePermissionReferences[role].includes(permission.name));
                              return (
                                <label className={`permission-option${selectedPermissionIds.includes(permission.id) ? ' is-selected' : ''}`} key={permission.id} htmlFor={`perm-${permission.id}`}>
                                  <input id={`perm-${permission.id}`} type='checkbox' checked={selectedPermissionIds.includes(permission.id)} onChange={() => togglePermission(permission.id)} />
                                  <span className='permission-option-copy'>
                                    <strong>{permissionLabels[permission.name] || permission.name.replaceAll('_', ' ')}</strong>
                                    {permission.description && <small>{permission.description}</small>}
                                    {suggestedFor.length > 0 && <span className='permission-role-tags'>Referencia: {suggestedFor.map(role => roleLabels[role]).join(', ')}</span>}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </Accordion.Body>
                      </Accordion.Item>
                    </Accordion>
                  ))}
                </div>
              )}
            </>
          )}

          <div className='permission-footer'>
            <button className='btn btn-success' disabled={permissionLoading || permissions.length === 0} onClick={savePermissions}>
              Guardar permisos
            </button>
            <button className='btn btn-outline-secondary' onClick={cancelPermissionSession}>
              Cancelar cambios
            </button>
          </div>
        </div>
      )}

      <div className='section-card'>
        <div className='table-responsive'>
          <table className='table table-hover table-modern mb-0'>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Email</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className='text-center'>
                    Cargando usuarios...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className='text-center'>
                    Sin usuarios
                  </td>
                </tr>
              ) : (
                users.map(u => (
                  <tr key={u.id}>
                    <td>{u.username}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                    <td>{u.isActive ? 'Activo' : 'Inactivo'}</td>
                    <td>
                      {canManagePermissions && (
                        <button className='btn btn-sm btn-outline-primary me-2 mb-1' onClick={() => startPermissionSession(u)}>
                          Permisos
                        </button>
                      )}
                      {canUpdateUsers && (
                        <button className='btn btn-sm btn-outline-secondary me-2 mb-1' onClick={() => handleUserClick(u)}>
                          Editar
                        </button>
                      )}
                      {canDeleteUsers && (
                        <button className='btn btn-sm btn-outline-danger mb-1' onClick={() => handleDelete(u.id)}>
                          Eliminar
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default UserManagementPage;
