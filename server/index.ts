// Servidor do Jarvis: a página, as anotações, as notícias, o e-mail/agenda e o chat com o Claude Code.
// Só escuta em 127.0.0.1 (uso pessoal, sem login).
import { join, normalize, sep } from 'node:path';
import { existsSync } from 'node:fs';
import { RAIZ, WEB, NOTAS, PORTA, lerJson, gravarJson } from './base';
import { prepararGit } from './base';
import * as Notas from './notas';
import * as Noticias from './noticias';
import * as Caixa from './caixa';
import * as Painel from './painel';
import { MODELOS, conversa, listarConversas, falasDe, responderAprovacao, pararConversa, encerrarTudo, type Modelo, type Evento } from './cerebro';

Notas.prepararNotas();
await prepararGit();

const json = (v: unknown, status = 200) => Response.json(v, { status });
const erro = (e: any, status = 400) => json({ erro: String(e?.message || e) }, status);
const corpo = async (req: Request) => { try { return await req.json(); } catch { return {}; } };

async function abrirNoFinder(alvo: string) {
  const caminho = alvo ? Notas.seguro(alvo) : RAIZ;
  if (!existsSync(caminho)) throw new Error('pasta não existe');
  Bun.spawn(['open', caminho]);
}

/* chat: a resposta vem em streaming (SSE) */
function chat(texto: string, id: string | null, modelo: Modelo) {
  const c = conversa(id, texto, modelo);
  const enc = new TextEncoder();
  let ctrl!: ReadableStreamDefaultController;
  let aberto = true;
  const enviar = (e: Evento) => { if (aberto) try { ctrl.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { aberto = false; } };
  const stream = new ReadableStream({
    start(k) {
      ctrl = k;
      enviar({ tipo: 'conversa', id: c.r.id, titulo: c.r.titulo });
      c.enviar(texto, modelo, enviar)
        .catch((e) => enviar({ tipo: 'erro', mensagem: String(e?.message || e) }))
        .finally(() => { aberto = false; try { k.close(); } catch {} });
    },
    cancel() { aberto = false; },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' } });
}

async function api(req: Request, url: URL): Promise<Response> {
  const p = url.pathname, m = req.method;
  try {
    /* anotações */
    if (p === '/api/notas' && m === 'GET') return json(Notas.listar());
    if (p === '/api/notas' && m === 'POST') { const b = await corpo(req); return json(Notas.criar(b.topico, b.titulo || 'Nova anotação', b.md || '')); }
    if (p === '/api/notas' && m === 'PUT') { const b = await corpo(req); return json(Notas.salvar(b.id, b.titulo, b.md ?? '')); }
    if (p === '/api/notas' && m === 'DELETE') { const b = await corpo(req); Notas.apagar(b.id); return json({ ok: true }); }
    if (p === '/api/topicos' && m === 'POST') { const b = await corpo(req); return json(Notas.criarTopico(b.nome || '')); }
    if (p === '/api/abrir' && m === 'POST') { const b = await corpo(req); await abrirNoFinder(b.alvo || ''); return json({ ok: true }); }

    /* links rápidos */
    if (p === '/api/links' && m === 'GET') return json(lerJson(join(RAIZ, 'links.json'), []));
    if (p === '/api/links' && m === 'PUT') {
      const b = await corpo(req);
      const lista = (Array.isArray(b) ? b : []).filter((l: any) => l?.nome && /^https?:\/\//.test(l?.url))
        .map((l: any) => ({ nome: String(l.nome).slice(0, 20), url: String(l.url), ...(l.icone ? { icone: String(l.icone) } : {}) }));
      gravarJson(join(RAIZ, 'links.json'), lista); return json(lista);
    }

    /* notícias */
    if (p === '/api/noticias' && m === 'GET') return json(Noticias.lerCache());
    if (p === '/api/noticias/atualizar' && m === 'POST') return json(await Noticias.atualizar());

    /* e-mail e agenda */
    if (p === '/api/email' && m === 'GET') return json(Caixa.lerEmail());
    if (p === '/api/agenda' && m === 'GET') return json(Caixa.lerAgenda());
    if (p === '/api/email/atualizar' && m === 'POST') return json(await Caixa.atualizar('email'));
    if (p === '/api/agenda/atualizar' && m === 'POST') return json(await Caixa.atualizar('agenda'));

    /* configurações e uso do plano */
    if (p === '/api/config' && m === 'GET') return json(Painel.verConfig());
    if (p === '/api/config' && m === 'PUT') return json(Painel.mudarConfig(await corpo(req)));
    if (p === '/api/config/inicio' && m === 'POST') { const b = await corpo(req); return json(await Painel.inicio(!!b.ligar)); }
    if (p === '/api/reiniciar' && m === 'POST') { Painel.reiniciar(); return json({ ok: true }); }
    if (p === '/api/log' && m === 'POST') { Painel.abrirLog(); return json({ ok: true }); }
    if (p === '/api/uso' && m === 'GET') return json(await Painel.uso(url.searchParams.has('forcar')));

    /* chat */
    if (p === '/api/modelos') return json(MODELOS);
    if (p === '/api/conversas' && m === 'GET') return json(listarConversas());
    if (p.startsWith('/api/conversas/') && m === 'GET') return json(falasDe(p.split('/').pop()!));
    if (p === '/api/chat' && m === 'POST') {
      const b = await corpo(req);
      const texto = String(b.texto || '').trim(); if (!texto) return erro('mensagem vazia');
      const modelo = (MODELOS as readonly string[]).includes(b.modelo) ? b.modelo : 'sonnet';
      return chat(texto, b.conversa || null, modelo);
    }
    if (p === '/api/aprovar' && m === 'POST') { const b = await corpo(req); return json({ ok: responderAprovacao(b.id, !!b.ok) }); }
    if (p === '/api/parar' && m === 'POST') { const b = await corpo(req); pararConversa(b.conversa); return json({ ok: true }); }

    return erro('não encontrado', 404);
  } catch (e) { return erro(e); }
}

function estatico(url: URL) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (p === '/noticias') p = '/noticias.html';
  const abs = normalize(join(WEB, p));
  if (!abs.startsWith(WEB + sep)) return new Response('não', { status: 403 });
  const f = Bun.file(abs);
  return f.exists().then((ok) => ok ? new Response(f, { headers: { 'Cache-Control': 'no-cache' } }) : new Response('não encontrado', { status: 404 }));
}

const servidor = Bun.serve({
  port: PORTA,
  hostname: '127.0.0.1',
  idleTimeout: 0, // o streaming do chat pode demorar
  fetch(req) {
    const url = new URL(req.url);
    // só aceita chamadas da própria página (protege de outros sites abertos no navegador)
    const origem = req.headers.get('origin');
    if (url.pathname.startsWith('/api/') && req.method !== 'GET' && origem && !/^http:\/\/(127\.0\.0\.1|localhost):8740$/.test(origem)) {
      return new Response('origem não permitida', { status: 403 });
    }
    return url.pathname.startsWith('/api/') ? api(req, url) : estatico(url);
  },
});

console.log(`Jarvis no ar: http://localhost:${servidor.port}  (notas em ${NOTAS})`);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { encerrarTudo(); process.exit(0); });
