import ExcelJS, {
  type Alignment,
  type Borders,
  type CellValue,
  type FillPattern,
  type Row,
  type Worksheet,
} from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatRupiah, formatTanggalWIB } from '@/lib/formatters';

export interface ReportKpiSummary {
  okupansiPersen: number;
  totalTerisi: number;
  totalKapasitas: number;
  totalTransaksi: number;
  transaksiSelesai: number;
  transaksiAnomali: number;
  totalPendapatan: number;
  pendapatanQris: number;
  pendapatanTunai: number;
  transaksiGratisEcoPoint: number;
  totalPelanggaran: number;
  sanksiAktif: number;
}

export interface ReportAreaSummary {
  nama: string;
  jenis: string;
  slotTerisi: number;
  kapasitas: number;
  okupansiPersen: number;
  tarifFlat: number;
  status: string;
}

export interface ReportTransactionRow {
  kodeTiket: string;
  platMasuk: string;
  platKeluar: string;
  area: string;
  waktuMasuk: string;
  waktuKeluar: string;
  tarif: number;
  poinDigunakan: number;
  poinDidapat: number;
  status: string;
}

export interface ReportViolationRow {
  waktu: string;
  platNomor: string;
  jenis: string;
  lokasi: string;
  poin: number;
  petugas: string;
  keterangan: string;
}

export interface ExecutiveReportPayload {
  periodLabel: string;
  periodSlug: string;
  generatedAt: Date;
  kpi: ReportKpiSummary;
  areas: ReportAreaSummary[];
  transactions: ReportTransactionRow[];
  violations: ReportViolationRow[];
}

type JsPdfWithLastTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

type ColumnFormatKind = 'text' | 'center' | 'integer' | 'rupiah';

interface DataRowOptions {
  bold?: boolean;
  cellFormats?: Partial<Record<number, ColumnFormatKind>>;
}

const DEEP_NAVY = 'FF0F294A';
const SUBTITLE_BG = 'FFEFF4FA';
const ZEBRA_BG = 'FFF6F8FB';
const WHITE = 'FFFFFFFF';
const TEXT_DARK = 'FF0F172A';
const BORDER_GRAY = 'FFD1D5DB';

const RUPIAH_NUM_FMT = '"Rp"#,##0';
const INT_NUM_FMT = '#,##0';

const THIN_BORDER: Partial<Borders> = {
  top: { style: 'thin', color: { argb: BORDER_GRAY } },
  left: { style: 'thin', color: { argb: BORDER_GRAY } },
  bottom: { style: 'thin', color: { argb: BORDER_GRAY } },
  right: { style: 'thin', color: { argb: BORDER_GRAY } },
};

const SOLID_NAVY_FILL: FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: DEEP_NAVY },
};

const SOLID_SUBTITLE_FILL: FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: SUBTITLE_BG },
};

const SOLID_ZEBRA_FILL: FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: ZEBRA_BG },
};

const SOLID_WHITE_FILL: FillPattern = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: WHITE },
};

function getNextTableY(doc: jsPDF, fallbackY: number): number {
  const lastY = (doc as JsPdfWithLastTable).lastAutoTable?.finalY;
  return typeof lastY === 'number' ? lastY + 8 : fallbackY;
}

