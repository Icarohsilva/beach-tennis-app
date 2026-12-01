# Prompts para o Gemini: elenco e cenários do Teatro ArenaHub

Imagens que o Gemini gera **uma vez** e o modelo de vídeo (pasta `video/`) reaproveita em todos os episódios: o Claude monta o teatro animando essas imagens (entradas, troca de pose, balões, legendas, tela do app).

> **Identidade nova (versão 2):** a marca passou a ser **azul-marinho (#0B1B33) com areia dourada (#D9B98C)** e a logo é a **cúpula geodésica** com "ArenaHub" ("Hub" em areia dourada). O laranja, o "A" no quadrado e a bolinha amarela são a identidade antiga e não aparecem mais em nenhuma imagem, legenda ou cartela.


## Como gerar (leia antes)

1. **Comece pela ficha de cada personagem** (prompt "Ficha" abaixo). Gere até ficar do jeito que você quer e guarde essa imagem.
2. **Para cada pose, anexe a ficha aprovada** no Gemini e use o prompt da pose. A frase "Use the attached image as the character reference" é o que mantém o personagem igual.
3. **Fundo magenta liso (#FF00FF) em todas as poses.** É de propósito: o código troca essa cor por transparência e coloca o personagem em qualquer cenário. Se o Gemini fizer chão, sombra ou degradê no fundo, peça de novo: "solid flat magenta background only, no floor, no shadow".
4. **Cenários são separados**, sem ninguém, em formato vertical 9:16.
5. **Nome dos arquivos** (para eu encaixar direto): `personagem_pose.png`, por exemplo `ari_neutro.png`, `dona-cida_desespero.png`, `cenario_palco.png`. Mande tudo numa pasta ou num zip.
6. Qualidade: a maior resolução que o Gemini der. Personagem inteiro, da cabeça aos pés, com margem em volta.

**Primeiro lote (o que o dia 1 usa):** Ari, Bia, Dona Cida, O Caderninho, Caos do WhatsApp, cenário Palco e cenário Quadra de areia. Com esse lote eu já monto o primeiro episódio. O resto pode vir depois.

## Blocos fixos (copie junto)

**STYLE** (sempre no começo do prompt):

```
Stylized 3D animated feature film look, soft rounded shapes, expressive oversized eyes, subtle subsurface skin shading, clean stylized materials, soft cinematic key light, vibrant but controlled colors, high detail, family friendly
```

**FUNDO DE PERSONAGEM** (sempre no fim do prompt de personagem):

```
full body from head to feet, centered, generous empty margin around the character, solid flat pure magenta background (#FF00FF) filling the whole image, no floor, no ground shadow, no gradient, no props on the background, no text, no letters, no logos, no watermark
```

**EVITAR** (se houver campo de prompt negativo, ou acrescente "avoid: ..." no fim):

```
photorealistic, real person likeness, celebrity, anime, flat 2D, text, letters, numbers, watermark, brand logos, extra fingers, deformed hands, distorted face, horror, sexualized, blurry
```

## Ficha (um por personagem)

```
[STYLE] [PROMPT BASE DO PERSONAGEM]. Character turnaround sheet: front view, three-quarter view and side view standing side by side, same character identical in all three, neutral expression, plain light grey background, no text.
```

## Poses (para cada personagem, com a ficha anexada)

Comece cada prompt com: `Use the attached image as the character reference, keep the character identical (face, body, colors, clothes, accessories).` Depois: `[STYLE] [PROMPT BASE] [POSE] [FUNDO DE PERSONAGEM]`.

| Arquivo | POSE (cole no lugar de [POSE]) |
|---|---|
| `_neutro` | `standing relaxed facing the viewer, friendly neutral expression, arms down` |
| `_falando` | `talking to the viewer with mouth open mid-sentence, one hand gesturing openly, lively expression` |
| `_desespero` | `overwhelmed and stressed, both hands on head, eyes wide, sweat drops, comedic panic` |
| `_comemorando` | `celebrating with relief and joy, one fist raised, big smile, eyes closed happily` |
| `_apontando` | `pointing to the side with one arm fully extended, looking at the viewer with a knowing smile` |
| `_celular` | `holding a smartphone toward the viewer with the screen facing out, screen plain blank white, proud smile` |
| `_olhando-celular` | `looking down at a smartphone held in both hands, thumbs on the screen as if typing, screen facing herself and not visible to the viewer, amused half smile` |

O `_celular` tem tela branca de propósito: eu coloco a tela de verdade do ArenaHub por cima, no vídeo.

## Prompt base de cada personagem

Cole exatamente como está (a mesma frase em toda geração é o que mantém o personagem igual).

**Ari, o apresentador (mascote)**
```
Ari, a cheerful mascot shaped like a small friendly arena dome: a chubby rounded half-dome body built from thick soft sand off-white (#F3EDE2) geodesic beams, with deep navy blue (#0B1B33) glossy panels between the beams, the lattice pattern matching a geodesic stadium roof; big expressive cartoon eyes and thick sand eyebrows on the front navy panel, wide friendly smile; a warm sand gold (#D9B98C) bow tie; short thin navy arms and legs, white cartoon gloves, white sneakers with sand gold soles; holding a handheld microphone with a sand gold foam cover
```
Para Ari, troque `_celular` por `_microfone`: `presenting to the audience holding the microphone up, other arm open wide, showman smile`. E tem uma pose a mais, `_piscando`: `winking at the viewer with one eye closed, microphone lowered, a sly satisfied smile, free hand giving a thumbs up` (fecha os episódios).

**Dona Cida** (dona de arena, 52 anos)
```
Dona Cida, a Brazilian woman aged 52, warm brown skin, short curly salt-and-pepper hair, white sports visor, reading glasses hanging on a beaded chain, small gold hoop earrings, teal (#0F766E) sleeveless sports polo shirt with no logos, white athletic skort, white sneakers dusted with sand, a worn spiral notebook tucked under one arm
```

**Professor Rafa** (professor de beach tennis)
```
Professor Rafa, a Brazilian man aged 28, lean athletic build, deep tan skin, curly brown hair under a backwards white cap, light stubble, bright turquoise (#06B6D4) sleeveless sports shirt with no logos, navy blue shorts, white wristbands, a silver whistle on a black lanyard around his neck, holding a solid beach tennis paddle racket with small holes, barefoot
```

**Júlia, a recepção**
```
Julia, a Brazilian woman aged 24, dark skin, voluminous natural afro puff hairstyle, slim headset microphone, royal blue (#2563EB) staff polo shirt with a blank white name tag, black trousers, white sneakers, big hoop earrings, holding a tablet, colorful sticky notes stuck on her arms and shirt
```

**Bia** (aluna e atleta de torneio)
```
Bia, a Brazilian woman aged 29, athletic build, light tan skin, long dark brown hair in a single side braid, white sports visor, mint green (#34D399) sports top with no logos, white pleated sports skirt, black compression sleeve on her left arm only, white sneakers, a plain gold medal with no engraving on a ribbon around her neck, a navy blue and mint green padded beach tennis racket backpack worn on her back with both shoulder straps
```

**Seu Jorge** (aluno veterano, 68 anos)
```
Seu Jorge, a Brazilian man aged 68, slim, lightly tanned fair skin, bald on top with white hair on the sides, big bushy white mustache, woven straw beach hat, plain light blue (#7DD3FC) short-sleeve linen shirt, beige shorts, white sneakers, reading glasses hanging on a cord around his neck
```

**Beto** (dono de box de crossfit)
```
Beto, a Brazilian man aged 38, stocky muscular build, light brown skin, shaved head, thick black beard, black tank top with no logos, charcoal grey training shorts, red (#DC2626) wrist wraps, a big digital stopwatch on his wrist, chalk dust on his hands, black high-top training shoes
```

**Professora Lu** (pilates)
```
Professora Lu, a Japanese-Brazilian woman aged 33, slim and graceful, long straight black hair in a high ponytail, round tortoiseshell glasses, lavender (#A78BFA) fitted long-sleeve top and matching leggings, white grip socks, holding a pilates ring
```

**Thiago** (aluno de jiu-jitsu)
```
Thiago, a Brazilian man aged 34, tall, dark brown skin, short twisted hair, neat goatee, plain white martial arts gi with no patches or text, a frayed blue belt, grey sweatband on his forehead, barefoot
```

**Paula** (mãe de aluno)
```
Paula, a Brazilian mother aged 41, medium olive skin, shoulder-length wavy chestnut hair held with a claw clip, light denim jacket over a plain white t-shirt, dark green (#166534) trousers, white sneakers, a huge tote bag overflowing with two kids' water bottles, a small football and a lunchbox, car keys in one hand
```

**Davi** (8 anos, escolinha de futebol)
```
Davi, a wholesome Brazilian boy aged 8, medium olive skin, gap-toothed smile, oversized plain red and white football kit with no crest or logos, shin guards, black cleats, holding a football under his arm, child character, family friendly
```

**Lara** (6 anos, natação)
```
Lara, a wholesome Brazilian girl aged 6, medium olive skin, yellow swim cap, swimming goggles pushed up on her forehead, plain navy one-piece swimsuit, inflatable arm floats, a hooded towel over her shoulders, child character, family friendly
```

**Caos do WhatsApp** (o vilão)
```
a mischievous cartoon creature made entirely of overlapping white and light grey chat speech bubbles and tangled audio waveform ribbons, dozens of small glowing red notification dots on its body, two big yellow cartoon eyes peeking between the bubbles, a crooked toothy grin, comedic and silly not scary, no green color, no app logos
```
Poses do Caos: `_neutro`, `_atacando` (`lunging forward with bubble arms spread wide, evil comedic laugh`), `_derrotado` (`deflating and shrinking, bubbles popping, dizzy eyes`).

**O Caderninho** (comparsa do vilão)
```
an anthropomorphic old spiral notebook character, kraft brown cardboard cover with coffee ring stains, dog-eared pages and loose sheets sticking out, a few faded sticky notes, a chewed yellow pencil tucked into the spiral like an antenna, thin little arms and legs, big worried cartoon eyes on the cover
```
Poses do Caderninho: `_neutro`, `_desespero` (`pages flying out everywhere, panicking`), `_derrotado` (`slumped and closed, sad, a single page falling`).

## Cenários (sem personagens, vertical 9:16)

Para cada um: `[STYLE] [CENÁRIO], vertical 9:16 composition, empty space in the lower half for characters, no people, no text, no logos, no watermark`.

| Arquivo | CENÁRIO |
|---|---|
| `cenario_palco` | `empty intimate theater stage seen from the audience, heavy velvet curtains in deep navy blue (#0B1B33) with soft sand gold (#D9B98C) highlights on the folds, a proscenium arch shaped like a geodesic dome arch in warm sand gold trim, polished dark wood stage floor, a single warm spotlight cone with light haze, silhouettes of a few audience seat backs in the dark foreground` |
| `cenario_palco-cortina-fechada` | o mesmo palco com `the curtains fully closed` |
| `cenario_quadra-areia` | `outdoor beach tennis arena at golden hour in a Brazilian city, two sand courts with white boundary tapes and tensioned nets, tall poles with floodlights, a simple covered bench area with a small fridge and green coconuts, palm trees and city buildings softly blurred in the background, footprints in the sand, a few yellow balls` |
| `cenario_padel` | `indoor padel court with tempered glass back walls and black metal mesh side fences, blue artificial turf with white lines, a net at center, bright even LED lighting` |
| `cenario_pilates` | `bright boutique pilates studio, light wood floor, three pilates reformer machines in a row, large windows with sheer curtains and soft morning light, hanging green plants` |
| `cenario_box` | `industrial functional training box inside a warehouse, black rubber floor, a steel pull-up rig, rows of kettlebells, wall balls, rowing machines, chalk dust in the air, exposed brick walls, dramatic overhead lights` |
| `cenario_piscina` | `indoor swimming school pool, lane ropes, clear turquoise water with light reflections, colorful kickboards on the edge, large windows with daylight` |
| `cenario_campinho` | `small kids football field with green artificial turf, two small goals with white nets, yellow and blue training cones, late afternoon sun` |
| `cenario_tatame` | `martial arts academy room, blue and grey interlocking tatami mats, padded walls, heavy punching bags, a rack with folded gis and belts, warm overhead lights` |
| `cenario_recepcao` | `small sports academy reception area, a wooden counter with a tablet stand and a service bell, a corkboard on the wall, a round wall clock, a water cooler, potted plants, a glass door looking onto a sports court` |

**Versão "Ato 1" (sem sistema) de qualquer cenário:** acrescente `cool desaturated color grade, bluish grey shadows, flickering fluorescent light, cluttered chaotic mood, papers scattered`. **Versão "Ato 2" (com ArenaHub):** acrescente `warm color grade, golden key light, soft glowing warm sand gold accents (#D9B98C), clean and calm mood`. Para o palco e a quadra de areia vale gerar as duas versões.
