/**
 * Names (Arabic / French) and kind for the diseases and pests Pl@ntNet can name but our
 * own model cannot. Same ids as backend/src/data/diseaseCatalog.js (codes and crops live
 * there); test/catalog.test.js keeps the two in step.
 *
 * The server answers these as class `PN:<id>`; anything else Pl@ntNet finds comes as
 * `PN:other:<code>` with Pl@ntNet's own (French) label. `kind` picks the generic advice
 * (`advice.<kind>` in src/i18n/agri.js) — never a pesticide.
 *
 * Arabic names use the terms Tunisian farmers and the CRDA use; like the rest of the
 * copy they need review by a Tunisian agronomist before release.
 */
export const DISEASE_CATALOG = {
  verticillium: { kind: 'fungus', ar: 'ذبول الفرتيسيليوم', fr: 'Verticilliose' },
  olive_anthracnose: { kind: 'fungus', ar: 'أنثراكنوز الزيتون', fr: 'Anthracnose de l’olivier' },
  olive_fly: { kind: 'insect', ar: 'ذبابة ثمار الزيتون', fr: 'Mouche de l’olive' },
  olive_psyllid: { kind: 'insect', ar: 'بسيلا الزيتون', fr: 'Psylle de l’olivier' },
  black_scale: { kind: 'insect', ar: 'الحشرة القشرية السوداء', fr: 'Cochenille noire' },
  parlatoria_scale: { kind: 'insect', ar: 'قشرية الزيتون (بارلاتوريا)', fr: 'Cochenille violette (Parlatoria)' },
  xylella: { kind: 'quarantine', ar: 'بكتيريا زيليلا فاستيديوزا', fr: 'Xylella fastidiosa' },
  bayoud: { kind: 'quarantine', ar: 'مرض البيوض', fr: 'Bayoud' },
  red_palm_weevil: { kind: 'quarantine', ar: 'سوسة النخيل الحمراء', fr: 'Charançon rouge du palmier' },
  graphiola: { kind: 'fungus', ar: 'التفحّم الكاذب للنخيل', fr: 'Graphiose du palmier' },
  tristeza: { kind: 'virus', ar: 'مرض التريستيزا', fr: 'Tristeza des agrumes' },
  gummosis: { kind: 'fungus', ar: 'التصمّغ (فيتوفثورا)', fr: 'Gommose (Phytophthora)' },
  medfly: { kind: 'insect', ar: 'ذبابة الفاكهة المتوسطية', fr: 'Mouche méditerranéenne des fruits' },
  citrus_leafminer: { kind: 'insect', ar: 'حافرة أوراق القوارص', fr: 'Mineuse des agrumes' },
  citrus_alternaria: { kind: 'fungus', ar: 'التبقّع البني (ألترناريا)', fr: 'Alternariose des agrumes' },
  septoria_wheat: { kind: 'fungus', ar: 'السبتوريا (تبقّع أوراق القمح)', fr: 'Septoriose du blé' },
  yellow_rust: { kind: 'fungus', ar: 'الصدأ الأصفر', fr: 'Rouille jaune' },
  brown_rust: { kind: 'fungus', ar: 'الصدأ البني', fr: 'Rouille brune' },
  stem_rust: { kind: 'fungus', ar: 'الصدأ الأسود', fr: 'Rouille noire' },
  cereal_mildew: { kind: 'fungus', ar: 'البياض الدقيقي للحبوب', fr: 'Oïdium des céréales' },
  net_blotch: { kind: 'fungus', ar: 'التبقّع الشبكي للشعير', fr: 'Helminthosporiose de l’orge' },
  head_blight: { kind: 'fungus', ar: 'فيوزاريوم السنابل', fr: 'Fusariose de l’épi' },
  hessian_fly: { kind: 'insect', ar: 'ذبابة هس', fr: 'Cécidomyie destructive' },
  tuta_absoluta: { kind: 'insect', ar: 'حافرة الطماطم (توتا أبسولوتا)', fr: 'Mineuse de la tomate (Tuta absoluta)' },
  leveillula: { kind: 'fungus', ar: 'البياض الدقيقي', fr: 'Oïdium (Leveillula)' },
  whitefly: { kind: 'insect', ar: 'الذبابة البيضاء', fr: 'Aleurode (mouche blanche)' },
  tuber_moth: { kind: 'insect', ar: 'عثّة درنات البطاطا', fr: 'Teigne de la pomme de terre' },
  pepper_blight: { kind: 'fungus', ar: 'لفحة الفلفل (فيتوفثورا)', fr: 'Phytophthora du piment' },
  downy_mildew_grape: { kind: 'fungus', ar: 'البياض الزغبي (الميلديو)', fr: 'Mildiou de la vigne' },
  powdery_mildew_grape: { kind: 'fungus', ar: 'البياض الدقيقي (الأويديوم)', fr: 'Oïdium de la vigne' },
  grey_mould: { kind: 'fungus', ar: 'العفن الرمادي', fr: 'Pourriture grise (Botrytis)' },
  shot_hole: { kind: 'fungus', ar: 'مرض التثقّب', fr: 'Criblure (coryneum)' },
  brown_rot: { kind: 'fungus', ar: 'العفن البني (المونيليا)', fr: 'Moniliose' },
  leaf_curl: { kind: 'fungus', ar: 'تجعّد أوراق الخوخ', fr: 'Cloque du pêcher' },
  stone_fruit_canker: { kind: 'bacterium', ar: 'التقرّح البكتيري', fr: 'Chancre bactérien' },
  cucurbit_fusarium: { kind: 'fungus', ar: 'ذبول الفيوزاريوم', fr: 'Fusariose (flétrissement)' },
  cucurbit_powdery_mildew: { kind: 'fungus', ar: 'البياض الدقيقي', fr: 'Oïdium des cucurbitacées' },
  cucurbit_downy_mildew: { kind: 'fungus', ar: 'البياض الزغبي (الميلديو)', fr: 'Mildiou des cucurbitacées' },
  cucumber_mosaic: { kind: 'virus', ar: 'فيروس موزاييك الخيار', fr: 'Mosaïque du concombre (CMV)' },
  onion_downy_mildew: { kind: 'fungus', ar: 'البياض الزغبي للبصل', fr: 'Mildiou de l’oignon' },
  purple_blotch: { kind: 'fungus', ar: 'اللطخة الأرجوانية (ألترناريا)', fr: 'Alternariose de l’oignon' },
  garlic_rust: { kind: 'fungus', ar: 'صدأ الثوم', fr: 'Rouille de l’ail' },
  leek_moth: { kind: 'insect', ar: 'عثّة الكرّاث', fr: 'Teigne du poireau' },
  chocolate_spot: { kind: 'fungus', ar: 'التبقّع الشوكولاتي للفول', fr: 'Botrytis de la fève (taches chocolat)' },
  chickpea_blight: { kind: 'fungus', ar: 'لفحة الحمّص (أسكوكيتا)', fr: 'Anthracnose du pois chiche' },
  faba_rust: { kind: 'fungus', ar: 'صدأ الفول', fr: 'Rouille de la fève' },
  bean_aphid: { kind: 'insect', ar: 'منّ الفول الأسود', fr: 'Puceron noir de la fève' },
  strawberry_powdery_mildew: { kind: 'fungus', ar: 'البياض الدقيقي للفراولة', fr: 'Oïdium du fraisier' },
  strawberry_anthracnose: { kind: 'fungus', ar: 'أنثراكنوز الفراولة', fr: 'Anthracnose du fraisier' },
  spider_mite: { kind: 'mite', ar: 'العنكبوت الأحمر (أكاروس)', fr: 'Tétranyque tisserand' },
};

