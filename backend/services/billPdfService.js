const fs = require('fs');
const path = require('path');
const { amountInWords } = require('../utils/amountInWords');

let pdfDocumentPromise = null;

const loadPdfDocument = () => {
  if (!pdfDocumentPromise) {
    pdfDocumentPromise = import('pdfkit').then((mod) => mod.default || mod);
  }
  return pdfDocumentPromise;
};

const LOGO_PATH = path.join(__dirname, '..', 'assets', 'endurance-logo.jpg');
const FONT_REGULAR = 'C:\\Windows\\Fonts\\segoeui.ttf';
const FONT_BOLD = 'C:\\Windows\\Fonts\\segoeuib.ttf';

const money = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatDateTime = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const line = (doc, y, color = '#d4af37') => {
  doc.save().moveTo(40, y).lineTo(555, y).lineWidth(0.8).strokeColor(color).stroke().restore();
};

const labelValue = (doc, label, value, x, y, width) => {
  doc.font('BillSans').fontSize(8).fillColor('#8a8175').text(label.toUpperCase(), x, y, { width });
  doc.font('BillSansBold').fontSize(10).fillColor('#1a1a1a').text(value || '—', x, y + 12, { width });
};

const generateMembershipBillPdf = async (bill) => {
  const PDFDocument = await loadPdfDocument();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD)) {
      doc.registerFont('BillSans', FONT_REGULAR);
      doc.registerFont('BillSansBold', FONT_BOLD);
    } else {
      doc.registerFont('BillSans', 'Helvetica');
      doc.registerFont('BillSansBold', 'Helvetica-Bold');
    }

    doc.rect(0, 0, 595, 842).fill('#fffdf8');
    doc.rect(0, 0, 595, 168).fill('#070707');
    doc.rect(0, 168, 595, 6).fill('#d4af37');

    if (fs.existsSync(LOGO_PATH)) {
      doc.image(LOGO_PATH, 168, 14, { fit: [260, 118], align: 'center' });
    }

    doc
      .font('BillSansBold')
      .fontSize(9)
      .fillColor('#d4af37')
      .text('MEMBERSHIP PAYMENT RECEIPT', 40, 138, { width: 515, align: 'center', characterSpacing: 1.4 });

    doc.font('BillSansBold').fontSize(16).fillColor('#111111').text(bill.gymName || 'Endurance Fitness Club', 40, 190);
    const branchLine = [bill.branchName, bill.branchAddress].filter(Boolean).join(' · ');
    doc.font('BillSans').fontSize(9).fillColor('#5c564c').text(branchLine || 'Fitness Club', 40, 212, { width: 320 });
    const contactLine = [bill.branchPhone || bill.gymPhone, bill.gymEmail].filter(Boolean).join('  ·  ');
    if (contactLine) {
      doc.font('BillSans').fontSize(9).fillColor('#5c564c').text(contactLine, 40, 226, { width: 320 });
    }

    doc.roundedRect(390, 188, 165, 58, 6).fill('#111111');
    doc.font('BillSans').fontSize(8).fillColor('#d4af37').text('BILL NO.', 402, 198);
    doc.font('BillSansBold').fontSize(11).fillColor('#ffffff').text(bill.billNumber || '—', 402, 210, { width: 140 });
    doc.font('BillSans').fontSize(8).fillColor('#e7d7a8').text(formatDateTime(bill.paidAt), 402, 228, { width: 140 });

    line(doc, 262, '#eadfca');

    doc.font('BillSansBold').fontSize(10).fillColor('#111111').text('BILLED TO', 40, 276);
    labelValue(doc, 'Member', bill.memberName, 40, 296, 240);
    labelValue(doc, 'Member ID', bill.memberCode, 40, 332, 240);
    labelValue(doc, 'Phone', bill.memberPhone, 40, 368, 240);
    labelValue(doc, 'Email', bill.memberEmail || '—', 40, 404, 240);

    doc.font('BillSansBold').fontSize(10).fillColor('#111111').text('MEMBERSHIP', 320, 276);
    labelValue(doc, 'Plan', bill.planName || 'Membership fee', 320, 296, 230);
    labelValue(doc, 'Duration', bill.planDuration || '—', 320, 332, 230);
    labelValue(doc, 'Valid from', formatDate(bill.startDate), 320, 368, 110);
    labelValue(doc, 'Valid till', formatDate(bill.expiryDate), 440, 368, 110);
    labelValue(doc, 'Trainer', bill.trainerName || 'Not assigned', 320, 404, 230);

    doc.roundedRect(40, 456, 515, 168, 8).fill('#111111');
    doc.font('BillSansBold').fontSize(10).fillColor('#d4af37').text('PAYMENT DETAILS', 56, 470);

    const methodLabel = bill.method === 'online' ? 'ONLINE' : 'CASH';
    doc.roundedRect(430, 466, 108, 22, 11).fill(bill.method === 'online' ? '#1d4ed8' : '#047857');
    doc.font('BillSansBold').fontSize(9).fillColor('#ffffff').text(methodLabel, 430, 472, { width: 108, align: 'center' });

    const rows = [
      ['Amount paid', money(bill.amount)],
      ['Payment method', bill.method === 'online' ? 'Online payment' : 'Cash payment'],
      ['Reference / UPI', bill.reference || (bill.method === 'online' ? '—' : 'Cash received')],
      ['Collected by', bill.collectedBy || 'Admin'],
      ['Trainer', bill.trainerName || 'Not assigned'],
    ];

    rows.forEach((row, index) => {
      const y = 502 + index * 22;
      doc.font('BillSans').fontSize(10).fillColor('#d6d3cd').text(row[0], 56, y);
      doc.font('BillSansBold').fontSize(10).fillColor('#ffffff').text(row[1], 280, y, { width: 255, align: 'right' });
    });

    doc.font('BillSans').fontSize(9).fillColor('#5c564c').text('Amount in words', 40, 640);
    doc
      .font('BillSansBold')
      .fontSize(10)
      .fillColor('#111111')
      .text(amountInWords(bill.amount), 40, 654, { width: 515 });

    if (bill.notes) {
      doc.font('BillSans').fontSize(9).fillColor('#5c564c').text(`Notes: ${bill.notes}`, 40, 676, { width: 515 });
    }

    doc.save();
    doc.rotate(-12, { origin: [470, 730] });
    doc.roundedRect(418, 708, 108, 40, 4).lineWidth(2).strokeColor('#b45309').stroke();
    doc.font('BillSansBold').fontSize(16).fillColor('#b45309').text('PAID', 418, 718, { width: 108, align: 'center' });
    doc.restore();

    line(doc, 770, '#eadfca');
    doc
      .font('BillSans')
      .fontSize(8)
      .fillColor('#8a8175')
      .text(
        'This is a computer-generated membership receipt. Please keep it for your records.',
        40,
        784,
        { width: 515, align: 'center' }
      );
    doc
      .font('BillSansBold')
      .fontSize(8)
      .fillColor('#9a781f')
      .text('Endurance Fitness Club  ·  Thank you for training with us', 40, 798, {
        width: 515,
        align: 'center',
      });
    doc
      .font('BillSans')
      .fontSize(8)
      .fillColor('#8a8175')
      .text('Developed By Ritik Balbudhe', 40, 818, {
        width: 515,
        align: 'right',
      });

    doc.end();
  });
};

module.exports = {
  generateMembershipBillPdf,
  formatDate,
  formatDateTime,
  money,
};
