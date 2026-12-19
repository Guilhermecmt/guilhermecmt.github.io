---
titulo: Cais
resumo: Painel próprio para publicar sites e sistemas a partir do GitHub, com domínio, HTTPS, bancos de dados e backup, sem depender de um painel de terceiros.
pasta: profissionais
ordem: 6
tipo: Infraestrutura (painel de servidores)
periodo: '2026'
situacao: Em desenvolvimento
codigo: empresa
stack: [Go, React, TypeScript, Vite, Docker Swarm, Traefik, SQLite]
numeros:
  - { valor: '5', rotulo: bancos de dados com backup e restauração testados }
  - { valor: '20', rotulo: testes de base num Docker de verdade }
  - { valor: '10', rotulo: 'cenários de ponta a ponta, do deploy à volta' }
capa: ../../assets/projetos/cais/capa.webp
capaAlt: Diagrama do Cais, com o caminho do código do GitHub até o site no ar, a volta automática para a versão anterior e os serviços de bancos, backups, tarefas e certificados.
---

## O que é

Um painel para quem tem servidor próprio. Ele pega o código do GitHub, monta a imagem, publica e cuida
do domínio e do certificado. Também cria bancos de dados, agenda tarefas, faz backup e mostra o uso da
máquina. Por baixo usa Docker Swarm e Traefik, e tudo cabe num programa só, com a tela embutida.

## Onde está

**Ainda não está em produção.** O painel já instala num Ubuntu limpo de teste, publica, volta de
versão, faz backup e restaura. Falta a homologação num servidor de verdade e, depois, a migração.

## A minha parte

O Cais é feito **em dupla**, com as tarefas divididas. Entre as que fiz:

- **Backups, tarefas agendadas e bancos:** revisão do código e testes de ponta a ponta, do arquivo
  gerado até o banco restaurado.
- **A atualização do próprio painel:** ele copia o banco antes de trocar de versão e volta para a
  anterior se a nova não subir.
- **A migração:** traz os dados e os certificados do painel antigo, para a troca de servidor não
  deixar o site sem HTTPS.
- **Segurança do acesso:** login, sessões e segredos, com um teste para cada falha corrigida.
- **Telas:** conferidas com o protótipo no computador e no celular.

## Decisões técnicas

- A versão nova só recebe acesso depois de responder. Se ela falha, a anterior continua no ar.
- Um backup só conta quando a **restauração** também foi testada. Os dados de teste têm o que costuma
  quebrar: acento, emoji, byte zero e campo nulo.
- Os testes rodam num servidor Docker isolado, criado só para eles.
- Um serviço de fora avisa quando o servidor para de dar sinal, porque um painel fora do ar não
  consegue avisar sozinho.
