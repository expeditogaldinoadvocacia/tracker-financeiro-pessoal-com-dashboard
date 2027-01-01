// Análise crítica automática. Cada regra só fala quando os números sustentam.
import { MESES } from './padroes.js';
import { reservasPara } from './reservas.js';
import { filtrar, totais, agrupar, soma, ultimoMes, chaveMes, serieAnual } from './calc.js';
const R = v => (v / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const P = v => Math.round(v * 100) + '%';
const anterior = (ano, mes) => mes > 1 ? [ano, mes - 1] : [ano - 1, 12];

export function analisar(L, { ano, mes, perfil }, cfg, hoje) {
  const out = [], add = (nivel, titulo, texto, x = {}) => out.push({ nivel, titulo, texto, ...x });
  const A = filtrar(L, { ano, mes, perfil }), t = totais(A);
  if (!t.n) return { itens: [], economia: 0 };
  const quando = mes ? 'o mês' : 'o ano';
  const emCurso = mes ? hoje.startsWith(chaveMes(ano, mes)) : hoje.startsWith(String(ano));
  const flex = new Set(cfg.categorias.filter(c => c.tipo === 'gasto' && c.flex).map(c => c.nome));
  const cats = agrupar(A, 'gasto');

  if (t.sobra < 0) add('critico', 'Gastou mais do que ganhou', `Os gastos passaram os ganhos em ${R(-t.sobra)}, antes mesmo de aplicar. Foi dinheiro de reserva, de outro mês ou de dívida.`);
  else if (t.saldo < 0) add('atencao', 'O vermelho veio das aplicações, não dos gastos', `Sobraram ${R(t.sobra)} depois dos gastos, mas foram aplicados ${R(t.aplicacao)}. Para fechar no verde, o limite para aplicar era ${R(t.sobra)}.`);
  else add('bom', `${mes ? 'Mês' : 'Ano'} ${emCurso ? 'está' : 'fechou'} no verde`, `Depois de gastos e aplicações, ${emCurso ? 'há' : 'restaram'} ${R(t.saldo)}${t.ganho ? ` (${P(t.saldo / t.ganho)} do que entrou)` : ''}.`);

  if (t.ganho > 0 && t.sobra >= 0) {
    const p = t.sobra / t.ganho;
    add(p < .1 ? 'atencao' : p >= .2 ? 'bom' : 'info', `Você poupou ${P(p)} do que ganhou`, p < .1 ? 'Abaixo de 10%, qualquer imprevisto vira dívida. Veja abaixo onde cortar.' : p >= .2 ? 'Acima de 20%, uma referência comum de boa folga financeira.' : 'Entre 10% e 20%: razoável, com espaço para melhorar.');
  }

  if (t.reserva) add('bom', `${R(t.reserva)} dos gastos já estavam guardados`, `${[...new Set(A.filter(l => l.usoReserva).map(l => l.reserva))].join(', ')}. Esse dinheiro foi separado antes, então não pesa de novo no resultado ${mes ? 'do mês' : 'do ano'}.`);
  const semVinculo = A.filter(l => l.tipo === 'gasto' && !l.reserva && !l.semReserva && !l.semDia && reservasPara(l, L, cfg).length);
  if (semVinculo.length) add('atencao', `${semVinculo.length} ${semVinculo.length > 1 ? 'gastos podem' : 'gasto pode'} ter saído de uma reserva`, `${semVinculo.slice(0, 4).map(l => `${l.descricao || l.sub || l.categoria} (${R(l.valor)}) com ${reservasPara(l, L, cfg)[0].nome}`).join('; ')}. Abra o lançamento e escolha a reserva em “Pago com reserva”.`);

  let economia = 0;
  if (mes) {
    // Compara com a média dos 3 meses anteriores que tenham dados.
    const ant = []; let [a, m] = [ano, mes];
    for (let i = 0; i < 3; i++) { [a, m] = anterior(a, m); const X = filtrar(L, { ano: a, mes: m, perfil }); if (totais(X).n) ant.push(X); }
    if (ant.length) {
      const media = nome => ant.reduce((s, X) => s + soma(X.filter(l => l.tipo === 'gasto' && l.categoria === nome)), 0) / ant.length;
      const nomes = [...new Set([...cats.map(c => c.nome), ...ant.flatMap(X => agrupar(X, 'gasto').map(c => c.nome))])];
      const v = nomes.map(nome => { const uso = A.reduce((s, l) => s + (l.tipo === 'gasto' && l.categoria === nome ? l.usoReserva || 0 : 0), 0), x = (cats.find(c => c.nome === nome)?.valor || 0) - uso, md = media(nome); return { nome, x, md, d: x - md }; }).sort((p, q) => q.d - p.d);
      const base = ant.length > 1 ? `a média dos ${ant.length} meses anteriores` : 'o mês anterior';
      for (const c of v.filter(c => c.d > 10000 && c.x > c.md * 1.25).slice(0, 3)) {
        economia += c.d;
        add('atencao', c.md ? `${c.nome} subiu ${P(c.d / c.md)}` : `${c.nome} apareceu neste mês`, `Foram ${R(c.x)}; ${base} é ${R(c.md)}. Voltando ao normal, seriam ${R(c.d)} a menos.`, { cat: c.nome });
      }
      if (!emCurso) { const q = v[v.length - 1]; if (q && q.d < -10000) add('bom', `${q.nome} caiu ${P(-q.d / q.md)}`, `Foram ${R(q.x)}; ${base} é ${R(q.md)}.`, { cat: q.nome }); }
      const fixas = nomes.filter(n => !flex.has(n) && ant.length === 3 && ant.every(X => X.some(l => l.tipo === 'gasto' && l.categoria === n)) && !cats.some(c => c.nome === n));
      if (fixas.length) add('info', 'Contas que costumam aparecer e não foram lançadas', `${fixas.join(', ')}. Se já pagou, registre para o resultado ficar correto.`);
    }
  } else {
    const S = serieAnual(L, ano, perfil), com = S.map((x, i) => ({ ...x, m: i })).filter(x => x.n);
    const neg = com.filter(x => x.saldo < 0), soGasto = neg.filter(x => x.sobra < 0);
    if (neg.length) add(soGasto.length > 2 ? 'critico' : 'atencao', `${neg.length} de ${com.length} meses no vermelho`, `${neg.map(x => MESES[x.m]).join(', ')}. ${soGasto.length ? `Só ${soGasto.map(x => MESES[x.m]).join(', ')} ${soGasto.length > 1 ? 'gastaram' : 'gastou'} mais do que ganhou; nos demais, o valor aplicado passou do que sobrou.` : 'Em todos eles havia sobra; o valor aplicado é que passou dela.'}`);
    if (com.length > 2) {
      const g = [...com].sort((p, q) => q.gasto - p.gasto), r = [...com].sort((p, q) => p.ganho - q.ganho);
      add('info', `${MESES[g[0].m]} foi o mês mais caro`, `${R(g[0].gasto)} em gastos, contra média de ${R(t.gasto / com.length)}. O mais leve foi ${MESES[g[g.length - 1].m]}, com ${R(g[g.length - 1].gasto)}.`);
      if (r[0].ganho < t.ganho / com.length * .7) add('atencao', 'Sua renda oscila bastante', `Foi de ${R(r[0].ganho)} (${MESES[r[0].m]}) a ${R(r[r.length - 1].ganho)} (${MESES[r[r.length - 1].m]}). Planeje as contas fixas pelo mês mais fraco, não pela média de ${R(t.ganho / com.length)}.`);
    }
    const um = ultimoMes(L, ano), B = totais(filtrar(L, { ano: ano - 1, ate: um, perfil }));
    if (B.n && B.gasto) { const d = t.gasto - B.gasto; add(d > 0 ? 'atencao' : 'bom', `Gastos ${d > 0 ? 'subiram' : 'caíram'} ${P(Math.abs(d) / B.gasto)} sobre ${ano - 1}`, `${R(t.gasto)} contra ${R(B.gasto)}, comparando os mesmos meses (até ${MESES[um - 1]}).`); }
  }

  for (const c of cats) { const lim = cfg.limites?.[c.nome]; if (mes && lim) { if (c.valor > lim) add('critico', `Limite de ${c.nome} estourado`, `${R(c.valor)} de um limite de ${R(lim)}: ${R(c.valor - lim)} acima.`, { cat: c.nome }); else if (c.valor > lim * .8) add('atencao', `${c.nome} já usou ${P(c.valor / lim)} do limite`, `Restam ${R(lim - c.valor)}.`, { cat: c.nome }); } }

  const outros = cats.find(c => /^outros/i.test(c.nome));
  if (outros && t.gasto && outros.valor / t.gasto > .12) add('atencao', `${P(outros.valor / t.gasto)} dos gastos estão em “${outros.nome}”`, `São ${R(outros.valor)} sem destino claro. Diga no comando de voz o que era e onde foi: é o primeiro passo para cortar.`, { cat: outros.nome });

  const miudos = A.filter(l => l.tipo === 'gasto' && flex.has(l.categoria) && l.valor > 0 && l.valor <= 3000);
  if (miudos.length >= 10) add('info', `${miudos.length} gastos pequenos somaram ${R(soma(miudos))}`, `Compras de até R$ 30,00, em média ${R(soma(miudos) / miudos.length)} cada. ${mes ? `Nesse ritmo, são ${R(soma(miudos) * 12)} por ano.` : ''}`.trim());

  const locais = agrupar(A.filter(l => l.local && flex.has(l.categoria)), 'gasto', 'local')[0];
  if (locais && locais.valor > 5000) { const n = A.filter(l => l.local === locais.nome && l.tipo === 'gasto').length; add('info', `Onde você mais gastou: ${locais.nome}`, `${R(locais.valor)} em ${n} ${n > 1 ? 'compras' : 'compra'}.`); }

  const fontes = agrupar(A, 'ganho');
  if (fontes[0] && t.ganho && fontes.length > 1 && fontes[0].valor / t.ganho > .7) add('info', `${P(fontes[0].valor / t.ganho)} da renda vem de ${fontes[0].nome}`, 'Concentração alta: uma reserva de emergência protege se essa fonte atrasar.');
  const emp = A.filter(l => l.tipo === 'ganho' && /^empr[eé]stimo/i.test(l.categoria));
  if (soma(emp) > 0) add('atencao', 'Empréstimo não é renda', `${R(soma(emp))} entraram como empréstimo. Sem eles, o resultado seria ${R(t.saldo - soma(emp))}.`);

  // Mesmo valor quebrado no cartão e em outra categoria no mesmo mês: possível lançamento em dobro.
  const dup = [];
  for (let m = 1; m <= 12; m++) if (!mes || m === mes) {
    const G = A.filter(l => l.tipo === 'gasto' && l.data.startsWith(chaveMes(ano, m)) && l.valor > 0);
    const cart = G.filter(l => /^cart[aã]o/i.test(l.categoria)).map(l => l.valor);
    for (const l of G) if (!/^cart[aã]o/i.test(l.categoria) && l.valor % 100 && cart.includes(l.valor)) dup.push(`${R(l.valor)} em ${l.categoria}${mes ? '' : ` (${MESES[m - 1]})`}`);
    const vistos = new Set();
    for (const l of G) if (!l.semDia && !l.repetido) { const k = [l.data, l.valor, l.categoria, l.local].join('|'); if (vistos.has(k)) dup.push(`${R(l.valor)} em ${l.categoria}, duas vezes em ${l.data.slice(8)}/${l.data.slice(5, 7)}`); vistos.add(k); }
  }
  if (dup.length) add('atencao', 'Possível lançamento em dobro', `${dup.slice(0, 6).join('; ')}. O mesmo valor aparece duas vezes${dup.some(d => !d.includes('duas vezes')) ? ', uma delas no cartão' : ''}. Confira.`);

  if (mes && emCurso) {
    const dia = +hoje.slice(8), total = new Date(ano, mes, 0).getDate(), v = soma(A.filter(l => l.tipo === 'gasto' && flex.has(l.categoria)));
    if (dia >= 7 && dia < total) add('info', `Projeção dos gastos variáveis: ${R(v / dia * total)}`, `No ritmo dos primeiros ${dia} dias (${R(v)} até agora).`);
  }
  // Meta simples: 15% a menos nas categorias em que dá para escolher.
  const cort = cats.filter(c => flex.has(c.nome) && c.valor > 0).slice(0, 4);
  if (cort.length) {
    const s = cort.reduce((x, c) => x + c.valor, 0), corte = s * .15;
    economia = Math.max(economia, corte);
    add('economia', `Meta: economizar ${R(corte)}${mes ? ' por mês' : ' no ano'}`, `Cortando 15% de ${cort.map(c => c.nome).join(', ')}, que somaram ${R(s)}.${mes ? ` Em um ano, ${R(corte * 12)}.` : ''}`);
  }
  const sem = A.filter(l => l.tipo !== 'movimentacao' && !l.forma && !(l.id || '').startsWith('p26-')).length;
  if (sem) add('info', `${sem} ${sem > 1 ? 'lançamentos' : 'lançamento'} sem forma de pagamento`, `Complete para saber ao certo quanto deve haver em espécie e em cada conta n${quando === 'o mês' ? 'o mês' : 'o ano'}.`);
  const ordem = { critico: 0, atencao: 1, economia: 2, bom: 3, info: 4 };
  const [primeiro, ...resto] = out;
  return { itens: [primeiro, ...resto.sort((p, q) => ordem[p.nivel] - ordem[q.nivel])], economia };
}
