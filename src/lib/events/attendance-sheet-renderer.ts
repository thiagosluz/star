/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RENDERIZAÇÃO DA FOLHA DE PRESENÇA EM PDF A4 (FASE 141 · ADR-540)
 *
 *  Folha A4 retrato determinística (sem dependências externas), reutilizando
 *  as primitivas de `@/lib/documents/pdf-text`.
 *
 *  Pensada para prancheta presencial:
 *    • Cabeçalho institucional (instituição, evento, atividade, horário e sala);
 *    • Tabela numerada com Nome, E-mail mascarado (LGPD), Situação e Assinatura;
 *    • Paginação automática (24 linhas por página) + rodapé com página X de Y
 *      e data/hora de emissão.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  assemblePdf,
  escapePdfText,
  PDF_TEXT_FONT_OBJECTS,
  pdfDate,
} from '@/lib/documents/pdf-text';
import { formatShortDatePtBr, formatTimePtBr } from '@/domain/shared/date-format';
import { concordarPt } from '@/domain/shared/text-rules';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const ROWS_PER_PAGE = 24;
const ROW_HEIGHT = 24;

export interface AttendanceSheetRow {
  readonly name: string;
  readonly emailMasked: string;
  readonly statusLabel: string;
}

export interface AttendanceSheetDocument {
  readonly tenantName: string;
  readonly eventTitle: string;
  readonly activityTitle: string;
  readonly roomName: string | null;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly timeZone: string;
  readonly generatedAt: Date;
  readonly rows: readonly AttendanceSheetRow[];
}

function truncateText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

function drawText(
  ops: string[],
  text: string,
  x: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  rgb = '0.06 0.09 0.16',
): void {
  ops.push(`BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfText(text)}) Tj ET`);
}

