const { DataTypes } = require('sequelize');

/**
 * Adds the marker used to distinguish direct pending-delivery invoices from
 * normal dispatch invoices, allowing quantities to remain reserved until proof
 * of delivery is confirmed.
 *
 * @param {import('sequelize').Sequelize} db Active database connection.
 */
module.exports = async db => {
  const queryInterface = db.getQueryInterface();
  await db.transaction(async transaction => {
    const columns = await queryInterface.describeTable('invoices', { transaction });
    if (!columns.pendingOrderDelivery) {
      await queryInterface.addColumn('invoices', 'pendingOrderDelivery', {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      }, { transaction });
    }
  });
};
