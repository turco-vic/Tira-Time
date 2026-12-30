# Tira Time

App web, feito primeiro para o celular, que sorteia times equilibrados para a pelada.

![Tela de Times](docs/screenshot.png)

## O problema

Tirar time na pelada quase sempre termina em time desequilibrado e discussão. Quem escolhe puxa para um lado, e o sorteio puro ignora quem joga onde e quem joga mais.

O Tira Time usa as notas e as posições dos jogadores para montar times de força parecida.

## Funcionalidades

- Notas de 1 a 5 por atributo, em blocos: gerais, de linha e de goleiro. O cadastro mostra só os blocos que as posições do jogador usam
- Jogador ainda desconhecido entra sem notas e conta com a média do grupo
- Posição principal e posições secundárias para cada jogador
- Sorteio equilibrado por posição, com opção de sorteio aleatório
- Três modos de goleiro: um por time, fixos no campo para todos os times ou rodízio
- Opções de montagem calculadas pelos presentes, como "3 times de 6 · 2 goleiros fixos no campo"
- Campo, society e quadra, com número variável de jogadores por time
- Apelido opcional. Nos times aparece o apelido ou, sem ele, o nome completo, sempre inteiro. Nomes repetidos no grupo geram um aviso
- Troca de jogadores por toque depois do sorteio
- Cor da camiseta de cada time (ou sem camisa), escolhida ou sorteada, e reserva livre ou de um time só
- Três visualizações dos times: campo, lista e empilhados
- Link público da pelada, sem notas nem overalls: times, placar ao vivo com os autores dos gols, jogos do dia, classificação e artilheiros
- Jogos da pelada com placar, tempo e autores dos gols. O próximo é sugerido (quem perde sai ou rodízio fixo) ou vem de uma fila, montada jogo a jogo ou por rodadas de todos contra todos. Goleiros fixos no campo se revezam entre os times
- Link de marcador, um por pessoa: sem conta, começa e encerra jogos, marca e desfaz gols. Vence às 23:59 do dia seguinte à pelada e pode ser desativado
- Histórico com hora, nome e o que cada um fez, na pelada e no link público
- Imagem dos times para WhatsApp e stories, em campo ou lista, clara ou escura, com os overalls escondidos por padrão. O link público vai na legenda ou em um envio à parte
- Texto pronto para o WhatsApp, com local, mapa (link colado ou gerado pelo nome), times e link do placar, mostrado antes de enviar. A lista dos times é opcional
- Instalável no celular como app (PWA)

Só quem organiza precisa de conta.

## Como o sorteio funciona

**Overall por posição.** Cada posição dá um peso a cada atributo. O overall é a média ponderada das notas, convertida para uma escala em que nota 1 em tudo vale 20 e nota 5 em tudo vale 99. O mesmo jogador tem overalls diferentes em posições diferentes.

Exemplo de zagueiro:

| Atributo | Nota | Peso |
|---|---|---|
| Defesa | 4 | 45% |
| Força | 5 | 25% |
| Velocidade | 3 | 10% |
| Resistência | 3 | 10% |
| Passe | 3 | 10% |

A média ponderada é 3,95, e o overall é 78.

**Otimização por trocas.** O sorteio define os goleiros, distribui os demais ao acaso e testa milhares de trocas. Cada divisão recebe um custo, que sobe quando:

- a força média dos times fica diferente;
- alguém joga fora das suas posições;
- jogadores sem notas ficam juntos no mesmo time.

Trocas que baixam o custo são aceitas. Algumas que pioram também são, no começo, para a busca não parar na primeira solução razoável (têmpera simulada). O processo se repete 40 vezes, e o app escolhe ao acaso entre os melhores resultados, para os times não saírem sempre iguais.

No modo "goleiro do time", joga no gol quem tem a posição como principal, depois como secundária; o time que fica sem ninguém faz rodízio. Quem está no gol por rodízio não conta na força do time. Se um time tem um jogador a mais, o sorteio busca para ele uma média um pouco menor.

O código está em [src/domain/draw/draw.ts](src/domain/draw/draw.ts).

## Arquitetura multiesporte

Cada esporte é um conjunto de dados: escala de notas, atributos, posições, pesos, tipos de campo e formações. O sorteio e as telas leem essa configuração e não conhecem nenhum esporte específico.

Trecho resumido de [server/db/seed/football.ts](server/db/seed/football.ts):

```ts
export const football = {
  id: "futebol",
  name: "Futebol",
  config: {
    ratingScale: { min: 1, max: 5, initial: 3, labels: ["Ruim", /* ... */ "Muito bom"] },
    attributeBlocks: [
      { id: "linha", name: "Linha" },
      // ...
    ],
    attributes: [
      { id: "def", name: "Defesa", abbr: "DEF", blockId: "linha" },
      // ...
    ],
    positions: [
      {
        id: "zag",
        name: "Zagueiro",
        abbr: "ZAG",
        areaId: "defesa",
        weights: { def: 45, for: 25, vel: 10, res: 10, pas: 10 },
      },
      // ...
    ],
    fieldTypes: [/* campo, society e quadra */],
    formations,
    rotatingPositionId: "gol",
  },
};
```

O seed valida a configuração e a grava no banco. Se não houver formação cadastrada para um número de jogadores, o app gera uma a partir da mais próxima.

## Stack

- **Front-end:** React, Vite, TypeScript, React Router e CSS Modules
- **API:** Hono, em uma função serverless na Vercel
- **Banco:** Neon (Postgres) com Drizzle
- **Login:** Better Auth, com email e senha ou Google

## Como rodar localmente

Requisitos:

- Node.js 22.22 ou uma versão LTS mais nova
- Um banco Postgres no [Neon](https://neon.tech)
- Um cliente OAuth do Google, com `http://localhost:5173/api/auth/callback/google` como URI de redirecionamento

Instale as dependências:

```bash
git clone https://github.com/turco-vic/Tira-Time.git
cd Tira-Time
npm install
```

Copie `.env.example` para `.env.local` e preencha as variáveis:

```bash
cp .env.example .env.local
```

`RESEND_API_KEY` e `EMAIL_FROM` são opcionais. Sem as duas, a opção "Esqueci minha senha" não aparece.

Crie as tabelas e grave os esportes:

```bash
npm run db:migrate
npm run db:seed
```

Suba a API e o front, cada um em um terminal:

```bash
npm run dev:api
npm run dev
```

O app abre em `http://localhost:5173`.

Para rodar os testes, que usam um Postgres em memória e não precisam do `.env.local`:

```bash
npm test
```

## Estrutura de pastas

```
api/              entrada da função serverless
server/           API: rotas, login e acesso ao banco
  db/             schema, migrações e seed dos esportes
src/
  app/            navegação e proteção de rotas
  data/           acesso à API
  domain/         sorteio, overall e formações, sem dependência de tela
  features/       telas
  ui/             componentes compartilhados
tests/            testes do domínio e da API
```

## Roadmap

- **v2:** convite e conta para os jogadores
- **v3:** vôlei e editor de esportes

## Autor

Enzo Turcovic: [GitHub](https://github.com/turco-vic) e [LinkedIn](https://linkedin.com/in/enzoturcovic)
