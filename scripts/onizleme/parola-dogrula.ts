// Önizleme: @/lib/hesap-guvenligi/parola-dogrula yerine (pgcrypto ile auth.users'ta).
import { parolaDogrulaPg } from "./db-istemci";

export async function mevcutParolaDogruMu(email: string, parola: string): Promise<boolean> {
  if (!email || !parola) return false;
  return Boolean(await parolaDogrulaPg(email, parola));
}
