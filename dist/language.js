const preferenceKey = 'dear-december-language';

function initialLanguage() {
  if (typeof document === 'undefined') {
    return new URLSearchParams(globalThis.location?.search).get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
  }
  try {
    const requested = new URLSearchParams(location.search).get('lang');
    if (requested === 'en' || requested === 'zh-CN') {
      localStorage.setItem(preferenceKey, requested);
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    return localStorage.getItem(preferenceKey) === 'zh-CN' ? 'zh-CN' : 'en';
  } catch {
    return 'en';
  }
}

export const language = initialLanguage();
export const copy = (english, chinese) => language === 'zh-CN' ? chinese : english;

export function selectLanguage(value) {
  if (value !== 'en' && value !== 'zh-CN') return;
  localStorage.setItem(preferenceKey, value);
  location.reload();
}
