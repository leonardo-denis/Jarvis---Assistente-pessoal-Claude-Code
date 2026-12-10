/* Jarvis — a página viva. Tudo o que é dado vem do servidor (localhost:8740); o navegador só guarda preferências. */

/* =====================================================================
   CONFIGURAÇÃO — para onde os botões ↗ levam
   ===================================================================== */
const CONFIG = {
  email: { todos: 'https://outlook.live.com/mail/0/', outlook: 'https://outlook.live.com/mail/0/', gmail: 'https://mail.google.com/mail/u/0/#inbox' },
  agenda: { todos: 'https://outlook.live.com/calendar/0/', outlook: 'https://outlook.live.com/calendar/0/', google: 'https://calendar.google.com/calendar/u/0/r/day' },
};

/* ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const urlOk = (u) => (/^https?:\/\//i.test(u) ? u : 'https://' + u.trim());
const pref = (k, padrao) => { try { return JSON.parse(localStorage.getItem('jarvis.' + k)) ?? padrao; } catch { return padrao; } };
const guardarPref = (k, v) => { try { localStorage.setItem('jarvis.' + k, JSON.stringify(v)); } catch { /* modo privado */ } };
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const hhmm = (d = new Date()) => d.toTimeString().slice(0, 5);
const diaCurto = (ts) => { const d = new Date(ts); return `${String(d.getDate()).padStart(2, '0')} ${MESES[d.getMonth()]}`; };
const mesmoDia = (a, b = new Date()) => a.toDateString() === b.toDateString();
const quando = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : mesmoDia(d) ? hhmm(d) : diaCurto(d); };
const atualizadoEm = (iso) => (iso ? `atualizado ${mesmoDia(new Date(iso)) ? 'às ' + hhmm(new Date(iso)) : 'em ' + diaCurto(iso)}` : 'nunca atualizado');

async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const r = await fetch('/api/' + caminho, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `erro ${r.status}`);
  return j;
}
function aviso(texto) {
  $('.toast')?.remove();
  stage.insertAdjacentHTML('beforeend', `<div class="toast">${esc(texto)}</div>`);
  setTimeout(() => $('.toast')?.remove(), 3500);
}

/* ---------- o palco escala com a janela ---------- */
const stage = $('#stage');
let escala = 1;
function ajustar() {
  escala = Math.min(innerWidth / 1536, innerHeight / 864);
  stage.style.transform = `translate(-50%, -50%) scale(${escala})`;
}
addEventListener('resize', ajustar); ajustar();

/* ---------- estrelas do fundo (sempre as mesmas) ---------- */
(function estrelas() {
  const c = $('#stars'), g = c.getContext('2d');
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 320; i++) {
    const x = rnd() * 1536, y = rnd() * 864, r = rnd() < .93 ? rnd() * .9 + .2 : rnd() * 1.2 + .9, a = rnd() * .55 + .1;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = `rgba(190,225,255,${a})`;
    if (r > 1) { g.shadowColor = 'rgba(127,216,255,.9)'; g.shadowBlur = 6; } else g.shadowBlur = 0;
    g.fill();
  }
})();

