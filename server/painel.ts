// Configurações (modelo padrão, fontes, início automático) e Uso do plano (conta, limites, gasto do Jarvis).
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { RAIZ, DADOS, lerJson, gravarJson, agoraIso } from './base';
import { opcoesBase } from './cerebro';

const ROTULO = 'local.jarvis.servidor';
const PLIST = join(homedir(), 'Library/LaunchAgents', `${ROTULO}.plist`);
const CONFIG = join(DADOS, 'config.json');
const GASTOS = join(DADOS, 'gastos.json');
const FONTES = join(RAIZ, 'fontes.json');

/* ---------- configurações ---------- */
type Config = { modeloPadrao: 'opus' | 'sonnet' | 'haiku' };
export const lerConfig = () => lerJson<Config>(CONFIG, { modeloPadrao: 'sonnet' });
export const inicioAutomatico = () => existsSync(PLIST);
export const sobLaunchd = () => !!process.env.XPC_SERVICE_NAME?.includes(ROTULO);

export function verConfig() {
  const f = lerJson<any>(FONTES, { por_tema: 8, temas: {} });
  return { ...lerConfig(), inicioAutomatico: inicioAutomatico(), sobLaunchd: sobLaunchd(), porTema: f.por_tema, temas: f.temas };
}

export function mudarConfig(b: any) {
  const c = lerConfig();
  if (['opus', 'sonnet', 'haiku'].includes(b.modeloPadrao)) c.modeloPadrao = b.modeloPadrao;
  gravarJson(CONFIG, c);
  if (b.temas && typeof b.temas === 'object') {
    const f = lerJson<any>(FONTES, { por_tema: 8, temas: {} });
    const temas: Record<string, { nome: string; url: string }[]> = {};
    for (const [tema, lista] of Object.entries<any>(b.temas)) {
      const nome = String(tema).trim().slice(0, 40); if (!nome) continue;
      temas[nome] = (Array.isArray(lista) ? lista : []).filter((x: any) => x?.nome && /^https?:\/\//.test(x?.url))
        .map((x: any) => ({ nome: String(x.nome).trim().slice(0, 40), url: String(x.url).trim() }));
    }
    f.temas = temas;
    if (Number.isInteger(b.porTema) && b.porTema >= 3 && b.porTema <= 20) f.por_tema = b.porTema;
    gravarJson(FONTES, f);
  }
  return verConfig();
}

async function rodar(cmd: string[]) {
  const p = Bun.spawn(cmd, { cwd: RAIZ, stdout: 'pipe', stderr: 'pipe' });
  const [o, e] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  await p.exited;
  if (p.exitCode !== 0) throw new Error((e || o).trim() || 'falhou');
  return o.trim();
}

/** liga/desliga o início automático: só mexe no arquivo do launchd, sem derrubar o servidor que está no ar;
 *  vale a partir do próximo login */
export async function inicio(ligar: boolean) {
  if (ligar) { if (!inicioAutomatico()) await rodar(['bash', 'scripts/ligar-no-login.sh', '--so-arquivo']); }
  else if (existsSync(PLIST)) unlinkSync(PLIST);
  return verConfig();
}

/** reinicia pelo launchd (responde antes de cair) */
export function reiniciar() {
  if (!sobLaunchd()) throw new Error('O servidor não está rodando pelo início automático; reinicie pelo terminal.');
  setTimeout(() => Bun.spawn(['launchctl', 'kickstart', '-k', `gui/${process.getuid!()}/${ROTULO}`]), 300);
}

export const abrirLog = () => Bun.spawn(['open', '-a', 'Console', join(DADOS, 'servidor.log')]);

/* ---------- gasto do próprio Jarvis (equivalente estimado em US$, informado pelo Claude Code) ---------- */
type Gastos = { dias: Record<string, Record<string, { custo: number; vezes: number }>> };
const diaSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

export function registrarGasto(tipo: 'chat' | 'email' | 'agenda', custo: number | undefined) {
  if (!custo || !isFinite(custo) || custo < 0) return;
  const g = lerJson<Gastos>(GASTOS, { dias: {} });
  const d = (g.dias[diaSP()] ??= {});
  const t = (d[tipo] ??= { custo: 0, vezes: 0 });
  t.custo += custo; t.vezes += 1;
  // guarda só os últimos 60 dias
  const dias = Object.keys(g.dias).sort();
  for (const k of dias.slice(0, Math.max(0, dias.length - 60))) delete g.dias[k];
  gravarJson(GASTOS, g);
}

function resumoGastos() {
  const g = lerJson<Gastos>(GASTOS, { dias: {} });
  const hoje = diaSP();
  const somar = (filtro: (dia: string) => boolean) => {
    const porTipo: Record<string, { custo: number; vezes: number }> = {};
    for (const [dia, tipos] of Object.entries(g.dias)) if (filtro(dia)) for (const [t, v] of Object.entries(tipos)) {
      const x = (porTipo[t] ??= { custo: 0, vezes: 0 }); x.custo += v.custo; x.vezes += v.vezes;
    }
    return { total: Object.values(porTipo).reduce((s, v) => s + v.custo, 0), porTipo };
  };
  const seteAtras = new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  return { hoje: somar((d) => d === hoje), semana: somar((d) => d >= seteAtras) };
}

/* ---------- uso do plano: abre uma sessão sem mandar mensagem (não gasta crédito) ---------- */
let cacheUso: { quando: number; dados: any } | null = null;

export async function uso(forcar = false) {
  if (!forcar && cacheUso && Date.now() - cacheUso.quando < 60_000) return { ...cacheUso.dados, jarvis: resumoGastos() };
  let solta!: () => void;
  const fim = new Promise<void>((r) => (solta = r));
  async function* nada(): AsyncGenerator<SDKUserMessage> { await fim; }
  const q = query({ prompt: nada(), options: { ...opcoesBase(), settingSources: [] } });
  const lendo = (async () => { try { for await (const _ of q as AsyncIterable<any>) { /* nada */ } } catch { /* fechou */ } })();
  try {
    const conta: any = await Promise.race([q.accountInfo(), Bun.sleep(20000).then(() => { throw new Error('a conta não respondeu'); })]);
    let limites: any = null, plano: string | null = conta?.subscriptionType ?? null, erroLimites: string | null = null;
    try {
      const u: any = await (q as any).usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
      plano = u?.subscription_type ?? plano;
      if (u?.rate_limits_available && u.rate_limits) {
        const r = u.rate_limits;
        const janela = (nome: string, x: any) => x && x.utilization != null ? { nome, uso: x.utilization_precise ?? x.utilization, reinicia: x.resets_at } : null;
        limites = [
          janela('Sessão (5 horas)', r.five_hour),
          janela('Semana (todos os modelos)', r.seven_day),
          janela('Semana · Opus', r.seven_day_opus),
          janela('Semana · Sonnet', r.seven_day_sonnet),
          ...(r.model_scoped || []).map((m: any) => janela(`Semana · ${m.display_name}`, m)),
        ].filter(Boolean);
        if (r.extra_usage?.is_enabled) limites.push({ nome: 'Uso extra (créditos do mês)', uso: r.extra_usage.monthly_limit ? (100 * (r.extra_usage.used_credits || 0)) / r.extra_usage.monthly_limit : null, reinicia: null });
      } else erroLimites = 'O plano não informou os limites agora.';
    } catch (e: any) { erroLimites = 'Os limites do plano não estão disponíveis nesta versão do Claude Code.'; }
    const dados = {
      atualizado: agoraIso(),
      conta: { email: conta?.email ?? null, plano, origem: conta?.apiKeySource && conta.apiKeySource !== 'none' ? 'chave de API' : 'login do plano' },
      limites, erroLimites,
    };
    cacheUso = { quando: Date.now(), dados };
    return { ...dados, jarvis: resumoGastos() };
  } finally {
    solta(); q.close?.(); await Promise.race([lendo, Bun.sleep(2000)]);
  }
}
