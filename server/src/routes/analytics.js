import { Router } from 'express';
import ExcelJS from 'exceljs';
import { requireRole } from '../auth.js';
import { queryNames, runQuery } from '../queries.js';

export default (db) => {
  const router = Router();
  router.get('/', requireRole('analyst', 'admin'), async (_req, res) => {
    const out = {};
    for (const name of queryNames) out[name.slice(3)] = await runQuery(db, name);
    res.json(out);
  });
  // The same results as an Excel workbook, one sheet per question.
  router.get('/report.xlsx', requireRole('analyst', 'admin'), async (_req, res) => {
    const book = new ExcelJS.Workbook();
    for (const name of queryNames) {
      const rows = await runQuery(db, name);
      const sheet = book.addWorksheet(name.slice(3).replaceAll('_', ' '), { views: [{ state: 'frozen', ySplit: 1 }] });
      sheet.columns = Object.keys(rows[0]).map((key) => ({
        key, header: key.replaceAll('_', ' '), width: Math.max(12, ...rows.map((r) => String(r[key] ?? '').length + 2), key.length + 3),
        style: { numFmt: key.endsWith('_usd') || key === 'usd_per_hour' ? '$#,##0.00' : key.endsWith('_pct') ? '0.0"%"' : 'General' },
      }));
      sheet.addRows(rows);
      sheet.getRow(1).font = { bold: true };
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
    }
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment('tutor-scheduler-report.xlsx');
    res.send(Buffer.from(await book.xlsx.writeBuffer()));
  });

  return router;
};
