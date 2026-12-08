// O cérebro: o próprio Claude Code (Agent SDK), uma sessão viva por conversa, com o login do plano do Leonardo.
import { query, tool, createSdkMcpServer, type Query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { join, resolve, relative, sep } from 'node:path';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { RAIZ, NOTAS, DADOS, lerJson, gravarJson, agoraIso, commitNotas } from './base';
import { apagar } from './notas';
import { registrarGasto } from './painel';

export const MODELOS = ['opus', 'sonnet', 'haiku'] as const;
export type Modelo = (typeof MODELOS)[number];
const OCIOSO_MS = 15 * 60 * 1000;

/* ---------- o executável do Claude Code: o mesmo do terminal, com o mesmo login ---------- */
const CLAUDE_BIN = [process.env.CLAUDE_BIN, join(homedir(), '.local/bin/claude')].find((p) => p && existsSync(p));

/** ambiente sem chave de API: assim o SDK usa o login do plano, nunca cobrança por API */
export function ambiente() {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ANTHROPIC_API_KEY') env[k] = v;
  env.PATH = [join(homedir(), '.local/bin'), join(homedir(), '.bun/bin'), env.PATH || '/usr/bin:/bin'].join(':');
  return env;
}
export const opcoesBase = () => ({
  cwd: RAIZ,
  env: ambiente(),
  ...(CLAUDE_BIN ? { pathToClaudeCodeExecutable: CLAUDE_BIN } : {}),
});

/* ---------- índice e transcrições das conversas ---------- */
type Registro = { id: string; titulo: string; sessionId: string | null; modelo: Modelo; criada: string; atualizada: string };
export type Fala = { quem: 'eu' | 'jarvis'; texto: string; hora: string };
const INDICE = join(DADOS, 'conversas.json');
const transcricao = (id: string) => join(DADOS, 'conversas', `${id}.json`);

export const listarConversas = () => lerJson<Registro[]>(INDICE, []).sort((a, b) => b.atualizada.localeCompare(a.atualizada));
export const falasDe = (id: string) => lerJson<Fala[]>(transcricao(id), []);
function registrar(r: Registro) {
  const todos = lerJson<Registro[]>(INDICE, []).filter((x) => x.id !== r.id);
  gravarJson(INDICE, [r, ...todos]);
}
function anotarFala(id: string, f: Fala) { gravarJson(transcricao(id), [...falasDe(id), f]); }

/* ---------- eventos que vão para a página (SSE) ---------- */
export type Evento =
  | { tipo: 'conversa'; id: string; titulo: string }
  | { tipo: 'texto'; t: string }
  | { tipo: 'atividade'; rotulo: string }
  | { tipo: 'aprovacao'; id: string; titulo: string; detalhe: string }
  | { tipo: 'aprovacao-fim'; id: string; ok: boolean }
  | { tipo: 'fim'; texto: string }
  | { tipo: 'erro'; mensagem: string };

/* ---------- aprovações pendentes (o cartão Aprovar/Recusar) ---------- */
const pendentes = new Map<string, (ok: boolean) => void>();
export function responderAprovacao(id: string, ok: boolean) {
  const f = pendentes.get(id); if (!f) return false;
  pendentes.delete(id); f(ok); return true;
}

/* ---------- o que o Jarvis pode fazer ---------- */
const dentro = (base: string, p?: string) => {
  if (!p) return true;
  const abs = resolve(RAIZ, p);
  return abs === base || abs.startsWith(base + sep);
};
/** ferramenta de conector só de leitura? (search/get/list/read…, tirando o prefixo outlook_/sharepoint_) */
function soLe(nome: string) {
  const acao = (nome.split('__').pop() || '').toLowerCase();
  const le = /(^|_)(search|get|list|read|find|query|fetch|download|suggest|describe)(_|$)/.test(acao);
  const escreve = /(send|reply|forward|create|update|delete|respond|trash|move|modify|draft|share|upload|copy|rename|spam|apagar|label_message|label_thread|unlabel)/.test(acao);
  return le && !escreve;
}
const LEITURA = new Set(['Read', 'Glob', 'Grep', 'LS']);
const LIVRE = new Set(['WebSearch', 'WebFetch', 'TodoWrite']);

function conta(nome: string) {
  const n = nome.toLowerCase();
  if (n.includes('microsoft') || n.includes('outlook') || n.includes('365')) return 'Outlook';
  if (n.includes('gmail')) return 'Gmail';
  if (n.includes('calendar')) return 'Google Agenda';
  if (n.includes('drive')) return 'Google Drive';
  return '';
}
const rel = (p?: string) => (p ? relative(RAIZ, resolve(RAIZ, p)) : '');

export function rotulo(nome: string, input: any): string {
  switch (nome) {
    case 'Read': return `lendo ${rel(input.file_path)}…`;
    case 'Glob': case 'Grep': case 'LS': return 'procurando nas notas…';
    case 'Write': case 'Edit': case 'MultiEdit': return `escrevendo ${rel(input.file_path)}…`;
    case 'WebSearch': return 'pesquisando na web…';
    case 'WebFetch': try { return `abrindo ${new URL(input.url).host}…`; } catch { return 'abrindo uma página…'; }
    case 'TodoWrite': return 'organizando as etapas…';
  }
  if (nome === 'mcp__jarvis__apagar_nota') return 'apagando anotação…';
  const c = conta(nome);
  if (nome === 'ToolSearch') return 'procurando a ferramenta certa…';
  if (c) return `${soLe(nome) ? 'consultando' : 'preparando ação no'} ${c}…`;
  return `usando ${nome.split('__').pop()}…`;
}

function descreverAcao(nome: string, input: any) {
  const acao = (nome.split('__').pop() || nome).replace(/_/g, ' ');
  const c = conta(nome);
  if (nome === 'mcp__jarvis__apagar_nota') return { titulo: 'Apagar anotação', detalhe: `${input.id} (vai para a lixeira)` };
  const campos = ['to', 'toRecipients', 'subject', 'title', 'summary', 'start', 'startTime', 'body', 'comment', 'message']
    .filter((k) => input?.[k] != null).map((k) => `${k}: ${typeof input[k] === 'string' ? input[k] : JSON.stringify(input[k])}`.slice(0, 220));
  return { titulo: `${c ? c + ': ' : ''}${acao}`, detalhe: campos.join('\n') || JSON.stringify(input).slice(0, 400) };
}

/** a política de ferramentas; `emitir` leva o cartão de aprovação para a página */
export function politica(emitir: () => ((e: Evento) => void) | null, soLeitura = false) {
  return async (nome: string, input: any) => {
    const sim = { behavior: 'allow' as const, updatedInput: input };
    const nao = (m: string) => ({ behavior: 'deny' as const, message: m });
    if (LEITURA.has(nome)) return dentro(RAIZ, input.file_path ?? input.path) ? sim : nao('Só leio dentro da pasta do Jarvis.');
    if (LIVRE.has(nome)) return soLeitura && nome !== 'TodoWrite' ? nao('Não nesta tarefa.') : sim;
    if (['Write', 'Edit', 'MultiEdit'].includes(nome)) {
      if (soLeitura) return nao('Não nesta tarefa.');
      const abs = resolve(RAIZ, input.file_path || '');
      const ok = abs.startsWith(NOTAS + sep) && !abs.includes(`${sep}.lixeira${sep}`) && !abs.includes(`${sep}.git${sep}`) && abs.endsWith('.md');
      return ok ? sim : nao('Só posso escrever arquivos .md dentro de notas/.');
    }
    if (nome.startsWith('mcp__')) {
      const precisa = nome === 'mcp__jarvis__apagar_nota' || !soLe(nome);
      if (!precisa) return sim;
      if (soLeitura) return nao('Não nesta tarefa.');
      const ouvir = emitir();
      if (!ouvir) return nao('O Leonardo não está com a página aberta para aprovar.');
      const id = crypto.randomUUID();
      const ok = await new Promise<boolean>((res) => {
        pendentes.set(id, res);
        setTimeout(() => responderAprovacao(id, false), 10 * 60 * 1000);
        ouvir({ tipo: 'aprovacao', id, ...descreverAcao(nome, input) });
      });
      ouvir({ tipo: 'aprovacao-fim', id, ok });
      return ok ? sim : nao('O Leonardo recusou esta ação.');
    }
    return nao('Ferramenta não permitida no Jarvis.');
  };
}

/* ---------- ferramenta própria: apagar nota (vai para a lixeira) ---------- */
const ferramentasJarvis = createSdkMcpServer({
  name: 'jarvis', version: '1.0.0',
  tools: [tool('apagar_nota', 'Move uma anotação para a lixeira (notas/.lixeira). id = "Tópico/arquivo.md", relativo a notas/.',
    { id: z.string() }, async ({ id }) => {
      apagar(id.replace(/^notas\//, ''));
      return { content: [{ type: 'text', text: `Movida para a lixeira: ${id}` }] };
    })],
});

/* ---------- canal: a fila de mensagens do Leonardo para uma sessão viva ---------- */
function canal<T>() {
  const buf: T[] = []; let espera: ((r: IteratorResult<T>) => void) | null = null; let fechado = false;
  return {
    push(v: T) { if (espera) { const e = espera; espera = null; e({ value: v, done: false }); } else buf.push(v); },
    fechar() { fechado = true; if (espera) { const e = espera; espera = null; e({ value: undefined as any, done: true }); } },
    [Symbol.asyncIterator]() {
      return { next: (): Promise<IteratorResult<T>> => buf.length ? Promise.resolve({ value: buf.shift()!, done: false })
        : fechado ? Promise.resolve({ value: undefined as any, done: true }) : new Promise((r) => (espera = r)) };
    },
  };
}

/* ---------- a conversa viva ---------- */
class Conversa {
  q: Query | null = null;
  fila = canal<SDKUserMessage>();
  ouvinte: ((e: Evento) => void) | null = null;
  fimTurno: (() => void) | null = null;
  texto = '';
  custoSessao = 0;
  modeloAtual: Modelo;
  timer: ReturnType<typeof setTimeout> | null = null;
  constructor(public r: Registro) { this.modeloAtual = r.modelo; }

  private abrir() {
    const hoje = new Date().toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
    this.fila = canal<SDKUserMessage>();
    this.custoSessao = 0;
    this.q = query({
      prompt: this.fila as AsyncIterable<SDKUserMessage>,
      options: {
        ...opcoesBase(),
        model: this.modeloAtual,
        ...(this.r.sessionId ? { resume: this.r.sessionId } : {}),
        includePartialMessages: true,
        settingSources: ['project'],
        systemPrompt: { type: 'preset', preset: 'claude_code', append: `\n\nAgora é ${hoje} (horário de Brasília). Você está rodando como o Jarvis, na página do Leonardo.` },
        disallowedTools: ['Bash', 'BashOutput', 'KillShell', 'KillBash', 'NotebookEdit', 'Task', 'Agent', 'ExitPlanMode'],
        mcpServers: { jarvis: ferramentasJarvis },
        canUseTool: politica(() => this.ouvinte),
      },
    });
    this.ler(this.q);
  }

  private async ler(q: Query) {
    try {
      for await (const m of q as AsyncIterable<any>) {
        if (m.type === 'system' && m.subtype === 'init' && m.session_id && m.session_id !== this.r.sessionId) {
          this.r.sessionId = m.session_id; registrar(this.r);
        } else if (m.type === 'stream_event' && m.event?.type === 'content_block_delta' && m.event.delta?.type === 'text_delta' && !m.parent_tool_use_id) {
          this.texto += m.event.delta.text; this.ouvinte?.({ tipo: 'texto', t: m.event.delta.text });
        } else if (m.type === 'stream_event' && m.event?.type === 'message_start' && this.texto && !m.parent_tool_use_id) {
          // uma nova mensagem do assistente depois de usar ferramentas: separa os parágrafos
          this.texto += '\n\n'; this.ouvinte?.({ tipo: 'texto', t: '\n\n' });
        } else if (m.type === 'assistant') {
          for (const b of m.message?.content || []) if (b.type === 'tool_use') this.ouvinte?.({ tipo: 'atividade', rotulo: rotulo(b.name, b.input) });
        } else if (m.type === 'result') {
          if (typeof m.total_cost_usd === 'number') { registrarGasto('chat', m.total_cost_usd - this.custoSessao); this.custoSessao = m.total_cost_usd; }
          if (m.session_id && m.session_id !== this.r.sessionId) { this.r.sessionId = m.session_id; registrar(this.r); }
          const final = this.texto.trim() || (typeof m.result === 'string' ? m.result : '') ||
            (m.subtype !== 'success' ? 'Não consegui terminar desta vez. Tente de novo.' : '');
          if (m.subtype !== 'success' && !this.texto.trim()) this.ouvinte?.({ tipo: 'texto', t: final });
          this.terminarTurno(final);
        }
      }
    } catch (e: any) {
      this.ouvinte?.({ tipo: 'erro', mensagem: String(e?.message || e) });
      this.terminarTurno(this.texto.trim());
    } finally {
      if (this.q === q) this.q = null;
      if (this.fimTurno) { this.ouvinte?.({ tipo: 'erro', mensagem: 'A sessão do Claude Code terminou.' }); this.terminarTurno(this.texto.trim()); }
    }
  }

  private terminarTurno(final: string) {
    if (!this.fimTurno) return;
    if (final) anotarFala(this.r.id, { quem: 'jarvis', texto: final, hora: agoraIso() });
    this.ouvinte?.({ tipo: 'fim', texto: final });
    const f = this.fimTurno; this.fimTurno = null; this.ouvinte = null; this.texto = '';
    this.r.atualizada = agoraIso(); registrar(this.r);
    commitNotas(`jarvis: ${this.r.titulo}`); // o que o Jarvis escreveu em notas/ entra no histórico
    this.armarOcioso(); f();
  }

  private armarOcioso() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.dormir(), OCIOSO_MS);
  }
  dormir() { this.fila.fechar(); }

  get ocupada() { return !!this.fimTurno; }

  async enviar(texto: string, modelo: Modelo, ouvir: (e: Evento) => void) {
    if (this.ocupada) throw new Error('O Jarvis ainda está respondendo nesta conversa.');
    if (this.timer) clearTimeout(this.timer);
    anotarFala(this.r.id, { quem: 'eu', texto, hora: agoraIso() });
    this.r.modelo = modelo; registrar(this.r);
    const fim = new Promise<void>((res) => (this.fimTurno = res));
    this.ouvinte = ouvir; this.texto = '';
    if (!this.q) { this.modeloAtual = modelo; this.abrir(); }
    else if (modelo !== this.modeloAtual) { await this.q.setModel(modelo); this.modeloAtual = modelo; }
    this.fila.push({ type: 'user', message: { role: 'user', content: texto }, parent_tool_use_id: null, session_id: this.r.sessionId || '' } as SDKUserMessage);
    return fim;
  }

  parar() { this.q?.interrupt().catch(() => {}); }
}

const vivas = new Map<string, Conversa>();

export function conversa(id: string | null, primeiraMensagem: string, modelo: Modelo) {
  if (id && vivas.has(id)) return vivas.get(id)!;
  let r = id ? listarConversas().find((x) => x.id === id) : undefined;
  if (!r) {
    const titulo = primeiraMensagem.replace(/\s+/g, ' ').trim().slice(0, 48) + (primeiraMensagem.length > 48 ? '…' : '');
    r = { id: crypto.randomUUID().slice(0, 8), titulo, sessionId: null, modelo, criada: agoraIso(), atualizada: agoraIso() };
    registrar(r);
  }
  const c = new Conversa(r); vivas.set(r.id, c); return c;
}

export const pararConversa = (id: string) => vivas.get(id)?.parar();
export function encerrarTudo() { for (const c of vivas.values()) c.dormir(); }