/* ---------- cabeçalho: saudação e data reais ---------- */
function relogio() {
  const d = new Date(), h = d.getHours();
  $('#saudacao').textContent = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  $('#data-topo').textContent = `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
  const longa = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#data-longa').textContent = longa.charAt(0).toUpperCase() + longa.slice(1);
  marcarAgenda();
}
$('#abrir-pasta').addEventListener('click', () => api('abrir', { metodo: 'POST', corpo: { alvo: '' } }).catch((e) => aviso(e.message)));

/* ---------- seletor de conta (cards de e-mail e agenda) ---------- */
function seletor(id, chave, aoMudar) {
  const box = $(id);
  const marcar = () => $$('button', box).forEach((b) => b.classList.toggle('sel', b.dataset.c === pref(chave, 'todos')));
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    guardarPref(chave, b.dataset.c); marcar(); aoMudar();
  });
  marcar();
}
async function girar(botao, tarefa) {
  if (botao.classList.contains('girando')) return;
  botao.classList.add('girando');
  try { await tarefa(); } catch (e) { aviso('Não deu para atualizar: ' + e.message); } finally { botao.classList.remove('girando'); }
}

/* =====================================================================
   E-MAIL (Outlook + Gmail, pelo Jarvis; só atualiza no botão)
   ===================================================================== */
let EMAIL = { atualizado: null, emails: [], falhas: [] };
function pintarEmails() {
  const conta = pref('conta.email', 'todos');
  $('#abrir-email').href = CONFIG.email[conta];
  const lista = EMAIL.emails.filter((e) => conta === 'todos' || e.conta === conta).slice(0, 15);
  const ul = $('#lista-email');
  const falhas = EMAIL.falhas.filter((f) => conta === 'todos' || String(f.conta).toLowerCase().includes(conta === 'gmail' ? 'gmail' : 'outlook'));
  ul.innerHTML = lista.map((e) => `
    <li><div class="email ${e.lido ? 'lido' : ''}" data-link="${esc(e.link)}" title="${esc(e.de)} — ${esc(e.assunto)}${e.link ? ' (abrir)' : ''}">
      <span class="marca-ico ${e.conta}">${e.conta === 'gmail' ? ICO.google : 'O'}</span>
      <div><b>${esc(e.de)}</b><span>${esc(e.assunto)}</span></div>
      <time>${quando(e.data)}</time><i></i></div></li>`).join('') +
    falhas.map((f) => `<li class="falha-card">${esc(f.conta)}: ${esc(f.mensagem)}</li>`).join('') ||
    `<li class="vazio-card">${EMAIL.atualizado ? 'Nenhum e-mail aqui.' : 'Clique em <button data-acao="email">atualizar</button> para trazer seus e-mails.'}</li>`;
  const n = lista.filter((e) => !e.lido).length;
  $('#nao-lidos').hidden = !n; $('#nao-lidos').textContent = n; $('#nao-lidos').title = `${n} não ${n === 1 ? 'lido' : 'lidos'}`;
  $('#email-quando').textContent = atualizadoEm(EMAIL.atualizado);
}
$('#lista-email').addEventListener('click', (ev) => {
  if (ev.target.closest('[data-acao="email"]')) return $('#atualizar-email').click();
  const el = ev.target.closest('.email'); if (!el?.dataset.link) return;
  window.open(el.dataset.link, '_blank', 'noopener');
});
seletor('#sel-email', 'conta.email', pintarEmails);
$('#atualizar-email').addEventListener('click', (ev) => girar(ev.currentTarget, async () => {
  $('#email-quando').textContent = 'buscando… (pode levar 1 min)';
  try { EMAIL = await api('email/atualizar', { metodo: 'POST' }); } finally { pintarEmails(); }
}));

/* =====================================================================
   NOTÍCIAS (RSS; só atualiza no botão)
   ===================================================================== */
let NOTICIAS = { atualizado: null, temas: {}, falhas: [] };
function pintarNoticias() {
  // intercala os temas para o card mostrar um pouco de cada
  const temas = Object.entries(NOTICIAS.temas), lista = [];
  for (let i = 0; lista.length < 15 && temas.some(([, l]) => l[i]); i++) temas.forEach(([tema, l]) => l[i] && lista.push({ ...l[i], tema }));
  $('#lista-noticias').innerHTML = lista.map((n, i) => `
    <li><a class="noticia ${i === 0 ? 'destaque' : ''}" href="${esc(n.url)}" target="_blank" rel="noopener" title="${esc(n.resumo || n.titulo)}">
      <b>${esc(n.fonte)} <span class="tema">· ${esc(n.tema)}</span></b><time>${quando(n.data)}</time><p>${esc(n.titulo)}</p><span class="seta" data-ico="arrow"></span></a></li>`).join('') ||
    `<li class="vazio-card">Clique em <button data-acao="noticias">atualizar</button> para buscar as notícias.</li>`;
  $('#noticias-quando').textContent = atualizadoEm(NOTICIAS.atualizado);
  pintarIcones($('#lista-noticias'));
}
$('#lista-noticias').addEventListener('click', (ev) => { if (ev.target.closest('[data-acao="noticias"]')) $('#atualizar-noticias').click(); });
$('#lista-noticias').addEventListener('pointerenter', () => $('.noticia.destaque')?.classList.remove('destaque'), { once: true });
$('#atualizar-noticias').addEventListener('click', (ev) => girar(ev.currentTarget, async () => {
  NOTICIAS = await api('noticias/atualizar', { metodo: 'POST' }); pintarNoticias();
}));

/* =====================================================================
   AGENDA (Outlook + Google Agenda; só atualiza no botão)
   ===================================================================== */
let AGENDA = { atualizado: null, dia: null, eventos: [], falhas: [] };
const hojeISO = () => new Date().toLocaleDateString('en-CA');
function pintarAgenda() {
  const conta = pref('conta.agenda', 'todos');
  $('#abrir-agenda').href = CONFIG.agenda[conta];
  const deHoje = AGENDA.dia === hojeISO();
  const lista = deHoje ? AGENDA.eventos.filter((e) => conta === 'todos' || e.conta === conta) : [];
  $('#lista-agenda').innerHTML = lista.map((e) => {
    const ini = new Date(e.inicio), fim = new Date(e.fim);
    const hora = e.diaInteiro ? 'dia' : isNaN(ini) ? '' : hhmm(ini);
    const dur = !e.diaInteiro && !isNaN(ini) && !isNaN(fim) ? Math.round((fim - ini) / 6e4) : 0;
    const sub = [e.local, dur ? (dur >= 60 ? `${Math.floor(dur / 60)}h${dur % 60 ? String(dur % 60).padStart(2, '0') : ''}` : `${dur} min`) : ''].filter(Boolean).join(' · ');
    return `<li><div class="evento" data-ini="${e.diaInteiro ? '' : esc(e.inicio)}" data-fim="${esc(e.fim)}" data-link="${esc(e.link)}" title="${esc(e.titulo)}${e.link ? ' (abrir)' : ''}">
      <time>${hora}</time><span class="barra"></span>
      <div><b><span class="conta conta-${e.conta}"></span>${esc(e.titulo)}</b><span>${esc(sub || (e.conta === 'google' ? 'Google Agenda' : 'Outlook'))}</span></div></div></li>`;
  }).join('') + (deHoje ? AGENDA.falhas.map((f) => `<li class="falha-card">${esc(f.conta)}: ${esc(f.mensagem)}</li>`).join('') : '') ||
    `<li class="vazio-card">${deHoje ? 'Nada na agenda hoje.' : 'Clique em <button data-acao="agenda">atualizar</button> para ver a agenda de hoje.'}</li>`;
  $('#agenda-quando').textContent = atualizadoEm(AGENDA.atualizado);
  marcarAgenda();
}
function marcarAgenda() {
  const agora = Date.now(); let achou = false;
  $$('.evento').forEach((el) => {
    el.classList.remove('proximo', 'passou');
    if (!el.dataset.ini) return;
    const fim = Date.parse(el.dataset.fim) || Date.parse(el.dataset.ini);
    if (fim < agora) el.classList.add('passou');
    else if (!achou) { el.classList.add('proximo'); achou = true; }
  });
}
$('#lista-agenda').addEventListener('click', (ev) => {
  if (ev.target.closest('[data-acao="agenda"]')) return $('#atualizar-agenda').click();
  const el = ev.target.closest('.evento'); if (el?.dataset.link) window.open(el.dataset.link, '_blank', 'noopener');
});
seletor('#sel-agenda', 'conta.agenda', pintarAgenda);
$('#atualizar-agenda').addEventListener('click', (ev) => girar(ev.currentTarget, async () => {
  $('#agenda-quando').textContent = 'buscando… (pode levar 1 min)';
  try { AGENDA = await api('agenda/atualizar', { metodo: 'POST' }); } finally { pintarAgenda(); }
}));

/* =====================================================================
   ANOTAÇÕES: arquivos markdown em notas/<Tópico>/, pelo servidor
   ===================================================================== */
let N = { topicos: [], notas: [] };
async function carregarNotas() { N = await api('notas'); }
const contar = (tid) => N.notas.filter((n) => n.topico === tid).length;
const textoDe = (md) => String(md || '').replace(/[#*_`>\[\]]|\(https?:[^)]+\)|- \[[ x]\]/g, '').replace(/\s+/g, ' ').trim();

/* =====================================================================
   CENTRO: tópicos em volta do núcleo, linhas de luz, anel e links
   ===================================================================== */
const NUCLEO = { x: 346, y: 298, r: 132 };
const VAGAS = [[158, 116], [499, 116], [97, 297], [559, 297], [154, 474]];
const VAGA_NOVO = [500, 475];
const PILULA = { w: 176, h: 72 };
const svgNS = 'http://www.w3.org/2000/svg';
const linhas = $('#linhas');
let vagas = []; // [{el, base, pulso, comp}]