function drawLine(ops: string[], x1: number, y1: number, x2: number, y2: number, width = 0.5, rgb = '0.82 0.85 0.90'): void {
  ops.push(`${width.toFixed(2)} w ${rgb} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
}

function buildPageStream(
  doc: AttendanceSheetDocument,
  pageRows: readonly AttendanceSheetRow[],
  startIndex: number,
  pageNumber: number,
  totalPages: number,
): string {
  const ops: string[] = [];

  // Cabeçalho
  drawText(ops, truncateText(doc.tenantName.toUpperCase(), 75), MARGIN_X, PAGE_HEIGHT - 42, 8, 'F2', '0.39 0.45 0.55');
  drawText(ops, 'LISTA DE PRESENCA', PAGE_WIDTH - MARGIN_X - 96, PAGE_HEIGHT - 42, 8, 'F2', '0.26 0.22 0.79');

  drawText(ops, truncateText(doc.activityTitle, 64), MARGIN_X, PAGE_HEIGHT - 64, 15, 'F2');
  drawText(ops, truncateText(doc.eventTitle, 80), MARGIN_X, PAGE_HEIGHT - 80, 10, 'F1', '0.28 0.33 0.41');

  const dateStr = formatShortDatePtBr(doc.startsAt, doc.timeZone);
  const timeStr = `${formatTimePtBr(doc.startsAt, doc.timeZone)} - ${formatTimePtBr(doc.endsAt, doc.timeZone)}`;
  const metaLine = `Data: ${dateStr}  |  Horario: ${timeStr}  |  Sala: ${doc.roomName ?? 'Nao definida'}`;
  drawText(ops, truncateText(metaLine, 92), MARGIN_X, PAGE_HEIGHT - 96, 8.5, 'F1', '0.39 0.45 0.55');

  drawLine(ops, MARGIN_X, PAGE_HEIGHT - 108, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 108, 1.0, '0.26 0.22 0.79');

  // Cabeçalho da tabela
  const tableTop = PAGE_HEIGHT - 130;
  const colNum = MARGIN_X + 4;
  const colName = MARGIN_X + 28;
  const colEmail = MARGIN_X + 210;
  const colStatus = MARGIN_X + 332;
  const colSign = MARGIN_X + 412;

  // Fundo cinza claro para o cabeçalho
  ops.push(`0.95 0.96 0.98 rg ${MARGIN_X} ${(tableTop - 6).toFixed(1)} ${CONTENT_WIDTH} 20 re f`);
  drawText(ops, '#', colNum, tableTop + 1, 8, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'PARTICIPANTE', colName, tableTop + 1, 8, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'E-MAIL', colEmail, tableTop + 1, 8, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'SITUACAO', colStatus, tableTop + 1, 8, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'ASSINATURA', colSign, tableTop + 1, 8, 'F2', '0.28 0.33 0.41');
  drawLine(ops, MARGIN_X, tableTop - 6, PAGE_WIDTH - MARGIN_X, tableTop - 6, 0.8, '0.70 0.75 0.82');

  if (pageRows.length === 0) {
    drawText(
      ops,
      'Nenhum participante inscrito nesta atividade ate o momento da emissao.',
      MARGIN_X + 8,
      tableTop - 32,
      9.5,
      'F1',
      '0.39 0.45 0.55',
    );
  } else {
    pageRows.forEach((row, idx) => {
      const yBottom = tableTop - 6 - (idx + 1) * ROW_HEIGHT;
      const yText = yBottom + 8;

      if (idx % 2 === 1) {
        ops.push(`0.98 0.99 1.00 rg ${MARGIN_X} ${yBottom.toFixed(1)} ${CONTENT_WIDTH} ${ROW_HEIGHT} re f`);
      }

      drawText(ops, String(startIndex + idx + 1), colNum, yText, 8.5, 'F1', '0.39 0.45 0.55');
      drawText(ops, truncateText(row.name, 34), colName, yText, 8.5, 'F2');
      drawText(ops, truncateText(row.emailMasked, 24), colEmail, yText, 8, 'F1', '0.39 0.45 0.55');
      drawText(ops, truncateText(row.statusLabel, 16), colStatus, yText, 7.5, 'F1', '0.28 0.33 0.41');

      // Linha de assinatura
      drawLine(ops, colSign, yBottom + 6, PAGE_WIDTH - MARGIN_X - 4, yBottom + 6, 0.5, '0.60 0.65 0.72');
      drawLine(ops, MARGIN_X, yBottom, PAGE_WIDTH - MARGIN_X, yBottom, 0.4, '0.88 0.90 0.93');
    });
  }

  // Rodapé
  const emittedStr = `${formatShortDatePtBr(doc.generatedAt, doc.timeZone)} ${formatTimePtBr(doc.generatedAt, doc.timeZone)}`;
  drawLine(ops, MARGIN_X, 42, PAGE_WIDTH - MARGIN_X, 42, 0.5, '0.82 0.85 0.90');
  drawText(
    ops,
    concordarPt(`Emitido em ${emittedStr} · Total na folha: ${doc.rows.length} participante(s)`),
    MARGIN_X,
    28,
    7.5,
    'F1',
    '0.45 0.50 0.58',
  );
  drawText(
    ops,
    `Pagina ${pageNumber} de ${totalPages}`,
    PAGE_WIDTH - MARGIN_X - 62,
    28,
    7.5,
    'F1',
    '0.45 0.50 0.58',
  );

  return ops.join('\n');
}

export function renderAttendanceSheetPdf(doc: AttendanceSheetDocument): Buffer {
  const totalPages = Math.max(1, Math.ceil(doc.rows.length / ROWS_PER_PAGE));

  // Objetos fixos: 1=Catalog, 2=Pages, 3=F1, 4=F2
  const pageObjNums: number[] = [];
  const dynamicObjects: string[] = [];

  for (let p = 0; p < totalPages; p += 1) {
    const start = p * ROWS_PER_PAGE;
    const slice = doc.rows.slice(start, start + ROWS_PER_PAGE);
    const stream = buildPageStream(doc, slice, start, p + 1, totalPages);
    const streamBytes = Buffer.byteLength(stream, 'latin1');

    const contentObjNum = 5 + p * 2;
    const pageObjNum = contentObjNum + 1;
    pageObjNums.push(pageObjNum);

    dynamicObjects.push(`<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream`);
    dynamicObjects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`,
    );
  }

  const infoObj =
    `<< /Title (${escapePdfText(`Lista de presenca - ${doc.activityTitle}`)}) ` +
    `/Producer (Koveno) /CreationDate (D:${pdfDate(doc.generatedAt)}) >>`;

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>`,
    ...PDF_TEXT_FONT_OBJECTS,
    ...dynamicObjects,
    infoObj,
  ];

  return assemblePdf(objects);
}
