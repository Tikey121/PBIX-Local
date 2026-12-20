export const offlineOnly = new URLSearchParams(location.search).get('offline') === '1' || window.__PBIX_EXPORT__?.offline === true