function ancora(cx, cy) {
  const dx = NUCLEO.x - cx, dy = NUCLEO.y - cy, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
  const t = Math.min((PILULA.w / 2 - 6) / Math.abs(ux || 1e-6), (PILULA.h / 2) / Math.abs(uy || 1e-6));
  return { a: [cx + ux * t, cy + uy * t], b: [NUCLEO.x - ux * (NUCLEO.r + 4), NUCLEO.y - uy * (NUCLEO.r + 4)] };
}

function pintarCentro() {
  const box = $('#topicos'); box.innerHTML = ''; linhas.innerHTML = ''; vagas = [];
  // os 5 tópicos com mais anotações ficam em volta do núcleo; os outros, no card
  const visiveis = [...N.topicos].sort((a, b) => contar(b.id) - contar(a.id) || N.topicos.indexOf(a) - N.topicos.indexOf(b)).slice(0, 5)
    .sort((a, b) => N.topicos.indexOf(a) - N.topicos.indexOf(b));
  const pontos = visiveis.map((tp, i) => ({ tp, pos: VAGAS[i] }));
  pontos.push({ novo: true, pos: VAGA_NOVO });
  pontos.forEach(({ tp, novo, pos }) => {
    const [cx, cy] = pos;
    const el = document.createElement('button');
    el.className = 'topico glass' + (novo ? ' novo' : '');
    el.style.left = cx + 'px'; el.style.top = cy + 'px';
    if (novo) { el.innerHTML = '<span class="ico" data-ico="plus"></span><b>Novo tópico</b>'; el.title = 'Criar um tópico'; }
    else {
      const n = contar(tp.id);
      el.innerHTML = `<span class="ico" data-ico="${esc(tp.icone)}"></span><div><b>${esc(tp.nome)}</b><span>${n} ${n === 1 ? 'anotação' : 'anotações'}</span></div>`;
      el.title = `Abrir ${tp.nome}`; el.dataset.topico = tp.id;
    }
    box.appendChild(el);
    const { a, b } = ancora(cx, cy);
    const base = document.createElementNS(svgNS, 'line');
    base.setAttribute('x1', b[0]); base.setAttribute('y1', b[1]); base.setAttribute('x2', a[0]); base.setAttribute('y2', a[1]);
    base.setAttribute('class', 'linha-base');
    const pulso = base.cloneNode(); pulso.setAttribute('class', 'linha-pulso');
    const comp = Math.hypot(a[0] - b[0], a[1] - b[1]);
    pulso.style.strokeDasharray = `34 ${comp + 40}`; pulso.style.strokeDashoffset = 34; pulso.style.opacity = 0;
    const ponta = document.createElementNS(svgNS, 'circle');
    ponta.setAttribute('cx', a[0]); ponta.setAttribute('cy', a[1]); ponta.setAttribute('r', 3.2); ponta.setAttribute('class', 'ponta');
    linhas.append(base, pulso, ponta);
    const v = { el, base, pulso, comp };
    vagas.push(v);
    el.addEventListener('pointerenter', () => base.classList.add('quente'));
    el.addEventListener('pointerleave', () => base.classList.remove('quente'));
    el.addEventListener('click', () => {
      pulsar(v);
      if (novo) abrirNotas({ novoTopico: true }); else abrirNotas({ topico: tp.id });
    });
  });
  $('#legenda').textContent = `Anotações · ${N.notas.length}`;
  pintarIcones(box);
}

function pulsar(v, atraso = 0) {
  const dur = 650;
  v.pulso.animate([{ strokeDashoffset: 34, opacity: 1 }, { strokeDashoffset: -v.comp, opacity: 1 }],
    { duration: dur, delay: atraso, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'none' });
  setTimeout(() => {
    v.el.classList.add('aceso');
    setTimeout(() => v.el.classList.remove('aceso'), 1500);
  }, atraso + dur - 60);
}
function sequencia(atraso = 0) {
  window.Nucleo.pulso();
  vagas.forEach((v, i) => pulsar(v, atraso + i * 330));
}

/* o anel inclinado, com uma metade atrás da esfera e a outra na frente */
(function anel() {
  const rx = 168, ry = 34, giro = -17;
  const g = (cls, d) => `<g transform="translate(${NUCLEO.x} ${NUCLEO.y}) rotate(${giro})"><ellipse class="${cls}" rx="${rx}" ry="${ry}"/>${d}</g>`;
  const tras = `<path id="arco-tras" d="M ${-rx} 0 A ${rx} ${ry} 0 0 1 ${rx} 0" class="brilho" fill="none"/>`;
  const frente = `<path id="arco-frente" d="M ${rx} 0 A ${rx} ${ry} 0 0 1 ${-rx} 0" class="brilho" fill="none"/>`;
  $('#anel-tras').innerHTML = g('', tras);
  $('#anel-frente').innerHTML = `<defs><clipPath id="so-frente"><rect x="${-rx - 4}" y="0" width="${rx * 2 + 8}" height="${ry + 6}"/></clipPath></defs>` +
    `<g transform="translate(${NUCLEO.x} ${NUCLEO.y}) rotate(${giro})"><ellipse rx="${rx}" ry="${ry}" clip-path="url(#so-frente)"/>${frente}</g>`;
  const meio = Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
  [['#arco-tras', 0], ['#arco-frente', meio]].forEach(([s, ini]) => {
    const p = $(s); p.style.strokeDasharray = `70 ${meio * 2}`; p.style.opacity = .9;
    p.animate([{ strokeDashoffset: 70 + ini }, { strokeDashoffset: 70 + ini - meio * 2 }], { duration: 9000, iterations: Infinity });
  });
  $('#anel-tras ellipse').style.opacity = .55;
})();

