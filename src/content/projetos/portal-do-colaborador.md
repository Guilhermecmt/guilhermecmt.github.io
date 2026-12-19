---
titulo: Portal do Colaborador
resumo: Portal de RH com ficha, férias, documentos, ponto, avaliação de desempenho, recrutamento e outros módulos do dia a dia de quem trabalha na empresa.
pasta: profissionais
ordem: 4
tipo: Portal de RH (web)
periodo: '2026'
situacao: Em produção
codigo: empresa
stack: [Python, Django, Django REST Framework, PostgreSQL, Tailwind CSS, Alpine.js, Chart.js, Docker]
numeros:
  - { valor: '27', rotulo: módulos no mesmo sistema }
  - { valor: '7 mil+', rotulo: testes automatizados }
  - { valor: '1', rotulo: login para todos eles }
capa: ../../assets/projetos/portal-do-colaborador/capa.webp
capaAlt: Diagrama do Portal do Colaborador, com os módulos de ficha, férias, documentos, ponto, avaliação, recrutamento, agenda, salas, inventário, cofre de senhas, pedidos e ramais.
---

## O que é

Um endereço só para a vida profissional de cada pessoa. O colaborador vê a própria ficha, pede férias,
recebe documentos e bate o ponto. O gestor acompanha a equipe. O RH cuida de admissões, prazos,
avaliações e fechamento da folha.

O **ponto** é o maior módulo. Uma marcação nunca é alterada nem apagada: a correção cria um registro
novo, com quem pediu, quem aprovou e quando, e cada registro leva um hash ligado ao anterior, que
denuncia qualquer mudança feita por fora.

## A minha parte

A maior parte do portal foi escrita por **outro desenvolvedor** da equipe. Eu entrei para revisar e
melhorar o sistema:

- **Correções com teste:** cada falha encontrada virou um teste que falhava antes do conserto.
- **Desempenho:** telas com muita gente passaram a buscar tudo em poucas consultas e a mostrar por
  páginas, e os arquivos do site saem mais comprimidos.
- **Segurança:** revisão de permissões, login, uploads e limites de uso.
- **Rotinas vigiadas:** as tarefas agendadas avisam quando falham ou param de rodar.
- **Interface:** a tela de entrada, as páginas de erro e o acabamento visual.

## Decisões técnicas

- As regras legais e os prazos ficam em **configuração**, não no código, porque mudam.
- Permissão por papel e por módulo, com auditoria de quem mudou cada campo.
- HTML feito no servidor, com Alpine.js só onde a tela precisa reagir. Sem CDN: tudo sai do próprio
  servidor.
