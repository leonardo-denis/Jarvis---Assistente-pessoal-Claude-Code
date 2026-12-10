# Jarvis: meu assistente pessoal com o Claude Code como cérebro

Um assistente pessoal que roda no meu Mac e junta num só lugar o que eu uso todo dia: anotações, chat com IA, e-mail, agenda, notícias do meu mercado e os links que mais uso. O "cérebro" é o próprio Claude Code, conectado por meio do Claude Agent SDK.

![Jarvis respondendo no chat](docs/jarvis-chat.gif)
<sub>O Jarvis de verdade, pesquisando na web e respondendo com as fontes (e-mails borrados por privacidade).</sub>

## Telas

**Interface completa** <sub>(com dados de exemplo)</sub>

![Interface do Jarvis](docs/interface.png)

**Anotações por tópico**

![Anotações](docs/anotacoes.png)

**Notícias do meu mercado**

![Notícias](docs/noticias.png)

## Por que eu fiz

Acredito que, para me tornar um profissional melhor, dominar as ferramentas de IA e entender as possibilidades que elas oferecem é essencial. Por isso comecei este portfólio, aprendendo na prática.

O primeiro projeto é o Jarvis: um assistente pessoal que me ajuda no dia a dia. Ele é um agente de IA de verdade, com memória, ferramentas e regras de segurança, e não só um chat.

## O que ele faz

- **Chat com o Claude Code**, com escolha de modelo (Opus, Sonnet ou Haiku) e várias conversas salvas.
- **Pesquisa na web** quando a pergunta pede informação atual, citando a fonte.
- **Anotações em markdown**, organizadas por tópico (Trabalho, Estudos, Ideias, Projetos, Pessoal), com histórico de versões e lixeira. O Jarvis consulta essas notas antes de responder.
- **E-mail e agenda** (Outlook e Google) lidos pelos conectores da minha conta Claude, sob demanda.
- **Notícias por RSS** de marketing de performance, IA e tecnologia, sem custo de IA.
- **Central de links** do meu dia a dia (portfólio, LinkedIn, Drive, Planilhas e outros), a um clique.
- Painel com o uso do plano Claude.

### Exemplos do que dá para pedir

- "Quais são meus compromissos de hoje?"
- "Tenho algum e-mail importante que ainda não respondi?"
- "Anota essa ideia em Ideias: testar criativos em vídeo curto para o app."
- "O que eu já anotei sobre o projeto X?"
- "Pesquise as novidades da semana sobre IA em mídia paga."

## Como funciona

```mermaid
flowchart LR
    U[Eu, na página do Jarvis] --> S[Servidor local em Bun]
    S --> C[Claude Code<br/>via Agent SDK]
    C --> N[Anotações<br/>pasta notas/]
    C --> E[E-mail e agenda<br/>conectores Claude]
    C --> W[Pesquisa na web]
    S --> R[Notícias por RSS]
    C -. ação sensível .-> A{Minha aprovação}
```

O servidor recebe o que eu digito e repassa ao Claude Code, que decide quais ferramentas usar. As regras e a personalidade dele ficam no [CLAUDE.md](CLAUDE.md). Antes de qualquer ação que não dá para desfazer, a página me pede aprovação.

## Segurança por design

- Ações sensíveis (enviar e-mail, mexer na agenda, apagar anotação) **só acontecem depois da minha aprovação** na página.
- O Jarvis **nunca** usa o terminal e só escreve dentro da pasta de anotações.
- O servidor só escuta no próprio computador (`127.0.0.1`), sem acesso pela internet.
- Não usa chave de API: roda com o login do meu plano Claude.

## Tecnologias

- [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview) (TypeScript)
- [Bun](https://bun.sh) como servidor
- HTML, CSS e JavaScript puros na interface
- Conectores do Claude (Microsoft 365, Gmail, Google Agenda)

## Quer rodar na sua máquina?

O Jarvis foi feito para uso pessoal, mas qualquer pessoa com Mac e Claude Code consegue rodar a própria versão. Pré-requisitos: Mac, [Bun](https://bun.sh) instalado e o [Claude Code](https://claude.com/claude-code) com login feito.

```bash
bun install
bun run start
```

Depois abra **http://localhost:8740** no navegador.

Bom saber:
- Funciona **só no Mac** (algumas partes usam recursos do macOS).
- O Jarvis usa o login e o plano Claude **de quem roda**. E-mail e agenda só aparecem se essa pessoa tiver ligado os conectores na própria conta Claude.
- Para ele chamar você pelo seu nome, troque "Leonardo" no [CLAUDE.md](CLAUDE.md).

Para o Jarvis subir sozinho ao ligar o Mac: `scripts/ligar-no-login.sh` (para desligar: `scripts/ligar-no-login.sh --desligar`).

A personalidade e as regras do assistente ficam no [CLAUDE.md](CLAUDE.md). Os feeds de notícias ficam em [fontes.json](fontes.json) e os links rápidos em [links.json](links.json).

## Estrutura

| Pasta | O que tem |
|---|---|
| `server/` | o servidor: rotas, o "cérebro" (Claude Code), anotações, e-mail/agenda, notícias |
| `web/` | a página do Jarvis |
| `scripts/` | diagnóstico e inicialização automática |

As pastas `notas/` e `dados/` são criadas na primeira execução e ficam só no meu computador (não vão para o GitHub).

## Como foi construído

Construí o Jarvis com o **Claude Code** em duas etapas:

1. **Protótipo:** desenhei a experiência com o [Neo Stitch](https://github.com/rtadewald/neo-stitch), uma ferramenta open source que se conecta ao Claude para criar protótipos. Ele usa a API do [OpenRouter](https://openrouter.ai), que dá acesso a vários modelos de IA num só lugar. Assim pude testar e comparar diferentes modelos de geração de imagem e vídeo, indo além dos que eu já uso no dia a dia, e evoluir o visual versão a versão até chegar na final.
2. **Produto:** transformei o protótipo no Jarvis funcionando, conectado ao Claude de verdade.

**A evolução dos protótipos no Neo Stitch:** cada cartão é uma versão (imagem, vídeo ou página), e as linhas mostram de qual versão cada nova ideia partiu.

![Evolução dos protótipos](docs/prototipos-evolucao.png)

<details>
<summary>Ver o mapa completo de versões</summary>

![Mapa completo dos protótipos](docs/prototipos-mapa.png)

</details>

Eu defini o que o assistente deveria fazer, as regras de segurança e a experiência de uso; o Claude Code escreveu o código a partir disso.

## O que eu aprendi

- Como funciona um **agente de IA**: um modelo com memória (as notas), ferramentas (e-mail, agenda, web) e regras (o CLAUDE.md).
- Como usar o **Claude Agent SDK** para dar ao Claude Code uma interface própria.
- Como desenhar **aprovação humana** para ações que não podem ser desfeitas.
- Como separar o que é código (público) do que é dado pessoal (privado), usando o `.gitignore`.
- Como **prototipar antes de construir**: testar a experiência com dados de exemplo e só depois programar.
- Como usar o **Neo Stitch**, uma ferramenta open source conectada ao Claude, para criar e evoluir protótipos versão a versão.
- Como usar o **OpenRouter** para testar e comparar vários modelos de geração de imagem e vídeo num só lugar, sem depender só das ferramentas que eu já assino.

## Próximos passos

- [ ] Resumo diário automático das notas e da agenda
- [ ] Conectar dados de campanhas de mídia paga

---

Feito por **Leonardo Denis** · [LinkedIn](https://www.linkedin.com/in/leonardodenis-growth-performance/)
