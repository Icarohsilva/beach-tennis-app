# ArenaOrbi · Desafio COB de Startups (2ª edição) · Respostas do formulário

Preparado em 14/12/2026. Inscrições até **10/01/2027**.

Os números vêm do banco de produção (consulta de 14/12/2026) e do código. O que só você sabe
ficou marcado com **[CONFIRME]** e não foi inventado.

---

## 1. Campos de texto (prontos para colar)

### Teses em que a solução se encaixa

Marque **5**, as que você consegue sustentar com o produto que existe hoje:

| Marcar | Tese | Por que se sustenta |
|---|---|---|
| Sim | **Arenas Inteligentes & IoT** | Operação de arena: agenda única de espaços, check-in por GPS, day use. O IoT de verdade (câmera, portão, refletor) é roadmap, então diga isso se perguntarem |
| Sim | **eSports & Gamificação** | Liga com pontos, divisões, medalhas e temporadas, em produção |
| Sim | **Análise de Dados & Estratégia** | Painel de frequência, retenção e ocupação; Retrospectiva; painel de capacidade da plataforma |
| Sim | **Engajamento de Fãs** | Comunidade, elogios entre alunos, mural e cartões da Retrospectiva para o Stories |
| Sim | **Saúde & Bem-Estar** | Hábito de treino: o produto existe para aumentar frequência |
| Não | Apostas Esportivas & IA | O produto não usa IA generativa nem tem apostas |
| Não | Performance Humana | Não mede carga, recuperação nem desempenho fisiológico |
| Não | Impacto Social & Sustentabilidade | Sem projeto social estruturado hoje |
| Não | Mídia & Entretenimento | A Retrospectiva é conteúdo, mas não é a tese do produto |
| Opcional | Inovação & Conhecimento | Só se quiser reforçar a Central de Ajuda e os guias |

### Descreva o que sua startup faz (pitch, até 500 caracteres) · 409 caracteres

> ArenaOrbi é o sistema de gestão de arenas, academias e escolas esportivas, no celular. Reúne aulas com fila de espera, presença por GPS e integração Wellhub/TotalPass, cobrança por PIX e cartão, torneios e uma Liga gamificada (pontos, divisões, medalhas) que faz o aluno voltar. SaaS de plano único, em operação desde 2026 com arenas de beach tennis e pronto para qualquer modalidade com turmas e competições.

### Que problema sua solução resolve no esporte?

> Arenas, clubes e escolas são onde o atleta se forma e onde os campeonatos acontecem, mas ainda operam por WhatsApp, planilha e caderno. A presença é chamada à mão e os check-ins de parceiros (Wellhub, TotalPass) são conferidos manualmente. Mensalidade, aula avulsa, crédito e cancelamento vazam dinheiro e deixam vaga ociosa. Torneios têm inscrição, pagamento e chave em planilha. Sem dados de frequência, o dono só percebe a evasão depois que o aluno sumiu, e o aluno não tem progressão, ranking ou comunidade que o faça voltar. O resultado é menos retenção, menos receita e nenhum dado para desenvolver o esporte a partir da base.

### Como a tecnologia está presente na sua solução?

> A tecnologia é o próprio produto: um app web instalável (PWA, com notificações push) em Next.js, TypeScript e Postgres (Supabase), multi-arena, com isolamento de dados por regras de segurança no banco. Check-in por GPS (geofence mais janela de horário). OCR no servidor que lê o print do check-in do Wellhub e valida tela, data e hora em até 10 segundos. Motor de gamificação com pontos, divisões, promoção e rebaixamento, medalhas e temporadas fechadas por rotina diária. Agenda única de espaços com detecção de conflito. Pagamentos via Mercado Pago com split e carteira em dinheiro com extrato auditável. Geração de imagens da Retrospectiva para o Stories e painel de frequência e retenção para o dono. São 142 migrações de banco e 255 arquivos de teste automatizado. No roadmap: câmera, portão e refletor acionados pela reserva (IoT).

### Já aplicou a solução com clubes, atletas, federações ou entidades? Se sim, explique.

> Sim, com arenas e academias, em produção desde junho de 2026. São 13 arenas cadastradas e 2 em operação contínua, com cerca de 80 alunos ativos. Números até 14/12/2026: 1.366 presenças registradas nas aulas (302 nos últimos 30 dias, de 48 alunos), 841 check-ins de Wellhub e TotalPass, 406 confirmações de presença pelo app com GPS, 6 torneios com 33 inscrições e 11 reservas de day use. As duas arenas em operação usam contas cortesia, concedidas para validar o produto; as demais estão em período de teste. Ainda não há aplicação com federação ou confederação, e esse é o próximo passo.

**[CONFIRME]** a modalidade das duas arenas em operação. O texto diz "beach tennis" porque é o que o repositório e a vitrine mostram.

