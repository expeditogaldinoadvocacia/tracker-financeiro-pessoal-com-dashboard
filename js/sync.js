// Sincronização com a planilha Google (via Apps Script). Roda na página e no service worker.
import { todos, meta, setMeta, mesclar, confirmar } from './db.js';

export const urlValida = u => /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(u || '');

export async function chamar(url, corpo) {
  if (!urlValida(url)) throw new Error('Endereço de sincronização inválido.');
  const r = await fetch(url, { method: 'POST', body: JSON.stringify(corpo), redirect: 'follow', signal: AbortSignal.timeout(90000) });
  let j;
  try { j = await r.json(); } catch { throw new Error('A planilha respondeu de forma inesperada. Confira se a implantação está como "Qualquer pessoa".'); }
  if (!j.ok) throw Object.assign(new Error(j.erro || 'Falha na sincronização.'), { codigo: j.codigo });
  return j;
}

const LOTE = 200;
async function rodada() {
  const url = await meta('url'), token = await meta('token');
  if (!url || !token) return { estado: 'local' };
  const limpo = ({ sujo, ...r }) => r;
  const lanc = (await todos('lanc')).filter(r => r.sujo).map(limpo);
  const conf = (await todos('config')).filter(r => r.sujo).map(limpo);
  let i = 0, mudou = 0, antigo = false;
  do {
    const parte = lanc.slice(i, i + LOTE), c = i === 0 ? conf : [];
    const r = await chamar(url, { acao: 'sync', token, desde: (await meta('rev')) || 0, lancamentos: parte, config: c });
    await confirmar('lanc', 'id', parte);
    await confirmar('config', 'k', c);
    mudou += await mesclar('lanc', 'id', r.lancamentos);
    mudou += await mesclar('config', 'k', r.config);
    await setMeta('rev', r.rev); antigo = !(r.versao >= 2);
    i += LOTE;
  } while (i < lanc.length);
  await setMeta('ultimaSync', Date.now());
  return { estado: 'ok', mudou, antigo };
}
export const sincronizar = () => navigator.locks ? navigator.locks.request('sync', rodada) : rodada();
