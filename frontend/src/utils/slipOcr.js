const KNOWN_WB_MANDIS = [
  { key: 'singur', label: 'Singur APMC Mandi' },
  { key: 'sheoraphuly', label: 'Sheoraphuly APMC' },
  { key: 'champadanga', label: 'Champadanga APMC' },
  { key: 'barasat', label: 'Barasat APMC' },
  { key: 'baruipur', label: 'Baruipur Mandi' },
  { key: 'koley', label: 'Koley Market (Kolkata)' },
  { key: 'sealdah', label: 'Sealdah Koley Market' },
  { key: 'burdwan', label: 'Burdwan Mandi' },
  { key: 'memari', label: 'Memari APMC' },
  { key: 'dankuni', label: 'Dankuni Market' },
  { key: 'bolpur', label: 'Bolpur APMC' },
  { key: 'siliguri', label: 'Siliguri APMC' },
  { key: 'habra', label: 'Habra Market' },
  { key: 'kalna', label: 'Kalna Mandi' },
  { key: 'katwa', label: 'Katwa Mandi' },
  { key: 'ghatal', label: 'Ghatal Mandi' },
  { key: 'tamluk', label: 'Tamluk Mandi' },
  { key: 'krishnagar', label: 'Krishnagar Mandi' },
  { key: 'medinipur', label: 'Medinipur Mandi' },
  { key: 'pandua', label: 'Pandua Mandi' },
  { key: 'ranaghat', label: 'Ranaghat Mandi' },
];

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const HI_DIGITS = '०१२३४५६७८९';

function normalizeDigits(str) {
  return String(str || '').replace(/[০-৯०-९]/g, (ch) => {
    const bnIdx = BN_DIGITS.indexOf(ch);
    if (bnIdx !== -1) return String(bnIdx);
    const hiIdx = HI_DIGITS.indexOf(ch);
    if (hiIdx !== -1) return String(hiIdx);
    return ch;
  });
}

