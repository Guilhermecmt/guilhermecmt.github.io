---
titulo: Xadrez Professor
resumo: Um curso interativo em português que explica lances no tabuleiro, deixa o aluno rever a sequência e praticar a ideia em outra posição.
ordem: 0
tipo: Produto educacional
periodo: '2026'
situacao: No ar
codigo: publico
stack: [JavaScript, HTML, CSS, chess.js, jsdom, GitHub Pages]
numeros:
  - { valor: '30', rotulo: microaulas }
  - { valor: '6', rotulo: módulos }
  - { valor: '1', rotulo: desafio por aula }
links:
  demo: https://guilhermecmt.github.io/xadrez-professor/
  codigo: https://github.com/Guilhermecmt/xadrez-professor
capa: ../../assets/projetos/xadrez-professor/capa.webp
capaAlt: Ilustração da interface do Xadrez Professor, com tabuleiro de xadrez à esquerda e explicação da aula à direita.
---

## O problema

Aprender a regra de uma peça é rápido. Entender **por que** um lance funciona e reconhecer a mesma ideia em outra partida é bem mais difícil. Vídeos e problemas ajudam, mas muitas vezes deixam um intervalo entre assistir à explicação e tomar a decisão no tabuleiro.

## A experiência

Cada microaula parte de uma posição pequena. O aluno acompanha os lances em replay, com texto sincronizado, e pode voltar quantas vezes precisar. Depois joga em uma **posição diferente**: o desafio verifica se ele reconheceu a ideia, não se decorou a sequência. Lances ilegais e tentativas que não cumprem o objetivo recebem respostas diferentes; dicas aparecem sob demanda.

A trilha percorre movimentos, regras, abertura, tática, estratégia e finais. O progresso fica no navegador, sem cadastro. Aulas concluídas com erros ou dicas são marcadas para revisão.

## Como foi construído

O conteúdo das 30 aulas fica em dados separados da interface. O tabuleiro usa `chess.js` para validar lances, roque, promoção e *en passant*. Um validador percorre todas as posições e respostas; testes de interação cobrem replay, desafios, regras especiais e progresso. O site é estático e publicado no GitHub Pages.

É um protótipo educacional em evolução. A próxima etapa é observar alunos usando as aulas e revisar as explicações com um instrutor de xadrez.
