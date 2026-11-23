import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { t, tf } from '../i18n/strings';
import { cropName, diseaseName } from '../agri/crops';

function escapeHtml(text) {
  if (text === undefined || text === null) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function guessMimeFromUri(uri) {
  const lower = String(uri || '').toLowerCase().split('?')[0];
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** Loads image URI into a data URL for embedding in PDF HTML. */
async function uriToImageSrc(uri) {
  if (!uri) return '';
  const s = String(uri);
  if (s.startsWith('data:image')) return s;

  if (Platform.OS === 'web') {
    if (typeof fetch === 'undefined') return '';
    try {
      const res = await fetch(uri);
      const blob = await res.blob();
      return await blobToDataUrl(blob);
    } catch {
      return '';
    }
  }

  // Native (iOS/Android) — Expo SDK 54+ uses the new File API.
  // `file://` URIs from the camera / image picker can be read directly.
  if (s.startsWith('file://')) {
    try {
      const base64 = await new File(s).base64();
      if (base64) return `data:${guessMimeFromUri(s)};base64,${base64}`;
    } catch {
      /* fall through to fetch fallback */
    }
  }

  // Fallback for `content://` (Android), `http(s)://`, `ph://`, etc.
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await blobToDataUrl(blob);
  } catch {
    return '';
  }
}

const PRIMARY = '#3C8D5B';
const TEXT = '#1B2A20';
const TEXT_MUTED = '#5E6C61';
const PAGE_BG = '#F3F7F2';

function hasText(s) {
  return typeof s === 'string' && s.trim().length > 0;
}

/** Chevron-back style icon (matches app primary); flip in RTL like StackBackButton. */
function backArrowSvg(isRtl) {
  const flip = isRtl ? ' style="transform:scaleX(-1)"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"${flip}><path fill="${PRIMARY}" d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41z"/></svg>`;
}

function metaPlantDiseaseLine(diagnosis, diseaseInfo, language) {
  if (diseaseInfo) {
    return `${diseaseInfo.plant} — ${diseaseInfo.disease}`;
  }
  const plant =
    diagnosis?.plantName?.[language] || diagnosis?.plantName?.fr || diagnosis?.plantName?.ar || '';
  const ml = diagnosis?.mlPrediction;
  const disease =
    ml?.is_healthy === true
      ? language === 'ar'
        ? 'سليم'
        : 'Sain'
      : ml?.disease ||
        diagnosis?.healthStatus?.[language] ||
        diagnosis?.healthStatus?.fr ||
        diagnosis?.healthStatus?.ar ||
        '';
  if (plant && disease) return `${plant} — ${disease}`;
  return plant || disease || '';
}

function severityLine(diseaseInfo, language) {
  if (!diseaseInfo) return '';
  const label =
    diseaseInfo.severity === 'moderate' ? t(language, 'severityModerate') : t(language, 'severityNone');
  return `${t(language, 'diseaseSeverity')}: ${label}`;
}

function buildCareSectionsHtml(diseaseInfo, diagnosis, language) {
  if (diseaseInfo) {
    const desc = language === 'ar' ? diseaseInfo.description_ar : diseaseInfo.description_fr;
    const sym = language === 'ar' ? diseaseInfo.symptoms_ar : diseaseInfo.symptoms_fr;
    const tre = language === 'ar' ? diseaseInfo.treatment_ar : diseaseInfo.treatment_fr;
    const pre = language === 'ar' ? diseaseInfo.prevention_ar : diseaseInfo.prevention_fr;
    const parts = [];
    const push = (titleKey, body) => {
      if (!hasText(body)) return;
      parts.push(
        `<div class="care-section"><div class="care-h">${escapeHtml(t(language, titleKey))}</div><div class="care-p">${escapeHtml(body.trim())}</div></div>`
      );
    };
    push('diseaseDescription', desc);
    push('diseaseSymptoms', sym);
    push('diseasePrevention', pre);
    push('diseaseTreatment', tre);
    // Named products (diseaseInfo.local_products) are deliberately not printed: they
    // have not been checked against Tunisia's official homologation list. Print the
    // safety rule and where the official list lives instead.
    parts.push(
      `<div class="crda-box"><div class="crda-p">${escapeHtml(t(language, 'res.treatmentSafety'))}</div>` +
        `<div class="crda-p">${escapeHtml(t(language, 'res.officialList'))}: agridata.tn (DGSVCIA)</div></div>`
    );
    if (hasText(diseaseInfo.crda_contact)) {
      parts.push(
        `<div class="crda-box"><div class="crda-p">${escapeHtml(t(language, 'crdaContactHint'))}</div></div>`
      );
    }
    return parts.join('');
  }
  const tips = diagnosis?.careTips?.[language] || diagnosis?.careTips?.fr || '';
  if (!hasText(tips)) {
    const msg = language === 'ar' ? 'لا توجد نصائح تفصيلية.' : 'Aucune fiche de conseils détaillée.';
    return `<p class="care-p-muted">${escapeHtml(msg)}</p>`;
  }
  return `<div class="care-section"><div class="care-p">${escapeHtml(tips.trim())}</div></div>`;
}

/** Plain-text explanation for results the app refuses to give care advice on. */
function interpretationMessage(interpretation, language) {
  const selected = cropName(interpretation.selectedCrop, language);
  const predicted = cropName(interpretation.predictedCrop, language);
  switch (interpretation.kind) {
    case 'hlbGuard':
      return `${t(language, 'res.hlbBody')} ${t(language, 'res.hlbAction')}`;
    case 'cropMismatch':
      return tf(language, 'res.mismatchBody', { selected, predicted });
    case 'noDiseaseSeen':
      return t(language, 'res.noDiseaseTitle');
    default:
      return t(language, 'res.notConfirmed');
  }
}

function printHtmlInBrowserWindow(html) {
  if (typeof window === 'undefined') {
    throw Object.assign(new Error('PRINT_UNAVAILABLE'), { code: 'PRINT_UNAVAILABLE' });
  }
  const win = window.open('', '_blank');
  if (!win) {
    throw Object.assign(new Error('POPUP_BLOCKED'), { code: 'POPUP_BLOCKED' });
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  const delayMs = html.includes('data:image') ? 800 : 350;
  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      /* ignore */
    }
  }, delayMs);
}

