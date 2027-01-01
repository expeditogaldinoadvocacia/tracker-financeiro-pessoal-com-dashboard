// Procura um lançamento que pareça ser o mesmo, ainda que dito com outras palavras.
import { norm } from './parser.js';
const VAZIAS = new Set('de do da dos das no na com para pra restaurante loja conta pagamento compra'.split(' '));
const pal = s => norm(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !VAZIAS.has(w));
/** 1 parecidos, -1 diferentes, 0 falta informação */
const textos = (a, b) => { const x = pal(a), y = pal(b); if (!x.length || !y.length) return 0; return x.some(w => y.some(v => v === w || (w.length > 4 && v.length > 4 && (v.startsWith(w.slice(0, 5)) || w.startsWith(v.slice(0, 5)))))) ? 1 : -1; };
const dias = (a, b) => Math.abs(new Date(a + 'T12:00') - new Date(b + 'T12:00')) / 864e5;
const cartao = c => /^cartao/.test(norm(c));

export function semelhante(n, L) {
  let melhor = null, mp = 0;
  const doGrupo = L.filter(l => l.tipo === n.tipo && l.categoria === n.categoria && (l.sub || '') === (n.sub || ''));
  const meses = new Set(doGrupo.map(l => l.data.slice(0, 7))).size, porMes = doGrupo.length / (meses || 1);
  const mensal = meses > 1 && porMes <= 1.3 && n.tipo !== 'movimentacao';
  const habito = n.local && new Set(L.filter(l => !l.semDia && textos(l.local, n.local) > 0 && dias(l.data, n.data) <= 60).map(l => l.data)).size >= 3;
  for (const l of L) {
    if (l.id === n.id || l.tipo !== n.tipo || (l.valor < 0) !== (n.valor < 0)) continue;
    const mesmoMes = l.data.slice(0, 7) === n.data.slice(0, 7), semDia = l.semDia || n.semDia, d = semDia ? (mesmoMes ? 1 : 99) : dias(l.data, n.data);
    const dv = Math.abs(l.valor - n.valor), rel = dv / Math.max(Math.abs(l.valor), Math.abs(n.valor)), mesmaCat = l.categoria === n.categoria;
    let p = 0, motivo = '';
    if (n.tipo === 'movimentacao') { if (mesmaCat && !dv && d <= 2 && l.conta === n.conta && l.destino === n.destino) p = 10; }
    else {
      const loc = textos(l.local, n.local), des = textos(l.descricao, n.descricao);
      // Conta que só vem uma vez por mês e já foi lançada neste mês, mesmo com valor um pouco diferente.
      if (mensal && mesmaCat && mesmoMes && (l.sub || '') === (n.sub || '') && rel <= .1 && loc >= 0 && des >= 0) { p = 9; motivo = 'esta conta costuma vir uma vez por mês'; }
      // A mesma compra no cartão e em outra categoria.
      if (cartao(l.categoria) !== cartao(n.categoria) && !dv && n.valor % 100 && (semDia ? mesmoMes : d <= 40)) { p = 9; motivo = 'o mesmo valor está em outra seção, e uma delas é o cartão'; }
      if (d <= 7 && !(habito && d > 0 && !semDia)) {
        let q = !dv ? 5 : rel <= .025 || dv <= 100 ? 3 : rel <= .1 ? 1 : -9;
        q += semDia ? 1 : d === 0 ? 3 : d <= 2 ? 1.5 : -2;
        q += mesmaCat ? 2 : 0;
        q += (loc < 0 ? -5 : loc * 3) + (des > 0 ? 2 : des < 0 ? (loc > 0 ? -1 : -2) : 0);
        if (mesmaCat && l.sub && n.sub && l.sub !== n.sub) q -= 4;
        if (l.perfil && n.perfil && l.perfil !== n.perfil) q -= 1;
        if (l.forma && n.forma && l.forma !== n.forma) q -= .5;
        if (q >= 8 && q > p) { p = q; motivo = !dv ? 'mesmo valor' : 'valor quase igual'; if (d === 0) motivo += ' no mesmo dia'; else if (semDia) motivo += ' no mesmo mês'; else motivo += `, com ${d} ${d > 1 ? 'dias' : 'dia'} de diferença`; }
      }
    }
    if (p > mp) { mp = p; melhor = { l, motivo: motivo || 'mesma movimentação' }; }
  }
  return melhor;
}