/* ---------- links rápidos (links.json) ---------- */
let LINKS = [];
function pintarLinks() {
  const n = LINKS.length + 1;
  const gap = Math.max(8, Math.min(38, (610 - n * 62) / (n - 1)));
  $('#links').style.gap = gap + 'px';
  $('#links').innerHTML = LINKS.map((l, i) => `
    <div class="link"><a class="bola glass" href="${esc(urlOk(l.url))}" target="_blank" rel="noopener" title="Abrir ${esc(l.nome)}"><span class="ico" data-ico="${esc(l.icone || 'globe')}"></span></a>
      <small>${esc(l.nome)}</small><button class="tirar" data-i="${i}" data-ico="x" title="Tirar este link"></button></div>`).join('') +
    (n <= 9 ? `<div class="link mais"><button class="bola glass" id="add-link" title="Adicionar um link"><span class="ico" data-ico="plus"></span></button><small>&nbsp;</small></div>` : '');
  pintarIcones($('#links'));
}
async function gravarLinks(lista) { LINKS = await api('links', { metodo: 'PUT', corpo: lista }); pintarLinks(); }
$('#links').addEventListener('click', (ev) => {
  const tirar = ev.target.closest('.tirar');
  if (tirar) { const l = LINKS[+tirar.dataset.i]; if (confirm(`Tirar o link “${l.nome}”?`)) gravarLinks(LINKS.filter((_, i) => i !== +tirar.dataset.i)).catch((e) => aviso(e.message)); return; }
  if (ev.target.closest('#add-link')) { const f = $('#form-link'); f.hidden = !f.hidden; if (!f.hidden) f.nome.focus(); }
});
$('#cancelar-link').addEventListener('click', () => { $('#form-link').hidden = true; });
$('#form-link').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target;
  gravarLinks([...LINKS, { nome: f.nome.value.trim(), url: urlOk(f.url.value) }]).then(() => { f.reset(); f.hidden = true; }).catch((e) => aviso(e.message));
});

/* ---------- núcleo: segue o cursor; clique repete a sequência ---------- */
const nucleoEl = $('#nucleo');
addEventListener('pointermove', (ev) => {
  const r = nucleoEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, alcance = 500 * escala;
  window.Nucleo.mirar(Math.max(-1, Math.min(1, (ev.clientX - cx) / alcance)), Math.max(-1, Math.min(1, -(ev.clientY - cy) / alcance)));
  for (const el of document.querySelectorAll('.glass')) {
    const b = el.getBoundingClientRect();
    el.style.setProperty('--mx', (ev.clientX - b.left) / escala + 'px');
    el.style.setProperty('--my', (ev.clientY - b.top) / escala + 'px');
  }
});
nucleoEl.addEventListener('click', () => { sequencia(); $('#campo-chat').focus(); });
$('#legenda').addEventListener('click', () => abrirNotas({}));

/* =====================================================================
   CARD GRANDE DE ANOTAÇÕES
   ===================================================================== */
const fundoNotas = $('#notas');
const E = { topico: null, nota: null, busca: '' };

function abrirNotas({ topico, novoTopico, busca } = {}) {
  if (topico) E.topico = topico;
  if (!E.topico || !N.topicos.some((t) => t.id === E.topico)) E.topico = N.topicos[0]?.id;
  if (busca !== undefined) { E.busca = busca; $('#busca-notas').value = busca; }
  fundoNotas.hidden = false; fundoNotas.classList.remove('saindo');
  pintarNotas();
  if (novoTopico) mostrarFormTopico();
  else if (!E.nota || topico) { const primeira = notasVisiveis()[0]; if (primeira) abrirNota(primeira.id); else fecharEditor(); }
}
async function fecharNotas() {
  if (fundoNotas.hidden) return;
  await salvarAgora();
  fundoNotas.classList.add('saindo');
  setTimeout(() => { fundoNotas.hidden = true; fundoNotas.classList.remove('saindo'); }, 240);
  pintarCentro();
}
$('#fechar-notas').addEventListener('click', fecharNotas);
fundoNotas.addEventListener('pointerdown', (ev) => { if (ev.target === fundoNotas) fecharNotas(); });
addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (fecharPaineis()) return;
  if (!$('#conversas').hidden) $('#conversas').hidden = true;
  else if (stage.classList.contains('chat-grande') && fundoNotas.hidden) expandirChat(false);
  else if (!$('#form-link').hidden) $('#form-link').hidden = true;
  else fecharNotas();
});
$('#abrir-topico').addEventListener('click', () => api('abrir', { metodo: 'POST', corpo: { alvo: E.busca ? '' : E.topico || '' } }).catch((e) => aviso(e.message)));

function notasVisiveis() {
  const q = E.busca.trim().toLowerCase();
  const base = q ? N.notas.filter((n) => (n.titulo + ' ' + n.md).toLowerCase().includes(q)) : N.notas.filter((n) => n.topico === E.topico);
  return base.sort((a, b) => b.data - a.data);
}
function realce(txt) {
  const q = E.busca.trim(); if (!q) return esc(txt);
  const i = txt.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return esc(txt);
  return esc(txt.slice(0, i)) + '<mark>' + esc(txt.slice(i, i + q.length)) + '</mark>' + esc(txt.slice(i + q.length));
}
function pintarNotas() {
  $('#notas-topicos').innerHTML = N.topicos.map((t) => `
    <li><button class="n-topico ${t.id === E.topico && !E.busca ? 'sel' : ''}" data-t="${esc(t.id)}"><span class="ico" data-ico="${esc(t.icone)}"></span><b>${esc(t.nome)}</b><span>${contar(t.id)}</span></button></li>`).join('');
  const lista = notasVisiveis();
  $('#notas-lista').innerHTML = lista.length ? lista.map((n) => `
    <li><button class="n-nota ${n.id === E.nota ? 'sel' : ''}" data-n="${esc(n.id)}"><b>${realce(n.titulo || 'Sem título')}</b><time>${diaCurto(n.data)}</time>
      <span>${realce(textoDe(n.md) || 'Sem texto')}</span>${E.busca ? `<em>${esc(n.topico)}</em>` : ''}</button></li>`).join('')
    : `<li class="vazio-lista">${E.busca ? 'Nada encontrado.' : 'Nenhuma anotação ainda.'}</li>`;
  pintarIcones($('.notas'));
}
$('#notas-topicos').addEventListener('click', async (ev) => {
  const b = ev.target.closest('.n-topico'); if (!b) return;
  await salvarAgora(); E.topico = b.dataset.t; E.busca = ''; $('#busca-notas').value = ''; E.nota = null;
  pintarNotas(); const p = notasVisiveis()[0]; if (p) abrirNota(p.id); else fecharEditor();
});
$('#notas-lista').addEventListener('click', async (ev) => {
  const b = ev.target.closest('.n-nota'); if (!b) return; await salvarAgora(); abrirNota(b.dataset.n);
});
$('#busca-notas').addEventListener('input', (ev) => { E.busca = ev.target.value; pintarNotas(); });