export function buildDiagnosisPdfHtml({
  diagnosis,
  diseaseInfo,
  language,
  showBackControl = false,
}) {
  const plant =
    diagnosis?.plantName?.[language] || diagnosis?.plantName?.fr || diagnosis?.plantName?.ar || '';
  const health =
    diagnosis?.healthStatus?.[language] ||
    diagnosis?.healthStatus?.fr ||
    diagnosis?.healthStatus?.ar ||
    '';
  const ml = diagnosis?.mlPrediction;
  // Localized name ("لا أعراض ظاهرة" for healthy classes) — never the model's raw
  // English label, and never a flat "healthy" claim.
  const diseaseLabel = ml?.class_name ? diseaseName(ml.class_name, language, ml.label) : ml?.disease || health;
  const interpretation = diagnosis?.interpretation;
  // Pl@ntNet scores use another scale than our model's percentages: name the source instead.
  const confidencePct =
    diagnosis?.source === 'plantnet' ? 'Pl@ntNet' : typeof ml?.confidence === 'number' ? `${Math.round(ml.confidence * 100)}%` : '—';
  const dateStr = diagnosis?.createdAt
    ? new Date(diagnosis.createdAt).toLocaleString(language === 'ar' ? 'ar-TN' : 'fr-FR')
    : '';

  const langDir = language === 'ar' ? 'rtl' : 'ltr';
  const langAlign = language === 'ar' ? 'right' : 'left';
  const metaLine = metaPlantDiseaseLine(diagnosis, diseaseInfo, language);
  const grav = severityLine(diseaseInfo, language);
  const disclaimer = `<p class="care-p-muted">${escapeHtml(t(language, 'res.notConfirmed'))}</p>`;
  const careInner =
    interpretation && interpretation.showCare === false
      ? `${disclaimer}<div class="crda-box"><div class="crda-p">${escapeHtml(
          interpretationMessage(interpretation, language)
        )}</div></div>`
      : disclaimer + buildCareSectionsHtml(diseaseInfo, diagnosis, language);
  const imgLabel = language === 'ar' ? 'الصورة' : 'Image';
  const plantLabel = language === 'ar' ? 'النبات' : 'Plante';
  const dxLabel = language === 'ar' ? 'التشخيص / المرض' : 'Diagnostic / maladie';
  const confLabel = language === 'ar' ? 'الثقة' : 'Confiance';
  const backLabel = escapeHtml(t(language, 'goBack'));

  const backButtonHtml = showBackControl
    ? `<button type="button" class="back-btn screen-only" onclick="try{window.close();}catch(e){}" aria-label="${backLabel}">
          ${backArrowSvg(language === 'ar')}
        </button>`
    : '';

  const careHeaderInner = showBackControl
    ? `<div class="card-header-row">
        ${backButtonHtml}
        <h1 class="card-title">${escapeHtml(t(language, 'careTips'))}</h1>
      </div>`
    : `<h1 class="card-title card-title-standalone">${escapeHtml(t(language, 'careTips'))}</h1>`;

  return `
<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      margin: 0;
      padding: 0;
      direction: ${langDir};
      text-align: ${langAlign};
      color: ${TEXT};
      background: ${PAGE_BG};
    }
    .page { padding: 24px 20px 40px; max-width: 760px; margin: 0 auto; }
    .summary-card {
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 4px 24px rgba(27, 42, 32, 0.1);
      border: 1px solid #e8ede8;
      padding: 16px 18px;
      margin-bottom: 18px;
    }
    .summary-grid { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
    .summary-photo { flex: 0 0 auto; }
    img.photo { width: 120px; height: 120px; object-fit: cover; border-radius: 10px; background: #eef2ec; display: block; }
    .summary-facts { flex: 1; min-width: 180px; font-size: 13px; line-height: 1.5; color: ${TEXT_MUTED}; }
    .summary-facts .sf-row { margin-bottom: 6px; }
    .summary-facts .sf-k { font-weight: 700; color: ${TEXT}; }
    .care-card {
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 4px 24px rgba(27, 42, 32, 0.12);
      border: 1px solid #e8ede8;
      padding: 20px 22px 22px;
    }
    .card-header-row {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .back-btn {
      flex-shrink: 0;
      border: none;
      background: transparent;
      padding: 4px;
      cursor: pointer;
      line-height: 0;
      color: ${PRIMARY};
      border-radius: 8px;
    }
    .back-btn:hover { background: rgba(60, 141, 91, 0.08); }
    .back-btn:focus { outline: 2px solid ${PRIMARY}; outline-offset: 2px; }
    .card-title {
      flex: 1;
      margin: 0;
      font-size: 22px;
      font-weight: 800;
      color: ${TEXT};
      line-height: 1.2;
    }
    .card-title-standalone {
      margin: 0 0 10px 0;
    }
    .meta-green {
      font-size: 13px;
      font-weight: 600;
      color: ${PRIMARY};
      margin: 0 0 4px 0;
      line-height: 1.35;
    }
    .care-section { margin-top: 14px; }
    .care-h {
      font-size: 14px;
      font-weight: 700;
      color: ${TEXT};
      margin-bottom: 6px;
    }
    .care-p {
      font-size: 14px;
      line-height: 1.5;
      color: ${TEXT_MUTED};
      white-space: pre-wrap;
      margin: 0;
    }
    .care-p-muted { font-size: 14px; color: ${TEXT_MUTED}; }
    .care-ul {
      margin: 4px 0 0 0;
      padding-${language === 'ar' ? 'right' : 'left'}: 20px;
      padding-${language === 'ar' ? 'left' : 'right'}: 0;
      color: ${TEXT_MUTED};
      font-size: 14px;
      line-height: 1.5;
    }
    .crda-box {
      margin-top: 16px;
      padding: 12px 14px;
      background: #e8f5e9;
      border-radius: 10px;
      border: 1px solid #dde7dd;
    }
    .crda-p { font-size: 13px; line-height: 1.45; color: ${TEXT}; margin: 0; }
    footer {
      margin-top: 28px;
      font-size: 11px;
      color: #888;
      text-align: center;
    }
    @media print {
      body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .page { padding: 12px 0; }
      .summary-card, .care-card {
        box-shadow: none;
        border: 1px solid #ddd;
        break-inside: avoid;
      }
      .screen-only { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="summary-card">
      <div class="meta" style="font-size:12px;color:${TEXT_MUTED};margin-bottom:10px">${escapeHtml(dateStr)}</div>
      <div class="summary-grid">
        <div class="summary-photo">
          <div class="sf-k" style="margin-bottom:6px;font-size:12px">${escapeHtml(imgLabel)}</div>
          <img class="photo" id="leaf-img" alt="" />
        </div>
        <div class="summary-facts">
          <div class="sf-row"><span class="sf-k">${escapeHtml(plantLabel)}:</span> ${escapeHtml(plant)}</div>
          <div class="sf-row"><span class="sf-k">${escapeHtml(dxLabel)}:</span> ${escapeHtml(diseaseLabel)}</div>
          <div class="sf-row"><span class="sf-k">${escapeHtml(confLabel)}:</span> ${escapeHtml(confidencePct)}</div>
        </div>
      </div>
    </div>

    <div class="care-card">
      ${careHeaderInner}
      ${metaLine ? `<p class="meta-green">${escapeHtml(metaLine)}</p>` : ''}
      ${grav ? `<p class="meta-green">${escapeHtml(grav)}</p>` : ''}
      ${careInner}
    </div>

    <footer>AgriSmart</footer>
  </div>
</body>
</html>
`.trim();
}

