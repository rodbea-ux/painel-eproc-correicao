/* v0.64: relatório em Word (.docx) com a identidade visual do PDF — capa em imagem, cabeçalho com brasão
   e número de página, rodapé institucional, cores, tabelas e a fonte Barlow embutida no arquivo.
   Gerado no próprio navegador, sem bibliotecas externas: o HTML do relatório é convertido em WordprocessingML
   e empacotado num ZIP (método “store”). Nada sai do computador. */
(() => {
  const MM = 56.6929;            // twips por milímetro
  const EMU = 36000;             // EMU por milímetro
  const tw = (mm) => Math.round(mm * MM);
  const COR = { navy: '143143', navy2: '123141', teal: '3BB5A5', zebra: 'E6F4F3', borda: 'C9DEDD', texto: '1A1A1A', tit: '111111', meta: 'D6E6EA' };
  // página do PDF: A4, corpo com 30 mm nas laterais, área do cabeçalho até 54 mm e do rodapé a partir de 26 mm do pé
  const PAG = { w: 11906, h: 16838, esq: tw(30), dir: tw(30), topo: tw(54), base: tw(26), cab: tw(14), rod: tw(11) };
  const LARG = PAG.w - PAG.esq - PAG.dir;

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const x = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ---------- ZIP (store) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(arquivos) {
    const enc = new TextEncoder(), partes = [], central = [];
    const d = new Date(), hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let pos = 0;
    for (const [nome, cont] of arquivos) {
      const n = enc.encode(nome), b = typeof cont === 'string' ? enc.encode(cont) : cont, crc = crc32(b);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, hora, true); h.setUint16(12, data, true); h.setUint32(14, crc, true);
      h.setUint32(18, b.length, true); h.setUint32(22, b.length, true); h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, hora, true); c.setUint16(14, data, true); c.setUint32(16, crc, true); c.setUint32(20, b.length, true); c.setUint32(24, b.length, true);
      c.setUint16(28, n.length, true); c.setUint32(42, pos, true);
      partes.push(new Uint8Array(h.buffer), n, b); central.push(new Uint8Array(c.buffer), n);
      pos += 30 + n.length + b.length;
    }
    const tamC = central.reduce((s, p) => s + p.length, 0), fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamC, true); fim.setUint32(16, pos, true);
    const todas = [...partes, ...central, new Uint8Array(fim.buffer)], out = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
    let o = 0; for (const p of todas) { out.set(p, o); o += p.length; }
    return out;
  }

  /* ---------- fonte embutida (ECMA-376, 17.8.1: os 32 primeiros bytes vão mascarados com a chave GUID) ---------- */
  function guid() {
    const h = [...crypto.getRandomValues(new Uint8Array(16))].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `{${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}}`;
  }
  function ofuscar(ttf, chave) {
    const hex = chave.replace(/[{}-]/g, ''), k = [];
    for (let i = 0; i < 16; i++) k.push(parseInt(hex.substr(30 - 2 * i, 2), 16));
    const b = new Uint8Array(ttf);
    for (let i = 0; i < 32; i++) b[i] ^= k[i % 16];
    return b;
  }

  /* ---------- HTML do relatório → WordprocessingML ---------- */
  const BLOCO = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'BLOCKQUOTE', 'PRE', 'HR', 'DL', 'DT', 'DD', 'FIGURE', 'ADDRESS', 'MAIN', 'NAV', 'ASIDE']);
  const IGNORAR = new Set(['SCRIPT', 'STYLE', 'IMG', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'VIDEO', 'AUDIO', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'NOSCRIPT', 'TEMPLATE']);
  const SEL_BLOCO = [...BLOCO].join(',');
  const ehBloco = (el) => el.nodeType === 1 && (BLOCO.has(el.tagName) || !!el.querySelector(SEL_BLOCO));
  const ESTILO_H = { H1: 'Titulo1', H2: 'Heading2', H3: 'Heading3', H4: 'Heading3', H5: 'Heading3', H6: 'Heading3' };

  function formatoDe(el, f) {
    const g = { ...f }, t = el.tagName, s = el.style || {};
    if (t === 'B' || t === 'STRONG' || /^(bold|[6-9]00)$/.test(s.fontWeight || '')) g.b = true;
    if (/^(normal|[1-4]00)$/.test(s.fontWeight || '')) g.b = false;
    if (t === 'I' || t === 'EM' || t === 'CITE' || s.fontStyle === 'italic') g.i = true;
    if (t === 'U' || t === 'INS' || /underline/.test(s.textDecoration || '')) g.u = true;
    if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(s.textDecoration || '')) g.s = true;
    if (t === 'SMALL') g.pq = true;
    if (t === 'SUP') g.va = 'superscript';
    if (t === 'SUB') g.va = 'subscript';
    return g;
  }
  // sz: tamanho próprio (tabelas largas, reduzidas para caber na página); base: tamanho do estilo
  function run(txt, f, base, sz) {
    const t = f.pq ? Math.round((sz || base) * 0.83) : sz;
    const pr = (f.b ? '<w:b/><w:bCs/>' : '') + (f.i ? '<w:i/><w:iCs/>' : '') + (f.s ? '<w:strike/>' : '') +
      (t ? `<w:sz w:val="${t}"/><w:szCs w:val="${t}"/>` : '') + (f.u ? '<w:u w:val="single"/>' : '') +
      (f.va ? `<w:vertAlign w:val="${f.va}"/>` : '');
    return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${txt === '\n' ? '<w:br/>' : `<w:t xml:space="preserve">${x(txt)}</w:t>`}</w:r>`;
  }
  // junta os trechos de texto (com o espaço em branco tratado como no navegador) e as quebras de linha
  function trechos(nos, f0) {
    const out = [];
    const anda = (no, f) => {
      if (no.nodeType === 3) { const t = no.nodeValue.replace(/[\s​]+/g, (m) => / /.test(m) ? m.replace(/[^ ]/g, '') || ' ' : ' '); if (t) out.push({ t, f }); return; }
      if (no.nodeType !== 1 || IGNORAR.has(no.tagName)) return;
      if (no.tagName === 'BR') { out.push({ t: '\n', f }); return; }
      const g = formatoDe(no, f);
      no.childNodes.forEach((c) => anda(c, g));
    };
    nos.forEach((n) => anda(n, f0));
    // espaços no início, no fim e junto das quebras
    for (let i = 0; i < out.length; i++) {
      const ant = out[i - 1];
      if (out[i].t !== '\n' && (!ant || ant.t === '\n' || / $/.test(ant.t))) out[i].t = out[i].t.replace(/^ +/, '');
    }
    for (let i = out.length - 1; i >= 0; i--) {
      const prox = out[i + 1];
      if (out[i].t !== '\n' && (!prox || prox.t === '\n')) out[i].t = out[i].t.replace(/ +$/, '');
    }
    while (out.length && out[out.length - 1].t === '\n') out.pop();   // a última quebra não cria linha no navegador
    return out.filter((r) => r.t !== '');
  }

  function conversor() {
    const st = { listas: [], img: 10 };
    function paragrafo(nos, ctx, temBr) {
      const rs = trechos(nos, ctx.f || {});
      if (!rs.length && !temBr) return '';
      let pPr = `<w:pStyle w:val="${ctx.estilo || 'Normal'}"/>`;
      if (ctx.lista && !ctx.lista.usado) { pPr += `<w:numPr><w:ilvl w:val="${ctx.lista.nivel}"/><w:numId w:val="${ctx.lista.num}"/></w:numPr>`; ctx.lista.usado = true; }
      else if (ctx.lista) pPr += `<w:ind w:left="${tw(20) + ctx.lista.nivel * tw(10)}" w:firstLine="0"/>`;
      if (ctx.jc) pPr += `<w:jc w:val="${ctx.jc}"/>`;
      return `<w:p><w:pPr>${pPr}</w:pPr>${rs.map((r) => run(r.t, r.f, ctx.base || 23, ctx.sz)).join('')}</w:p>`;
    }
    function blocos(no, ctx, out) {
      let inl = [];
      const flush = () => { if (inl.length) { const temBr = inl.some((n) => n.nodeType === 1 && (n.tagName === 'BR' || n.querySelector('br'))); const p = paragrafo(inl, ctx, temBr); if (p) out.push(p); inl = []; } };
      no.childNodes.forEach((c) => {
        if (c.nodeType === 3) { inl.push(c); return; }
        if (c.nodeType !== 1 || IGNORAR.has(c.tagName)) return;
        if (!ehBloco(c)) { inl.push(c); return; }
        flush();
        const t = c.tagName, cls = c.classList;
        const sub = { ...ctx, f: formatoDe(c, ctx.f || {}) };
        if (ESTILO_H[t] && !ctx.celula) { const p = paragrafo([...c.childNodes], { ...sub, estilo: ESTILO_H[t], jc: null }); if (p) out.push(p); }
        else if (t === 'UL' || t === 'OL') lista(c, ctx, out);
        else if (t === 'TABLE') { out.push(tabela(c, ctx.largura || LARG)); out.push(ctx.celula ? '<w:p><w:pPr><w:pStyle w:val="TabelaTexto"/></w:pPr></w:p>' : '<w:p><w:pPr><w:pStyle w:val="EspacoTabela"/></w:pPr></w:p>'); }
        else if (t === 'HR') out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="' + COR.borda + '"/></w:pBdr></w:pPr></w:p>');
        else if (t === 'P' || /^H[1-6]$/.test(t) || t === 'PRE' || t === 'ADDRESS' || t === 'DT' || t === 'DD') {
          if (c.querySelector('table,ul,ol,div,p')) blocos(c, sub, out);
          else { const p = paragrafo([...c.childNodes], sub, !!c.querySelector('br')); if (p) out.push(p); }
        } else if (cls && cls.contains('tit-pag')) blocos(c, { ...sub, estilo: 'TituloPagina' }, out);
        else if (cls && cls.contains('meta')) blocos(c, { ...sub, estilo: 'Meta' }, out);
        else if (t === 'BLOCKQUOTE') blocos(c, { ...sub, estilo: 'Citacao' }, out);
        else blocos(c, sub, out);
      });
      flush();
      return out;
    }
    function lista(el, ctx, out) {
      const nivel = ctx.lista ? Math.min(ctx.lista.nivel + 1, 2) : 0;
      let num = 1;
      if (el.tagName === 'OL') { num = 2 + st.listas.length; st.listas.push(num); }
      [...el.children].forEach((li) => {
        const l = { num, nivel, usado: false };
        blocos(li.tagName === 'LI' ? li : { childNodes: [li] }, { ...ctx, estilo: ctx.celula ? 'TabelaTexto' : 'ListaItem', lista: l }, out);
      });
    }
    // larguras das colunas como no navegador (layout automático): mínimo = maior palavra, máximo = linha mais longa.
    // Se nem as palavras cabem (tabelas de muitas colunas), a fonte da tabela é reduzida (até 7,5 pt), como o Chrome faz no PDF.
    function larguras(linhas, n, total, esc = 1) {
      const cw = 112 * esc, pad = 230, min = Array(n).fill(pad + 3 * cw), max = Array(n).fill(pad + 3 * cw);
      linhas.forEach((cs) => { let k = 0; cs.forEach((c) => {
        if (c.span === 1 && k < n) {
          const linhasTxt = c.texto.split('\n'), maior = Math.max(...linhasTxt.map((s) => s.length));
          const palavra = Math.min(28, Math.max(0, ...c.texto.split(/\s+/).map((s) => s.length)));
          min[k] = Math.max(min[k], pad + palavra * cw * (c.th ? 1.2 : 1));
          max[k] = Math.max(max[k], pad + Math.min(maior, 400) * cw * (c.th ? 1.2 : 1));
        }
        k += c.span; }); });
      const sMax = max.reduce((s, v) => s + v, 0), sMin = min.reduce((s, v) => s + v, 0);
      if (sMin > total && esc === 1) {
        const e = Math.max(15 / 19, (total - n * pad) / (sMin - n * pad));
        if (e < 0.97) return larguras(linhas, n, total, e);
      }
      let w;
      if (sMax <= total) w = max.map((v) => v * total / sMax);
      else if (sMin >= total) w = min.map((v) => v * total / sMin);
      else w = min.map((v, i) => v + (max[i] - v) * (total - sMin) / (sMax - sMin));
      w = w.map((v) => Math.floor(v));
      w[n - 1] += total - w.reduce((s, v) => s + v, 0);
      return { w, sz: esc < 1 ? Math.max(15, Math.floor(19 * esc)) : null };
    }
    const textoCelula = (c) => { const t = c.cloneNode(true); t.querySelectorAll('br').forEach((b) => b.replaceWith('\n')); t.querySelectorAll('p,div,li,tr').forEach((b) => b.append('\n')); return t.textContent.replace(/[ \t ]+/g, ' ').trim(); };
    function tabela(tb, total) {
      const linhas = [];
      const secoes = [...tb.children];
      secoes.forEach((s) => {
        const trs = s.tagName === 'TR' ? [s] : ['THEAD', 'TBODY', 'TFOOT'].includes(s.tagName) ? [...s.children].filter((r) => r.tagName === 'TR') : [];
        trs.forEach((tr) => linhas.push({ tr, sec: s.tagName }));
      });
      if (!linhas.length) return '<w:p/>';
      const cel = linhas.map(({ tr }) => [...tr.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH')
        .map((c) => ({ el: c, th: c.tagName === 'TH', span: Math.max(1, Math.min(50, +c.getAttribute('colspan') || 1)), texto: textoCelula(c) })));
      const n = Math.max(1, ...cel.map((cs) => cs.reduce((s, c) => s + c.span, 0)));
      const { w, sz } = larguras(cel, n, total);
      // zebra como no CSS (tbody tr:nth-child(even) td): posição da linha dentro da sua seção
      let inicio = true, secAnt = null, pos = 0;
      const rows = linhas.map(({ sec }, ri) => {
        const cs = cel[ri];
        const cab = sec === 'THEAD' || (inicio && cs.length && cs.every((c) => c.th));
        if (!cab) inicio = false;
        pos = sec === secAnt ? pos + 1 : 1; secAnt = sec;
        const par = sec === 'TBODY' && pos % 2 === 0;
        let k = 0;
        const tcs = cs.map((c) => {
          const larg = w.slice(k, k + c.span).reduce((s, v) => s + v, 0); k += c.span;
          const r = c.el.classList.contains('r') || /right/.test(c.el.style.textAlign || '') || c.el.getAttribute('align') === 'right';
          const ctx = { estilo: c.th ? 'TabelaCab' : 'TabelaTexto', jc: r ? 'right' : (/center/.test(c.el.style.textAlign || '') ? 'center' : null), base: 19, sz, celula: true, largura: larg - 220, f: {} };
          const ps = blocos(c.el, ctx, []);
          if (!ps.length || !/^<w:p[ >]/.test(ps[ps.length - 1])) ps.push(`<w:p><w:pPr><w:pStyle w:val="${ctx.estilo}"/>${ctx.jc ? `<w:jc w:val="${ctx.jc}"/>` : ''}</w:pPr></w:p>`);
          const shd = c.th ? `<w:shd w:val="clear" w:color="auto" w:fill="${COR.teal}"/>` : par && !cab ? `<w:shd w:val="clear" w:color="auto" w:fill="${COR.zebra}"/>` : '';
          const bd = c.th ? `<w:tcBorders>${['top', 'left', 'bottom', 'right'].map((s) => `<w:${s} w:val="single" w:sz="6" w:space="0" w:color="${COR.teal}"/>`).join('')}</w:tcBorders>` : '';
          return `<w:tc><w:tcPr><w:tcW w:w="${larg}" w:type="dxa"/>${c.span > 1 ? `<w:gridSpan w:val="${c.span}"/>` : ''}${bd}${shd}</w:tcPr>${ps.join('')}</w:tc>`;
        });
        if (k < n) tcs.push(`<w:tc><w:tcPr><w:tcW w:w="${w.slice(k).reduce((s, v) => s + v, 0)}" w:type="dxa"/>${n - k > 1 ? `<w:gridSpan w:val="${n - k}"/>` : ''}</w:tcPr><w:p><w:pPr><w:pStyle w:val="TabelaTexto"/></w:pPr></w:p></w:tc>`);
        return `<w:tr><w:trPr><w:cantSplit/>${cab ? '<w:tblHeader/>' : ''}</w:trPr>${tcs.join('')}</w:tr>`;
      });
      const bordas = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="6" w:space="0" w:color="${COR.borda}"/>`).join('');
      return `<w:tbl><w:tblPr><w:tblStyle w:val="TabelaRelatorio"/><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${bordas}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
        `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="105" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="105" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0020" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
        `<w:tblGrid>${w.map((v) => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
    }
    return {
      corpo(html) {
        const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
        return blocos(doc.body, { estilo: 'Normal', base: 23, f: {}, largura: LARG }, []).join('');
      },
      listas: st.listas,
    };
  }

  /* ---------- partes fixas do pacote ---------- */
  function imagem(rid, id, nome, wmm, hmm, ancora) {
    const cx = Math.round(wmm * EMU), cy = Math.round(hmm * EMU);
    const graf = `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${nome}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    if (!ancora) return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="${nome}" descr="Brasão do Estado do Paraná"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>${graf}</wp:inline></w:drawing></w:r>`;
    return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>` +
      `<wp:positionH relativeFrom="page"><wp:posOffset>${Math.round(ancora.x * EMU)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${Math.round(ancora.y * EMU)}</wp:posOffset></wp:positionV>` +
      `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="${nome}" descr=""/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>${graf}</wp:anchor></w:drawing></w:r>`;
  }
  const pSimples = (estilo, txt, extra = '') => `<w:p><w:pPr><w:pStyle w:val="${estilo}"/>${extra}</w:pPr>${String(txt).split('\n').map((t, i) => (i ? '<w:r><w:br/></w:r>' : '') + (t ? `<w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r>` : '')).join('')}</w:p>`;

  function estilos(temBarlow) {
    const fonte = temBarlow ? 'Barlow' : 'Arial';
    const rf = (f) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`;
    const est = (id, nome, ppr, rpr, extra = '') => `<w:style w:type="paragraph"${id === 'Normal' ? ' w:default="1"' : ''} w:styleId="${id}"><w:name w:val="${nome}"/>${id !== 'Normal' ? '<w:basedOn w:val="Normal"/>' : ''}${extra}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    return XML + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${rf(fonte)}<w:color w:val="${COR.texto}"/><w:sz w:val="23"/><w:szCs w:val="23"/><w:lang w:val="pt-BR" w:eastAsia="pt-BR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>` +
      `<w:pPrDefault><w:pPr><w:spacing w:after="90" w:line="345" w:lineRule="atLeast"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      est('Normal', 'Normal', `<w:ind w:firstLine="${tw(12.5)}"/><w:jc w:val="both"/>`, '') +
      est('Titulo1', 'Title', '<w:keepNext/><w:spacing w:before="0" w:after="80"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', `<w:b/><w:bCs/><w:caps/><w:color w:val="${COR.navy}"/><w:sz w:val="28"/><w:szCs w:val="28"/>`) +
      est('Heading2', 'heading 2', `<w:keepNext/><w:keepLines/><w:spacing w:before="300" w:after="90"/><w:ind w:left="${tw(12.5)}" w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="1"/>`, `<w:b/><w:bCs/><w:caps/><w:color w:val="${COR.tit}"/>`, '<w:next w:val="Normal"/>') +
      est('Heading3', 'heading 3', `<w:keepNext/><w:keepLines/><w:spacing w:before="180" w:after="60"/><w:ind w:left="${tw(12.5)}" w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="2"/>`, `<w:b/><w:bCs/><w:color w:val="${COR.tit}"/>`, '<w:next w:val="Normal"/>') +
      est('TituloPagina', 'Título da página', '<w:keepNext/><w:spacing w:before="60" w:after="270"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', '<w:b/><w:bCs/><w:caps/>') +
      est('Meta', 'Dados do relatório', '<w:spacing w:after="180" w:line="276" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', '<w:color w:val="444444"/><w:sz w:val="20"/><w:szCs w:val="20"/>') +
      est('ListaItem', 'Item de lista', `<w:spacing w:before="30" w:after="30"/><w:ind w:firstLine="0"/><w:jc w:val="both"/>`, '') +
      est('Citacao', 'Citação', `<w:ind w:left="${tw(20)}" w:right="${tw(10)}" w:firstLine="0"/>`, '<w:i/>') +
      est('TabelaTexto', 'Texto de tabela', '<w:spacing w:before="0" w:after="0" w:line="256" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', '<w:sz w:val="19"/><w:szCs w:val="19"/>') +
      est('TabelaCab', 'Cabeçalho de tabela', '<w:keepNext/><w:spacing w:before="0" w:after="0" w:line="256" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', '<w:b/><w:bCs/><w:color w:val="FFFFFF"/><w:sz w:val="19"/><w:szCs w:val="19"/>') +
      est('EspacoTabela', 'Espaço após tabela', '<w:spacing w:before="0" w:after="0" w:line="180" w:lineRule="exact"/><w:ind w:firstLine="0"/>', '<w:sz w:val="12"/><w:szCs w:val="12"/>') +
      est('CapaTitulo', 'Capa – título', '<w:spacing w:before="0" w:after="170" w:line="437" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', `<w:b/><w:bCs/><w:caps/><w:color w:val="FFFFFF"/><w:spacing w:val="6"/><w:sz w:val="38"/><w:szCs w:val="38"/>`) +
      est('CapaUnidade', 'Capa – unidade', '<w:spacing w:before="0" w:after="170" w:line="300" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', '<w:b/><w:bCs/><w:caps/><w:color w:val="FFFFFF"/><w:sz w:val="24"/><w:szCs w:val="24"/>') +
      est('CapaMeta', 'Capa – dados', '<w:spacing w:before="0" w:after="0" w:line="238" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', `<w:color w:val="${COR.meta}"/><w:sz w:val="17"/><w:szCs w:val="17"/>`) +
      est('Cabecalho', 'header', '<w:spacing w:before="0" w:after="0" w:line="420" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', `${rf('Arial')}<w:b/><w:bCs/><w:color w:val="${COR.tit}"/><w:spacing w:val="4"/><w:sz w:val="28"/><w:szCs w:val="28"/>`) +
      est('Rodape', 'footer', '<w:spacing w:before="0" w:after="0" w:line="195" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', `<w:b/><w:bCs/><w:color w:val="${COR.navy2}"/><w:sz w:val="15"/><w:szCs w:val="15"/>`) +
      est('NumPagina', 'Número da página', '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="right"/>', '<w:color w:val="333333"/><w:sz w:val="20"/><w:szCs w:val="20"/>') +
      `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
      `<w:style w:type="table" w:styleId="TabelaRelatorio"><w:name w:val="Tabela do relatório"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="6" w:space="0" w:color="${COR.borda}"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="105" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="105" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
      `</w:styles>`;
  }
  function numeracao(listas) {
    const nivel = (i, fmt, txt) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${txt}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${tw(20) + i * tw(10)}" w:hanging="${tw(5)}"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr>' : ''}</w:lvl>`;
    return XML + `<w:numbering ${NS}>` +
      `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2].map((i) => nivel(i, 'bullet', ['•', '◦', '▪'][i])).join('')}</w:abstractNum>` +
      `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2].map((i) => nivel(i, ['decimal', 'lowerLetter', 'lowerRoman'][i], `%${i + 1}.`)).join('')}</w:abstractNum>` +
      `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>` +
      listas.map((n) => `<w:num w:numId="${n}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('') +
      `</w:numbering>`;
  }

  /* d: { unidade, sigla, coletado, gerado, html, capa, brasao (Uint8Array), fontes: {r, b, i, bi} (ArrayBuffer) } */
  function gerarDocx(d) {
    const temFonte = !!(d.fontes && d.fontes.r);
    const conv = conversor();
    const corpo = conv.corpo(d.html);
    const docRels = [['rIdEstilos', 'styles', 'styles.xml'], ['rIdConfig', 'settings', 'settings.xml'], ['rIdNum', 'numbering', 'numbering.xml'],
      ['rIdFontes', 'fontTable', 'fontTable.xml'], ['rIdCab', 'header', 'header1.xml'], ['rIdRod', 'footer', 'footer1.xml']];
    if (d.capa) docRels.push(['rIdCapa', 'image', 'media/capa.jpg']);

    const metaTxt = `(${d.sigla})\nDados lidos do eproc em ${d.coletado} · relatório gerado em ${d.gerado}\nFonte: consulta feita pela assessoria correicional, por meio do Painel da Unidade - eproc.`;
    // capa: imagem na mesma posição do PDF (14 mm do topo e das laterais, 182 × 269 mm) e o texto à direita, centrado a 54,85% da altura
    const capaSec = d.capa ? (() => {
      const cx = 14, cy = 14, cw = 182, ch = 269, esq = cx + cw * 0.525, dir = 210 - (cx + cw * 0.94), centro = cy + ch * 0.5485;
      // altura estimada do bloco de texto (quebra por palavras, caracteres por linha medidos com a Barlow na largura da capa),
      // para centrá-lo a 54,85% da altura como no PDF; o alinhamento vertical da seção não é usado porque o LibreOffice o ignora
      const nLinhas = (t, porLinha) => String(t).split('\n').reduce((s, l) => { let n = 1, a = 0; l.split(/\s+/).forEach((p) => { if (a && a + 1 + p.length > porLinha) { n++; a = p.length; } else a += (a ? 1 : 0) + p.length; }); return s + n; }, 0);
      const PT = 0.3528, alt = nLinhas('INFORMAÇÕES DO EPROC PARA CORREIÇÃO', 15) * 21.85 * PT + 3 + nLinhas(d.unidade.toUpperCase(), 34) * 15 * PT + 3 + nLinhas(metaTxt, 56) * 11.9 * PT;
      const topo = Math.max(cy + 10, centro - alt / 2);
      return `<w:p><w:pPr><w:pStyle w:val="CapaTitulo"/></w:pPr>${imagem('rIdCapa', 2, 'Capa', cw, ch, { x: cx, y: cy })}<w:r><w:t xml:space="preserve">Correição - eproc</w:t></w:r></w:p>` +
        pSimples('CapaUnidade', d.unidade) +
        `<w:p><w:pPr><w:pStyle w:val="CapaMeta"/><w:sectPr><w:pgSz w:w="${PAG.w}" w:h="${PAG.h}"/><w:pgMar w:top="${tw(topo)}" w:right="${tw(dir)}" w:bottom="${tw(20)}" w:left="${tw(esq)}" w:header="0" w:footer="0" w:gutter="0"/><w:cols w:space="708"/></w:sectPr></w:pPr>` +
        metaTxt.split('\n').map((t, i) => (i ? '<w:r><w:br/></w:r>' : '') + `<w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r>`).join('') + `</w:p>`;
    })() : pSimples('Titulo1', 'Correição - eproc') + pSimples('Meta', `${d.unidade} ${metaTxt}`);

    const documento = XML + `<w:document ${NS}><w:body>${capaSec}${corpo}` +
      `<w:sectPr><w:headerReference w:type="default" r:id="rIdCab"/><w:footerReference w:type="default" r:id="rIdRod"/><w:type w:val="nextPage"/><w:pgSz w:w="${PAG.w}" w:h="${PAG.h}"/>` +
      `<w:pgMar w:top="${PAG.topo}" w:right="${PAG.dir}" w:bottom="${PAG.base}" w:left="${PAG.esq}" w:header="${PAG.cab}" w:footer="${PAG.rod}" w:gutter="0"/><w:cols w:space="708"/></w:sectPr></w:body></w:document>`;

    // cabeçalho: número da página no alto à direita (como no PDF, fora da capa), brasão e nome do Tribunal
    const campoPag = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
    const cabecalho = XML + `<w:hdr ${NS}>` +
      `<w:p><w:pPr><w:pStyle w:val="NumPagina"/><w:framePr w:w="${tw(14)}" w:wrap="around" w:vAnchor="page" w:hAnchor="page" w:x="${tw(210 - 28 - 14)}" w:y="${tw(5)}"/><w:jc w:val="right"/></w:pPr>${campoPag}</w:p>` +
      (d.brasao ? `<w:p><w:pPr><w:pStyle w:val="Cabecalho"/><w:spacing w:after="90" w:line="240" w:lineRule="auto"/></w:pPr>${imagem('rIdBrasao', 1, 'Brasão', 22 * 173 / 213, 22)}</w:p>` : '') +
      pSimples('Cabecalho', 'TRIBUNAL DE JUSTIÇA DO ESTADO DO PARANÁ') + `</w:hdr>`;
    // rodapé: filete azul e duas colunas, de 24 mm (esquerda) a 20 mm (direita) das bordas da página
    const larRod = tw(210 - 24 - 20), colE = tw(80);
    const celRod = (w, jc, linhas) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${pSimples('Rodape', linhas, jc ? `<w:jc w:val="${jc}"/>` : '')}</w:tc>`;
    const rodape = XML + `<w:ftr ${NS}><w:tbl><w:tblPr><w:tblW w:w="${larRod}" w:type="dxa"/><w:tblInd w:w="${tw(24) - PAG.esq}" w:type="dxa"/>` +
      `<w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="${COR.navy}"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblLayout w:type="fixed"/>` +
      `<w:tblCellMar><w:top w:w="${tw(2.5)}" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid><w:gridCol w:w="${colE}"/><w:gridCol w:w="${larRod - colE}"/></w:tblGrid><w:tr>` +
      celRod(colE, '', 'Corregedoria-Geral da Justiça\nTribunal de Justiça do Estado do Paraná') +
      celRod(larRod - colE, 'right', `${d.unidade}\nCorreição - eproc`) +
      `</w:tr></w:tbl><w:p><w:pPr><w:pStyle w:val="Rodape"/><w:spacing w:line="20" w:lineRule="exact"/></w:pPr></w:p></w:ftr>`;

    const fontes = [], fontRels = [];
    if (temFonte) {
      [['r', 'Regular'], ['b', 'Bold'], ['i', 'Italic'], ['bi', 'BoldItalic']].forEach(([k, tipo], i) => {
        if (!d.fontes[k]) return;
        const chave = guid();
        fontes.push({ tipo, chave, rid: `rIdF${i + 1}`, arq: `fonts/font${i + 1}.odttf`, bytes: ofuscar(d.fontes[k], chave) });
      });
    }
    const tabelaFontes = XML + `<w:fonts ${NS}>` +
      (temFonte ? `<w:font w:name="Barlow"><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/>${fontes.map((f) => `<w:embed${f.tipo} r:id="${f.rid}" w:fontKey="${f.chave}"/>`).join('')}</w:font>` : '') +
      `<w:font w:name="Arial"><w:panose1 w:val="020B0604020202020204"/><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font></w:fonts>`;
    const rels = (lista) => XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lista.map(([id, tipo, alvo]) => `<Relationship Id="${id}" Type="${REL}${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;
    const configuracoes = XML + `<w:settings ${NS}>${temFonte ? '<w:embedTrueTypeFonts/>' : ''}<w:defaultTabStop w:val="709"/><w:hyphenationZone w:val="425"/><w:characterSpacingControl w:val="doNotCompress"/>` +
      `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="pt-BR"/></w:settings>`;
    const agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = XML + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${x(`Correição - eproc – ${d.unidade}`)}</dc:title><dc:creator>Painel da Unidade – eproc (CGJ)</dc:creator><dc:language>pt-BR</dc:language>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`;
    const app = XML + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Painel da Unidade – eproc</Application></Properties>`;
    const tipos = XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>` +
      [['document', 'document.main'], ['styles', 'styles'], ['settings', 'settings'], ['numbering', 'numbering'], ['fontTable', 'fontTable'], ['header1', 'header'], ['footer1', 'footer']]
        .map(([p, t]) => `<Override PartName="/word/${p}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('') +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;

    const arquivos = [
      ['[Content_Types].xml', tipos],
      ['_rels/.rels', rels([['rId1', 'officeDocument', 'word/document.xml'], ['rId2', 'extended-properties', 'docProps/app.xml']])
        .replace('</Relationships>', '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>')],
      ['docProps/core.xml', core], ['docProps/app.xml', app],
      ['word/document.xml', documento], ['word/styles.xml', estilos(temFonte)], ['word/settings.xml', configuracoes],
      ['word/numbering.xml', numeracao(conv.listas)], ['word/fontTable.xml', tabelaFontes],
      ['word/header1.xml', cabecalho], ['word/footer1.xml', rodape],
      ['word/_rels/document.xml.rels', rels(docRels)],
      ['word/_rels/header1.xml.rels', rels(d.brasao ? [['rIdBrasao', 'image', 'media/brasao.jpg']] : [])],
    ];
    if (temFonte) {
      arquivos.push(['word/_rels/fontTable.xml.rels', rels(fontes.map((f) => [f.rid, 'font', f.arq]))]);
      fontes.forEach((f) => arquivos.push([`word/${f.arq}`, f.bytes]));
    }
    if (d.capa) arquivos.push(['word/media/capa.jpg', d.capa]);
    if (d.brasao) arquivos.push(['word/media/brasao.jpg', d.brasao]);
    return zip(arquivos);
  }

  window.gerarDocx = gerarDocx;
})();
