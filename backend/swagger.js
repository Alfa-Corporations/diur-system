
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
                    required: ["id", "proformaNumber", "orderId", "visitId", "createdBy", "status", "total", "customerSnapshot", "itemsSnapshot"],
                    properties: {
                        id: { type: "integer", example: 8 },
                        proformaNumber: { type: "string", example: "PRE-2026-AB12CD34" },
                        orderId: { type: "integer", example: 41 },
                        visitId: { type: "integer", nullable: true, example: 19 },
                        createdBy: { type: "integer", example: 4 },
                        status: { type: "string", enum: ["pending", "cancelled"], example: "pending" },
                        total: { type: "number", example: 250.5 },
                        customerSnapshot: {
                            type: "object",
                            properties: {
                                id: { type: "integer", nullable: true, example: 12 },
                                name: { type: "string", example: "Cliente Ejemplo" },
                                identificationNumber: { type: "string", nullable: true, example: "0991234567001" },
                                phone: { type: "string", nullable: true, example: "0991234567" },
                                deliveryAddress: { type: "string", nullable: true, example: "Av. Principal 123" },
                                city: { type: "string", nullable: true, example: "Guayaquil" },
                                province: { type: "string", nullable: true, example: "Guayas" }
                            }
                        },
                        itemsSnapshot: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    orderItemId: { type: "integer", example: 14 },
                                    productId: { type: "integer", example: 24 },
                                    productName: { type: "string", example: "Colchón ortopédico" },
                                    partnumber: { type: "string", nullable: true, example: "COL-001" },
                                    quantity: { type: "integer", example: 2 },
                                    unitPrice: { type: "number", example: 125.25 },
                                    total: { type: "number", example: 250.5 }
                                }
                            }
                        },
                        createdAt: { type: "string", format: "date-time" }
                    }
                },
                OrderProformaResponse: {
                    type: "object",
                    required: ["proforma", "order", "created"],
                    properties: {
                        proforma: { $ref: "#/components/schemas/Proforma" },
                        order: { type: "object", properties: { id: { type: "integer", example: 41 }, status: { type: "string", example: "pendiente" } } },
                        created: { type: "boolean", example: true }
                    }
                },
                PendingDeliveryInvoiceRequest: {
                    type: "object",
                    required: ["customerId", "items"],
                    properties: {
                        customerId: { type: "integer", minimum: 1, example: 12 },
                        items: {
                            type: "array",
                            minItems: 1,
                            maxItems: 100,
                            items: {
                                type: "object",
                                required: ["orderItemId", "quantity"],
                                properties: {
                                    orderItemId: { type: "integer", minimum: 1, example: 14 },
                                    quantity: { type: "integer", minimum: 1, example: 2 }
                                }
                            }
                        }
                    },
                    example: { customerId: 12, items: [{ orderItemId: 14, quantity: 2 }, { orderItemId: 27, quantity: 1 }] }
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
                        role: { type: "string", enum: ["admin", "caja", "despachador", "vendedor"], example: "caja" }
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
                    description: "Filtra órdenes por tipo, estado, cliente y rango inclusivo de fechas de creación. Los resultados se ordenan por fecha según sortOrder. Para el rol despachador se omiten importes, precios y prefactura.",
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
                            description: "Órdenes encontradas; respuesta operativa sin importes para despachador.",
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
            "/orders/pending-delivery-products": {
                get: {
                    tags: ["Orders"],
                    summary: "Listar productos pendientes de entrega sin facturar",
                    description: "Devuelve las cantidades aún no entregadas de órdenes de venta activas. Resta las cantidades ya reservadas por facturas de entrega directa pendientes, sin modificar la orden. Requiere autenticación y permiso facturar_productos_pendientes; administradores tienen acceso automático.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    responses: {
                        200: {
                            description: "Líneas pendientes con cliente, orden, producto, precio y fecha comprometida.",
                            content: { "application/json": { example: { products: [{ orderId: 41, orderType: "venta", orderStatus: "pendiente", orderCreatedAt: "2026-12-01T10:00:00Z", deliveryDate: "2026-12-03", customerId: 12, customerName: "Cliente Ejemplo", customerIdentification: "0991234567001", customerPhone: "0991234567", customerAddress: "Av. Principal 123", item: { id: 14, productId: 24, productName: "Colchón ortopédico", quantityRequested: 3, quantityProcessed: 1, reservedForDelivery: 0, remaining: 2, unitPrice: 125.25, dispatchStatus: "pendiente" } }] } } }
                        },
                        401: { description: "Autenticación requerida o token inválido." },
                        403: { description: "Requiere permiso facturar_productos_pendientes." },
                        500: { description: "Error consultando las órdenes pendientes." }
                    }
                }
            },
            "/invoices/pending-delivery": {
                post: {
                    tags: ["Invoices"],
                    summary: "Crear comprobante para productos pendientes de entrega",
                    description: "Crea una factura interna para una selección de productos del mismo cliente, incluso si pertenecen a distintas órdenes. La operación valida y bloquea las líneas dentro de una transacción, reserva las cantidades para evitar comprobantes duplicados y no reduce stock ni marca las órdenes entregadas. La entrega permanece pendiente hasta guardar evidencia y cerrar su estado. Requiere permiso facturar_productos_pendientes; administradores tienen acceso automático.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    requestBody: {
                        required: true,
                        content: { "application/json": { schema: { $ref: "#/components/schemas/PendingDeliveryInvoiceRequest" } } }
                    },
                    responses: {
                        201: { description: "Factura creada con número de comprobante. Los productos continúan pendientes.", content: { "application/json": { example: { message: "Factura creada. Las cantidades seguirán pendientes hasta confirmar la entrega.", invoice: { id: 70, invoiceNumber: "INV-1796486400000-A1B2C3D4", invoiceNumberExternal: "DIR-20261205-A1B2C3D4", customerId: 12, customerName: "Cliente Ejemplo", total: 250.5, status: "pending", deliveryStatus: "pending", pendingOrderDelivery: true, items: [{ productId: 24, orderItemId: 14, quantity: 2, price: 125.25, total: 250.5 }] } } } } },
                        400: { description: "Cliente/líneas inválidas, clientes mezclados, órdenes no aptas, cantidades pendientes insuficientes o duplicadas." },
                        401: { description: "Autenticación requerida o token inválido." },
                        403: { description: "Requiere permiso facturar_productos_pendientes." },
                        404: { description: "Cliente u orden no encontrada." }
                    }
                }
            },
            "/orders/{id}": {
                get: {
                    tags: ["Orders"],
                    summary: "Consultar una orden",
                    description: "Obtiene la orden y sus líneas. Para despachador, la respuesta excluye importes, precios y snapshot de prefactura.",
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
            "/orders/{id}/proforma": {
                post: {
                    tags: ["Orders"],
                    summary: "Generar prefactura de una orden",
                    description: "Genera dentro de una transacción una prefactura informativa no tributaria con las cantidades pendientes de una orden de venta activa. El orderId único hace idempotentes los reintentos. Requiere permiso generar_prefactura (administradores pueden acceder). No envía mensajes automáticamente: el frontend prepara un enlace wa.me para que el usuario seleccione al contacto de fábrica.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "id", in: "path", required: true, description: "Identificador de la orden comercial.", schema: { type: "integer", minimum: 1 }, example: 41 },
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    responses: {
                        201: { description: "Prefactura creada.", content: { "application/json": { schema: { $ref: "#/components/schemas/OrderProformaResponse" }, example: { proforma: { id: 8, proformaNumber: "PRE-2026-AB12CD34", orderId: 41, visitId: null, createdBy: 4, status: "pending", total: 250.5, customerSnapshot: { id: 12, name: "Cliente Ejemplo", deliveryAddress: "Av. Principal 123", city: "Guayaquil", province: "Guayas" }, itemsSnapshot: [{ orderItemId: 14, productId: 24, productName: "Colchón ortopédico", quantity: 2, unitPrice: 125.25, total: 250.5 }] }, order: { id: 41, status: "pendiente" }, created: true } } } },
                        200: { description: "Prefactura ya existente; no se crea un duplicado.", content: { "application/json": { schema: { $ref: "#/components/schemas/OrderProformaResponse" }, example: { proforma: { id: 8, proformaNumber: "PRE-2026-AB12CD34", orderId: 41 }, order: { id: 41 }, created: false } } } },
                        400: { description: "Orden cancelada o de compra, líneas inválidas, cantidades ya entregadas o sin cantidades pendientes." },
                        401: { description: "Autenticación requerida o token inválido." },
                        403: { description: "Requiere permiso generar_prefactura." },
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
                    description: "Lista facturas activas según los filtros. despachador puede consultar una proyección operativa sin importes ni datos de pago, salvo que tenga ambos permisos registrar_pago_factura y ver_totales.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "status", in: "query", schema: { type: "string", enum: ["pending", "paid", "cancelled"] } },
                        { name: "userId", in: "query", description: "Filtro de administrador.", schema: { type: "integer" } },
                        { name: "customerId", in: "query", schema: { type: "integer", minimum: 1 } },
                        { name: "limit", in: "query", schema: { type: "integer", minimum: 1, default: 10 } },
                        { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } }
                    ],
                    responses: {
                        200: { description: "Listado paginado. La respuesta operativa del despachador omite totales y precios si no tiene los permisos de cobro y visualización de importes.", content: { "application/json": { example: { invoices: [{ id: 51, invoiceNumber: "001-001-000051", customerName: "Cliente", status: "pending", deliveryStatus: "pending", items: [{ productId: 24, quantity: 2 }] }], totalCount: 1 } } } },
                        400: { description: "Filtro de cliente inválido." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso leer_factura, excepto despachador que tiene acceso operativo de solo lectura." }
                    }
                },
                post: {
                    tags: ["Invoices"],
                    summary: "Crear factura",
                    description: "Crea una factura con los permisos financieros correspondientes. El rol despachador no puede crear facturas.",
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
                        403: { description: "Requiere permiso crear_factura; denegado para despachador." }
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
                        200: { description: "Factura encontrada; despachador recibe solo información operativa." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "No autorizada o factura cancelada para un usuario no administrador." },
                        404: { description: "No encontrada." }
                    }
                },
                delete: {
                    tags: ["Invoices"],
                    summary: "Cancelar factura",
                    description: "Cancelación administrativa/financiera. El rol despachador no puede cancelar ni eliminar facturas.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Factura cancelada." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso cancelar_factura; denegado para despachador." },
                        404: { description: "Factura no encontrada." }
                    }
                }
            },
            "/invoices/{id}/delivery-evidence": {
                post: {
                    tags: ["Invoices"],
                    summary: "Guardar fotografía de evidencia de entrega",
                    description: "Guarda o reemplaza la foto de entrega de una factura. Acepta JPEG, PNG o WebP mediante multipart/form-data; el servidor almacena el archivo sin procesarlo. El despachador requiere cerrar_entrega_factura; otros usuarios requieren permisos operativos o actualizar_factura.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "id", in: "path", required: true, description: "ID de factura.", schema: { type: "integer", minimum: 1 } },
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    requestBody: {
                        required: true,
                        content: {
                            "multipart/form-data": {
                                schema: { type: "object", required: ["image"], properties: { image: { type: "string", format: "binary", description: "Imagen JPEG, PNG o WebP, hasta 8 MB." } } }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Fotografía almacenada y factura operativa devuelta.", content: { "application/json": { example: { message: "Foto de entrega guardada.", invoice: { id: 51, invoiceNumber: "001-001-000051", deliveryStatus: "pending", hasDeliveryEvidence: true, items: [{ productId: 24, quantity: 2 }] } } } } },
                        400: { description: "Archivo ausente, tipo inválido o factura no apta." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Sin permiso cerrar_entrega_factura o permiso operativo requerido." },
                        404: { description: "Factura no encontrada." },
                        413: { description: "La imagen supera el límite de 8 MB." },
                        500: { description: "Error al almacenar la imagen." }
                    }
                },
                get: {
                    tags: ["Invoices"],
                    summary: "Consultar fotografía de evidencia",
                    description: "Devuelve los bytes de la fotografía de entrega guardada. Requiere el mismo permiso operativo que el endpoint de carga.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } },
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    responses: {
                        200: {
                            description: "Imagen de entrega.",
                            content: {
                                "image/jpeg": { schema: { type: "string", format: "binary" } },
                                "image/png": { schema: { type: "string", format: "binary" } },
                                "image/webp": { schema: { type: "string", format: "binary" } }
                            }
                        },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Permiso operativo requerido." },
                        404: { description: "No existe una foto de entrega." }
                    }
                }
            },
            "/invoices/{id}/delivery-status": {
                patch: {
                    tags: ["Invoices"],
                    summary: "Cerrar entrega de factura",
                    description: "Marca la entrega como completada solamente si ya se guardó evidencia fotográfica. No cambia el estado tributario ni registra cobros. El despachador requiere cerrar_entrega_factura.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } },
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    responses: {
                        200: { description: "Entrega marcada como entregada; devuelve una proyección operativa.", content: { "application/json": { example: { message: "Entrega cerrada con evidencia fotográfica.", invoice: { id: 51, invoiceNumber: "001-001-000051", status: "pending", deliveryStatus: "delivered", hasDeliveryEvidence: true, items: [{ productId: 24, quantity: 2 }] } } } } },
                        400: { description: "Falta la evidencia o la factura no permite cerrar entrega." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Permiso cerrar_entrega_factura u otro permiso operativo requerido." },
                        404: { description: "Factura no encontrada." }
                    }
                }
            },
            "/invoices/{id}/status": {
                patch: {
                    tags: ["Invoices"],
                    summary: "Actualizar estado de factura",
                    description: "Actualiza estado y datos de pago. El despachador solo puede cambiar el estado a paid, y requiere registrar_pago_factura y ver_totales; no puede cancelar ni realizar otras modificaciones administrativas.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } },
                        { name: "Authorization", in: "header", required: true, description: "Token JWT.", schema: { type: "string", example: "Bearer <token>" } }
                    ],
                    requestBody: {
                        required: true,
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/InvoiceStatusRequest" }
                            }
                        }
                    },
                    responses: {
                        200: { description: "Estado actualizado.", content: { "application/json": { example: { message: "Estado de la factura actualizado correctamente", invoice: { id: 51, invoiceNumber: "001-001-000051", status: "paid", total: 250.5, paymentMethod: "cash", deliveryStatus: "pending" } } } } },
                        400: { description: "Estado o datos de cobro inválidos." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere actualizar_factura o los permisos registrar_pago_factura y ver_totales; el despachador no puede cambiar otros estados." }
                    }
                }
            },
            "/invoices/{id}/send-email": {
                post: {
                    tags: ["Invoices"],
                    summary: "Enviar nota de venta por correo",
                    description: "Envía al correo del cliente una nota de venta con formato inspirado en el SRI, sin validación electrónica. Acción denegada para despachador.",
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
                        403: { description: "Requiere permiso actualizar_factura; denegado para despachador." }
                    }
                }
            },
            "/invoices/{id}/cancel": {
                post: {
                    tags: ["Invoices"],
                    summary: "Cancelar factura",
                    description: "Cancela una factura activa. Acción financiera denegada para despachador.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
                    responses: {
                        200: { description: "Factura cancelada." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso cancelar_factura; denegado para despachador." },
                        404: { description: "Factura no encontrada." }
                    }
                }
            },
            "/invoices/{id}/create-ar": {
                post: {
                    tags: ["Invoices"],
                    summary: "Crear cuenta por cobrar desde factura",
                    description: "Crea la cuenta por cobrar asociada a una factura. Acción financiera denegada para despachador.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Cuenta por cobrar creada.", content: { "application/json": { example: { message: "Cuenta por cobrar creada exitosamente", accountsReceivable: { id: 8, invoiceId: 51, customerId: 12, amount: 25.5 } } } } },
                        400: { description: "La factura no permite crear una cuenta por cobrar." },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Requiere permiso actualizar_factura; denegado para despachador." }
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
                    description: "Endpoint financiero disponible para usuarios autorizados; el rol despachador recibe 403.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: "status", in: "query", schema: { type: "string" } },
                        { name: "customerId", in: "query", schema: { type: "integer", minimum: 1 } }
                    ],
                    responses: {
                        200: { description: "Cuentas por cobrar encontradas.", content: { "application/json": { example: { accounts: [{ id: 8, invoiceId: 51, customerId: 12, amount: 25.5, pendingAmount: 25.5, status: "pending" }] } } } },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Sin permiso financiero o rol despachador." }
                    }
                }
            },
            "/accounts-receivable/{id}": {
                get: {
                    tags: ["Invoices"],
                    summary: "Consultar cuenta por cobrar",
                    description: "Devuelve el detalle financiero de una cuenta. Prohibido para despachador.",
                    security: [{ bearerAuth: [] }],
                    parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
                    responses: {
                        200: { description: "Cuenta encontrada.", content: { "application/json": { example: { account: { id: 8, invoiceId: 51, customerId: 12, amount: 25.5, pendingAmount: 25.5, status: "pending" } } } } },
                        401: { description: "Autenticación requerida." },
                        403: { description: "Sin permiso financiero o rol despachador." },
                        404: { description: "Cuenta no encontrada." }
                    }
                }
            },
            "/accounts-receivable/{id}/pay": {
                post: {
                    tags: ["Invoices"],
                    summary: "Registrar pago de cuenta por cobrar",
                    description: "Registra un pago y actualiza el saldo dentro de los permisos financieros. Prohibido para despachador.",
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
                        403: { description: "Sin permiso financiero o rol despachador." },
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
