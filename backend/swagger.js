
const swaggerJSDOC = require("swagger-jsdoc");
const swaggerUi = require("swagger-ui-express");

const baseUrl = process.env.HOST || `http://localhost:${process.env.PORT || 1811}`;
const apiBaseUrl = `${baseUrl}/api/v1`;

const options = {
    definition: {
        openapi: "3.0.0",
        info: {
            title: "DIUR System API",
            version: "1.0.0",
            description: "Documentación de endpoints del sistema DIUR para autenticación, ventas, visitas y sincronización."
        },
        servers: [
            {
                url: apiBaseUrl,
                description: "Servidor actual"
            }
        ],
        tags: [
            { name: "Auth", description: "Autenticación y perfil" },
            { name: "Users", description: "Gestión de usuarios" },
            { name: "Products", description: "Inventario y productos" },
            { name: "Customers", description: "Gestión e importación de clientes" },
            { name: "Orders", description: "Órdenes, despacho y entregas" },
            { name: "Invoices", description: "Facturación" },
            { name: "Sync", description: "Sincronización offline/online" },
            { name: "Visits", description: "Registro y seguimiento de visitas a clientes" }
        ],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: "http",
                    scheme: "bearer",
                    bearerFormat: "JWT"
                }
            },
            schemas: {
                CustomerImportRequest: {
                    type: "object",
                    required: ["customers"],
                    properties: {
                        customers: {
                            type: "array",
                            minItems: 1,
                            maxItems: 500,
                            items: {
                                type: "object",
                                required: ["name"],
                                properties: {
                                    row: { type: "integer", example: 2 },
                                    source: { type: "string", example: "clientes.xlsx · Clientes" },
                                    name: { type: "string", example: "Comercial Ejemplo" },
                                    identificationType: { type: "string", enum: ["none", "cedula", "ruc", "passport"], example: "ruc" },
                                    identificationNumber: { type: "string", example: "0991234567001" },
                                    email: { type: "string", format: "email", example: "ventas@ejemplo.com" },
                                    phone: { type: "string", example: "0991234567" },
                                    address: { type: "string", example: "Av. Principal 123, Sector: Centro" },
                                    city: { type: "string", example: "Guayaquil" },
                                    province: { type: "string", example: "Guayas" }
                                }
                            }
                        }
                    },
                    example: {
                        customers: [{
                            row: 2,
                            source: "clientes.xlsx · Clientes",
                            name: "Comercial Ejemplo",
                            identificationType: "ruc",
                            identificationNumber: "0991234567001",
                            email: "ventas@ejemplo.com",
                            phone: "0991234567",
                            address: "Av. Principal 123, Sector: Centro",
                            city: "Guayaquil",
                            province: "Guayas"
                        }]
                    }
                },
                OrderRequest: {
                    type: "object",
                    required: ["type", "items"],
                    properties: {
                        type: { type: "string", enum: ["compra", "venta", "venta al mayor"], example: "venta" },
                        customerId: { type: "integer", nullable: true, example: 12 },
                        customerAddress: { type: "string", maxLength: 1000, example: "Av. Principal 123, Guayaquil" },
                        deliveryDate: { type: "string", format: "date", nullable: true, example: "2026-12-15" },
                        note: { type: "string", maxLength: 2000, example: "Entregar en horario de oficina" },
                        items: {
                            type: "array",
                            minItems: 1,
                            items: {
                                type: "object",
                                required: ["productId", "quantityRequested"],
                                properties: {
                                    productId: { type: "integer", example: 24 },
                                    quantityRequested: { type: "integer", minimum: 1, example: 2 }
                                }
                            }
                        }
                    },
                    example: {
                        type: "venta",
                        customerId: 12,
                        customerAddress: "Av. Principal 123, Guayaquil",
                        deliveryDate: "2026-12-15",
                        note: "Entregar en horario de oficina",
                        items: [{ productId: 24, quantityRequested: 2 }]
                    }
                },
                Proforma: {
                    type: "object",
                    properties: {
                        id: { type: "integer", example: 8 },
                        proformaNumber: { type: "string", example: "PRE-2026-AB12CD34" },
                        orderId: { type: "integer", example: 41 },
                        visitId: { type: "integer", example: 19 },
                        status: { type: "string", enum: ["pending", "cancelled"], example: "pending" },
                        total: { type: "number", example: 250.5 },
                        createdAt: { type: "string", format: "date-time" }
                    }
                },
                LoginRequest: {
                    type: "object",
                    required: ["identifier", "password"],
                    properties: {
                        identifier: { type: "string", example: "admin@diur.com" },
                        password: { type: "string", example: "admin123" }
                    }
                },
                RegisterRequest: {
                    type: "object",
                    required: ["username", "email", "password"],
                    properties: {
                        username: { type: "string", example: "nuevo.usuario" },
                        email: { type: "string", format: "email", example: "nuevo@diur.com" },
                        password: { type: "string", example: "clave123" },
                        role: { type: "string", enum: ["admin", "cashier", "warehouse", "delivery"], example: "cashier" }
                    }
                },
                ProductRequest: {
                    type: "object",
                    required: ["name", "price", "stock", "partnumber"],
                    properties: {
                        name: { type: "string", example: "Laptop Lenovo" },
                        description: { type: "string", example: "Laptop Ryzen 7" },
                        price: { type: "number", example: 850 },
                        stock: { type: "integer", example: 12 },
                        category: { type: "string", example: "Tecnología" },
                        partnumber: { type: "string", example: "LAP-001" }
                    }
                },
                InvoiceRequest: {
                    type: "object",
                    required: ["items"],
                    properties: {
                        documentType: { type: "string", enum: ["consumer_final", "sales_note", "sri_invoice"], example: "sales_note" },
                        customerName: { type: "string", example: "Cliente mostrador" },
                        customerEmail: { type: "string", format: "email", example: "cliente@correo.com" },
                        customer: {
                            type: "object",
                            properties: {
                                name: { type: "string", example: "Juan Pérez" },
                                email: { type: "string", format: "email", example: "juan@correo.com" },
                                phone: { type: "string", example: "0999999999" },
                                identificationType: { type: "string", enum: ["none", "cedula", "ruc", "passport"], example: "cedula" },
                                identificationNumber: { type: "string", example: "0912345678" },
                                address: { type: "string", example: "Guayaquil - Ecuador" }
                            }
                        },
                        items: {
                            type: "array",
                            items: {
                                type: "object",
                                required: ["productId", "quantity"],
                                properties: {
                                    productId: { type: "integer", example: 1 },
                                    quantity: { type: "integer", example: 2 }
                                }
                            }
                        }
                    }
                },
                InvoiceStatusRequest: {
                    type: "object",
                    required: ["status"],
                    properties: {
                        status: { type: "string", enum: ["pending", "paid", "cancelled"], example: "paid" },
                        paymentMethod: { type: "string", enum: ["cash", "card", "check", "transfer", "other"], example: "cash" },
                        paymentReference: { type: "string", example: "REC-4455" },
                        amountReceived: { type: "number", example: 100 },
                        changeAmount: { type: "number", example: 10 }
                    }
                },
                VisitRequest: {
                    type: "object",
                    required: ["customerId", "visitDate", "latitude", "longitude", "street", "city", "province", "country"],
                    properties: {
                        customerId: { type: "integer", example: 12 },
                        visitDate: { type: "string", format: "date", example: "2026-11-04" },
                        latitude: { type: "number", example: -2.170998 },
                        longitude: { type: "number", example: -79.922359 },
                        street: { type: "string", example: "Av. Principal 123" },
                        city: { type: "string", example: "Guayaquil" },
                        province: { type: "string", example: "Guayas" },
                        country: { type: "string", example: "Ecuador" }
                    }
                }
            }
        },
        paths: {
            "/customers/import": {
                post: {
                    tags: ["Customers"],
                    summary: "Importar o actualizar clientes en lote",
                    description: "Recibe registros previamente leídos desde XLS, XLSX o XML en el cliente web. El backend valida y persiste únicamente los campos del cliente. Busca coincidencias por tipo/número de identificación y, si no hay identificación, por nombre. Requiere ambos permisos crear_clientes y actualizar_clientes.",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/CustomerImportRequest" }
                            }
                        }
                    },
                    responses: {
                        200: {
                            description: "Resultado de importación; los errores por registro se devuelven en errors.",
                            content: { "application/json": { example: { created: 1, updated: 0, errors: [] } } }
                        },
                        400: { description: "Lote vacío, mayor de 500 registros o no válido." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere ambos permisos crear_clientes y actualizar_clientes." }
                    }
                }
            },
            "/orders": {
                get: {
                    tags: ["Orders"],
                    summary: "Consultar órdenes",
                    description: "Filtra órdenes por tipo, estado, cliente y rango inclusivo de fechas de creación. Los resultados se ordenan por fecha según sortOrder. Para el rol bodega se omiten importes, precios y prefactura.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "type", in: "query", schema: { type: "string", enum: ["compra", "venta", "venta al mayor"] } },
                        { name: "status", in: "query", schema: { type: "string", enum: ["pendiente", "parcial", "completado", "cancelado"] } },
                        { name: "userId", in: "query", description: "Solo disponible para administrador.", schema: { type: "integer", example: 4 } },
                        { name: "customerId", in: "query", schema: { type: "integer", example: 12 } },
                        { name: "createdFrom", in: "query", description: "Fecha inicial inclusiva (YYYY-MM-DD).", schema: { type: "string", format: "date" } },
                        { name: "createdTo", in: "query", description: "Fecha final inclusiva (YYYY-MM-DD).", schema: { type: "string", format: "date" } },
                        { name: "sortOrder", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } }
                    ],
                    responses: {
                        200: {
                            description: "Órdenes encontradas; respuesta operativa sin importes para bodega.",
                            content: { "application/json": { example: { orders: [{ id: 41, type: "venta", status: "parcial", deliveryDate: "2026-12-15", items: [{ productId: 24, quantityRequested: 2, quantityProcessed: 1 }] }] } } }
                        },
                        400: { description: "Fecha, cliente u ordenamiento inválidos." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso leer_orden." }
                    }
                },
                post: {
                    tags: ["Orders"],
                    summary: "Crear orden",
                    description: "Crea una orden y sus líneas. deliveryDate es la fecha comprometida opcional; la operación no crea una prefactura.",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: { "application/json": { schema: { $ref: "#/components/schemas/OrderRequest" } } }
                    },
                    responses: {
                        201: { description: "Orden creada.", content: { "application/json": { example: { message: "Order created successfully", order: { id: 41, status: "pendiente", deliveryDate: "2026-12-15" } } } } },
                        400: { description: "Solicitud o líneas inválidas." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso crear_orden." }
                    }
                }
            },
            "/orders/{id}": {
                get: {
                    tags: ["Orders"],
                    summary: "Consultar una orden",
                    description: "Obtiene la orden y sus líneas. Para bodega, la respuesta excluye importes, precios y snapshot de prefactura.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Orden encontrada.", content: { "application/json": { example: { order: { id: 41, type: "venta", status: "pendiente", items: [] } } } } },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso leer_orden." },
                        404: { description: "Orden no encontrada." }
                    }
                }
            },
            "/auth/register": {
                post: {
                    tags: ["Auth"],
                    summary: "Registrar usuario público",
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/RegisterRequest" }
                            }
                        }
                    },
                    responses: {
                        201: { description: "Usuario registrado" },
                        400: { description: "Datos inválidos" }
                    }
                }
            },
            "/auth/login": {
                post: {
                    tags: ["Auth"],
                    summary: "Iniciar sesión",
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/LoginRequest" }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Login exitoso" },
                        401: { description: "Credenciales inválidas" }
                    }
                }
            },
            "/auth/profile": {
                get: {
                    tags: ["Auth"],
                    summary: "Obtener perfil actual",
                    security: [{ bearerAuth: [] }],
                    responses: {
                        200: { description: "Perfil del usuario" },
                        401: { description: "Token inválido o ausente" }
                    }
                }
            },
            "/auth/change-password": {
                post: {
                    tags: ["Auth"],
                    summary: "Cambiar la contraseña del usuario autenticado",
                    description: "La contraseña actual es obligatoria; la nueva debe tener al menos 8 caracteres. Esta ruta está permitida durante el cambio obligatorio de contraseña.",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["currentPassword", "newPassword"],
                                    properties: {
                                        currentPassword: { type: "string" },
                                        newPassword: { type: "string", minLength: 8 }
                                    }
                                }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Contraseña actualizada" },
                        400: { description: "La contraseña actual no coincide o la nueva es inválida" }
                    }
                }
            },
            "/auth/logout": {
                post: {
                    tags: ["Auth"],
                    summary: "Cerrar sesión",
                    security: [{ bearerAuth: [] }],
                    responses: {
                        200: { description: "Logout exitoso" }
                    }
                }
            },
            "/users": {
                post: {
                    tags: ["Users"],
                    summary: "Crear usuario desde admin",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/RegisterRequest" }
                            }
                        }
                    },
                    responses: {
                        201: { description: "Usuario creado" },
                        403: { description: "Solo admin" }
                    }
                }
            },
            "/products": {
                get: {
                    tags: ["Products"],
                    summary: "Listar productos",
                    security: [{ bearerAuth: [] }],
                    responses: {
                        200: { description: "Listado de productos" }
                    }
                },
                post: {
                    tags: ["Products"],
                    summary: "Crear producto",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ProductRequest" }
                            }
                        }
                    },
                    responses: {
                        201: { description: "Producto creado" },
                        403: { description: "Sin permisos" }
                    }
                }
            },
            "/products/{id}": {
                get: {
                    tags: ["Products"],
                    summary: "Obtener producto por ID",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    responses: {
                        200: { description: "Producto encontrado" },
                        404: { description: "No encontrado" }
                    }
                },
                put: {
                    tags: ["Products"],
                    summary: "Actualizar producto",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ProductRequest" }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Producto actualizado" }
                    }
                },
                delete: {
                    tags: ["Products"],
                    summary: "Eliminar producto",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    responses: {
                        200: { description: "Producto eliminado" }
                    }
                }
            },
            "/products/{id}/stock": {
                patch: {
                    tags: ["Products"],
                    summary: "Actualizar stock",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        quantity: { type: "integer", example: 5 }
                                    }
                                }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Stock actualizado" }
                    }
                }
            },
            "/invoices": {
                get: {
                    tags: ["Invoices"],
                    summary: "Listar facturas",
                    description: "Lista facturas activas según los filtros. bodega puede consultar únicamente una proyección operativa sin importes, datos de pago ni identificación financiera; no puede consultar facturas canceladas.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "status", in: "query", schema: { type: "string", enum: ["pending", "paid", "cancelled"] } },
                        { name: "userId", in: "query", description: "Filtro de administrador.", schema: { type: "integer" } },
                        { name: "customerId", in: "query", schema: { type: "integer", minimum: 1 } },
                        { name: "limit", in: "query", schema: { type: "integer", minimum: 1, default: 10 } },
                        { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } }
                    ],
                    responses: {
                        200: { description: "Listado paginado. Respuesta de bodega omite totales y precios.", content: { "application/json": { example: { invoices: [{ id: 51, invoiceNumber: "001-001-000051", customerName: "Cliente", status: "pending", deliveryStatus: "pending", items: [{ productId: 24, quantity: 2 }] }], totalCount: 1 } } } },
                        400: { description: "Filtro de cliente inválido." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso leer_factura, excepto bodega que tiene acceso operativo de solo lectura." }
                    }
                },
                post: {
                    tags: ["Invoices"],
                    summary: "Crear factura",
                    description: "Crea una factura con los permisos financieros correspondientes. El rol bodega no puede crear facturas.",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/InvoiceRequest" }
                            }
                        }
                    },
                    responses: {
                        201: { description: "Factura creada" },
                        400: { description: "Datos de factura inválidos." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso crear_factura; denegado para bodega." }
                    }
                }
            },
            "/invoices/{id}": {
                get: {
                    tags: ["Invoices"],
                    summary: "Obtener factura por ID",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    responses: {
                        200: { description: "Factura encontrada; bodega recibe solo información operativa." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "No autorizada o factura cancelada para un usuario no administrador." },
                        404: { description: "No encontrada." }
                    }
                },
                delete: {
                    tags: ["Invoices"],
                    summary: "Cancelar factura",
                    description: "Cancelación administrativa/financiera. El rol bodega no puede cancelar ni eliminar facturas.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Factura cancelada." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso cancelar_factura; denegado para bodega." },
                        404: { description: "Factura no encontrada." }
                    }
                }
            },
            "/invoices/{id}/status": {
                patch: {
                    tags: ["Invoices"],
                    summary: "Actualizar estado de factura",
                    description: "Actualiza el estado y, si corresponde, los datos de cobro. Acción financiera denegada para bodega.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/InvoiceStatusRequest" }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Estado actualizado." },
                        400: { description: "Estado o datos de cobro inválidos." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso actualizar_factura; denegado para bodega." }
                    }
                }
            },
            "/invoices/{id}/send-email": {
                post: {
                    tags: ["Invoices"],
                    summary: "Enviar nota de venta por correo",
                    description: "Envía al correo del cliente una nota de venta con formato inspirado en el SRI, sin validación electrónica. Acción denegada para bodega.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    requestBody: {
                        required: false,
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        email: { type: "string", format: "email", example: "cliente@correo.com" }
                                    }
                                }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Correo enviado correctamente." },
                        400: { description: "Correo o factura inválidos." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso actualizar_factura; denegado para bodega." }
                    }
                }
            },
            "/invoices/{id}/cancel": {
                post: {
                    tags: ["Invoices"],
                    summary: "Cancelar factura",
                    description: "Cancela una factura activa. Acción financiera denegada para bodega.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    responses: {
                        200: { description: "Factura cancelada." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso cancelar_factura; denegado para bodega." },
                        404: { description: "Factura no encontrada." }
                    }
                }
            },
            "/invoices/{id}/create-ar": {
                post: {
                    tags: ["Invoices"],
                    summary: "Crear cuenta por cobrar desde factura",
                    description: "Crea la cuenta por cobrar asociada a una factura. Acción financiera denegada para bodega.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Cuenta por cobrar creada.", content: { "application/json": { example: { message: "Cuenta por cobrar creada exitosamente", accountsReceivable: { id: 8, invoiceId: 51, customerId: 12, amount: 25.5 } } } } },
                        400: { description: "La factura no permite crear una cuenta por cobrar." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso actualizar_factura; denegado para bodega." }
                    }
                }
            },
            "/visits": {
                get: {
                    tags: ["Visits"],
                    summary: "Listar visitas del vendedor autenticado",
                    description: "Lista visitas según permisos. Los vendedores consultan sus visitas; administradores pueden filtrar por userId.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "customerId", in: "query", schema: { type: "integer", minimum: 1 } },
                        { name: "dateFrom", in: "query", schema: { type: "string", format: "date" } },
                        { name: "dateTo", in: "query", schema: { type: "string", format: "date" } },
                        { name: "userId", in: "query", description: "Solo administrador.", schema: { type: "integer", minimum: 1 } }
                    ],
                    responses: {
                        200: { description: "Visitas con los datos del cliente" },
                        400: { description: "Filtros inválidos o rango de fechas invertido." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso leer_visitas." }
                    }
                },
                post: {
                    tags: ["Visits"],
                    summary: "Registrar llegada a una visita",
                    security: [{ bearerAuth: [] }],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/VisitRequest" }
                            }
                        }
                    },
                    responses: {
                        201: { description: "Visita iniciada" },
                        400: { description: "Datos de visita inválidos" },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso gestionar_visitas." }
                    }
                }
            },
            "/visits/{id}/end": {
                patch: {
                    tags: ["Visits"],
                    summary: "Registrar salida y calcular duración",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    responses: {
                        200: { description: "Visita finalizada" },
                        400: { description: "Visita inválida o ya finalizada" }
                    }
                }
            },
            "/visits/{visitId}/orders/{orderId}/proforma": {
                post: {
                    tags: ["Visits"],
                    summary: "Vincular orden de visita y generar prefactura",
                    description: "Vincula una orden de venta activa del mismo cliente y vendedor a la visita y crea un snapshot de prefactura no tributaria con las cantidades aún no procesadas. Operación transaccional e idempotente por orden; el vendedor solo puede usar sus propias visitas y órdenes.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "visitId", in: "path", required: true, schema: { type: "integer", minimum: 1 }, example: 19 },
                        { name: "orderId", in: "path", required: true, schema: { type: "integer", minimum: 1 }, example: 41 }
                    ],
                    responses: {
                        201: { description: "Prefactura creada.", content: { "application/json": { example: { created: true, proforma: { id: 8, proformaNumber: "PRE-2026-AB12CD34", orderId: 41, visitId: 19, status: "pending", total: 250.5 } } } } },
                        200: { description: "La prefactura ya existía para esta orden y visita; no se duplicó." },
                        400: { description: "Orden incompatible, sin cantidades pendientes o visita/cliente no coincidente." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso crear_orden y ser propietario de la visita, salvo admin." },
                        404: { description: "Visita u orden no encontrada." }
                    }
                }
            },
            "/accounts-receivable": {
                get: {
                    tags: ["Invoices"],
                    summary: "Consultar cuentas por cobrar",
                    description: "Endpoint financiero disponible para usuarios autorizados; el rol bodega recibe 403.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "status", in: "query", schema: { type: "string" } },
                        { name: "customerId", in: "query", schema: { type: "integer", minimum: 1 } }
                    ],
                    responses: {
                        200: { description: "Cuentas por cobrar encontradas.", content: { "application/json": { example: { accounts: [{ id: 8, invoiceId: 51, customerId: 12, amount: 25.5, pendingAmount: 25.5, status: "pending" }] } } } },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Sin permiso financiero o rol bodega." }
                    }
                }
            },
            "/accounts-receivable/{id}": {
                get: {
                    tags: ["Invoices"],
                    summary: "Consultar cuenta por cobrar",
                    description: "Devuelve el detalle financiero de una cuenta. Prohibido para bodega.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Cuenta encontrada.", content: { "application/json": { example: { account: { id: 8, invoiceId: 51, customerId: 12, amount: 25.5, pendingAmount: 25.5, status: "pending" } } } } },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Sin permiso financiero o rol bodega." },
                        404: { description: "Cuenta no encontrada." }
                    }
                }
            },
            "/accounts-receivable/{id}/pay": {
                post: {
                    tags: ["Invoices"],
                    summary: "Registrar pago de cuenta por cobrar",
                    description: "Registra un pago y actualiza el saldo dentro de los permisos financieros. Prohibido para bodega.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    requestBody: {
                        required: true,
                        content: { "application/json": { example: { amount: 25.5, paymentMethod: "transfer", paymentReference: "TRX-123" } } }
                    },
                    responses: {
                        200: { description: "Pago registrado.", content: { "application/json": { example: { account: { id: 8, pendingAmount: 0, status: "paid" }, payment: { id: 23, amount: 25.5, paymentMethod: "transfer" } } } } },
                        400: { description: "Monto o datos de pago inválidos." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Sin permiso financiero o rol bodega." },
                        404: { description: "Cuenta no encontrada." }
                    }
                }
            },
            "/sync/pending": {
                get: {
                    tags: ["Sync"],
                    summary: "Ver eventos pendientes",
                    security: [{ bearerAuth: [] }],
                    responses: {
                        200: { description: "Eventos pendientes" }
                    }
                }
            },
            "/sync/events": {
                post: {
                    tags: ["Sync"],
                    summary: "Sincronizar eventos",
                    security: [{ bearerAuth: [] }],
                    responses: {
                        200: { description: "Sincronización completada" }
                    }
                }
            },
            "/sync/cleanup": {
                post: {
                    tags: ["Sync"],
                    summary: "Limpiar eventos sincronizados",
                    security: [{ bearerAuth: [] }],
                    responses: {
                        200: { description: "Limpieza completada" }
                    }
                }
            }
        }
    },
    apis: ["./src/routes/*.js", "./src/controllers/*.js", "./src/models/*.js"]
};

const swaggerSpec = swaggerJSDOC(options);

const swaggerDocs = app => {
    app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
        explorer: true
    }));

    app.get("/api/v1/docs.json", (req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.send(swaggerSpec);
    });

    console.log(`Documentation available in ${baseUrl}/api/v1/docs`);
};

module.exports = swaggerDocs;
