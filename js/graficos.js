// Gráficos em SVG, sem bibliotecas. Textos sempre escapados; detalhes ao tocar em cada marca.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const curto = v => { v /= 100; const a = Math.abs(v); return a >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: a >= 10000 ? 0 : 1 }) + ' mil' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }); };
const passo = max => { const b = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 2.5, 5, 10].map(x => x * b).find(p => max / p <= 4) || b; };
const barra = (x, y, w, h, r = 4) => { r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };

/** series: [{nome, cor, v:[centavos]}]; rot: rótulos do eixo; dica(i) -> texto; acao(i) -> data-act */
export function colunas({ series, rot, dica, acao, largura = 680, altura = 220, marca = -1, ref }) {
  const W = largura, H = altura, L = 46, B = 24, T = 14, max = Math.max(1, ref?.v || 0, ...series.flatMap(s => s.v)), p = passo(max), topo = Math.ceil(max / p) * p;
  const y = v => T + (H - T - B) * (1 - v / topo), slot = (W - L) / rot.length, g = 2, bw = Math.min(24, (slot * .74 - g * (series.length - 1)) / series.length), tot = bw * series.length + g * (series.length - 1);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="graf" role="img" aria-label="Gráfico de colunas">`;
  for (let v = 0; v <= topo; v += p) s += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grade${v ? '' : ' base'}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${curto(v)}</text>`;
  rot.forEach((r, i) => {
    const x0 = L + slot * i + (slot - tot) / 2;
    s += `<g class="col${i === marca ? ' marca' : ''}" tabindex="0" ${acao ? `role="button" ${acao(i)}` : ''} data-dica="${esc(dica(i))}"><rect x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T}" class="alvo"/>`;
    series.forEach((q, k) => { const v = Math.max(0, q.v[i]); if (v) s += `<path d="${barra(x0 + k * (bw + g), y(v), bw, y(0) - y(v))}" fill="var(${q.cor})"/>`; });
    s += `<text x="${L + slot * (i + .5)}" y="${H - 7}" text-anchor="middle">${esc(r)}</text></g>`;
  });
  if (ref) s += `<line x1="${L}" x2="${W}" y1="${y(ref.v)}" y2="${y(ref.v)}" class="ref"/><text x="${W}" y="${y(ref.v) - 5}" text-anchor="end" class="forte">${esc(ref.nome)} ${curto(ref.v)}</text>`;
  return s + '</svg>' + (series.length > 1 ? legenda(series) : '');
}
export const legenda = series => `<div class="legenda">${series.map(s => `<span><i style="background:var(${s.cor})"></i>${esc(s.nome)}</span>`).join('')}</div>`;

/** Barras horizontais em HTML: itens [{nome, valor, antes?, dica, acao}] */
export function barras(itens, cor, fmt) {
  const max = Math.max(1, ...itens.flatMap(i => [i.valor, i.antes || 0]));
  return `<div class="barras">${itens.map(i => `<button class="linha" ${i.acao || ''} data-dica="${esc(i.dica || i.nome + ': ' + fmt(i.valor))}"><span class="nome">${esc(i.nome)}</span><span class="val">${fmt(i.valor)}</span><span class="trilho"><i style="width:${Math.max(0, i.valor) / max * 100}%;background:var(${cor})"></i></span>${i.antes != null ? `<span class="trilho ant"><i style="width:${Math.max(0, i.antes) / max * 100}%"></i></span>` : ''}</button>`).join('')}</div>`;
}
