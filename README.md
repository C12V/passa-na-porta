# passa-na-porta

[![CI](https://github.com/C12V/passa-na-porta/actions/workflows/ci.yml/badge.svg)](https://github.com/C12V/passa-na-porta/actions/workflows/ci.yml)

Planejador interativo de manobra em `SE(2) = R^2 x S^1` para móveis em corredores estreitos e auditor de acessibilidade para cadeira de rodas conforme **ABNT NBR 9050:2020** e **ADA 2010**. Aplicação web estática em PT-BR, 100% offline, sem CDNs ou dependências externas, preparada para Vercel (com cabeçalhos estritos de CSP e isolamento) e GitHub Pages.

## O que o projeto faz

- **Editor de planta baixa em centímetros** com snap-to-grid de 5 cm: desenhe paredes, vãos de porta com arco de abertura, pilares/obstáculos fixos e marcadores de Origem (`O`) e Destino (`D`). Inclui desfazer, zoom/pan, alternância entre tema Papel e Cianótipo, 5 plantas prontas, salvar/importar JSON validado (limite de 512 KB) e exportação vetorial em SVG.
- **Transformada de Distância Euclidiana exata em O(N)** (`js/edt.js`): algoritmo de Felzenszwalb-Huttenlocher sobre grade 2D em `Float32Array`, fornecendo a distância em cm até a parede ou obstáculo mais próximo.
- **Detecção de colisão exata em 3 estágios** (`js/geometry.js`):
  1. Poda rápida pela EDT com raio circunscrito e raio inscrito conservadores.
  2. Índice espacial em grade com consulta livre de alocações.
  3. Teste exato via SAT (Separating Axis Theorem) suportando móveis retangulares e polígonos côncavos compostos (sofá em L como união de 2 retângulos convexos).
  - Cada aresta do trajeto passa por validação de sub-passos intermediários para evitar *tunneling* em quinas finas.
- **Planejador A* em SE(2)** (`js/planner-se2.js`):
  - Heurística admissível pré-computada por Dijkstra 2D a partir do destino, contornando corredores em L e em U.
  - Redução de simetria: 36 ângulos `[0, 180°)` para retângulos simétricos e 72 ângulos `[0, 360°)` para sofá em L e cadeira de rodas.
  - Min-heap binário e arranjos tipados (`Float32Array` / `Int32Array`).
  - Quando há rota válida: animação da manobra (Reproduzir/Pausar/Scrub), rastro varrido (*swept volume*) e marcação do ponto de aperto mínimo com folga em cm.
  - Quando não passa na horizontal: destaque do ponto bloqueador, cálculo 3D de inclinação diagonal sob pé-direito e altura da porta, e busca binária (6 iterações) informando a maior dimensão viável e quantos cm faltam.
- **Auditoria de acessibilidade NBR 9050 / ADA** (`js/accessibility.js`):
  - Mapa de calor pela EDT destacando estrangulamentos (`< 80 cm` / `< 90 cm` na NBR 9050; `< 81,5 cm` / `< 91,5 cm` na ADA) e áreas livres para círculo de giro 360° (`Ø 150 cm` / `Ø 152,5 cm`).
  - Verificação individual de largura livre das portas.
  - Teste automático de rota acessível com cadeira de rodas (`80 x 120 cm`) via A* em `SE(2)`.
  - Exportação de relatório em JSON e SVG.

## Presets incluídos

1. **Corredor em L 90 cm** — dobra em 90° com sofá em L côncavo.
2. **Hall de Elevador Apertado** — saída de elevador com porta de 85 cm e pilar estrutural.
3. **Quarto / Banheiro NBR 9050** — área de giro `Ø 150 cm` comparada a um closet estreito.
4. **Estúdio Compacto (28 m²)** — giro diagonal contornando bancada central.
5. **Corredor em U (Labirinto)** — duas curvas de 90° em série validando a heurística Dijkstra 2D.

## Estrutura de arquivos

```text
passa-na-porta/
  index.html
  vercel.json
  css/planta.css
  js/geometry.js
  js/edt.js
  js/planner-se2.js
  js/accessibility.js
  js/presets.js
  js/renderer.js
  js/app.js
  tests/verify.py
  LICENSE
  README.md
```

## Execução local

Abra `index.html` diretamente no navegador ou sirva a pasta localmente:

```bash
python3 -m http.server 8080
```

## Segurança e deploy

- `vercel.json` define 8 cabeçalhos HTTP de segurança, incluindo CSP estrita (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy`.
- Sem `<script>` inline, sem atributos `on*=` no HTML, sem `eval`, `new Function`, `document.write`, `.innerHTML`, `.outerHTML` ou `.insertAdjacentHTML`.
- Interface e relatórios SVG construídos via `createElement`, `createElementNS`, `textContent`, `replaceChildren` e `addEventListener`.

## Verificação

Execute a suíte de testes estáticos, de segurança e de espelho matemático em Python:

```bash
python3 tests/verify.py
```

## Licença

Apache License 2.0 — Copyright (c) 2026 Carlos (C12V). Consulte [LICENSE](LICENSE) e [NOTICE](NOTICE).
