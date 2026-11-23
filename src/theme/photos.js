import { governorateById } from '../agri/governorates';

/**
 * Real photographs of Tunisian farmland (not generated). Credits and licences:
 * assets/photos/CREDITS.md — also shown in the app under My Farm → sources.
 *
 *   grove — olive groves on Cap Bon, Tunisia. Nicholas Gosse, CC BY-SA 4.0
 *           (Wikimedia Commons). Used for north, Sahel, centre and Cap Bon farms.
 *   oasis — date-palm mountain oasis, Tunisia. Attila Janosi, Unsplash License.
 *           Used for southern farms.
 *
 * Both were resized and recompressed for phones (≈320–350 KB, bundled — no network).
 * A FieldWindow shows the photo; forest + contours remains the fallback if an image
 * fails to load.
 */
// aspect = width / height of the file; focusX/focusY (0–1) = where the subject sits, so
// FieldWindow keeps it in frame at any window shape (RN Image has no object-position).
export const PHOTOS = {
  grove: { source: require('../../assets/photos/grove-capbon.jpg'), aspect: 1440 / 1078, focusX: 0.42, focusY: 0.72 },
  oasis: { source: require('../../assets/photos/oasis-tunisia.jpg'), aspect: 1080 / 1440, focusX: 0.45, focusY: 0.68 },
};

/** The landscape photo for a farm's region; the grove before a farm exists. */
export function landscapeFor(farm) {
  const region = governorateById(farm?.governorateId)?.region;
  if (region === 'south') return PHOTOS.oasis || PHOTOS.grove;
  return PHOTOS.grove;
}