/* novo tópico (uma subpasta nova em notas/) */
function mostrarFormTopico() {
  $('#form-topico').hidden = false; $('#btn-novo-topico').hidden = true; $('#nome-topico').value = ''; $('#nome-topico').focus();
}
function esconderFormTopico() { $('#form-topico').hidden = true; $('#btn-novo-topico').hidden = false; }
$('#btn-novo-topico').addEventListener('click', mostrarFormTopico);
$('#nome-topico').addEventListener('blur', () => setTimeout(esconderFormTopico, 150));
$('#nome-topico').addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); esconderFormTopico(); } });
$('#form-topico').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const nome = $('#nome-topico').value.trim(); if (!nome) return esconderFormTopico();
  try {
    const t = await api('topicos', { metodo: 'POST', corpo: { nome } });
    await carregarNotas();
    E.topico = t.id; E.busca = ''; E.nota = null; esconderFormTopico(); pintarNotas(); fecharEditor(); pintarCentro();
  } catch (e) { aviso(e.message); }
});

/* editor: o que se vê é HTML, o que se grava é markdown */
const ed = { titulo: $('#ed-titulo'), texto: $('#ed-texto'), meta: $('#ed-meta'), status: $('#ed-status') };
let timer = null, sujo = false, gravando = Promise.resolve();
const notaAtual = () => N.notas.find((n) => n.id === E.nota);
function abrirNota(id) {
  E.nota = id; const n = notaAtual(); if (!n) return fecharEditor();
  $('#editor').hidden = false; $('#editor-vazio').hidden = true;
  ed.titulo.value = n.titulo; ed.texto.innerHTML = MD.mdParaHtml(n.md, { editavel: true });
  ed.meta.textContent = `${diaCurto(n.data)} · ${n.topico}`;
  sujo = false; status(); pintarNotas();
}
function fecharEditor() { E.nota = null; $('#editor').hidden = true; $('#editor-vazio').hidden = false; }
function status(salvando) {
  const itens = ed.texto.querySelectorAll('.item').length;
  ed.status.classList.toggle('salvando', !!salvando);
  ed.status.textContent = salvando ? 'Salvando…' : `${itens ? itens + ' itens · ' : ''}Salvamento automático`;
}
function salvarAgora() {
  clearTimeout(timer);
  const n = notaAtual(); if (!n || !sujo) return gravando;
  sujo = false;
  const titulo = ed.titulo.value.trim() || 'Sem título', md = MD.htmlParaMd(ed.texto), idAntigo = n.id;
  gravando = gravando.then(() => api('notas', { metodo: 'PUT', corpo: { id: idAntigo, titulo, md } })).then((nova) => {
    const i = N.notas.findIndex((x) => x.id === idAntigo); if (i >= 0) N.notas[i] = nova;
    if (E.nota === idAntigo) E.nota = nova.id;
    status(); pintarNotas();
  }).catch((e) => { sujo = true; aviso('Não salvou: ' + e.message); status(); });
  return gravando;
}
function mudou() { sujo = true; status(true); clearTimeout(timer); timer = setTimeout(salvarAgora, 800); }
ed.titulo.addEventListener('input', mudou);
ed.texto.addEventListener('input', mudou);
ed.texto.addEventListener('change', (ev) => {
  if (ev.target.type !== 'checkbox') return;
  ev.target.toggleAttribute('checked', ev.target.checked);
  ev.target.closest('.item')?.classList.toggle('feito', ev.target.checked); mudou();
});
/* checklist: Enter abre outra caixa embaixo (levando o texto depois do cursor); Enter numa caixa vazia sai da lista */
function cursorNoInicio(el) { const r = document.createRange(); r.setStart(el, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
ed.texto.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
  const sel = getSelection(); if (!sel.rangeCount) return;
  const item = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest('.item');
  if (!item || !ed.texto.contains(item)) return;
  ev.preventDefault();
  const span = item.querySelector('span') || item.appendChild(document.createElement('span'));
  if (!span.textContent.replace(/​/g, '').trim()) {
    const p = document.createElement('p'); p.appendChild(document.createElement('br'));
    item.replaceWith(p); cursorNoInicio(p); mudou(); return;
  }
  sel.deleteFromDocument();
  const r = sel.getRangeAt(0), resto = document.createRange();
  if (span.contains(r.startContainer)) resto.setStart(r.startContainer, r.startOffset); else resto.setStart(span, span.childNodes.length);
  resto.setEnd(span, span.childNodes.length);
  const depois = resto.extractContents();
  if (!span.textContent) span.textContent = '​';
  const novo = document.createElement('div'); novo.className = 'item';
  novo.innerHTML = '<input type="checkbox"><span></span>';
  const ns = novo.querySelector('span');
  if (depois.textContent.replace(/​/g, '')) ns.appendChild(depois); else ns.textContent = '​';
  item.after(novo); cursorNoInicio(ns); mudou();
});
$('.ed-barra').addEventListener('mousedown', (ev) => ev.preventDefault());
$('.ed-barra').addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return; ed.texto.focus();
  const cmd = b.dataset.cmd;
  if (cmd === 'check') document.execCommand('insertHTML', false, '<div class="item"><input type="checkbox"><span>&#8203;</span></div>');
  else if (cmd === 'createLink') { const u = prompt('Endereço do link:'); if (u) document.execCommand('createLink', false, urlOk(u)); }
  else document.execCommand(cmd);
  mudou();
});
$('#salvar-nota').addEventListener('click', async () => { sujo = true; await salvarAgora(); ed.status.textContent = `Salvo às ${hhmm()}`; });
$('#apagar-nota').addEventListener('click', async () => {
  const n = notaAtual(); if (!n || !confirm(`Mover “${n.titulo}” para a lixeira?`)) return;
  try {
    clearTimeout(timer); sujo = false;
    await api('notas', { metodo: 'DELETE', corpo: { id: n.id } });
    N.notas = N.notas.filter((x) => x.id !== n.id); fecharEditor();
    pintarNotas(); const p = notasVisiveis()[0]; if (p) abrirNota(p.id);
  } catch (e) { aviso(e.message); }
});
$('#nova-nota').addEventListener('click', async () => {
  await salvarAgora();
  try {
    const n = await api('notas', { metodo: 'POST', corpo: { topico: E.topico, titulo: 'Nova anotação' } });
    N.notas.push(n); E.busca = ''; $('#busca-notas').value = '';
    abrirNota(n.id); ed.titulo.focus(); ed.titulo.select();
  } catch (e) { aviso(e.message); }
});

