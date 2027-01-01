import { todos, gravar, limpar, meta, setMeta } from './db.js';
import { sincronizar, chamar, urlValida } from './sync.js';
import { interpretar, classificar, centavos, norm } from './parser.js';
import { PADRAO, FORMAS, CONTAS, TIPOS, TIPO1, MESES } from './padroes.js';
import * as C from './calc.js';
import { analisar } from './insights.js';
import { reservas, reservasPara, vincular } from './reservas.js';
import { semelhante } from './semelhantes.js';
import { esc, colunas, barras } from './graficos.js';
import * as Acesso from './acesso.js';

const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
const R = v => (v / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace('-', '−');
const sinal = v => (v > 0 ? '+' : '') + R(v);
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const COR = { ganho: '--ganho', gasto: '--gasto', aplicacao: '--aplic', movimentacao: '--mov' };
const SIMB = { critico: '!', atencao: '!', bom: '✓', economia: '$', info: 'i' };
const MOVS = { 'Saque': ['pf', 'especie'], 'Depósito em conta': ['especie', 'pf'], 'Transferência entre contas': ['pj', 'pf'], 'Pagamento de fatura': ['pf', 'cartao'], 'Resgate de aplicação': ['aplicacao', 'pf'] };
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>';
const S = { tela: 'inicio', ano: +hoje().slice(0, 4), mes: +hoje().slice(5, 7), perfil: '', L: [], cfg: {}, tipoCat: 'gasto', pend: [], busca: '', fTipo: '', fForma: '', fConta: '', limite: 60, cmp: 'mes', b: null, dentro: false, sync: 'local', aba: 'geral', filtros: false, verRes: false };

// ---------- dados ----------
async function carregar() {
  S.L = (await todos('lanc')).filter(l => !l.excluido);
  const c = Object.fromEntries((await todos('config')).map(x => [x.k, x.v]));
  S.cfg = { ...PADRAO, ...c };
  S.cfg.categorias = S.cfg.categorias.map(x => { const p = PADRAO.categorias.find(q => q.tipo === x.tipo && q.nome === x.nome); return { ...x, palavras: [p?.palavras, x.palavras].filter(Boolean).join(',') }; });
  const tem = new Set(S.cfg.categorias.map(x => x.tipo + x.nome));
  for (const l of S.L) if (l.tipo !== 'movimentacao' && !tem.has(l.tipo + l.categoria)) { tem.add(l.tipo + l.categoria); S.cfg.categorias.push({ tipo: l.tipo, nome: l.categoria, subs: [] }); }
}
async function salvarCfg(k, v) { await gravar('config', { k, v, updatedAt: Date.now(), sujo: 1 }); await carregar(); agendar(); }
const categoriasLimpas = () => S.cfg.categorias.map(x => { const p = PADRAO.categorias.find(q => q.tipo === x.tipo && q.nome === x.nome)?.palavras; return { ...x, palavras: p && x.palavras.startsWith(p) ? x.palavras.slice(p.length + 1) : x.palavras || '' }; });
async function salvar(itens) {
  const t = Date.now();
  await gravar('lanc', [].concat(itens).map(({ falta, certeza, fatura, daReserva, ...l }) => ({ ...l, updatedAt: Math.max(t, (l.updatedAt || 0) + 1), sujo: 1 })));
  await carregar(); agendar();
}
const novoId = () => crypto.randomUUID();
/** Pagar a fatura quita primeiro as compras no crédito já lançadas; só a diferença vira gasto novo. */
function desdobrarFatura(l) {
  if (!l.fatura || l.valor <= 0) return [l];
  const aberto = Math.max(0, -C.fluxo(S.L).cartao), q = Math.min(aberto, l.valor), r = [];
  if (q) r.push({ ...l, tipo: 'movimentacao', categoria: 'Pagamento de fatura', destino: 'cartao', valor: q, perfil: '', descricao: '', falta: l.falta.filter(f => f === 'conta') });
  if (l.valor - q) r.push({ ...l, valor: l.valor - q, descricao: q ? 'Fatura: itens não lançados antes' : 'Fatura' });
  return r;
}
function historico() {
  const c = new Map();
  for (const l of S.L) for (const k of [l.local, l.descricao]) if (k) { const q = l.tipo + '|' + norm(k); (c.get(q) || c.set(q, {}).get(q))[l.categoria] = ((c.get(q)[l.categoria]) || 0) + 1; }
  return new Map([...c].map(([k, v]) => [k, Object.entries(v).sort((a, b) => b[1] - a[1])[0][0]]));
}

// ---------- sincronização ----------
let timer, rodando;
function agendar(ms = 1200) {
  clearTimeout(timer); timer = setTimeout(sinc, ms);
  navigator.serviceWorker?.ready.then(r => r.sync?.register('enviar')).catch(() => {});
}
async function sinc(avisar) {
  if (rodando) return agendar(2000);
  if (!await meta('url')) { S.sync = 'local'; return pintarNuvem(); }
  if (!navigator.onLine) { S.sync = 'offline'; return pintarNuvem(); }
  rodando = true; S.sync = 'indo'; pintarNuvem();
  try {
    const r = await sincronizar();
    S.sync = r.estado; if (r.mudou) { await carregar(); if (S.dentro && !dlg.open) render(true); }
    if (r.antigo && !S.avisouServidor) { S.avisouServidor = true; toast('O código da planilha está desatualizado: cole a versão nova para guardar reservas e repetições.'); }
    else if (avisar === true) toast(r.mudou ? `Sincronizado. Itens recebidos: ${r.mudou}.` : 'Tudo sincronizado.');
  } catch (e) { S.sync = e.codigo === 'login' ? 'login' : navigator.onLine ? 'erro' : 'offline'; if (avisar === true) toast(e.message); }
  rodando = false; pintarNuvem();
}
const NUVEM = { local: ['', 'Só neste aparelho'], offline: ['', 'Sem internet'], indo: ['', 'Sincronizando'], ok: ['ok', 'Sincronizado'], erro: ['erro', 'Falha ao sincronizar'], login: ['erro', 'Entrar de novo'] };
async function pintarNuvem() {
  const el = $('.nuvem'); if (!el) return;
  const [c, t] = NUVEM[S.sync]; if (!el.innerHTML) { el.className = 'nuvem ' + c; el.innerHTML = `<i></i>${t}`; }
  const p = (await todos('lanc')).filter(l => l.sujo).length;
  el.className = 'nuvem ' + c; el.innerHTML = `<i></i>${t}${p && S.sync !== 'local' && S.sync !== 'indo' ? ` · ${p} a enviar` : ''}`;
}

// ---------- telas ----------
const anos = () => [...new Set([+hoje().slice(0, 4), ...S.cfg.anos, ...S.L.map(C.anoDe)])].sort();
const nomePeriodo = (a, m) => m ? `${MESES[m - 1]} de ${a}` : `Ano de ${a}`;
const fichas = (itens, act) => `<div class="fitas">${itens.map(([v, t, on, vazio]) => `<button class="ficha${vazio ? ' vazio' : ''}" aria-pressed="${!!on}" data-act="${act}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
const SETA = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
const vizinho = d => { let a = S.ano, m = S.mes; if (!m) a += d; else if ((m += d) < 1) { m = 12; a--; } else if (m > 12) { m = 1; a++; } return anos().includes(a) ? [a, m] : null; };
function topo() {
  return `<div class="topo"><div><div class="marca"><b>Meu Financeiro</b><button class="nuvem" data-act="sinc"></button></div>
  ${S.tela === 'mais' ? '' : `<div class="periodo"><button data-act="passo" data-v="-1" aria-label="${S.mes ? 'Mês' : 'Ano'} anterior" ${vizinho(-1) ? '' : 'disabled'}>${SETA(-1)}</button><button class="qual" data-act="periodo" aria-label="Escolher mês ou ano: ${nomePeriodo(S.ano, S.mes)}">${nomePeriodo(S.ano, S.mes)}<small>trocar</small></button><button data-act="passo" data-v="1" aria-label="${S.mes ? 'Próximo mês' : 'Próximo ano'}" ${vizinho(1) ? '' : 'disabled'}>${SETA(1)}</button></div>`
    + fichas([['', 'Tudo', !S.perfil], ['Pessoal', 'Pessoal', S.perfil === 'Pessoal'], ...(S.cfg.empresas.length > 1 ? [['*emp', 'Todas as empresas', S.perfil === '*emp']] : []), ...S.cfg.empresas.map(e => [e, e, S.perfil === e])], 'perfil')}</div></div>`;
}
const NAV = [['inicio', 'Início', 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'], ['lista', 'Lançamentos', 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'], null, ['analise', 'Análise', 'M4 20V10M10 20V4M16 20v-7M22 20H2'], ['mais', 'Ajustes', 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0']];
const nav = () => `<nav class="nav">${NAV.map(n => n ? `<button data-act="tela" data-v="${n[0]}" ${S.tela === n[0] ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${n[2]}"/></svg>${n[1]}</button>` : `<button class="mic" data-act="voz" aria-label="Falar lançamento">${MIC}</button>`).join('')}</nav>`;

function render(manter) {
  const y = scrollY;
  app.innerHTML = topo() + `<main>${{ inicio, lista, analise, mais }[S.tela]()}</main>` + nav();
  for (const f of app.querySelectorAll('.fitas')) { const a = f.querySelector('[aria-pressed=true]'); if (a) f.scrollLeft = a.offsetLeft - f.clientWidth / 2 + a.clientWidth / 2; }
  scrollTo(0, manter ? y : 0); pintarNuvem();
}
const doPeriodo = (ano = S.ano, mes = S.mes) => C.filtrar(S.L, { ano, mes, perfil: S.perfil });
const delta = (a, b, ref) => { const p = b && Math.round((a - b) / Math.abs(b) * 100); return !b || !a ? '' : `<span>${p ? `${Math.abs(p)}% ${p > 0 ? 'a mais' : 'a menos'} que` : 'Igual a'} ${ref}</span>`; };

function inicio() {
  const L = doPeriodo(), t = C.totais(L), { ano, mes } = S;
  const [aa, am] = mes ? (mes > 1 ? [ano, mes - 1] : [ano - 1, 12]) : [ano - 1, 0];
  const um = C.ultimoMes(S.L, ano) || 12, ant = C.totais(mes ? doPeriodo(aa, am) : C.filtrar(S.L, { ano: aa, ate: um, perfil: S.perfil }));
  const ref = mes ? MESES[am - 1].toLowerCase() : `${aa}`, emCurso = hoje().startsWith(mes ? C.chaveMes(ano, mes) : String(ano));
  const estado = !t.n ? ['neutro', 'Sem lançamentos'] : t.saldo >= 0 ? ['verde', `✓ ${emCurso ? 'No verde até agora' : 'Fechou no verde'}`] : ['vermelho', `✗ ${emCurso ? 'No vermelho até agora' : 'Fechou no vermelho'}`];
  let h = '';
  if (!S.L.length) h += `<div class="carta largo vazio-msg"><b>Nenhum lançamento ainda</b><p>Toque no microfone e diga, por exemplo: “gastei 45 reais de almoço no Sabor Caseiro, no pix da conta PF”. Para trazer os dados de 2026, conecte a planilha em Ajustes.</p><button class="btn p" data-act="conectar">Conectar planilha</button></div>`;
  h += `<section class="carta status"><span class="selo ${estado[0]}">${estado[1]}</span><span class="sub">Saldo ${mes ? 'de' : 'do'} ${nomePeriodo(ano, mes).toLowerCase()}${S.perfil ? ' · ' + esc(S.perfil === '*emp' ? 'Empresas' : S.perfil) : ''}</span><span class="grande">${R(t.saldo)}</span>
    <div class="conta">${['ganho', 'gasto', 'aplicacao'].map(k => `<button class="tijolo" style="--c:var(${COR[k]})" data-act="verTipo" data-v="${k}"><span>${TIPOS[k]}</span><b>${R(t[k])}</b>${delta(t[k], ant[k], ref)}</button>`).join('')}</div>${t.reserva ? `<p class="sub" style="margin-top:8px">${R(t.reserva)} dos gastos saíram de reservas já guardadas e não descontam de novo do saldo.</p>` : ''}</section>`;
  h += `<section class="carta rapido"><h2>Registrar</h2><div class="tres">${[['gasto', 'Gastei', '−'], ['ganho', 'Recebi', '+'], ['aplicacao', 'Guardei', '↓']].map(([k, n, x]) => `<button style="--c:var(${COR[k]})" data-act="novo" data-v="${k}"><i aria-hidden="true">${x}</i>${n}</button>`).join('')}</div><p class="sub">Ou toque no microfone e diga: “gastei 45 reais de almoço no pix”.</p></section>`;
  h += ondeEsta(L);
  const an = analisar(S.L, { ano, mes, perfil: S.perfil }, S.cfg, hoje());
  if (an.itens.length) h += `<section class="carta"><header><h2>O que merece atenção</h2><button class="btn mini" data-act="aba" data-v="geral">Ver tudo</button></header>${an.itens.slice(0, 2).map(insight).join('')}</section>`;
  const cats = C.agrupar(L, 'gasto');
  if (cats.length) h += `<section class="carta"><header><h2>Maiores gastos</h2><button class="btn mini" data-act="aba" data-v="geral">Ver todos</button></header>${barras(cats.slice(0, 5).map(c => ({ ...c, acao: `data-act="cat" data-v="${esc(c.nome)}" data-t="gasto"` })), COR.gasto, R)}</section>`;
  const res = [...reservas(S.L, S.cfg.ajustes).values()].filter(r => r.guardado || r.usado || r.saldo).sort((a, b) => b.saldo - a.saldo);
  if (res.length) h += `<section class="carta"><header><h2>Dinheiro guardado</h2><b class="num">${R(res.reduce((s, r) => s + r.saldo, 0))}</b></header>${barras((S.verRes ? res : res.slice(0, 5)).map(r => ({ nome: r.nome, valor: r.saldo, dica: `${r.nome}\nGuardado: ${R(r.guardado + r.ajuste)}\nUsado: ${R(r.usado)}\nDisponível: ${R(r.saldo)}`, acao: `data-act="reserva" data-v="${esc(r.nome)}"` })), '--aplic', R)}${res.length > 5 ? `<button class="btn mini" style="width:100%;margin-top:8px" data-act="verRes">${S.verRes ? 'Mostrar menos' : `Mostrar todas (${res.length})`}</button>` : ''}<p class="sub" style="margin-top:8px">Total de hoje em cada reserva. Toque para ver ou corrigir.</p></section>`;
  const rec_ = ordenar(L).slice(0, 5);
  if (rec_.length) h += `<section class="carta"><header><h2>Últimos lançamentos</h2><button class="btn mini" data-act="verTipo" data-v="">Ver todos</button></header>${rec_.map(item).join('')}</section>`;
  return h;
}
const ordenar = L => [...L].sort((a, b) => b.data.localeCompare(a.data) || (a.semDia && b.semDia ? a.id.localeCompare(b.id) : b.updatedAt - a.updatedAt));
function porCategoria() {
  const { ano, mes } = S, L = doPeriodo(), t = C.totais(L), [aa, am] = mes ? (mes > 1 ? [ano, mes - 1] : [ano - 1, 12]) : [ano - 1, 0], um = C.ultimoMes(S.L, ano) || 12, ref = mes ? nomePeriodo(aa, am).toLowerCase() : `mesmos meses de ${aa}`;
  const cats = C.agrupar(L, S.tipoCat), antL = mes ? doPeriodo(aa, am) : C.filtrar(S.L, { ano: aa, ate: um, perfil: S.perfil }), antes = new Map(C.agrupar(antL, S.tipoCat).map(x => [x.nome, x.valor]));
  return `<section class="carta"><header><h2>Por categoria</h2></header><div class="seg" style="margin-bottom:10px">${segTipo()}</div>
    ${cats.length ? barras(cats.map(c => ({ ...c, antes: antes.size ? antes.get(c.nome) || 0 : null, dica: `${c.nome}\n${R(c.valor)}${antes.size ? `\n${ref}: ${R(antes.get(c.nome) || 0)}` : ''}`, acao: `data-act="cat" data-v="${esc(c.nome)}" data-t="${S.tipoCat}"` })), COR[S.tipoCat], R) + `<div class="opc"><b>Total de ${TIPOS[S.tipoCat].toLowerCase()}</b><b class="num">${R(t[S.tipoCat])}</b></div><p class="sub">Toque em uma categoria para ver os lançamentos.${antes.size ? ` Traço cinza: ${ref}.` : ''}</p>` : '<p class="vazio-msg">Nada aqui neste período.</p>'}</section>`;
}
const segTipo = () => ['ganho', 'gasto', 'aplicacao'].map(k => `<button aria-pressed="${S.tipoCat === k}" data-act="tipoCat" data-v="${k}">${TIPOS[k]}</button>`).join('');
function tabelas() {
  const { ano, mes } = S; let h = `<section class="carta largo"><header><h2>Resumo anual ${ano}</h2></header>${resumoAnual(ano)}<p class="sub" style="margin-top:8px">Toque em um mês para abri-lo.</p></section>`;
  const perf = C.agrupar(C.filtrar(S.L, { ano, mes }), 'gasto', 'perfil');
  h += `<section class="carta"><header><h2>Pessoal e empresa</h2></header>${tab(['Perfil', 'Ganhos', 'Gastos', 'Saldo'], ['Pessoal', ...S.cfg.empresas, ...perf.map(p => p.nome)].filter((x, i, a) => x && a.indexOf(x) === i).map(p => { const x = C.totais(C.filtrar(S.L, { ano, mes, perfil: p })); return [p, R(x.ganho), R(x.gasto), cor(x.saldo)]; }), i => '')}<p class="sub" style="margin-top:8px">${nomePeriodo(ano, mes)}. O saldo já desconta as aplicações.</p></section>`;
  const inv = C.porBanco(S.L);
  if (inv.length) h += `<section class="carta"><header><h2>Aplicações por banco</h2></header>${barras(inv.map(b => ({ nome: b.nome || 'Banco não informado', valor: b.valor, acao: `data-act="banco" data-v="${esc(b.nome)}"` })), '--aplic', R)}</section>`;
  return h;
}
const cor = v => `<span class="${v < 0 ? 'neg' : v ? 'pos' : ''}">${R(v)}</span>`;
const tab = (cab, lin, attr = () => '', total) => { const h = tabela(cab, lin, attr, total); return innerWidth < 560 && cab.length > 3 ? h.replace(/R\$\s/g, '').replace('class="tab"', 'class="tab densa"') : h; }; // no celular, tabelas largas omitem o "R$"
const tabela = (cab, lin, attr, total) => `<div class="tab"><table><thead><tr>${cab.map((c, i) => `<th class="${i ? 'n' : ''}">${c}</th>`).join('')}</tr></thead><tbody>${lin.map((l, j) => `<tr ${total != null && j >= total ? 'class="total"' : ''} ${attr(j)}>${l.map((c, i) => `<td class="${i ? 'n' : ''}">${i || String(c).startsWith('<') ? c : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
function ondeEsta(L) {
  const f = C.fluxo(L), fim = C.fimDoPeriodo(S.ano, S.mes), fut = fim > hoje(), sal = C.saldosEm(S.L, S.cfg.saldos, fut ? '9999' : fim), T = '<header><h2>Quanto devo ter</h2>';
  if (!S.cfg.saldos) return !S.L.length ? '' : `<section class="carta">${T}</header><p class="sub" style="margin-bottom:12px">Diga quanto você tem hoje em espécie e nas contas. Depois disso, o aplicativo calcula sozinho quanto deve haver em cada lugar.</p><button class="btn p" style="width:100%" data-act="saldos">Informar quanto tenho hoje</button></section>`;
  const mv = v => v ? `${sinal(v)} no período` : 'sem movimento no período', lin = (n, k, b) => `<div class="lugar${b ? ' forte' : ''}"><span><b>${n}</b><span class="sub">${mv(k.reduce((s, x) => s + f[x], 0))}</span></span><b class="num ${sal && k.reduce((s, x) => s + sal[x], 0) < 0 ? 'neg' : ''}">${sal ? R(k.reduce((s, x) => s + sal[x], 0)) : '–'}</b></div>`;
  return `<section class="carta">${T}<button class="btn mini" data-act="saldos">Corrigir</button></header>${lin('Em espécie', ['especie'])}${lin('Conta PF', ['pf'])}${lin('Conta PJ', ['pj'])}${lin('Total nas contas', ['pf', 'pj'], 1)}${lin('Total geral', ['especie', 'pf', 'pj'], 1)}${f.cartao || sal?.cartao ? lin('Cartão de crédito a pagar', ['cartao']) : ''}
  ${!sal ? `<p class="sub" style="margin-top:8px">Os saldos começam em ${dataBr(S.cfg.saldos.data)}; antes disso não há como calcular.</p>` : f[''] ? `<button class="opc" data-act="semForma"><span><b>${R(Math.abs(f['']))} sem conta informada</b><span class="sub" style="display:block">Não entra nesta soma. Toque para completar.</span></span><span aria-hidden="true">›</span></button>` : ''}</section>`;
}
const graficoAno = (ano, mes) => { const s = C.serieAnual(S.L, ano, S.perfil); return colunas({ rot: MESES.map(m => m.slice(0, 3)), marca: mes - 1, largura: innerWidth < 640 ? 440 : 900, altura: innerWidth < 640 ? 230 : 260, series: ['ganho', 'gasto', 'aplicacao'].map(k => ({ nome: TIPOS[k], cor: COR[k], v: s.map(x => x[k]) })), dica: i => `${MESES[i]} de ${ano}\n${['ganho', 'gasto', 'aplicacao'].map(k => `${TIPOS[k]}: ${R(s[i][k])}`).join('\n')}\nSaldo: ${R(s[i].saldo)}`, acao: i => `data-act="mes" data-v="${i + 1}"` }); };
function resumoAnual(ano) {
  const s = C.serieAnual(S.L, ano, S.perfil), t = C.totais(C.filtrar(S.L, { ano, perfil: S.perfil })), n = s.filter(x => x.n).length || 1;
  const st = x => x.n ? (x.saldo >= 0 ? '<span class="pos">✓ Verde</span>' : '<span class="neg">✗ Vermelho</span>') : '–';
  const u = t.reserva ? x => [R(x.reserva)] : () => [];
  if (innerWidth < 560) { // no celular o que importa cabe sem arrastar: mês, saldo, ganhos, gastos e aplicações
    const m = x => x.n ? `<span class="${x.saldo >= 0 ? 'pos' : 'neg'}">${x.saldo >= 0 ? '✓' : '✗'} ${R(x.saldo)}</span>` : '–', k = ['ganho', 'gasto', 'aplicacao', ...(t.reserva ? ['reserva'] : [])], l = (n, x) => [n, m(x), ...k.map(q => R(x[q]))];
    return tab(['Mês', 'Saldo', 'Ganhos', 'Gastos', 'Aplic.', ...(t.reserva ? ['Reservas'] : [])], [...s.map((x, i) => l(MESES[i].slice(0, 3), x)), l('Total', t), ['Média', R(t.saldo / n), ...k.map(q => R(t[q] / n))]], i => i < 12 ? `data-act="mes" data-v="${i + 1}"` : '', 12);
  }
  return tab(['Mês', 'Ganhos', 'Gastos', 'Aplicações', ...(t.reserva ? ['De reservas'] : []), 'Saldo', 'Status'], [...s.map((x, i) => [MESES[i], R(x.ganho), R(x.gasto), R(x.aplicacao), ...u(x), cor(x.saldo), st(x)]), ['Total anual', R(t.ganho), R(t.gasto), R(t.aplicacao), ...u(t), cor(t.saldo), st(t)], [`Média (${n} ${n > 1 ? 'meses' : 'mês'})`, ...['ganho', 'gasto', 'aplicacao', ...(t.reserva ? ['reserva'] : []), 'saldo'].map(k => R(t[k] / n)), '']], i => i < 12 ? `data-act="mes" data-v="${i + 1}"` : '', 12);
}
const insight = i => `<${i.cat ? `button data-act="cat" data-t="gasto" data-v="${esc(i.cat)}"` : 'div'} class="ins ${i.nivel}"><span class="ic" aria-hidden="true">${SIMB[i.nivel]}</span><span><b>${esc(i.titulo)}</b><p>${esc(i.texto)}</p></span></${i.cat ? 'button' : 'div'}>`;
const dataBr = d => d.split('-').reverse().join('/');
function linha(l) {
  const mov = l.tipo === 'movimentacao', tit = mov ? l.categoria : l.descricao || l.local || l.categoria;
  const det = mov ? `${nomeConta(l.conta)} → ${nomeConta(l.destino)}` : [l.categoria + (l.sub ? ` (${l.sub})` : ''), l.descricao && l.local, FORMAS[l.forma], ['pf', 'pj'].includes(l.conta) && CONTAS[l.conta], l.tipo === 'aplicacao' && l.banco, l.usoReserva && `reserva ${l.reserva}`, l.perfil !== 'Pessoal' && l.perfil].filter((x, i) => x && !(i === 0 && tit === l.categoria && !l.sub)).join(' · ');
  return `<button class="lanc" style="--c:var(${COR[l.tipo]})" data-act="editar" data-v="${esc(l.id)}"><i></i><span><b>${esc(tit)}</b><span class="sub">${esc(det)}</span></span><span class="val">${l.tipo === 'ganho' ? '+' : ''}${R(l.tipo === 'ganho' || mov ? l.valor : -l.valor)}</span></button>`;
}
const LIXO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5"/></svg>';
const item = l => `<div class="item">${linha(l)}<button class="lixo" data-act="excluir" data-v="${esc(l.id)}" aria-label="Excluir ${esc(l.descricao || l.local || l.categoria)}, ${R(Math.abs(l.valor))}">${LIXO}</button></div>`;
const nomeConta = c => c === 'aplicacao' ? 'Aplicação' : CONTAS[c] || 'A definir';
function achados() {
  const q = norm(S.busca.trim());
  return ordenar(doPeriodo().filter(l => (!S.fTipo || l.tipo === S.fTipo) && (!S.fForma || (S.fForma === '-' ? !l.forma && l.tipo !== 'movimentacao' : l.forma === S.fForma)) && (!S.fConta || (S.fConta === '-' ? !l.conta : l.conta === S.fConta || l.destino === S.fConta)) && (!q || norm([l.descricao, l.local, l.categoria, l.sub, l.banco, l.perfil, l.obs, l.reserva, R(l.valor)].join(' ')).includes(q))));
}
const ops = (o, v, vazio) => (vazio != null ? `<option value="">${vazio}</option>` : '') + Object.entries(o).map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
function lista() {
  const n = (S.fForma ? 1 : 0) + (S.fConta ? 1 : 0);
  return `<section class="carta largo"><div class="forma"><div class="seg">${[['', 'Todos'], ['ganho', 'Ganhos'], ['gasto', 'Gastos'], ['aplicacao', 'Aplicações']].map(([k, t]) => `<button aria-pressed="${S.fTipo === k}" data-act="fTipo" data-v="${k}">${t}</button>`).join('')}</div>
  <div class="buscar"><input class="busca" type="search" id="busca" placeholder="Buscar: local, valor, categoria…" aria-label="Buscar" value="${esc(S.busca)}"><button class="btn" aria-expanded="${S.filtros}" data-act="filtros">Filtros${n ? ` (${n})` : ''}</button></div>
  ${S.filtros ? `<div class="dois"><label class="campo">Forma<select data-f="fForma">${ops({ ...FORMAS, '-': 'Não informada' }, S.fForma, 'Todas')}</select></label><label class="campo">Conta<select data-f="fConta">${ops({ ...CONTAS, '-': 'Não informada' }, S.fConta, 'Todas')}</select></label></div><div class="acoes"><button class="btn mini" data-act="limparFiltros">Limpar filtros</button><button class="btn mini" data-act="lote">Alterar todos da lista</button></div>` : ''}</div><div id="achados">${listaItens()}</div></section>`;
}
function listaItens() {
  const A = achados(), t = C.totais(A), porDia = new Map();
  for (const l of A.slice(0, S.limite)) { const k = l.semDia ? l.data.slice(0, 7) : l.data; (porDia.get(k) || porDia.set(k, []).get(k)).push(l); }
  if (!A.length) return `<div class="vazio-msg"><p>${S.busca || S.fTipo || S.fForma || S.fConta ? 'Nada encontrado com esta busca.' : 'Nenhum lançamento neste período.'}</p>${S.busca || S.fTipo || S.fForma || S.fConta ? '<button class="btn" data-act="limparFiltros">Limpar busca</button>' : '<button class="btn p" data-act="novo" data-v="gasto">Registrar um gasto</button>'}</div>`;
  const soma = k => `${TIPOS[k]} <b class="num">${R(t[k])}</b>`;
  return `<p class="sub resumo">${A.length} ${A.length > 1 ? 'lançamentos' : 'lançamento'} · ${S.fTipo in t ? soma(S.fTipo) : ['ganho', 'gasto', 'aplicacao'].filter(k => t[k]).map(soma).join(' · ')}</p>`
    + [...porDia].map(([d, x]) => `<div class="dia"><span>${d.length === 7 ? `${MESES[+d.slice(5) - 1]} de ${d.slice(0, 4)}, sem dia definido` : d === hoje() ? 'Hoje' : new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>${x.map(item).join('')}`).join('')
    + (A.length > S.limite ? `<button class="btn" style="width:100%;margin-top:10px" data-act="maisItens">Mostrar mais ${Math.min(100, A.length - S.limite)}</button>` : '');
}
function analise() {
  const an = analisar(S.L, { ano: S.ano, mes: S.mes, perfil: S.perfil }, S.cfg, hoje()), mensal = !!S.mes;
  const padrao = mensal ? (S.mes > 1 ? [S.ano, S.mes - 1] : [S.ano - 1, 12]) : [S.ano - 1, 0];
  const b = S.b && !!S.b[1] === mensal ? S.b : padrao;
  const ate = mensal ? 12 : C.ultimoMes(S.L, S.ano) || 12;
  const A = C.filtrar(S.L, { ano: S.ano, mes: S.mes, ate, perfil: S.perfil }), B = C.filtrar(S.L, { ano: b[0], mes: b[1], ate, perfil: S.perfil }), ta = C.totais(A), tb = C.totais(B);
  const curto = ([a, m]) => m ? `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}` : String(a);
  const linhas = C.comparar(A, B, S.tipoCat), boa = S.tipoCat === 'gasto' ? -1 : 1;
  const dif = (d, s = 1) => d ? `<span class="${d * s > 0 ? 'pos' : 'neg'}">${sinal(d)}</span>` : R(0), pct = (a, x) => x ? `${a >= x ? '+' : ''}${Math.round((a - x) / Math.abs(x) * 100)}%` : '–';
  const cel = innerWidth < 560, dp = (d, p) => cel ? [`${d}${p === '+0%' || p === '–' ? '' : `<small>${p}</small>`}`] : [d, p];
  const opB = mensal ? anos().flatMap(a => MESES.map((m, i) => [`${a}-${i + 1}`, `${m} de ${a}`])).reverse() : [...new Set([S.ano - 1, ...anos()])].filter(a => a !== S.ano).sort().map(a => [`${a}-0`, `Ano de ${a}`]);
  const abas = `<div class="seg largo abas">${[['geral', 'Visão geral'], ['comparar', 'Comparar'], ['tabelas', 'Tabelas']].map(([k, n]) => `<button aria-pressed="${S.aba === k}" data-act="aba" data-v="${k}">${n}</button>`).join('')}</div>`;
  if (S.aba === 'tabelas') return abas + tabelas();
  if (S.aba === 'geral') return `${abas}<section class="carta largo"><header><h2>${S.ano}, mês a mês</h2></header>${graficoAno(S.ano, S.mes)}</section>${porCategoria()}<section class="carta"><header><h2>Dicas e alertas</h2></header>${an.itens.map(insight).join('') || '<p class="vazio-msg">Sem lançamentos neste período.</p>'}</section>`;
  return `${abas}<section class="carta largo"><header><h2>Comparativo</h2></header>
  <div class="chips" style="margin-bottom:10px">${mensal ? `<button class="chip" aria-pressed="${curto(b) === curto(padrao)}" data-act="cmp" data-v="${padrao.join('-')}">Mês anterior</button><button class="chip" aria-pressed="${b[0] === S.ano - 1 && b[1] === S.mes && curto(b) !== curto(padrao)}" data-act="cmp" data-v="${S.ano - 1}-${S.mes}">Mesmo mês de ${S.ano - 1}</button>` : `<button class="chip" aria-pressed="${b[0] === S.ano - 1}" data-act="cmp" data-v="${S.ano - 1}-0">Ano anterior</button>`}</div>
  <label class="campo" style="margin-bottom:12px">Comparar ${nomePeriodo(S.ano, S.mes).toLowerCase()} com<select data-cmp>${opB.map(([v, t]) => `<option value="${v}" ${v === b.join('-') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  ${tb.n ? '' : `<p class="banner" style="margin-bottom:10px">Não há lançamentos em ${nomePeriodo(...b).toLowerCase()}.</p>`}
  ${tab(['', curto([S.ano, S.mes]), curto(b), 'Diferença', ...(cel ? [] : ['%'])], [['Ganhos', 'ganho', 1], ['Gastos', 'gasto', -1], ['Aplicações', 'aplicacao', 1], ...(ta.reserva || tb.reserva ? [['De reservas', 'reserva', 1]] : []), ['Saldo', 'saldo', 1]].map(([n, k, s]) => [n, R(ta[k]), R(tb[k]), ...dp(dif(ta[k] - tb[k], s), pct(ta[k], tb[k]))]), () => '', ta.reserva || tb.reserva ? 4 : 3)}
  ${!mensal && ate < 12 ? `<p class="sub" style="margin-top:8px">Somando apenas até ${MESES[ate - 1].toLowerCase()} nos dois anos, para a comparação ser justa.</p>` : ''}
  <div class="seg" style="margin:16px 0 6px">${segTipo()}</div>
  ${linhas.length ? tab(['Categoria', curto([S.ano, S.mes]), curto(b), 'Diferença', ...(cel ? [] : ['%'])], linhas.map(x => [x.nome, R(x.a), R(x.b), ...dp(dif(x.dif, boa), pct(x.a, x.b))]), i => `data-act="cat" data-t="${S.tipoCat}" data-v="${esc(linhas[i].nome)}"`) : ''}</section>`;
}
const opc = (act, t, d = '', v = '') => `<button class="opc" data-act="${act}" data-v="${esc(v)}"><span><b>${esc(t)}</b>${d ? `<span class="sub" style="display:block">${esc(d)}</span>` : ''}</span><span aria-hidden="true">›</span></button>`;
function mais() {
  const c = S.cfg;
  return `<section class="carta"><h2>Aplicativo</h2>${S.instalar ? opc('instalar', 'Instalar no celular', 'Cria o ícone na tela inicial') : ''}${opc('conectar', 'Sincronização', S.url ? 'Conectada à sua planilha Google' : 'Ainda não conectada: os dados estão só neste aparelho')}${opc('bio', 'Entrar com rosto ou digital', S.bio ? 'Ativado neste aparelho. Toque para desativar' : 'Usa o desbloqueio do próprio celular')}${opc('senha', 'Trocar senha')}${opc('falaLiga', 'Confirmação falada', S.falar ? 'Ligada: o aplicativo diz em qual seção registrou' : 'Desligada')}${opc('bloquear', 'Bloquear agora')}</section>
  <section class="carta"><h2>Cadastros</h2>${opc('saldos', 'Saldos iniciais', c.saldos ? `Desde ${dataBr(c.saldos.data)}` : 'Não informados')}${opc('limites', 'Limites de gasto por categoria', Object.keys(c.limites).length ? `${Object.keys(c.limites).length} ${Object.keys(c.limites).length > 1 ? 'definidos' : 'definido'}` : 'Avisa quando passar do valor')}${opc('categorias', 'Categorias', 'Ganhos, gastos e aplicações')}${opc('nomes', 'Empresas', c.empresas.join(', '), 'empresas')}${opc('nomes', 'Bancos', `${c.bancos.length} cadastrados`, 'bancos')}</section>
  <section class="carta"><h2>Seus dados</h2>${opc('excluidos', 'Lançamentos excluídos', 'Veja e recupere o que foi excluído')}${opc('csv', 'Exportar para Excel', 'Arquivo CSV com todos os lançamentos')}${opc('backup', 'Salvar cópia de segurança')}${opc('restaurar', 'Restaurar cópia de segurança')}</section>
  <section class="carta"><details class="mais"><summary>Ajuda: o que posso dizer ao microfone</summary><div class="sub" style="display:grid;gap:8px;margin-top:10px">${['Gastei 45 reais de almoço no Sabor Caseiro, no pix da conta PF', 'Recebi 2 mil reais de honorários da Maria em espécie', 'Apliquei 500 reais na reserva de emergência no Nubank', 'Gastei 50 no mercado e 30 na farmácia, no débito da PF', 'Paguei 120 de material para o escritório no pix da conta PJ', 'Saquei 300 reais da conta PF', 'Transferi mil reais da PJ para a PF', 'Guardei 200 reais para o IPVA no Nubank', 'Paguei 900 reais de IPVA com a reserva, no pix da PF', 'Ontem paguei 1.500 reais da fatura do cartão pela conta PF', 'Apagar o último lançamento'].map(x => `<span>“${x}”</span>`).join('')}</div></details></section>`;
}

// ---------- janelas ----------
let aoFechar = null;
function abrir(titulo, corpo) { dlg.innerHTML = `<div class="corpo"><header><h2>${esc(titulo)}</h2><button class="x" data-act="fechar" aria-label="Fechar">✕</button></header>${corpo}</div>`; if (!dlg.open && aviso.className === 'on') aviso.className = ''; if (aviso.className) dlg.append(aviso); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const fechar = () => dlg.open && dlg.close();
dlg.addEventListener('close', () => { soltarMic(); calar(); if (S.pend.length) { S.pend = []; toast('O lançamento parecido não foi registrado.'); } S.volta = null; const f = aoFechar; aoFechar = null; document.body.append(aviso); dlg.innerHTML = ''; if (f) f(); else if (S.dentro) render(true); });
dlg.addEventListener('click', e => { if (e.target === dlg) fechar(); });
const aviso = $('#aviso'); let tToast;
function toast(t, rotulo, acao) {
  (dlg.open ? dlg : document.body).append(aviso); aviso.textContent = t; aviso.className = acao ? 'on acao' : 'on'; clearTimeout(tToast);
  const some = () => { aviso.className = ''; };
  if (acao) { const b = document.createElement('button'); b.textContent = rotulo; b.onclick = () => { clearTimeout(tToast); some(); acao(); }; aviso.append(b); }
  tToast = setTimeout(some, acao ? 8000 : 3800);
}
const campo = (n, rot, ctl, aj = '') => `<label class="campo" data-campo="${n}">${rot}${ctl}${aj ? `<small>${aj}</small>` : ''}</label>`;
const entrada = (n, v = '', x = '') => `<input name="${n}" value="${esc(v)}" ${x}>`;
const reais = v => v ? (v / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, useGrouping: false }) : '';
const escolha = (n, o, v) => `<div class="escolha">${Object.entries(o).map(([k, t]) => `<label><input type="radio" name="${n}" value="${esc(k)}" ${k === v ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
const grupo = (rot, ctl, aj = '') => `<fieldset class="grupo"><legend>${rot}</legend>${ctl}${aj ? `<small>${aj}</small>` : ''}</fieldset>`;
const ontem = () => { const d = new Date(hoje() + 'T12:00'); d.setDate(d.getDate() - 1); return d.toLocaleDateString('sv-SE'); };
const lista_ = a => Object.fromEntries(a.map(x => [x, x]));

function formLanc(l) {
  const novo = !l.id, v = { tipo: 'gasto', data: hoje(), perfil: S.perfil && S.perfil !== '*emp' ? S.perfil : 'Pessoal', ...l };
  const locais = [...new Set(S.L.map(x => x.local).filter(Boolean))], uso = new Map(); for (const x of S.L) uso.set(x.tipo + x.categoria, (uso.get(x.tipo + x.categoria) || 0) + 1);
  let gravando = false, todas = false, aberto = false, manual = !novo;
  const nomes = () => S.cfg.categorias.filter(c => c.tipo === v.tipo && (!c.oculta || c.nome === v.categoria)).map(c => c.nome);
  const areaCat = () => { const c = nomes(), top = c.length <= 9 || todas ? c : [...c].sort((a, b) => (uso.get(v.tipo + b) || 0) - (uso.get(v.tipo + a) || 0)).slice(0, 7); if (v.categoria && !top.includes(v.categoria)) top.unshift(v.categoria); return escolha('categoria', lista_(top), v.categoria) + (top.length < c.length ? `<button type="button" class="link" data-todas>Ver todas as ${c.length} categorias</button>` : ''); };
  const desenha = topo => {
    const y = dlg.scrollTop, mov = v.tipo === 'movimentacao', fem = mov || v.tipo === 'aplicacao', ganho = v.tipo === 'ganho';
    if (mov) { if (!MOVS[v.categoria]) { v.categoria = 'Saque';[v.conta, v.destino] = MOVS.Saque; } } else if (!nomes().includes(v.categoria)) v.categoria = '';
    const subs = S.cfg.categorias.find(c => c.tipo === v.tipo && c.nome === v.categoria)?.subs || [], perfis = [...new Set(['Pessoal', ...S.cfg.empresas, v.perfil].filter(Boolean))];
    const reserva = v.tipo === 'gasto' || (mov && v.conta === 'aplicacao') ? campo('reserva', mov ? 'De qual reserva' : 'Pago com dinheiro guardado?', `<select name="reserva">${ops(opReservas(v), v.reserva, mov ? 'Não informada' : 'Não, foi dinheiro do mês')}</select>`) : '';
    const banco = v.tipo === 'aplicacao' || (mov && v.conta === 'aplicacao') ? campo('banco', 'Em qual banco está', `<select name="banco">${ops(lista_([...new Set([...S.cfg.bancos, v.banco].filter(Boolean))]), v.banco, 'Não informado')}</select>`) : '';
    abrir(`${novo ? (fem ? 'Nova' : 'Novo') : 'Editar'} ${TIPO1[v.tipo].toLowerCase()}`, `<form class="forma" data-form="lanc">
    <div class="seg">${Object.entries(TIPO1).map(([k, t]) => `<button type="button" aria-pressed="${v.tipo === k}" data-tipo="${k}">${t === 'Movimentação' ? 'Mover' : t}</button>`).join('')}</div>
    ${mov ? '<p class="sub">Dinheiro que só mudou de lugar. Não conta como ganho nem gasto.</p>' : ''}
    <label class="valorzao"><span>R$</span>${entrada('valor', reais(v.valor), 'inputmode="decimal" required placeholder="0,00" aria-label="Valor em reais" autocomplete="off"')}</label>
    ${mov ? grupo('O que foi?', escolha('categoria', lista_(Object.keys(MOVS)), v.categoria)) + `<div class="dois">${campo('conta', 'Saiu de', `<select name="conta">${ops({ ...CONTAS, aplicacao: 'Aplicação' }, v.conta, 'A definir')}</select>`)}${campo('destino', 'Foi para', `<select name="destino">${ops(CONTAS, v.destino, 'A definir')}</select>`)}</div>${banco}${reserva}`
      : `<div class="${v.tipo === 'aplicacao' ? '' : 'dois'}">${campo('descricao', v.tipo === 'aplicacao' ? 'Para quê? (opcional)' : 'O que foi?', entrada('descricao', v.descricao, `placeholder="Ex.: ${ganho ? 'honorários' : v.tipo === 'aplicacao' ? 'IPVA' : 'almoço'}" autocomplete="off"`))}${v.tipo === 'aplicacao' ? '' : campo('local', ganho ? 'De quem?' : 'Onde?', entrada('local', v.local, `list="locais" autocomplete="off" placeholder="Ex.: ${ganho ? 'Maria' : 'Sabor Caseiro'}"`))}</div><datalist id="locais">${locais.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    ${grupo('Categoria', `<div id="cats">${areaCat()}</div>`)}${subs.length ? grupo('Detalhe (opcional)', escolha('sub', lista_(subs), v.sub)) : ''}
    ${grupo(ganho ? 'Como recebeu?' : v.tipo === 'aplicacao' ? 'Como transferiu?' : 'Como pagou?', escolha('forma', FORMAS, v.forma))}
    ${['especie', 'cartao'].includes(v.conta) ? '' : grupo(ganho ? 'Caiu em qual conta?' : 'De qual conta saiu?', escolha('conta', { pf: 'Conta PF', pj: 'Conta PJ' }, v.conta))}
    ${banco}${perfis.length > 1 ? grupo('É pessoal ou da empresa?', escolha('perfil', lista_(perfis), v.perfil)) : ''}`}
    ${grupo('Quando?', `<div class="quando_"><button type="button" class="chip" data-dia="${hoje()}" aria-pressed="${v.data === hoje()}">Hoje</button><button type="button" class="chip" data-dia="${ontem()}" aria-pressed="${v.data === ontem()}">Ontem</button>${entrada('data', v.data, 'type="date" required aria-label="Outra data"')}</div>`)}
    <details class="mais" ${aberto ? 'open' : ''}><summary>Mais opções</summary><div class="forma">${mov ? '' : reserva}${campo('obs', 'Observação', entrada('obs', v.obs))}</div></details><div id="repetido"></div>
    <div class="acoes fixas">${novo ? '' : '<button type="button" class="btn perigo" data-excluir>Excluir</button>'}<button class="btn p">Salvar</button></div></form>`);
    if (!topo) dlg.scrollTop = y;
    const f = dlg.querySelector('form'), le = () => { const d = Object.fromEntries(new FormData(f)); Object.assign(v, d, { valor: centavos(d.valor) }); };
    f.querySelector('details').ontoggle = e => { aberto = e.target.open; };
    let espera; f.oninput = e => { // sugere a categoria enquanto você escreve, sem tirar o dedo do lugar
      if (manual || mov || !['descricao', 'local'].includes(e.target.name)) return;
      clearTimeout(espera); espera = setTimeout(() => {
        const t = [f.descricao?.value, f.local && `no ${f.local.value}`].filter(Boolean).join(' '), c = t.trim().length > 2 && classificar(v.tipo, norm(t), { ...S.cfg, hoje: hoje(), historico: historico() }, [f.local?.value, f.descricao?.value].filter(Boolean).map(norm));
        const n = c?.certeza >= 2 ? c.cat.nome : ''; if (n !== v.categoria && f.isConnected) { v.categoria = n; $('#cats').innerHTML = areaCat(); }
      }, 250);
    };
    f.onclick = async e => {
      const t = e.target.dataset;
      if (t.tipo) { le(); v.tipo = t.tipo; v.sub = v.categoria = ''; manual = todas = false; desenha(1); }
      if ('todas' in t) { le(); todas = true; $('#cats').innerHTML = areaCat(); }
      if (t.dia) { le(); v.data = t.dia; desenha(); }
      if ('excluir' in t) A.excluir(l.id);
    };
    f.onchange = e => {
      const n = e.target.name; le();
      if (n === 'forma') { if (v.forma === 'especie') v.conta = 'especie'; else if (v.forma === 'credito') v.conta = 'cartao'; else if (['especie', 'cartao'].includes(v.conta)) v.conta = ''; }
      if (n === 'categoria' && mov) [v.conta, v.destino] = MOVS[v.categoria];
      if (n === 'categoria' && !mov) { manual = true; v.sub = ''; if (S.cfg.categorias.find(c => c.tipo === v.tipo && c.nome === v.categoria)?.emp) v.perfil = S.cfg.empresas[0] || 'Pessoal'; }
      if (['forma', 'categoria', 'data'].includes(n) || (mov && n === 'conta')) desenha();
    };
    f.onsubmit = async e => {
      e.preventDefault(); le(); if (!v.valor) { f.valor.focus(); return toast('Digite o valor.'); } if (!v.categoria) { $('#cats').scrollIntoView({ block: 'center' }); return toast('Escolha a categoria.'); }
      if (mov) { if (v.conta === v.destino) return toast('Origem e destino precisam ser diferentes.'); Object.assign(v, { perfil: '', forma: '', descricao: '', local: '', sub: '' }); } else v.destino = '';
      if (v.tipo === 'aplicacao') v.local = ''; else if (!mov || v.conta !== 'aplicacao') v.banco = '';
      let reg = { id: novoId(), semDia: false, sub: '', descricao: '', local: '', forma: '', conta: '', destino: '', banco: '', reserva: '', ...v, ...(v.data !== l.data && { semDia: false }) };
      if (reg.tipo === 'gasto') reg = { ...vincular(reg, reg.reserva, S.L, S.cfg.ajustes), semReserva: !reg.reserva }; else { reg.usoReserva = reg.usoResgatado = 0; if (!mov || reg.conta !== 'aplicacao') reg.reserva = ''; }
      const guardado = novo && v.tipo === 'gasto' && !reg.reserva && !v.perguntou ? reservasPara(reg, S.L, S.cfg) : [];
      if (guardado.length) {
        $('#repetido').innerHTML = `<div class="alerta" role="alert"><b>Você tem dinheiro guardado para isto</b><span class="sub">Este gasto sai da reserva?</span><div class="chips">${guardado.map(x => `<button type="button" class="chip" data-res="${esc(x.nome)}">${esc(x.nome)} (${R(x.saldo)})</button>`).join('')}<button type="button" class="chip" data-res="">Não, foi dinheiro do mês</button></div></div>`;
        $('#repetido').querySelectorAll('[data-res]').forEach(b => b.onclick = () => { v.perguntou = true; f.reserva.value = b.dataset.res; f.requestSubmit(); }); $('#repetido').scrollIntoView({ block: 'center' }); return;
      }
      delete reg.perguntou;
      const sim = novo && !v.repetido && semelhante(reg, S.L);
      if (sim) {
        $('#repetido').innerHTML = `<div class="alerta" role="alert"><b>Já existe um lançamento parecido</b><span class="sub">${esc(sim.motivo)}:</span>${linha(sim.l).replace('<button', '<div').replace('</button>', '</div>').replace(/data-act="editar" data-v="[^"]*"/, '')}<div class="acoes"><button type="button" class="btn mini" data-act="fechar">Não registrar</button><button type="button" class="btn mini p" id="mesmo">Registrar mesmo assim</button></div></div>`;
        $('#mesmo').onclick = () => { v.repetido = true; f.requestSubmit(); }; $('#repetido').scrollIntoView({ block: 'center' }); return;
      }
      if (gravando) return; gravando = true;
      await salvar(reg);
      toast(`${novo ? 'Registrado' : 'Salvo'} em ${TIPOS[v.tipo]} › ${v.categoria}.`); fechar();
    };
  };
  desenha();
}
const opReservas = v => { const R_ = reservas(S.L.filter(l => l.id !== v.id), S.cfg.ajustes), n = S.cfg.categorias.filter(c => c.tipo === 'aplicacao').map(c => c.nome).filter(x => R_.get(x)?.saldo > 0 || x === v.reserva); return Object.fromEntries(n.map(x => [x, `${x} (${R(R_.get(x)?.saldo || 0)})`])); };
function detalheReserva(nome) {
  const r = reservas(S.L, S.cfg.ajustes).get(nome); if (!r) return fechar();
  const c = S.cfg.categorias.find(c => c.tipo === 'aplicacao' && c.nome === nome);
  const L = S.L.filter(l => (l.tipo === 'aplicacao' && l.categoria === nome) || l.reserva === nome).sort((a, b) => b.data.localeCompare(a.data));
  formulario(nome, `<div class="status"><span class="sub">Disponível hoje</span><span class="grande">${R(r.saldo)}</span></div>
  ${tab(['', ''], [['Guardado', R(r.guardado)], ...(r.ajuste ? [['Correção feita por você', R(r.ajuste)]] : []), ['Já usado em gastos', R(r.usado)], ...(r.naConta > 0 ? [['Já resgatado para a conta', R(r.naConta)]] : [])])}
  ${campo('real', 'Quanto há de verdade nesta reserva? (R$)', entrada('real', (r.saldo / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, useGrouping: false }), 'inputmode="decimal" required'), 'Corrija se parte já foi usada antes e não foi registrada. Não muda o resultado de nenhum mês.')}
  ${campo('cobre', 'Gastos que ela vai pagar', entrada('cobre', c?.cobre || ''), 'Palavras separadas por vírgula. Ex.: ipva, licenciamento. Quando o gasto chegar, o aplicativo pergunta se ele sai daqui.')}`, async d => {
    const dif = centavos(d.real) - r.saldo;
    if (dif) await salvarCfg('ajustes', { ...S.cfg.ajustes, [nome]: r.ajuste + dif });
    if (c && d.cobre.trim() !== (c.cobre || '')) await salvarCfg('categorias', categoriasLimpas().map(x => x.tipo === 'aplicacao' && x.nome === nome ? { ...x, cobre: d.cobre.trim() } : x));
    toast('Reserva atualizada.'); fechar();
  }).insertAdjacentHTML('afterend', `<div><h3>Entradas e usos</h3>${L.slice(0, 60).map(item).join('')}</div>`);
}
function detalheCat(nome, tipo) {
  const L = doPeriodo().filter(l => l.tipo === tipo && l.categoria === nome), todas = S.L.filter(l => l.tipo === tipo && l.categoria === nome), s = MESES.map((_, i) => C.soma(C.filtrar(todas, { ano: S.ano, mes: i + 1, perfil: S.perfil })));
  const n = s.filter(Boolean).length || 1, media = s.reduce((a, b) => a + b, 0) / n, loc = C.agrupar(L.filter(l => l.local), tipo, 'local').slice(0, 6), subs = C.agrupar(L.filter(l => l.sub), tipo, 'sub'), obs = [...new Set(L.map(l => l.obs).filter(o => o?.startsWith('Anotação')))];
  abrir(nome, `<div><span class="sub">${nomePeriodo(S.ano, S.mes)} · ${L.length} ${L.length === 1 ? 'lançamento' : 'lançamentos'}</span><div class="status"><span class="grande">${R(C.soma(L))}</span></div></div>
  ${colunas({ rot: MESES.map(m => m.slice(0, 3)), marca: S.mes - 1, largura: 440, altura: 190, series: [{ nome, cor: COR[tipo], v: s }], ref: media > 0 ? { nome: 'Média', v: Math.round(media) } : null, dica: i => `${MESES[i]}: ${R(s[i])}` })}
  ${obs.map(o => `<p class="sub">${esc(o)}</p>`).join('')}
  ${subs.length ? `<h3>Detalhe</h3>${barras(subs, COR[tipo], R)}` : ''}${loc.length ? `<h3>${tipo === 'ganho' ? 'De quem recebeu' : 'Onde foi'}</h3>${barras(loc, COR[tipo], R)}` : ''}
  <div><h3>Lançamentos</h3>${L.sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor).slice(0, 80).map(item).join('') || '<p class="sub">Nenhum neste período.</p>'}</div>`);
}

// ---------- voz ----------
let rec = null, ultimos = [], pedido = 0, livreEm = 0, soltando = null, tFala;
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const pausa = ms => new Promise(r => setTimeout(r, ms));
/** Para a voz do aplicativo. Devolve true se ela estava falando: o celular precisa de um instante para liberar o som. */
function calar() { clearTimeout(tFala); const v = window.speechSynthesis; if (!v || !(v.speaking || v.pending)) return false; v.cancel(); return true; }
const falar = t => {
  if (!S.falar || !window.speechSynthesis) return;
  calar(); const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; u.rate = 1.05; tFala = setTimeout(() => speechSynthesis.speak(u), 300);
};
/** Encerra a escuta atual e guarda o momento em que o microfone fica livre de verdade. */
function soltarMic() {
  pedido++; const r = rec; rec = null; if (!r) return;
  soltando = new Promise(ok => { const fim = () => { livreEm = Date.now(); soltando = null; ok(); }; r.onstart = r.onresult = r.onerror = r.onspeechstart = null; r.onend = fim; setTimeout(fim, 1200); });
  try { r.abort(); } catch { /* já encerrada */ }
}
function telaVoz(msg = '', texto = '') {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  abrir('Falar lançamento', `<div class="escuta"><button class="onda" data-act="ouvir" aria-label="Ouvir">${MIC}</button><p class="fala" id="fala" aria-live="polite">${esc(msg || (SR && navigator.onLine ? 'Toque e fale' : 'Escreva abaixo ou use o microfone do teclado.'))}</p></div>
  <form class="forma" data-form="texto">${campo('t', 'Ou escreva', `<textarea name="t" rows="2" placeholder="Gastei 45 reais de almoço no Sabor Caseiro, no pix da conta PF">${esc(texto)}</textarea>`)}<button class="btn p">Registrar</button></form>`);
  dlg.querySelector('form').onsubmit = e => { e.preventDefault(); const b = e.target.querySelector('.btn.p'); if (b.disabled) return; b.disabled = true; soltarMic(); entender(e.target.t.value); };
}
async function ouvir(_, __, tentativa = 1) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (rec) { try { rec.stop(); } catch { /* já parou */ } rec.encerrar(1500); return; }
  if (!SR) return telaVoz('Este navegador não tem reconhecimento de voz. Use o microfone do teclado no campo abaixo, ou abra no Chrome.');
  if (!navigator.onLine) { telaVoz('Sem internet, a escuta não funciona. Escreva ou use o microfone do teclado: o lançamento fica salvo e sincroniza depois.'); return dlg.querySelector('textarea').focus(); }
  if (!dlg.querySelector('.onda')) telaVoz();
  dlg.querySelector('.travou')?.remove();
  const meu = ++pedido, tela = t => { const f = $('#fala'); if (f) f.textContent = t; }, falava = calar();
  // Abrir o microfone antes de a escuta anterior (ou a voz do aplicativo) terminar deixa o celular "ouvindo" mudo.
  // Sem nada a esperar, abre no mesmo instante do toque: no iPhone, a escuta que começa atrasada pode ficar muda.
  const resta = () => Math.max(falava ? 600 : 0, livreEm + 500 - Date.now(), 0);
  if (soltando || resta()) { tela('Preparando o microfone…'); await soltando; await pausa(resta()); }
  if (meu !== pedido || !dlg.open || !dlg.querySelector('.onda')) return;
  const passos = [], anota = n => passos.push(`${n}${Math.round((Date.now() - inicio) / 100) / 10}`);
  let texto = '', erro = '', ouviu = false, tMudo, tFim, acabou = false; const r = rec = new SR(), inicio = Date.now();
  r.lang = 'pt-BR'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  const fim = () => {
    if (acabou || rec !== r) return; acabou = true; clearTimeout(tMudo); clearTimeout(tFim); rec = null; livreEm = Date.now();
    dlg.querySelector('.onda')?.classList.remove('on'); if (!dlg.open) return;
    if (texto.trim()) return entender(texto);
    if (IOS && !ouviu && erro !== 'not-allowed') erro = 'mudo';
    if (!IOS && !ouviu && tentativa < 2 && (!erro || erro === 'mudo' || (erro === 'no-speech' && Date.now() - inicio < 2500))) return ouvir(0, 0, tentativa + 1); // tenta de novo sozinho
    tela({ 'not-allowed': 'O microfone está bloqueado. Libere a permissão nas configurações do navegador para este site.', 'service-not-allowed': 'O reconhecimento de voz não está disponível aqui. No iPhone, ative a Siri e o Ditado, ou use o microfone do teclado.', network: 'O reconhecimento de voz precisa de internet. Escreva abaixo.', 'audio-capture': 'O microfone está em uso por outro aplicativo ou não foi encontrado.', mudo: 'O celular travou o microfone do aplicativo.' }[erro] || 'Não ouvi nada. Toque no microfone e tente de novo.');
    if (erro === 'mudo') micTravado(passos);
  };
  // Se o celular não avisar que terminou, encerra por conta própria em vez de esperar para sempre.
  r.encerrar = ms => { clearTimeout(tFim); tFim = setTimeout(() => { if (rec !== r) return; soltarMic(); rec = r; fim(); }, ms); };
  r.onstart = () => { dlg.querySelector('.onda')?.classList.add('on'); tela('Ouvindo… diga o valor, o que foi, onde e como pagou.'); };
  r.onspeechstart = () => { ouviu = true; };
  r.onresult = e => { ouviu = true; clearTimeout(tMudo); texto = [...e.results].map(x => x[0].transcript).join(' '); tela(texto); r.encerrar(e.results[e.results.length - 1].isFinal ? 1500 : 5000); };
  r.onerror = e => { erro = e.error === 'aborted' ? '' : e.error; };
  r.onend = fim;
  tMudo = setTimeout(() => { if (rec === r && !texto) { erro = 'mudo'; r.encerrar(0); } }, 8000);
  for (const [ev, n] of [['start', 'i'], ['audiostart', 'a'], ['soundstart', 's'], ['speechstart', 'f'], ['result', 'r'], ['nomatch', 'n'], ['error', 'e'], ['end', 'z']]) r.addEventListener?.(ev, e => anota(n + (e.error ? `(${e.error})` : '')));
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* só existe no iPhone */ }
  try { r.start(); } catch (x) { anota('x' + x.name); erro = 'mudo'; fim(); }
}
/** Saída que não depende do microfone do navegador: o ditado do próprio teclado. */
function micTravado(passos) {
  const f = $('#fala'); if (!f) return;
  const so = IOS ? 'iOS ' + (/OS (\d+[_.]\d+)/.exec(navigator.userAgent)?.[1].replace('_', '.') || '?') : /Android/.test(navigator.userAgent) ? 'Android' : 'PC', cr = /(?:Chrome|CriOS|Version)\/(\d+)/.exec(navigator.userAgent)?.[1] || '?';
  f.insertAdjacentHTML('afterend', `<div class="alerta travou"><b>Use o microfone do teclado</b><span class="sub">Toque no botão abaixo e depois no microfone do teclado do celular. Fale normalmente e toque em Registrar.</span><button type="button" class="btn p" data-teclado>Abrir o teclado</button><span class="sub">Ou feche o aplicativo por completo e abra de novo.</span><span class="sub codigo">Código: ${esc([so, cr, matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'ícone' : 'navegador', S.falar ? 'voz ligada' : 'voz desligada', passos.join(' ')].join(' · '))}</span></div>`);
  dlg.querySelector('[data-teclado]').onclick = () => dlg.querySelector('textarea').focus();
}
async function entender(frase) {
  const ap = /^(?:por favor |pode )?(?:apag|exclu|remov|desfa[cz])\w*(?: (?:o|a|meu|minha|esse|essa|este|esta|isso))*( ultim[oa])?(?: (lancamento|registro|gasto|ganho|aplicacao))?[.!]?$/.exec(norm(frase).trim());
  if (ap) {
    const tipo = ['gasto', 'ganho', 'aplicacao'].find(t => t === ap[2]), l = S.L.filter(l => !l.id.startsWith('p26-') && (!tipo || l.tipo === tipo)).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!l) { telaVoz('Não há lançamento recente para apagar.', frase); return; }
    S.volta = null; falar(`Apaguei o último lançamento: ${R(Math.abs(l.valor))} em ${l.categoria}.`); return A.excluir(l.id);
  }
  const ctx = { ...S.cfg, hoje: hoje(), historico: historico() };
  const itens = interpretar(frase, ctx).flatMap(desdobrarFatura);
  if (!itens.length) { telaVoz('Não identifiquei o valor. Diga, por exemplo: “gastei 30 reais na farmácia”.', frase); return falar('Não identifiquei o valor.'); }
  const perg = S.perfil && S.perfil !== '*emp' ? S.perfil : '';
  ultimos = itens.map(l => ({ ...l, id: novoId(), obs: `Dito: ${frase.trim()}`.slice(0, 500), perfil: l.perfil === 'Pessoal' && perg ? perg : l.perfil }));
  S.pend = ultimos.map(l => ({ l, sim: semelhante(l, S.L) })).filter(x => x.sim); // parecidos esperam a sua decisão
  ultimos = ultimos.filter(l => !S.pend.some(x => x.l === l));
  const faltas = new Map();
  for (const l of ultimos) await registrar(l, faltas);
  falar((S.pend.length ? `Atenção: já existe um lançamento parecido, de ${R(Math.abs(S.pend[0].sim.l.valor))} em ${S.pend[0].sim.l.categoria}. Quer registrar mesmo assim? ` : '') + ultimos.map(l => l.tipo === 'movimentacao' ? `${R(Math.abs(l.valor))}, ${l.categoria}.` : `Registrei ${R(Math.abs(l.valor))} em ${TIPOS[l.tipo]}, ${l.categoria}.`).join(' ') + ([...faltas.values()].some(f => f.length) ? ' Confira o que falta na tela.' : ''));
  const dt = (ultimos[0] || S.pend[0].l).data, ano = +dt.slice(0, 4), mes = +dt.slice(5, 7); S.ano = ano; S.mes = S.mes && mes;
  telaPronto(faltas);
}
/** Salva e correlaciona com a reserva: direto, se você citou a reserva; senão, pergunta. */
async function registrar(l, faltas) {
  const c = reservasPara(l, S.L, S.cfg, l.daReserva), f = l.falta || [];
  if (l.daReserva && (c.length === 1 || c[0]?.p > (c[1]?.p || 0))) await salvar(vincular(l, c[0].nome, S.L, S.cfg.ajustes));
  else { await salvar(l); if (l.daReserva || c.length) f.unshift('reserva'); }
  faltas.set(l.id, f);
}
const PERG = { reserva: l => { const c = reservasPara(l, S.L, S.cfg), o = c.length ? Object.fromEntries(c.map(x => [x.nome, `${x.nome} (${R(x.saldo)})`])) : opReservas(l); return [Object.keys(o).length ? 'Você tem dinheiro guardado para isto. Este gasto sai da reserva?' : 'Não encontrei reserva com saldo.', { ...o, '-': 'Não, foi dinheiro do mês' }]; },
  reservaMov: l => ['De qual reserva saiu?', { ...opReservas(l), '-': 'Nenhuma' }], categoria: l => ['Não tive certeza da seção. Quer mudar? Vou lembrar na próxima.', lista_(S.cfg.categorias.filter(c => c.tipo === l.tipo && !c.oculta).map(c => c.nome))], forma: l => [l.tipo === 'ganho' ? 'Como recebeu?' : 'Como pagou?', FORMAS], conta: l => [l.tipo === 'movimentacao' ? 'Saiu de qual conta?' : 'Qual conta?', { pf: 'Conta PF', pj: 'Conta PJ' }], destino: () => ['Foi para qual conta?', { pf: 'Conta PF', pj: 'Conta PJ' }], banco: () => ['Em qual banco está aplicado?', lista_(S.cfg.bancos)], perfil: () => ['De qual empresa?', lista_(['Pessoal', ...S.cfg.empresas])] };
const cartao = l => linha(l).replace('<button', '<div').replace('</button>', '</div>').replace(/data-act="editar" data-v="[^"]*"/, '').replace('</span></span><span class="val">', `<span class="quando">${esc(l.semDia ? `${MESES[C.mesDe(l) - 1]} de ${C.anoDe(l)}` : dataBr(l.data))}</span></span></span><span class="val">`);
let fila = Promise.resolve(); // toques rápidos são gravados um de cada vez
function telaPronto(faltas) {
  const itens = ultimos.map(u => S.L.find(l => l.id === u.id)).filter(Boolean);
  if (!itens.length && !S.pend.length) return fechar();
  const pend = S.pend.map(({ l, sim }, i) => `<div class="alerta" role="alert"><b>Já existe um lançamento parecido</b><span class="sub">${esc(sim.motivo[0].toUpperCase() + sim.motivo.slice(1))}.</span>
    <span class="sub"><b>Já registrado</b></span>${cartao(sim.l)}<span class="sub"><b>O que você disse agora (ainda não registrado)</b></span>${cartao(l)}
    <div class="acoes"><button class="btn mini" data-pend="${i}" data-sim="0">Não registrar</button><button class="btn mini p" data-pend="${i}" data-sim="1">Registrar mesmo assim</button></div></div>`).join('');
  abrir(S.pend.length ? 'Confirme antes de registrar' : itens.length > 1 ? `${itens.length} lançamentos registrados` : 'Registrado', pend + itens.map(l => {
    const mov = l.tipo === 'movimentacao', t = C.totais(C.filtrar(S.L, { ano: C.anoDe(l), mes: C.mesDe(l) })), cat = C.soma(C.filtrar(S.L, { ano: C.anoDe(l), mes: C.mesDe(l) }).filter(x => x.tipo === l.tipo && x.categoria === l.categoria));
    return `<div class="feito" style="--c:var(${COR[l.tipo]})"><div><span class="onde">✓ ${mov ? 'Movimentação' : TIPOS[l.tipo]} › ${esc(l.categoria)}${l.sub ? ` › ${esc(l.sub)}` : ''}</span><div class="grande num">${R(l.valor)}</div>
    <span class="sub">${esc([mov && `${nomeConta(l.conta)} → ${nomeConta(l.destino)}`, l.descricao, l.local, l.semDia ? `${MESES[C.mesDe(l) - 1]} de ${C.anoDe(l)}` : dataBr(l.data), FORMAS[l.forma], ['pf', 'pj'].includes(l.conta) && !mov && CONTAS[l.conta], l.tipo === 'aplicacao' && l.banco, l.perfil].filter(Boolean).join(' · '))}</span>${l.usoReserva ? `<span class="sub" style="display:block"><b>${R(l.usoReserva)} saíram da reserva ${esc(l.reserva)}</b>${l.valor > l.usoReserva ? `; faltaram ${R(l.valor - l.usoReserva)}, pagos com dinheiro do mês` : ', então não pesam no saldo do mês'}. Restam ${R(reservas(S.L, S.cfg.ajustes).get(l.reserva).saldo)} nela.</span>` : ''}${mov ? '' : `<span class="sub" style="display:block">${esc(l.categoria)} no mês: ${R(cat)}. Saldo do mês: ${R(t.saldo)}.</span>`}</div>
    ${(faltas.get(l.id) || []).map(f => f === 'local' ? `<form class="pergunta" data-local="${l.id}"><b class="sub">Onde foi?</b><div style="display:flex;gap:8px"><input class="busca" name="local" placeholder="Nome do lugar" aria-label="Onde foi"><button class="btn mini">OK</button></div></form>` : `<div class="pergunta"><b class="sub">${PERG[f](l)[0]}</b><div class="chips">${Object.entries(PERG[f](l)[1]).map(([k, t]) => `<button class="chip" data-resp="${l.id}" data-k="${f}" data-val="${esc(k)}">${esc(t)}</button>`).join('')}</div></div>`).join('')}
    <div class="acoes"><button class="btn mini" data-act="editar" data-v="${l.id}">Editar</button><button class="btn mini perigo" data-act="desfazer" data-v="${l.id}">Desfazer</button></div></div>`;
  }).join('') + `<div class="acoes"><button class="btn" data-act="voz">Falar outro</button><button class="btn p" data-act="fechar">Concluir</button></div>`);
  const grava = async (id, x) => {
    let l = { ...S.L.find(l => l.id === id), ...x }, f = faltas.get(id).filter(k => !(k in x));
    if ('reserva' in x) { l = x.reserva === '-' ? { ...l, reserva: '', semReserva: true } : vincular(l, x.reserva, S.L, S.cfg.ajustes); }
    if ('reservaMov' in x) { l.reserva = x.reservaMov === '-' ? '' : x.reservaMov; delete l.reservaMov; }
    if (x.categoria && l.tipo === 'gasto' && !l.reserva && !f.includes('reserva') && reservasPara(l, S.L, S.cfg).length) f.unshift('reserva');
    if (x.forma === 'especie') { l.conta = 'especie'; f = f.filter(k => k !== 'conta'); } else if (x.forma === 'credito') { l.conta = 'cartao'; f = f.filter(k => k !== 'conta'); }
    faltas.set(id, f); await salvar(l); telaPronto(faltas);
  };
  dlg.querySelectorAll('[data-pend]').forEach(b => b.onclick = async () => {
    b.disabled = true; const [{ l }] = S.pend.splice(+b.dataset.pend, 1);
    if (b.dataset.sim === '1') { ultimos.push(l); await registrar({ ...l, repetido: true }, faltas); falar(`Registrei ${R(Math.abs(l.valor))} em ${l.tipo === 'movimentacao' ? '' : TIPOS[l.tipo] + ', '}${l.categoria}.`); } else toast('Não registrado. Nada mudou na planilha.');
    telaPronto(faltas);
  });
  dlg.querySelectorAll('[data-resp]').forEach(b => b.onclick = () => fila = fila.then(() => grava(b.dataset.resp, { [b.dataset.k]: b.dataset.val })));
  dlg.querySelectorAll('[data-local]').forEach(f => f.onsubmit = e => { e.preventDefault(); if (f.local.value.trim()) grava(f.dataset.local, { local: f.local.value.trim() }); });
  S.faltas = faltas;
}

// ---------- ações ----------
const baixar = (nome, conteudo, tipo) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([conteudo], { type: tipo })), download: nome }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const formulario = (titulo, html, ok) => { abrir(titulo, `<form class="forma">${html}<p class="erro" hidden></p><button class="btn p">Salvar</button></form>`); const f = dlg.querySelector('form'); f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('.btn.p'), er = f.querySelector('.erro'); b.disabled = true; er.hidden = true; try { await ok(Object.fromEntries(new FormData(f)), f); } catch (x) { er.textContent = x.message; er.hidden = false; } b.disabled = false; }; return f; };
async function devolver(id) {
  const l = (await todos('lanc')).find(l => l.id === id); if (!l) return;
  const x = { ...l, excluido: false };
  await salvar(l.tipo === 'gasto' && l.reserva ? vincular(x, l.reserva, S.L, S.cfg.ajustes) : x);
}
const A = {
  tela: v => { S.tela = v; S.limite = 60; fechar(); render(); },
  periodo() {
    const cheio = new Set(S.L.filter(l => C.anoDe(l) === S.ano).map(C.mesDe));
    abrir('Escolher período', `${fichas([...anos().map(a => [a, String(a), a === S.ano]), ['+', '+ Ano']], 'ano')}<div class="meses">${MESES.map((m, i) => `<button class="chip${cheio.has(i + 1) ? '' : ' vazio'}" aria-pressed="${S.mes === i + 1}" data-act="mes" data-v="${i + 1}">${m}</button>`).join('')}</div><button class="btn${S.mes ? '' : ' p'}" data-act="mes" data-v="0">Ver o ano todo de ${S.ano}</button>`);
  },
  passo(v) { const n = vizinho(+v); if (n) { [S.ano, S.mes] = n; S.limite = 60; render(true); } },
  async ano(v) { if (v === '+') { const n = Math.max(...anos()) + 1; await salvarCfg('anos', [...new Set([...S.cfg.anos, n])]); S.ano = n; S.mes = 0; toast(`${n} criado, com os 12 meses prontos.`); } else S.ano = +v; S.limite = 60; A.periodo(); },
  mes: v => { S.mes = +v; S.limite = 60; if (dlg.open) fechar(); else render(true); }, perfil: v => { S.perfil = v; render(true); }, tipoCat: v => { S.tipoCat = v; render(true); },
  aba: v => { S.aba = v; const ja = S.tela === 'analise'; S.tela = 'analise'; render(ja); }, verRes: () => { S.verRes = !S.verRes; render(true); },
  fTipo: v => { S.fTipo = v; S.limite = 60; render(true); }, filtros: () => { S.filtros = !S.filtros; render(true); }, limparFiltros: () => { S.busca = S.fTipo = S.fForma = S.fConta = ''; S.limite = 60; render(true); },
  semForma: () => { S.tela = 'lista'; S.busca = S.fTipo = S.fForma = ''; S.fConta = '-'; S.filtros = true; render(); }, cmp: v => { S.b = v.split('-').map(Number); render(true); },
  verTipo: v => { S.tela = 'lista'; S.fTipo = v; S.fForma = S.fConta = S.busca = ''; render(); }, banco: v => { S.tela = 'lista'; S.fTipo = 'aplicacao'; S.busca = v; render(); },
  reserva: v => { S.volta = () => detalheReserva(v); S.volta(); }, cat: (v, el) => { const t = el.dataset.t; S.volta = () => detalheCat(v, t); S.volta(); }, maisItens: () => { S.limite += 100; $('#achados').innerHTML = listaItens(); }, sinc: () => S.sync === 'local' || S.sync === 'login' ? A.conectar() : sinc(true),
  fechar, voz: () => { telaVoz(); ouvir(); }, ouvir, novo: v => formLanc({ tipo: v || 'gasto' }), editar: v => { const l = S.L.find(l => l.id === v); if (l) formLanc(l); },
  /** Exclui na hora, com "Desfazer". Só pede confirmação quando a reserva ficaria negativa. */
  async excluir(v) {
    const l = S.L.find(l => l.id === v); if (!l) return;
    const volta = () => S.volta ? S.volta() : dlg.open ? fechar() : render(true);
    const apaga = async () => {
      await salvar({ ...l, excluido: true }); ultimos = ultimos.filter(u => u.id !== v); volta();
      setTimeout(() => toast(`${TIPO1[l.tipo]} de ${R(Math.abs(l.valor))} ${['ganho', 'gasto'].includes(l.tipo) ? 'excluído' : 'excluída'}.`, 'Desfazer', async () => { await devolver(v); if (!dlg.open || S.volta) volta(); toast('Lançamento de volta.'); }), 60);
    };
    const sobra = l.tipo === 'aplicacao' && reservas(S.L, S.cfg.ajustes).get(l.categoria).saldo - l.valor;
    if (!(sobra < 0)) return apaga();
    abrir('Excluir aplicação?', `<div class="forma"><div class="alerta">${cartao(l)}</div><p>Parte desse dinheiro já pagou um gasto. Se excluir, a reserva ficará negativa em ${R(-sobra)}.</p><div class="acoes"><button class="btn" data-nao>Cancelar</button><button class="btn excluir" data-sim>Excluir</button></div></div>`);
    dlg.querySelector('[data-nao]').onclick = volta; dlg.querySelector('[data-sim]').onclick = apaga;
  },
  async excluidos() {
    const L = (await todos('lanc')).filter(l => l.excluido).sort((a, b) => b.updatedAt - a.updatedAt);
    abrir('Lançamentos excluídos', L.length ? `<p class="sub">Os mais recentes primeiro. Eles não contam em nenhum total.</p>${L.slice(0, 100).map(l => `<div class="item">${cartao(l)}<button class="btn mini" data-act="recuperar" data-v="${esc(l.id)}">Recuperar</button></div>`).join('')}` : '<p class="vazio-msg">Nenhum lançamento excluído.</p>');
  },
  async recuperar(v) { await devolver(v); toast('Lançamento recuperado.'); A.excluidos(); },
  async desfazer(v) { const l = S.L.find(l => l.id === v); await salvar({ ...l, excluido: true }); ultimos = ultimos.filter(u => u.id !== v); toast('Lançamento desfeito.'); ultimos.length || S.pend.length ? telaPronto(S.faltas) : fechar(); },
  lote() {
    const n = achados().length, C_ = { forma: FORMAS, conta: CONTAS, perfil: lista_(['Pessoal', ...S.cfg.empresas]), banco: lista_(S.cfg.bancos), ...(S.fTipo && S.fTipo !== 'movimentacao' && { categoria: lista_(S.cfg.categorias.filter(c => c.tipo === S.fTipo).map(c => c.nome)) }) }, N = { forma: 'Forma', conta: 'Conta', perfil: 'Pessoal ou empresa', banco: 'Banco', categoria: 'Categoria' };
    const f = formulario(`Alterar ${n} lançamentos`, `<p class="sub">A mudança vale para todos os itens filtrados na lista.</p>${campo('k', 'O que mudar', `<select name="k">${ops(Object.fromEntries(Object.keys(C_).map(k => [k, N[k]])), 'forma')}</select>`)}${campo('v', 'Novo valor', `<select name="v">${ops(FORMAS)}</select>`)}`, async d => {
      const x = { [d.k]: d.v }; if (d.k === 'forma' && d.v === 'especie') x.conta = 'especie'; if (d.k === 'forma' && d.v === 'credito') x.conta = 'cartao';
      await salvar(achados().filter(l => l.tipo !== 'movimentacao').map(l => ({ ...l, ...x }))); toast('Lançamentos alterados.'); fechar();
    });
    f.k.onchange = () => { f.v.innerHTML = ops(C_[f.k.value]); };
  },
  saldos() {
    const s = S.cfg.saldos || { data: `${hoje().slice(0, 4)}-01-01`, especie: 0, pf: 0, pj: 0 };
    formulario('Saldos iniciais', `<p class="sub">Informe quanto havia em cada lugar no começo do dia escolhido. Os lançamentos a partir dessa data são somados automaticamente.</p>${campo('data', 'Data', entrada('data', s.data, 'type="date" required'))}${['especie', 'pf', 'pj'].map(k => campo(k, CONTAS[k] + ' (R$)', entrada(k, reais(s[k]), 'inputmode="decimal" placeholder="0,00"'))).join('')}`, async d => { await salvarCfg('saldos', { data: d.data, especie: centavos(d.especie), pf: centavos(d.pf), pj: centavos(d.pj) }); toast('Saldos salvos.'); fechar(); });
  },
  limites() {
    const c = S.cfg.categorias.filter(c => c.tipo === 'gasto' && !c.oculta);
    formulario('Limites por mês', `<p class="sub">Deixe em branco para não ter limite.</p>${c.map((x, i) => campo('l' + i, esc(x.nome), entrada('l' + i, reais(S.cfg.limites[x.nome]), 'inputmode="decimal"'))).join('')}`, async d => { await salvarCfg('limites', Object.fromEntries(c.map((x, i) => [x.nome, centavos(d['l' + i])]).filter(x => x[1] > 0))); toast('Limites salvos.'); fechar(); });
  },
  categorias() {
    abrir('Categorias', `${['ganho', 'gasto', 'aplicacao'].map(t => `<div><h3>${TIPOS[t]}</h3>${S.cfg.categorias.map((c, i) => c.tipo === t ? opc('categoria', c.nome + (c.oculta ? ' (oculta)' : ''), c.subs?.join(', '), i) : '').join('')}<button class="btn mini" data-act="categoria" data-v="+${t}">+ Nova em ${TIPOS[t].toLowerCase()}</button></div>`).join('')}`);
  },
  categoria(v) {
    const nova = v[0] === '+', tipo = nova ? v.slice(1) : S.cfg.categorias[v].tipo, limpas = categoriasLimpas(), c = nova ? { tipo, nome: '', subs: [], palavras: '' } : limpas[v];
    formulario(nova ? 'Nova categoria' : c.nome, `${campo('nome', 'Nome', entrada('nome', c.nome, 'required maxlength="60"'))}${campo('palavras', 'Palavras que levam para cá', entrada('palavras', (c.palavras || '').replace(/\*/g, '')), 'Separadas por vírgula. O comando de voz usa essas palavras.')}${campo('subs', 'Detalhes', entrada('subs', (c.subs || []).join(', ')), 'Opcional. Ex.: Casa, Escritório')}
    ${tipo === 'gasto' ? `<label class="opc"><span>Dá para economizar aqui<span class="sub" style="display:block">Entra nas metas de economia</span></span><input type="checkbox" name="flex" ${c.flex ? 'checked' : ''}></label>` : ''}${tipo === 'aplicacao' ? campo('cobre', 'Gastos que esta reserva vai pagar', entrada('cobre', c.cobre || ''), 'Opcional. Ex.: ipva, licenciamento') : ''}<label class="opc"><span>Costuma ser da empresa</span><input type="checkbox" name="emp" ${c.emp ? 'checked' : ''}></label><label class="opc"><span>Ocultar das listas</span><input type="checkbox" name="oculta" ${c.oculta ? 'checked' : ''}></label>`, async d => {
      const nome = d.nome.trim(), sep = s => s.split(',').map(x => x.trim()).filter(Boolean);
      if (limpas.some(x => x !== c && x.tipo === tipo && norm(x.nome) === norm(nome))) throw new Error('Já existe uma categoria com esse nome.');
      const x = { tipo, nome, subs: sep(d.subs), palavras: sep(d.palavras).map(p => p + '**').join(','), flex: !!d.flex, emp: !!d.emp, oculta: !!d.oculta, ...(d.cobre && { cobre: d.cobre.trim() }) }, antigo = c.nome;
      if (!nova && antigo !== nome) { const p = PADRAO.categorias.find(q => q.tipo === tipo && q.nome === antigo)?.palavras; if (p) x.palavras = [p, x.palavras].filter(Boolean).join(','); }
      if (nova) limpas.push(x); else limpas[v] = x;
      if (!nova && antigo !== nome) { await salvar(S.L.filter(l => (l.tipo === tipo && l.categoria === antigo) || (tipo === 'aplicacao' && l.reserva === antigo)).map(l => l.reserva === antigo && tipo === 'aplicacao' ? { ...l, reserva: nome } : { ...l, categoria: nome })); if (tipo === 'aplicacao' && S.cfg.ajustes[antigo]) { const { [antigo]: q, ...r } = S.cfg.ajustes; await salvarCfg('ajustes', { ...r, [nome]: q }); } if (S.cfg.limites[antigo]) { const { [antigo]: q, ...r } = S.cfg.limites; await salvarCfg('limites', { ...r, [nome]: q }); } }
      await salvarCfg('categorias', limpas); toast('Categoria salva.'); A.categorias();
    });
  },
  nomes(v) {
    formulario(v === 'empresas' ? 'Empresas' : 'Bancos', campo('t', 'Um nome por linha', `<textarea name="t" rows="10">${esc(S.cfg[v].join('\n'))}</textarea>`, v === 'empresas' ? 'A primeira é usada quando você diz só “empresa” ou “escritório”. Trocar o nome em uma linha atualiza os lançamentos dela.' : ''), async d => {
      const n = [...new Set(d.t.split('\n').map(x => x.trim()).filter(Boolean))], velho = S.cfg[v];
      if (v === 'empresas' && !n.length) throw new Error('Deixe pelo menos uma empresa.');
      if (n.length === velho.length) for (let i = 0; i < n.length; i++) if (n[i] !== velho[i] && !velho.includes(n[i]) && !n.includes(velho[i])) { const k = v === 'empresas' ? 'perfil' : 'banco', m = S.L.filter(l => l[k] === velho[i]); if (m.length) await salvar(m.map(l => ({ ...l, [k]: n[i] }))); }
      await salvarCfg(v, n); S.perfil = ''; toast('Salvo.'); fechar();
    });
  },
  async conectar() {
    const u = S.url || '', a = await meta('acesso');
    formulario('Sincronização', `<p class="sub">Cole o endereço do servidor criado na sua planilha (termina em /exec). Use o login e a senha definidos lá.</p>${campo('url', 'Endereço', entrada('url', u, 'type="url" required placeholder="https://script.google.com/macros/s/…/exec"'))}${campo('login', 'Login', entrada('login', a?.login, 'required autocomplete="username"'))}${campo('senha', 'Senha', entrada('senha', '', 'type="password" required autocomplete="current-password"'))}`, async d => {
      await conectarServidor(d.url.trim(), d.login.trim(), d.senha); await Acesso.guardarAcesso(d.login.trim(), d.senha); toast('Conectado. Baixando seus dados…'); fechar(); await sinc(true); render();
    });
  },
  async bio() {
    if (S.bio) { await setMeta('bio', null); S.bio = false; toast('Desativado neste aparelho.'); return render(true); }
    if (!await Acesso.temBiometria()) return toast('Este aparelho ou navegador não oferece desbloqueio por rosto ou digital.');
    try { await Acesso.ativarBiometria((await meta('acesso')).login); S.bio = true; toast('Pronto: na próxima vez, entre com rosto ou digital.'); render(true); } catch { toast('Não foi ativado. Confira se o celular tem bloqueio de tela configurado.'); }
  },
  senha() {
    formulario('Trocar senha', `${campo('a', 'Senha atual', entrada('a', '', 'type="password" required autocomplete="current-password"'))}${campo('n', 'Nova senha', entrada('n', '', 'type="password" required minlength="6" autocomplete="new-password"'), 'Pelo menos 6 caracteres.')}`, async d => {
      const ac = await meta('acesso'); if (!await Acesso.conferir(ac.login, d.a)) throw new Error('A senha atual não confere.');
      if (S.url) { if (!navigator.onLine) throw new Error('Conecte-se à internet para trocar a senha em todos os aparelhos.'); const r = await chamar(S.url, { acao: 'senha', token: await meta('token'), atual: d.a, nova: d.n }); await setMeta('token', r.token); }
      await Acesso.guardarAcesso(ac.login, d.n); toast('Senha trocada.'); fechar();
    });
  },
  async falaLiga() { S.falar = !S.falar; await setMeta('falar', S.falar); render(true); }, bloquear: () => { S.dentro = false; telaEntrar(); },
  async instalar() { S.instalar.prompt(); await S.instalar.userChoice; S.instalar = null; render(true); },
  csv() {
    const q = v => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    baixar(`financeiro-${hoje()}.csv`, '\ufeff' + [['Tipo', 'Data', 'Valor', 'Categoria', 'Detalhe', 'Descrição', 'Local / Quem', 'Forma', 'Conta', 'Destino', 'Perfil', 'Banco', 'Reserva', 'Valor da reserva', 'Observação'].map(q).join(';'), ...[...S.L].sort((a, b) => a.data.localeCompare(b.data)).map(l => [q(TIPO1[l.tipo]), q(l.semDia ? l.data.slice(5, 7) + '/' + l.data.slice(0, 4) : dataBr(l.data)), (l.valor / 100).toFixed(2).replace('.', ','), ...[l.categoria, l.sub, l.descricao, l.local, FORMAS[l.forma], l.conta && nomeConta(l.conta), l.destino && nomeConta(l.destino), l.perfil, l.banco, l.reserva, ((l.usoReserva || 0) / 100).toFixed(2).replace('.', ','), l.obs].map(q)].join(';'))].join('\r\n'), 'text/csv');
  },
  async backup() { baixar(`meu-financeiro-${hoje()}.json`, JSON.stringify({ app: 'meu-financeiro', lancamentos: await todos('lanc'), config: await todos('config') }), 'application/json'); },
  restaurar() {
    const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    i.onchange = async () => {
      try {
        const d = JSON.parse(await i.files[0].text()); if (d.app !== 'meu-financeiro') throw 0;
        const ok = d.lancamentos.filter(l => /^[\w-]{1,64}$/.test(l.id) && /^\d{4}-\d\d-\d\d$/.test(l.data) && Number.isInteger(l.valor) && l.tipo in TIPOS), at = new Map((await todos('lanc')).map(l => [l.id, l.updatedAt])), ca = new Map((await todos('config')).map(c => [c.k, c.updatedAt]));
        await gravar('lanc', ok.filter(l => !(at.get(l.id) >= l.updatedAt)).map(l => ({ ...l, sujo: 1 }))); await gravar('config', d.config.filter(c => !(ca.get(c.k) >= c.updatedAt)).map(c => ({ ...c, sujo: 1 })));
        await carregar(); agendar(); render(); toast(`${ok.length} lançamentos lidos da cópia.`);
      } catch { toast('Este arquivo não é uma cópia do Meu Financeiro.'); }
    }; i.click();
  },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || e.target.closest('#app .entrada')) return; A[b.dataset.act]?.(b.dataset.v, b); });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g[data-act]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
app.addEventListener('input', e => { if (e.target.id === 'busca') { S.busca = e.target.value; S.limite = 60; $('#achados').innerHTML = listaItens(); } });
app.addEventListener('change', e => { const d = e.target.dataset; if (d.f) { S[d.f] = e.target.value; $('#achados').innerHTML = listaItens(); } if ('cmp' in d) A.cmp(e.target.value); });
const dica = $('#dica'), mostra = e => {
  const g = e.target.closest?.('[data-dica]'); if (!g) { dica.hidden = true; return; }
  (dlg.open ? dlg : document.body).append(dica); dica.textContent = g.dataset.dica; dica.hidden = false;
  const r = g.getBoundingClientRect(), x = e.clientX ?? r.x + r.width / 2, y = e.clientY ?? r.y; dica.style.left = Math.max(8, Math.min(innerWidth - dica.offsetWidth - 8, x + 12)) + 'px'; dica.style.top = Math.max(8, y - dica.offsetHeight - 12) + 'px';
};
document.addEventListener('pointermove', mostra); document.addEventListener('focusin', e => e.target.matches('[data-dica]:focus-visible') ? mostra(e) : (dica.hidden = true)); document.addEventListener('scroll', () => dica.hidden = true, true);

// ---------- entrada ----------
async function conectarServidor(url, login, senha) {
  if (!urlValida(url)) throw new Error('O endereço deve começar com https://script.google.com/macros/s/ e terminar em /exec.');
  const r = await chamar(url, { acao: 'login', login, senha });
  if (S.url !== url) await setMeta('rev', 0);
  await setMeta('url', url); await setMeta('token', r.token); S.url = url;
}
async function telaEntrar(erro = '') {
  fechar(); const a = await meta('acesso'), bio = a && await meta('bio'), pre = new URLSearchParams(location.hash.slice(1)).get('sync') || '';
  app.innerHTML = `<div class="entrada"><form><img src="icons/icone-192.png" alt=""><h1>Meu Financeiro</h1>${a ? '' : '<p class="sub">Primeiro acesso neste aparelho. Com o endereço da planilha, use o login e a senha definidos lá. Sem ele, escolha agora um login e uma senha.</p>'}
  ${campo('login', 'Login', entrada('login', '', 'required autocomplete="username" autocapitalize="none"'))}${campo('senha', 'Senha', entrada('senha', '', `type="password" required minlength="6" autocomplete="current-password"`))}${a ? '' : campo('url', 'Endereço da planilha (opcional)', entrada('url', urlValida(pre) ? pre : '', 'type="url" placeholder="https://script.google.com/…/exec"'))}
  <p class="erro" ${erro ? '' : 'hidden'}>${esc(erro)}</p><button class="btn p">Entrar</button>${bio ? '<button type="button" class="btn" id="rosto">Entrar com rosto ou digital</button>' : ''}</form></div>`;
  const f = app.querySelector('form'), er = f.querySelector('.erro'), falha = m => { er.textContent = m; er.hidden = false; };
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('.btn.p'), login = f.login.value.trim(), senha = f.senha.value; b.disabled = true; er.hidden = true;
    try {
      if (!a) { const u = f.url.value.trim(); if (u) await conectarServidor(u, login, senha); await Acesso.guardarAcesso(login, senha); history.replaceState(null, '', location.pathname); return await entrar(true); }
      if (await Acesso.conferir(login, senha)) return await entrar();
      if (S.url && navigator.onLine) { await conectarServidor(S.url, login, senha); await Acesso.guardarAcesso(login, senha); return await entrar(); } // senha trocada em outro aparelho
      falha('Login ou senha incorretos.');
    } catch (x) { falha(x.message); } finally { b.disabled = false; }
  };
  const rosto = f.querySelector('#rosto'), porRosto = async () => { try { if (await Acesso.entrarBiometria()) return entrar(); } catch { /* cancelado */ } falha('Não reconhecido. Use a senha.'); };
  if (rosto) { rosto.onclick = porRosto; }
}
async function entrar(primeira) {
  S.dentro = true; await carregar(); S.bio = !!await meta('bio'); if (IOS && !await meta('falarIOS')) { await setMeta('falarIOS', 1); await setMeta('falar', false); } S.falar = (await meta('falar')) ?? true;
  navigator.storage?.persist?.(); render(); if (primeira && S.url) await sinc(true); else sinc();
  const ac = new URLSearchParams(location.search).get('acao'); if (ac) { history.replaceState(null, '', location.pathname); ac === 'voz' ? A.voz() : A.novo(); }
  if (primeira && await Acesso.temBiometria()) { abrir('Entrar mais rápido', `<p>Quer usar o rosto ou a digital deste aparelho nas próximas vezes? A senha continua valendo.</p><div class="acoes"><button class="btn" data-act="fechar">Agora não</button><button class="btn p" id="sim">Ativar</button></div>`); $('#sim').onclick = async () => { await A.bio(); fechar(); }; }
}
let saiu = 0;
addEventListener('visibilitychange', () => { if (document.hidden) saiu = Date.now(); else if (S.dentro) { if (Date.now() - saiu > 5 * 60000) A.bloquear(); else sinc(); } });
addEventListener('online', () => S.dentro && sinc()); addEventListener('offline', () => { S.sync = S.url ? 'offline' : 'local'; pintarNuvem(); });
setInterval(() => S.dentro && !document.hidden && navigator.onLine && sinc(), 60000);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.instalar = e; if (S.dentro && S.tela === 'mais') render(true); });
if ('serviceWorker' in navigator) { navigator.serviceWorker.register('./sw.js', { type: 'module' }).catch(console.error); navigator.serviceWorker.onmessage = async e => { if (e.data === 'sincronizado' && S.dentro) { await carregar(); pintarNuvem(); } }; }
S.url = await meta('url');
telaEntrar();
