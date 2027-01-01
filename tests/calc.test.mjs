import { test } from 'node:test'; import assert from 'node:assert/strict';
import { saldosEm, fluxo, totais, filtrar, comparar, porBanco } from '../js/calc.js';
import { analisar } from '../js/insights.js'; import { PADRAO } from '../js/padroes.js';
const l = (tipo, data, valor, x = {}) => ({ id: Math.random() + '', tipo, data, valor, categoria: 'X', perfil: 'Pessoal', conta: '', ...x });
const L = [l('ganho', '2027-01-02', 100000, { conta: 'pf' }), l('gasto', '2027-01-03', 20000, { conta: 'especie' }), l('gasto', '2027-01-04', 5000, { conta: 'cartao', categoria: 'Y', perfil: 'Emp' }),
  l('aplicacao', '2027-01-05', 30000, { conta: 'pf', banco: 'Nubank' }), l('movimentacao', '2027-01-06', 10000, { conta: 'pf', destino: 'especie' }), l('movimentacao', '2027-02-07', 5000, { conta: 'pf', destino: 'cartao' }), l('movimentacao', '2027-02-08', 10000, { conta: 'aplicacao', destino: 'pf', banco: 'Nubank' })];
const ini = { data: '2027-01-01', especie: 50000, pf: 0, pj: 700 };
test('movimentação não altera resultado', () => { const t = totais(filtrar(L, { ano: 2027 })); assert.deepEqual([t.ganho, t.gasto, t.aplicacao, t.saldo], [100000, 25000, 30000, 45000]); });
test('saldos por lugar', () => { assert.deepEqual(saldosEm(L, ini, '2027-01-31'), { especie: 40000, pf: 60000, pj: 700, cartao: -5000, '': 0 }); assert.deepEqual(saldosEm(L, ini, '2027-02-31'), { especie: 40000, pf: 65000, pj: 700, cartao: 0, '': 0 }); assert.equal(saldosEm(L, ini, '2026-12-31'), null); });
test('perfil e banco', () => { assert.equal(totais(filtrar(L, { ano: 2027, perfil: 'Emp' })).gasto, 5000); assert.equal(porBanco(L)[0].valor, 20000); });
test('análise não quebra sem dados', () => assert.deepEqual(analisar([], { ano: 2030, mes: 1 }, PADRAO, '2030-01-01').itens, []));