/** Ids of catalog entries accepted for a crop, in catalog order (mirrors the backend). */
export const CATALOG_CROPS = {
  olive: ['verticillium', 'olive_anthracnose', 'olive_fly', 'olive_psyllid', 'black_scale', 'parlatoria_scale', 'xylella'],
  citrus: ['black_scale', 'xylella', 'tristeza', 'gummosis', 'medfly', 'citrus_leafminer', 'citrus_alternaria'],
  date_palm: ['bayoud', 'red_palm_weevil', 'graphiola'],
  almond: ['verticillium', 'parlatoria_scale', 'xylella', 'shot_hole', 'brown_rot', 'leaf_curl'],
  tomato: ['verticillium', 'tuta_absoluta', 'leveillula', 'whitefly', 'pepper_blight', 'grey_mould'],
  pepper: ['verticillium', 'leveillula', 'whitefly', 'pepper_blight', 'grey_mould'],
  potato: ['verticillium', 'tuta_absoluta', 'whitefly', 'tuber_moth'],
  grape: ['xylella', 'downy_mildew_grape', 'powdery_mildew_grape', 'grey_mould'],
  apple: ['parlatoria_scale', 'medfly', 'brown_rot'],
  peach: ['parlatoria_scale', 'xylella', 'medfly', 'shot_hole', 'brown_rot', 'leaf_curl'],
  wheat: ['septoria_wheat', 'yellow_rust', 'brown_rust', 'stem_rust', 'cereal_mildew', 'net_blotch', 'head_blight', 'hessian_fly'],
  melon: ['whitefly', 'cucurbit_fusarium', 'cucurbit_powdery_mildew', 'cucurbit_downy_mildew', 'cucumber_mosaic'],
  onion: ['onion_downy_mildew', 'purple_blotch', 'garlic_rust', 'leek_moth'],
  legumes: ['chocolate_spot', 'chickpea_blight', 'faba_rust', 'bean_aphid'],
  strawberry: ['grey_mould', 'strawberry_powdery_mildew', 'strawberry_anthracnose', 'spider_mite'],
  apricot: ['medfly', 'shot_hole', 'brown_rot', 'stone_fruit_canker'],
};

/** 'PN:<id>' → catalog id; 'PN:other:<code>' → { other: code }; anything else → null. */
export function parsePlantnetClass(className) {
  const s = String(className || '');
  if (s.startsWith('PN:other:')) return { other: s.slice('PN:other:'.length) };
  if (s.startsWith('PN:')) return { id: s.slice(3) };
  return null;
}
