/** What background weather alerts were already sent: { key: { severity, until } }. */
export const WEATHER_ALERT_LEDGER_KEY = 'agrismart_weather_alert_ledger_v1';

/** Keys of the old OpenWeatherMap poll, removed from the phone on the next run. */
export const LEGACY_WEATHER_KEYS = ['weather_last_state', 'agrismart_weather_coords_v1', 'agrismart_weather_ui_cache_v1'];

export const WEATHER_BACKGROUND_FETCH_TASK = 'AGRISMART_WEATHER_BG_FETCH';

/** ~30 minute minimum gap (Android honors more strictly than iOS). */
export const WEATHER_BACKGROUND_INTERVAL_SEC = 30 * 60;

/** User disabled background polling from Settings (not the same as permission denial). */
export const WEATHER_BG_USER_OPT_OUT_KEY = 'agrismart_weather_bg_user_opt_out_v1';