function cleanNumericToken(token) {
  if (!token) return null;
  let cleaned = String(token)
    .replace(/,/g, '')
    .replace(/[Oo]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/\s+/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : null;
}

function extractLineValue(lines, patterns, options = {}) {
  for (const line of lines) {
    for (const pat of patterns) {
      const m = line.match(pat);
      if (m && m[1]) {
        const val = cleanNumericToken(m[1]);
        if (val !== null) {
          const rest = line.slice(m.index || 0).toLowerCase();
          if (options.convertQtlToKg && /\b(qtl|quintal|quintals)\b/i.test(rest)) {
            return Math.round(val * 100 * 10) / 10;
          }
          if (options.convertPerKgToQtl && /\/\s*kg|\bper\s*kg\b/i.test(rest)) {
            return Math.round(val * 100);
          }
          return val;
        }
      }
    }
  }
  return null;
}

/**
 * Parse raw OCR text from an Indian mandi weighbridge / payment slip (Kanta / Parchi).
 * Returns { fields, matchedKeys, rawText }.
 */
export function parseMandiSlipText(rawText) {
  const normalized = normalizeDigits(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const fields = {};

  // 1. Mandi Name
  const lowerAll = normalized.toLowerCase();
  for (const m of KNOWN_WB_MANDIS) {
    if (lowerAll.includes(m.key)) {
      fields.mandi_name = m.label;
      break;
    }
  }
  if (!fields.mandi_name) {
    const headerLine = lines.find((l) => /\b(apmc|mandi|market|bazar|bazaar)\b/i.test(l));
    if (headerLine) {
      fields.mandi_name = headerLine.replace(/[^a-zA-Z0-9\s()\-]/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  // 2. Numeric fields
  const numToken = '([0-9OoIl|,]+(?:\\.[0-9]+)?)';
  const rsPrefix = '(?:rs\\.?|inr|₹)?\\s*';

  const gross = extractLineValue(
    lines,
    [
      new RegExp(`(?:gross\\s*(?:wt|weight)?|total\\s*(?:wt|weight)|gr\\.?\\s*wt)\\s*[:\\-]?\\s*${numToken}`, 'i'),
    ],
    { convertQtlToKg: true }
  );
  if (gross !== null && gross > 0) fields.gross_weight_kg = gross;

  const tare = extractLineValue(
    lines,
    [
      new RegExp(`(?:tare\\s*(?:wt|weight)?|empty\\s*(?:wt|weight)?|sack\\s*(?:wt|weight)?|bosta|bardana)\\s*[:\\-]?\\s*${numToken}`, 'i'),
    ],
    { convertQtlToKg: true }
  );
  if (tare !== null && tare >= 0) fields.tare_weight_kg = tare;

  const dharta = extractLineValue(
    lines,
    [
      new RegExp(`(?:dharta|dhalta|weight\\s*cut|kanta\\s*cut|short\\s*wt|katoti)(?:\\s*cut)?\\s*[:\\-]?\\s*${numToken}`, 'i'),
    ],
    { convertQtlToKg: true }
  );
  if (dharta !== null && dharta >= 0) fields.dharta_kg = dharta;

  const rate = extractLineValue(
    lines,
    [
      new RegExp(`(?:rate|price|bhav|dar)\\s*[:\\-]?\\s*${rsPrefix}${numToken}`, 'i'),
      new RegExp(`@\\s*${rsPrefix}${numToken}`, 'i'),
    ],
    { convertPerKgToQtl: true }
  );
  if (rate !== null && rate > 0) fields.rate_per_qtl = rate;

  const comm = extractLineValue(lines, [
    new RegExp(`(?:commission|comm\\.?|arhat|arat|dalali|brokerage)(?:\\s*fee|\\s*charged)?\\s*[:\\-]?\\s*${rsPrefix}${numToken}`, 'i'),
  ]);
  if (comm !== null && comm >= 0) fields.commission_charged = comm;

  const hamali = extractLineValue(lines, [
    new RegExp(`(?:hamali|kuli|coolie|labou?r|unloading|tulai)(?:\\s*fee|\\s*charges?)?\\s*[:\\-]?\\s*${rsPrefix}${numToken}`, 'i'),
  ]);
  if (hamali !== null && hamali >= 0) fields.hamali_charged = hamali;

  const other = extractLineValue(lines, [
    new RegExp(`(?:other\\s*(?:deductions?|fee|charges?)?|misc\\.?|cess|mandi\\s*fee|kanta\\s*fee|dharmada)\\s*[:\\-]?\\s*${rsPrefix}${numToken}`, 'i'),
  ]);
  if (other !== null && other >= 0) fields.other_deductions = other;

  const paid = extractLineValue(lines, [
    new RegExp(`(?:amount\\s*paid|net\\s*paid|cash\\s*paid|net\\s*payable|total\\s*paid|final\\s*amount|net\\s*amount|paid)\\s*[:\\-]?\\s*${rsPrefix}${numToken}`, 'i'),
  ]);
  if (paid !== null && paid >= 0) fields.amount_paid = paid;

  return {
    fields,
    matchedKeys: Object.keys(fields),
    rawText: normalized,
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Preprocess a slip photo/image on an offscreen canvas (1000-1600px wide, grayscale + contrast stretch).
 */
export async function preprocessSlipImage(imageSource) {
  let objectUrl = null;
  let src = imageSource;
  if (typeof File !== 'undefined' && imageSource instanceof Blob) {
    objectUrl = URL.createObjectURL(imageSource);
    src = objectUrl;
  }

  try {
    const img = await loadImage(src);
    const targetWidth = Math.min(1600, Math.max(1000, img.naturalWidth || img.width || 1200));
    const scale = targetWidth / Math.max(1, img.naturalWidth || img.width || targetWidth);
    const targetHeight = Math.round((img.naturalHeight || img.height || 800) * scale);

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const data = imgData.data;
    const hist = new Uint32Array(256);
    const lum = new Uint8Array(targetWidth * targetHeight);

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      lum[p] = g;
      hist[g] += 1;
    }

    const totalPixels = lum.length;
    const lowThresh = totalPixels * 0.02;
    const highThresh = totalPixels * 0.98;
    let cum = 0;
    let minLum = 0;
    let maxLum = 255;

    for (let i = 0; i < 256; i++) {
      cum += hist[i];
      if (cum >= lowThresh) {
        minLum = i;
        break;
      }
    }
    cum = 0;
    for (let i = 0; i < 256; i++) {
      cum += hist[i];
      if (cum >= highThresh) {
        maxLum = i;
        break;
      }
    }

    const span = Math.max(1, maxLum - minLum);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const stretched = Math.max(0, Math.min(255, Math.round(((lum[p] - minLum) / span) * 255)));
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Run client-side Tesseract OCR on a slip image and parse structured mandi fields.
 */
export async function scanMandiSlip(imageSource, onProgress) {
  const processedDataUrl = await preprocessSlipImage(imageSource);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (onProgress && typeof m.progress === 'number') {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const result = await worker.recognize(processedDataUrl);
    const text = result?.data?.text || '';
    const confidence = Math.round(result?.data?.confidence || 0);
    const parsed = parseMandiSlipText(text);
    return {
      ...parsed,
      confidence,
    };
  } finally {
    await worker.terminate();
  }
}

/**
 * Render a realistic West Bengal APMC printed Kanta / Parchi slip on canvas for evaluator demos.
 */
export function generateSampleSlipDataUrl() {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1020;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.font = 'bold 38px monospace';
  ctx.fillText('SINGUR APMC MANDI', canvas.width / 2, 108);

  ctx.font = '24px monospace';
  ctx.fillText('WEIGHBRIDGE & AUCTION PARCHI', canvas.width / 2, 152);

  ctx.beginPath();
  ctx.moveTo(64, 184);
  ctx.lineTo(canvas.width - 64, 184);
  ctx.lineWidth = 2;
  ctx.stroke();

  const rows = [
    ['Lot / Crop:', 'Tomato (FAQ)'],
    ['Gross Weight:', '2550 kg'],
    ['Tare Weight:', '50 kg'],
    ['Dharta Cut:', '40 kg'],
    ['Rate:', 'Rs 2000 /qtl'],
    ['Commission:', 'Rs 2000'],
    ['Hamali:', 'Rs 600'],
    ['Other Fee:', 'Rs 200'],
  ];

  ctx.textAlign = 'left';
  ctx.font = 'bold 30px monospace';
  let y = 260;
  for (const [label, val] of rows) {
    ctx.fillText(label, 84, y);
    ctx.textAlign = 'right';
    ctx.fillText(val, canvas.width - 84, y);
    ctx.textAlign = 'left';
    y += 74;
  }

  ctx.beginPath();
  ctx.moveTo(64, y - 16);
  ctx.lineTo(canvas.width - 64, y - 16);
  ctx.stroke();

  ctx.font = 'bold 34px monospace';
  ctx.fillText('Amount Paid:', 84, y + 48);
  ctx.textAlign = 'right';
  ctx.fillText('Rs 44000', canvas.width - 84, y + 48);

  return canvas.toDataURL('image/png');
}
