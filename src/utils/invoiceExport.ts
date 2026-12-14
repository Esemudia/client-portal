export interface ExportInvoiceData {
  invoiceNumber: string;
  description?: string;
  status: string;
  amount: number;
  amountPaid: number;
  outstandingBalance: number;
  issuedDate?: string;
  dueDate?: string;
  createdAt?: string;
  payments?: Array<{
    amount: number;
    paidAt: string;
    method?: string;
    reference?: string;
    note?: string;
    recordedBy?: string;
  }>;
  clientName: string;
  clientEmail?: string;
  clientNumber?: string;
  matterTitle?: string;
  issuedBy?: string;
  authorizedTitle?: string;
}

function pdfEscape(input: string): string {
  // Strip non-WinAnsi characters safely and escape PDF string delimiters
  const ascii = String(input || '')
    .replace(/₦/g, 'NGN ')
    .replace(/[—–]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ');
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    if ((current + ' ' + words[i]).length <= maxChars) {
      current += ' ' + words[i];
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function fmtNgnPdf(n: number): string {
  return `NGN ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(value?: string): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Generates a clean, standards-compliant single-page PDF 1.4 binary (A4: 595 x 842 pt)
 * for any client invoice or payment receipt with zero external library dependencies.
 */
export function buildInvoicePdfBlob(data: ExportInvoiceData): Blob {
  const cmds: string[] = [];
  const pageWidth = 595;
  const left = 45;
  const right = pageWidth - 45;

  const setFillRgb = (r: number, g: number, b: number) =>
    cmds.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} rg`);
  const setStrokeRgb = (r: number, g: number, b: number) =>
    cmds.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} RG`);
  const rectFill = (x: number, y: number, w: number, h: number) =>
    cmds.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  const line = (x1: number, y1: number, x2: number, y2: number, width = 0.75) =>
    cmds.push(`${width} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);

  const drawText = (
    text: string,
    x: number,
    y: number,
    size: number,
    font: 'F1' | 'F2' = 'F1',
    rgb: [number, number, number] = [15, 23, 42],
  ) => {
    setFillRgb(rgb[0], rgb[1], rgb[2]);
    cmds.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${pdfEscape(text)}) Tj ET`);
  };

  const drawRightText = (
    text: string,
    xRight: number,
    y: number,
    size: number,
    font: 'F1' | 'F2' = 'F1',
    rgb: [number, number, number] = [15, 23, 42],
  ) => {
    const clean = pdfEscape(text);
    const avgCharW = font === 'F2' ? size * 0.56 : size * 0.52;
    const estWidth = clean.length * avgCharW;
    drawText(text, Math.max(left, xRight - estWidth), y, size, font, rgb);
  };

  const isPaid = data.status.toLowerCase() === 'paid' || data.outstandingBalance <= 0;

  // 1. Navy Header Banner + Gold Bottom Accent
  setFillRgb(0, 29, 66);
  rectFill(0, 742, pageWidth, 100);
  setFillRgb(213, 170, 109);
  rectFill(0, 738, pageWidth, 4);

  drawText('STALWART LAW CONSULT', left, 804, 18, 'F2', [255, 255, 255]);
  drawText('BARRISTERS, SOLICITORS & LEGAL PRACTITIONERS', left, 787, 8.5, 'F1', [213, 170, 109]);
  drawText('29 Bende Street, Old Port Harcourt Township, Port Harcourt, Rivers State, Nigeria', left, 771, 8, 'F1', [203, 213, 225]);
  drawText('info@stalwartlaw.com  |  accounts@stalwartlaw.com', left, 758, 8, 'F1', [203, 213, 225]);

  drawRightText(isPaid ? 'PAYMENT RECEIPT' : 'LEGAL FEE NOTE', right, 804, 15, 'F2', [213, 170, 109]);
  drawRightText(data.invoiceNumber || 'INV', right, 786, 10, 'F2', [255, 255, 255]);
  drawRightText(`STATUS: ${(data.status || 'PENDING').toUpperCase()}`, right, 770, 9, 'F2', isPaid ? [134, 239, 172] : [253, 224, 71]);

  // 2. Client & Invoice Metadata Card
  let y = 716;
  setFillRgb(248, 250, 252);
  rectFill(left, y - 82, right - left, 84);
  setStrokeRgb(226, 232, 240);
  cmds.push(`0.8 w ${left} ${y - 82} ${right - left} 84 re S`);

  drawText('BILLED TO', left + 14, y - 16, 8, 'F2', [100, 116, 139]);
  drawText(data.clientName || 'Valued Client', left + 14, y - 32, 11.5, 'F2', [15, 23, 42]);
  if (data.clientEmail) {
    drawText(data.clientEmail, left + 14, y - 47, 9, 'F1', [71, 85, 105]);
  }
  if (data.clientNumber) {
    drawText(`Client ID: ${data.clientNumber}`, left + 14, y - 61, 8.5, 'F1', [100, 116, 139]);
  }

  drawRightText(`Issue Date: ${fmtDate(data.issuedDate || data.createdAt)}`, right - 14, y - 22, 9, 'F1', [51, 65, 85]);
  drawRightText(`Due Date: ${fmtDate(data.dueDate)}`, right - 14, y - 38, 9, 'F1', [51, 65, 85]);
  if (data.matterTitle) {
    const matterShort = data.matterTitle.length > 38 ? data.matterTitle.slice(0, 35) + '...' : data.matterTitle;
    drawRightText(`Matter: ${matterShort}`, right - 14, y - 54, 9, 'F2', [0, 29, 66]);
  }

  // 3. Fee Line Item Table
  y = 608;
  setFillRgb(241, 245, 249);
  rectFill(left, y - 22, right - left, 24);
  drawText('ITEM DESCRIPTION', left + 12, y - 14, 8.5, 'F2', [71, 85, 105]);
  drawRightText('AMOUNT', right - 12, y - 14, 8.5, 'F2', [71, 85, 105]);

  y -= 40;
  const descLines = wrapLines(data.description || 'Professional Legal Services Rendered', 56);
  descLines.slice(0, 3).forEach((ln, idx) => {
    drawText(ln, left + 12, y - idx * 14, 10.5, idx === 0 ? 'F2' : 'F1', [15, 23, 42]);
  });
  drawRightText(fmtNgnPdf(data.amount), right - 12, y, 10.5, 'F2', [15, 23, 42]);

  y -= Math.max(24, descLines.slice(0, 3).length * 14 + 6);
  drawText('Legal representation, advisory services, and statutory disbursements under mandate.', left + 12, y, 8.5, 'F1', [100, 116, 139]);

  y -= 18;
  setStrokeRgb(226, 232, 240);
  line(left, y, right, y, 0.8);

  // 4. Totals & Part Payment Deductions
  y -= 20;
  drawText('Gross Fee:', right - 230, y, 9.5, 'F1', [71, 85, 105]);
  drawRightText(fmtNgnPdf(data.amount), right - 12, y, 9.5, 'F2', [15, 23, 42]);

  if (data.amountPaid > 0) {
    y -= 18;
    drawText('Less: Payments Received:', right - 230, y, 9.5, 'F1', [22, 163, 74]);
    drawRightText(`- ${fmtNgnPdf(data.amountPaid)}`, right - 12, y, 9.5, 'F2', [22, 163, 74]);
  }

  y -= 26;
  setFillRgb(241, 245, 249);
  rectFill(right - 250, y - 8, 250, 26);
  drawText('OUTSTANDING BALANCE:', right - 240, y + 1, 9.5, 'F2', [0, 29, 66]);
  drawRightText(
    fmtNgnPdf(data.outstandingBalance),
    right - 12,
    y + 1,
    11,
    'F2',
    data.outstandingBalance > 0 ? [220, 38, 38] : [22, 163, 74],
  );

  // 5. Part Payment History (if present)
  const payments = Array.isArray(data.payments) ? data.payments : [];
  if (payments.length > 0) {
    y -= 34;
    drawText(`PAYMENT & DEDUCTION HISTORY (${payments.length})`, left, y, 8.5, 'F2', [22, 101, 52]);
    y -= 8;
    setStrokeRgb(187, 247, 208);
    line(left, y, right, y, 0.8);

    payments.slice(0, 6).forEach((p) => {
      y -= 16;
      const meta = `${fmtDate(p.paidAt)}  |  ${p.method || 'Payment'}${p.reference ? `  |  Ref: ${p.reference}` : ''}`;
      drawText(meta, left + 4, y, 8.5, 'F1', [51, 65, 85]);
      drawRightText(`- ${fmtNgnPdf(Number(p.amount))}`, right - 4, y, 8.5, 'F2', [22, 163, 74]);
    });
  }

  // 6. Wire / Remittance Instructions
  const bankTop = Math.min(y - 36, 225);
  setFillRgb(248, 250, 252);
  rectFill(left, bankTop - 68, right - left, 72);
  setStrokeRgb(226, 232, 240);
  cmds.push(`0.8 w ${left} ${bankTop - 68} ${right - left} 72 re S`);

  drawText('REMITTANCE & BANK TRANSFER INSTRUCTIONS', left + 12, bankTop - 14, 8, 'F2', [100, 116, 139]);
  drawText('Bank Name: Zenith Bank', left + 12, bankTop - 32, 9, 'F1', [30, 41, 59]);
  drawText('Account Name: Stalwart Law Consult', left + 12, bankTop - 48, 9, 'F1', [30, 41, 59]);
  drawText('Account No: 1015382473', right - 180, bankTop - 32, 9, 'F2', [15, 23, 42]);
  drawText('Sort / SWIFT: ZEIBNGLA', right - 180, bankTop - 48, 9, 'F1', [30, 41, 59]);

  // 7. Footer
  setStrokeRgb(226, 232, 240);
  line(left, 88, right, 88, 0.75);
  drawText('Thank you for retaining Stalwart Law Consult.', left, 70, 9, 'F1', [100, 116, 139]);
  drawText(`Issued By: ${data.issuedBy || 'Stalwart Law Consult'}`, left, 56, 8, 'F1', [100, 116, 139]);
  drawRightText('Stalwart Law Consult', right, 70, 10, 'F2', [0, 29, 66]);
  drawRightText(data.authorizedTitle || 'Accounts & Finance', right, 56, 8, 'F1', [100, 116, 139]);

  // Assemble PDF 1.4 Objects with exact byte offsets
  const contentStream = cmds.join('\n');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadInvoicePdf(data: ExportInvoiceData): void {
  const blob = buildInvoicePdfBlob(data);
  const url = URL.createObjectURL(blob);
  const safeNum = (data.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
  const isPaid = data.status.toLowerCase() === 'paid' || data.outstandingBalance <= 0;
  const filename = `Stalwart_${isPaid ? 'Receipt' : 'Invoice'}_${safeNum}.pdf`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