/* busca do cabeçalho: procura nas anotações e apaga as notícias que não batem */
let tBusca;
$('#busca').addEventListener('input', (ev) => {
  const q = ev.target.value.trim().toLowerCase();
  $$('.noticia').forEach((el) => el.classList.toggle('apagada', !!q && !el.textContent.toLowerCase().includes(q)));
  clearTimeout(tBusca);
  if (q.length >= 2) tBusca = setTimeout(() => { abrirNotas({ busca: ev.target.value }); E.nota = null; const p = notasVisiveis()[0]; if (p) abrirNota(p.id); else fecharEditor(); ev.target.focus(); }, 450);
});
$('#busca').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') abrirNotas({ busca: ev.target.value }); });

/* =====================================================================
   CHAT: o Claude Code, uma sessão viva por conversa
   ===================================================================== */
const msgs = $('#mensagens');
const C = { id: pref('conversa', null), ocupado: false };
const seletorModelo = $('#modelo');
let MODELO_PADRAO = 'sonnet';
seletorModelo.value = MODELO_PADRAO;

const rolar = () => { msgs.scrollTop = msgs.scrollHeight; };
function bolhaBot(md, hora, extra = '') {
  msgs.insertAdjacentHTML('beforeend', `<div class="msg ${extra}"><span class="av"></span><div class="bolha">${MD.mdParaHtml(md)}</div></div>${hora ? `<div class="hora">${hora}</div>` : ''}`);
  rolar();
}
function bolhaEu(texto, hora) {
  msgs.insertAdjacentHTML('beforeend', `<div class="msg eu"><div class="bolha">${esc(texto).replace(/\n/g, '<br>')}</div></div><div class="hora eu">${hora}<span class="vistos" data-ico="vistos"></span></div>`);
  pintarIcones(msgs); rolar();
}
function boasVindas() {
  msgs.innerHTML = '';
  bolhaBot(`${$('#saudacao').textContent}, Leonardo! Sou o Jarvis.\n\nPosso consultar suas anotações, seus e-mails e sua agenda, pesquisar na web e guardar ideias. É só pedir.`, hhmm());
}
async function abrirConversa(id) {
  try {
    const falas = await api('conversas/' + id);
    msgs.innerHTML = '';
    if (!falas.length) return boasVindas();
    falas.forEach((f) => (f.quem === 'eu' ? bolhaEu(f.texto, quando(f.hora)) : bolhaBot(f.texto, quando(f.hora))));
  } catch { boasVindas(); }
}
function novaConversa() { if (C.ocupado) return; C.id = null; guardarPref('conversa', null); seletorModelo.value = MODELO_PADRAO; boasVindas(); $('#campo-chat').focus(); }
$('#nova-conversa').addEventListener('click', novaConversa);

/* lista de conversas anteriores */
$('#ver-conversas').addEventListener('click', async () => {
  const box = $('#conversas');
  if (!box.hidden) { box.hidden = true; return; }
  const lista = await api('conversas').catch(() => []);
  $('#lista-conversas').innerHTML = lista.map((c) => `<li><button data-id="${esc(c.id)}" class="${c.id === C.id ? 'sel' : ''}"><b>${esc(c.titulo)}</b><time>${quando(c.atualizada)}</time></button></li>`).join('')
    || '<li class="vazio-lista">Nenhuma conversa ainda.</li>';
  box.hidden = false;
});
$('#lista-conversas').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-id]'); if (!b || C.ocupado) return;
  C.id = b.dataset.id; guardarPref('conversa', C.id); $('#conversas').hidden = true; abrirConversa(C.id);
});
addEventListener('pointerdown', (ev) => { if (!ev.target.closest('#conversas, #ver-conversas')) $('#conversas').hidden = true; });

/* expandir o chat: ele cresce por cima do núcleo; Esc ou o mesmo botão voltam */
function expandirChat(sim = !stage.classList.contains('chat-grande')) {
  stage.classList.toggle('chat-grande', sim);
  const b = $('#expandir-chat');
  b.title = sim ? 'Voltar ao tamanho normal (Esc)' : 'Expandir o chat';
  b.innerHTML = ''; delete b.dataset.pintado; b.dataset.ico = sim ? 'collapse' : 'expand'; pintarIcones(b.parentElement);
  guardarPref('chat.grande', sim);
  setTimeout(rolar, 380);
  $('#campo-chat').focus();
}
$('#expandir-chat').addEventListener('click', () => expandirChat());
if (pref('chat.grande', false)) expandirChat(true);

/* salvar resumo da conversa nas anotações */
$('#salvar-resumo').addEventListener('click', () => {
  if (!C.id) return aviso('Converse um pouco primeiro; depois eu salvo o resumo.');
  enviar('Salve um resumo desta conversa em notas/Conversas/ (título curto, os pontos principais e os próximos passos). Depois me diga em uma linha onde salvou.');
});

/* enviar e receber em streaming */
function ocupado(sim) {
  C.ocupado = sim;
  $('#chat').classList.toggle('pensando', sim);
  $('#status-chat').lastChild.textContent = sim ? 'Pensando…' : 'Online';
  const b = $('.enviar'); b.classList.toggle('parar', sim); b.title = sim ? 'Parar' : 'Enviar';
  b.innerHTML = ''; delete b.dataset.pintado; b.dataset.ico = sim ? 'stop' : 'send'; pintarIcones(b.parentElement);
  if (sim) { window.Nucleo.agitar(); sequencia(); } else window.Nucleo.acalmar();
}

