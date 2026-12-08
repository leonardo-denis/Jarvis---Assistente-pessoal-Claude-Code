// Curadoria de notícias por RSS. Só atualiza quando o Leonardo clica (não gasta crédito: é só baixar os feeds).
import { XMLParser } from 'fast-xml-parser';
import { join } from 'node:path';
import { RAIZ, DADOS, lerJson, gravarJson, agoraIso } from './base';

type Fonte = { nome: string; url: string };
type Fontes = { por_tema: number; temas: Record<string, Fonte[]> };
export type Noticia = { titulo: string; url: string; fonte: string; data: string; resumo: string };
export type Cache = { atualizado: string | null; temas: Record<string, Noticia[]>; falhas: string[] };

const CACHE = join(DADOS, 'noticias.json');
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#t', cdataPropName: '#cdata', processEntities: false });

const texto = (v: any): string => {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return texto(v[0]);
  return texto(v['#cdata'] ?? v['#t'] ?? '');
};
const ENT: Record<string, string> = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»' };
const decodificar = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
/** o feed pode mandar HTML codificado (&lt;p&gt;): decodifica, tira as tags, decodifica o que sobrou */
const limpar = (s: string) => decodificar(decodificar(s).replace(/<[^>]*>/g, ' ')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

function linkDe(item: any): string {
  const l = item.link;
  if (typeof l === 'string') return l.trim();
  const arr = Array.isArray(l) ? l : [l];
  const alt = arr.find((x: any) => x && (x['@rel'] === 'alternate' || !x['@rel'])) || arr[0];
  return (alt?.['@href'] || texto(alt) || texto(item.guid) || '').trim();
}

async function lerFeed(f: Fonte): Promise<Noticia[]> {
  const r = await fetch(f.url, { headers: { 'User-Agent': 'JarvisRSS/1.0 (leitor pessoal)' }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`${r.status}`);
  const xml = parser.parse(await r.text());
  const itens: any[] = [].concat(xml?.rss?.channel?.item ?? xml?.feed?.entry ?? xml?.['rdf:RDF']?.item ?? []);
  return itens.slice(0, 30).map((it) => {
    const data = texto(it.pubDate ?? it.published ?? it.updated ?? it['dc:date']);
    const t = Date.parse(data);
    return {
      titulo: limpar(texto(it.title)),
      url: linkDe(it),
      fonte: f.nome,
      data: isNaN(t) ? '' : new Date(t).toISOString(),
      resumo: limpar(texto(it.description ?? it.summary ?? it.content)).slice(0, 220),
    };
  }).filter((n) => n.titulo && /^https?:\/\//.test(n.url));
}

export const lerCache = () => lerJson<Cache>(CACHE, { atualizado: null, temas: {}, falhas: [] });

export async function atualizar(): Promise<Cache> {
  const fontes = lerJson<Fontes>(join(RAIZ, 'fontes.json'), { por_tema: 8, temas: {} });
  const falhas: string[] = [];
  const temas: Record<string, Noticia[]> = {};
  const limite = Date.now() - 7 * 864e5; // só o que é da última semana
  await Promise.all(Object.entries(fontes.temas).map(async ([tema, lista]) => {
    const res = await Promise.all(lista.map((f) => lerFeed(f).catch((e) => { falhas.push(`${f.nome} (${e.message})`); return [] as Noticia[]; })));
    // intercala as fontes (a mais recente de cada uma primeiro) para não deixar um site dominar o tema
    const porFonte = res.map((l) => l.filter((n) => !n.data || Date.parse(n.data) > limite)
      .sort((a, b) => (b.data || '').localeCompare(a.data || '')));
    const vistos = new Set<string>(), saida: Noticia[] = [];
    for (let i = 0; saida.length < fontes.por_tema && porFonte.some((l) => l[i]); i++) {
      const rodada = porFonte.map((l) => l[i]).filter(Boolean).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
      for (const n of rodada) {
        const k = n.titulo.toLowerCase().slice(0, 50);
        if (!vistos.has(k) && saida.length < fontes.por_tema) { vistos.add(k); saida.push(n); }
      }
    }
    temas[tema] = saida;
  }));
  const ordenado: Record<string, Noticia[]> = {};
  for (const t of Object.keys(fontes.temas)) ordenado[t] = temas[t] || [];
  const cache: Cache = { atualizado: agoraIso(), temas: ordenado, falhas };
  gravarJson(CACHE, cache);
  return cache;
}
