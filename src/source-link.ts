export function sourceLink(value?: string) {
  try {
    if (!value) return undefined;
    const url = new URL(value);
    if (url.origin === 'https://github.com' &&
        url.pathname === '/ninopierre/berkeley-restaurant-inspections/blob/a99ad4a6dd2fceaf2396010557df17b5c01e/Restaurant_Inspections.csv') {
      url.pathname = '/ninopierre/berkeley-restaurant-inspections/blob/1ed9f7da0a1832a330c7960c913641949d1b643d/Restaurant_Inspections.csv';
    }
    return url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
