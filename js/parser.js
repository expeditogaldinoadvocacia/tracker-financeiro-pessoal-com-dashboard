// Interpreta frases em português: "gastei 45 reais de almoço no Sabor Caseiro, no pix da conta PF".
// Não depende de internet: funciona também com texto digitado.
export const norm = s => [...(s || '').normalize('NFC')].map(ch => ch.length > 1 ? '-' : (ch.normalize('NFD')[0] || ch).toLowerCase()).join('');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const UNI = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const DEZ = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const DZS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CEN = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const apaga = (s, a, b, com = ' ') => s.slice(0, a) + com.repeat(b - a) + s.slice(b);

/** "1.250,00" | "45,9" | "1250.50" -> centavos */
export function centavos(t) {
  t = String(t).replace(/[^\d.,-]/g, '');
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  else t = t.replace(/,/g, '');
  const v = Math.round(parseFloat(t) * 100);
  return Number.isFinite(v) ? v : 0;
}

function datas(n, hoje) {
  const H = new Date(hoje + 'T12:00'), mais = d => { const x = new Date(H); x.setDate(x.getDate() + d); return iso(x); };
  const ano4 = a => !a ? 0 : +a < 100 ? 2000 + +a : +a;
  const monta = (d, m, a) => {
    d = +d;
    let y = ano4(a) || H.getFullYear();
    if (m == null) { m = H.getMonth(); if (!a && d > H.getDate()) { m--; if (m < 0) { m = 11; y--; } } }
    else if (!a && new Date(y, m, d, 12) > new Date(+H + 31 * 864e5)) y--;
    const x = new Date(y, m, d, 12);
    return x.getMonth() === m && x.getDate() === d ? iso(x) : null;
  };
  const M = MES.join('|'), R = [
    [/\b(antes de ontem|anteontem)\b/, () => mais(-2)], [/\bontem\b/, () => mais(-1)], [/\b(hoje|agora( ha pouco)?)\b/, () => mais(0)],
    [/\b(?:no |em )?(?:dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/, m => monta(m[1], m[2] - 1, m[3])],
    [new RegExp(`\\b(?:no |em )?(?:dia )?(\\d{1,2}|primeiro)[oº°]? de (${M})(?: (?:de |do ano de )?(\\d{4}))?\\b`), m => monta(m[1] === 'primeiro' ? 1 : m[1], MES.indexOf(m[2]), m[3])],
    [/\b(?:no )?dia (\d{1,2}|primeiro)\b/, m => monta(m[1] === 'primeiro' ? 1 : m[1])],
    [/\b(?:no )?mes passado\b/, () => iso(new Date(H.getFullYear(), H.getMonth() - 1, 1, 12)) + '~'],
    [new RegExp(`\\b(?:no mes de|em|referente a|do mes de|de) (${M})(?: (?:de )?(\\d{4}))?\\b`), m => { const r = monta(1, MES.indexOf(m[1]), m[2]); return r && r + '~'; }],
    [new RegExp(`\\b(?:(?:n[ao]|ness[ae]|nest[ae]) (?:ultim[ao] )?(${SEM.join('|')})(?:[ -]feira)?(?: passad[ao])?|(${SEM.join('|')})(?:[ -]feira(?: passada)?| passad[ao]))\\b`),
      m => { let d = (H.getDay() - SEM.indexOf(m[1] || m[2]) + 7) % 7 || 7; return mais(-d); }],
  ];
  for (const [re, f] of R) {
    const m = re.exec(n);
    if (m) { const v = f(m); if (v) return { data: v.replace('~', ''), semDia: v.endsWith('~'), a: m.index, b: m.index + m[0].length }; }
  }
  return null;
}

/** Localiza valores em dinheiro, por extenso ou em algarismos. */
export function valores(n) {
  const T = [...n.matchAll(/r\$|\d+(?:[.,]\d+)*|[a-z]+|[^\s]/g)].map(m => ({ t: m[0], a: m.index, b: m.index + m[0].length }));
  const num = i => { // -> {v (reais), i (próximo token), pal}
    let t = T[i]?.t; if (t == null) return null;
    let v, pal = false, j = i;
    if (/^\d/.test(t)) { v = centavos(t) / 100; j++; }
    else {
      const grupo = k => { let s = 0, ok = false, nivel = 9, q = k;
        for (;;) {
          let p = q; if (ok && T[p]?.t === 'e') p++;
          const w = T[p]?.t, nv = w in CEN ? 3 : w in DZS ? 2 : w in DEZ ? 1 : w in UNI ? 1 : 0;
          if (!nv || nv >= nivel || (ok && w === 'zero') || (ok && T[q]?.t !== 'e' && nv < 3)) break;
          if (ok && ultimo === 'cem') break;
          s += CEN[w] ?? DZS[w] ?? DEZ[w] ?? UNI[w]; var ultimo = w; nivel = nv; ok = true; q = p + 1;
        }
        return ok ? { s, q } : null; };
      const g = grupo(i);
      if (g) { v = g.s; j = g.q; pal = true; } else if (t === 'mil') v = null; else return null;
      if (T[j]?.t === 'mil' || v === null) {
        v = (v ?? 1) * 1000; j++; pal = true;
        const r = grupo(T[j]?.t === 'e' ? j + 1 : j); if (r && r.s > 0) { v += r.s; j = r.q; }
        return { v, j, pal };
      }
      return { v, j, pal };
    }
    if (T[j]?.t === 'mil') {
      v *= 1000; j++;
      const k = T[j]?.t === 'e' ? j + 1 : j, r = /^\d{1,3}$/.test(T[k]?.t || '') ? { v: +T[k].t, j: k + 1 } : (T[k]?.t in CEN || T[k]?.t in DZS) ? num(k) : null;
      if (r && r.v < 1000) { v += r.v; j = r.j; }
    }
    return { v, j, pal };
  };
  const out = [];
  for (let i = 0; i < T.length;) {
    const rs = T[i].t === 'r$', ini = T[i].a, r = num(rs ? i + 1 : i);
    if (!r) { i++; continue; }
    let { v, j, pal } = r, moeda = rs;
    if (/^(x|vezes|parcelas?|kg|quilos?|litros?|%)$/.test(T[j]?.t || '')) { i = j; continue; }
    if (/^(reais|real|contos?|pilas?|paus?)$/.test(T[j]?.t || '')) { moeda = true; j++; }
    if (T[j]?.t === 'centavos') { v /= 100; moeda = true; j++; }
    else if (Number.isInteger(v)) {
      const e = T[j]?.t === 'e' ? j + 1 : -1, c = e > 0 ? num(e) : null;
      if (c && Number.isInteger(c.v) && c.v < 100) {
        if (T[c.j]?.t === 'centavos') { v += c.v / 100; j = c.j + 1; moeda = true; }
        else if (c.v >= 10 && v < 1000 && !/^(r\$|no|na|em|de|do|da|com|reais|real|para|pra|por|pro)$/.test(T[c.j]?.t || '')) { v += c.v / 100; j = c.j; }
        else if (c.v >= 10 && v < 100 && pal && c.pal) { v += c.v / 100; j = c.j; if (/^reais$/.test(T[j]?.t || '')) { j++; moeda = true; } }
      }
    }
    const prox = T[j]?.t, ant = T[i - 1]?.t;
    const forte = moeda || (!(pal && v < 2) && (ant === 'por' || ant === 'foi' || ant === 'deu' || ant === 'custou' || prox == null || /^(no|na|nos|nas|em|de|do|da|com|para|pra|pro|pelo|pela|[,.;]|pix|e|debito|credito|boleto|dinheiro)$/.test(prox)));
    if (v > 0) out.push({ v: Math.round(v * 100), a: ini, b: T[j - 1].b, moeda, forte, art: pal && v < 2 && !moeda });
    i = Math.max(j, i + 1);
  }
  const fortes = out.filter(x => x.forte);
  if (fortes.length) return fortes;
  const uteis = out.filter(x => !x.art).sort((a, b) => b.v - a.v);
  return uteis.slice(0, 1);
}

const FORMA = [
  ['credito', /\b(?:(?:no|com|pelo|via|em) )?(?:meu )?cartao de credito\b|\b(?:no|em|pelo) credito\b|\bcredito\b|\bparcelad[oa]s?\b|\bem \d+ ?(?:x|vezes)\b/],
  ['debito', /\b(?:(?:no|com|pelo|via|em) )?(?:cartao de |cartao no )?debito(?: automatico)?\b/],
  ['pix', /\b(?:(?:no|via|por|pelo|com|em|de|um|fiz|fez) )*pix\b/],
  ['especie', /\b(?:(?:em|no|com) )?(?:dinheiro(?: vivo)?|especie|especies|cedulas?)\b|\bem maos\b/],
  ['boleto', /\b(?:(?:no|via|por|pelo|com|em) )?boleto\b/],
  ['transferencia', /\b(?:(?:por|via|em|com|uma|de) )?(?:transferencia(?: bancaria)?|ted|doc)\b|\btransferi(?:u|ram|do|da)\b/],
  ['deposito', /\b(?:(?:por|via|em|com|um|de) )?deposito(?: bancario| em conta)?\b|\bdeposit(?:ou|aram|ado|ada)\b/],
  ['credito', /\b(?:no|com o|com|pelo) (?:meu )?cartao\b/],
];
const PF = '(?:pessoa fisica|p\\.? ?f\\b\\.?|pe ?efe\\b|conta pessoal)', PJ = '(?:pessoa juridica|p\\.? ?j\\b\\.?|pe ?jota\\b|conta (?:da empresa|do escritorio|juridica|empresarial|da firma))';
const PRE = '(?:(?:n[ao]|d[ao]|pel[ao]|pra|para|a|em|de|minha|meu|conta|banco) )*';
const contaDe = n => {
  const r = [];
  for (const [k, p] of [['pf', PF], ['pj', PJ]]) for (const m of n.matchAll(new RegExp(`\\b${PRE}${p}`, 'g'))) r.push({ k, a: m.index, b: m.index + m[0].length, para: /\b(pra|para|na|no)\b/.test(m[0]), de: /\b(da|do|de)\b/.test(m[0]) });
  return r.sort((x, y) => x.a - y.a);
};
const V = {
  gasto: /\b(usei|gastei|paguei|comprei|gasto|gastamos|pagamos|compramos|despesa|compra|pagamento|abasteci|almocei|jantei|lanchei|custou|emprestei)\b/,
  ganho: /\b(recebi|recebemos|recebimento|recebido|ganhei|ganho|entrou|entraram|entrada de|caiu|caiu na conta|me pagou|me pagaram|me (?:deu|deram|transferiu|depositou|mandou|enviou)|pagaram|depositaram|depositou|faturei|vendi|restituicao|rendeu|reembolso)\b/,
  aplicacao: /\b(apliquei|aplicar|aplicacao|aplicado|investi|investir|investimento em|guardei|guardar|poupei|poupar|reservei|reservar|separei|aportei|aporte|juntei)\b/,
};
const STOP = new Set('de do da dos das e em no na nos nas com por para pra pro a o as os um uma que foi ao meu minha reserva outros outras gastos gasto conta casa fontes renda pessoal'.split(' '));
const tem = (n, p) => new RegExp(`(?:^|[^a-z0-9])${esc(p)}(?:s|es)?(?![a-z0-9])`).test(n);

export function classificar(tipo, n, ctx, chaves = []) {
  const pts = new Map(), cats = ctx.categorias.filter(c => c.tipo === tipo && !c.oculta);
  const soma = (c, p) => pts.set(c, (pts.get(c) || 0) + p);
  for (const c of cats) {
    for (const w of new Set(norm(c.nome).split(/[^a-z0-9]+/))) if (w.length > 2 && !STOP.has(w) && tem(n, w)) soma(c, 3.5);
    if (tem(n, norm(c.nome))) soma(c, 3);
    for (const p of norm(c.palavras).split(',')) { const w = p.replace(/\*/g, '').trim(); if (w && tem(n, w)) soma(c, 2 + (p.match(/\*/g)?.length || 0) * 1.2 + (w.includes(' ') ? .6 : 0)); }
    for (const s of c.subs || []) if (norm(s).length > 1 && !['casa', 'escritorio'].includes(norm(s)) && tem(n, norm(s))) soma(c, 4);
  }
  // Aprende com o histórico: mesmo local ou mesma descrição vai para onde você costuma colocar.
  for (const k of chaves) { const h = k && ctx.historico?.get(tipo + '|' + norm(k)); const c = h && cats.find(c => c.nome === h); if (c) soma(c, 7); }
  let melhor = null, mp = 0;
  for (const [c, p] of pts) if (p > mp) { melhor = c; mp = p; }
  const reserva = { gasto: 'outros gastos', ganho: 'outras fontes de renda', aplicacao: 'investimentos' }[tipo];
  return { cat: melhor || cats.find(c => norm(c.nome) === reserva) || cats[cats.length - 1], certeza: mp };
}

const bonito = s => s.trim().replace(/\s+/g, ' ').replace(/^(o|a|os|as|um|uma|meu|minha)\s+/i, '').replace(/(^|\s)(\p{L})(\p{L}{2,})/gu, (_, e, a, b) => e + a.toUpperCase() + b).replace(/^\p{L}/u, x => x.toUpperCase());

function umLancamento(txt, base, ctx) {
  let n = norm(txt), t = txt, r = n; // r = frase sem os trechos já entendidos
  const falta = [], corta = (a, b) => { r = apaga(r, a, b, '|'); };
  const L = { valor: 0, data: ctx.hoje, semDia: false, forma: '', conta: '', destino: '', perfil: '', banco: '', sub: '', local: '', descricao: '' };
  const d = datas(r, ctx.hoje);
  if (d) { L.data = d.data; L.semDia = d.semDia; corta(d.a, d.b); } else if (base.data) { L.data = base.data; L.semDia = base.semDia; }
  const val = valores(r)[0];
  if (val) { L.valor = val.v; corta(val.a, val.b); }
  const contas = contaDe(r); contas.forEach(c => corta(c.a, c.b));

  const fatura = /\bfatura\b/.test(n);
  const primeiro = k => V[k].exec(n)?.index ?? 1e9;
  let tipo = ['gasto', 'ganho', 'aplicacao'].sort((a, b) => primeiro(a) - primeiro(b))[0];
  const semVerbo = primeiro(tipo) === 1e9;
  if (semVerbo) tipo = base.tipo || 'gasto';
  if (semVerbo && !base.tipo && /\breserva\b/.test(n) && !/\b(da|com a|pela) reserva\b/.test(n)) tipo = 'aplicacao';
  let mov = null;
  if (/\b(saquei|saque|sacar)\b/.test(n)) mov = ['Saque', contas[0]?.k || '', 'especie'];
  else if (/\b(resgatei|resgate)\b/.test(n)) mov = ['Resgate de aplicação', 'aplicacao', contas[0]?.k || 'pf'];
  else if (/\b(transferi|passei|mandei)\b/.test(n) && contas.length === 2 && contas[0].k !== contas[1].k) mov = ['Transferência entre contas', contas[0].k, contas[1].k];
  else if (/\b(depositei|coloquei|transferi|botei|mandei)\b/.test(n)) {
    const ap = classificar('aplicacao', n, ctx);
    if (ap.certeza >= 3 || /\b(reserva|poupanca|aplicac)/.test(n)) tipo = 'aplicacao';
    else if (/\bdepositei\b/.test(n)) mov = ['Depósito em conta', 'especie', contas[0]?.k || ''];
    else if (semVerbo) tipo = 'gasto';
  }
  if (/\b(estorno|estornaram|devolucao|devolveram)\b/.test(n)) { tipo = 'gasto'; L.valor = -L.valor; }

  // "com a reserva do IPVA", "com o dinheiro que guardei": o gasto sai de uma aplicação.
  if (tipo === 'gasto' && !mov) {
    const re = /(?:\b(?:com|usando|usei|tirei|tirando|de|d[ao]|pel[ao]|na|n?o|a|minha|meu) )*(?:\b(?:dinheiro|valor|quantia) )?(?:\b(?:com|da|pela|na) (?:a )?(?:minha )?reserva(?: (?:d[aeo]s?|para|pra) (?:o |a )?[a-z0-9]+(?: de ano)?)?|\bque (?:eu )?(?:ja )?(?:guardei|juntei|separei|reservei|estava (?:guardado|separado|reservado)|tinha (?:guardado|juntado|separado))(?: (?:para|pra|pro) (?:isso|ele|ela))?|\b(?:dinheiro|valor) (?:guardado|separado|reservado))\b/;
    const m = re.exec(r); if (m) { L.daReserva = true; corta(m.index, m.index + m[0].length); }
  }
  let nc = n; // texto usado para escolher a categoria
  for (const [k, re] of FORMA) { const m = re.exec(r); if (m && !(k === 'credito' && fatura) && !(k === 'deposito' && mov)) { L.forma ||= k; corta(m.index, m.index + m[0].length); nc = apaga(nc, m.index, m.index + m[0].length); if (k !== 'credito') break; } }
  L.forma ||= base.forma || '';
  const emps = ctx.empresas || [];
  for (const e of emps) { const ne = norm(e), i = n.indexOf(ne); if (i >= 0) { L.perfil = e; corta(i, i + ne.length); } }
  if (!L.perfil) {
    const m = /\b(?:(?:gasto|despesa|compra|ganho|valor) )?(?:(?:d[ao]|pel[ao]|para [ao]|pr[ao]|pra) )?(?:minha )?(empresa|firma|advocacia)\b|\b(?:gasto|despesa|compra|material) (?:d|par|pr)[ao]s?(?: o)? escritorio\b|\b(?:para o|pro) escritorio\b/.exec(r);
    if (m) { L.perfil = emps[0] || 'Empresa'; if (emps.length > 1) falta.push('perfil'); corta(m.index, m.index + m[0].length); }
    const p = /\b(?:(?:gasto|despesa|compra|uso|ganho) )?pessoal\b/.exec(r);
    if (p && !L.perfil) { L.perfil = 'Pessoal'; corta(p.index, p.index + p[0].length); }
  }
  for (const b of ctx.bancos || []) {
    const nb = norm(b), curto = nb.replace(/ (economica|bank|pactual)$/, '').replace(/^banco do (?=nordeste)/, 'banco do ');
    const ambiguo = ['caixa', 'inter', 'rico', 'next', 'original', 'neon', 'safra', 'will'].includes(curto);
    const re = new RegExp(ambiguo ? `\\b(?:(?:n[ao]|d[ao]|pel[ao]) )?(?:banco )?${esc(nb)}\\b|\\b(?:n[ao]|d[ao]|pel[ao]|banco) (?:banco )?${esc(curto)}\\b(?! de)` : `\\b(?:(?:n[ao]|d[ao]|pel[ao]) )?(?:banco )?${esc(curto)}\\b`);
    const m = re.exec(r);
    if (m && (tipo === 'aplicacao' || mov || /banco/.test(m[0]) || contas.length || L.forma)) { L.banco = b; corta(m.index, m.index + m[0].length); break; }
  }
  L.conta = L.forma === 'especie' ? 'especie' : L.forma === 'credito' ? 'cartao' : contas[0]?.k || (L.forma === (base.forma || L.forma) ? base.conta || '' : '');
  if (L.conta === 'especie' && tipo === 'aplicacao' && contas[0]) L.conta = 'especie';

  // Local e descrição a partir do que sobrou da frase.
  const pega = re => { const m = re.exec(r); if (!m) return null; const i = m.index + m[0].lastIndexOf(m[1]); return { s: bonito(t.slice(i, i + m[1].length)), n: m[1] }; };
  const FIM = '(?=\\s*(?:$|[|,.;]|\\b(?:no|na|nos|nas|em|com|por|para|pra|pro|pelo|pela|que|foi|e|mais|deu|custou|referente|via)\\b))';
  const CH = "((?:(?!\\b(?:no|na|nos|nas|em|com|por|para|pra|pro|pelo|pela|que|foi|e|deu|custou|referente|via)\\b)[a-z0-9&'º \\-])+?)";
  const generico = /^(almoco|jantar|janta|lanche|cafe|cafe da manha|credito|debito|conta|cartao|hoje|valor|total|mim|gente|casa|reserva|banco|dinheiro|aplicacao|investimento)$/;
  const em = pega(new RegExp(`\\b(?:no|na|nos|nas|em|pelo|pela) ${CH}${FIM}`));
  if (em && !generico.test(em.n.trim())) L.local = em.s;
  if (tipo === 'ganho') {
    const quem = pega(new RegExp(`\\b(?:do|da|dos|das) ${CH}${FIM}`)) || pega(/\b(?:o|a) ([a-z]+(?: [a-z]+)?) me (?:pagou|deu|transferiu|depositou|mandou|enviou)/);
    if (quem && !generico.test(quem.n.trim())) L.local ||= quem.s;
    const q = pega(new RegExp(`\\b(?:de|referente a|referente ao) ${CH}(?=\\s*(?:$|[|,.;]|\\b(?:no|na|em|do|da|com|por|para|e)\\b))`));
    if (q && q.n.trim().length > 2) L.descricao = q.s;
  } else {
    const q = pega(new RegExp(`\\b(?:comprei|paguei|gastei) (?!de |do |da |com |no |na |em |por )${CH}${FIM}`))
      || pega(new RegExp(`\\b(?:com|de|do|da) (?!o |a )${CH}${FIM}`)) || pega(new RegExp(`\\b(?:com|para|pra|pro) ${CH}${FIM}`));
    if (q && q.n.trim().length > 1 && !generico.test(q.n.trim())) L.descricao = q.s;
    const ref = /\b(almocei|almoco|jantei|jantar|janta|lanchei|lanche|cafe da manha|abasteci)\b/.exec(n);
    if (!L.descricao && ref) L.descricao = { almocei: 'Almoço', almoco: 'Almoço', jantei: 'Jantar', jantar: 'Jantar', janta: 'Jantar', lanchei: 'Lanche', lanche: 'Lanche', 'cafe da manha': 'Café da manhã', abasteci: 'Combustível' }[ref[1]];
  }
  if (!L.descricao && !L.local) {
    const s = t.split('').map((ch, i) => r[i] === '|' ? ' ' : ch).join('').replace(/\b(gastei|paguei|comprei|recebi|apliquei|investi|guardei|reais|de|com|no|na|em|e|o|a|por|foi|um|uma)\b/gi, ' ').replace(/[,.;]/g, ' ').trim();
    if (s.length > 2) L.descricao = bonito(s);
  }

  const resg = mov?.[1] === 'aplicacao' && classificar('aplicacao', n.replace(/aplicac\w+|investiment\w+/g, ' '), ctx);
  if (mov) return { ...L, reserva: resg?.certeza >= 3 ? resg.cat.nome : '', tipo: 'movimentacao', categoria: mov[0], conta: mov[1], destino: mov[2], perfil: '', forma: L.forma, descricao: '', local: '', falta: [!mov[1] && 'conta', !mov[2] && 'destino', resg && resg.certeza < 3 && 'reservaMov'].filter(Boolean), certeza: 9 };
  if (fatura && tipo === 'gasto') L.fatura = true;
  if (L.descricao && tem(norm(L.local), norm(L.descricao))) L.descricao = '';
  let { cat, certeza } = classificar(tipo, nc, ctx, [L.local, L.descricao]);
  if (!certeza && tipo === 'gasto' && L.forma === 'credito' && !L.local && !L.descricao) { // "paguei 300 do cartão de crédito"
    ({ cat, certeza } = classificar(tipo, n, ctx)); L.fatura = true; L.forma = ''; L.conta = contas[0]?.k || '';
  }
  if (L.fatura) { L.descricao = 'Fatura'; L.local = ''; }
  L.sub = (cat.subs || []).find(s => tem(n, norm(s))) || ((cat.subs || []).includes('Casa') ? 'Casa' : '');
  if (!L.perfil) L.perfil = cat.emp || (L.sub && norm(L.sub) === 'escritorio') ? emps[0] || 'Pessoal' : base.perfil || 'Pessoal';
  if (tipo === 'aplicacao' && L.local && !L.banco) { L.descricao ||= ''; if (tem(norm(cat.nome), norm(L.local).split(' ')[0])) L.local = ''; }
  if (!certeza) falta.push('categoria');
  if (!L.forma) falta.push('forma');
  if (!L.conta && L.forma !== 'especie' && L.forma !== 'credito') falta.push('conta');
  if (tipo === 'aplicacao' && !L.banco) falta.push('banco');
  if (tipo === 'gasto' && cat.flex && !L.local && !L.fatura) falta.push('local');
  return { ...L, tipo, categoria: cat.nome, falta, certeza };
}

/** Frase -> lista de lançamentos (a mesma frase pode ter vários). */
export function interpretar(frase, ctx) {
  const txt = frase.normalize('NFC').replace(/\s+/g, ' ').trim(), n = norm(txt);
  let semData = n; for (let d; (d = datas(semData, ctx.hoje));) semData = apaga(semData, d.a, d.b, '|');
  const vs = valores(semData);
  if (!vs.length) return [];
  const cortes = [0];
  for (let i = 1; i < vs.length; i++) {
    const entre = n.slice(vs[i - 1].b, vs[i].a), m = [...entre.matchAll(/(?:,|;|\.)? (?:e|mais|depois|tambem) |[,;] ?|\. /g)].pop();
    if (m) cortes.push(vs[i - 1].b + m.index + m[0].length); else if (vs[i].moeda && !vs[i - 1].moeda) { /* "2 camisas por 50 reais" */ }
  }
  cortes.push(txt.length);
  let partes = []; for (let i = 0; i + 1 < cortes.length; i++) partes.push(txt.slice(cortes[i], cortes[i + 1]).replace(/[\s,;.]+$/, ''));
  // "recebi 1000 do João, 500 em espécie e 500 no pix": o total não vira um lançamento a mais.
  if (partes.length > 2) {
    const v = partes.map(p => valores(norm(p))[0]), resto = v.slice(1).reduce((s, x) => s + (x?.v || 0), 0);
    if (v[0] && v[0].v === resto) { const cab = partes[0].slice(0, v[0].a) + '#' + partes[0].slice(v[0].b); partes = partes.slice(1).map(p => cab.replace('#', p.slice(valores(norm(p))[0].a, valores(norm(p))[0].b)) + ' ' + p.slice(valores(norm(p))[0].b)); }
  }
  const out = []; let base = {};
  for (const p of partes) { const l = umLancamento(p, base, ctx); if (l.valor) { out.push(l); base = { tipo: l.tipo === 'movimentacao' ? undefined : l.tipo, data: l.data, semDia: l.semDia, forma: l.forma, conta: l.conta, perfil: base.perfil }; } }
  // "50 no mercado e 30 na farmácia, no pix da PF": a forma dita no fim vale para os anteriores.
  for (let i = out.length - 2; i >= 0; i--) { const a = out[i], b = out[i + 1]; if (!a.forma && b.forma && a.tipo === b.tipo) { a.forma = b.forma; a.conta = b.conta; a.falta = a.falta.filter(f => f !== 'forma' && !(f === 'conta' && b.conta)); } }
  return out;
}
