const { QueryTypes } = require('sequelize');

/**
 * Renames the persisted warehouse role value so existing users become
 * dispatchers while the retired `bodega` role is removed from the database enum.
 *
 * @param {import('sequelize').Sequelize} db Database connection.
 * @returns {Promise<void>}
 */
module.exports = async db => {
  const enumValues = await db.query(`
    SELECT e.enumlabel
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typname = 'enum_users_role'
  `, { type: QueryTypes.SELECT });
  const labels = new Set(enumValues.map(row => row.enumlabel));

  if (labels.has('bodega') && !labels.has('despachador')) {
    await db.query(`ALTER TYPE "enum_users_role" RENAME VALUE 'bodega' TO 'despachador'`);
  }
};
