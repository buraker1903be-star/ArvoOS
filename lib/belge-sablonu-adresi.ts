/* Tasarımcının adresleri tek yerde: ayar işlemleri, liste ve önizleme aynı yolu kursun. */
export function belgeSablonuAdresi(id: string, alt?: "onizleme" | "pdf", sorgu: Record<string, string | null | undefined> = {}): string {
  const temel = `/panel/settings/belge-sablonlari/${id}${alt ? `/${alt}` : ""}`;
  const parametreler = new URLSearchParams(Object.entries(sorgu).filter((g): g is [string, string] => Boolean(g[1])));
  const s = parametreler.toString();
  return s ? `${temel}?${s}` : temel;
}
