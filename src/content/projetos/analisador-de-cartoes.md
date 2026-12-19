---
titulo: Analisador de Cartões
resumo: Lê as faturas em PDF do cartão empresarial, confere cada total com o que o banco imprimiu e mostra para onde o dinheiro vai.
pasta: profissionais
ordem: 5
tipo: Análise financeira (web)
periodo: '2026'
situacao: Em produção
codigo: empresa
stack: [JavaScript, HTML, CSS, pdf.js, SVG, IndexedDB, esbuild, Node.js]
numeros:
  - { valor: '13', rotulo: abas de análise }
  - { valor: '0', rotulo: PDFs enviados ao servidor }
  - { valor: '1', rotulo: 'arquivo HTML, que também abre sem internet' }
capa: ../../assets/projetos/analisador-de-cartoes/capa.webp
capaAlt: Diagrama do Analisador de Cartões, com o PDF lido no navegador, a conferência com os totais do banco e as análises de categorias, parcelas e orçamento.
---

## O problema

A fatura do cartão empresarial chega em PDF, com páginas de lançamentos em duas colunas. Saber quanto
foi para cada área, o que é assinatura e o que ainda vai cair de parcela pedia horas de planilha.

## O que ele faz

- **Importa em lotes:** escolha uma pasta e cada fatura aparece com a miniatura e um selo: leu e
  confere, não fecha, repetida ou não é fatura.
- **Classifica:** categoria, fornecedor e centro de custo saem de regras, e a correção feita à mão
  continua valendo quando a fatura é importada de novo.
- **Mostra onde dá para economizar:** o mesmo serviço pago duas vezes, aumentos e cobranças em dobro.
- **Olha para a frente:** parcelas em aberto, assinaturas e a previsão da próxima fatura contra o
  orçamento.
- **Fecha o mês:** um relatório para a diretoria, com os destaques já escritos, pronto para imprimir.

## Confere antes de analisar

Um PDF não tem tabela, só textos soltos numa página. O leitor remonta as colunas pela **posição** de
cada texto e depois soma tudo de novo: cada total impresso pelo banco é comparado com a soma do que
foi lido. Se a conta não fecha, a fatura recebe um aviso em vez de entrar calada na análise.

## Decisões técnicas

- Os PDFs são lidos **no navegador** e não sobem para o servidor. Só a fatura já lida é guardada.
- Funciona de dois jeitos: dentro do portal da empresa, com uma análise única para todo o financeiro,
  ou como um arquivo HTML aberto do disco.
- Se duas pessoas editam ao mesmo tempo, quem salva depois é avisado, e nada é apagado em silêncio.
- Sem framework. As cores dos gráficos foram validadas para contraste e daltonismo em cada tema.
