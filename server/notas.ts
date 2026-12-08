// As anotações: notas/<Tópico>/<arquivo>.md. A primeira linha "# Título" é o título.
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { NOTAS, lerJson, gravarJson, commitNotas } from './base';

const META = join(NOTAS, '.topicos.json');
const LIXEIRA = join(NOTAS, '.lixeira');
const ICONES: Record<string, string> = { Trabalho: 'briefcase', Estudos: 'cap', Projetos: 'folder', Pessoal: 'person', Ideias: 'bulb', Conversas: 'chat' };
const PADRAO = ['Trabalho', 'Estudos', 'Ideias', 'Projetos', 'Pessoal'];

export type Nota = { id: string; topico: string; titulo: string; md: string; data: number };
type Meta = { ordem: string[]; icones: Record<string, string> };

export const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'nota';

/** um caminho dentro de notas/, nunca fora nem em pastas ocultas */
export function seguro(rel: string) {
  const abs = resolve(NOTAS, rel);
  if (!abs.startsWith(NOTAS + sep)) throw new Error('caminho fora de notas/');
  if (rel.split(/[\\/]/).some((p) => p.startsWith('.'))) throw new Error('caminho inválido');
  return abs;
}

function pastas() {
  return readdirSync(NOTAS, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
}

export function topicos() {
  const meta = lerJson<Meta>(META, { ordem: PADRAO, icones: {} });
  const existentes = pastas();
  const ordem = [...meta.ordem.filter((t) => existentes.includes(t)), ...existentes.filter((t) => !meta.ordem.includes(t)).sort()];
  return ordem.map((nome) => ({ id: nome, nome, icone: meta.icones[nome] || ICONES[nome] || 'tag' }));
}

function ler(topico: string, arquivo: string): Nota {
  const abs = join(NOTAS, topico, arquivo);
  const texto = readFileSync(abs, 'utf8');
  const m = texto.match(/^#\s+(.+)\r?\n?/);
  const titulo = m ? m[1].trim() : arquivo.replace(/\.md$/, '');
  const md = (m ? texto.slice(m[0].length) : texto).replace(/^\s*\n/, '');
  return { id: `${topico}/${arquivo}`, topico, titulo, md, data: statSync(abs).mtimeMs };
}

export function listar() {
  const tps = topicos();
  const notas: Nota[] = [];
  for (const t of tps) {
    for (const f of readdirSync(join(NOTAS, t.id))) if (f.endsWith('.md') && !f.startsWith('.')) notas.push(ler(t.id, f));
  }
  return { topicos: tps, notas };
}

function nomeLivre(topico: string, titulo: string, atual?: string) {
  const base = slug(titulo);
  let nome = `${base}.md`, i = 2;
  while (existsSync(join(NOTAS, topico, nome)) && nome !== atual) nome = `${base}-${i++}.md`;
  return nome;
}

const conteudo = (titulo: string, md: string) => `# ${titulo.trim() || 'Sem título'}\n\n${md.trim()}\n`;

export function criar(topico: string, titulo: string, md = '') {
  const dir = seguro(topico);
  if (!existsSync(dir)) throw new Error('tópico não existe');
  const arquivo = nomeLivre(topico, titulo);
  writeFileSync(join(dir, arquivo), conteudo(titulo, md));
  commitNotas(`nova: ${topico}/${titulo}`);
  return ler(topico, arquivo);
}

/** salva; se o título mudou, o arquivo muda de nome junto (o id devolvido é o novo) */
export function salvar(id: string, titulo: string, md: string) {
  const abs = seguro(id);
  if (!existsSync(abs)) throw new Error('anotação não existe');
  const [topico, arquivo] = id.split('/');
  let alvo = arquivo;
  const atual = ler(topico, arquivo);
  if (atual.titulo !== titulo.trim() && slug(titulo) !== arquivo.replace(/(-\d+)?\.md$/, '')) {
    alvo = nomeLivre(topico, titulo, arquivo);
    renameSync(abs, join(NOTAS, topico, alvo));
  }
  writeFileSync(join(NOTAS, topico, alvo), conteudo(titulo, md));
  commitNotas(`editou: ${topico}/${titulo}`);
  return ler(topico, alvo);
}

/** nunca apaga de verdade: move para notas/.lixeira/ */
export function apagar(id: string) {
  const abs = seguro(id);
  if (!existsSync(abs)) throw new Error('anotação não existe');
  const [topico, arquivo] = id.split('/');
  mkdirSync(join(LIXEIRA, topico), { recursive: true });
  let destino = join(LIXEIRA, topico, arquivo);
  if (existsSync(destino)) destino = join(LIXEIRA, topico, `${Date.now()}-${arquivo}`);
  renameSync(abs, destino);
  commitNotas(`lixeira: ${id}`);
}

export function criarTopico(nome: string) {
  const limpo = nome.replace(/[\\/:*?"<>|]/g, '').replace(/^\.+/, '').trim().slice(0, 18);
  if (!limpo) throw new Error('nome vazio');
  const dir = seguro(limpo);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.gitkeep'), '');
  const meta = lerJson<Meta>(META, { ordem: PADRAO, icones: {} });
  if (!meta.ordem.includes(limpo)) meta.ordem.push(limpo);
  gravarJson(META, meta);
  commitNotas(`tópico: ${limpo}`);
  return topicos().find((t) => t.id === limpo)!;
}

/** garante os tópicos iniciais */
export function prepararNotas() {
  for (const t of PADRAO) {
    mkdirSync(join(NOTAS, t), { recursive: true });
    const k = join(NOTAS, t, '.gitkeep');
    if (!existsSync(k)) writeFileSync(k, '');
  }
  if (!existsSync(META)) gravarJson(META, { ordem: PADRAO, icones: {} });
}
