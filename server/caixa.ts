// E-mail e agenda reais pelos conectores da conta claude.ai (Microsoft 365, Gmail, Google Agenda).
// Só atualiza quando o Leonardo clica; a busca é feita pelo Haiku, só com leitura.
import { query } from '@anthropic-ai/claude-agent-sdk';
import { join } from 'node:path';
import { DADOS, lerJson, gravarJson, agoraIso } from './base';
import { opcoesBase, politica } from './cerebro';
import { registrarGasto } from './painel';

export type Email = { conta: 'outlook' | 'gmail'; de: string; assunto: string; data: string; lido: boolean; link: string };
export type Evento = { conta: 'outlook' | 'google'; titulo: string; inicio: string; fim: string; diaInteiro: boolean; local: string; link: string };
type Falha = { conta: string; mensagem: string };
export type CacheEmail = { atualizado: string | null; emails: Email[]; falhas: Falha[] };
export type CacheAgenda = { atualizado: string | null; dia: string | null; eventos: Evento[]; falhas: Falha[] };

const ARQ = { email: join(DADOS, 'email.json'), agenda: join(DADOS, 'agenda.json') };
export const lerEmail = () => lerJson<CacheEmail>(ARQ.email, { atualizado: null, emails: [], falhas: [] });
export const lerAgenda = () => lerJson<CacheAgenda>(ARQ.agenda, { atualizado: null, dia: null, eventos: [], falhas: [] });

const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // AAAA-MM-DD

const PEDIDO = {
  email: () => `Tarefa de leitura, sem conversa. Use os conectores para buscar:
1. Os 15 e-mails mais recentes da CAIXA DE ENTRADA do Outlook (conector Microsoft 365).
2. Os 15 e-mails mais recentes da CAIXA DE ENTRADA do Gmail.
Para cada e-mail: nome do remetente (ou o endereço, se não houver nome), assunto, data e hora em ISO 8601 com fuso,
se já foi lido, o identificador ("id": no Gmail, o id da thread; no Outlook, o id da mensagem) e, no Outlook,
o webLink da mensagem em "link" (no Gmail deixe "link" vazio).
Se uma conta falhar, registre em "falhas" e continue com a outra. Não invente nada.
Responda SOMENTE com um JSON, sem texto antes ou depois, neste formato:
{"emails":[{"conta":"outlook|gmail","id":"","de":"","assunto":"","data":"","lido":true,"link":""}],"falhas":[{"conta":"","mensagem":""}]}`,
  agenda: () => `Tarefa de leitura, sem conversa. Hoje é ${hojeSP()} (fuso America/Sao_Paulo). Use os conectores para buscar
TODOS os compromissos de hoje (de 00:00 a 23:59 nesse fuso):
1. No calendário do Outlook (conector Microsoft 365).
2. No Google Agenda (calendário principal).
Para cada compromisso: título, início e fim em ISO 8601 com fuso, se é de dia inteiro, local ou link da reunião
(curto), e o link para abrir o evento no navegador (Outlook: webLink; Google: htmlLink).
Uma busca que volta vazia significa que não há compromissos naquela agenda: isso NÃO é falha, não registre nada.
Só registre em "falhas" quando o conector der erro; nesse caso continue com a outra conta. Não invente nada.
Responda SOMENTE com um JSON, sem texto antes ou depois, neste formato:
{"eventos":[{"conta":"outlook|google","titulo":"","inicio":"","fim":"","diaInteiro":false,"local":"","link":""}],"falhas":[{"conta":"","mensagem":""}]}`,
};

function extrairJson(t: string) {
  const ini = t.indexOf('{'), fim = t.lastIndexOf('}');
  if (ini < 0 || fim <= ini) throw new Error('resposta sem JSON');
  return JSON.parse(t.slice(ini, fim + 1));
}

/** Gmail: o link é montado pelo id da thread; Outlook: o webLink que o conector devolve */
function linkEmail(e: any) {
  const id = String(e.id || '').trim();
  if (e.conta === 'gmail') return id ? `https://mail.google.com/mail/u/0/#inbox/${encodeURIComponent(id)}` : '';
  const l = String(e.link || '');
  return /^https:\/\/(outlook\.(live|office|office365)\.com)\//.test(l) ? l : '';
}

const emAndamento: Record<string, Promise<any> | null> = { email: null, agenda: null };

async function perguntar(tipo: 'email' | 'agenda') {
  let final = '';
  const q = query({
    prompt: PEDIDO[tipo](),
    options: {
      ...opcoesBase(),
      model: 'haiku',
      settingSources: [],
      maxTurns: 14,
      disallowedTools: ['Bash', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Task', 'Agent', 'WebSearch', 'WebFetch'],
      canUseTool: politica(() => null, true),
    },
  });
  for await (const m of q as AsyncIterable<any>) {
    if (m.type === 'result') {
      if (m.subtype !== 'success') throw new Error(`a busca não terminou (${m.subtype})`);
      final = m.result || '';
      registrarGasto(tipo, m.total_cost_usd);
    }
  }
  return extrairJson(final);
}

export function atualizar(tipo: 'email' | 'agenda') {
  if (emAndamento[tipo]) return emAndamento[tipo]!;
  const p = (async () => {
    try {
      const r = await perguntar(tipo);
      if (tipo === 'email') {
        const emails: Email[] = (r.emails || []).filter((e: any) => e && e.assunto != null)
          .map((e: any) => ({ conta: e.conta === 'gmail' ? 'gmail' : 'outlook', de: String(e.de || ''), assunto: String(e.assunto || '(sem assunto)'), data: String(e.data || ''), lido: !!e.lido, link: linkEmail(e) }))
          .sort((a: Email, b: Email) => b.data.localeCompare(a.data));
        const c: CacheEmail = { atualizado: agoraIso(), emails, falhas: r.falhas || [] };
        gravarJson(ARQ.email, c); return c;
      }
      const eventos: Evento[] = (r.eventos || []).filter((e: any) => e && e.titulo)
        .map((e: any) => ({ conta: e.conta === 'google' ? 'google' : 'outlook', titulo: String(e.titulo), inicio: String(e.inicio || ''), fim: String(e.fim || ''), diaInteiro: !!e.diaInteiro, local: String(e.local || ''), link: String(e.link || '') }))
        .sort((a: Evento, b: Evento) => a.inicio.localeCompare(b.inicio));
      const c: CacheAgenda = { atualizado: agoraIso(), dia: hojeSP(), eventos, falhas: r.falhas || [] };
      gravarJson(ARQ.agenda, c); return c;
    } finally { emAndamento[tipo] = null; }
  })();
  emAndamento[tipo] = p;
  return p;
}
