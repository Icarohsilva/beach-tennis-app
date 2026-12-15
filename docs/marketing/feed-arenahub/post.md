# Publicação para o feed do ecossistema · ArenaOrbi

Tudo o que está no texto existe hoje no produto. Os números de tração ficaram de fora de
propósito: para o feed, o que pesa é o que o app faz.

## Link

```
https://arenahub.website
```

Com rastreio de origem (aparece no Umami da landing; use se o feed aceitar link longo):

```
https://arenahub.website/?utm_source=arenahub&utm_medium=feed&utm_campaign=ecossistema
```

## Imagem

| Arquivo | Uso |
|---|---|
| `post-quadrado-1080x1080.png` | Imagem da publicação no feed |
| `post-horizontal-1200x630.png` | Prévia de link, se o feed pedir imagem de capa horizontal |

Texto alternativo (acessibilidade): "Logo ArenaOrbi, o texto 'A arena inteira num app só' e uma
captura ilustrativa do painel da arena e do app do aluno."

## Texto principal

```
🎾 Conheça o ArenaOrbi: gestão de arenas, academias e escolas esportivas, no celular.

A base do esporte, onde o atleta se forma e os campeonatos acontecem, ainda roda em WhatsApp e planilha. A gente quer mudar isso:

✅ Aulas, fila de espera e cobrança por PIX e cartão
✅ Check-in por GPS e integração com Wellhub e TotalPass
✅ Torneios com inscrição, pagamento, placar e classificação
✅ Liga gamificada: pontos, divisões e medalhas que fazem o aluno voltar

Em operação desde 2026 com arenas de beach tennis, e pronto para qualquer modalidade com turmas e competições.

Tem arena, clube, escola ou entidade e quer conversar? É só chamar. 👇
🔗 arenahub.website
📸 @arenaorbi

#ArenaOrbi #GestãoEsportiva #BeachTennis #Startups #EsporteBrasileiro
```

## Versão curta (193 caracteres)

```
ArenaOrbi: gestão de arenas, academias e escolas esportivas no celular. Aulas, check-in por GPS, cobrança, torneios e uma Liga que faz o aluno voltar. Em operação desde 2026. 🔗 arenahub.website
```

## Notas

- **Nome e domínio.** O link usa `arenahub.website` porque é o endereço ativo do produto. Se o feed
  é da organizadora Arena Hub, a primeira linha já diz "ArenaOrbi", o que evita confundir as duas.
- **Imagem ilustrativa.** A captura do painel usa nomes e valores de demonstração (Marina, R$ 14,2k)
  e a imagem avisa isso no canto. Não a trate como dado de cliente.
- **Número de cliente.** Se quiser pôr um, use só o que se sustenta: "mais de 1.300 presenças
  registradas" (1.366 em 14/12/2026). Evite "13 arenas", porque a maioria é conta de teste.
- **Gerar de novo.** Edite `imagem.html` e rode
  `CHROMIUM_PATH=/opt/pw-browsers/chromium node docs/marketing/feed-arenahub/render.js`.
