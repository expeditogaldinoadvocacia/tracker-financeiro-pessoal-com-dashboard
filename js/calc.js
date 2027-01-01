// Somatórios, saldos e comparativos. Tudo em centavos inteiros.
import { MESES } from './padroes.js';
import { direto } from './reservas.js';
export const mesDe = l => +l.data.slice(5, 7), anoDe = l => +l.data.slice(0, 4);
export const chaveMes = (a, m) => `${a}-${String(m).padStart(2, '0')}`;
export const soma = a => a.reduce((s, l) => s + l.valor, 0);

/** mes = 0 -> ano inteiro. ate = último mês considerado (comparar anos incompletos). */
export const filtrar = (L, { ano, mes = 0, ate = 12, perfil = '' }) => {
  const pre = mes ? chaveMes(ano, mes) : String(ano);
  return L.filter(l => l.data.startsWith(pre) && (mes || mesDe(l) <= ate) && (!perfil || l.perfil === perfil || (perfil === '*emp' && l.perfil && l.perfil !== 'Pessoal')));
};
export function totais(L) {
  const t = { ganho: 0, gasto: 0, aplicacao: 0, reserva: 0, n: 0 };
  for (const l of L) if (l.tipo in t) { t[l.tipo] += l.valor; t.n++; if (l.tipo === 'gasto') t.reserva += l.usoReserva || 0; }
  t.sobra = t.ganho - t.gasto + t.reserva; // o que veio de reserva já tinha sido descontado ao guardar
  t.saldo = t.sobra - t.aplicacao;
  return t;
}
export function agrupar(L, tipo, campo = 'categoria') {
  const m = new Map();
  for (const l of L) if (l.tipo === tipo) { const k = l[campo] || ''; m.set(k, (m.get(k) || 0) + l.valor); }
  return [...m].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
}
export const serieAnual = (L, ano, perfil) => MESES.map((_, i) => totais(filtrar(L, { ano, mes: i + 1, perfil })));
export const ultimoMes = (L, ano) => L.reduce((m, l) => l.tipo !== 'movimentacao' && anoDe(l) === ano ? Math.max(m, mesDe(l)) : m, 0);
export const fimDoPeriodo = (ano, mes) => mes ? `${chaveMes(ano, mes)}-31` : `${ano}-12-31`;

/** Como o dinheiro se moveu, por lugar. Cartão: gasto no crédito vira dívida até a fatura ser paga. */
export function fluxo(L) {
  const f = { especie: 0, pf: 0, pj: 0, cartao: 0, '': 0 };
  const add = (c, v) => { if (c !== 'aplicacao') f[c in f ? c : ''] += v; };
  for (const l of L) {
    if (l.tipo === 'ganho') add(l.conta, l.valor);
    else if (l.tipo === 'movimentacao') { add(l.conta, -l.valor); add(l.destino, l.valor); }
    else { add(l.conta, -l.valor); const d = direto(l); if (d) add(l.conta === 'cartao' ? (l.perfil && l.perfil !== 'Pessoal' ? 'pj' : 'pf') : l.conta, d); }
  }
  return f;
}
/** Quanto deve existir em cada lugar na data, partindo do saldo inicial informado. */
export function saldosEm(L, ini, data) {
  if (!ini || data < ini.data) return null;
  const f = fluxo(L.filter(l => l.data >= ini.data && l.data <= data));
  return { especie: ini.especie + f.especie, pf: ini.pf + f.pf, pj: ini.pj + f.pj, cartao: f.cartao, '': f[''] };
}
export function porBanco(L, data = '9999') {
  const m = new Map();
  for (const l of L) if (l.data <= data) {
    const s = l.tipo === 'aplicacao' ? 1 : l.tipo === 'movimentacao' && l.conta === 'aplicacao' ? -1 : 0;
    const v = s * l.valor - direto(l);
    if (v) m.set(l.banco || '', (m.get(l.banco || '') || 0) + v);
  }
  return [...m].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
}
export function comparar(A, B, tipo) {
  const a = new Map(agrupar(A, tipo).map(x => [x.nome, x.valor])), b = new Map(agrupar(B, tipo).map(x => [x.nome, x.valor]));
  return [...new Set([...a.keys(), ...b.keys()])].map(nome => ({ nome, a: a.get(nome) || 0, b: b.get(nome) || 0 })).map(x => ({ ...x, dif: x.a - x.b })).sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
}
