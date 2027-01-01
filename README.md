# Meu Financeiro

Controle financeiro pessoal: comando de voz, painéis por mês e ano, funcionamento sem internet e sincronização com uma planilha Google do próprio dono. Sem custos e sem bibliotecas externas.

**Este repositório não contém dados financeiros nem senhas.** Eles ficam na planilha privada e nos aparelhos do dono.

## Instalação
1. **Planilha:** abra a planilha, menu Extensões > Apps Script, cole `servidor/Codigo.gs` e defina `LOGIN_INICIAL` e `SENHA_INICIAL`. Não envie ao GitHub o arquivo com a senha.
2. Implantar > Nova implantação > App da Web. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**. Copie o endereço que termina em `/exec`.
3. **Aplicativo:** neste repositório, Settings > Pages > Deploy from a branch > `main` / root.
4. Abra o endereço do Pages no celular, informe login, senha e o endereço `/exec`, e instale na tela inicial.

## Desenvolvimento
`npm test` roda os testes. Ao publicar mudanças, aumente `VERSAO` em `sw.js` para os aparelhos receberem a atualização.
