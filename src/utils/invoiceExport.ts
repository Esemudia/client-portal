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
  logoUrl?: string;
}

interface EmbeddedJpeg {
  bytes: Uint8Array;
  width: number;
  height: number;
}

async function loadLogoAsJpeg(logoUrl?: string, bgHex = '#001d42'): Promise<EmbeddedJpeg | null> {
  if (!logoUrl || typeof document === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const isCrossOrigin =
        /^https?:\/\//i.test(logoUrl) &&
        typeof window !== 'undefined' &&
        !logoUrl.startsWith(window.location.origin);
      if (isCrossOrigin) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Logo image load failed'));
      el.src = logoUrl;
    });

    const targetSize = 240;
    const natW = img.naturalWidth || targetSize;
    const natH = img.naturalHeight || targetSize;
    const aspect = natW / natH;
    const canvasW = aspect >= 1 ? targetSize : Math.max(1, Math.round(targetSize * aspect));
    const canvasH = aspect >= 1 ? Math.max(1, Math.round(targetSize / aspect)) : targetSize;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, 0, 0, canvasW, canvasH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, width: canvasW, height: canvasH };
  } catch {
    return null;
  }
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
export function buildInvoicePdfBlob(data: ExportInvoiceData, logoImg?: EmbeddedJpeg | null): Blob {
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

  if (logoImg) {
    const maxBox = 58;
    const imgAspect = logoImg.width / logoImg.height;
    const drawW = imgAspect >= 1 ? maxBox : maxBox * imgAspect;
    const drawH = imgAspect >= 1 ? maxBox / imgAspect : maxBox;
    const drawX = left + (maxBox - drawW) / 2;
    const drawY = 763 + (maxBox - drawH) / 2;
    cmds.push(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm /Im1 Do Q`);
  }

  const brandX = logoImg ? left + 68 : left;
  drawText('STALWART LAW CONSULT', brandX, 804, logoImg ? 16.5 : 18, 'F2', [255, 255, 255]);
  drawText('BARRISTERS, SOLICITORS & LEGAL PRACTITIONERS', brandX, 787, logoImg ? 8 : 8.5, 'F1', [213, 170, 109]);
  drawText('29 Bende Street, Old Port Harcourt Township, Port Harcourt, Rivers State, Nigeria', brandX, 771, logoImg ? 7.2 : 8, 'F1', [203, 213, 225]);
  drawText('info@stalwartlaw.com  |  accounts@stalwartlaw.com', brandX, 758, logoImg ? 7.5 : 8, 'F1', [203, 213, 225]);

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

  // Assemble PDF 1.4 Objects with exact byte offsets (supports binary JPEG XObject)
  const encoder = new TextEncoder();
  const enc = (s: string) => encoder.encode(s);
  const contentBytes = enc(cmds.join('\n'));
  const xObjRes = logoImg ? ' /XObject << /Im1 7 0 R >>' : '';

  const objectChunks: Uint8Array[][] = [
    [enc('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')],
    [enc('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')],
    [enc(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${xObjRes} >> /Contents 6 0 R >>\nendobj\n`)],
    [enc('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n')],
    [enc('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n')],
    [enc(`6 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`), contentBytes, enc('\nendstream\nendobj\n')],
  ];

  if (logoImg) {
    objectChunks.push([
      enc(
        `7 0 obj\n<< /Type /XObject /Subtype /Image /Width ${logoImg.width} /Height ${logoImg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logoImg.bytes.byteLength} >>\nstream\n`,
      ),
      logoImg.bytes,
      enc('\nendstream\nendobj\n'),
    ]);
  }

  const parts: BlobPart[] = [];
  let currentOffset = 0;
  const pushBytes = (b: Uint8Array) => {
    parts.push(b as BlobPart);
    currentOffset += b.byteLength;
  };

  // Standard PDF 1.4 header + 4-byte binary comment marker (%PDF-1.4\n%âãÏÓ\n)
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets: number[] = [0];
  for (const chunks of objectChunks) {
    offsets.push(currentOffset);
    for (const c of chunks) {
      pushBytes(c);
    }
  }

  const xrefOffset = currentOffset;
  let xref = `xref\n0 ${objectChunks.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objectChunks.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  pushBytes(enc(xref));

  return new Blob(parts, { type: 'application/pdf' });
}

export async function downloadInvoicePdf(data: ExportInvoiceData): Promise<void> {
  const logoImg = await loadLogoAsJpeg(data.logoUrl);
  const blob = buildInvoicePdfBlob(data, logoImg);
  const url = URL.createObjectURL(blob);
  const safeNum = (data.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
  const isPaid = data.status.toLowerCase() === 'paid' || data.outstandingBalance <= 0;
  const filename = `Stalwart_${isPaid ? 'Receipt' : 'Invoice'}_${safeNum}.pdf`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Keep Blob URL alive long enough for Safari / iOS Safari to finish saving
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
