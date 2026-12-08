# Jarvis

O assistente pessoal do Leonardo: o núcleo com as anotações, o chat com o Claude Code, e-mail, agenda e notícias.
Abre em **http://localhost:8740**.

## Como funciona

- **Cérebro:** o próprio Claude Code, pelo Claude Agent SDK (TypeScript, servidor em Bun). Usa o login do Claude Code
  deste Mac, ou seja, os créditos do plano. Não há chave de API (o servidor tira `ANTHROPIC_API_KEY` do ambiente).
  Uma sessão viva por conversa; depois de 15 min parada ela fecha e é retomada sozinha (`resume`).
- **Personalidade e regras:** [CLAUDE.md](CLAUDE.md).
- **Anotações:** `notas/<Tópico>/<nota>.md`, markdown puro. A pasta `notas/` tem histórico de versões (git) com uma
  "foto" a cada gravação. Apagar move para `notas/.lixeira/`.
- **E-mail e agenda:** lidos pelos conectores da conta claude.ai (Microsoft 365, Gmail, Google Agenda), com o Haiku,
  só quando você clica em atualizar. O último resultado fica em `dados/`.
- **Notícias:** RSS das fontes em [fontes.json](fontes.json), só quando você clica em atualizar (sem custo).
- **Links rápidos:** [links.json](links.json).

O que o Jarvis faz sozinho: ler as anotações, escrever em `notas/`, pesquisar na web, ler e-mail e agenda.
Com aprovação na página: enviar e-mail, mexer na agenda, apagar anotação. Nunca: terminal.

## Rodar

```bash
bun install
bun run start
```

Subir sozinho no login do Mac: `scripts/ligar-no-login.sh` (desligar: `scripts/ligar-no-login.sh --desligar`).
O log fica em `dados/servidor.log`.

## Estrutura

`server/` — `index.ts` (rotas), `cerebro.ts` (Claude Code, conversas, permissões, aprovações), `notas.ts`, `caixa.ts`
(e-mail e agenda), `noticias.ts`, `base.ts` · `web/` — a página (`index.html`, `noticias.html`, `assets/`) ·
`notas/` — o conhecimento · `dados/` — conversas e caches.

Feito a partir de `Neo Stitch/neo-stitch/projects/jarvis Oficial/v1.1` (intacta).
