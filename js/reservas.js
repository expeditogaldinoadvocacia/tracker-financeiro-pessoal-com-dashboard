// Correlação entre o que foi guardado (aplicações) e o gasto que aquele dinheiro veio pagar.
// O gasto continua inteiro na categoria, mas a parte que saiu da reserva não pesa de novo no
// resultado: ela já foi descontada no mês em que foi guardada.
import { norm } from './parser.js';
const PARAR = new Set('reserva gastos gasto comeco ano para do da de dos das e em o a escritorio casa investimentos investimento emergencia imoveis outros anos escolar material'.split(' '));
const tem = (t, p) => new RegExp(`(?:^|[^a-z0-9])${p.replace(/[^a-z0-9 ]/g, '.')}(?:s|es)?(?![a-z0-9])`).test(t);

/** nome -> {guardado, usado, naConta (resgatado e ainda não gasto), saldo} */
export function reservas(L, ajustes = {}) {
  const m = new Map(), g = n => m.get(n) || m.set(n, { nome: n, guardado: 0, usado: 0, naConta: 0, ajuste: ajustes[n] || 0, saldo: 0 }).get(n);
  for (const l of L) {
    if (l.tipo === 'aplicacao') g(l.categoria).guardado += l.valor;
    else if (l.tipo === 'movimentacao' && l.conta === 'aplicacao' && l.reserva) g(l.reserva).naConta += l.valor;
    else if (l.tipo === 'gasto' && l.reserva) { const r = g(l.reserva); r.usado += l.usoReserva || 0; r.naConta -= l.usoResgatado || 0; }
  }
  for (const r of m.values()) r.saldo = r.guardado + r.ajuste - r.usado;
  return m;
}
/** Parte do gasto que saiu direto da aplicação, sem ter passado antes pela conta. */
export const direto = l => l.tipo === 'gasto' ? (l.usoReserva || 0) - (l.usoResgatado || 0) : 0;

/** Reservas com saldo que combinam com o gasto, da mais específica para a mais geral. */
export function reservasPara(l, L, cfg, citada = false) {
  if (l.tipo !== 'gasto' || l.valor <= 0) return [];
  const R = reservas(L.filter(x => x.id !== l.id), cfg.ajustes), t = norm([l.descricao, l.local, l.categoria, l.sub, citada && l.obs].filter(Boolean).join(' | '));
  const iguais = L.filter(x => x.tipo === 'gasto' && x.categoria === l.categoria && x.id !== l.id), meses = new Set(iguais.map(x => x.data.slice(0, 7))).size || 1;
  const frequente = iguais.length / meses > 1.5; // remédio, mercado etc.: não pergunta a cada compra
  return cfg.categorias.filter(c => c.tipo === 'aplicacao' && R.get(c.nome)?.saldo > 0).map(c => {
    let p = 0;
    const cobre = (c.cobre || '').split(',').map(x => norm(x).trim()).filter(Boolean);
    for (const w of cobre) if (tem(t, w)) p = Math.max(p, 3 + 1 / cobre.length);
    for (const w of norm(c.nome).split(/[^a-z0-9]+/)) if (w.length > 2 && !PARAR.has(w) && tem(t, w)) p = Math.max(p, frequente && !citada && norm(l.categoria) === norm(c.nome) ? 0 : 4);
    if (citada && tem(t, norm(c.nome))) p = 5;
    return { nome: c.nome, saldo: R.get(c.nome).saldo, p };
  }).filter(x => x.p).sort((a, b) => b.p - a.p || b.saldo - a.saldo);
}
/** Liga o gasto à reserva, até onde ela alcança. nome vazio desfaz o vínculo. */
export function vincular(l, nome, L, ajustes) {
  const limpo = { ...l, reserva: '', usoReserva: 0, usoResgatado: 0, banco: l.tipo === 'gasto' ? '' : l.banco };
  if (!nome || l.tipo !== 'gasto' || l.valor <= 0) return limpo;
  const outros = L.filter(x => x.id !== l.id), r = reservas(outros, ajustes).get(nome);
  const usoReserva = Math.min(l.valor, Math.max(0, r?.saldo || 0)), usoResgatado = Math.min(usoReserva, Math.max(0, r?.naConta || 0));
  if (!usoReserva) return limpo;
  const b = new Map(); for (const x of outros) if (x.tipo === 'aplicacao' && x.categoria === nome) b.set(x.banco || '', (b.get(x.banco || '') || 0) + x.valor);
  return { ...limpo, reserva: nome, usoReserva, usoResgatado, banco: usoReserva > usoResgatado ? [...b].sort((p, q) => q[1] - p[1])[0]?.[0] || '' : '' };
}
