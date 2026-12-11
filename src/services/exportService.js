import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

/**
 * Generates and downloads a formatted PDF report using jsPDF + jspdf-autotable.
 * Note: jsPDF built-in Helvetica handles Latin/ASCII cleanly; transliterated or English labels
 * alongside numbers ensure zero garbled font glyphs in exported PDFs.
 */
export function exportReportToPDF({
  title,
  subtitle = '',
  farmProfile = {},
  summaryRows = [],
  columns = [],
  rows = [],
  filename = 'dairy-report.pdf'
}) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 72, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(String(farmProfile?.farmName || 'SHIVAJI MILK CENTER'), 36, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${farmProfile?.ownerName || 'SATISH PATIDAR'}  |  Generated: ${new Date().toLocaleString('en-IN')}`,
    36,
    48
  );

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(String(title || 'Dairy AI Report'), 36, 98);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(String(subtitle), 36, 114);
  }

  let currentY = subtitle ? 130 : 116;

  if (Array.isArray(summaryRows) && summaryRows.length > 0) {
    autoTable(doc, {
      startY: currentY,
      head: [['Metric', 'Value']],
      body: summaryRows.map((r) => [String(r.label), String(r.value)]),
      theme: 'grid',
      headStyles: { fillColor: [6, 95, 70], textColor: 255, fontStyle: 'bold', fontSize: 9 },
      bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
      margin: { left: 36, right: 36 }
    });
    currentY = (doc.lastAutoTable?.finalY || currentY) + 18;
  }

  if (Array.isArray(columns) && columns.length > 0) {
    autoTable(doc, {
      startY: currentY,
      head: [columns.map((c) => String(c.header))],
      body: rows.map((row) => columns.map((c) => String(row[c.key] ?? ''))),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', fontSize: 8.5 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      margin: { left: 36, right: 36 }
    });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

/**
 * Generates and downloads a multi-sheet Excel (.xlsx) workbook using SheetJS (xlsx).
 */
export function exportReportToExcel({
  sheetName = 'Report',
  summaryRows = [],
  columns = [],
  rows = [],
  filename = 'dairy-report.xlsx'
}) {
  const wb = XLSX.utils.book_new();

  if (Array.isArray(rows) && columns.length > 0) {
    const formattedRows = rows.map((r) => {
      const obj = {};
      columns.forEach((c) => {
        obj[c.header] = r[c.key] ?? '';
      });
      return obj;
    });
    const dataSheet = XLSX.utils.json_to_sheet(formattedRows);
    XLSX.utils.book_append_sheet(wb, dataSheet, String(sheetName).slice(0, 31));
  }

  if (Array.isArray(summaryRows) && summaryRows.length > 0) {
    const summarySheet = XLSX.utils.json_to_sheet(
      summaryRows.map((s) => ({ Metric: s.label, Value: s.value }))
    );
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');
  }

  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
