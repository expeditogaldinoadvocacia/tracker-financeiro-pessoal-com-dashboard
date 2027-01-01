// Armazenamento no aparelho (IndexedDB). Usado pela página e pelo service worker.
let _db;
function abrir() {
  return _db ||= new Promise((ok, erro) => {
    const r = indexedDB.open('meu-financeiro', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('lanc', { keyPath: 'id' });
      r.result.createObjectStore('config', { keyPath: 'k' });
      r.result.createObjectStore('meta', { keyPath: 'k' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { _db = null; erro(r.error); };
  });
}
async function tx(loja, modo, fn) {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(loja, modo);
    const req = fn(t.objectStore(loja));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => erro(t.error);
  });
}
export const todos = loja => tx(loja, 'readonly', s => s.getAll());
export const ler = (loja, k) => tx(loja, 'readonly', s => s.get(k));
export const gravar = (loja, itens) => tx(loja, 'readwrite', s => { for (const i of [].concat(itens)) s.put(i); });
export const limpar = loja => tx(loja, 'readwrite', s => s.clear());
export const meta = async k => (await ler('meta', k))?.v;
export const setMeta = (k, v) => gravar('meta', { k, v });

/** Grava o que veio do servidor sem passar por cima de edição local mais nova. */
export async function mesclar(loja, chave, remotos) {
  if (!remotos.length) return 0;
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(loja, 'readwrite'), s = t.objectStore(loja);
    let n = 0;
    for (const r of remotos) {
      const g = s.get(r[chave]);
      g.onsuccess = () => {
        const l = g.result;
        if (!l || r.updatedAt >= l.updatedAt) { s.put({ ...r, sujo: 0 }); if (!l || l.updatedAt !== r.updatedAt) n++; }
      };
    }
    t.oncomplete = () => ok(n);
    t.onerror = t.onabort = () => erro(t.error);
  });
}
/** Marca como sincronizado, desde que não tenha sido editado durante o envio. */
export async function confirmar(loja, chave, enviados) {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(loja, 'readwrite'), s = t.objectStore(loja);
    for (const e of enviados) {
      const g = s.get(e[chave]);
      g.onsuccess = () => { if (g.result?.sujo && g.result.updatedAt === e.updatedAt) s.put({ ...g.result, sujo: 0 }); };
    }
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => erro(t.error);
  });
}
