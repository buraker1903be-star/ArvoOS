/*
  Panelim formu temayı kendisi kaydeder (Kaydet / Varsayılana dön). O
  sırada TemaEsitle aynı değişikliği ikinci kez yazmasın — hele
  "Varsayılana dön"de silinen satırı geri yaratmasın — diye kısa bir
  süre eşitleme atlanır.
*/
let atlaBitis = 0;

export function temaEsitlemesiniAtla(ms = 3000) {
  atlaBitis = Date.now() + ms;
}

export function temaEsitlemesiAtlaniyor() {
  return Date.now() < atlaBitis;
}
