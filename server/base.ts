// Caminhos, leitura/gravação de JSON e o histórico de versões (git) das notas.
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

export const RAIZ = resolve(import.meta.dir, '..');
export const WEB = join(RAIZ, 'web');
export const NOTAS = join(RAIZ, 'notas');
export const DADOS = join(RAIZ, 'dados');
export const PORTA = 8740;

mkdirSync(join(DADOS, 'conversas'), { recursive: true });
mkdirSync(NOTAS, { recursive: true });

export function lerJson<T>(arquivo: string, padrao: T): T {
  try { return JSON.parse(readFileSync(arquivo, 'utf8')) as T; } catch { return padrao; }
}

/** grava de forma atômica: escreve num temporário e renomeia */
export function gravarJson(arquivo: string, valor: unknown) {
  mkdirSync(dirname(arquivo), { recursive: true });
  const tmp = arquivo + '.tmp';
  writeFileSync(tmp, JSON.stringify(valor, null, 2));
  renameSync(tmp, arquivo);
}

export const agoraIso = () => new Date().toISOString();

/* ---------- git das notas: uma "foto" a cada gravação (agrupadas em 4 s) ---------- */
async function git(...args: string[]) {
  const p = Bun.spawn(['git', ...args], { cwd: NOTAS, stdout: 'pipe', stderr: 'pipe' });
  const saida = await new Response(p.stdout).text();
  await p.exited;
  return { ok: p.exitCode === 0, saida };
}

export async function prepararGit() {
  if (!existsSync(join(NOTAS, '.git'))) {
    await git('init', '-q');
    await git('config', 'user.name', 'Jarvis');
    await git('config', 'user.email', 'jarvis@localhost');
  }
  commitNotas('início');
}

let tCommit: ReturnType<typeof setTimeout> | null = null;
let motivos = new Set<string>();
export function commitNotas(motivo: string) {
  motivos.add(motivo);
  if (tCommit) clearTimeout(tCommit);
  tCommit = setTimeout(async () => {
    const msg = [...motivos].slice(0, 5).join('; ');
    motivos = new Set();
    await git('add', '-A');
    const st = await git('status', '--porcelain');
    if (st.saida.trim()) await git('commit', '-q', '-m', msg || 'anotações');
  }, 4000);
}
