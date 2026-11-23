/**
 * A coloured pictogram per crop, so a farmer who doesn't read still finds his crop.
 * Replaces Ionicons glyphs (a heart for strawberry, plain dots for tomato and peach…):
 * that set has no fruit or vegetables.
 *
 * Twemoji 15.1.0 (github.com/jdecked/twemoji), CC-BY 4.0, 72×72 PNG, bundled so every
 * phone shows the same picture offline (system emoji differ by brand, and Android 11
 * or older lacks olive, onion and pea pod). Apricot and almond have no emoji anywhere:
 * drawn for AgriSmart in the same flat style. Credits: assets/photos/CREDITS.md and the
 * in-app sources text. test/cropIcons.test.js checks every crop has one.
 */
export const CROP_PICTURES = {
  olive: require('../../assets/crops/olive.png'),
  citrus: require('../../assets/crops/citrus.png'),
  date_palm: require('../../assets/crops/date_palm.png'),
  almond: require('../../assets/crops/almond.png'),
  tomato: require('../../assets/crops/tomato.png'),
  pepper: require('../../assets/crops/pepper.png'),
  potato: require('../../assets/crops/potato.png'),
  grape: require('../../assets/crops/grape.png'),
  apple: require('../../assets/crops/apple.png'),
  peach: require('../../assets/crops/peach.png'),
  wheat: require('../../assets/crops/wheat.png'),
  melon: require('../../assets/crops/melon.png'),
  onion: require('../../assets/crops/onion.png'),
  legumes: require('../../assets/crops/legumes.png'),
  strawberry: require('../../assets/crops/strawberry.png'),
  apricot: require('../../assets/crops/apricot.png'),
};

export const cropPicture = (cropId) => CROP_PICTURES[cropId] || null;