function buildFileSlug(periodSlug: string, generatedAt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${generatedAt.getFullYear()}${pad(generatedAt.getMonth() + 1)}${pad(generatedAt.getDate())}-${pad(generatedAt.getHours())}${pad(generatedAt.getMinutes())}`;
  return `SIPARKIR-Laporan-${periodSlug}-${stamp}`;
}

function toColumnLetter(colNumber: number): string {
  let num = colNumber;
  let result = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    num = Math.floor((num - 1) / 26);
  }
  return result;
}

function addLetterhead(
  sheet: Worksheet,
  colCount: number,
  payload: ExecutiveReportPayload,
): void {
  const lastCol = toColumnLetter(colCount);

  const titleRow = sheet.getRow(1);
  titleRow.height = 28;
  titleRow.getCell(1).value =
    'LAPORAN PENGELOLAAN PARKIR KAMPUS — SIPARKIR UNIVERSITAS ESA UNGGUL';
  sheet.mergeCells(`A1:${lastCol}1`);
  for (let col = 1; col <= colCount; col += 1) {
    const cell = titleRow.getCell(col);
    cell.fill = SOLID_NAVY_FILL;
    cell.font = {
      name: 'Calibri',
      size: 13,
      bold: true,
      color: { argb: WHITE },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  }

  const subtitleRow = sheet.getRow(2);
  subtitleRow.height = 20;
  subtitleRow.getCell(1).value = `Periode: ${payload.periodLabel}  |  Waktu Cetak: ${formatTanggalWIB(payload.generatedAt, { includeSeconds: true })}`;
  sheet.mergeCells(`A2:${lastCol}2`);
  for (let col = 1; col <= colCount; col += 1) {
    const cell = subtitleRow.getCell(col);
    cell.fill = SOLID_SUBTITLE_FILL;
    cell.font = {
      name: 'Calibri',
      size: 10,
      italic: true,
      color: { argb: DEEP_NAVY },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      bottom: { style: 'medium', color: { argb: DEEP_NAVY } },
    };
  }

  const spacerRow = sheet.getRow(3);
  spacerRow.height = 8;
}

function styleHeaderRow(row: Row, colCount: number): void {
  row.height = 24;
  for (let col = 1; col <= colCount; col += 1) {
    const cell = row.getCell(col);
    cell.fill = SOLID_NAVY_FILL;
    cell.font = {
      name: 'Calibri',
      size: 10.5,
      bold: true,
      color: { argb: WHITE },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  }
}

function getAlignmentForFormat(format: ColumnFormatKind): Partial<Alignment> {
  if (format === 'rupiah' || format === 'integer') {
    return { horizontal: 'right', vertical: 'middle' };
  }
  if (format === 'center') {
    return { horizontal: 'center', vertical: 'middle' };
  }
  return { horizontal: 'left', vertical: 'middle', wrapText: true };
}

function styleDataRow(
  row: Row,
  colCount: number,
  dataIndex: number,
  colFormats: ColumnFormatKind[],
  options?: DataRowOptions,
): void {
  row.height = 20;
  const fill = dataIndex % 2 === 1 ? SOLID_ZEBRA_FILL : SOLID_WHITE_FILL;

  for (let col = 1; col <= colCount; col += 1) {
    const cell = row.getCell(col);
    const format = options?.cellFormats?.[col] ?? colFormats[col - 1] ?? 'text';

    cell.fill = fill;
    cell.border = THIN_BORDER;
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: options?.bold ?? false,
      color: { argb: TEXT_DARK },
    };
    cell.alignment = getAlignmentForFormat(format);

    if (format === 'rupiah') {
      cell.numFmt = RUPIAH_NUM_FMT;
    } else if (format === 'integer') {
      cell.numFmt = INT_NUM_FMT;
    }
  }
}

function measureCellDisplayLength(value: CellValue, numFmt?: string): number {
  if (value === null || value === undefined) return 0;

  if (typeof value === 'number') {
    if (numFmt && numFmt.includes('Rp')) {
      return formatRupiah(value).length;
    }
    return new Intl.NumberFormat('id-ID').format(value).length;
  }

  if (typeof value === 'string') {
    return value
      .split('\n')
      .reduce((longest, line) => Math.max(longest, line.length), 0);
  }

  if (value instanceof Date) {
    return formatTanggalWIB(value, { includeSeconds: true }).length;
  }

  return String(value).length;
}

function autoFitColumns(
  sheet: Worksheet,
  colCount: number,
  headerStartRow = 4,
  minTotalWidth = 74,
): void {
  const widths: number[] = Array.from({ length: colCount }, () => 12);

  for (let col = 1; col <= colCount; col += 1) {
    let maxLen = 0;

    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber < headerStartRow) return;
      const cell = row.getCell(col);
      if (cell.isMerged && cell.master !== cell) return;
      const len = measureCellDisplayLength(cell.value, cell.numFmt);
      if (len > maxLen) {
        maxLen = len;
      }
    });

    if (maxLen > 70) {
      widths[col - 1] = 75;
    } else {
      widths[col - 1] = Math.max(maxLen + 5, 12);
    }
  }

  const totalWidth = widths.reduce((sum, w) => sum + w, 0);
  if (totalWidth < minTotalWidth && colCount > 0) {
    const extraPerCol = Math.ceil((minTotalWidth - totalWidth) / colCount);
    for (let i = 0; i < widths.length; i += 1) {
      widths[i] += extraPerCol;
    }
  }

  for (let col = 1; col <= colCount; col += 1) {
    sheet.getColumn(col).width = widths[col - 1];
  }
}

export function exportReportToPdf(payload: ExecutiveReportPayload): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  // Kop Resmi Universitas Esa Unggul
  doc.setFillColor(15, 41, 74);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('SIPARKIR - SISTEM PENGELOLAAN PARKIR KAMPUS', 14, 11);
  doc.setFontSize(10);
  doc.text(
    'Universitas Esa Unggul, Kampus Kebon Jeruk, Jakarta Barat',
    14,
    18,
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`Periode Laporan: ${payload.periodLabel}`, 14, 34);
  doc.text(
    `Dicetak pada: ${formatTanggalWIB(payload.generatedAt, { includeSeconds: true })}`,
    190,
    34,
  );

  // Tabel 1: Ringkasan KPI & Pendapatan
  autoTable(doc, {
    startY: 39,
    head: [['Indikator Utama', 'Nilai', 'Rincian Pendapatan & Kepatuhan', 'Nilai']],
    body: [
      [
        'Okupansi Saat Ini',
        `${payload.kpi.okupansiPersen}% (${payload.kpi.totalTerisi}/${payload.kpi.totalKapasitas} slot)`,
        'Pendapatan QRIS Sandbox',
        formatRupiah(payload.kpi.pendapatanQris),
      ],
      [
        'Total Transaksi (Periode)',
        `${payload.kpi.totalTransaksi} (${payload.kpi.transaksiSelesai} selesai)`,
        'Pendapatan Tunai',
        formatRupiah(payload.kpi.pendapatanTunai),
      ],
      [
        'Total Pendapatan (Periode)',
        formatRupiah(payload.kpi.totalPendapatan),
        'Parkir Gratis Eco-Point',
        `${payload.kpi.transaksiGratisEcoPoint} transaksi`,
      ],
      [
        'Anomali Anti-Ghost',
        `${payload.kpi.transaksiAnomali} transaksi`,
        'Pelanggaran / Sanksi Aktif',
        `${payload.kpi.totalPelanggaran} pelanggaran / ${payload.kpi.sanksiAktif} sanksi`,
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 41, 74], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 8.5 },
  });

  // Tabel 2: Daftar Transaksi
  const txStartY = getNextTableY(doc, 76);
  doc.setFontSize(11);
  doc.setTextColor(15, 41, 74);
  doc.text(
    `Data Transaksi Parkir (${payload.transactions.length} baris)`,
    14,
    txStartY,
  );

  autoTable(doc, {
    startY: txStartY + 3,
    head: [
      [
        'Kode Tiket',
        'Plat Masuk',
        'Plat Keluar',
        'Area Parkir',
        'Masuk (WIB)',
        'Keluar (WIB)',
        'Tarif / Poin',
        'Status',
      ],
    ],
    body:
      payload.transactions.length > 0
        ? payload.transactions.map((t) => [
            t.kodeTiket,
            t.platMasuk,
            t.platKeluar,
            t.area,
            t.waktuMasuk,
            t.waktuKeluar,
            t.poinDigunakan > 0
              ? `Rp0 (-${t.poinDigunakan} pt)`
              : t.poinDidapat > 0
                ? `${formatRupiah(t.tarif)} (+${t.poinDidapat} pt)`
                : formatRupiah(t.tarif),
            t.status,
          ])
        : [['-', '-', '-', 'Tidak ada data transaksi pada periode ini', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [29, 99, 220], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
  });

  // Tabel 3: Daftar Pelanggaran (jika ada)
  if (payload.violations.length > 0) {
    const violStartY = getNextTableY(doc, 130);
    doc.setFontSize(11);
    doc.setTextColor(15, 41, 74);
    doc.text(
      `Data Pelanggaran (${payload.violations.length} baris)`,
      14,
      violStartY,
    );

    autoTable(doc, {
      startY: violStartY + 3,
      head: [['Waktu', 'Plat', 'Jenis Pelanggaran', 'Lokasi', 'Poin', 'Petugas']],
      body: payload.violations.map((v) => [
        v.waktu,
        v.platNomor,
        v.jenis,
        v.lokasi,
        String(v.poin),
        v.petugas,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [220, 38, 38], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
    });
  }

  doc.save(`${buildFileSlug(payload.periodSlug, payload.generatedAt)}.pdf`);
}

export async function exportReportToExcel(
  payload: ExecutiveReportPayload,
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SIPARKIR Universitas Esa Unggul';
  workbook.created = payload.generatedAt;

  // =========================================================================
  // Sheet 1: Ringkasan (4 Kolom: A-D)
  // =========================================================================
  const wsSummary = workbook.addWorksheet('Ringkasan');
  addLetterhead(wsSummary, 4, payload);

  const summaryHeaderRow = wsSummary.getRow(4);
  summaryHeaderRow.values = ['Kategori', 'Indikator', 'Keterangan', 'Nilai / Nominal'];
  styleHeaderRow(summaryHeaderRow, 4);

  const summaryEntries: Array<{
    values: [string, string, string, string | number];
    options?: DataRowOptions;
  }> = [
    {
      values: [
        'Identitas',
        'Institusi',
        'SIPARKIR Universitas Esa Unggul (Kebon Jeruk)',
        payload.periodLabel,
      ],
    },
    {
      values: [
        'Identitas',
        'Waktu Cetak',
        'Zona Waktu Indonesia Barat (WIB)',
        formatTanggalWIB(payload.generatedAt, { includeSeconds: true }),
      ],
    },
    {
      values: [
        'Okupansi',
        'Okupansi Saat Ini',
        'Slot Terisi / Total Kapasitas Kampus',
        `${payload.kpi.okupansiPersen}% (${payload.kpi.totalTerisi}/${payload.kpi.totalKapasitas} slot)`,
      ],
    },
    {
      values: [
        'Operasional',
        'Total Transaksi',
        'Selesai / Anomali Anti-Ghost Ticket',
        `${payload.kpi.totalTransaksi} (${payload.kpi.transaksiSelesai} selesai, ${payload.kpi.transaksiAnomali} anomali)`,
      ],
    },
    {
      values: [
        'Keuangan',
        'Pendapatan Total',
        'Akumulasi Pembayaran Lunas',
        payload.kpi.totalPendapatan,
      ],
      options: { bold: true, cellFormats: { 4: 'rupiah' } },
    },
    {
      values: [
        'Keuangan',
        'Pendapatan QRIS Sandbox',
        'Pembayaran Non-Tunai QRIS',
        payload.kpi.pendapatanQris,
      ],
      options: { cellFormats: { 4: 'rupiah' } },
    },
    {
      values: [
        'Keuangan',
        'Pendapatan Tunai',
        'Konfirmasi Tunai di Pos Petugas',
        payload.kpi.pendapatanTunai,
      ],
      options: { cellFormats: { 4: 'rupiah' } },
    },
    {
      values: [
        'Eco-Point',
        'Parkir Gratis Eco-Point',
        'Transaksi Penukaran Poin (Tarif Rp0)',
        `${payload.kpi.transaksiGratisEcoPoint} transaksi`,
      ],
    },
    {
      values: [
        'Kepatuhan',
        'Pelanggaran & Sanksi',
        'Total Pelanggaran / Sanksi Aktif',
        `${payload.kpi.totalPelanggaran} pelanggaran / ${payload.kpi.sanksiAktif} sanksi aktif`,
      ],
    },
  ];

  const summaryBaseFormats: ColumnFormatKind[] = ['text', 'text', 'text', 'text'];
  summaryEntries.forEach((entry, idx) => {
    const row = wsSummary.getRow(5 + idx);
    row.values = entry.values;
    styleDataRow(row, 4, idx, summaryBaseFormats, entry.options);
  });

  // Spacer sebelum sub-tabel area parkir (baris 14)
  wsSummary.getRow(14).height = 10;

  // Sub-tabel Area Parkir (baris 15+)
  const areaHeaderRow = wsSummary.getRow(15);
  areaHeaderRow.values = [
    'Area Parkir',
    'Jenis & Status',
    'Okupansi (Terisi / Kapasitas)',
    'Tarif Flat (Rp)',
  ];
  styleHeaderRow(areaHeaderRow, 4);

  const areaColFormats: ColumnFormatKind[] = ['text', 'text', 'center', 'rupiah'];
  if (payload.areas.length > 0) {
    payload.areas.forEach((area, idx) => {
      const row = wsSummary.getRow(16 + idx);
      row.values = [
        area.nama,
        `${area.jenis} (${area.status})`,
        `${area.slotTerisi}/${area.kapasitas} (${area.okupansiPersen}%)`,
        area.tarifFlat,
      ];
      styleDataRow(row, 4, idx, areaColFormats);
    });
  } else {
    const emptyAreaRow = wsSummary.getRow(16);
    emptyAreaRow.values = ['-', 'Belum ada area parkir terdaftar', '0/0 (0%)', 0];
    styleDataRow(emptyAreaRow, 4, 0, areaColFormats);
  }

  wsSummary.views = [{ state: 'frozen', ySplit: 4 }];
  autoFitColumns(wsSummary, 4, 4);

  // =========================================================================
  // Sheet 2: Transaksi (10 Kolom: A-J)
  // =========================================================================
  const wsTransactions = workbook.addWorksheet('Transaksi');
  addLetterhead(wsTransactions, 10, payload);

  const txHeaderRow = wsTransactions.getRow(4);
  txHeaderRow.values = [
    'Kode Tiket',
    'Plat Masuk',
    'Plat Keluar',
    'Area Parkir',
    'Waktu Masuk (WIB)',
    'Waktu Keluar (WIB)',
    'Tarif (Rp)',
    'Poin Digunakan',
    'Poin Didapat',
    'Status',
  ];
  styleHeaderRow(txHeaderRow, 10);

  const txColFormats: ColumnFormatKind[] = [
    'center',
    'center',
    'center',
    'text',
    'text',
    'text',
    'rupiah',
    'integer',
    'integer',
    'center',
  ];

  const txRows =
    payload.transactions.length > 0
      ? payload.transactions.map((t) => [
          t.kodeTiket,
          t.platMasuk,
          t.platKeluar,
          t.area,
          t.waktuMasuk,
          t.waktuKeluar,
          t.tarif,
          t.poinDigunakan,
          t.poinDidapat,
          t.status,
        ])
      : [
          [
            '-',
            '-',
            '-',
            'Tidak ada data transaksi pada periode ini',
            '-',
            '-',
            0,
            0,
            0,
            '-',
          ],
        ];

  txRows.forEach((values, idx) => {
    const row = wsTransactions.getRow(5 + idx);
    row.values = values;
    styleDataRow(row, 10, idx, txColFormats);
  });

  wsTransactions.views = [{ state: 'frozen', ySplit: 4 }];
  autoFitColumns(wsTransactions, 10, 4);

  // =========================================================================
  // Sheet 3: Pelanggaran (7 Kolom: A-G)
  // =========================================================================
  const wsViolations = workbook.addWorksheet('Pelanggaran');
  addLetterhead(wsViolations, 7, payload);

  const violHeaderRow = wsViolations.getRow(4);
  violHeaderRow.values = [
    'Waktu (WIB)',
    'Plat Nomor',
    'Jenis Pelanggaran',
    'Lokasi',
    'Poin Pelanggaran',
    'Petugas Pencatat',
    'Keterangan',
  ];
  styleHeaderRow(violHeaderRow, 7);

  const violColFormats: ColumnFormatKind[] = [
    'text',
    'center',
    'text',
    'text',
    'integer',
    'text',
    'text',
  ];

  const violationRows =
    payload.violations.length > 0
      ? payload.violations.map((v) => [
          v.waktu,
          v.platNomor,
          v.jenis,
          v.lokasi,
          v.poin,
          v.petugas,
          v.keterangan,
        ])
      : [
          [
            '-',
            '-',
            'Tidak ada pelanggaran pada periode ini',
            '-',
            0,
            '-',
            '-',
          ],
        ];

  violationRows.forEach((values, idx) => {
    const row = wsViolations.getRow(5 + idx);
    row.values = values;
    styleDataRow(row, 7, idx, violColFormats);
  });

  wsViolations.views = [{ state: 'frozen', ySplit: 4 }];
  autoFitColumns(wsViolations, 7, 4);

  // Unduh sebagai file .xlsx di browser
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${buildFileSlug(payload.periodSlug, payload.generatedAt)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