async function enviar(texto) {
  if (C.ocupado) return;
  bolhaEu(texto, hhmm());
  ocupado(true);
  msgs.insertAdjacentHTML('beforeend', `<div class="msg resposta"><span class="av"></span><div class="bolha"><div class="atividades"></div><div class="texto"><div class="digitando"><i></i><i></i><i></i></div></div></div></div>`);
  const el = msgs.lastElementChild, ativ = $('.atividades', el), caixa = $('.texto', el);
  let acumulado = '', fim = false;
  const pintarTexto = (cursor) => { caixa.innerHTML = MD.mdParaHtml(acumulado); if (cursor) caixa.lastElementChild?.classList.add('cursor'); rolar(); };
  const tratar = (e) => {
    if (e.tipo === 'conversa') { C.id = e.id; guardarPref('conversa', e.id); }
    else if (e.tipo === 'texto') { acumulado += e.t; $$('.chip.agora', ativ).forEach((c) => c.classList.remove('agora')); pintarTexto(true); }
    else if (e.tipo === 'atividade') {
      $$('.chip.agora', ativ).forEach((c) => c.classList.remove('agora'));
      ativ.insertAdjacentHTML('beforeend', `<span class="chip agora">${esc(e.rotulo)}</span>`); rolar();
      if (/escrevendo|apagando/.test(e.rotulo)) window.Nucleo.pulso();
    } else if (e.tipo === 'aprovacao') {
      ativ.insertAdjacentHTML('afterend', `<div class="aprovacao" data-id="${esc(e.id)}"><b>${esc(e.titulo)}</b><pre>${esc(e.detalhe)}</pre>
        <div class="acoes"><button class="nao" data-ok="0">Recusar</button><button class="sim" data-ok="1">Aprovar</button></div><span class="veredito"></span></div>`);
      rolar();
    } else if (e.tipo === 'aprovacao-fim') {
      const card = $(`.aprovacao[data-id="${CSS.escape(e.id)}"]`);
      if (card) { card.classList.add('decidida'); $('.veredito', card).textContent = e.ok ? '✓ Aprovado' : '✕ Recusado'; }
    } else if (e.tipo === 'erro') {
      bolhaBot(`Algo deu errado: ${e.mensagem}`, '', 'erro');
    } else if (e.tipo === 'fim') {
      fim = true;
      if (!acumulado && e.texto) acumulado = e.texto;
      $$('.chip.agora', ativ).forEach((c) => c.classList.remove('agora'));
      if (acumulado) pintarTexto(false); else el.remove();
      el.insertAdjacentHTML('afterend', `<div class="hora">${hhmm()}</div>`);
    }
  };
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto, conversa: C.id, modelo: seletorModelo.value }) });
    if (!r.ok || !r.body) throw new Error((await r.json().catch(() => ({}))).erro || `erro ${r.status}`);
    const leitor = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await leitor.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const bloco = buf.slice(0, i); buf = buf.slice(i + 2);
        const linha = bloco.split('\n').find((l) => l.startsWith('data: '));
        if (linha) try { tratar(JSON.parse(linha.slice(6))); } catch { /* bloco incompleto */ }
      }
    }
  } catch (e) {
    bolhaBot(`Não consegui falar com o servidor do Jarvis: ${e.message}`, '', 'erro');
  } finally {
    if (!fim) { if (acumulado) pintarTexto(false); else el.remove(); }
    ocupado(false);
    // o Jarvis pode ter criado ou mudado anotações
    carregarNotas().then(() => { pintarCentro(); if (!fundoNotas.hidden) pintarNotas(); }).catch(() => {});
  }
}

$('#form-chat').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (C.ocupado) { if (C.id) api('parar', { metodo: 'POST', corpo: { conversa: C.id } }); return; }
  const campo = $('#campo-chat'), texto = campo.value.trim(); if (!texto) return;
  campo.value = ''; enviar(texto);
});
msgs.addEventListener('click', (ev) => {
  const b = ev.target.closest('.aprovacao button'); if (!b) return;
  const card = b.closest('.aprovacao');
  card.classList.add('decidida'); $('.veredito', card).textContent = b.dataset.ok === '1' ? 'Aprovando…' : 'Recusando…';
  api('aprovar', { metodo: 'POST', corpo: { id: card.dataset.id, ok: b.dataset.ok === '1' } }).catch((e) => aviso(e.message));
});

/* =====================================================================
   PAINÉIS DO TOPO: configurações e uso do plano
   ===================================================================== */
function fecharPaineis() {
  const abertos = $$('.painel:not([hidden])'); abertos.forEach((p) => (p.hidden = true)); return abertos.length > 0;
}
function alternarPainel(id, aoAbrir) {
  const p = $(id), abrir = p.hidden;
  fecharPaineis();
  if (abrir) { p.hidden = false; pintarIcones(p); aoAbrir(); }
}
addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.painel, #abrir-config, #abrir-uso')) fecharPaineis(); });
$$('.fechar-p').forEach((b) => b.addEventListener('click', fecharPaineis));

/* ---------- configurações ---------- */
let CFG = null;
async function carregarConfig() {
  CFG = await api('config');
  MODELO_PADRAO = CFG.modeloPadrao;
  return CFG;
}
const hostDe = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return u; } };
function pintarConfig() {
  $$('#cfg-modelo button').forEach((b) => b.classList.toggle('sel', b.dataset.m === CFG.modeloPadrao));
  $('#cfg-inicio').checked = CFG.inicioAutomatico;
  $('#cfg-por-tema').value = CFG.porTema;
  $('#cfg-reiniciar').hidden = !CFG.sobLaunchd;
  $('#cfg-temas').innerHTML = Object.entries(CFG.temas).map(([tema, lista]) => `
    <div class="tema-cfg" data-tema="${esc(tema)}">
      <header><b>${esc(tema)}</b><button class="mini-x" data-acao="tirar-tema" data-ico="trash" title="Tirar o tema ${esc(tema)}"></button></header>
      <ul>${lista.map((f, i) => `<li><span title="${esc(f.url)}">${esc(f.nome)} <small>${esc(hostDe(f.url))}</small></span>
        <button class="mini-x" data-acao="tirar-fonte" data-i="${i}" data-ico="x" title="Tirar ${esc(f.nome)}"></button></li>`).join('')}</ul>
      <form class="linha-form"><input name="nome" placeholder="Nome" maxlength="40" required><input name="url" placeholder="Endereço do feed RSS" required><button class="btn-fantasma" title="Adicionar fonte">+</button></form>
    </div>`).join('');
  pintarIcones($('#painel-config'));
}
async function salvarConfig(mudanca) {
  try { CFG = await api('config', { metodo: 'PUT', corpo: mudanca }); MODELO_PADRAO = CFG.modeloPadrao; pintarConfig(); }
  catch (e) { aviso('Não salvou: ' + e.message); }
}
$('#abrir-config').addEventListener('click', () => alternarPainel('#painel-config', () => carregarConfig().then(pintarConfig).catch((e) => aviso(e.message))));
$('#cfg-modelo').addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  salvarConfig({ modeloPadrao: b.dataset.m }).then(() => { if (!C.id) seletorModelo.value = MODELO_PADRAO; });
});
$('#cfg-inicio').addEventListener('change', async (ev) => {
  try {
    CFG = await api('config/inicio', { metodo: 'POST', corpo: { ligar: ev.target.checked } }); pintarConfig();
    aviso(CFG.inicioAutomatico ? 'O Jarvis vai abrir sozinho no próximo login.' : 'O Jarvis não vai mais abrir sozinho no login.');
  } catch (e) { aviso(e.message); ev.target.checked = !ev.target.checked; }
});
$('#cfg-por-tema').addEventListener('change', (ev) => { const n = Math.round(+ev.target.value); if (n >= 3 && n <= 20) salvarConfig({ temas: CFG.temas, porTema: n }); });
$('#cfg-temas').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-acao]'); if (!b) return;
  const tema = b.closest('.tema-cfg').dataset.tema, temas = structuredClone(CFG.temas);
  if (b.dataset.acao === 'tirar-tema') { if (!confirm(`Tirar o tema “${tema}” e as fontes dele?`)) return; delete temas[tema]; }
  else temas[tema].splice(+b.dataset.i, 1);
  salvarConfig({ temas });
});
$('#cfg-temas').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target, tema = f.closest('.tema-cfg').dataset.tema, temas = structuredClone(CFG.temas);
  temas[tema].push({ nome: f.nome.value.trim(), url: urlOk(f.url.value.trim()) });
  salvarConfig({ temas });
});
$('#cfg-novo-tema').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const nome = ev.target.tema.value.trim(); if (!nome || CFG.temas[nome]) return;
  salvarConfig({ temas: { ...CFG.temas, [nome]: [] } }); ev.target.reset();
});
$('#cfg-reiniciar').addEventListener('click', async () => {
  if (!confirm('Reiniciar o servidor do Jarvis? As conversas continuam de onde pararam.')) return;
  try { await api('reiniciar', { metodo: 'POST' }); aviso('Reiniciando…'); setTimeout(() => location.reload(), 3500); } catch (e) { aviso(e.message); }
});
$('#cfg-log').addEventListener('click', () => api('log', { metodo: 'POST' }).catch((e) => aviso(e.message)));
$('#cfg-pasta').addEventListener('click', () => api('abrir', { metodo: 'POST', corpo: { alvo: '' } }).catch((e) => aviso(e.message)));

