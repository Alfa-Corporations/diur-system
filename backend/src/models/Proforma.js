const { DataTypes } = require('sequelize');
const db = require('../utils/database');

/**
 * Snapshot no tributario de una orden comercial para compartir con el cliente.
 * La orden es la fuente operativa; los snapshots conservan precios y datos
 * mostrados al momento de generar la prefactura.
 */
const Proforma = db.define('Proforma', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false,
  },
  proformaNumber: {
    type: DataTypes.STRING(40),
    allowNull: false,
    unique: true,
  },
  orderId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    unique: true,
    references: { model: 'orders', key: 'id' },
  },
  visitId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'visits', key: 'id' },
  },
  createdBy: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' },
  },
  status: {
    type: DataTypes.ENUM('pending', 'cancelled'),
    allowNull: false,
    defaultValue: 'pending',
  },
  total: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
  },
  customerSnapshot: {
    type: DataTypes.JSONB,
    allowNull: false,
  },
  itemsSnapshot: {
    type: DataTypes.JSONB,
    allowNull: false,
  },
}, {
  timestamps: true,
  tableName: 'proformas',
});

module.exports = Proforma;
