import * as XLSX from 'xlsx';

export type CustomerSpreadsheetRow = {
  fields: Record<string, string>;
  file: string;
  row: number;
};

/**
 * Reads customer rows from every worksheet in an XLS/XLSX file.
 *
 * Cell formatting is retained as text so identifiers such as RUC values are
 * not converted into numbers before they reach the import mapping.
 *
 * @param data Spreadsheet bytes selected by the user.
 * @param fileName Original file name used for row-level error reporting.
 * @returns Non-empty data rows with their source worksheet and spreadsheet row.
 */
export const parseCustomerSpreadsheet = (data: ArrayBuffer, fileName: string): CustomerSpreadsheetRow[] => {
  const workbook = XLSX.read(data, { type: 'array' });
  const rows: CustomerSpreadsheetRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false,
    });
    if (sheetRows.length < 2) continue;

    const headers = sheetRows[0].map(value => String(value ?? '').trim());
    sheetRows.slice(1).forEach((cells, rowIndex) => {
      const fields: Record<string, string> = {};
      headers.forEach((header, columnIndex) => {
        if (!header) return;
        const cellValue = cells[columnIndex];
        if (cellValue !== null && cellValue !== undefined) {
          fields[header] = String(cellValue).trim();
        }
      });
      if (Object.values(fields).some(value => value !== '')) {
        rows.push({
          fields,
          file: `${fileName} · ${sheetName}`,
          row: rowIndex + 2,
        });
      }
    });
  }

  return rows;
};
