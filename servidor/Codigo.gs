/**
 * MEU FINANCEIRO - servidor de sincronizacao (versao 2)
 * Cole em um projeto do Apps Script e implante como "App da Web"
 * (Executar como: Eu | Quem pode acessar: Qualquer pessoa). O acesso aos dados exige login e senha.
 */
const LOGIN_INICIAL = 'SEU_LOGIN';
const SENHA_INICIAL = 'SUA_SENHA';
const ID_PLANILHA = ''; // vazio: usa a planilha em que o script foi criado

const ABA = 'Lançamentos', ABA_CFG = 'Config';
const COLS = ['ID', 'Tipo', 'Data', 'Ano', 'Mês', 'Valor (R$)', 'Categoria', 'Subcategoria', 'Descrição', 'Local / Quem', 'Forma', 'Conta', 'Destino', 'Perfil', 'Banco', 'Observação', 'Sem dia', 'Excluído', 'Atualizado em', 'Revisão', 'Reserva', 'Valor da reserva', 'Já resgatado', 'Marcas'];
const CFG = ['Chave', 'Valor', 'Atualizado em', 'Revisão'];
const DIAS_TOKEN = 180, MAX_ERROS = 8;

function doGet() {
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif">Servidor do Meu Financeiro ativo. Copie o endereço desta página (termina em /exec) e cole no aplicativo, em Ajustes &gt; Sincronização.</p>');
}

function doPost(e) {
  let r;
  try {
    const p = JSON.parse(e.postData.contents);
    if (p.acao === 'login') r = login_(p);
    else if (!sessao_(p.token)) r = { ok: false, codigo: 'login', erro: 'Sessão expirada. Entre novamente.' };
    else if (p.acao === 'sync') r = sync_(p);
    else if (p.acao === 'senha') r = trocarSenha_(p);
    else if (p.acao === 'sair') { PropertiesService.getScriptProperties().deleteProperty('t_' + hash_(p.token)); r = { ok: true }; }
    else r = { ok: false, erro: 'Ação desconhecida.' };
  } catch (x) {
    console.error(x);
    r = { ok: false, erro: 'Erro no servidor: ' + x.message };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

let _ss;
function planilha_() { return _ss || (_ss = ID_PLANILHA ? SpreadsheetApp.openById(ID_PLANILHA) : SpreadsheetApp.getActive()); }
function gatilho_() { // edições feitas direto na planilha também chegam ao aplicativo
  try { if (!ScriptApp.getProjectTriggers().length) ScriptApp.newTrigger('aoEditar').forSpreadsheet(planilha_().getId()).onEdit().create(); } catch (x) { console.error(x); }
}

// ---------- acesso ----------
function hash_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8));
}
function hashSenha_(senha, sal) { let h = sal + senha; for (let i = 0; i < 200; i++) h = hash_(sal + h); return h; }
function credencial_() {
  const P = PropertiesService.getScriptProperties();
  if (!P.getProperty('senha')) {
    const sal = Utilities.getUuid();
    P.setProperties({ login: LOGIN_INICIAL, sal: sal, senha: hashSenha_(SENHA_INICIAL, sal) });
  }
  return P.getProperties();
}
function login_(p) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const cache = CacheService.getScriptCache(), erros = Number(cache.get('erros') || 0);
    if (erros >= MAX_ERROS) return { ok: false, codigo: 'bloqueado', erro: 'Muitas tentativas. Aguarde 15 minutos.' };
    const c = credencial_();
    if (String(p.login || '').trim().toLowerCase() !== c.login.toLowerCase() || hashSenha_(String(p.senha || ''), c.sal) !== c.senha) {
      cache.put('erros', String(erros + 1), 900);
      return { ok: false, codigo: 'senha', erro: 'Login ou senha incorretos.' };
    }
    cache.remove('erros');
    gatilho_();
    return { ok: true, token: novoToken_(c), login: c.login };
  } finally { lock.releaseLock(); }
}
function novoToken_(props) {
  const P = PropertiesService.getScriptProperties(), agora = Date.now();
  Object.keys(props).forEach(k => { if (k.indexOf('t_') === 0 && Number(props[k]) < agora) P.deleteProperty(k); });
  const t = Utilities.getUuid() + Utilities.getUuid();
  P.setProperty('t_' + hash_(t), String(agora + DIAS_TOKEN * 864e5));
  return t;
}
function sessao_(t) {
  return !!t && Number(PropertiesService.getScriptProperties().getProperty('t_' + hash_(t)) || 0) > Date.now();
}
function trocarSenha_(p) {
  const c = credencial_();
  if (hashSenha_(String(p.atual || ''), c.sal) !== c.senha) return { ok: false, erro: 'A senha atual não confere.' };
  if (String(p.nova || '').length < 6) return { ok: false, erro: 'Use pelo menos 6 caracteres.' };
  const P = PropertiesService.getScriptProperties(), sal = Utilities.getUuid();
  Object.keys(c).forEach(k => { if (k.indexOf('t_') === 0) P.deleteProperty(k); }); // desconecta os outros aparelhos
  P.setProperties({ sal: sal, senha: hashSenha_(p.nova, sal) });
  return { ok: true, token: novoToken_({}) };
}

