const { DataTypes } = require('sequelize');

/**
 * Añade fecha comprometida, relación visita-orden y prefacturas no tributarias.
 * Las comprobaciones permiten ejecutar el cambio de forma segura en cada inicio
 * de producción sin sobrescribir datos existentes.
 *
 * @param {import('sequelize').Sequelize} db Conexión activa de Sequelize.
 */
module.exports = async db => {
  const queryInterface = db.getQueryInterface();
  await db.transaction(async transaction => {
    const orderColumns = await queryInterface.describeTable('orders', { transaction });
    if (!orderColumns.deliveryDate) {
      await queryInterface.addColumn('orders', 'deliveryDate', {
        type: DataTypes.DATEONLY,
        allowNull: true,
      }, { transaction });
    }
    if (!orderColumns.visitId) {
      await queryInterface.addColumn('orders', 'visitId', {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'visits', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      }, { transaction });
    }

    const tables = await queryInterface.showAllTables({ transaction });
    if (!tables.some(table => String(table).toLowerCase() === 'proformas')) {
      await queryInterface.createTable('proformas', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        proformaNumber: { type: DataTypes.STRING(40), allowNull: false, unique: true },
        orderId: {
          type: DataTypes.INTEGER,
          allowNull: false,
          unique: true,
          references: { model: 'orders', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        },
        visitId: {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'visits', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        },
        createdBy: {
          type: DataTypes.INTEGER,
          allowNull: false,
          references: { model: 'users', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        },
        status: {
          type: DataTypes.ENUM('pending', 'cancelled'),
          allowNull: false,
          defaultValue: 'pending',
        },
        total: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
        customerSnapshot: { type: DataTypes.JSONB, allowNull: false },
        itemsSnapshot: { type: DataTypes.JSONB, allowNull: false },
        createdAt: { type: DataTypes.DATE, allowNull: false },
        updatedAt: { type: DataTypes.DATE, allowNull: false },
      }, { transaction });
    }

    const refreshedTables = await queryInterface.showAllTables({ transaction });
    if (refreshedTables.some(table => String(table).toLowerCase() === 'proformas')) {
      const proformaColumns = await queryInterface.describeTable('proformas', { transaction });
      if (proformaColumns.visitId && proformaColumns.visitId.allowNull === false) {
        await queryInterface.changeColumn('proformas', 'visitId', {
          type: DataTypes.INTEGER,
          allowNull: true,
          references: { model: 'visits', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        }, { transaction });
      }
    }
  });
};