export async function buildDiagnosisPdfHtmlWithImage(
  diagnosis,
  diseaseInfo,
  language,
  { showBackControl = false } = {}
) {
  let html = buildDiagnosisPdfHtml({ diagnosis, diseaseInfo, language, showBackControl });
  const src = await uriToImageSrc(diagnosis?.imageUri);
  if (src) {
    html = html.replace('<img class="photo" id="leaf-img" alt="" />', `<img class="photo" src="${src}" alt="" />`);
  } else {
    html = html.replace(
      '<img class="photo" id="leaf-img" alt="" />',
      `<p><em>${language === 'ar' ? '(لا توجد صورة)' : '(Image non disponible)'}</em></p>`
    );
  }
  return html;
}

/**
 * Creates a PDF and opens the share sheet (native). On web, opens a printable view — use the
 * browser’s “Save as PDF” in the print dialog to download a PDF.
 */
export async function exportPlantReportPdfAsync({ diagnosis, diseaseInfo, language }) {
  const html = await buildDiagnosisPdfHtmlWithImage(diagnosis, diseaseInfo, language, {
    showBackControl: Platform.OS === 'web',
  });
  if (Platform.OS === 'web') {
    printHtmlInBrowserWindow(html);
    return;
  }
  try {
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'AgriSmart',
        UTI: 'com.adobe.pdf',
      });
    } else {
      await Print.printAsync({ html });
    }
  } catch {
    await Print.printAsync({ html });
  }
}
