/** Persisted snapshot for farmer alert diffing — value stored as JSON string. */
export const WEATHER_LAST_STATE_KEY = 'weather_last_state';

export const WEATHER_COORDS_CACHE_KEY = 'agrismart_weather_coords_v1';

export const WEATHER_UI_CACHE_KEY = 'agrismart_weather_ui_cache_v1';

export const WEATHER_BACKGROUND_FETCH_TASK = 'AGRISMART_WEATHER_BG_FETCH';

/** ~30 minute minimum gap (Android honors more strictly than iOS). */
export const WEATHER_BACKGROUND_INTERVAL_SEC = 30 * 60;

/** User disabled background polling from Settings (not the same as permission denial). */
export const WEATHER_BG_USER_OPT_OUT_KEY = 'agrismart_weather_bg_user_opt_out_v1';
