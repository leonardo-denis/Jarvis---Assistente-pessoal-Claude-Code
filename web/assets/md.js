/* Markdown ⇄ HTML, só o que o editor e o chat usam: parágrafos, títulos, negrito, itálico, código, links,
   listas e checklist ("- [ ]" / "- [x]"). As anotações ficam em markdown puro no disco. */
(function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const urlSegura = (u) => (/^(https?:|mailto:)/i.test(u) ? u : '#');

  function inline(t) {
    const codigos = [];
    let s = esc(t).replace(/`([^`]+)`/g, (_, c) => `\u0000${codigos.push(c) - 1}\u0000`);
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, u) => `<a href="${esc(urlSegura(u.replace(/&amp;/g, '&')))}" target="_blank" rel="noopener">${txt}</a>`)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codigos[+i]}</code>`);
  }

  /** markdown → html. `editavel` gera o checklist com <input> clicável (editor) */
  function mdParaHtml(md, { editavel = false } = {}) {
    const linhas = String(md || '').replace(/\r/g, '').split('\n');
    const out = []; let lista = null, para = [];
    const fecharPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
    const fecharLista = () => { if (lista) { out.push(`<${lista.tipo}>${lista.itens.join('')}</${lista.tipo}>`); lista = null; } };
    for (const l of linhas) {
      let m;
      if (!l.trim()) { fecharPara(); fecharLista(); continue; }
      if ((m = l.match(/^\s*[-*]\s+\[([ xX])\]\s?(.*)$/))) {
        fecharPara(); fecharLista();
        const feito = m[1] !== ' ';
        out.push(editavel
          ? `<div class="item${feito ? ' feito' : ''}"><input type="checkbox"${feito ? ' checked' : ''}><span>${inline(m[2]) || '&#8203;'}</span></div>`
          : `<div class="item${feito ? ' feito' : ''}"><i>${feito ? '☑' : '☐'}</i><span>${inline(m[2])}</span></div>`);
        continue;
      }
      if ((m = l.match(/^\s*([-*]|\d+[.)])\s+(.*)$/))) {
        fecharPara();
        const tipo = /\d/.test(m[1]) ? 'ol' : 'ul';
        if (!lista || lista.tipo !== tipo) { fecharLista(); lista = { tipo, itens: [] }; }
        lista.itens.push(`<li>${inline(m[2])}</li>`); continue;
      }
      if ((m = l.match(/^(#{1,4})\s+(.*)$/))) { fecharPara(); fecharLista(); out.push(`<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`); continue; }
      if (/^\s*(---|\*\*\*)\s*$/.test(l)) { fecharPara(); fecharLista(); out.push('<hr>'); continue; }
      fecharLista(); para.push(l);
    }
    fecharPara(); fecharLista();
    return out.join('') || (editavel ? '<p></p>' : '');
  }

  /** html do editor → markdown */
  function htmlParaMd(raiz) {
    const el = typeof raiz === 'string' ? Object.assign(document.createElement('div'), { innerHTML: raiz }) : raiz;
    const blocos = [];
    const inl = (n) => {
      if (n.nodeType === 3) return n.textContent.replace(/​/g, '');
      if (n.nodeType !== 1) return '';
      const t = n.tagName, filhos = [...n.childNodes].map(inl).join('');
      if (t === 'BR') return '\n';
      if (t === 'B' || t === 'STRONG') return filhos.trim() ? `**${filhos}**` : filhos;
      if (t === 'I' || t === 'EM') return filhos.trim() ? `*${filhos}*` : filhos;
      if (t === 'CODE') return '`' + filhos + '`';
      if (t === 'A') return `[${filhos}](${n.getAttribute('href')})`;
      if (t === 'INPUT') return '';
      return filhos;
    };
    const bloco = (n) => {
      if (n.nodeType === 3) { if (n.textContent.trim()) blocos.push(n.textContent.trim()); return; }
      if (n.nodeType !== 1) return;
      const t = n.tagName;
      if (n.classList.contains('item')) {
        const ok = n.querySelector('input')?.checked;
        blocos.push({ check: `- [${ok ? 'x' : ' '}] ${inl(n.querySelector('span') || n).trim()}` }); return;
      }
      if (t === 'UL' || t === 'OL') {
        [...n.children].forEach((li, i) => blocos.push({ li: `${t === 'OL' ? i + 1 + '.' : '-'} ${inl(li).trim()}` })); return;
      }
      if (/^H\d$/.test(t)) { blocos.push('#'.repeat(Math.max(1, +t[1] - 2)) + ' ' + inl(n).trim()); return; }
      if (t === 'HR') { blocos.push('---'); return; }
      if ((t === 'DIV' || t === 'P') && [...n.children].some((c) => /^(DIV|P|UL|OL|H\d)$/.test(c.tagName) || c.classList?.contains('item'))) {
        [...n.childNodes].forEach(bloco); return;
      }
      const txt = inl(n).replace(/\n+$/, '');
      if (txt.trim()) blocos.push(txt); else if (t === 'P' || t === 'DIV') blocos.push('');
    };
    [...el.childNodes].forEach(bloco);
    // itens de lista seguidos ficam juntos; o resto separado por linha em branco
    let md = '', ant = null;
    for (const b of blocos) {
      const tipo = typeof b === 'string' ? 'p' : b.check ? 'check' : 'li';
      const txt = typeof b === 'string' ? b : b.check || b.li;
      if (tipo === 'p' && !txt) { ant = 'p'; continue; }
      md += ant == null ? '' : (tipo !== 'p' && tipo === ant) ? '\n' : '\n\n';
      md += txt; ant = tipo;
    }
    return md.trim();
  }

  window.MD = { mdParaHtml, htmlParaMd, esc };
})();
