/**
 * Diseases and pests of Tunisian crops that Pl@ntNet can name but our own model cannot.
 * Each entry: Pl@ntNet (EPPO) codes, the app crops it is accepted for, and its kind
 * (which decides the generic, pesticide-free advice the app shows).
 *
 * Codes were checked one by one against GET /v2/diseases on 2026-11-18. The app holds
 * the Arabic/French names in src/data/diseaseCatalog.js under the same ids (a test in
 * test/catalog.test.js keeps them in step). Our model's own 19 classes stay in
 * services/plantnet.js (PLANTNET_CODES).
 *
 * kind: fungus (incl. Phytophthora and other water moulds) | bacterium | virus |
 *       insect | mite | quarantine (regulated: report to the CRDA)
 *
 * 2026-11-18: melon, onion, legumes, strawberry and apricot added (crops our model
 * does not know); codes again checked one by one against GET /v2/diseases.
 */
export const DISEASE_CATALOG = {
  // olive (Pl@ntNet has no peacock spot or bud mite: our model handles those)
  verticillium: { codes: ['VERTDA'], crops: ['olive', 'almond', 'tomato', 'potato', 'pepper'], kind: 'fungus' },
  olive_anthracnose: { codes: ['COLLAC'], crops: ['olive'], kind: 'fungus' },
  olive_fly: { codes: ['DACUOL'], crops: ['olive'], kind: 'insect' },
  olive_psyllid: { codes: ['EUPHOL'], crops: ['olive'], kind: 'insect' },
  black_scale: { codes: ['SAISOL'], crops: ['olive', 'citrus'], kind: 'insect' },
  parlatoria_scale: { codes: ['PARLOL'], crops: ['olive', 'almond', 'apple', 'peach'], kind: 'insect' },
  xylella: { codes: ['XYLEFA'], crops: ['olive', 'almond', 'citrus', 'grape', 'peach'], kind: 'quarantine' },
  // date palm
  bayoud: { codes: ['FUSAAL'], crops: ['date_palm'], kind: 'quarantine' },
  red_palm_weevil: { codes: ['RHYCFE'], crops: ['date_palm'], kind: 'quarantine' },
  graphiola: { codes: ['GRAPPH'], crops: ['date_palm'], kind: 'fungus' },
  // citrus (HLB codes are mapped to the model's HLB class instead: see plantnet.js)
  tristeza: { codes: ['CTV000'], crops: ['citrus'], kind: 'virus' },
  gummosis: { codes: ['PHYTNP', 'PHYTNN'], crops: ['citrus'], kind: 'fungus' },
  medfly: { codes: ['CERTCA'], crops: ['citrus', 'peach', 'apple', 'apricot'], kind: 'insect' },
  citrus_leafminer: { codes: ['PHYNCI'], crops: ['citrus'], kind: 'insect' },
  citrus_alternaria: { codes: ['ALTEAC'], crops: ['citrus'], kind: 'fungus' },
  // wheat and barley
  septoria_wheat: { codes: ['SEPTTR'], crops: ['wheat'], kind: 'fungus' },
  yellow_rust: { codes: ['PUCCSI', 'PUCCST'], crops: ['wheat'], kind: 'fungus' },
  brown_rust: { codes: ['PUCCRT'], crops: ['wheat'], kind: 'fungus' },
  stem_rust: { codes: ['PUCCGT', 'PUCCGR'], crops: ['wheat'], kind: 'fungus' },
  cereal_mildew: { codes: ['ERYSGR', 'ERYSGT', 'ERYSGH'], crops: ['wheat'], kind: 'fungus' },
  net_blotch: { codes: ['PYRNTE'], crops: ['wheat'], kind: 'fungus' },
  head_blight: { codes: ['GIBBZE'], crops: ['wheat'], kind: 'fungus' },
  hessian_fly: { codes: ['MAYEDE'], crops: ['wheat'], kind: 'insect' },
  // tomato, pepper, potato
  tuta_absoluta: { codes: ['GNORAB'], crops: ['tomato', 'potato'], kind: 'insect' },
  leveillula: { codes: ['LEVETA'], crops: ['tomato', 'pepper'], kind: 'fungus' },
  whitefly: { codes: ['BEMITA'], crops: ['tomato', 'pepper', 'potato', 'melon'], kind: 'insect' },
  tuber_moth: { codes: ['PHTOOP'], crops: ['potato'], kind: 'insect' },
  pepper_blight: { codes: ['PHYTCP'], crops: ['pepper', 'tomato'], kind: 'fungus' },
  // grape
  downy_mildew_grape: { codes: ['PLASVI'], crops: ['grape'], kind: 'fungus' },
  powdery_mildew_grape: { codes: ['UNCINE'], crops: ['grape'], kind: 'fungus' },
  grey_mould: { codes: ['BOTRCI'], crops: ['grape', 'tomato', 'pepper', 'strawberry'], kind: 'fungus' },
  // almond and stone fruit
  shot_hole: { codes: ['STIGCA'], crops: ['almond', 'peach', 'apricot'], kind: 'fungus' },
  brown_rot: { codes: ['MONILA'], crops: ['almond', 'peach', 'apple', 'apricot'], kind: 'fungus' },
  leaf_curl: { codes: ['TAPHDE'], crops: ['peach', 'almond'], kind: 'fungus' },
  // apricot (peach's bacterial spot is a model class; for apricot it is a catalog entry)
  stone_fruit_canker: { codes: ['XANTPR'], crops: ['apricot'], kind: 'bacterium' },
  // watermelon and melon
  cucurbit_fusarium: { codes: ['FUSANV', 'FUSAME'], crops: ['melon'], kind: 'fungus' },
  cucurbit_powdery_mildew: { codes: ['PODOXA'], crops: ['melon'], kind: 'fungus' },
  cucurbit_downy_mildew: { codes: ['PSPECU'], crops: ['melon'], kind: 'fungus' },
  cucumber_mosaic: { codes: ['CMV000'], crops: ['melon'], kind: 'virus' },
  // onion and garlic
  onion_downy_mildew: { codes: ['PERODE'], crops: ['onion'], kind: 'fungus' },
  purple_blotch: { codes: ['ALTEPO'], crops: ['onion'], kind: 'fungus' },
  garlic_rust: { codes: ['PUCCAL'], crops: ['onion'], kind: 'fungus' },
  leek_moth: { codes: ['ACROAS'], crops: ['onion'], kind: 'insect' },
  // faba bean and chickpea (broomrape, Orobanche, is not in Pl@ntNet's list)
  chocolate_spot: { codes: ['BOTRFA'], crops: ['legumes'], kind: 'fungus' },
  chickpea_blight: { codes: ['MYCORA'], crops: ['legumes'], kind: 'fungus' },
  faba_rust: { codes: ['UROMVF'], crops: ['legumes'], kind: 'fungus' },
  bean_aphid: { codes: ['APHIFA'], crops: ['legumes'], kind: 'insect' },
  // strawberry
  strawberry_powdery_mildew: { codes: ['PODOAP'], crops: ['strawberry'], kind: 'fungus' },
  strawberry_anthracnose: { codes: ['COLLAC'], crops: ['strawberry'], kind: 'fungus' },
  spider_mite: { codes: ['TETRUR'], crops: ['strawberry'], kind: 'mite' },
};

/** Pl@ntNet codes for citrus greening (HLB): answered as the app's HLB guard. */
export const HLB_CODES = ['LIBEAS', 'LIBEAF'];

/** Every app crop id (src/agri/crops.js). */
export const APP_CROPS = ['olive', 'citrus', 'date_palm', 'almond', 'tomato', 'pepper', 'potato', 'grape', 'apple', 'peach', 'wheat', 'melon', 'onion', 'legumes', 'strawberry', 'apricot'];

/** Crops our own model can diagnose; the others are Pl@ntNet-only. */
export const MODEL_CROPS = ['olive', 'tomato', 'pepper', 'potato', 'grape', 'apple', 'peach'];