---

## 2. Campos de seleção

| Campo | Resposta sugerida | Observação |
|---|---|---|
| Possui clientes ativos? | **Sim** | 2 arenas em uso contínuo (cortesia). Se o formulário definir "ativo" como pagante, responda **Não**. O texto acima já deixa claro que não pagam |
| Possui faturamento? | **Não** | Nenhuma assinatura paga hoje: 2 cortesias e 11 em período de teste (consulta em `platform_subscriptions`) |
| Já captou investimento? | **Não** **[CONFIRME]** | Não há registro disso no repositório |
| Quantas pessoas fazem parte da equipe hoje? | **1** **[CONFIRME]** | O histórico do git tem um único autor humano |
| Quantos founders? | **1** **[CONFIRME]** | |
| Possui CTO? | **[CONFIRME]** | Se você lidera a parte técnica, o fundador acumula o papel e a resposta é Sim |
| A equipe tem experiência no setor esportivo? | **[CONFIRME]** | Só você sabe. Se joga, treina ou opera arena, responda Sim e diga isso no pitch oral |
| A equipe é diversa (gênero, raça, região)? | **[CONFIRME]** | Responda conforme a realidade, sem forçar |
| Há mulheres entre os founders? | **[CONFIRME]** | Dado pessoal, responda você mesmo |
| Há pessoas negras entre os founders? | **[CONFIRME]** | Dado pessoal, responda você mesmo |
| Benefícios que motivam a inscrição | Mentorias, Networking, Visibilidade, Acesso a investidores, Prêmio | Os cinco são coerentes com o deck (slide 12) |
| Disponibilidade para a final presencial (18/05/2027) | **[CONFIRME]** | Recomendo Sim se puder viajar; a final é presencial, com 5 minutos de pitch |
| Como ficou sabendo do desafio? | **[CONFIRME]** | Só você sabe |
| LinkedIn (opcional) | `https://www.linkedin.com/company/arenahub-app/` | É a página que a landing já usa. Confirme se ainda é a oficial |
| Pitch deck (PDF até 8 MB) | `docs/marketing/cob-startups/pitch-deck-arenaorbi.pdf` | 13 slides, cerca de 1 MB |

---

## 3. Pontos de atenção antes de enviar

1. **Elegibilidade (item 3 do edital).** O edital fala em "startups formalmente constituídas no
   Brasil", e o formulário aceita CNPJ `0`, mas isso pode pesar na triagem. Pior: se houver
   **premiação em dinheiro, o pagamento exige nota fiscal** (item 9.4), então só uma pessoa jurídica
   consegue receber. Dá tempo de abrir um CNPJ antes de 10/01/2027, e eu recomendo avaliar isso.
   Para startup em ideação ou validação existe também o **COB Next Startups** (item 9.7), sem prêmio
   financeiro mas com selo e divulgação.
2. **Estágio "Operação".** É defensável (produto em produção com alunos reais), mas a tração é de
   validação, não de escala: zero receita e duas arenas em cortesia. O deck diz isso às claras
   (slide 7), de propósito. Banca que pede o número e encontra algo diferente do dito derruba a
   credibilidade inteira.
3. **Nome e site.** A marca é ArenaOrbi, mas o site no formulário é `arenahub.website` e a
   organizadora do desafio se chama "Arena Hub". Quem ler pode achar que há ligação entre as duas.
   Vale uma frase no pitch oral ("ArenaOrbi, antes chamada ArenaHub; não temos relação com a
   organizadora") ou ajustar o campo de site depois da troca de domínio.
4. **Imagens do deck.** As telas dos slides 4 e 6 vêm da apresentação pública do site e usam
   nomes e valores ilustrativos (Marina, R$ 14,2k). Estão legendadas assim no deck. Não as apresente
   como dado de cliente.
5. **Aderência ao esporte olímpico.** Beach tennis não é modalidade olímpica, e o deck não afirma
   isso. A tese usada é "a base onde o esporte olímpico nasce" e o caminho para federações é
   apresentado como roadmap, não como realidade.
6. **Conferência dos números.** Todos os dados do slide 7 foram lidos do banco em 14/12/2026.
   Se for enviar mais tarde, rode de novo as consultas (ver `fontes-dos-numeros.md`) e atualize o
   `deck.html`.

---

## 4. Como regenerar o PDF

```bash
# 1. edite docs/marketing/cob-startups/deck.html
# 2. renderize (Playwright; CHROMIUM_PATH só é necessário se o navegador do projeto não estiver instalado)
CHROMIUM_PATH=/opt/pw-browsers/chromium node docs/marketing/cob-startups/build-pdf.js
```

Gera `pitch-deck-arenaorbi.pdf` na mesma pasta (1920x1080, uma página por slide).
