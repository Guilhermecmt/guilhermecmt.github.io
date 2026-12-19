---
titulo: M@nday
resumo: Plataforma de gestão de trabalho com quadros, formulários, automações, documentos e painéis, feita para a empresa deixar de depender do monday.com.
pasta: profissionais
ordem: 1
tipo: Gestão de trabalho (web)
periodo: '2026'
situacao: Em produção
codigo: empresa
stack: [TypeScript, Next.js, React, NestJS, Prisma, PostgreSQL, Redis, BullMQ, MCP, Docker]
numeros:
  - { valor: '40', rotulo: tipos de coluna }
  - { valor: '13', rotulo: formas de ver um quadro }
  - { valor: '222', rotulo: das 229 funções levantadas no monday.com }
  - { valor: '9 mil+', rotulo: testes unitários }
capa: ../../assets/projetos/manday/capa.webp
capaAlt: Ilustração do M@nday, com um quadro de tarefas de exemplo à esquerda e, à direita, uma automação, um painel e o assistente de IA ligados a ele.
---

## O problema

As equipes organizavam o trabalho num serviço por assinatura. O M@nday traz isso para um sistema da
própria empresa, no servidor dela, com o que cada setor usa de verdade. Antes de escrever código,
levantamos 229 funções do monday.com e marcamos quais entravam: 222 estão prontas, e as 7 restantes
ficaram de fora por decisão.

## O que ele faz

- **Quadros:** grupos, itens e subitens, com 40 tipos de coluna (status, pessoa, data, fórmula,
  ligação entre quadros, arquivo) e 13 formas de ver os mesmos dados, como tabela, kanban, calendário,
  Gantt e carga de trabalho.
- **Formulários:** públicos, por link ou QR code, com perguntas que dependem da resposta anterior.
- **Automações:** gatilho, condição e ação, com espera, laço, fluxograma visual e histórico do que
  rodou.
- **Documentos e painéis:** edição em conjunto, comentários por bloco e widgets que somam vários
  quadros.
- **Migração:** um importador traz área por área, com itens, anexos, automações e histórico.

## A minha parte

O M@nday é feito **em dupla** com outro desenvolvedor. Entre o que fiz:

- **Dentro do quadro:** colunas, visualizações, automações, formulários e documentos.
- **O servidor MCP:** assistentes como o Claude e o ChatGPT leem e criam conteúdo no sistema, sempre
  dentro do que a pessoa pode ver. O administrador escolhe o que cada um pode fazer, e o histórico
  mostra o que veio de um assistente.
- **Revisões do código inteiro:** desempenho, segurança e os registros que ajudam a achar uma falha.

## Como foi construído

A tela (Next.js) só fala com a API (NestJS), que confere a permissão em toda rota. Cada mudança grava
um evento **na mesma transação** do dado, e um processo separado lê esses eventos para rodar as
automações, mandar os e-mails e gerar as miniaturas. Assim nada se perde se o servidor cair no meio.
As telas abertas se atualizam sozinhas, por SSE.
