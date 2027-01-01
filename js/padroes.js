// Categorias e listas iniciais. As suas listas pessoais ficam na planilha, não aqui.
const c = (tipo, nome, palavras = '', extra = {}) => ({ tipo, nome, palavras, subs: [], ...extra });
export const FORMAS = { pix: 'Pix', especie: 'Espécie', transferencia: 'Transferência', deposito: 'Depósito', debito: 'Cartão de débito', credito: 'Cartão de crédito', boleto: 'Boleto' };
export const CONTAS = { especie: 'Em espécie', pf: 'Conta PF', pj: 'Conta PJ', cartao: 'Cartão de crédito' };
export const TIPOS = { ganho: 'Ganhos', gasto: 'Gastos', aplicacao: 'Aplicações', movimentacao: 'Movimentações' };
export const TIPO1 = { ganho: 'Ganho', gasto: 'Gasto', aplicacao: 'Aplicação', movimentacao: 'Movimentação' };
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export const PADRAO = {
  categorias: [
    c('ganho', 'Escritório', 'honorarios,cliente,causa,processo,rpv,precatorio,alvara,sucumbencia,consultoria,contrato,acordo,acao', { emp: true }),
    c('ganho', 'Prefeitura', 'salario'), c('ganho', 'Assembleia'),
    c('ganho', 'Empréstimos', 'emprestimo,emprestado'), c('ganho', 'Comissão Empréstimo', 'comissao'),
    c('ganho', 'Restituição IR', 'restituicao,imposto de renda'), c('ganho', 'Outras fontes de renda', 'venda,vendi,aluguel,reembolso,presente'),
    c('gasto', 'Mercantil', 'mercado*,supermercado*,mercadinho*,mercearia*,feira,atacadao*,assai*,atacarejo*,hortifruti*,acougue*,frutas,verduras,carne,compras do mes*,cesta basica,produtos de limpeza,carrefour*,frigorifico*,rancho'),
    c('gasto', 'Alimentação', 'almoco*,almocei*,almocar*,jantar*,jantei*,janta*,lanche*,lanchei*,cafe da manha*,cafe,cafeteria*,restaurante*,pizza*,pizzaria*,hamburguer*,hamburgueria*,ifood*,padaria*,pao,sorvete,sorveteria*,acai,churrascaria*,churrasco,espetinho*,sushi*,marmita*,quentinha*,refeicao*,comida,bar*,cerveja,refrigerante,suco,salgado,pastel,pastelaria*,tapioca,lanchonete*,agua mineral*,agua de coco*,bolo,doce,chocolate,self service*,buffet*,comi', { flex: true }),
    c('gasto', 'Veículo (Gasolina/Manutenção)', 'gasolina*,combustivel*,etanol*,diesel*,posto*,abasteci*,abastecimento*,troca de oleo*,pneu*,oficina*,mecanico*,lava jato*,lavagem do carro*,estacionamento*,pedagio*,revisao,carro,moto,seguro do carro*,bateria,borracharia*'),
    c('gasto', 'Impostos', 'imposto*,ipva*,iptu*,imposto de renda*,darf*,inss*,licenciamento*,multa,simples nacional*', { subs: ['IPVA', 'IPTU', 'IR', 'Licenciamento'] }),
    c('gasto', 'Escola', 'escola*,mensalidade,colegio*,livro,caderno', { subs: ['Mensalidade', 'Material Escolar', 'Matrícula', 'Farda'] }),
    c('gasto', 'Diarista', 'faxina*,faxineira*'),
    c('gasto', 'Compras Avulsas', 'roupa*,sapato*,tenis,camisa*,calca*,bermuda*,vestido*,meia*,perfume*,shopee*,amazon*,mercado livre***,shein*,magalu*,loja,presente,eletronico*,celular*,tapete,utensilio,brinquedo,curso', { flex: true }),
    c('gasto', 'Energia', 'energia*,conta de luz*,luz*,eletricidade*,enel*', { subs: ['Casa', 'Escritório'] }),
    c('gasto', 'Água', 'conta de agua**'),
    c('gasto', 'Internet', 'internet*,wifi*,fibra', { subs: ['Casa', 'Escritório'] }),
    c('gasto', 'Secretária', '', { emp: true }), c('gasto', 'Academia', 'academia*,crossfit*'), c('gasto', 'Personal Trainer', 'personal*'),
    c('gasto', 'Previdência Privada', 'previdencia*'), c('gasto', 'FIES'), c('gasto', 'Aluguel Escritório', 'aluguel*', { emp: true }),
    c('gasto', 'Cartão de Crédito', 'fatura*', { flex: true }),
    c('gasto', 'Saúde', 'farmacia*,remedio*,medico*,medica*,medicamento*,consulta*,exame*,dentista*,hospital*,clinica*,plano de saude*,terapia*,vacina*,drogaria*,otica*,oculos*,psicologo*,psicologa*,fisioterapia*,suplemento,laboratorio*'),
    c('gasto', 'Empréstimos', 'emprestimo*,financiamento*,emprestei*'), c('gasto', 'Outros gastos', 'uber,taxi,motorista,correios,baba,fralda', { flex: true }),
    c('aplicacao', 'Imóveis', 'imovel*,terreno*,lote*,apartamento*,consorcio*'),
    c('aplicacao', 'Investimentos', 'cdb*,tesouro*,acoes*,fundo*,poupanca,renda fixa*,lci*,lca*,cripto*,bitcoin*'),
    c('aplicacao', 'Viagens', 'viagem*,ferias*,passagem*,hotel*'), c('aplicacao', 'Reserva de Emergência', 'emergencia*'),
    c('aplicacao', 'Saúde'), c('aplicacao', 'Escritório', '', { emp: true }), c('aplicacao', 'Móveis Planejados', 'moveis*'),
  ],
  empresas: ['Minha empresa'],
  bancos: ['Banco do Brasil', 'Caixa Econômica', 'Bradesco', 'Itaú', 'Santander', 'Nubank', 'Inter', 'C6 Bank', 'Banco do Nordeste', 'Sicredi', 'Sicoob', 'BTG Pactual', 'XP', 'Rico', 'Mercado Pago', 'PicPay', 'PagBank', 'Safra', 'Tesouro Direto'],
  anos: [],
  limites: {},
  saldos: null,
  ajustes: {}, // correção do valor guardado em cada reserva
};
