import { cropName } from '../agri/crops';
import { t, tf } from '../i18n/strings';
import { relativeDayName } from './agri';

const hh = (h) => `${String(h).padStart(2, '0')}:00`;

/** Localized title/body/basis for an engine insight. */
export function insightCopy(insight, language, today) {
  const p = insight.params || {};
  const crops = (insight.crops || []).map((c) => cropName(c, language)).join(language === 'ar' ? '، ' : ', ');
  const params = {
    ...p,
    crop: insight.crops?.length === 1 ? cropName(insight.crops[0], language) : crops,
    crops,
    day: insight.date ? relativeDayName(insight.date, today, language) : '',
    start: p.start != null ? hh(p.start) : '',
    end: p.end != null ? hh(p.end) : '',
  };
  return {
    title: tf(language, `insight.${insight.kind}.title`, params),
    body: tf(language, `insight.${insight.kind}.body`, params),
    basis: t(language, `basis.${insight.basis}`),
    day: params.day,
  };
}