/* ---------- uso do plano ---------- */
const PLANOS = { pro: 'Pro', max: 'Max', team: 'Team', enterprise: 'Enterprise' };
const dolar = (v) => 'US$ ' + (v || 0).toFixed(v >= 1 ? 2 : 3).replace('.', ',');
function reiniciaEm(iso) {
  if (!iso) return '';
  const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return 'reinicia agora';
  const h = Math.floor(ms / 36e5), m = Math.round((ms % 36e5) / 6e4);
  if (h >= 24) return `reinicia ${new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long' })} às ${hhmm(new Date(iso))}`;
  return `reinicia em ${h ? h + ' h ' : ''}${m} min`;
}
function pintarUso(u) {
  const nomes = { chat: 'Chat', email: 'Atualizar e-mails', agenda: 'Atualizar agenda' };
  const linhasGasto = (bloco) => Object.entries(bloco.porTipo).map(([t, v]) => `<b>${nomes[t] || esc(t)}</b><span>${v.vezes}×</span><span>${dolar(v.custo)}</span>`).join('')
    + `<b class="total">Total</b><span class="total"></span><span class="total">${dolar(bloco.total)}</span>`;
  $('#uso-corpo').innerHTML = `
    <section class="conta-uso">${u.conta.plano ? `<span class="plano">${esc(PLANOS[u.conta.plano] || u.conta.plano)}</span>` : ''}
      <div><b>${esc(u.conta.email || 'Conta do Claude')}</b><small>${u.conta.origem === 'login do plano' ? '✓ usando o login do plano (sem chave de API)' : '⚠ usando chave de API'}</small></div></section>
    <section><h4>Limites do plano</h4>${u.limites?.length ? u.limites.map((l) => {
      const p = Math.max(0, Math.min(100, l.uso ?? 0));
      return `<div class="barra-uso ${p >= 90 ? 'cheio' : p >= 70 ? 'alto' : ''}"><header><b>${esc(l.nome)}</b><span>${l.uso == null ? '—' : p.toFixed(p < 10 ? 1 : 0).replace('.', ',') + '%'}</span></header>
        <div class="trilho"><i style="width:${p}%"></i></div><small>${reiniciaEm(l.reinicia)}</small></div>`;
    }).join('') : `<p class="nota">${esc(u.erroLimites || 'Sem dados de limite agora.')}</p>`}
      <p class="nota">São os mesmos limites do Claude Code e do claude.ai: tudo o que você usa no plano conta aqui.</p></section>
    <section><h4>O que o Jarvis gastou hoje</h4><div class="gasto">${linhasGasto(u.jarvis.hoje)}</div>
      <h4 style="margin-top:16px">Últimos 7 dias</h4><div class="gasto">${linhasGasto(u.jarvis.semana)}</div>
      <p class="nota">Valores equivalentes ao preço da API, estimados pelo Claude Code. No plano não são cobrados à parte: entram nos limites acima. Notícias não gastam nada.</p></section>
    <p class="nota">Atualizado às ${hhmm(new Date(u.atualizado))}.</p>`;
}
async function carregarUso(forcar) {
  const b = $('#uso-atualizar'); b.classList.add('girando');
  try { pintarUso(await api('uso' + (forcar ? '?forcar' : ''))); }
  catch (e) { $('#uso-corpo').innerHTML = `<p class="nota">Não deu para ler o uso: ${esc(e.message)}</p>`; }
  finally { b.classList.remove('girando'); }
}
$('#abrir-uso').addEventListener('click', () => alternarPainel('#painel-uso', () => carregarUso(false)));
$('#uso-atualizar').addEventListener('click', () => carregarUso(true));

/* =====================================================================
   INÍCIO
   ===================================================================== */
pintarIcones();
relogio(); setInterval(relogio, 30000);
(async () => {
  const [notas, links, email, agenda, noticias, cfg] = await Promise.allSettled([
    carregarNotas(), api('links'), api('email'), api('agenda'), api('noticias'), carregarConfig(),
  ]);
  if (cfg.status === 'fulfilled') seletorModelo.value = MODELO_PADRAO;
  if (notas.status === 'rejected') aviso('O servidor do Jarvis não respondeu. Ele está rodando?');
  if (links.status === 'fulfilled') LINKS = links.value;
  if (email.status === 'fulfilled') EMAIL = email.value;
  if (agenda.status === 'fulfilled') AGENDA = agenda.value;
  if (noticias.status === 'fulfilled') NOTICIAS = noticias.value;
  pintarCentro(); pintarLinks(); pintarEmails(); pintarAgenda(); pintarNoticias();
  if (C.id) abrirConversa(C.id); else boasVindas();
  setTimeout(() => sequencia(), 1200);
})();
setInterval(() => {
  if (!fundoNotas.hidden || document.hidden || !vagas.length) return;
  pulsar(vagas[Math.floor(Math.random() * (vagas.length - 1))]);
}, 4200);
