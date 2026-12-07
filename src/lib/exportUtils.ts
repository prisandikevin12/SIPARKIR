import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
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

function getNextTableY(doc: jsPDF, fallbackY: number): number {
  const lastY = (doc as JsPdfWithLastTable).lastAutoTable?.finalY;
  return typeof lastY === 'number' ? lastY + 8 : fallbackY;
}

function buildFileSlug(periodSlug: string, generatedAt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${generatedAt.getFullYear()}${pad(generatedAt.getMonth() + 1)}${pad(generatedAt.getDate())}-${pad(generatedAt.getHours())}${pad(generatedAt.getMinutes())}`;
  return `SIPARKIR-Laporan-${periodSlug}-${stamp}`;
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

export function exportReportToExcel(payload: ExecutiveReportPayload): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan
  const summaryRows = [
    {
      Bagian: 'Identitas Laporan',
      Keterangan: 'SIPARKIR Universitas Esa Unggul (Kebon Jeruk)',
      Nilai: payload.periodLabel,
    },
    {
      Bagian: 'Waktu Cetak',
      Keterangan: 'Zona Waktu WIB',
      Nilai: formatTanggalWIB(payload.generatedAt, { includeSeconds: true }),
    },
    {
      Bagian: 'KPI Okupansi',
      Keterangan: 'Slot Terisi / Kapasitas Saat Ini',
      Nilai: `${payload.kpi.okupansiPersen}% (${payload.kpi.totalTerisi}/${payload.kpi.totalKapasitas})`,
    },
    {
      Bagian: 'KPI Transaksi',
      Keterangan: 'Total Transaksi (Selesai / Anomali)',
      Nilai: `${payload.kpi.totalTransaksi} (${payload.kpi.transaksiSelesai} selesai, ${payload.kpi.transaksiAnomali} anomali)`,
    },
    {
      Bagian: 'Pendapatan Total',
      Keterangan: 'Akumulasi Pembayaran Lunas',
      Nilai: payload.kpi.totalPendapatan,
    },
    {
      Bagian: 'Pendapatan QRIS Sandbox',
      Keterangan: 'Pembayaran Non-Tunai QRIS',
      Nilai: payload.kpi.pendapatanQris,
    },
    {
      Bagian: 'Pendapatan Tunai',
      Keterangan: 'Konfirmasi Tunai Pos Petugas',
      Nilai: payload.kpi.pendapatanTunai,
    },
    {
      Bagian: 'Penukaran Eco-Point',
      Keterangan: 'Transaksi Gratis Poin (Rp0)',
      Nilai: payload.kpi.transaksiGratisEcoPoint,
    },
    {
      Bagian: 'Kepatuhan',
      Keterangan: 'Pelanggaran / Sanksi Aktif',
      Nilai: `${payload.kpi.totalPelanggaran} pelanggaran / ${payload.kpi.sanksiAktif} sanksi aktif`,
    },
    ...payload.areas.map((a) => ({
      Bagian: `Area: ${a.nama}`,
      Keterangan: `${a.jenis} (${a.status}) - Tarif ${formatRupiah(a.tarifFlat)}`,
      Nilai: `${a.slotTerisi}/${a.kapasitas} (${a.okupansiPersen}%)`,
    })),
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  // Sheet 2: Transaksi
  const txRows =
    payload.transactions.length > 0
      ? payload.transactions.map((t) => ({
          Kode_Tiket: t.kodeTiket,
          Plat_Masuk: t.platMasuk,
          Plat_Keluar: t.platKeluar,
          Area_Parkir: t.area,
          Waktu_Masuk_WIB: t.waktuMasuk,
          Waktu_Keluar_WIB: t.waktuKeluar,
          Tarif_Rp: t.tarif,
          Poin_Digunakan: t.poinDigunakan,
          Poin_Didapat: t.poinDidapat,
          Status: t.status,
        }))
      : [
          {
            Kode_Tiket: '-',
            Plat_Masuk: '-',
            Plat_Keluar: '-',
            Area_Parkir: 'Tidak ada data transaksi pada periode ini',
            Waktu_Masuk_WIB: '-',
            Waktu_Keluar_WIB: '-',
            Tarif_Rp: 0,
            Poin_Digunakan: 0,
            Poin_Didapat: 0,
            Status: '-',
          },
        ];

  const wsTransactions = XLSX.utils.json_to_sheet(txRows);
  XLSX.utils.book_append_sheet(wb, wsTransactions, 'Transaksi');

  // Sheet 3: Pelanggaran
  const violationRows =
    payload.violations.length > 0
      ? payload.violations.map((v) => ({
          Waktu_WIB: v.waktu,
          Plat_Nomor: v.platNomor,
          Jenis_Pelanggaran: v.jenis,
          Lokasi: v.lokasi,
          Poin_Pelanggaran: v.poin,
          Petugas_Pencatat: v.petugas,
          Keterangan: v.keterangan,
        }))
      : [
          {
            Waktu_WIB: '-',
            Plat_Nomor: '-',
            Jenis_Pelanggaran: 'Tidak ada pelanggaran pada periode ini',
            Lokasi: '-',
            Poin_Pelanggaran: 0,
            Petugas_Pencatat: '-',
            Keterangan: '-',
          },
        ];

  const wsViolations = XLSX.utils.json_to_sheet(violationRows);
  XLSX.utils.book_append_sheet(wb, wsViolations, 'Pelanggaran');

  XLSX.writeFile(
    wb,
    `${buildFileSlug(payload.periodSlug, payload.generatedAt)}.xlsx`,
  );
}