// ---------- dados ----------
function aba_(nome, cab) {
  const ss = planilha_();
  let s = ss.getSheetByName(nome);
  if (!s) { s = ss.insertSheet(nome); s.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold'); s.setFrozenRows(1); }
  if (s.getMaxColumns() < cab.length) s.insertColumnsAfter(s.getMaxColumns(), cab.length - s.getMaxColumns());
  const faltam = s.getRange(1, 1, 1, cab.length).getValues()[0].some(x => !x);
  if (faltam) s.getRange(1, 1, 1, cab.length).setValues([cab]);
  return s;
}
function linhas_(s, n) { const u = s.getLastRow(); return u < 2 ? [] : s.getRange(2, 1, u - 1, n).getValues(); }
function txt_(v) { v = v == null ? '' : String(v).slice(0, 2000); return /^[=+\-@']/.test(v) ? "'" + v : v; } // texto nunca vira fórmula
function data_(v) { return v instanceof Date ? Utilities.formatDate(v, planilha_().getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(v); }
function paraObj_(l) {
  return { id: String(l[0]), tipo: String(l[1]), data: data_(l[2]), valor: Math.round(Number(l[5]) * 100) || 0, categoria: String(l[6]), sub: String(l[7]), descricao: String(l[8]), local: String(l[9]),
    forma: String(l[10]), conta: String(l[11]), destino: String(l[12]), perfil: String(l[13]), banco: String(l[14]), obs: String(l[15]), semDia: l[16] === 'SIM', excluido: String(l[17]).toUpperCase() === 'SIM', updatedAt: Number(l[18]) || 0,
    reserva: String(l[20] || ''), usoReserva: Math.round(Number(l[21]) * 100) || 0, usoResgatado: Math.round(Number(l[22]) * 100) || 0, repetido: /R/.test(l[23]), semReserva: /N/.test(l[23]) };
}
function paraLinha_(o, rev) {
  const d = String(o.data);
  return [txt_(o.id), txt_(o.tipo), d, Number(d.slice(0, 4)), Number(d.slice(5, 7)), Math.round(o.valor) / 100, txt_(o.categoria), txt_(o.sub), txt_(o.descricao), txt_(o.local),
    txt_(o.forma), txt_(o.conta), txt_(o.destino), txt_(o.perfil), txt_(o.banco), txt_(o.obs), o.semDia ? 'SIM' : '', o.excluido ? 'SIM' : '', Number(o.updatedAt), rev,
    txt_(o.reserva), o.usoReserva ? Math.round(o.usoReserva) / 100 : '', o.usoResgatado ? Math.round(o.usoResgatado) / 100 : '', (o.repetido ? 'R' : '') + (o.semReserva ? 'N' : '')];
}
function valido_(o) {
  return o && /^[\w-]{1,64}$/.test(o.id) && /^\d{4}-\d{2}-\d{2}$/.test(o.data) && isFinite(o.valor) && ['ganho', 'gasto', 'aplicacao', 'movimentacao'].indexOf(o.tipo) >= 0 && isFinite(o.updatedAt);
}
function gravar_(s, n, atuais, novas) {
  const nums = Object.keys(atuais).map(Number);
  nums.forEach(i => { const g = s.getRange(i + 2, 1, 1, n); if (n === COLS.length) s.getRange(i + 2, 3).setNumberFormat('@'); g.setValues([atuais[i]]); });
  if (novas.length) {
    const ini = s.getLastRow() + 1, falta = ini + novas.length - 1 - s.getMaxRows();
    if (falta > 0) s.insertRowsAfter(s.getMaxRows(), falta + 200);
    if (n === COLS.length) s.getRange(ini, 3, novas.length, 1).setNumberFormat('@');
    s.getRange(ini, 1, novas.length, n).setValues(novas);
  }
}
function sync_(p) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sl = aba_(ABA, COLS), sc = aba_(ABA_CFG, CFG), L = linhas_(sl, COLS.length), C = linhas_(sc, CFG.length);
    const desde = Number(p.desde) || 0;
    let max = desde; L.forEach(l => { max = Math.max(max, Number(l[19]) || 0); }); C.forEach(l => { max = Math.max(max, Number(l[3]) || 0); });
    const enviados = (p.lancamentos || []).filter(valido_), cfg = (p.config || []).filter(c => c && c.k);
    const rev = enviados.length || cfg.length ? Math.max(Date.now(), max + 1) : max;
    const saiL = {}, saiC = {};

    const pos = {}; L.forEach((l, i) => { pos[l[0]] = i; });
    const mudaL = {}, novaL = [];
    enviados.forEach(o => {
      const i = pos[o.id];
      if (i === undefined) { pos[o.id] = -1; novaL.push(paraLinha_(o, rev)); }
      else if (i >= 0 && Number(o.updatedAt) >= (Number(L[i][18]) || 0)) mudaL[i] = paraLinha_(o, rev);
      else if (i >= 0) saiL[i] = true; // a planilha tem versão mais nova: devolve ao aparelho
    });
    gravar_(sl, COLS.length, mudaL, novaL);

    const posC = {}; C.forEach((l, i) => { posC[l[0]] = i; });
    const mudaC = {}, novaC = [];
    cfg.forEach(c => {
      const i = posC[c.k], linha = [txt_(c.k), "'" + JSON.stringify(c.v), Number(c.updatedAt), rev];
      if (i === undefined) novaC.push(linha); else if (Number(c.updatedAt) >= (Number(C[i][2]) || 0)) mudaC[i] = linha; else saiC[i] = true;
    });
    gravar_(sc, CFG.length, mudaC, novaC);
    SpreadsheetApp.flush();

    return { ok: true, versao: 2, rev: rev,
      lancamentos: L.filter((l, i) => l[0] && !mudaL[i] && (saiL[i] || Number(l[19]) > desde)).map(paraObj_),
      config: C.filter((l, i) => l[0] && !mudaC[i] && (saiC[i] || Number(l[3]) > desde)).map(l => ({ k: String(l[0]), v: JSON.parse(l[1]), updatedAt: Number(l[2]) || 0 })) };
  } finally { lock.releaseLock(); }
}

/** Edições feitas direto na planilha também chegam ao aplicativo. Para excluir, escreva SIM em "Excluído". */
function aoEditar(e) {
  const s = e.range.getSheet();
  if (s.getName() !== ABA) return;
  const ini = Math.max(2, e.range.getRow()), n = e.range.getLastRow() - ini + 1;
  if (n < 1 || n > 500) return;
  const agora = Date.now(), g = s.getRange(ini, 1, n, COLS.length), v = g.getValues();
  v.forEach((l, i) => {
    if (!l[1] || !l[2]) return;
    const d = data_(l[2]), r = ini + i;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    if (!l[0]) s.getRange(r, 1).setValue(Utilities.getUuid());
    s.getRange(r, 3, 1, 3).setNumberFormats([['@', '0', '0']]).setValues([[d, Number(d.slice(0, 4)), Number(d.slice(5, 7))]]);
    s.getRange(r, 19, 1, 2).setValues([[agora, agora]]);
  });
}
