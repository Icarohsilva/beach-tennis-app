# Roteiro da apresentação do ArenaOrbi (cerca de 12 minutos)

Dica geral: o PPT é só apoio. Em cada slide, abra o sistema ao vivo (use o aviso "Ao vivo" dourado), mostre 1 ou 2 telas e volte. Tenha o painel da arena e o app do aluno já logados e abertos em duas abas, e o app no celular.

## Slide 1: Abertura (2 min)
- "Estou começando um projeto: um sistema de gestão para arenas e academias, o ArenaOrbi."
- "Foi feito com vibe coding, isto é, programando com IA. Mas todo o processo foi testado: testes automáticos de regras, de banco de dados e de tela no celular."
- **Ao vivo:** 30 segundos na home do aluno e 30 no painel da arena.

## Slide 2: A dor e os concorrentes (3 min)
- Dor: arena vive de WhatsApp e planilha. Agenda solta, cobrança manual, presença sem controle, torneio no papel.
- Concorrentes por categoria:
  - Apps de reserva de quadra (Playtomic, Letzplay): resolvem a quadra, pouco além disso.
  - ERPs de academia (Tecnofit, Pacto): cobrança e aulas, mas sem torneio, ranking ou comunidade.
  - WhatsApp + planilha: o que a maioria usa hoje.
- "O ArenaOrbi junta aulas, quadra, cobrança, torneio e comunidade no mesmo cadastro do aluno."
- Se ele perguntar: "a tabela é minha leitura por categoria, preciso validar produto a produto."

## Slide 3: Diferenciais e o app (3 min)
1. Tudo em um lugar.
2. Liga e Duelos: pontos, medalhas e desafio entre jogadores de qualquer arena. Faz o aluno voltar ao app.
3. Wellhub e TotalPass: check-in automático e leitura do print.
4. Feito para celular: instala como app, push, agenda no Google Calendar.
- **Ao vivo (celular):** /agenda, depois /liga/duelos, depois o perfil.
- Dizer: "hoje é um app instalável pelo navegador (PWA), ainda não está nas lojas."

## Slide 4: Stack e integrações (2 min)
- Next.js + TypeScript (um código para painel e app), Supabase (banco e login, cada arena isolada), Vercel (hospedagem, deploy automático e rotinas diárias), Sentry (erros).
- Integrações: Mercado Pago (planos e PIX), Wellhub, TotalPass, WhatsApp (links), calendário (.ics), push e e-mail.
- Frase de efeito: "vibe coding não é sem controle: toda regra importante tem teste."

## Slide 5: Próximos passos e pedido (2 min)
- Ser honesto: "tem potencial, mas eu não sei vender."
- Plano em 4 passos: (1) publicar nas lojas Android e iOS; (2) escalar: limites de uso, revisão jurídica (LGPD e termos), infraestrutura; (3) comercial com campanhas na Meta; (4) convites orgânicos presenciais em arenas de bairro.
- Pedido final: a opinião dele e, se fizer sentido, apoio para testar com as primeiras arenas.
- Abrir para perguntas.

## Perguntas que ele pode fazer (respostas curtas)
- **Quanto custa rodar?** Planos gratuitos/baixos de Vercel e Supabase no início; o painel de capacidade da plataforma projeta quando precisa subir de plano.
- **É seguro?** Dados separados por arena no banco (RLS), erros monitorados. Falta revisão jurídica dos termos e da LGPD antes de divulgar.
- **Quem já usa?** Responda com a situação real de hoje (número de arenas e alunos). Não invente número.
- **Por que as lojas?** Hoje o app instala pelo navegador; nas lojas ganha confiança, busca e notificações mais confiáveis.

## Antes de apresentar
- Conferir se os concorrentes citados fazem mesmo o que a tabela diz (sites e demos deles).
- Ter dados de demonstração nas telas, sem alunos reais à vista.
