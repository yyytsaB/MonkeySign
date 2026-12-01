/** The offline worker adds `<meta name="handson-offline">` to a page it served from its cache because the internet failed. */
export const OFFLINE_MARK = 'handson-offline';

/** This page came from the offline worker's cache: there was no internet when it loaded. */
export const servedFromCache = (): boolean => document.querySelector(`meta[name="${OFFLINE_MARK}"]`) !== null;
