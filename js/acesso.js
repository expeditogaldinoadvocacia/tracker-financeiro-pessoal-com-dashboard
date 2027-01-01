// Login neste aparelho. A senha nunca é gravada: só um resumo criptográfico (PBKDF2).
import { meta, setMeta } from './db.js';
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aleat = n => crypto.getRandomValues(new Uint8Array(n));
async function derivar(senha, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: un64(sal), iterations: 300000 }, k, 256));
}
export async function guardarAcesso(login, senha) { const sal = b64(aleat(16)); await setMeta('acesso', { login, sal, h: await derivar(senha, sal) }); await setMeta('erros', null); }
export async function conferir(login, senha) {
  const a = await meta('acesso'), e = (await meta('erros')) || { n: 0, ate: 0 };
  if (!a) return false;
  if (Date.now() < e.ate) throw new Error(`Muitas tentativas. Aguarde ${Math.ceil((e.ate - Date.now()) / 60000)} min.`);
  const ok = login.trim().toLowerCase() === a.login.toLowerCase() && await derivar(senha, a.sal) === a.h;
  await setMeta('erros', ok ? null : { n: e.n + 1, ate: e.n + 1 >= 5 ? Date.now() + 5 * 60000 : 0 });
  return ok;
}
export const temBiometria = async () => !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
export async function ativarBiometria(login) {
  const c = await navigator.credentials.create({ publicKey: { challenge: aleat(32), rp: { name: 'Meu Financeiro' }, user: { id: aleat(16), name: login, displayName: login }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
  await setMeta('bio', b64(c.rawId));
}
export async function entrarBiometria() {
  const id = await meta('bio'), desafio = aleat(32);
  const c = await navigator.credentials.get({ publicKey: { challenge: desafio, allowCredentials: [{ type: 'public-key', id: un64(id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
  const verificou = new Uint8Array(c.response.authenticatorData)[32] & 4; // bit UV: o aparelho confirmou rosto/digital/PIN
  return b64(c.rawId) === id && !!verificou;
}
