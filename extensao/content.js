// Painel da Unidade – eproc
// Roda nas páginas do eproc. Faz SOMENTE consultas: abre telas que já estão no menu do usuário
// e envia pesquisas (as mesmas do botão "Pesquisar/Consultar"), usando a sessão aberta.
// Não salva cadastros, não altera regras e não movimenta processos.
// Tudo fica guardado no próprio navegador (chrome.storage.local).
(() => {
  if (window.top !== window) return;
  // v0.35: só no eproc. O SEI usa o mesmo framework (divInfraAreaGlobal, controlador.php?acao=), por isso a
  // identificação exige o endereço do eproc (eproc1g/eproc2g… ou caminho /eproc) e exclui o SEI expressamente.
  const hostAtual = location.hostname.toLowerCase(), caminho = location.pathname.toLowerCase();
  const ehSei = /(^|\.)sei\d*\./.test(hostAtual) || /^sei/.test(hostAtual) || /\/(sei|sip)\//.test(caminho + '/');
  const enderecoEproc = /^eproc/.test(hostAtual) || /\/eproc/.test(caminho);
  const telaEproc = !!(document.getElementById('divInfraAreaGlobal') || document.querySelector('a[href*="controlador.php?acao="]'));
  if (ehSei || !enderecoEproc || !telaEproc) return;

  // Telas do menu que interessam ao painel (código "acao" visto no menu do eproc/TJPR).
  const PAGINAS = [
    { acao: 'localizador_orgao_listar', nome: 'Localizadores do Órgão' },
    { acao: 'localizador_processos_lista', nome: 'Lista de Processos por Localizador' },
    { acao: 'processo_localizador_historico', nome: 'Histórico de Processos por Localizador' },
    { acao: 'relatorio_geral_listar', nome: 'Relatório Geral' },
    { acao: 'relatorio_resumo_movimentacao_listar', nome: 'Relatório da Movimentação por Dia/Período' },
    { acao: 'relatorio_orgao_classe_competencia', nome: 'Relatório Órgão - Classe - Competência' },
    { acao: 'estatistica_minuta', nome: 'Estatística de Minutas' },
    { acao: 'automatizar_localizadores', nome: 'Automatizar Tramitação Processual' },
    { acao: 'usuario_tipo_monitoramento_localizador_listar', nome: 'Meus Localizadores' }
  ];
  const PAUSA_MS = 500;            // pausa entre uma tela e outra, para não sobrecarregar o sistema
  // v0.92: nenhuma coleta tem teto de linhas, páginas, processos ou consultas. Cada laço de paginação para sozinho: sem próxima
  // página, página vazia ou repetida, página incompleta, ou contagem igual ao total informado pela tela.
  function* paginasSeguintes() { for (let k = 1; ; k++) yield String(k); }
  // v0.91: sem teto de processos nem de páginas na coleta detalhada — cada localizador é lido até o total que a tela informa
  // (a leitura de um localizador para quando uma página não traz processo novo ou vem incompleta)
  const RX_CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

  // O eproc guarda na sessão a página da lista que foi vista por último; toda pesquisa nova começa da página 1 (índice 0)
  const PAG0 = { hdnInfraPaginaAtual: '0', selInfraPaginacaoSuperior: '0', selInfraPaginacaoInferior: '0' };
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  // v0.20: botão "Parar" — interrompe a coleta (cancela as consultas em andamento) e não salva nada
  let parar = false, ctlAbort = null;
  const MSG_PARADA = 'coleta interrompida pelo usuário';
  const checar = () => { if (parar) throw new Error(MSG_PARADA); };
  const sleep = (ms) => new Promise((r, j) => { if (parar) return j(new Error(MSG_PARADA)); setTimeout(() => (parar ? j(new Error(MSG_PARADA)) : r()), ms); });
  const buscar = (url, op = {}) => { checar(); return fetch(url, Object.assign({}, op, ctlAbort ? { signal: ctlAbort.signal } : {})); };

  function unidadeAtual() {
    const s = document.getElementById('selInfraUnidades');
    if (s && s.selectedIndex >= 0) return norm(s.options[s.selectedIndex].text);
    return norm(document.title) || 'Unidade não identificada';
  }

  function linkDe(acao) {
    const re = new RegExp('[?&]acao=' + acao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(&|$)');
    for (const a of document.querySelectorAll('a[href*="acao="]')) {
      const h = a.getAttribute('href') || '';
      if (re.test(h.replace(/&amp;/g, '&'))) return new URL(h, location.href).href;
    }
    return null;
  }

  async function baixar(url) {
    const r = await buscar(url, { credentials: 'same-origin' });
    const buf = await r.arrayBuffer();
    const m = (r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    let txt = new TextDecoder(m ? m[1].trim() : 'iso-8859-1').decode(buf);
    if (!m) {
      const meta = txt.match(/<meta[^>]+charset=["']?([\w-]+)/i);
      if (meta && /utf-?8/i.test(meta[1])) txt = new TextDecoder('utf-8').decode(buf);
    }
    return { status: r.status, url: r.url, txt, doc: new DOMParser().parseFromString(txt, 'text/html') };
  }

  // Sessão expirada: redirecionou para o login, ou a página tem campo de senha e não tem o menu do eproc
  const sessaoExpirada = (r) => /login|autenticar/i.test(r.url) ||
    (!!r.doc.querySelector('input[type="password"]') && !r.doc.querySelector('#divInfraAreaGlobal, a[href*="controlador.php?acao="]'));

  // Elemento escondido (atributo hidden, style display:none/visibility:hidden ou classe de ocultação)
  function oculto(el, ate) {
    for (let e = el; e && e !== ate; e = e.parentElement) {
      if (e.hidden || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(e.getAttribute('style') || '') ||
        /(^|\s)(d-none|hidden|infraNone|oculto|invisivel)(\s|$)/i.test(e.getAttribute('class') || '')) return true;
    }
    return false;
  }
  // Texto da célula sem listas de seleção (ex.: menu "== ALTERAR ==" do grupo) e sem marcas escondidas
  function textoCelula(c, separarLinhas) {
    const k = c.cloneNode(true);
    // nas colunas de partes, cada parte vem numa linha (<br>): separa com " ; " para não grudar os nomes
    if (separarLinhas) {
      // ícones (material-icons etc.) viram texto como "person" ou "whatsapp": saem antes de ler os nomes
      k.querySelectorAll('i, svg, img, .material-icons, .material-symbols-outlined, [class*="icon"], [class*="Icon"]').forEach((e) => e.remove());
      k.querySelectorAll('br, div, li').forEach((e) => e.before(' ; '));
    }
    k.querySelectorAll('select,script,style,noscript,input,button').forEach((e) => e.remove());
    // remove a marca "DESATIVADA" escondida (o próprio elemento ou um ancestral tem display:none)
    [...k.querySelectorAll('*')].filter((e) => /DESATIVAD/i.test(e.textContent) && e.textContent.trim().length < 60 && oculto(e, k)).forEach((e) => e.remove());
    return norm(k.textContent);
  }
  // 'desativada' (marca visível), 'ativa' (marca só escondida) ou 'sem-marca'; mais pistas de estilo da linha
  function estadoLinha(r) {
    const marcas = [...r.querySelectorAll('*')].filter((e) => /DESATIVAD/i.test(e.textContent) && ![...e.children].some((f) => /DESATIVAD/i.test(f.textContent)));
    const est = !marcas.length ? 'sem-marca' : marcas.some((e) => !oculto(e, r)) ? 'desativada' : 'ativa';
    const m = marcas[0];
    return { est, tr: (r.getAttribute('class') || '') + (r.getAttribute('style') ? ' | ' + r.getAttribute('style') : ''),
      marca: m ? `${m.tagName.toLowerCase()}.${m.getAttribute('class') || ''}${m.getAttribute('style') ? ' | ' + m.getAttribute('style') : ''}` : '' };
  }

  function tabelas(doc) {
    const out = [];
    doc.querySelectorAll('table').forEach((t, i) => {
      // Tabelas de diagramação são ignoradas; as listas do eproc (classe infraTable) são lidas
      // mesmo quando têm tabelas internas, usando só as linhas próprias (t.rows).
      if (!/infraTable/.test(t.className) && t.querySelector('table')) return;
      const trs = [...t.rows];
      if (trs.length < 2) return;
      let hi = trs.findIndex((r) => r.querySelector('th'));
      if (hi < 0) hi = 0;
      const cab = [...trs[hi].cells].map((c) => textoCelula(c));
      const trsDados = trs.slice(hi + 1).filter((r) => [...r.cells].some((c) => norm(c.textContent)));
      const colPartes = cab.map((h) => /autor|r[ée]us?\b|r[ée]us principais|partes?/i.test(h));
      const linhas = trsDados.map((r) => [...r.cells].map((c, j) => textoCelula(c, colPartes[j])));
      if (!linhas.length) return;
      // Regras de automação: registra se a marca "DESATIVADA" está visível ou escondida na linha
      const estado = /DESATIVAD/i.test(t.textContent) ? trsDados.map(estadoLinha) : null;
      // Links de cada linha (para saber como o eproc abre a lista de processos de um localizador)
      const links = trsDados.map((r) => [...r.querySelectorAll('a[href],[onclick]')].slice(0, 3)
        .map((a) => ({ href: a.getAttribute('href') || '', onclick: (a.getAttribute('onclick') || '').slice(0, 400) })));
      const titulo = norm((t.caption && t.caption.textContent) || t.getAttribute('summary') || '');
      out.push({ i, titulo, classe: t.className || '', cab, total: linhas.length, linhas, links, ...(estado ? { estado } : {}) });
    });
    return out;
  }

  function formularios(doc) {
    return [...doc.querySelectorAll('form')].map((f) => {
      const act = (f.getAttribute('action') || '').match(/acao=([a-z_0-9]+)/i);
      const campos = [...f.querySelectorAll('input,select,textarea')].map((el) => {
        const id = el.id;
        let rotulo = '';
        if (id) { const l = doc.querySelector(`label[for="${CSS.escape(id)}"]`); if (l) rotulo = norm(l.textContent); }
        if (!rotulo && el.closest('label')) rotulo = norm(el.closest('label').textContent);
        const c = { nome: el.name || id || '', tipo: el.tagName === 'SELECT' ? 'select' : (el.type || el.tagName.toLowerCase()), rotulo };
        if (el.tagName === 'SELECT') {
          c.qtdOpcoes = el.options.length;
          // Não guarda listas de nomes de pessoas
          if (!/usu|pessoa|magistr|servidor|nome|perfil|concilia|leig|juiz/i.test(c.nome + ' ' + rotulo)) {
            c.opcoes = [...el.options].slice(0, /compet/i.test(el.name) ? 200 : 40).map((o) => norm(o.text));
          }
        }
        return c;
      }).filter((c) => c.nome);
      return { acao: act ? act[1] : '', metodo: (f.method || 'get').toLowerCase(), id: f.id || '', campos };
    }).filter((f) => !/pesquisa_rapida|pessoa_usuario_selecionar/.test(f.acao));
  }

  function botoes(doc) {
    return [...doc.querySelectorAll('button, input[type=submit], input[type=button]')].map((b) => ({
      id: b.id || '', nome: b.name || '', texto: norm(b.textContent || b.value || '').slice(0, 60),
      form: (b.form && b.form.id) || '', onclick: (b.getAttribute('onclick') || '').slice(0, 400)
    })).filter((b) => b.texto || b.onclick);
  }

  // Monta os campos de um formulário como o navegador faria ao enviá-lo (só leitura/pesquisa).
  function camposDoForm(form, ajustes = {}) {
    const marcar = new Set(ajustes.marcar || []), desmarcar = new Set(ajustes.desmarcar || []);   // v1.24: desmarcar (só leitura: escolhe o filtro da pesquisa)
    const params = new URLSearchParams();
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      const tipo = (el.type || '').toLowerCase();
      if (['submit', 'button', 'image', 'reset', 'file'].includes(tipo)) continue;
      if (tipo === 'checkbox' || tipo === 'radio') {
        if (desmarcar.has(el.name)) continue;
        if (el.hasAttribute('checked') || marcar.has(el.name)) params.append(el.name, el.value || 'on');
        continue;
      }
      if (el.tagName === 'SELECT') {
        const sel = [...el.options].filter((o) => o.hasAttribute('selected'));
        (sel.length ? sel : (el.multiple ? [] : [el.options[0]].filter(Boolean))).forEach((o) => params.append(el.name, o.value));
        continue;
      }
      params.append(el.name, el.getAttribute('value') ?? el.textContent ?? '');
    }
    for (const [k, v] of Object.entries(ajustes.definir || {})) params.set(k, v);
    // campos de seleção múltipla (ex.: selStatusProcesso[]): substitui todos os valores
    for (const [k, vs] of Object.entries(ajustes.multi || {})) { params.delete(k); vs.forEach((v) => params.append(k, v)); }
    return params;
  }

  // v1.17: campos de controle da paginação que o eproc (framework Infra) devolve na resposta da pesquisa. Sem o
  // hdnInfraHashCriterios da própria resposta, o eproc entende que a pesquisa mudou e volta à 1ª página (coletor 71:
  // "página 2 igual à anterior"). Só campos de paginação/ordenação; seleção de itens (usada em ações em lote) nunca é copiada.
  const CAMPOS_PAG_INFRA = ['hdnInfraHashCriterios', 'hdnInfraNroItens', 'hdnInfraCampoOrd', 'hdnInfraTipoOrd', 'hdnInfraTipoPagina'];
  function camposPaginacaoDaResposta(doc) {
    const out = {};
    for (const n of CAMPOS_PAG_INFRA) { const e = doc && doc.querySelector(`input[name="${n}"]`); if (e && e.getAttribute('value') != null) out[n] = e.getAttribute('value'); }
    return out;
  }
  // Para o diagnóstico: como a resposta oferece a paginação (nomes de campos e trechos de chamadas; sem dados de processo)
  function paginacaoDiag(doc) {
    if (!doc) return null;
    const campos = [...doc.querySelectorAll('input[type=hidden][name^="hdnInfra"]')].map((e) => e.name + (e.getAttribute('value') ? '' : ' (vazio)'));
    const sels = [...doc.querySelectorAll('select[name*="aginac"]')].map((e) => `${e.name}:${e.options.length}`);
    const cham = [...new Set([...doc.querySelectorAll('[onclick*="aginar"], a[href*="aginar"], [onchange*="aginar"]')]
      .map((e) => (e.getAttribute('onclick') || e.getAttribute('onchange') || e.getAttribute('href') || '').replace(/\d{10,}/g, 'N').replace(/hash=[0-9a-f]+/gi, 'hash=X').slice(0, 120)))].slice(0, 6);
    const leg = doc.querySelector('caption, .infraCaption'); 
    return { campos: [...new Set(campos)].slice(0, 20), seletores: sels, chamadas: cham, legenda: leg ? norm(leg.textContent).replace(/\d/g, '9').slice(0, 80) : null };
  }

  async function enviar(form, base, ajustes) {
    const url = new URL((ajustes && ajustes.url) || form.getAttribute('action') || base, base).href;
    const r = await buscar(url, { method: 'POST', credentials: 'same-origin', body: camposDoForm(form, ajustes),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const buf = await r.arrayBuffer();
    const m = (r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    let txt = new TextDecoder(m ? m[1].trim() : 'iso-8859-1').decode(buf);
    if (!m && /<meta[^>]+charset=["']?utf-?8/i.test(txt)) txt = new TextDecoder('utf-8').decode(buf);
    return { status: r.status, url: r.url, txt, doc: new DOMParser().parseFromString(txt, 'text/html') };
  }

  // Localizadores do Órgão: pesquisa com "Ocultar localizadores sem processo" e percorre as páginas.
  // Registra em "log" o que aconteceu em cada página, para ajuste caso a paginação falhe.
  async function localizadoresDoOrgao(r0, base, avisos, log) {
    const form = r0.doc.getElementById('frmLocalizadorOrgaoLista');
    if (!form) return tabelas(r0.doc);
    const juntar = [], vistos = new Set();
    const melhor = (doc) => tabelas(doc).filter((x) => /infraTable/.test(x.classe)).sort((a, b) => b.total - a.total)[0];
    const chave = (t) => t.linhas.slice(0, 3).map((l) => l.join('|')).join('§');
    const erroNaTela = (doc) => norm((doc.querySelector('#divInfraExcecao, .infraExcecao, .infraException, .alert-danger, #divInfraMensagens') || {}).textContent || '').slice(0, 160);
    let r = await enviar(form, base, { marcar: ['chkOcultarSemProcesso'], definir: PAG0 });
    if (sessaoExpirada(r)) throw new Error('sessão expirada');
    const t1 = melhor(r.doc);
    if (t1) { juntar.push(t1); vistos.add(chave(t1)); }
    const pag = r.doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || r.doc.querySelector('select[name^="selInfraPaginacao"]');
    const valores = pag ? [...pag.options].map((o) => o.value) : [];
    const atual = pag && pag.selectedIndex >= 0 ? pag.options[pag.selectedIndex].value : valores[0];
    Object.assign(log, { primeiraPagina: t1 ? t1.total : 0, seletorDePaginas: valores.length, paginas: [] });
    // Com seletor: usa os valores dele. Sem seletor, se a 1ª página veio "cheia", tenta 1, 2, 3… (o eproc conta a partir de 0).
    const tentar = valores.length <= 1 && !!(t1 && t1.total >= 20);
    const seguintes = valores.length > 1 ? valores.filter((v) => v !== atual) : tentar ? paginasSeguintes() : [];
    log.modo = valores.length > 1 ? 'seletor' : tentar ? 'tentativa' : 'pagina-unica';
    let falhas = 0, nPag = 1;
    for (const v of seguintes) {
      ui(`Localizadores do Órgão: página ${++nPag}${valores.length > 1 ? ' de ' + valores.length : ''}`);
      await sleep(PAUSA_MS);
      const f = r.doc.getElementById('frmLocalizadorOrgaoLista') || form;
      const rr = await enviar(f, base, { marcar: ['chkOcultarSemProcesso'], definir: {
        hdnInfraPaginaAtual: v, selInfraPaginacaoSuperior: v, selInfraPaginacaoInferior: v } });
      const t = melhor(rr.doc);
      const repetida = !!t && vistos.has(chave(t));
      log.paginas.push({ valor: v, status: rr.status, linhas: t ? t.total : 0, repetida, erro: t ? '' : erroNaTela(rr.doc) });
      if (!t || !t.total || repetida) { if (log.modo === 'tentativa' || ++falhas >= 2) break; continue; }
      juntar.push(t); vistos.add(chave(t)); r = rr;
      if (t1 && t.total < t1.total) break;   // página incompleta = última página
    }
    // devolve a lista do eproc à página 1, para não deixar o usuário numa página vazia
    if (juntar.length > 1 || log.paginas.length) {
      try { await sleep(PAUSA_MS); const f = r.doc.getElementById('frmLocalizadorOrgaoLista') || form; await enviar(f, base, { marcar: ['chkOcultarSemProcesso'], definir: PAG0 }); } catch (_) { /* sem efeito na coleta */ }
    }
    if (!juntar.length) { avisos.push('Localizadores do Órgão: a pesquisa não retornou tabela.'); return tabelas(r0.doc); }
    const t = { ...juntar[0], titulo: 'Localizadores do Órgão (todas as páginas)', linhas: [], links: [] };
    for (const x of juntar) { t.linhas.push(...x.linhas); t.links.push(...x.links); }
    t.total = t.linhas.length;
    log.paginasLidas = juntar.length; log.linhas = t.total;
    if (valores.length > 1 && juntar.length < valores.length)
      avisos.push(`Localizadores do Órgão: só ${juntar.length} de ${valores.length} páginas foram lidas. A lista de localizadores está incompleta; se persistir, comunique a equipe responsável pela extensão.`);
    return [t];
  }

  // Processos ativos: uma pesquisa na Lista de Processos com TODOS os localizadores (operador OU),
  // lendo só o total ("N registros") informado pelo eproc. Não lê nem guarda os processos.
  // Órgão julgador (nome que aparece nos processos), lido do campo "Juízo" das telas de localizadores
  function orgaoJulgador(doc) {
    const sel = doc && doc.querySelector('select[name="selIdOrgaoJuizo"]');
    if (!sel) return null;
    const juizos = [...sel.options].map((o) => norm(o.text)).filter((t) => t && !/^selecione/i.test(t));
    if (!juizos.length) return null;
    return { nome: juizos.find((t) => /^ju[ií]zo/i.test(t)) || juizos[0], juizos };
  }

  // Processos ativos: pesquisa "OU" com os localizadores do órgão (os mesmos da lista "Localizadores do Órgão").
  // Também conta com todos os localizadores do campo, só para comparação no diagnóstico.
  async function contarProcessosAtivos(rLista, base, nomesOrgao) {
    const doc = rLista.doc, form = doc.getElementById('frmProcessoLista');
    const sel = doc.querySelector('select[name="selLocalizador"]');
    if (!form || !sel) return { ok: false, motivo: 'tela sem o campo Localizador' };
    const nomeOpcao = (t) => { t = norm(t); const ps = t.split(' - '); if (ps.length % 2 === 0) { const h = ps.length / 2, a = ps.slice(0, h).join(' - '); if (a === ps.slice(h).join(' - ')) return a; } return t; };
    const todos = [...sel.options].filter((o) => o.value);
    const mapa = nomesOrgao && nomesOrgao.size ? mapaLocalizadores(sel, [...nomesOrgao]) : new Map();
    const idsOrgao = new Set([...mapa.values()].flat());
    const doOrgao = todos.filter((o) => idsOrgao.has(o.value) || (nomesOrgao && (nomesOrgao.has(nomeOpcao(o.text)) || nomesOrgao.has(norm(o.text)))));
    const r1 = await contarComIds(form, doc, base, todos.map((o) => o.value));
    if (!doOrgao.length) return { ...r1, localizadoresOrgao: 0 };
    await sleep(PAUSA_MS);
    const r2 = await contarComIds(form, doc, base, doOrgao.map((o) => o.value));
    const semOpcao = [...nomesOrgao].filter((n) => !mapa.has(norm(n)));
    return { ...r2, todosLocalizadores: { registros: r1.registros ?? null, localizadores: todos.length }, localizadoresOrgao: doOrgao.length, nomesOrgao: nomesOrgao.size, nomesSemOpcao: semOpcao.length };
  }
  async function contarComIds(form, doc, base, ids) {
    let ou = null;
    for (const r of form.querySelectorAll('input[type=radio][name="operador"]')) {
      const l = r.id ? doc.querySelector(`label[for="${CSS.escape(r.id)}"]`) : null;
      if (/^\s*ou\s*$/i.test(r.value) || /^\s*ou\s*$/i.test((l && l.textContent) || (r.nextSibling && r.nextSibling.textContent) || '')) ou = r.value;
    }
    const params = camposDoForm(form, { definir: Object.assign({ selLocalizadoresSelecionados: ids.join(',') }, PAG0, ou ? { operador: ou } : {}) });
    params.delete('selLocalizador'); ids.forEach((id) => params.append('selLocalizador', id));
    const url = new URL(form.getAttribute('action') || base, base).href;
    const resp = await buscar(url, { method: 'POST', credentials: 'same-origin', body: params, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const buf = await resp.arrayBuffer();
    const m = (resp.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    const d = new DOMParser().parseFromString(new TextDecoder(m ? m[1].trim() : 'iso-8859-1').decode(buf), 'text/html');
    const caps = [...d.querySelectorAll('caption, .infraCaption')].map((c) => norm(c.textContent));
    const cap = caps.find((c) => /registro/i.test(c) && /processo/i.test(c)) || caps.find((c) => /registro/i.test(c)) || '';
    const n = (cap.match(/(\d[\d.]*)\s*registros?/i) || [])[1];
    return n ? { ok: true, registros: Number(n.replace(/\./g, '')), localizadores: ids.length, operadorOU: !!ou, legenda: cap.replace(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g, 'NUMPROC').slice(0, 120) }
      : { ok: false, motivo: 'total não encontrado na resposta', status: resp.status, operadorOU: !!ou, legendas: caps.slice(0, 3).map((c) => c.slice(0, 80)) };
  }

  // Lista "localizador × quantidade" a partir do que já foi lido (Localizadores do Órgão ou Painel inicial)
  function localizadoresComQuantidade(fontes) {
    let melhor = null;
    const num = (v) => /^\d{1,3}(\.\d{3})*$|^\d+$/.test(v || '');
    for (const f of fontes) for (const t of f.tabelas) {
      if (/origem|destino/i.test(t.cab.join(' '))) continue;   // tabela de regras de automação, não de localizadores
      let iN = t.cab.findIndex((h) => /localizador/i.test(h));
      if (iN < 0 && /localizador/i.test(t.titulo) && !/origem|destino/i.test(t.cab.join(' '))) iN = t.cab.findIndex((_, j) => t.linhas.filter((r) => num(r[j])).length < t.linhas.length * 0.3);
      if (iN < 0) continue;
      let iQ = -1;
      t.cab.forEach((_, j) => { if (j !== iN && t.linhas.filter((r) => num(r[j])).length >= t.linhas.length * 0.7) iQ = j; });
      if (iQ < 0) continue;
      const itens = t.linhas.map((r) => ({ nome: r[iN], qtd: Number(String(r[iQ]).replace(/\./g, '')) || 0 })).filter((x) => x.nome && x.qtd > 0);
      const completa = /todas as p/i.test(t.titulo);
      if (!melhor || (completa && !melhor.completa) || (completa === melhor.completa && itens.length > melhor.itens.length)) melhor = { itens, completa };
    }
    // v0.90: localizadores de gabinete, conclusão e juiz leigo são lidos primeiro; depois os demais, do maior para o menor.
    // (Até a v0.90 havia teto de linhas na coleta detalhada, que se esgotava nos localizadores de acervo.)
    const prio = (n) => (RX_LOC_PRIORITARIO.test(n) ? 0 : 1);
    return melhor ? melhor.itens.sort((a, b) => prio(a.nome) - prio(b.nome) || b.qtd - a.qtd) : [];
  }
  const RX_LOC_PRIORITARIO = /leigo|^\s*\((g|l)\)|\bgab\b|gabinete|conclus/i;

  // Opções do campo Localizador da Lista de Processos: texto "NOME - NOME" → id
  function idsLocalizador(doc) {
    const m = new Map();
    const sel = doc.querySelector('select[name="selLocalizador"]');
    if (!sel) return m;
    for (const o of sel.options) {
      if (!o.value) continue;
      const t = norm(o.text), h = (t.length - 3) / 2;
      m.set(Number.isInteger(h) && t.slice(0, h) === t.slice(h + 3) ? t.slice(0, h) : t, o.value);
    }
    return m;
  }

  // v0.40: opção do campo "Localizador" = "SIGLA - DESCRIÇÃO". Antes só se reconhecia "X - X" (sigla igual à descrição);
  // localizadores com descrição diferente (ex.: "Ag. decurso de prazo Diversos - Aguarda decurso de prazo Diversos") ficavam de fora
  // da contagem de ativos e da coleta detalhada. Agora cada opção vai para o nome (sigla) mais longo que a inicia.
  // Duas opções com a mesma sigla (ex.: "PROC ADV" duas vezes) ficam ambas no mesmo nome.
  function mapaLocalizadores(sel, nomes) {
    const m = new Map(), lista = [...new Set(nomes.map(norm))].filter(Boolean).sort((a, b) => b.length - a.length);
    if (!sel) return m;
    for (const o of sel.options) {
      if (!o.value) continue;
      const t = norm(o.text);
      const n = lista.find((x) => t === x || t.startsWith(x + ' - '));
      if (!n) continue;
      if (!m.has(n)) m.set(n, []);
      m.get(n).push(o.value);
    }
    return m;
  }

  const tabelaDeProcessos = (doc) => tabelas(doc)
    .filter((t) => t.linhas.some((r) => r.some((c) => RX_CNJ.test(c))))
    .sort((a, b) => b.total - a.total)[0] || null;

  function valorRadio100(form, doc) {
    const rs = [...form.querySelectorAll('input[type=radio][name="paginacao"]')];
    const v = rs.find((r) => /^100$/.test(r.value)); if (v) return v.value;   // valor exato primeiro; o rótulo só se o valor não disser
    for (const r of rs) {
      const l = r.id ? doc.querySelector(`label[for="${CSS.escape(r.id)}"]`) : null;
      if (/100/.test(r.value) || /100/.test((l && l.textContent) || (r.parentElement && r.parentElement.textContent) || '')) return r.value;
    }
    return null;
  }

  // Coleta detalhada: pesquisa a Lista de Processos por Localizador, um localizador por vez,
  // com as colunas Classe, Data Autuação, Último Evento, Nº Dias Situação e Situação.
  async function detalharProcessos(rLista, base, alvo, res) {
    const docLista = rLista.doc;
    const ids = mapaLocalizadores(docLista.querySelector('select[name="selLocalizador"]'), alvo.map((x) => x.nome));
    const form = docLista.getElementById('frmProcessoLista');
    if (!form || !ids.size) { res.avisos.push('Coleta detalhada: a tela Lista de Processos por Localizador não tem o campo de localizador esperado.'); return null; }
    const p100 = valorRadio100(form, docLista);
    const out = { porLocalizador: {}, total: 0, links: {} };
    let n = 0;
    const feitos = new Set();
    out.semOpcao = []; out.semTabela = [];
    for (const { nome, qtd: qtd0 } of alvo) {
      n++;
      if (feitos.has(norm(nome))) continue;   // mesma sigla repetida: as opções já foram lidas juntas
      feitos.add(norm(nome));
      const idsNome = ids.get(norm(nome));
      if (!idsNome) { out.semOpcao.push(nome); continue; }
      const qtd = alvo.filter((x) => norm(x.nome) === norm(nome)).reduce((a, x) => a + x.qtd, 0) || qtd0;
      const linhasNome = []; let tNome = null;
      for (const id of idsNome) {
      ui(`Processos por localizador ${n}/${alvo.length}: ${nome.slice(0, 40)}`);
      const pesquisa = () => enviar(form, base, {
        marcar: ['optchkcClasse', 'optDataAutuacao', 'optchkcUltimoEvento', 'optNdiasSituacao', 'chkStatusProcesso', 'optDataAudiencia', 'optJuizo'],
        definir: Object.assign({ selLocalizador: id, selLocalizadoresSelecionados: id }, PAG0, p100 ? { paginacao: p100 } : {})
      });
      let r = await pesquisa();
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      let t = tabelaDeProcessos(r.doc);
      // v1.19: em Campo Largo (coletor 72) um localizador com 7 processos voltou sem tabela e ficou fora da coleta, sem registro.
      // Agora a pesquisa é repetida uma vez; se ainda vier sem tabela, o caso entra no diagnóstico (sem números de processo).
      if (!t && out.total && qtd0 > 0) {
        await sleep(PAUSA_MS * 3);
        r = await pesquisa();
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        t = tabelaDeProcessos(r.doc);
        if (!t) { const d = respostaDiag(r); out.semTabela.push({ nome, qtd: qtd0, status: d.status, titulo: d.titulo, mensagens: d.mensagens, tabelas: d.tabelas, legenda: (() => { const lg = legendaRegistros(r.doc); return lg ? lg.registros ?? null : null; })() }); }
        else out.repetidas = (out.repetidas || 0) + 1;
      }
      linksProcessos(r.doc, r.url || base, out.links);
      if (!t) {
        if (!out.total) {
          res.fontes.push({ acao: 'lista_teste', nome: 'Teste da Lista de Processos (resposta sem processos)', titulo: norm(r.doc.title),
            tabelas: tabelas(r.doc), formularios: formularios(r.doc), botoes: botoes(r.doc) });
          res.avisos.push('Coleta detalhada: a pesquisa da Lista de Processos por Localizador não retornou processos. Se persistir, comunique a equipe responsável pela extensão.');
          return null;
        }
        continue;
      }
      const linhas = [...t.linhas];
      // Páginas seguintes: pelo seletor de páginas, ou tentando 1, 2, 3… (o eproc conta a partir de 0) enquanto vierem processos novos
      const pag = r.doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || r.doc.querySelector('select[name^="selInfraPaginacao"]');
      const vals = pag && pag.options.length > 1 ? [...pag.options].map((o) => o.value).slice(1)
        : (linhas.length < qtd ? paginasSeguintes() : []);
      const vistos = new Set(linhas.map((l) => (l.join(' ').match(RX_CNJ) || [''])[0]));
      for (const v of vals) {
        if (linhas.length >= qtd) break;
        await sleep(PAUSA_MS);
        const f = r.doc.getElementById('frmProcessoLista') || form;
        r = await enviar(f, base, { definir: { hdnInfraPaginaAtual: v, selInfraPaginacaoSuperior: v, selInfraPaginacaoInferior: v } });
        linksProcessos(r.doc, r.url || base, out.links);
        const tt = tabelaDeProcessos(r.doc);
        const novas = tt ? tt.linhas.filter((l) => { const n = (l.join(' ').match(RX_CNJ) || [''])[0]; if (!n || vistos.has(n)) return false; vistos.add(n); return true; }) : [];
        if (!novas.length) break;
        linhas.push(...novas);
        if (tt.linhas.length < t.linhas.length) break;   // página incompleta = última página
      }
      tNome = tNome || t;
      const vistosNome = new Set(linhasNome.map((l) => (l.join(' ').match(RX_CNJ) || [''])[0]));
      for (const l of linhas) { const k = (l.join(' ').match(RX_CNJ) || [''])[0]; if (!k || !vistosNome.has(k)) { vistosNome.add(k); linhasNome.push(l); } }
      await sleep(PAUSA_MS);
      }
      if (!tNome) continue;
      out.porLocalizador[nome] = { qtd, cab: tNome.cab, linhas: linhasNome };
      out.total += linhasNome.length;
    }
    if (out.semOpcao.length) res.avisos.push(`Coleta detalhada: ${out.semOpcao.length} localizador(es) não encontrado(s) no campo “Localizador” da Lista de Processos: ${out.semOpcao.slice(0, 5).join('; ')}${out.semOpcao.length > 5 ? '…' : ''}.`);
    return out;
  }

  // ---------- Outras telas do eproc, usadas só para validar os painéis (v0.12) ----------
  // Só são abertas telas cujo código "acao" indica consulta e que não tenham palavra de alteração.
  // Telas de cadastro, designação ou movimentação nunca são abertas.
  const RX_LEITURA = /listar|lista|consult|relatorio|pesquis|agenda|pauta|painel|estatistic|historico|visualizar|calendario/i;
  const RX_ESCRITA = /agendar|pautar|cadastr|alterar|editar|excluir|incluir|remover|desativ|reativ|gerar|enviar|assinar|juntar|movimentar|baixar|lancar|lancamento|salvar|importar|migrar|redistribu|cancelar|redesign|designar|confirmar|apagar|atualizar|processar|executar|transferir|vincular|liberar|bloquear|logout|sair|trocar|upload|download|imprimir|exportar|selecionar|intimar|citar|expedir|remeter|devolver|distribuir|sortear|publicar|registrar|finalizar|encerrar|iniciar|abrir|fechar|redirecion|login|senha|controlar|marcar|desmarcar|copiar|clonar|duplicar|nova|novo|bloco/i;
  // Matérias fora da competência dos Juizados Especiais Cíveis (telas ignoradas)
  const RX_INCOMPATIVEL = /execu[cç][aã]o[\s_]*fiscal|execucao_fiscal|\bcda\b|d[ií]vida ativa|precat[oó]ri|\brpv\b|j[uú]ri\b|juri_|inf[aâ]ncia|infancia|fam[ií]lia|familia|execu[cç][aã]o[\s_]*penal|execucao_penal|\bseeu\b|fal[eê]ncia|recupera[cç][aã]o judicial|medidas? protetiva|turma recursal|sess[aã]o de julgamento|pauta de julgamento|ac[oó]rd[aã]o|cust[oó]dia|pris[aã]o|mandado de pris|\bbnmp\b|laudo|per[ií]cia|perito|exame|previdenci/i;
  // Telas de audiência que interessam (pauta, relatório, lista a realizar, calendário)
  const RX_TELA_AUD = /audi[eê]ncia|audiencia/i;
  const RX_TELA_AUD_FORA = /agenda_?padrao|agendapadrao|sala|virtual_proposta|parte_?ausente|intervalo|bloco|portal|calendario/i;
  // Telas com os magistrados da unidade (associação ao juízo e regime de colaboração)
  const ACOES_MAGISTRADOS = ['juizo_magistrado', 'afastamento_magistrado_listar'];
  // v0.92: sem teto (antes: 3.000 linhas de pauta, 40 páginas por situação do Relatório Geral, 350 processos com eventos lidos por coleta)
  const MAX_PAG_RG = Infinity;
  const MAX_EVENTOS = Infinity;       // todos os processos-alvo têm os eventos lidos; os já lidos e válidos vêm do cache
  const INTERVALO_EVENTOS_H = 12;     // leitura de eventos no máximo a cada 12 horas por unidade
  const PAUSA_EVENTO_MS = 400;

  const ehLeitura = (acao) => RX_LEITURA.test(acao) && !RX_ESCRITA.test(acao);
  const dataBR = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const mascarar = (s) => String(s || '').replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC').replace(/\d{20}/g, 'NUMPROC');

  // Itens do menu da página aberta: texto, grupo e código "acao" (sem o restante do endereço)
  function mapearMenu() {
    const vistos = new Map();
    for (const a of document.querySelectorAll('a[href*="acao="]')) {
      const h = (a.getAttribute('href') || '').replace(/&amp;/g, '&');
      const m = h.match(/[?&]acao=([a-zA-Z_0-9/]+)/);
      if (!m || vistos.has(m[1])) continue;
      const texto = norm(a.textContent).replace(/\s*arrow_drop_down\s*/g, ' ').trim();
      if (!texto) continue;
      vistos.set(m[1], { acao: m[1], texto: texto.slice(0, 80) });
    }
    return [...vistos.values()];
  }

  // Resumo de uma resposta para o diagnóstico: título, mensagens do sistema, tabelas e endereços AJAX citados nos scripts
  function respostaDiag(r) {
    const d = r.doc;
    // .invalid-feedback são modelos de validação que ficam escondidos na página: só contam se o campo estiver marcado como inválido
    const msgs = [...d.querySelectorAll('#divInfraExcecao, .infraExcecao, .infraException, .alert, #divInfraMensagens, .msgErro, .msg-erro, .invalid-feedback')]
      .filter((e) => !oculto(e, d.body) && (!e.matches('.invalid-feedback') || (e.parentElement && e.parentElement.querySelector('.is-invalid')) || e.closest('.was-validated')))
      .map((e) => norm(e.textContent)).filter((t) => t && t.length < 300).slice(0, 5).map((t) => mascarar(t).replace(/\d/g, '9'));
    const scripts = [...d.querySelectorAll('script:not([src])')].map((s) => s.textContent).join('\n');
    const ajax = [...new Set((scripts.match(/acao_ajax=[a-zA-Z_0-9]+|controlador_ajax\.php\?acao=[a-zA-Z_0-9]+|acao=[a-zA-Z_0-9]+/g) || []))].slice(0, 25);
    const txt = r.txt || '';
    return { status: r.status, titulo: norm(d.title).slice(0, 100), tamanho: txt.length, json: /^\s*[\[{]/.test(txt), mensagens: msgs,
      tabelas: tabelas(d).slice(0, 6).map((t) => ({ cab: t.cab.slice(0, 15), linhas: t.total })), ajax };
  }

  // Trechos dos scripts da tela que citam endereços de consulta (código do eproc, sem dados de processo).
  // Só são registrados no diagnóstico; a extensão NÃO chama esses endereços.
  function trechosScript(doc, rx = /acao_ajax=|controlador_ajax|\.submit\(|acao=relatorio_geral/) {
    const out = [];
    for (const sc of doc.querySelectorAll('script:not([src])')) {
      const t = sc.textContent || '';
      const re = new RegExp(rx.source, 'g'); let m;
      while ((m = re.exec(t)) && out.length < 8) {
        const tr = t.slice(Math.max(0, m.index - 350), m.index + 450).replace(/hash=[0-9a-f]+/gi, 'hash=X').replace(/\d{10,}/g, 'N').replace(/\s+/g, ' ');
        if (!out.some((o) => o.includes(tr.slice(300, 400)))) out.push(tr);
        re.lastIndex = m.index + 450;
      }
    }
    return out;
  }

  // Pares de campos de período (início/fim) de um formulário
  function paresPeriodo(form) {
    const ins = [...form.querySelectorAll('input')].filter((el) => el.name && !/^(checkbox|radio|submit|button)$/i.test(el.type || ''));
    const ehData = (el) => /dt|dta|dth|data|periodo/i.test(el.name);
    const ini = ins.filter((el) => ehData(el) && /ini|inicio|inicial/i.test(el.name));
    const fins = ins.filter((el) => ehData(el) && /fim|final|termino|ate/i.test(el.name));
    const prefixo = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };
    return ini.map((a) => ({ ini: a.name, fim: (fins.map((f) => [f, prefixo(a.name, f.name)]).sort((x, y) => y[1] - x[1])[0] || [{}])[0].name || null,
      escondido: (a.type || '').toLowerCase() === 'hidden', iso: (a.type || '').toLowerCase() === 'date' }));
  }

  // Lê itens de pauta de uma resposta JSON (calendário/AJAX): data/hora, processo, tipo e situação
  function itensDeJson(txt) {
    let j; try { j = JSON.parse(txt); } catch (_) { return null; }
    const arr = Array.isArray(j) ? j : (j && (j.data || j.aaData || j.eventos || j.events || j.registros)) || null;
    if (!Array.isArray(arr)) return { chaves: j && typeof j === 'object' ? Object.keys(j).slice(0, 15) : [], linhas: [] };
    const linhas = arr.map((o) => {
      const vals = typeof o === 'object' && o ? Object.entries(o) : [];
      const s = (rx) => { const e = vals.find(([k]) => rx.test(k)); return e ? String(e[1] ?? '') : ''; };
      const todos = vals.map(([, v]) => String(v ?? '')).join(' | ');
      const proc = (todos.match(RX_CNJ) || todos.match(/\b\d{20}\b/) || [''])[0];
      let dt = s(/^start$|inicio|data|dth|hora/i);
      const iso = dt.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
      if (iso) dt = `${iso[3]}/${iso[2]}/${iso[1]} ${iso[4]}:${iso[5]}`;
      return [proc, dt, s(/tipo|title|titulo|descri/i).replace(new RegExp(RX_CNJ.source, 'g'), '').replace(/\b\d{20}\b/g, '').replace(/^[\s\-–|:]+/, '').slice(0, 120), s(/situa|status/i).slice(0, 60)];
    });
    return { chaves: arr[0] && typeof arr[0] === 'object' ? Object.keys(arr[0]).slice(0, 20) : [], linhas };
  }

  // Ajusta campos de órgão/juízo/vara e "consultar por" para a unidade
  function camposUnidade(form, orgao, definir) {
    if (!orgao) return;
    const nomes = [orgao.nome, orgao.nome.replace(/^ju[ií]zo d[aeo]s?\s+/i, '')].map((t) => norm(t).toLowerCase());
    for (const sel of form.querySelectorAll('select')) {
      if (!sel.name) continue;
      if (/orgao|juizo|vara/i.test(sel.name)) {
        const o = [...sel.options].find((x) => x.value && nomes.includes(norm(x.text).toLowerCase())) ||
          [...sel.options].find((x) => x.value && nomes.some((n) => norm(x.text).toLowerCase().includes(n)));
        if (o) definir[sel.name] = o.value;
      } else if (/consultarpor/i.test(sel.name)) {
        const o = [...sel.options].find((x) => /vara|[óo]rg[ãa]o/i.test(x.text));
        if (o) definir[sel.name] = o.value;
      }
    }
  }

  // Nomes de conciliadores e juízes leigos nas listas de seleção da tela (só leitura das opções; ficam só no navegador)
  function pessoasDaTela(doc) {
    const out = [];
    for (const el of doc.querySelectorAll('select')) {
      const id = el.id || el.name || '';
      let rot = '';
      if (el.id) { const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) rot = norm(l.textContent); }
      if (!/concilia|leig/i.test(id + ' ' + rot)) continue;
      const nomes = [...el.options].map((o) => norm(o.text)).filter((t) => t && !/^(selecion|todos|todas|--|==)/i.test(t) && t.length > 3);
      if (nomes.length) out.push({ campo: id, rotulo: rot, papel: /leig/i.test(id + ' ' + rot) && /concilia/i.test(id + ' ' + rot) ? 'leigo/conciliador' : /leig/i.test(id + ' ' + rot) ? 'leigo' : 'conciliador', nomes: [...new Set(nomes)].slice(0, 80) });
    }
    return out;
  }

  // Pauta de audiências: tenta os formulários de pesquisa da tela (hoje até +90 dias) e, se houver, o calendário (AJAX)
  // v0.44: pauta pela própria tela — preenche o período no formulário de pesquisa da tela e clica em pesquisar
  async function audienciasPelaTela(url, item, orgao, ini, fim, opc = {}) {
    const q = await abrirTelaQuadro(url);
    try {
      const formsTela = opc.formsTela ? formsDiag(q.doc) : null;
      const forms = [...q.doc.querySelectorAll('form')].filter((f) => {
        const act = ((f.getAttribute('action') || '').match(/acao=([a-zA-Z_0-9/]+)/) || [])[1] || '';
        return !/pesquisa_rapida|pesquisarapida|lote|prefer|leigo_conciliador|atribu|alterar|cadastr/i.test(act + ' ' + f.id) && paresPeriodo(f).length;
      });
      const form = forms[0];
      if (!form) return { ok: false, diag: { modo: 'pela tela', motivo: 'formulário com período não encontrado' } };
      const fsel = form.id ? '#' + CSS.escape(form.id) : null;
      const prep = (d) => {
        const f = fsel ? d.querySelector(fsel) : d.querySelector('form'); if (!f) return;
        for (const p of paresPeriodo(f)) {
          for (const [nome, dt] of [[p.ini, ini], [p.fim, fim]]) {
            if (!nome) continue;
            const el = f.elements[nome], iso = el && (el.type || '').toLowerCase() === 'date';
            preencher(d, nome, iso ? dt.toISOString().slice(0, 10) : dataBR(dt));
            if (f.elements['hdn' + nome]) preencher(d, 'hdn' + nome, dataBR(dt));
          }
        }
        unidadeNoQuadro(d, f, orgao);
      };
      const rot = opc.rotulo || 'Pauta de audiências';
      ui(`${rot}: ${item.texto.slice(0, 40)} (pela tela)…`);
      const r = await pesquisarNoQuadro(q, { preparar: prep, botaoForm: fsel, maxPaginas: opc.maxPaginas || 30, rotulo: rot, vazioPorRecarga: !!opc.vazioPorRecarga, contarLinhas: true });
      return { ok: r.ok, vazio: !!r.vazio, incompleta: !!r.incompleta, cab: r.cab || [], linhas: r.linhas || [], registros: r.registros ?? null, paginas: r.paginas || 0, formsTela,
        diag: { modo: 'pela tela', botao: r.botao || null, linhas: r.linhas ? r.linhas.length : 0, vazio: !!r.vazio, vazioInferido: !!r.vazioInferido, motivo: r.motivo || null, alertas: r.alertas || alertasDoQuadro(q) || null, resposta: r.resposta || null } };
    } finally { q.fechar(); }
  }
  // v0.46: pauta completa pelo Relatório de Audiências do menu Audiência, em janelas de 90 dias (o período que a tela já aceitou):
  // futuras — de hoje até a última audiência designada (no máximo 2 anos) — e passadas — últimos 12 meses (realizadas, canceladas…).
  // Guarda só processo, magistrado, conciliador/juiz leigo, data/hora, tipo, situação e sala (sem observação nem depoentes).
  const RX_TELA_REL_AUD = /relat[oó]rio\s+de\s+audi[eê]ncias|relatorioaudiencias|audiencia_relatorio/i;
  const RX_COL_AUD_FORA = /observa|depoent|testemunh|parte|autor|r[eé]u\b|advog|procurad/i;
  const JANELA_AUD = 90, MAX_JANELAS_FUT = Infinity, JANELAS_PASS = 4, MAX_PAG_AUD = Infinity;   // v0.92: futuras até a primeira janela vazia, sem teto
  async function pautaPeloRelatorio(itensMenu, orgao) {
    const cands = itensMenu.filter((i) => RX_TELA_REL_AUD.test(i.texto + ' ' + i.acao));
    if (!cands.length) return { ok: false, motivo: 'o menu não tem o Relatório de Audiências' };
    const dia0 = new Date(); dia0.setHours(0, 0, 0, 0);
    const mais = (d, n) => new Date(d.getTime() + n * 864e5);
    const tentadas = [];
    for (const it of cands) {
      const url = linkDe(it.acao); if (!url) continue;
      const out = { ok: false, acao: it.acao, tela: it.texto, janelas: [], cab: [], linhas: [], formsTela: null };
      let idx = null; const vistos = new Set();
      const juntar = (pt) => {
        if (!pt.cab || !pt.cab.length) return;
        if (!idx) { idx = pt.cab.map((h, j) => j).filter((j) => !RX_COL_AUD_FORA.test(pt.cab[j])); out.cab = idx.map((j) => pt.cab[j]); }
        for (const l of pt.linhas) { const r = idx.map((j) => String(l[j] || '').slice(0, 160)); const k = r.join('|'); if (!vistos.has(k)) { vistos.add(k); out.linhas.push(r); } }
      };
      const janela = async (ini, fim, sentido, n) => {
        checar(); await sleep(PAUSA_MS);
        let pt;
        try { pt = await audienciasPelaTela(url, it, orgao, ini, fim, { maxPaginas: MAX_PAG_AUD, rotulo: `Audiências ${sentido} ${dataBR(ini)} a ${dataBR(fim)}`, formsTela: !out.formsTela, vazioPorRecarga: true }); }
        catch (e) { if (/sessão/.test(e.message) || parar) throw e; pt = { ok: false, linhas: [], diag: { motivo: e.message } }; }
        if (pt.formsTela) out.formsTela = pt.formsTela;
        out.janelas.push({ sentido, n, ini: dataBR(ini), fim: dataBR(fim), ok: !!pt.ok, vazio: !!pt.vazio, linhas: pt.linhas.length, registros: pt.registros ?? null, paginas: pt.paginas || 0, incompleta: !!pt.incompleta, motivo: pt.diag && pt.diag.motivo || null, alertas: pt.diag && pt.diag.alertas || null,
          vazioInferido: !!(pt.diag && pt.diag.vazioInferido), resposta: pt.diag && pt.diag.resposta ? { titulo: pt.diag.resposta.titulo, mensagens: (pt.diag.resposta.mensagens || []).map(mascararTexto), tabelas: pt.diag.resposta.tabelas, contadorZero: pt.diag.resposta.contadorZero } : null });
        if (pt.ok) juntar(pt);
        return pt;
      };
      // futuras: janelas seguidas a partir de hoje; para na primeira janela vazia depois de achar audiências (ou em duas vazias)
      let achou = false, vazias = 0;
      for (let k = 0; k < MAX_JANELAS_FUT; k++) {
        const ini = mais(dia0, k * JANELA_AUD), fim = mais(ini, JANELA_AUD - 1);
        const pt = await janela(ini, fim, 'futuras', k + 1);
        if (!pt.ok) break;
        if (pt.linhas.length) { achou = true; vazias = 0; } else if (achou || ++vazias >= 2) break;
      }
      const okFut = out.janelas.some((j) => j.ok);
      if (!okFut) { tentadas.push({ tela: it.texto, acao: it.acao, janelas: out.janelas }); continue; }   // esta tela não pesquisou: tenta a próxima
      // passadas: últimos 12 meses, até ontem
      for (let k = 1; k <= JANELAS_PASS; k++) {
        const fim = mais(dia0, -1 - (k - 1) * JANELA_AUD), ini = mais(fim, -(JANELA_AUD - 1));
        const pt = await janela(ini, fim, 'passadas', k);
        if (!pt.ok) break;
      }
      const jf = out.janelas.filter((j) => j.sentido === 'futuras'), jp = out.janelas.filter((j) => j.sentido === 'passadas');
      out.ok = true;
      out.periodoFuturas = jf.length ? [jf[0].ini, jf[jf.length - 1].fim] : null;
      out.periodoPassadas = jp.length ? [jp[jp.length - 1].ini, jp[0].fim] : null;
      out.completaFuturas = jf.every((j) => j.ok && !j.incompleta) && (jf[jf.length - 1].linhas === 0 || jf.length < MAX_JANELAS_FUT);
      out.completaPassadas = jp.length === JANELAS_PASS && jp.every((j) => j.ok && !j.incompleta);
      out.outrasTelas = tentadas;
      out.consultadaEm = new Date().toISOString();
      return out;
    }
    return { ok: false, motivo: 'o Relatório de Audiências não pesquisou (ver janelas)', tentadas };
  }
  // v0.47: Calendário de Audiências (menu Audiência), para conferir a agenda. A tela é aberta no quadro de consulta e o
  // calendário que ela mesma desenha é lido. Só se usam os botões de navegação e de visualização do calendário
  // (próximo / mês / semana / lista); nunca se clica num dia ou numa audiência (isso abriria cadastro ou alteração).
  const RX_TELA_CAL = /calend[aá]rio/i;
  const SEL_CAL_PROX = '.fc-next-button, .fc-button-next, button[aria-label="next"], button[title="Próximo"], button[title="Next"]';
  const SEL_CAL_MES = '.fc-dayGridMonth-button, .fc-month-button, .fc-button-month';
  const MAX_PASSOS_CAL = Infinity;   // v0.92: avança até a data-limite (ou até a vista parar de mudar)
  // script na própria página do quadro: eventos já carregados pelo calendário (FullCalendar 3 via jQuery; 4+ por objeto global)
  function eventosDoCalendario(q) {
    try {
      const d = q.doc; if (!d) return null;
      const sc = d.createElement('script');
      sc.textContent = '(function(){var o=[],v="";try{if(window.jQuery&&jQuery.fn&&jQuery.fn.fullCalendar){v="fc3";jQuery(".fc").each(function(){try{(jQuery(this).fullCalendar("clientEvents")||[]).forEach(function(e){o.push({s:e.start&&e.start.format?e.start.format("YYYY-MM-DDTHH:mm"):String(e.start||""),t:String(e.title||"").slice(0,120),c:String(e.className||"")})})}catch(_){}})}' +
        'if(!o.length){for(var k in window){try{var c=window[k];if(c&&typeof c.getEvents==="function"&&typeof c.changeView==="function"){v="fc4+";c.getEvents().forEach(function(e){var s=e.start;o.push({s:s?(s.getFullYear()+"-"+("0"+(s.getMonth()+1)).slice(-2)+"-"+("0"+s.getDate()).slice(-2)+"T"+("0"+s.getHours()).slice(-2)+":"+("0"+s.getMinutes()).slice(-2)):"",t:String(e.title||"").slice(0,120),c:(e.classNames||[]).join(" ")})});break}}catch(_){}}}}catch(_){}' +
        'document.documentElement.setAttribute("data-painel-cal",JSON.stringify({v:v,e:o}))})();';
      (d.head || d.documentElement).appendChild(sc); sc.remove();
      const r = JSON.parse(d.documentElement.getAttribute('data-painel-cal') || 'null');
      d.documentElement.removeAttribute('data-painel-cal');
      return r;
    } catch (_) { return null; }
  }
  // eventos desenhados na tela, por dia (FullCalendar 4+: células com data-date; lista: cabeçalho do dia seguido das linhas)
  function eventosDaTelaCal(doc) {
    const out = [];
    const titulo = (el) => norm((el.querySelector('.fc-event-title, .fc-title, .fc-list-event-title, .fc-list-item-title') || el).textContent).slice(0, 120);
    const hora = (el) => (norm((el.querySelector('.fc-event-time, .fc-time, .fc-list-event-time, .fc-list-item-time') || {}).textContent || '').match(/\d{1,2}[:h]\d{2}/) || [''])[0].replace('h', ':');
    for (const cel of doc.querySelectorAll('.fc-daygrid-day[data-date], .fc-timegrid-col[data-date]')) {
      const dia = cel.getAttribute('data-date');
      for (const ev of cel.querySelectorAll('.fc-event, .fc-daygrid-event, .fc-timegrid-event')) out.push({ s: `${dia}T${hora(ev) || '00:00'}`, t: titulo(ev), dom: true });
      const mais = cel.querySelector('.fc-daygrid-more-link, .fc-more'); const n = mais ? +((mais.textContent.match(/\d+/) || [0])[0]) : 0;
      for (let i = 0; i < n; i++) out.push({ s: `${dia}T00:00`, t: '(+ mais)', dom: true, mais: true });
    }
    let dia = null;
    for (const tr of doc.querySelectorAll('.fc-list-day, .fc-list-heading, .fc-list-event, .fc-list-item')) {
      if (tr.matches('.fc-list-day, .fc-list-heading')) { dia = tr.getAttribute('data-date'); continue; }
      if (dia) out.push({ s: `${dia}T${hora(tr) || '00:00'}`, t: titulo(tr), dom: true });
    }
    return out;
  }
  const datasDaVistaCal = (doc) => [...doc.querySelectorAll('[data-date]')].map((e) => e.getAttribute('data-date')).filter((x) => /^\d{4}-\d{2}-\d{2}/.test(x)).sort();
  async function calendarioPelaTela(itensMenu, limite) {
    const it = itensMenu.find((i) => RX_TELA_CAL.test(i.texto + ' ' + i.acao) && /audi/i.test(i.texto + ' ' + i.acao) && ehLeitura(i.acao));
    if (!it) return { ok: false, motivo: 'o menu não tem o Calendário de Audiências' };
    const url = linkDe(it.acao); if (!url) return { ok: false, motivo: 'link do Calendário de Audiências não encontrado' };
    const q = await abrirTelaQuadro(url);
    const out = { ok: false, tela: it.texto, acao: it.acao, versao: null, fonte: null, passos: 0, eventos: [], diag: {} };
    try {
      let doc = q.doc;
      // espera o calendário aparecer (até 20 s)
      for (let i = 0; i < 40 && !doc.querySelector('.fc, .fc-view, [data-date]'); i++) { await sleep(500); doc = q.doc; }
      out.diag.formsTela = formsDiag(doc);
      out.diag.temFullCalendar = !!doc.querySelector('.fc');
      out.diag.botoesCalendario = [...doc.querySelectorAll('.fc-button, .fc-toolbar button')].map((b) => (b.className.match(/fc-[a-zA-Z]+-button|fc-button-[a-z]+/) || [textoBotao(b)])[0]).slice(0, 20);
      out.diag.classesVista = [...new Set([...doc.querySelectorAll('[class*="fc-"]')].flatMap((e) => [...e.classList]).filter((c) => /^fc-(view|dayGrid|timeGrid|list|month|agenda|basic)/.test(c)))].slice(0, 15);
      if (!out.diag.temFullCalendar) { out.motivo = 'a tela não desenhou um calendário reconhecível'; return out; }
      await sleep(1500);
      // visão de mês, quando houver (menos passos)
      const bMes = doc.querySelector(SEL_CAL_MES);
      if (bMes && !bMes.classList.contains('fc-button-active') && !bMes.classList.contains('fc-state-active')) { bMes.click(); await sleep(2000); }
      const lim = (limite || new Date(Date.now() + 180 * 864e5)).toISOString().slice(0, 10);
      const vistos = new Map(), porDia = new Map();
      let semMudar = 0, ultAssin = '', soMais = 0;
      for (let k = 0; k < MAX_PASSOS_CAL; k++) {
        checar();
        // espera os eventos da vista estabilizarem (o calendário busca os eventos do período sozinho)
        let ant = -1, est = 0;
        for (let i = 0; i < 20 && est < 2; i++) { await sleep(600); const n = q.doc.querySelectorAll('.fc-event, .fc-list-event, .fc-list-item, .fc-daygrid-more-link, .fc-more').length; est = n === ant ? est + 1 : 0; ant = n; }
        doc = q.doc;
        const pg = eventosDoCalendario(q);
        if (pg && pg.v) out.versao = pg.v;
        const evs = pg && pg.e && pg.e.length ? pg.e : eventosDaTelaCal(doc);
        if (!out.fonte && evs.length) out.fonte = pg && pg.e && pg.e.length ? 'eventos carregados pelo calendário' : 'calendário desenhado na tela';
        // o mesmo dia pode aparecer em duas vistas (dias do mês vizinho): por dia fica a maior contagem de uma mesma vista
        const naVista = new Map();
        for (const e of evs) { const dia = String(e.s).slice(0, 10); naVista.set(dia, (naVista.get(dia) || 0) + 1); if (!e.mais) { const kk = `${e.s}|${e.t}`; if (!vistos.has(kk)) vistos.set(kk, e); } }
        for (const [dia, n] of naVista) porDia.set(dia, Math.max(porDia.get(dia) || 0, n));
        const ds = datasDaVistaCal(doc);
        out.passos = k + 1;
        if (k === 0) out.diag.primeiraVista = { de: ds[0] || null, ate: ds[ds.length - 1] || null, eventos: evs.length };
        if (ds.length && ds[ds.length - 1] >= lim) break;
        const assin = ds.join(',');
        if (assin === ultAssin) { if (++semMudar >= 2) break; } else semMudar = 0;
        ultAssin = assin;
        const prox = doc.querySelector(SEL_CAL_PROX);
        if (!prox) { out.diag.semBotaoProximo = true; break; }
        prox.click();
        await sleep(800);
      }
      out.eventos = [...vistos.values()].map((e) => ({ s: String(e.s).slice(0, 16), t: String(e.t || '') }));
      out.porDia = Object.fromEntries([...porDia.entries()].sort());
      out.soContadorMais = Math.max(0, [...porDia.values()].reduce((a, n) => a + n, 0) - out.eventos.length);
      out.ok = true; out.limite = lim;
      return out;
    } finally { q.fechar(); }
  }
  async function consultarAudiencias(item, r0, base, orgao, periodo) {
    const hoje = periodo ? periodo[0] : new Date(), fim = periodo ? periodo[1] : new Date(Date.now() + 90 * 864e5);
    const out = { acao: item.acao, texto: item.texto, periodo: [dataBR(hoje), dataBR(fim)], tentativas: [], cab: [], linhas: [] };
    out.scripts = trechosScript(r0.doc);
    out.pessoas = pessoasDaTela(r0.doc);
    out.tabelasTela = tabelas(r0.doc).slice(0, 3).map((t) => ({ cab: t.cab, total: t.total, linhas: t.linhas.slice(0, 200) }));
    for (const form of r0.doc.querySelectorAll('form')) {
      const act = ((form.getAttribute('action') || '').match(/acao=([a-zA-Z_0-9]+)/) || [])[1] || '';
      // só o formulário de pesquisa da própria tela (nunca formulários de atribuição/alteração)
      if (/pesquisa_rapida|lote|prefer/i.test(act + ' ' + form.id) || (act && act !== item.acao)) continue;
      const pares = paresPeriodo(form).filter((p) => !p.escondido);
      if (!pares.length) continue;
      for (const fmtEsc of ['br', 'iso']) {
        const definir = Object.assign({}, PAG0);
        for (const p of pares) {
          const f = (d) => p.iso ? d.toISOString().slice(0, 10) : dataBR(d);
          definir[p.ini] = f(hoje); if (p.fim) definir[p.fim] = f(fim);
          for (const [nome, d] of [[p.ini, hoje], [p.fim, fim]]) {
            if (!nome) continue;
            const h = form.querySelector(`input[type=hidden][name="hdn${nome}"]`);
            if (h) definir[h.name] = fmtEsc === 'iso' ? d.toISOString().slice(0, 10) : dataBR(d);
          }
        }
        camposUnidade(form, orgao, definir);
        const p100 = valorRadio100(form, r0.doc); if (p100) definir.paginacao = p100;
        let r;
        try { r = await enviar(form, base, { definir }); } catch (e) { out.tentativas.push({ form: form.id, erro: e.message }); break; }
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        const diag = respostaDiag(r);
        out.tentativas.push({ form: form.id, campos: Object.keys(definir).filter((k) => !/Pagina/.test(k)), formatoEscondido: fmtEsc, ...diag });
        const js = diag.json ? itensDeJson(r.txt) : null;
        if (js && js.linhas.length) { out.cab = ['Processo', 'Data/Hora', 'Tipo', 'Situação']; out.linhas = js.linhas; out.fonte = 'json'; return out; }
        const t = tabelaDeProcessos(r.doc);
        if (t) {
          const lg = legendaRegistros(r.doc);
          const pg = await paginar(r, form, base, t, { definir }, lg.registros);
          Object.assign(out, { cab: t.cab, linhas: pg.linhas, paginas: pg.paginas, fonte: 'tabela', ...lg });
          return out;
        }
        await sleep(PAUSA_MS);
        if (!form.querySelector('input[type=hidden][name^="hdn"][name*="eriodo"]')) break;   // só repete com outro formato se houver campo escondido de período
      }
    }
    // v0.44: o envio direto não trouxe a pauta: a mesma pesquisa pela própria tela
    try {
      const pt = await audienciasPelaTela(base, item, orgao, hoje, fim);
      out.tentativas.push(pt.diag);
      if (pt.ok) Object.assign(out, { cab: pt.cab, linhas: pt.linhas, registros: pt.registros, paginas: pt.paginas, fonte: 'pela tela' });
    } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.tentativas.push({ modo: 'pela tela', erro: e.message }); }
    return out;
  }

  // Colunas que interessam ao cálculo de tempo (processo, autuação, baixa, evento, classe, situação)
  function colunasUteis(cab, linhas) {
    const iP = cab.findIndex((_, j) => linhas.filter((r) => RX_CNJ.test(r[j] || '')).length >= linhas.length * 0.6);
    const idx = cab.map((h, j) => j).filter((j) => j === iP || /autua|baixa|arquiv|evento|classe|situa|distribu|data/i.test(cab[j]));
    return { cab: idx.map((j) => cab[j]), linhas: linhas.map((r) => idx.map((j) => j === iP ? ((r[j] || '').match(RX_CNJ) || [''])[0] : String(r[j] || '').slice(0, 160))) };
  }

  // Campos como o navegador envia numa pesquisa SEM filtros: campos escondidos e só os filtros preenchidos.
  // (Enviar todos os campos fazia o eproc entender filtros vazios, ex.: "Processo relacionado é obrigatório".)
  function paramsMinimos(form, ajustes = {}) {
    const p = new URLSearchParams();
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      const tipo = (el.type || '').toLowerCase();
      if (['submit', 'button', 'image', 'reset', 'file'].includes(tipo)) continue;
      if (tipo === 'hidden') { p.append(el.name, el.getAttribute('value') ?? ''); continue; }
      if (oculto(el, form) && !ajustes.incluirOcultos) continue;
      if (tipo === 'checkbox' || tipo === 'radio') { if (el.hasAttribute('checked')) p.append(el.name, el.value || 'on'); continue; }
      if (el.tagName === 'SELECT') { [...el.options].filter((o) => o.hasAttribute('selected') && o.value && !/^selecione/i.test(o.text)).forEach((o) => p.append(el.name, o.value)); continue; }
      const v = el.getAttribute('value') ?? el.textContent ?? '';
      if (v.trim()) p.append(el.name, v);
    }
    for (const [k, v] of Object.entries(ajustes.definir || {})) p.set(k, v);
    for (const [k, vs] of Object.entries(ajustes.multi || {})) { p.delete(k); vs.forEach((v) => p.append(k, v)); }
    return p;
  }
  async function enviarMinimo(form, base, ajustes) {
    const url = new URL(form.getAttribute('action') || base, base).href;
    const r = await buscar(url, { method: 'POST', credentials: 'same-origin', body: paramsMinimos(form, ajustes), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const buf = await r.arrayBuffer();
    const m = (r.headers.get('content-type') || '').match(/charset=([^;]+)/i);
    let txt = new TextDecoder(m ? m[1].trim() : 'iso-8859-1').decode(buf);
    if (!m && /<meta[^>]+charset=["']?utf-?8/i.test(txt)) txt = new TextDecoder('utf-8').decode(buf);
    return { status: r.status, url: r.url, txt, doc: new DOMParser().parseFromString(txt, 'text/html') };
  }

  // Relatório Geral: (1) total sem filtros e por Órgão/Juízo; (2) processos baixados/arquivados. Registra a resposta para ajuste.
  async function consultarRelatorioGeral(r0, base) {
    const form = r0.doc.getElementById('frmProcessoLista');
    if (!form) return { ok: false, motivo: 'tela sem o formulário de pesquisa' };
    const out = { ok: true, scripts: trechosScript(r0.doc) };
    const definir = Object.assign({}, PAG0);
    const selOrg = form.querySelector('select[name="selIdOrgaoJuizo"]');
    const juizos = selOrg ? [...selOrg.options].filter((o) => o.value && !/^selecione/i.test(o.text)) : [];
    out.opcoesOrgao = juizos.map((o) => norm(o.text));
    // 1) sem nenhum filtro (o mesmo que "Consultar" sem preencher nada)
    let r = await enviarMinimo(form, base, { definir });
    if (sessaoExpirada(r)) throw new Error('sessão expirada');
    const t1 = tabelaDeProcessos(r.doc);
    out.ativos = { ...legendaRegistros(r.doc), cab: t1 ? t1.cab : [], linhasPagina1: t1 ? t1.total : 0 };
    if (!out.ativos.registros && !t1) {
      out.ativos.resposta = respostaDiag(r);
      // v0.33: pistas de como a tela envia a pesquisa (o resultado não veio na resposta do formulário)
      const sub = [...form.querySelectorAll('button,input[type=submit],input[type=button]')].filter((b) => /consult|pesquis/i.test((b.value || '') + ' ' + b.textContent)).slice(0, 4);
      out.envioDiag = { action: (form.getAttribute('action') || '').replace(/hash=[0-9a-f]+/gi, 'hash=X'), onsubmit: (form.getAttribute('onsubmit') || '').slice(0, 300), metodo: form.getAttribute('method') || '',
        botoes: sub.map((b) => ({ tag: b.tagName.toLowerCase(), tipo: b.type || '', nome: b.name || '', id: b.id || '', valor: (b.value || '').slice(0, 40), onclick: (b.getAttribute('onclick') || '').slice(0, 200), dataAttrs: [...b.attributes].filter((x) => /^data-/.test(x.name)).map((x) => x.name + '=' + x.value.slice(0, 60)) })),
        trechos: trechosScript(r0.doc, /frmProcessoLista|relatorio_geral\\?\/(?!listar_(localizador|dados|orgaos|eventos|usuarios))|DataTable|\.on\(\s*['"]submit/).slice(0, 6),
        respostaIds: [...r.doc.querySelectorAll('[id]')].map((e) => e.id).filter((id) => /tabela|resultado|lista|grid|processos/i.test(id)).slice(0, 20),
        respostaTemCampoPreenchido: !!r.doc.querySelector('#frmProcessoLista'), respostaTrechos: trechosScript(r.doc, /relatorio_geral\\?\/(?!listar_(localizador|dados|orgaos|eventos|usuarios))|DataTable|carregar|ajax\(/).slice(0, 4) };
    }
    // 2) total por Órgão/Juízo (juízo titular, auxiliar ou outro que apareça no filtro)
    out.porJuizo = [];
    for (const o of juizos.slice(0, 6)) {
      await sleep(PAUSA_MS);
      const ro = await enviarMinimo(form, base, { definir: Object.assign({}, definir, { selIdOrgaoJuizo: o.value, selIdOrgaoJuizoValue: o.value }) });
      out.porJuizo.push({ juizo: norm(o.text), registros: legendaRegistros(ro.doc).registros });
    }
    // v0.23: sem total na consulta sem filtro, usa a soma por Órgão/Juízo (a tela pode exigir o juízo)
    if (out.ativos.registros == null && out.porJuizo.some((x) => x.registros != null)) { out.ativos.registros = out.porJuizo.reduce((a, x) => a + (x.registros || 0), 0); out.ativos.fonte = 'soma por Órgão/Juízo'; }
    // 2b) filtro do próprio Relatório Geral "RPV/Precatório: Com Saldo" (só consulta)
    const selRpv = form.querySelector('select[name="selRpvPrecatorio"]');
    const oRpv = selRpv ? [...selRpv.options].find((o) => o.value && /saldo/i.test(o.text)) : null;
    if (oRpv) {
      checar();
      const lst = out.ativos.fonte ? juizos.slice(0, 6).map((o) => ({ selIdOrgaoJuizo: o.value, selIdOrgaoJuizoValue: o.value })) : [{}];
      out.rpvComSaldo = { opcao: norm(oRpv.text), registros: null, cab: [], linhas: [] };
      for (const extra of lst) {
        await sleep(PAUSA_MS);
        const rr = await enviarMinimo(form, base, { definir: Object.assign({}, definir, extra, { selRpvPrecatorio: oRpv.value }) });
        if (sessaoExpirada(rr)) throw new Error('sessão expirada');
        const tt = tabelaDeProcessos(rr.doc), lg = legendaRegistros(rr.doc);
        if (lg.registros != null) out.rpvComSaldo.registros = (out.rpvComSaldo.registros || 0) + lg.registros;
        else if (tt) out.rpvComSaldo.registros = (out.rpvComSaldo.registros || 0) + tt.linhas.length;
        if (tt) { out.rpvComSaldo.cab = tt.cab; out.rpvComSaldo.linhas.push(...tt.linhas); }
        if (!tt && lg.registros == null && !out.rpvComSaldo.resposta) out.rpvComSaldo.resposta = respostaDiag(rr);
      }
    }
    // 3) baixados/arquivados
    const selSt = form.querySelector('select[name="selStatusProcesso[]"]');
    if (selSt && out.ativos.registros != null) {
      const sts = [...selSt.options].filter((x) => /baix|arquiv|findo/i.test(x.text) && !/erro de distribu|pr[eé]-?cad|elimina|digitaliza|gest[aã]o documental/i.test(x.text));
      out.statusBaixa = sts.map((x) => norm(x.text));
      if (sts.length) {
        await sleep(PAUSA_MS);
        r = await enviarMinimo(form, base, { definir, multi: { 'selStatusProcesso[]': sts.map((x) => x.value) } });
        const t2 = tabelaDeProcessos(r.doc);
        const fb = t2 ? fracaoSituacao(t2.cab, t2.linhas, RX_SIT_BAIXADO) : null;
        if (fb != null && fb < 0.5) {
          // v0.57: a resposta trouxe processos ativos: o filtro “Situação” não foi aplicado no envio direto (a pesquisa pela tela tenta de novo)
          out.baixadosDescartados = { registros: legendaRegistros(r.doc).registros ?? null, motivo: 'o envio direto devolveu processos ativos à pesquisa de baixados (filtro “Situação” não aplicado)' };
        } else {
          out.baixados = { ...legendaRegistros(r.doc), cab: t2 ? t2.cab : [], cabOriginal: t2 ? t2.cab : [] };
          if (t2) Object.assign(out.baixados, colunasUteis(t2.cab, t2.linhas), { paginas: 1, lidos: t2.linhas.length });
          else out.baixados.resposta = respostaDiag(r);
        }
      }
    }
    // 4) v0.39: situação processual pelo filtro "Situação" (dado primário para suspensos, baixados, remetidos etc.)
    try {
      const lst = out.ativos.fonte ? juizos.slice(0, 6).map((o) => ({ selIdOrgaoJuizo: o.value, selIdOrgaoJuizoValue: o.value })) : [{}];
      out.situacoes = await situacoesRelatorioGeral(form, base, definir, lst, out.ativos.registros);
    } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.situacoes = { ok: false, motivo: e.message }; }
    // v0.44: sem resposta ao envio direto, a mesma pesquisa é feita pela própria tela
    if (!out.situacoes || !out.situacoes.ok || !(out.situacoes.itens || []).length) {
      const direta = out.situacoes;
      try { out.situacoes = await relatorioGeralPelaTela(r0.url || base, out); out.situacoes.direta = direta ? { motivo: direta.motivo || null, consultadas: direta.consultadas || 0 } : null; }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.situacoes = Object.assign({}, direta, { pelaTela: { erro: e.message } }); }
    }
    // v0.57: sem movimentação há mais de 60 dias, pela tela (quando a pesquisa pela tela das situações não foi necessária)
    if (!out.semMovimentacao) {
      try {
        const q = await abrirTelaQuadro(r0.url || base);
        try {
          const sel = q.doc.getElementsByName('selStatusProcesso[]')[0];
          const ativas = sel ? [...sel.options].filter((o) => o.value && !/^selecione/i.test(o.text) && !RX_SIT_BAIXA.test(o.text)).map((o) => o.value) : [];
          out.semMovimentacao = await semMovimentacaoRG(q, ativas, 60, out.ativos.registros);
        } finally { q.fechar(); }
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.semMovimentacao = { ok: false, dias: 60, motivo: e.message }; }
    }
    // deixa o Relatório Geral do usuário na consulta sem filtros, página 1
    try { await sleep(PAUSA_MS); await enviarMinimo(form, base, { definir }); } catch (_) { /* sem efeito na coleta */ }
    return out;
  }

  // v0.44: Relatório Geral pela própria tela — uma pesquisa com todas as situações não baixadas (total de ativos e situação de cada
  // processo pela coluna "Situação"), outra com as situações de baixa (total de baixados). Só consulta.
  async function relatorioGeralPelaTela(url, out) {
    const q = await abrirTelaQuadro(url);
    try {
      const sel = q.doc.getElementsByName('selStatusProcesso[]')[0];
      if (!sel) return { ok: false, motivo: 'campo “Situação” não encontrado no Relatório Geral (pela tela)' };
      const vistos = new Set();
      const ops = [...sel.options].filter((o) => o.value && !/^selecione/i.test(o.text) && !vistos.has(o.value) && vistos.add(o.value));
      const ativas = ops.filter((o) => !RX_SIT_BAIXA.test(o.text)).map((o) => o.value);
      ui('Relatório Geral: pesquisa pela tela (situações ativas)…');
      let camposLimpos = [];
      const linksRG = {};   // v0.90: endereço de cada processo lido no Relatório Geral (para abrir os conclusos que a coleta detalhada não alcançou)
      const r = await pesquisarNoQuadro(q, { preparar: (d) => { camposLimpos = limparFiltrosRG(d); preencher(d, 'selStatusProcesso[]', ativas); }, botaoForm: '#frmProcessoLista', maxPaginas: Infinity, rotulo: 'Relatório Geral (situação)',
        aoPaginar: (d) => { try { linksProcessos(d, d.location.href, linksRG); } catch (_) { /* sem links */ } } });
      const sit = { camposLimpos, ok: false, fonte: 'Relatório Geral – filtro Situação (pela tela)', opcoes: ops.length, opcoesAtivas: ativas.length, consultadas: 1, itens: [], paginasLidas: r.paginas || 0, botao: r.botao || null };
      if (!r.ok) return { ...sit, motivo: r.motivo, resposta: r.resposta || null };
      const iS = r.cab.findIndex((h) => /^situa/i.test(h));
      const g = new Map();
      for (const l of r.linhas) {
        const p = (l.join(' ').match(RX_CNJ) || [])[0]; if (!p) continue;
        const k = iS >= 0 ? norm(l[iS]).toUpperCase() || '(sem situação)' : '(coluna Situação não exibida)';
        if (!g.has(k)) g.set(k, new Set()); g.get(k).add(p);
      }
      const distintos = new Set([...g.values()].flatMap((x) => [...x])).size, semNumero = r.linhas.filter((l) => !RX_CNJ.test(l.join(' '))).length;
      // v0.57: leitura conferida pelo número de processos distintos (linhas repetidas entre páginas não contam duas vezes)
      Object.assign(sit, { ok: g.size > 0 && iS >= 0, total: r.registros ?? r.linhas.length, lidos: distintos, linhasLidas: r.linhas.length, semNumero, parada: r.parada || null, detalheParada: r.detalheParada || null, recuperacoes: r.recuperacoes || null,
        incompleta: !!r.incompleta || (r.registros != null && distintos < r.registros), colunaSituacao: iS >= 0,
        itens: [...g.entries()].map(([situacao, ps]) => ({ situacao, registros: ps.size, processos: [...ps] })) });
      if (iS < 0) sit.motivo = 'o resultado não exibe a coluna “Situação” (preferência de colunas do Relatório Geral)';
      sit.links = linksConclusao(sit.itens, linksRG);
      // total de ativos do Relatório Geral (o número que a tela mostra)
      if (r.registros != null || r.linhas.length) out.ativos = Object.assign({}, out.ativos, { registros: r.registros ?? r.linhas.length, fonte: 'pela tela (situações não baixadas)', cab: r.cab });
      // baixados: só o total e a 1ª página (datas para a duração)
      const baixa = ops.filter((o) => /baix|arquiv|findo/i.test(o.text) && !/erro de distribu|pr[eé]-?cad|elimina|digitaliza|gest[aã]o documental/i.test(o.text)).map((o) => o.value);
      if (baixa.length && !(out.baixados && out.baixados.registros != null)) {
        checar(); ui('Relatório Geral: baixados (pela tela)…');
        const rb = await pesquisarNoQuadro(q, { preparar: (d) => { limparFiltrosRG(d); preencher(d, 'selStatusProcesso[]', baixa); }, botaoForm: '#frmProcessoLista', maxPaginas: 1 });
        // v0.57: a resposta precisa trazer processos baixados (sem isso, o filtro “Situação” não foi aplicado pela tela)
        const fb = rb.ok ? fracaoSituacao(rb.cab, rb.linhas, RX_SIT_BAIXADO) : null;
        if (rb.ok && fb != null && fb < 0.5) { out.baixadosDescartados = { registros: rb.registros ?? null, motivo: 'a resposta da pesquisa de baixados trouxe processos ativos (o filtro “Situação” não foi aplicado); o total foi descartado' }; }
        else if (rb.ok) out.baixados = Object.assign({ registros: rb.registros ?? rb.linhas.length, cab: rb.cab, cabOriginal: rb.cab, fonte: 'pela tela' }, rb.linhas.length ? Object.assign(colunasUteis(rb.cab, rb.linhas), { paginas: 1, lidos: rb.linhas.length }) : {});
        // v0.84: a tela pode recusar várias situações de baixa juntas (aviso “Combinação inválida no filtro "Situação"”, Rebouças, coletor 48):
        // cada situação de baixa é pesquisada sozinha e os totais são somados (só o total). Cada resposta é conferida pela coluna “Situação”
        // da 1ª página; uma resposta igual à da situação anterior (mesmo total e mesma 1ª linha) é tratada como tela sem mudança e nada é usado.
        if (!(out.baixados && out.baixados.registros != null) && (out.baixadosDescartados || !rb.ok)) {
          const pp = { soma: 0, porSituacao: [], falhas: 0 }; let ant = null;
          for (const v of [...new Set(baixa)]) {
            checar();
            const o = ops.find((x) => x.value === v), rot = o ? norm(o.text) : v;
            ui(`Relatório Geral: baixados “${rot}” (pela tela)…`);
            const prepB = (d) => { limparFiltrosRG(d); preencher(d, 'selStatusProcesso[]', [v]); };
            let r1 = await pesquisarNoQuadro(q, { preparar: prepB, botaoForm: '#frmProcessoLista', maxPaginas: 1, vazioPorRecarga: true, semRepetir: true });
            // v1.09: em Teixeira Soares (coletor 65) as 13 situações de baixa ficaram sem resposta na mesma tela; a pesquisa sem resposta
            // é refeita numa tela recém-aberta, e a primeira falha fica no diagnóstico (o que a tela mostrava)
            if (!r1.ok) {
              if (!pp.primeiraFalha) pp.primeiraFalha = { situacao: rot, motivo: r1.motivo || null, resposta: r1.resposta ? { navegou: r1.resposta.navegou, igualAntesDoClique: r1.resposta.igualAntesDoClique, linhasAntesDoClique: r1.resposta.linhasAntesDoClique, avisosCampos: r1.resposta.avisosCampos, contadorZero: r1.resposta.contadorZero, amostra: r1.resposta.amostra } : null };
              ui(`Relatório Geral: baixados “${rot}” (refeita em tela nova)…`);
              const r2 = await pesquisaNovaTela(url, (d) => prepB(d));
              pp.refeitasEmTelaNova = (pp.refeitasEmTelaNova || 0) + 1;
              if (r2 && r2.ok) { r1 = r2; pp.respondeuEmTelaNova = (pp.respondeuEmTelaNova || 0) + 1; ant = null; }
            }
            const n = registrosDe(r1), f = r1.ok && !r1.vazio ? fracaoSituacao(r1.cab, r1.linhas.filter((l) => RX_CNJ.test(l.join(' '))), RX_SIT_BAIXA) : null;
            const assin = r1.ok && !r1.vazio ? `${n}|${(r1.linhas[0] || []).join('|')}` : null;
            const ruim = n == null || (f != null && f < 1) || (assin && assin === ant);
            if (assin) ant = assin;
            if (ruim) pp.falhas++; else pp.soma += n;
            if (n !== 0 || ruim) pp.porSituacao.push({ situacao: rot, registros: ruim ? null : n, motivo: n == null ? (r1.motivo || 'sem resposta') : ruim ? 'resposta não conferiu com a situação pesquisada' : null });
          }
          if (!pp.falhas) { out.baixados = { registros: pp.soma, fonte: 'pela tela, uma situação de baixa por vez (soma)', porSituacao: pp.porSituacao }; delete out.baixadosDescartados; out.baixadosDescartadosAntes = true; }
          else out.baixadosPorSituacao = Object.assign(pp, { motivo: 'alguma situação de baixa não respondeu ou não conferiu; o total não foi usado' });
        }
      }
      // RPV/Precatório com saldo (filtro da própria tela)
      const selRpv = q.doc.getElementsByName('selRpvPrecatorio')[0], oRpv = selRpv ? [...selRpv.options].find((o) => o.value && /saldo/i.test(o.text)) : null;
      if (oRpv && !(out.rpvComSaldo && out.rpvComSaldo.registros != null)) {
        checar();
        const rr = await pesquisarNoQuadro(q, { preparar: (d) => { limparFiltrosRG(d); preencher(d, 'selStatusProcesso[]', ativas); preencher(d, 'selRpvPrecatorio', oRpv.value); }, botaoForm: '#frmProcessoLista', maxPaginas: Infinity });
        if (rr.ok) out.rpvComSaldo = { opcao: norm(oRpv.text), registros: rr.registros ?? rr.linhas.length, cab: rr.cab, linhas: rr.linhas, fonte: 'pela tela' };
      }
      // v0.57: processos sem movimentação nos últimos 60 dias, pelo próprio filtro do Relatório Geral (campo “Sem movimentação nos últimos (dias)”)
      try { checar(); out.semMovimentacao = await semMovimentacaoRG(q, ativas, 60, sit.total); }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.semMovimentacao = { ok: false, dias: 60, motivo: e.message }; }
      // v0.68: competência de cada processo ativo pelo filtro “Competência” do próprio Relatório Geral (dado do eproc)
      try { checar(); out.competenciaRG = await competenciaPeloRG(q, ativas, sit.total); }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.competenciaRG = { ok: false, motivo: e.message }; }
      return sit;
    } finally { q.fechar(); }
  }

  // v0.68: Relatório Geral pela tela, uma pesquisa por competência (opções do campo “Competência” agrupadas pelo nome principal,
  // ex.: todas as “Fazenda Pública - …”), com as situações não baixadas. Cada processo listado recebe a competência da pesquisa.
  // Conferência: se uma pesquisa devolver todos os ativos, o filtro não foi aplicado e nada é usado. Só consulta.
  async function competenciaPeloRG(q, ativas, totalAtivos) {
    const sel = q.doc.getElementsByName('selCompetencia[]')[0];
    if (!sel) return { ok: false, motivo: 'campo “Competência” não encontrado no Relatório Geral' };
    const grupos = new Map();
    for (const o of sel.options) {
      if (!o.value || /^selecione/i.test(norm(o.text))) continue;
      const nome = norm(o.text).split(/\s[-–]\s/)[0].trim();
      if (!grupos.has(nome)) grupos.set(nome, []);
      if (!grupos.get(nome).includes(o.value)) grupos.get(nome).push(o.value);
    }
    const out = { ok: false, fonte: 'Relatório Geral – filtro Competência e situações não baixadas (pela tela)', totalAtivos: totalAtivos ?? null, grupos: [], porProcesso: {} };
    const visto = {};
    for (const [nome, vals] of grupos) {
      checar(); ui(`Relatório Geral: competência “${nome}”…`);
      const r = await pesquisarNoQuadro(q, { preparar: (d) => { limparFiltrosRG(d); preencher(d, 'selStatusProcesso[]', ativas); preencher(d, 'selCompetencia[]', vals); },
        botaoForm: '#frmProcessoLista', maxPaginas: Infinity, rotulo: `Relatório Geral (competência ${nome})`, vazioPorRecarga: true,
        pararSe: (t) => t != null && totalAtivos > 20 && grupos.size > 1 && t >= totalAtivos });
      const g = { nome, opcoes: vals.length, ok: !!r.ok, registros: r.ok ? (r.vazio ? 0 : r.registros ?? r.linhas.length) : null, lidos: 0, incompleta: !!r.incompleta, motivo: r.motivo || null };
      if (r.ok && !r.vazio && !r.interrompida) {
        const ps = new Set(); for (const l of r.linhas) { const p = (l.join(' ').match(RX_CNJ) || [])[0]; if (p) ps.add(p); }
        g.lidos = ps.size; for (const p of ps) (visto[p] = visto[p] || []).push(nome);
      }
      out.grupos.push(g);
      if (r.interrompida) break;   // a pesquisa devolveu todos os ativos: o filtro não está sendo aplicado, não adianta seguir
    }
    try { limparFiltrosRG(q.doc); } catch (_) { /* a tela é fechada em seguida */ }
    if (grupos.size > 1 && out.grupos.some((g) => g.registros != null && totalAtivos > 20 && g.registros >= totalAtivos)) {
      return Object.assign(out, { filtroIgnorado: true, motivo: 'uma das pesquisas devolveu todos os processos ativos (o filtro “Competência” não foi aplicado); nada foi usado' });
    }
    // processo listado em mais de uma competência: não é usado (ficaria ambíguo)
    let ambiguos = 0;
    for (const [p, ns] of Object.entries(visto)) { if (ns.length === 1) out.porProcesso[p] = ns[0]; else ambiguos++; }
    out.processos = Object.keys(out.porProcesso).length; out.ambiguos = ambiguos;
    out.ok = out.processos > 0;
    if (!out.ok) out.motivo = 'nenhuma pesquisa por competência trouxe processos';
    return out;
  }

  // v0.57: antes de cada pesquisa automática pela tela do Relatório Geral, esvazia os filtros que uma preferência salva do usuário
  // pode ter deixado preenchidos (ex.: “Situação há mais de (dias)”, datas, competência). Só altera o formulário da tela de consulta.
  function limparFiltrosRG(doc) {
    const f = doc.getElementById('frmProcessoLista'); if (!f) return [];
    const limpos = [];
    for (const el of f.elements) {
      if (!el.name || /pagina|paginacao|preferencia|orgaojuizo|hdninfra/i.test(el.name)) continue;
      const tipo = (el.type || '').toLowerCase();
      if (el.tagName === 'SELECT') {
        if (el.multiple) { if ([...el.options].some((o) => o.selected)) { for (const o of el.options) o.selected = false; limpos.push(el.name); } }
        else if (el.selectedIndex > 0 && el.options[0] && (!el.options[0].value || /selecione/i.test(el.options[0].text))) { el.selectedIndex = 0; limpos.push(el.name); }
      } else if (['text', 'number', 'date', 'search'].includes(tipo) || (tipo === 'hidden' && /_value$/i.test(el.name))) {
        if (el.value) { el.value = ''; limpos.push(el.name); }
      } else continue;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return [...new Set(limpos)];
  }
  // v0.57: fração das linhas cuja coluna “Situação” atende à expressão (null quando a tela não mostra a coluna)
  const RX_SIT_BAIXADO = /baix|arquiv|findo/i;
  function fracaoSituacao(cab, linhas, rx) {
    const i = (cab || []).findIndex((h) => /^situa/i.test(h));
    if (i < 0 || !linhas || !linhas.length) return null;
    return linhas.filter((l) => rx.test(l[i] || '')).length / linhas.length;
  }
  // v0.57: Relatório Geral pela tela com as situações não baixadas e “Sem movimentação nos últimos (dias)” = N. Só consulta.
  // Conferência: com o filtro aplicado, o total é menor que o de ativos e o último evento de cada linha é anterior a N dias.
  async function semMovimentacaoRG(q, ativas, dias, totalAtivos) {
    const campo = 'txtDiasSemMovimentacao';
    if (!q.doc.getElementsByName(campo)[0]) return { ok: false, dias, motivo: 'campo “Sem movimentação nos últimos (dias)” não encontrado no Relatório Geral' };
    ui(`Relatório Geral: sem movimentação há mais de ${dias} dias…`);
    let r;
    try { r = await pesquisarNoQuadro(q, { preparar: (d) => { limparFiltrosRG(d); preencher(d, 'selStatusProcesso[]', ativas); preencher(d, campo, String(dias)); }, botaoForm: '#frmProcessoLista', maxPaginas: Infinity, rotulo: `Relatório Geral (sem movimentação ${dias} dias)`, vazioPorRecarga: true,
      pararSe: (t) => t != null && totalAtivos > 20 && t >= totalAtivos }); }
    finally { try { preencher(q.doc, campo, ''); } catch (_) { /* a tela é fechada em seguida */ } }
    if (!r.ok) return { ok: false, dias, motivo: r.motivo || 'sem resposta' };
    const out = { ok: true, dias, fonte: `Relatório Geral – “Sem movimentação nos últimos (dias)” = ${dias}, situações não baixadas (pela tela)`, registros: r.registros ?? r.linhas.length, paginas: r.paginas, parada: r.parada || null, processos: [] };
    if (r.vazio) return Object.assign(out, { registros: 0 });
    const iS = r.cab.findIndex((h) => /^situa/i.test(h)), iU = r.cab.findIndex((h) => /[uú]ltimo evento/i.test(h)), iD = r.cab.findIndex((h) => /^data\/?hora/i.test(h)) ;
    const lim = Date.now() - dias * 864e5; let recentes = 0, comData = 0;
    const vistos = new Set();
    for (const l of r.linhas) {
      const p = (l.join(' ').match(RX_CNJ) || [])[0]; if (!p || vistos.has(p)) continue; vistos.add(p);
      const m = iD >= 0 ? String(l[iD] || '').match(/(\d{2})\/(\d{2})\/(\d{4})/) : null, dt = m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
      if (dt) { comData++; if (dt.getTime() > lim + 864e5) recentes++; }
      out.processos.push({ p, sit: iS >= 0 ? norm(l[iS]) : '', ev: iU >= 0 ? norm(l[iU]).slice(0, 90) : '', data: dt ? dt.toISOString().slice(0, 10) : null });
    }
    out.lidos = out.processos.length; out.incompleta = out.registros != null && out.lidos < out.registros;
    // filtro não aplicado: a resposta trouxe todos os ativos ou processos com evento recente
    if ((totalAtivos && out.registros >= totalAtivos && totalAtivos > 20) || (comData >= 10 && recentes / comData > 0.2))
      return { ok: false, dias, descartado: true, registros: out.registros, motivo: `a resposta não respeitou o filtro (total ${out.registros}${totalAtivos ? ` de ${totalAtivos} ativos` : ''}; ${recentes} de ${comData} linhas com evento nos últimos ${dias} dias)` };
    return out;
  }

  // v0.39: Relatório Geral filtrado por cada opção do campo "Situação" (selStatusProcesso[]), uma por vez — só consulta.
  // A situação processual do eproc é o dado primário; os localizadores são conferidos depois, no painel.
  // Situações de baixa/arquivamento não são consultadas uma a uma (os baixados já vêm da consulta 3).
  const RX_SIT_BAIXA = /baix|arquiv|findo|elimina|cancelad|pr[eé]-?cad/i;
  async function situacoesRelatorioGeral(form, base, definir, lst, total) {
    const sel = form.querySelector('select[name="selStatusProcesso[]"]');
    if (!sel) return { ok: false, motivo: 'campo “Situação” não encontrado no Relatório Geral' };
    const vistos = new Set();
    const ops = [...sel.options].filter((o) => o.value && !/^selecione/i.test(o.text) && !vistos.has(o.value) && vistos.add(o.value));
    const ativas = ops.filter((o) => !RX_SIT_BAIXA.test(o.text));
    const out = { ok: false, fonte: 'Relatório Geral – filtro Situação', opcoes: ops.length, opcoesAtivas: ativas.length, consultadas: 0, itens: [], variante: 'minima', paginasLidas: 0, links: {} };
    let soma = 0, incluirOcultos = false, falhasSeguidas = 0;
    const consultar = async (o, extra, pagina) => {
      const def = Object.assign({}, definir, extra, pagina != null ? { hdnInfraPaginaAtual: pagina, selInfraPaginacaoSuperior: pagina, selInfraPaginacaoInferior: pagina } : {});
      const r = await enviarMinimo(form, base, { definir: def, multi: { 'selStatusProcesso[]': [o.value] }, incluirOcultos });
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      // v0.90: guarda o endereço dos processos nas situações de conclusão
      if (RX_SIT_CONC.test(norm(o.text))) { try { linksProcessos(r.doc, r.url || base, out.links); } catch (_) { /* sem links */ } }
      return r;
    };
    for (const o of ativas) {
      checar();
      if (total && soma >= total) { out.paradaPorTotal = true; break; }   // as situações já somam o total da unidade
      ui(`Relatório Geral: situação “${norm(o.text).slice(0, 40)}”`);
      const item = { situacao: norm(o.text), registros: 0, processos: [] };
      let respondeu = false;
      for (const extra of lst) {
        await sleep(PAUSA_MS);
        let r = await consultar(o, extra, null);
        let t = tabelaDeProcessos(r.doc), lg = legendaRegistros(r.doc);
        // 1ª consulta sem resposta: tenta uma vez incluindo campos escondidos (o navegador pode enviá-los)
        if (!out.consultadas && !t && lg.registros == null && !incluirOcultos) {
          incluirOcultos = true; out.variante = 'com campos escondidos';
          await sleep(PAUSA_MS); r = await consultar(o, extra, null); t = tabelaDeProcessos(r.doc); lg = legendaRegistros(r.doc);
          if (!t && lg.registros == null) { incluirOcultos = false; out.variante = 'minima'; }
        }
        out.consultadas++;
        // resposta sem tabela e sem legenda: confere se é "nenhum registro" (resposta válida) ou tela sem resultado
        const vazioOk = !t && lg.registros == null && /nenhum (registro|processo)|n[aã]o (foram )?encontrad/i.test(textoSemScript(r.doc));
        if (!t && lg.registros == null && !vazioOk) { if (!out.resposta) out.resposta = respostaDiag(r); continue; }
        respondeu = true;
        const reg = lg.registros != null ? lg.registros : t ? t.linhas.length : 0;
        item.registros += reg;
        if (t) {
          const nums = new Set(item.processos);
          const pegar = (tt) => { for (const l of tt.linhas) { const m = l.join(' ').match(RX_CNJ); if (m) nums.add(m[0]); } };
          pegar(t);
          // páginas seguintes (100 por página), até o total informado na legenda
          for (let pg = 1; pg < MAX_PAG_RG && nums.size < item.processos.length + reg && t.linhas.length >= 20; pg++) {
            checar(); await sleep(PAUSA_MS);
            const rr = await consultar(o, extra, String(pg));
            const tt = tabelaDeProcessos(rr.doc);
            const antes = nums.size; if (tt) pegar(tt);
            out.paginasLidas++;
            if (!tt || nums.size === antes || tt.linhas.length < t.linhas.length) break;
          }
          item.processos = [...nums];
        }
      }
      if (!respondeu) {
        // nenhuma resposta válida logo na primeira situação: o Relatório Geral não está respondendo à pesquisa automática
        // (3 situações seguidas sem resposta e nenhuma resposta válida até aqui = desiste, para não fazer dezenas de consultas inúteis)
        if (!out.ok && ++falhasSeguidas >= 3) { out.motivo = 'o Relatório Geral não devolveu resultado para a pesquisa por Situação'; break; }
        continue;
      }
      out.ok = true; falhasSeguidas = 0;
      if (item.registros) { out.itens.push(item); soma += item.registros; }
    }
    out.total = soma;
    out.semResultado = out.ok ? out.consultadas - out.itens.length : null;
    return out;
  }

  // Magistrados da unidade (Associação de Magistrados / Regime de Colaboração): só a tabela da tela
  function tabelaMagistrados(r, item) {
    const ts = tabelas(r.doc).filter((t) => t.total && t.cab.some((h) => /magistrad|juiz|nome|tipo|per[ií]odo|in[ií]cio/i.test(h)));
    const t = ts.sort((a, b) => b.total - a.total)[0];
    return { acao: item.acao, texto: item.texto, status: r.status, cab: t ? t.cab : [], linhas: t ? t.linhas : [], resposta: t ? null : respostaDiag(r) };
  }

  /* ---------- v0.44: consulta pela própria tela do eproc (quadro invisível nesta aba) ----------
     Algumas telas só mostram o resultado quando a pesquisa é feita pela própria tela (o script dela monta a tabela depois do clique);
     o envio direto do formulário volta sem a tabela. Aqui a extensão faz o mesmo que o usuário: abre a tela num quadro invisível,
     preenche os filtros, clica no botão de pesquisa e percorre as páginas do resultado. Só botões de pesquisa/consulta e de página;
     caixas de confirmação do quadro são respondidas com "Cancelar". Nada é gravado no eproc. */
  const RX_BOTAO_PESQ = /^(pesquisar|consultar|listar|filtrar|buscar|gerar relat[oó]rio)$/i;
  const RX_BOTAO_NAO = /salvar|gravar|inclu|exclu|alter|cadastr|moviment|assin|enviar|remeter|desativ|novo|nova|migrar|importar|imprim|planilha|excel|limpar|cancel|voltar|prefer|lote|pesquisarapida/i;
  const RX_VAZIO = /nenhum[a]? (registro|processo|resultado|item|audi[eê]ncia|dado|informa[cç])|n[aã]o (foram )?encontrad|sem registros|sem dados|n[aã]o h[aá] (registros|processos|remessas|audi[eê]ncias|dados)|n[aã]o exist(e|em) (registros|audi[eê]ncias)|no data available|no matching records|n[aã]o houve (nenhuma )?movimenta|n[aã]o retornou|nenhuma ocorr[eê]ncia|zero registros/i;
  const visivel = (el) => !!(el && el.getClientRects && el.getClientRects().length) && !oculto(el);
  const textoBotao = (b) => norm(b.value || b.textContent || b.title || '').replace(/^(search|filter_alt|refresh|check)\s+/i, '');
  const expirada = (doc) => sessaoExpirada({ url: doc && doc.location ? doc.location.href : '', doc });
  // total informado pela tela: legenda da tabela do eproc ou texto do paginador ("… de 40 registros")
  // texto da página sem o conteúdo de scripts e estilos (mensagens como "Nenhum registro" escritas dentro de scripts não contam)
  function textoSemScript(doc) { if (!doc || !doc.body) return ''; const k = doc.body.cloneNode(true); k.querySelectorAll('script,style,noscript,template').forEach((e) => e.remove()); return norm(k.textContent); }
  // contador zerado ao lado do título da lista (ex.: "Audiências (0)")
  const RX_ZERO = /(audi[eê]ncias|registros|resultados|processos)\s*\(\s*0\s*\)/i;
  function totalDaTela(doc) {
    const lg = legendaRegistros(doc); if (lg.registros != null) return lg.registros;
    const m = textoSemScript(doc).match(/\b[Dd][Ee]\s+(\d[\d.]*)\s+(registros?|itens|resultados|REGISTROS)(?![a-zà-ú])|(\d[\d.]*)\s+registros?\s+encontrad/);
    return m ? Number(String(m[1] || m[3]).replace(/\./g, '')) : null;
  }
  // diálogos do quadro (alert/confirm/print/janelas) não aparecem ao usuário; confirmações são respondidas com "Cancelar"
  function silenciarQuadro(fr) {
    try { const d = fr.contentDocument; if (!d) return; const s = d.createElement('script');
      // v0.46: a mensagem do alerta fica guardada num atributo da página (só para o diagnóstico; nada é confirmado)
      s.textContent = 'window.alert=function(m){try{var e=document.documentElement,a=e.getAttribute("data-painel-alertas")||"";e.setAttribute("data-painel-alertas",(a+" | "+String(m)).slice(-400))}catch(_){}};window.confirm=function(){return false};window.print=function(){};window.open=function(){return null};';
      (d.head || d.documentElement).appendChild(s); s.remove(); } catch (_) { /* sem acesso: segue */ }
  }
  const mascararTexto = (t) => String(t || '').replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC').replace(/\d/g, '9');
  const alertasDoQuadro = (q) => { try { const d = q.doc; return d ? (d.documentElement.getAttribute('data-painel-alertas') || '').replace(/^ \| /, '').replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC') : ''; } catch (_) { return ''; } };
  async function abrirTelaQuadro(url) {
    checar();
    const fr = document.createElement('iframe');
    fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1; fr.title = 'Painel da Unidade – consulta';
    fr.setAttribute('data-painel-quadro', '1');   // v0.50: silenciar.js reconhece o quadro e cala os avisos desde o início de cada página
    fr.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:1000px;border:0;opacity:0;pointer-events:none';
    let cargas = 0; fr.addEventListener('load', () => { cargas++; silenciarQuadro(fr); });
    document.body.appendChild(fr);
    fr.src = url;
    const q = { fr, get doc() { try { return fr.contentDocument; } catch (_) { return null; } }, cargas: () => cargas, fechar() { fr.remove(); } };
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) { await sleep(300); if (cargas && q.doc && q.doc.body && q.doc.readyState !== 'loading') break; }
    if (!q.doc || !q.doc.body || !/controlador|eproc/i.test(q.doc.location.href)) {
      const onde = (() => { try { const d = q.doc; return d ? `endereço ${/^about:/.test(d.location.href) ? 'em branco' : (d.location.href.match(/acao=([a-zA-Z_0-9/]+)/) || [, 'sem ação'])[1]}, estado ${d.readyState}, cargas ${cargas}` : `sem acesso ao conteúdo, cargas ${cargas}`; } catch (_) { return 'sem acesso ao conteúdo'; } })();
      q.fechar(); throw new Error(`a tela não abriu no quadro de consulta (${onde})`);
    }
    if (expirada(q.doc)) { q.fechar(); throw new Error('sessão expirada'); }
    await sleep(800);   // scripts da tela terminam de montar os campos
    return q;
  }
  // preenche um campo do formulário do quadro (select simples ou múltiplo, texto, data, caixa de marcação, rádio, campo escondido)
  function preencher(doc, nome, valor) {
    const els = [...doc.getElementsByName(nome)]; if (!els.length) return false;
    const vs = [].concat(valor).map(String);
    for (const el of els) {
      if (el.tagName === 'SELECT') { for (const o of el.options) o.selected = el.multiple ? vs.includes(o.value) : o.value === vs[0]; }
      else if (el.type === 'checkbox' || el.type === 'radio') el.checked = valor === true || vs.includes(el.value);
      else el.value = vs.join(',');
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }
  function botaoPesquisa(doc, formSel) {
    const f = formSel ? doc.querySelector(formSel) : null;
    let cands = [...(f || doc).querySelectorAll('button, input[type=submit], input[type=button], a.btn, a.infraButton')];
    if (f && f.id) cands.push(...doc.querySelectorAll(`[form="${CSS.escape(f.id)}"]`));
    cands = cands.filter((b) => visivel(b) && !(b.form && /pesquisarapida/i.test((b.form.id || '') + ' ' + (b.form.name || ''))) && !/PesquisaRapida/i.test(b.name || ''));
    const ok = (b) => RX_BOTAO_PESQ.test(textoBotao(b)) && !RX_BOTAO_NAO.test(textoBotao(b) + ' ' + (b.id || '') + ' ' + (b.name || '') + ' ' + (b.getAttribute('onclick') || ''));
    return cands.find(ok) || null;
  }
  // maior quantidade de linhas por página que a tela oferece (rádio "100 processos por página" ou lista de quantidade)
  function ampliarPagina(doc, depois) {
    const radios = [...doc.querySelectorAll('input[type=radio][name="paginacao"]')];
    if (!depois && radios.length) {
      const n = (r) => Number((norm((r.labels && r.labels[0] && r.labels[0].textContent) || '') + ' ' + r.value).match(/\d+/) || [0])[0];
      const r = radios.sort((a, b) => n(b) - n(a))[0]; if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      return null;
    }
    if (!depois) return null;
    const sel = [...doc.querySelectorAll('select')].find((s) => /length|qtd|itens|registros|por_?pagina|pagesize/i.test((s.name || '') + ' ' + (s.id || '')) && !/selInfraPaginacao/i.test(s.name || ''));
    if (!sel) return null;
    const ops = [...sel.options].map((o) => ({ o, n: Number(o.value) })).filter((x) => x.n > 0 && x.n <= 1000).sort((a, b) => b.n - a.n);
    if (!ops.length || ops[0].o.selected) return null;
    return () => { sel.value = ops[0].o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  }
  function proximaPagina(doc) {
    const sel = doc.querySelector('select[name="selInfraPaginacaoSuperior"]');
    if (sel && sel.options.length > 1 && sel.selectedIndex >= 0 && sel.selectedIndex < sel.options.length - 1) return () => { sel.selectedIndex += 1; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    const cands = [...doc.querySelectorAll('a, button'), ...doc.querySelectorAll('li.paginate_button, li.page-item, span[role=button]')].filter(visivel);
    const desab = (e) => e.disabled || e.getAttribute('aria-disabled') === 'true' || /disabled|desabilit/i.test((e.getAttribute('class') || '') + ' ' + (e.parentElement ? e.parentElement.getAttribute('class') || '' : ''));
    const ehProx = (e) => { const img = e.querySelector('img'); const t = norm(e.textContent);
      const lab = [e.getAttribute('aria-label'), e.title, e.id, e.getAttribute('class'), img && (img.title || img.alt)].filter(Boolean).join(' ');
      return (/^(pr[oó]xim[ao]|pr[oó]xima p[aá]gina|seguinte|next|›|»|>|chevron_right|navigate_next)$/i.test(t) || /pr[oó]xim|\bnext\b|seguinte/i.test(lab)) && !/[uú]ltim|\blast\b/i.test(lab + ' ' + t); };
    const nx = cands.find((e) => ehProx(e) && !desab(e));
    return nx ? () => nx.click() : null;
  }
  // v0.97: com tabela, a assinatura usa só a tabela — texto que muda sozinho na página (contador, relógio da sessão) não impede a estabilização
  const assinatura = (d, ler) => { const t = ler(d); return t ? `${t.linhas.length}:${t.linhas[0].join('|').slice(0, 150)}:${t.linhas[t.linhas.length - 1].join('|').slice(0, 150)}` : '-#' + (d.body ? d.body.textContent.length : 0); };
  // espera a tela mostrar o resultado (navegação do quadro ou tabela montada pelo script), estável em duas leituras seguidas
  // vazioPorRecarga (v0.47): a tela recarregou, ficou estável e sem tabela nem alerta — conta como pesquisa sem resultado
  // aceitarSemMudanca (v0.67): a tela já mostra a lista ao abrir (DataTables carregada pelo próprio eproc) e o clique em
  // “Consultar” a recarrega igual; depois de 8 s sem mudança, vale a tabela que está na tela
  // v1.10: telas que atualizam a lista no lugar (Relatório Geral, Relatório de remessas em aberto — DataTables) podem devolver
  // exatamente a mesma lista de antes (ex.: “Nenhum registro encontrado” antes e depois; Irati, coletor 66). Para saber se a tela
  // respondeu, observa-se se a tabela foi redesenhada depois do clique (linhas removidas/inseridas), fora de calendários e listas suspensas.
  function observarTabelas(d) {
    let ultima = 0, obs = null;
    const fora = (n) => { for (let e = n, k = 0; e && k < 12; e = e.parentElement, k++) if (/picker|calend|dropdown|bootstrap-select|autocomplete|ui-menu/i.test(String(e.className || '') + ' ' + (e.id || ''))) return true; return false; };
    try {
      const MO = (d.defaultView && d.defaultView.MutationObserver) || MutationObserver;
      obs = new MO((ms) => { for (const m of ms) { const alvo = m.target && (m.target.nodeType === 1 ? m.target : m.target.parentElement); if (!alvo) continue;
        const tab = alvo.closest && alvo.closest('table'); const nos = [...m.addedNodes, ...m.removedNodes].some((x) => /^(TR|TBODY|TABLE)$/.test(x.nodeName));
        if ((tab || nos) && !fora(alvo)) { ultima = Date.now(); break; } } });
      obs.observe(d.body || d.documentElement, { childList: true, subtree: true });
    } catch (_) { obs = null; }
    return { ultima: () => ultima, parar: () => { try { obs && obs.disconnect(); } catch (_) { /* nada */ } } };
  }
  const processando = (d) => { try { return [...d.querySelectorAll('.dataTables_processing, [id$="_processing"], #iconeAguardePesquisa, .infraAguarde')].some((e) => visivel(e)); } catch (_) { return false; } };
  async function esperarResultado(q, ler, { doc0, sig0, c0, ms = 45000, vazioPorRecarga = false, aceitarSemMudanca = false, mut = null }) {
    const t0 = Date.now(); let candSig = null, semTab = null;
    const a0 = doc0 === q.doc ? alertasDoQuadro(q) : '';
    while (Date.now() - t0 < ms) {
      await sleep(600);
      const d = q.doc; if (!d || !d.body || d.readyState === 'loading') continue;
      if (expirada(d)) throw new Error('sessão expirada');
      // v0.50: aviso da tela dizendo que não há resultado (ex.: "Não houve nenhuma movimentação no período selecionado")
      const al = alertasDoQuadro(q), alNovo = d !== doc0 || q.cargas() !== c0 ? al : al.slice(a0.length);
      if (alNovo && RX_VAZIO.test(alNovo) && !ler(d)) return { doc: d, t: null, vazio: true, porAviso: true };
      const sig = assinatura(d, ler);
      if (d === doc0 && q.cargas() === c0 && sig === sig0) {
        // v1.10: a lista foi redesenhada (igual à anterior) e a tela está parada há 2,5 s: vale como resposta
        if (mut && mut.ultima() && Date.now() - mut.ultima() > 2500 && !processando(d)) {
          const t = ler(d); if (t) return { doc: d, t, vazio: false, redesenhada: true };
          if (RX_VAZIO.test(textoSemScript(d)) || RX_ZERO.test(textoSemScript(d))) return { doc: d, t: null, vazio: true, redesenhada: true };
        }
        if (aceitarSemMudanca && Date.now() - t0 > 8000) { const t = ler(d); if (t) return { doc: d, t, vazio: false, semMudanca: true }; }
        // v0.74: telas que atualizam a lista no lugar (ex.: Relatório de Audiências) e mostram o contador zerado, "Audiências (0)",
        // sem mudar a página: passados 12 s sem tabela de resultado, vale como período sem registros
        if (vazioPorRecarga && Date.now() - t0 > 12000 && !ler(d) && RX_ZERO.test(textoSemScript(d))) return { doc: d, t: null, vazio: true, inferido: true, porContador: true };
        continue;
      }
      const t = ler(d), vazio = !t && (RX_VAZIO.test(textoSemScript(d)) || (vazioPorRecarga && RX_ZERO.test(textoSemScript(d))));
      if (!t && !vazio) {
        candSig = null;
        if (vazioPorRecarga && q.cargas() > c0 && !alertasDoQuadro(q)) {
          if (!semTab || semTab.sig !== sig) semTab = { sig, desde: Date.now() };
          else if (Date.now() - semTab.desde > 8000) return { doc: d, t: null, vazio: true, inferido: true };
        }
        continue;
      }
      if (sig === candSig) return { doc: d, t, vazio };
      candSig = sig;
    }
    return null;
  }
  // uma pesquisa pela tela: preenche, clica e lê todas as páginas (até maxPaginas); aoPaginar(doc) recebe cada página
  // v0.78: forma do texto das tabelas da resposta, para o diagnóstico — só palavras de uma lista neutra ficam legíveis;
  // as demais viram “A” e os dígitos viram “9” (sem nomes nem números de processo)
  const PALAVRAS_NEUTRAS = /^(nenhum|nenhuma|registro|registros|processo|processos|encontrado|encontrados|encontrada|nao|não|pesquisa|resultado|resultados|retornou|dados|filtro|filtros|informe|informar|data|datas|periodo|período|selecione|campo|campos|obrigatorio|obrigatório|invalida|inválida|invalido|inválido|autuacao|autuação|de|da|do|a|o|e|ou|para|com|sem|os|as|no|na|total|pagina|página|lista|exibindo|mostrando|clique|clicar|consultar|pesquisar|carregar|carregando|aguarde|exibir|visualizar|tabela|botão|botao|utilize|preencha|acima|abaixo|em|no|nos|nas|por|favor|os|ao|aos|um|uma|ser|serão|será|sem|filtrar|buscar|informações|informacoes|listar|vazio|vazia|consulta|realize|realizar|faça|efetue|ver|mostrar|exibidos|aqui|nesta|neste|tela|abaixo|primeiro|antes|situacao|situação|situacoes|situações|baixado|baixados|baixada|baixadas|baixa|ativo|ativos|ativa|ativas|pode|podem|pesquisado|pesquisados|pesquisada|pesquisadas|consultado|consultados|combinado|combinados|combinada|combinadas|combinação|combinacao|junto|juntamente|outro|outros|outra|outras|demais|mesmo|mesma|apenas|somente|deve|devem|ser|selecionado|selecionados|selecionada|selecionadas|selecionar|competencia|competência|competencias|competências|classe|classes|assunto|assuntos|localizador|localizadores|evento|eventos|inicial|final|inicio|início|fim|maior|menor|igual|superior|inferior|entre|intervalo|formato|dia|dias|mes|mês|meses|ano|anos|maximo|máximo|minimo|mínimo|limite|permitido|permitida|possivel|possível|todos|todas|qualquer|quando|se|que|pelo|pela|ate|até|desde|status|tipo|valor|vazio|preenchido|preenchida|obrigatoria|obrigatória|ultrapassa|excede|excedido|erro|atenção|atencao|aviso|é|e|está|estão|são|foi|foram|esta|este|essa|esse)$/i;
  // v0.83: cada pedaço de letras é conferido à parte (palavras entre aspas ou ligadas por “_” ficam legíveis se forem neutras)
  const formaTexto = (t) => norm(t).split(' ').map((w) => w.replace(/\d/g, '9').replace(/[A-Za-zÀ-ÿ]+/g, (p) => PALAVRAS_NEUTRAS.test(p) ? p : 'A')).join(' ').slice(0, 160);
  // v0.82: mensagens de validação que a tela mostra junto aos campos (sem alerta), na forma mascarada
  const avisosDeCampos = (d) => { try { return [...d.querySelectorAll('.invalid-feedback, .is-invalid, .text-danger, .help-block, .tooltip, .popover, .toast, .alert, .infraMensagem')].filter(visivel).map((e) => formaTexto(e.textContent)).filter(Boolean).slice(0, 6); } catch (_) { return null; } };
  const amostraTabelas = (d) => { try { return tabelas(d).slice(0, 3).map((t) => ({ cab: t.cab, linhas: t.total, forma: t.linhas.slice(0, 2).map((l) => formaTexto(l.join(' | '))) })); } catch (_) { return null; } };
  async function pesquisarNoQuadro(q, { preparar, ler = tabelaDeProcessos, botaoForm = null, maxPaginas = Infinity, rotulo = '', aoPaginar = null, vazioPorRecarga = false, pararSe = null, aceitarSemMudanca = false, contarLinhas = false, semRepetir = false } = {}) {
    let doc = q.doc;
    if (preparar) await preparar(doc);
    ampliarPagina(doc, false);
    const btn = botaoPesquisa(doc, botaoForm);
    if (!btn) return { ok: false, motivo: 'botão de pesquisa não encontrado na tela', botoesTela: [...doc.querySelectorAll('button,input[type=submit],input[type=button]')].map(textoBotao).filter(Boolean).slice(0, 12) };
    const botao = textoBotao(btn), cargas0 = q.cargas();
    // v0.86: para o diagnóstico — a tela já mostrava uma tabela antes do clique? (no botão de competências, em Rebouças, a resposta
    // que não foi aceita tinha exatamente o número esperado de linhas)
    const sigAntes = assinatura(doc, ler), tAntes = ler(doc), linhasAntes = tAntes ? tAntes.linhas.length : 0;
    let mut1 = observarTabelas(doc);
    let res = await (async () => { const s = sigAntes, c = q.cargas(); btn.click(); return esperarResultado(q, ler, { doc0: doc, sig0: s, c0: c, vazioPorRecarga, aceitarSemMudanca, mut: mut1 }); })().finally(() => mut1.parar());
    // v0.78: sem resposta no tempo, prepara e pesquisa de novo uma vez, com mais tempo (só o botão de pesquisa da própria tela)
    let repetida = false;
    if (!res && !semRepetir) {
      checar(); repetida = true;
      const d2 = q.doc;
      if (d2 && d2.body) {
        if (preparar) await preparar(d2);
        const b2 = botaoPesquisa(d2, botaoForm);
        if (b2) { const s = assinatura(d2, ler), c = q.cargas(), mut2 = observarTabelas(d2); b2.click(); try { res = await esperarResultado(q, ler, { doc0: d2, sig0: s, c0: c, ms: 90000, vazioPorRecarga, aceitarSemMudanca, mut: mut2 }); } finally { mut2.parar(); } }
      }
    }
    if (!res) { const d = q.doc; return { ok: false, motivo: 'a tela não mostrou resultado depois de clicar em “' + botao + '”' + (repetida ? ' (pesquisa repetida uma vez)' : ''), botao, alertas: alertasDoQuadro(q) || null, resposta: d ? { titulo: norm(d.title), navegou: q.cargas() > cargas0, linhasAntesDoClique: linhasAntes, igualAntesDoClique: (() => { try { return assinatura(d, ler) === sigAntes; } catch (_) { return null; } })(), avisosCampos: avisosDeCampos(d), mensagens: [...d.querySelectorAll('.infraMensagem, .alert, #divInfraMensagens, .msgErro')].map((e) => norm(e.textContent).slice(0, 200)).filter(Boolean).slice(0, 4), tabelas: tabelas(d).map((t) => ({ cab: t.cab, linhas: t.total })).slice(0, 5), amostra: amostraTabelas(d), contadorZero: RX_ZERO.test(textoSemScript(d)) } : null }; }
    if (res.vazio) return { ok: true, vazio: true, vazioInferido: !!res.inferido, botao, cab: [], linhas: [], registros: 0, paginas: 1 };
    const amp = ampliarPagina(res.doc, true);
    if (amp) { const s = assinatura(res.doc, ler), c = q.cargas(), d0 = res.doc; amp(); const r2 = await esperarResultado(q, ler, { doc0: d0, sig0: s, c0: c, ms: 20000 }); if (r2 && !r2.vazio) res = r2; }
    const total = totalDaTela(res.doc);
    // v0.57: quem chama pode encerrar já na 1ª página (ex.: a tela informou um total que mostra que o filtro não foi aplicado)
    if (pararSe && pararSe(total)) return { ok: true, botao, cab: res.t.cab, linhas: res.t.linhas, registros: total, paginas: 1, interrompida: true, doc: res.doc };
    const vistos = new Set(), linhas = [], nums = new Set();
    // v0.58: com número de processo nas linhas, a leitura segue até os processos distintos somarem o total da tela
    // (linhas sem número — ex.: sublinhas de lembrete ou de partes — não contam)
    const add = (t, d) => { let n = 0; for (const l of t.linhas) { const k = l.join('|'); if (!vistos.has(k)) { vistos.add(k); linhas.push(l); n++; const m = k.match(RX_CNJ); if (m) nums.add(m[0]); } } if (aoPaginar) aoPaginar(d); return n; };
    // v0.75: contarLinhas — telas cujo total conta linhas e não processos (ex.: Relatório de Audiências, em que um processo pode ter duas audiências)
    const lidos = () => contarLinhas ? linhas.length : (nums.size || linhas.length);
    add(res.t, res.doc);
    const cab = res.t.cab, semMudanca = !!res.semMudanca; let paginas = 1, parada = null, detalheParada = null; const recuperacoes = [];
    while (paginas < maxPaginas && (total == null || lidos() < total)) {
      checar();
      const prox = proximaPagina(res.doc); if (!prox) { parada = 'a tela não mostrou o botão/lista da próxima página'; break; }
      const s = assinatura(res.doc, ler), c = q.cargas(), d0 = res.doc;
      prox();
      let r2 = await esperarResultado(q, ler, { doc0: d0, sig0: s, c0: c, ms: 45000 });
      // v0.57: a página seguinte demorou: espera mais uma vez antes de desistir
      if (!r2) r2 = await esperarResultado(q, ler, { doc0: d0, sig0: s, c0: c, ms: 45000 });
      // v0.97: a tela pode já mostrar a página seguinte sem ter “estabilizado” pelo critério acima: aceita se trouxer linhas novas
      if (!r2) { const d = q.doc, t = d && d.body ? ler(d) : null; if (t && t.linhas.some((l) => !vistos.has(l.join('|')))) { r2 = { doc: d, t, vazio: false }; recuperacoes.push({ pagina: paginas + 1, modo: 'linhas novas na tela' }); } }
      // v0.97: ainda sem a página: com seletor de páginas, pede a página diretamente pelo seletor (mais uma espera)
      if (!r2) {
        const d = q.doc, sel = d && d.querySelector('select[name="selInfraPaginacaoSuperior"]');
        if (sel && sel.options.length > paginas) {
          const s2 = assinatura(d, ler), c2 = q.cargas();
          sel.selectedIndex = paginas; sel.dispatchEvent(new Event('change', { bubbles: true }));
          r2 = await esperarResultado(q, ler, { doc0: d, sig0: s2, c0: c2, ms: 60000 });
          if (r2 && !r2.vazio && r2.t && r2.t.linhas.some((l) => !vistos.has(l.join('|')))) recuperacoes.push({ pagina: paginas + 1, modo: 'seletor de páginas' }); else r2 = null;
        }
      }
      if (!r2) { parada = `a página ${paginas + 1} não carregou (tempo esgotado)`; detalheParada = estadoDaParada(q, ler, d0, c, vistos); break; }
      if (r2.vazio) { parada = `a página ${paginas + 1} veio vazia`; break; }
      res = r2; paginas++;
      if (rotulo) ui(`${rotulo}: página ${paginas}${total ? ` (${lidos()} de ${total})` : ''}`);
      if (!add(r2.t, r2.doc)) { parada = `a página ${paginas} repetiu linhas já lidas`; break; }
    }
    if (!parada && paginas >= maxPaginas && total != null && lidos() < total) parada = `limite de ${maxPaginas} páginas`;
    return { ok: true, botao, cab, linhas, registros: total, paginas, incompleta: total != null && lidos() < total, parada, detalheParada, recuperacoes: recuperacoes.length ? recuperacoes : null, doc: res.doc, semMudanca };
  }
  // v0.97: estado da tela quando a página seguinte não carregou (para o diagnóstico; sem números de processo nem nomes)
  function estadoDaParada(q, ler, d0, c0, vistos) {
    try {
      const d = q.doc; if (!d) return { semDocumento: true };
      const t = d.body ? ler(d) : null, sel = d.querySelector('select[name="selInfraPaginacaoSuperior"]');
      return { readyState: d.readyState, mesmoDocumento: d === d0, recarregou: q.cargas() !== c0, titulo: norm(d.title).slice(0, 80),
        tabela: !!t, linhasNaTela: t ? t.linhas.length : 0, linhasNovas: t ? t.linhas.filter((l) => !vistos.has(l.join('|'))).length : 0,
        seletorPaginas: sel ? { opcoes: sel.options.length, selecionada: sel.selectedIndex } : null, botaoProxima: !!proximaPagina(d),
        alertas: alertasDoQuadro(q) ? formaTexto(alertasDoQuadro(q)) : null, avisos: avisosDeCampos(d), mensagens: [...d.querySelectorAll('.infraExcecao, #divInfraExcecao, .alert-danger, #divInfraMensagens')].map((e) => formaTexto(e.textContent)).filter(Boolean).slice(0, 3),
        tamanhoTexto: d.body ? d.body.textContent.length : 0 };
    } catch (e) { return { erro: String(e && e.message || e) }; }
  }
  // preenche os campos de Órgão/Juízo da tela com a unidade, só quando a tela não trouxe a unidade já escolhida
  function unidadeNoQuadro(doc, form, orgao) {
    if (!form) return;
    const def = {}; camposUnidade(form, orgao, def);
    for (const [k, v] of Object.entries(def)) { const el = form.elements[k]; if (el && !el.value) preencher(doc, k, v); }
  }

  // v0.57: Lista de Usuários (menu “Lista de Usuários”, acao usuario_listar_todos): juízes leigos e conciliadores da Unidade
  // pelo tipo de usuário (“JUIZ LEIGO JE”, “CONCILIADOR JE”). Só a pesquisa da própria tela; nenhum cadastro é aberto ou alterado.
  // Os nomes ficam só neste navegador; o diagnóstico leva apenas as quantidades.
  const RX_TIPO_LEIGO = /juiz\w*\s+leig/i, RX_TIPO_CONC = /concilia/i;
  const semAcU = (t) => norm(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // v0.70: a coluna do nome pode vir como “Nome” ou “Usuário”; a tabela também é reconhecida pela legenda (“Lista de Usuários …”)
  const ehColNome = (h) => /nome/i.test(h) || (/usu[áa]rio/i.test(h) && !/tipo|sigla|login|lota/i.test(h));
  function tabelaUsuarios(doc) {
    return tabelas(doc).filter((t) => (t.cab.some(ehColNome) || /usu[áa]rios/i.test(t.titulo)) && !t.linhas.some((l) => RX_CNJ.test(l.join(' ')))).sort((a, b) => b.total - a.total)[0] || null;
  }
  // v0.71: tipo de usuário que indica magistrado (“JUIZ”, “JUIZ SUBSTITUTO”, “MAGISTRADO”), sem confundir com juiz leigo
  const RX_TIPO_MAG = /\bmagistrad|\bju[ií]z(a)?\b|desembargador/i;
  // Lista de Usuários Ativos do Órgão: a da tela aberta (v0.69) ou a obtida clicando em “Consultar” sem nenhum filtro (v0.71).
  // Só leitura: nenhum campo é preenchido; o resultado é o que a própria tela lista para a Unidade.
  async function listaUsuariosDaTela(q, daUnidade, { consultar = false, botaoForm = null } = {}) {
    const modo = consultar ? 'Consultar sem filtro' : 'lista inicial da tela';
    const diag = { modo, tabela: false, colunas: null, colunaTipo: false, registros: null, lidas: 0, paginas: 0, incompleta: false, parada: null, tituloDoOrgao: false, tituloDaUnidade: false, tipos: {} };
    let tb = null;
    if (consultar) {
      const r = await pesquisarNoQuadro(q, { ler: tabelaUsuarios, botaoForm, maxPaginas: Infinity, rotulo: 'Lista de Usuários', vazioPorRecarga: true });
      diag.consulta = { ok: !!r.ok, motivo: r.motivo || null, botao: r.botao || null, vazio: !!r.vazio, registros: r.registros ?? null, paginas: r.paginas || 0, incompleta: !!r.incompleta, parada: r.parada || null,
        mensagens: q.doc ? [...q.doc.querySelectorAll('.infraMensagem, .alert, #divInfraMensagens, .msgErro, .infraExcecao, #divInfraExcecao')].map((e) => mascararTexto(norm(e.textContent)).slice(0, 160)).filter(Boolean).slice(0, 4) : [] };
      if (r.ok && r.linhas && r.linhas.length) { tb = { cab: r.cab, linhas: r.linhas }; diag.registros = r.registros ?? null; diag.paginas = r.paginas || 1; diag.parada = r.parada || null; }
    } else {
      // a lista pode ser montada pelo script da tela depois do carregamento: espera até 12 s
      tb = tabelaUsuarios(q.doc); const t0 = Date.now();
      while (!tb && Date.now() - t0 < 12000) { await sleep(600); tb = q.doc ? tabelaUsuarios(q.doc) : null; if (!tb && Date.now() - t0 > 3000 && q.doc && RX_VAZIO.test(textoSemScript(q.doc))) break; }
      diag.esperaMs = Date.now() - t0;
    }
    const doc = q.doc;
    const RX_TIT = /usu[áa]rios cadastrados ativos do [óo]rg[ãa]o|ativos do [óo]rg[ãa]o\s*[-–:]/i;
    const tit = doc ? ([...doc.querySelectorAll('h1, h2, h3, h4, #divInfraBarraLocalizacao, .infraBarraLocalizacao, .titulo, legend')].map((e) => norm(e.textContent)).find((t) => RX_TIT.test(t))
      || [...doc.body.querySelectorAll('div, span, p, label, td, th')].filter((e) => e.children.length <= 2).map((e) => norm(e.textContent)).find((t) => t.length < 300 && RX_TIT.test(t)) || '') : '';
    diag.tituloDoOrgao = !!tit;
    diag.tituloDaUnidade = !!tit && daUnidade(tit.replace(/^.*?ativos do [óo]rg[ãa]o\s*[-–:]\s*/i, '').replace(/\s+(consultar|cadastro de usu[áa]rios)\b.*$/i, ''));
    // diagnóstico das tabelas da tela (só cabeçalhos, legenda e quantidade de linhas; sem nomes)
    try { diag.tabelasDaTela = tabelas(doc).map((t) => ({ cab: t.cab.slice(0, 10), linhas: t.total, classe: String(t.classe || '').slice(0, 60), legenda: /usu[áa]rio|registro/i.test(t.titulo) ? t.titulo.replace(/[-–]\s*[^()]+?(?=\(|$)/, '').slice(0, 80) : null })).slice(0, 6);
      diag.legendaDaTela = legendaRegistros(doc).legenda ? legendaRegistros(doc).legenda.replace(/[-–]\s*[^()]+?(?=\(|$)/, '').slice(0, 80) : null;
      diag.dataTable = !!doc.querySelector('.dataTables_wrapper, table.dataTable'); diag.tabelasHtml = doc.querySelectorAll('table').length;
      diag.textoVazio = RX_VAZIO.test(textoSemScript(doc)); } catch (_) { /* segue */ }
    if (!tb) return { usar: false, diag };
    diag.tabela = true; diag.colunas = tb.cab.filter(Boolean).slice(0, 12);
    const iN = tb.cab.findIndex((h) => /^nome/i.test(h)) >= 0 ? tb.cab.findIndex((h) => /^nome/i.test(h)) : tb.cab.findIndex(ehColNome);
    const iT = tb.cab.findIndex((h) => /tipo|perfil/i.test(h)), iA = tb.cab.findIndex((h) => /situa|ativ|status/i.test(h));
    const iO = tb.cab.findIndex((h) => /[óo]rg[ãa]o|lota[çc]/i.test(h));
    const iSg = tb.cab.findIndex((h) => /^sigla/i.test(h));   // v1.28: sigla (login) — liga o código da Área de Trabalho ao tipo de usuário
    diag.colunaNome = iN >= 0; diag.colunaTipo = iT >= 0; diag.colunaOrgao = iO >= 0;
    const vistos = new Set(), linhas = [];
    const add = (t) => { let n = 0; for (const l of t.linhas) { const k = l.join('|'); if (!vistos.has(k)) { vistos.add(k); linhas.push(l); n++; } } return n; };
    add(tb);
    if (!consultar) {
      diag.registros = legendaRegistros(doc).registros; diag.paginas = 1;
      // páginas seguintes da própria lista (só leitura), quando a legenda informa mais registros do que a 1ª página mostra
      while (diag.registros != null && linhas.length < diag.registros && diag.paginas < 10) {
        checar();
        const prox = proximaPagina(q.doc); if (!prox) { diag.parada = 'a tela não mostrou a próxima página'; break; }
        const d0 = q.doc, s0 = assinatura(d0, tabelaUsuarios), c = q.cargas();
        prox();
        const r = await esperarResultado(q, tabelaUsuarios, { doc0: d0, sig0: s0, c0: c, ms: 30000 });
        if (!r || !r.t) { diag.parada = 'a página seguinte não carregou'; break; }
        diag.paginas++;
        if (!add(r.t)) { diag.parada = 'a página seguinte repetiu linhas já lidas'; break; }
      }
    }
    diag.lidas = linhas.length;
    diag.incompleta = diag.registros != null && linhas.length < diag.registros;
    // restrição à Unidade: pelo título da tela ou, sem ele, pela coluna de órgão/lotação de cada linha
    const porColuna = !diag.tituloDaUnidade && iO >= 0;
    const restrita = diag.tituloDaUnidade ? 'título da tela (usuários ativos do órgão)' : porColuna ? 'coluna de órgão/lotação' : null;
    const grupos = new Map(), usuarios = [];
    let foraDaUnidade = 0, inativos = 0;
    for (const l of linhas) {
      const tipo = norm(iT >= 0 ? l[iT] || '' : '');
      if (iA >= 0 && /inativ|desativ|bloque|^n[ãa]o$/i.test(norm(l[iA] || ''))) { inativos++; continue; }
      if (porColuna && !daUnidade(l[iO] || '')) { foraDaUnidade++; continue; }
      if (tipo) diag.tipos[tipo] = (diag.tipos[tipo] || 0) + 1;
      const nome = norm(l[iN] || ''); if (nome.length < 3) continue;
      usuarios.push({ nome, tipo, sigla: iSg >= 0 ? norm(l[iSg] || '') : '' });
      const papel = RX_TIPO_LEIGO.test(tipo) ? 'leigo' : RX_TIPO_CONC.test(tipo) ? 'conciliador' : RX_TIPO_MAG.test(tipo) ? 'magistrado' : null; if (!papel) continue;
      if (!grupos.has(tipo)) grupos.set(tipo, { tipo, papel, ok: true, motivo: null, registros: 0, nomes: [], inativos: 0, foraDaUnidade: 0, semCampoUnidade: false, modo, colunas: diag.colunas, restrita });
      const g = grupos.get(tipo); g.registros++;
      if (!g.nomes.includes(nome)) g.nomes.push(nome);
    }
    diag.inativos = inativos; diag.foraDaUnidade = foraDaUnidade; diag.usuariosDaUnidade = usuarios.length;
    // sem coluna de nome e de tipo, ou sem restrição à Unidade, a lista não é usada
    if (iT < 0 || iN < 0 || !restrita) return { usar: false, diag };
    const tipos = [...grupos.values()];
    const out = { ok: true, tela: 'Lista de Usuários', modo, tiposDaTela: Object.keys(diag.tipos), tipos, usuarios, campoUnidade: null, campoUnidadeOpcao: null,
      restrita: tipos.some((t) => t.nomes.length) ? restrita : null, lotacao: [], inventario: null, scriptsLotacao: [], listaInicial: diag,
      motivo: tipos.some((t) => t.nomes.length) ? (diag.incompleta ? 'lista lida em parte (ver listaInicial)' : null) : 'a lista de usuários ativos do órgão não tem juiz leigo, conciliador nem magistrado' };
    return { usar: true, out, diag };
  }
  async function usuariosPorTipo(orgao, sigla) {
    const url = linkDe('usuario_listar_todos');
    if (!url) return { ok: false, motivo: 'tela “Lista de Usuários” não encontrada no menu do perfil' };
    const q = await abrirTelaQuadro(url);
    try {
      const doc = q.doc;
      const selTipo = [...doc.querySelectorAll('select')].find((el) => el.name && [...el.options].some((o) => RX_TIPO_LEIGO.test(o.text) || RX_TIPO_CONC.test(o.text)));
      if (!selTipo) return { ok: false, motivo: 'campo de tipo de usuário (com “Juiz leigo”/“Conciliador”) não encontrado na tela', forms: formsDiag(doc) };
      const form = selTipo.form;
      // tipos dos Juizados Especiais (“… JE”); sem eles, qualquer tipo de juiz leigo/conciliador
      const ops = [...selTipo.options].filter((o) => o.value && (RX_TIPO_LEIGO.test(o.text) || RX_TIPO_CONC.test(o.text)));
      const je = ops.filter((o) => /\bje\b/i.test(o.text));
      const tipos = (je.length ? je : ops).map((o) => ({ valor: o.value, texto: norm(o.text), papel: RX_TIPO_LEIGO.test(o.text) ? 'leigo' : 'conciliador' }));
      // unidade: campo de órgão/lotação da tela, quando houver
      const nomes = [...new Set([orgao && orgao.nome, ...((orgao && orgao.juizos) || [])].filter(Boolean).map((t) => semAcU(t).replace(/^ju[ií]zo d[aeo]s?\s+/, '')))];
      const daUnidade = (t) => { const n = semAcU(t); return !!n && ((sigla && n.includes(sigla.toLowerCase())) || nomes.some((x) => x && (n.includes(x) || x.includes(n) && n.length > 12))); };
      // v0.69: a tela já abre com a “Lista de Usuários Ativos do Órgão” (todos os tipos, título “Usuários Cadastrados Ativos do
      // Órgão - <Unidade>”): lida como está, sem pesquisa; a coluna de tipo separa juízes leigos e conciliadores
      const ini = await listaUsuariosDaTela(q, daUnidade);
      if (ini.usar) { q.fechar(); return ini.out; }
      // v0.71: a tela abre sem a lista; “Consultar” sem nenhum filtro traz todos os usuários ativos da Unidade
      const formSel0 = selTipo.form && selTipo.form.id ? '#' + selTipo.form.id : null;
      let semFiltro = null;
      { const q3 = await abrirTelaQuadro(url);
        try { semFiltro = await listaUsuariosDaTela(q3, daUnidade, { consultar: true, botaoForm: formSel0 }); } catch (e) { if (/sessão/.test(e.message) || parar) throw e; semFiltro = { usar: false, diag: { modo: 'Consultar sem filtro', erro: e.message } }; }
        finally { q3.fechar(); } }
      if (semFiltro.usar) { q.fechar(); semFiltro.out.listaAoAbrir = ini.diag; return semFiltro.out; }
      // v0.61: órgão de lotação — o eproc exige (“setStrSigOrgaoLotacao”): campo(s) cujo nome/id indica lotação, preenchidos com a Unidade
      const todosCampos = form ? [...form.elements, ...(form.id ? doc.querySelectorAll(`[form="${CSS.escape(form.id)}"]`) : [])] : [];
      const lotacao = [];
      for (const el of todosCampos) {
        if (!el.name || !/lota/i.test(el.name + ' ' + (el.id || ''))) continue;
        if (el.tagName === 'SELECT') {
          const os = [...el.options].filter((o) => o.value && (daUnidade(o.text) || (sigla && (o.text + ' ' + o.value).toLowerCase().includes(sigla.toLowerCase()))));
          if (os.length) lotacao.push({ nome: el.name, tipo: el.multiple ? 'select múltiplo' : 'select', valores: el.multiple ? os.map((o) => o.value) : [os[0].value], opcao: norm(os[0].text).slice(0, 80), qtdOpcoes: el.options.length });
          else lotacao.push({ nome: el.name, tipo: 'select', valores: [], qtdOpcoes: el.options.length, semOpcaoDaUnidade: true, amostra: [...el.options].slice(0, 4).map((o) => norm(o.text).slice(0, 60)) });
        } else if (!['button', 'submit', 'checkbox', 'radio'].includes((el.type || '').toLowerCase()) && sigla) lotacao.push({ nome: el.name, tipo: el.type || 'text', valores: [sigla], opcao: sigla });
      }
      const lotUsar = lotacao.filter((x) => x.valores.length);
      const preencherLotacao = (d) => { for (const x of lotUsar) preencher(d, x.nome, x.valores.length > 1 ? x.valores : x.valores[0]); };
      const definirLotacao = () => { const def = {}, multi = {}; for (const x of lotUsar) { if (x.valores.length > 1 || /\[\]$/.test(x.nome)) multi[x.nome] = x.valores; else def[x.nome] = x.valores[0]; } return { def, multi }; };
      // inventário do formulário (só nomes e tipos; sem nomes de pessoas), para ajustar a pesquisa
      const inventario = [...new Map(todosCampos.filter((el) => el.name && !/^selectItem/i.test(el.name)).map((el) => [el.name, { nome: el.name, tipo: el.tagName === 'SELECT' ? (el.multiple ? 'select múltiplo' : 'select') : (el.type || ''), qtdOpcoes: el.options ? el.options.length : undefined }])).values()].slice(0, 60);
      let campoUnidade = null;
      for (const el of (form || doc).querySelectorAll('select')) {
        if (el === selTipo || !el.name || /lota/i.test(el.name + ' ' + (el.id || ''))) continue;
        const o = [...el.options].find((x) => x.value && daUnidade(x.text));
        if (o) { campoUnidade = { nome: el.name, valor: o.value, opcao: norm(o.text).slice(0, 80) }; break; }
      }
      const nomeTipo = selTipo.name, formSel = form && form.id ? '#' + form.id : null;
      const out = { ok: false, tela: 'Lista de Usuários', tiposDaTela: ops.map((o) => norm(o.text)), tipos: [], campoUnidade: campoUnidade ? campoUnidade.nome : null,
        campoUnidadeOpcao: campoUnidade ? campoUnidade.opcao : null, restrita: null, lotacao: lotacao.map(({ valores, ...x }) => ({ ...x, preenchido: valores.length })), inventario,
        scriptsLotacao: trechosScript(doc, /lota[cç]/i).slice(0, 3), listaInicial: semFiltro.diag, listaAoAbrir: ini.diag };
      q.fechar();
      // v0.58: cada pesquisa numa tela recém-aberta (depois da 1ª pesquisa a tela pode esconder o formulário)
      const pesquisa = async (t, comCampo) => {
        const q2 = await abrirTelaQuadro(url);
        try {
          const r = await pesquisarNoQuadro(q2, { preparar: (d) => { preencher(d, nomeTipo, t.valor); preencherLotacao(d); if (comCampo && campoUnidade) preencher(d, campoUnidade.nome, campoUnidade.valor); },
            ler: tabelaUsuarios, botaoForm: formSel, maxPaginas: Infinity, rotulo: 'Lista de Usuários' });
          const d = q2.doc;
          if (!r.ok || !r.linhas || !r.linhas.length) r.telaDiag = { titulo: d ? norm(d.title).slice(0, 80) : null, acao: d ? ((d.location.href.match(/acao=([a-zA-Z_0-9/]+)/) || [])[1] || null) : null,
            vazioInferido: !!r.vazioInferido, textoVazio: !!(d && RX_VAZIO.test(textoSemScript(d))), formulario: !!(d && d.querySelector('[name="' + nomeTipo + '"]')),
            mensagens: d ? [...d.querySelectorAll('.infraMensagem, .alert, #divInfraMensagens, .msgErro, .invalid-feedback')].map((e) => norm(e.textContent).slice(0, 120)).filter(Boolean).slice(0, 4) : [], tabelas: d ? tabelas(d).map((x) => ({ cab: x.cab.slice(0, 10), linhas: x.total })).slice(0, 5) : [], alertas: alertasDoQuadro(q2) || null,
            dataTable: !!(d && d.querySelector('.dataTables_wrapper, table.dataTable')), botoes: d ? [...d.querySelectorAll('button,input[type=submit],input[type=button]')].map(textoBotao).filter(Boolean).slice(0, 12) : [] };
          return r;
        } finally { q2.fechar(); }
      };
      // v0.60: envio direto do formulário da tela (como o navegador faria ao clicar em pesquisar), quando a pesquisa pela tela não traz a tabela
      const direto = async (t, comCampo, inferir = false) => {
        const r0 = await baixar(url); if (sessaoExpirada(r0)) throw new Error('sessão expirada');
        const f = [...r0.doc.querySelectorAll('form')].find((x) => x.querySelector(`[name="${CSS.escape(nomeTipo)}"]`));
        if (!f) return { ok: false, motivo: 'formulário da Lista de Usuários não encontrado (envio direto)' };
        const L = definirLotacao();
        const definir = Object.assign({ [nomeTipo]: t.valor }, L.def), multi = Object.assign({}, L.multi);
        if (comCampo && campoUnidade) definir[campoUnidade.nome] = campoUnidade.valor;
        // sem campo de lotação reconhecido: nomes usuais do parâmetro, com a sigla da Unidade (a tela só lista; nada é gravado)
        if (inferir && sigla) { multi['selOrgaoLotacao[]'] = [sigla]; definir.selOrgaoLotacao = sigla; definir.hdnSigOrgaoLotacao = sigla; definir.txtSigOrgaoLotacao = sigla; definir.selSigOrgaoLotacao = sigla; }
        const b = [...f.querySelectorAll('button, input[type=submit]'), ...r0.doc.querySelectorAll(f.id ? `[form="${CSS.escape(f.id)}"]` : 'x-nada')].find((x) => RX_BOTAO_PESQ.test(textoBotao(x)) && !RX_BOTAO_NAO.test(textoBotao(x) + ' ' + (x.id || '') + ' ' + (x.name || '')));
        if (b && b.name) definir[b.name] = b.value || textoBotao(b);
        await sleep(PAUSA_MS);
        const r = await enviarMinimo(f, r0.url || url, { definir, multi, incluirOcultos: true });
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        const tb = tabelaUsuarios(r.doc), lg = legendaRegistros(r.doc);
        if (tb && tb.linhas.length) return { ok: true, cab: tb.cab, linhas: tb.linhas, registros: lg.registros ?? tb.linhas.length, modo: 'envio direto', incompleta: lg.registros != null && tb.linhas.length < lg.registros };
        const vazio = RX_VAZIO.test(textoSemScript(r.doc));
        return { ok: vazio, vazio, cab: [], linhas: [], registros: vazio ? 0 : null, modo: 'envio direto', telaDiag: Object.assign({ botaoEnviado: b ? (b.name || textoBotao(b)) : null, status: r.status }, respostaDiag(r)) };
      };
      const temLinhas = (r) => r && r.ok && r.linhas && r.linhas.length;
      for (const t of tipos) {
        checar(); await sleep(PAUSA_MS);
        ui(`Lista de Usuários: ${t.texto}…`);
        const tentativas = [];
        let r = null, semCampo = false;
        // ordem: pela tela com o campo de unidade/localidade; envio direto com ele; e, sem resultado, envio direto sem o campo (filtrando pela coluna de órgão)
        const ordem = [['tela', true], ['direto', true], ['direto', false]];
        if (!lotUsar.length && sigla) ordem.push(['inferido', true]);
        for (const [modo, comCampo] of ordem) {
          if (!comCampo && !campoUnidade) continue;
          checar();
          let x; try { x = modo === 'tela' ? await pesquisa(t, comCampo) : await direto(t, comCampo, modo === 'inferido'); } catch (e) { if (/sessão/.test(e.message) || parar) throw e; x = { ok: false, motivo: e.message }; }
          tentativas.push({ modo, comCampoUnidade: comCampo && !!campoUnidade, ok: !!x.ok, linhas: x.linhas ? x.linhas.length : 0, registros: x.registros ?? null, motivo: x.motivo || null, telaDiag: x.telaDiag || null });
          if (temLinhas(x)) { r = x; semCampo = !comCampo; break; }
          if (!r || (!r.ok && x.ok)) r = x;
          await sleep(PAUSA_MS);
        }
        const item = { tipo: t.texto, papel: t.papel, ok: r.ok, motivo: r.motivo || null, registros: r.registros ?? (r.linhas ? r.linhas.length : 0), nomes: [], inativos: 0, foraDaUnidade: 0, semCampoUnidade: semCampo, modo: r.modo || 'tela', tentativas };
        if (r.ok && r.linhas && r.linhas.length) {
          const iN = r.cab.findIndex((h) => /^nome/i.test(h)) >= 0 ? r.cab.findIndex((h) => /^nome/i.test(h)) : r.cab.findIndex((h) => /nome/i.test(h));
          const iO = r.cab.findIndex((h) => /[óo]rg[ãa]o|lota[çc]|unidade|vara|ju[ií]zo|localidade/i.test(h));
          const iA = r.cab.findIndex((h) => /situa|ativ|status/i.test(h));
          const iT = r.cab.findIndex((h) => /tipo/i.test(h));
          item.colunas = r.cab.filter(Boolean).slice(0, 12);
          // coluna de órgão: filtra quando a pesquisa não ficou restrita pelo campo, ou quando ao menos uma linha é reconhecida como da Unidade
          const usaColuna = iO >= 0 && (semCampo || !campoUnidade || r.linhas.some((l) => daUnidade(l[iO] || '')));
          for (const l of r.linhas) {
            const nome = norm(l[iN] || ''); if (nome.length < 3) continue;
            if (iA >= 0 && /inativ|desativ|bloque|^n[ãa]o$/i.test(norm(l[iA] || ''))) { item.inativos++; continue; }
            if (iT >= 0 && l[iT] && !(t.papel === 'leigo' ? RX_TIPO_LEIGO : RX_TIPO_CONC).test(l[iT])) continue;
            if (usaColuna && !daUnidade(l[iO] || '')) { item.foraDaUnidade++; continue; }
            item.nomes.push(nome);
          }
          item.nomes = [...new Set(item.nomes)];
          item.restrita = usaColuna ? 'coluna de órgão/lotação' : campoUnidade && !semCampo ? `campo da tela (${campoUnidade.opcao})` : null;
        }
        out.tipos.push(item);
      }
      out.ok = out.tipos.some((x) => x.ok);
      const comNomes = out.tipos.filter((x) => x.nomes.length);
      out.restrita = comNomes.length && comNomes.every((x) => x.restrita) ? [...new Set(comNomes.map((x) => x.restrita))].join('; ') : null;
      if (out.ok && !comNomes.length) out.motivo = 'a pesquisa não trouxe usuários desses tipos para a Unidade';
      else if (out.ok && !out.restrita) out.motivo = 'a tela não permitiu restringir a pesquisa à Unidade (sem campo nem coluna de órgão/lotação): os nomes não foram usados';
      return out;
    } finally { q.fechar(); }
  }

  // v0.17: Relatório de remessas em aberto (juízes leigos). Abre a tela pelo link do menu (GET); se ela não trouxer tabela,
  // envia só o formulário de pesquisa da própria tela, sem filtros (como o botão "Pesquisar"). Nada é alterado.
  const RX_TELA_REMESSAS = /remessas?\s+em\s+aberto/i;
  // Tabela da tela de remessas: a lista de processos (com número CNJ) ou, se a tela só totaliza, a maior tabela do eproc
  // v0.66: a tela nova monta a lista com DataTables (sem a classe infraTable); a tabela é reconhecida pelo cabeçalho
  // (“Juiz Leigo”, “Processo”, “Data Remessa”). Linhas de aviso da DataTable (“Nenhum registro”, “Processando…”) não contam,
  // e o número do processo sem máscara (20 dígitos) é posto no formato CNJ.
  const RX_CAB_REMESSAS = /juiz\s*leigo|remess|destinat/i;
  const cnjDe20 = (v) => String(v).replace(/(^|\D)(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})(?!\d)/g, '$1$2-$3.$4.$5.$6.$7');
  const tabelaRemessas = (doc) => {
    const ts = tabelas(doc).map((t) => { const linhas = t.linhas.filter((r) => r.filter((c) => norm(c)).length >= 2).map((r) => r.map(cnjDe20)); return { ...t, linhas, total: linhas.length }; }).filter((t) => t.total);
    const maior = (xs) => xs.sort((a, b) => b.total - a.total)[0] || null;
    return maior(ts.filter((t) => t.linhas.some((r) => r.some((c) => RX_CNJ.test(c)))))
      || maior(ts.filter((t) => /infraTable|dataTable/i.test(t.classe) || (t.cab.some((h) => RX_CAB_REMESSAS.test(h)) && t.cab.some((h) => /processo/i.test(h)))));
  };
  const formsDiag = (doc) => [...doc.querySelectorAll('form')].map((f) => ({ id: f.id || '', acao: ((f.getAttribute('action') || '').match(/acao=([a-zA-Z_0-9]+)/) || [])[1] || '',
    campos: [...f.querySelectorAll('input,select,textarea')].filter((el) => el.name && (el.type || '') !== 'hidden').map((el) => ({ nome: el.name, tipo: el.tagName === 'SELECT' ? 'select' : el.type || '', qtdOpcoes: el.options ? el.options.length : undefined,
      // v0.46: opções de listas que não são de pessoas (situação, tipo, status) — para conferir os filtros da tela
      opcoes: el.options && el.options.length <= 40 && /situa|tipo|status/i.test(el.name + ' ' + el.id) && !/usuario|leig|concil|magistr|juiz|pessoa/i.test(el.name + ' ' + el.id) ? [...el.options].map((o) => norm(o.text)).slice(0, 40) : undefined,
      marcado: (el.type === 'checkbox' || el.type === 'radio') ? !!el.checked : undefined })).slice(0, 40) }))
    .filter((f) => !/pesquisarapida|formpesquisa/i.test(f.id + f.acao));
  // Opções da lista de juízes leigos da tela de remessas (campo IdUsuarioJuizLeigo ou equivalente)
  const opcoesLeigoRemessas = (doc) => { const sel = [...doc.querySelectorAll('select')].find((el) => /leig/i.test(el.name + ' ' + el.id));
    return sel ? [...sel.options].filter((o) => o.value && !/^(selecione|todos|todas)/i.test(norm(o.text))).map((o) => norm(o.text)).filter(Boolean).slice(0, 60) : []; };
  // v0.44: remessas pela própria tela — todos os leigos numa pesquisa; se a tela exigir o leigo, um de cada vez
  async function remessasPelaTela(url, orgao) {
    const q = await abrirTelaQuadro(url);
    try {
      const acharForm = (d) => d.getElementById('frmFiltroRemessasEmAberto') || [...d.querySelectorAll('form')].find((f) => /remess/i.test(f.getAttribute('action') || '') && !/pesquisarapida/i.test(f.id));
      const form0 = acharForm(q.doc);
      const fsel = form0 && form0.id ? '#' + CSS.escape(form0.id) : null;
      const selL = form0 ? [...form0.querySelectorAll('select')].find((el) => /leig/i.test(el.name + ' ' + el.id)) : null;
      const prep = (leigo) => (d) => { const f = acharForm(d); unidadeNoQuadro(d, f, orgao); if (selL) preencher(d, selL.name, leigo || ''); };
      ui('Remessas em aberto: pesquisa pela tela do eproc…');
      const r = await pesquisarNoQuadro(q, { preparar: prep(''), ler: tabelaRemessas, botaoForm: fsel, rotulo: 'Remessas em aberto', aceitarSemMudanca: true });
      const diag = { modo: 'pela tela', botao: r.botao || null, paginas: r.paginas || 0, linhas: r.linhas ? r.linhas.length : 0, registros: r.registros ?? null, motivo: r.motivo || null, resposta: r.resposta || null, semMudanca: !!r.semMudanca };
      if (r.ok && (r.linhas.length || r.vazio)) return { ok: true, cab: r.cab, linhas: r.linhas, registros: r.registros ?? r.linhas.length, incompleta: !!r.incompleta, zero: !!r.vazio, diag };
      // a tela exige escolher o leigo: pesquisa cada um (mesma tela, só consulta)
      if (!selL) return { ok: false, diag };
      const ops = [...selL.options].filter((o) => o.value && !/^(selecione|todos|todas)/i.test(norm(o.text)));
      const agregar = []; let zeros = 0;
      for (const o of ops) {
        checar();
        ui(`Remessas em aberto: ${norm(o.text).split(' ')[0]}…`);
        const rr = await pesquisarNoQuadro(q, { preparar: prep(o.value), ler: tabelaRemessas, botaoForm: fsel, aceitarSemMudanca: true });
        if (rr.ok && rr.vazio) zeros++;
        else if (rr.ok) agregar.push({ quem: norm(o.text), r: rr });
      }
      diag.porLeigo = { opcoes: ops.length, comLinhas: agregar.length, zero: zeros };
      if (!agregar.length) return zeros === ops.length && ops.length ? { ok: true, cab: [], linhas: [], registros: 0, zero: true, diag } : { ok: false, diag };
      const cab = ['Pessoa selecionada na pesquisa', ...agregar[0].r.cab];
      return { ok: true, porPessoa: true, cab, linhas: agregar.flatMap((x) => x.r.linhas.map((l) => [x.quem, ...l])), registros: agregar.reduce((a, x) => a + (x.r.registros ?? x.r.linhas.length), 0), incompleta: agregar.some((x) => x.r.incompleta), diag };
    } finally { q.fechar(); }
  }
  async function remessasEmAberto(orgao) {
    const it = mapearMenu().find((i) => RX_TELA_REMESSAS.test(i.texto) && !RX_ESCRITA.test(i.acao));
    if (!it) return { ok: false, motivo: 'a tela “Relatório de remessas em aberto” não aparece no menu deste perfil' };
    const url = linkDe(it.acao);
    const out = { ok: true, acao: it.acao, texto: it.texto, cab: [], linhas: [], tentativas: [] };
    let r = await baixar(url);
    if (sessaoExpirada(r)) throw new Error('sessão expirada');
    const base = r.url || url;
    out.formsTela = formsDiag(r.doc);
    out.respostaTela = respostaDiag(r);
    // v0.42: nomes da lista "Juiz leigo" da própria tela (identifica quem é juiz leigo na Unidade; só leitura das opções)
    out.leigosOpcoes = opcoesLeigoRemessas(r.doc);
    // v0.44: primeiro pela própria tela (o envio direto do formulário volta sem a tabela nesta tela)
    try {
      const pt = await remessasPelaTela(url, orgao);
      out.tentativas.push(pt.diag);
      if (pt.ok) {
        const lg0 = { registros: pt.registros, legenda: '' };
        Object.assign(out, { cab: pt.cab, linhas: pt.linhas, porPessoa: !!pt.porPessoa, zero: !!pt.zero, incompleta: !!pt.incompleta, fonte: 'pela tela', ...lg0 });
        return out;
      }
    } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.tentativas.push({ modo: 'pela tela', erro: e.message }); }
    let t = tabelaRemessas(r.doc);
    out.tentativas.push({ modo: 'abrir tela', tabela: !!t });
    const agregar = [];
    if (!t) {
      for (const form of r.doc.querySelectorAll('form')) {
        const act = ((form.getAttribute('action') || '').match(/acao=([a-zA-Z_0-9]+)/) || [])[1] || '';
        if (/pesquisa_rapida|lote|prefer/i.test(act + ' ' + form.id) || /pesquisarapida/i.test(form.id) || RX_ESCRITA.test(act)) continue;
        if (act && act !== it.acao && !act.startsWith(it.acao) && !/remess/i.test(act)) continue;
        const definir = Object.assign({}, PAG0);
        camposUnidade(form, orgao, definir);   // v0.23: a tela exige a Secretaria/Órgão (campo IdOrgaoSecretaria)
        const hoje = new Date(), ini = new Date(Date.now() - 730 * 864e5);
        for (const pp of paresPeriodo(form).filter((x) => !x.escondido)) {
          const f = (d) => pp.iso ? d.toISOString().slice(0, 10) : dataBR(d);
          definir[pp.ini] = f(ini); if (pp.fim) definir[pp.fim] = f(hoje);
        }
        const p100 = valorRadio100(form, r.doc); if (p100) definir.paginacao = p100;
        await sleep(PAUSA_MS);
        let r2;
        try { r2 = await enviarMinimo(form, base, { definir }); } catch (e) { out.tentativas.push({ form: form.id, erro: e.message }); continue; }
        if (sessaoExpirada(r2)) throw new Error('sessão expirada');
        t = tabelaRemessas(r2.doc);
        out.tentativas.push({ modo: 'pesquisar', form: form.id, acaoForm: act, campos: Object.keys(definir).filter((k) => !/Pagina/.test(k)), tabela: !!t, ...(t ? {} : respostaDiag(r2)) });
        if (t) { r = r2; break; }
        // a tela exige escolher a pessoa: pesquisa uma de cada vez (só leitura), no máximo 20
        const selP = [...form.querySelectorAll('select')].find((el) => /leig|destinat|usu|juiz|respons/i.test(el.name + ' ' + el.id));
        if (!selP) continue;
        const ops = [...selP.options].filter((o) => o.value && !/^(selecione|todos|todas)/i.test(norm(o.text))).slice(0, 20);
        if (!out.leigosOpcoes.length && /leig/i.test(selP.name + ' ' + selP.id)) out.leigosOpcoes = ops.map((o) => norm(o.text)).filter(Boolean);
        out.vazioPorPessoa = [];
        let semResp = 0;
        for (const o of ops) {
          await sleep(PAUSA_MS);
          let r3;
          try { r3 = await enviarMinimo(form, base, { definir: Object.assign({}, definir, { [selP.name]: o.value }) }); } catch (e) { semResp++; continue; }
          if (sessaoExpirada(r3)) throw new Error('sessão expirada');
          const t3 = tabelaRemessas(r3.doc);
          if (t3) agregar.push({ quem: norm(o.text), t: t3 });
          // "nenhum registro": a pessoa não tem remessa em aberto (resposta válida, conta zero)
          else if (/nenhum (registro|processo)|n[aã]o (foram )?encontrad|sem registros/i.test(textoSemScript(r3.doc))) out.vazioPorPessoa.push(norm(o.text));
          else { semResp++; if (!out.respostaPessoa) out.respostaPessoa = { ...respostaDiag(r3), trechos: trechosScript(r3.doc, /remessas_em_aberto|DataTable|ajax\(|\.load\(|fetch\(/).slice(0, 5) }; }
        }
        out.tentativas.push({ modo: 'pesquisar por pessoa', campo: selP.name, opcoes: ops.length, comTabela: agregar.length, nenhumRegistro: out.vazioPorPessoa.length, semResposta: semResp });
        if (agregar.length) break;
      }
    }
    out.formularios = formularios(r.doc);
    if (agregar.length) {
      const cab = ['Pessoa selecionada na pesquisa', ...agregar[0].t.cab];
      Object.assign(out, { cab, linhas: agregar.flatMap((x) => x.t.linhas.map((l) => [x.quem, ...l])), porPessoa: true });
      return out;
    }
    // todas as pessoas responderam "nenhum registro": não há remessa em aberto (zero), o que também é resultado
    if (!t && out.vazioPorPessoa && out.vazioPorPessoa.length && out.vazioPorPessoa.length === out.leigosOpcoes.length) return { ...out, ok: true, zero: true, cab: [], linhas: [] };
    if (!t) return { ...out, ok: false, motivo: 'a tela não trouxe tabela' };
    const lg = legendaRegistros(r.doc);
    Object.assign(out, { cab: t.cab, linhas: t.linhas, ...lg });
    return out;
  }

  // Telas de requisições de pagamento (precatório/RPV): só consulta/relatório, aberta por GET. Nenhum formulário é enviado.
  const RX_TELA_REQ = /requisi[cç][oõ]es?\s+de\s+pagamento|requisi[cç][aã]o\s+de\s+pequeno|\brpv\b|precat[oó]rio/i;
  const RX_TELA_REQ_ESCRITA = /cadastr|inclu|expedi|nova|novo|gerar|emitir|alterar|editar|exclu|cancel|assinar|enviar|transmit|confirmar|preencher|minuta|calcul|atualizar|vincular|selecionar/i;
  async function requisicoesPagamento() {
    const itens = mapearMenu().filter((i) => RX_TELA_REQ.test(i.texto + ' ' + i.acao.replace(/_/g, ' ')));
    const out = { ok: false, menu: itens.map((i) => ({ texto: i.texto, acao: i.acao, leitura: ehLeitura(i.acao) && !RX_TELA_REQ_ESCRITA.test(i.acao + ' ' + i.texto) })), telas: [] };
    if (!itens.length) return { ...out, motivo: 'nenhuma tela de requisição de pagamento (precatório/RPV) no menu deste perfil' };
    for (const it of out.menu.filter((x) => x.leitura).slice(0, 2)) {
      checar();
      await sleep(PAUSA_MS);
      const r = await baixar(linkDe(it.acao));
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      const t = tabelaDeProcessos(r.doc) || tabelas(r.doc).filter((x) => /infraTable/.test(x.classe) && x.total).sort((a, b) => b.total - a.total)[0] || null;
      out.telas.push({ texto: it.texto, acao: it.acao, tabela: !!t, cab: t ? t.cab : [], linhas: t ? t.linhas : [], ...legendaRegistros(r.doc), formsTela: formsDiag(r.doc), ...(t ? {} : { resposta: respostaDiag(r) }) });
      if (t) out.ok = true;
    }
    if (!out.telas.length) out.motivo = 'as telas encontradas no menu não são de consulta (não foram abertas)';
    else if (!out.ok) out.motivo = 'a tela abriu sem tabela (pode exigir pesquisa com filtros; abra-a manualmente e o painel lê o resultado)';
    return out;
  }

  // Links dos processos numa página de lista: número → endereço da capa do processo (com o "hash" do eproc)
  function linksProcessos(doc, base, mapa) {
    for (const a of doc.querySelectorAll('a[href*="processo_selecionar"]')) {
      const h = (a.getAttribute('href') || '').replace(/&amp;/g, '&');
      let num = (norm(a.textContent).match(RX_CNJ) || [])[0];
      if (!num) { const d = (h.match(/num_processo=(\d{20})/) || [])[1]; if (d) num = `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`; }
      if (num && !mapa[num]) { try { mapa[num] = new URL(h, base).href; } catch (_) { /* endereço inválido */ } }
    }
  }

  // Histórico de Processos por Localizador: processos que estavam nos localizadores de baixa em datas passadas
  // (um dia por mês, nos últimos 12 meses). Serve de amostra de processos já baixados para medir a duração pelos eventos.
  async function historicoPelaTela(url, locs, out) {
    const q = await abrirTelaQuadro(url);
    try {
      out.pelaTela = { consultas: 0, comLinhas: 0, botao: null }; let falhas = 0;
      for (let m = 1; m <= 12; m++) {
        const d = new Date(); d.setDate(15); d.setMonth(d.getMonth() - m);
        for (const o of locs) {
          checar(); ui(`Histórico de baixas (pela tela): ${m}/12 meses`);
          const r = await pesquisarNoQuadro(q, { preparar: (doc) => { preencher(doc, 'selLocalizadorOrgao', o.valor); preencher(doc, 'dtaData', dataBR(d)); }, maxPaginas: Infinity,
            aoPaginar: (doc) => linksProcessos(doc, doc.location.href, out.processos) });
          out.pelaTela.consultas++; out.pelaTela.botao = r.botao || out.pelaTela.botao;
          if (!r.ok) { if (!out.pelaTela.motivo) out.pelaTela.motivo = r.motivo; if (/botão/.test(r.motivo || '') || ++falhas >= 2) return out; continue; }
          falhas = 0;
          const antes = Object.keys(out.processos).length;
          for (const l of r.linhas || []) { const n = (l.join(' ').match(RX_CNJ) || [])[0]; if (n && !(n in out.processos)) out.processos[n] = null; }
          if (Object.keys(out.processos).length > antes || r.linhas.length) out.pelaTela.comLinhas++;
        }
      }
      out.comLinhas += out.pelaTela.comLinhas; out.consultas += out.pelaTela.consultas; out.fonte = 'pela tela';
      return out;
    } finally { q.fechar(); }
  }
  async function historicoBaixas(rHist, base) {
    const form = rHist.doc.getElementById('frmHistoricoLocalizador') || rHist.doc.querySelector('form[action*="processo_localizador_historico"]');
    const sel = form && form.querySelector('select[name="selLocalizadorOrgao"]');
    if (!form || !sel) return { ok: false, motivo: 'tela sem o formulário esperado' };
    const locs = [...sel.options].filter((o) => o.value && /aguarda baixa|remeter ao distribuidor - baixa|arquivamento|aguarda arquiv/i.test(o.text)).slice(0, 3);
    const out = { ok: true, localizadores: locs.map((o) => norm(o.text)), consultas: 0, comLinhas: 0, processos: {}, resposta: null };
    if (!locs.length) return { ...out, ok: false, motivo: 'nenhum localizador de baixa/arquivamento encontrado' };
    for (let m = 1; m <= 12; m++) {
      const d = new Date(); d.setDate(15); d.setMonth(d.getMonth() - m);
      // v0.44: o 1º mês não trouxe nada pelo envio direto: o histórico inteiro é pesquisado pela própria tela
      if (m === 2 && !out.comLinhas) {
        try { return await historicoPelaTela(rHist.url || base, locs.map((o) => ({ valor: o.value, texto: norm(o.text) })), out); }
        catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.pelaTela = { erro: e.message }; break; }
      }
      for (const o of locs) {
        await sleep(PAUSA_MS);
        ui(`Histórico de baixas: ${m}/12 meses`);
        const r = await enviar(form, base, { definir: { selLocalizadorOrgao: o.value, dtaData: dataBR(d) } });
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        out.consultas++;
        const antes = Object.keys(out.processos).length;
        linksProcessos(r.doc, r.url || base, out.processos);
        const t = tabelaDeProcessos(r.doc);
        if (t) for (const l of t.linhas) { const n = (l.join(' ').match(RX_CNJ) || [])[0]; if (n && !(n in out.processos)) out.processos[n] = null; }
        if (Object.keys(out.processos).length > antes) out.comLinhas++;
        else if (!out.resposta) out.resposta = respostaDiag(r);
      }
    }
    return out;
  }

  // Capa e eventos de um processo: data de autuação, juízo, magistrado e lista de eventos (data/hora e descrição)
  // v0.45: magistrado da capa pelo rótulo "Juiz(a):" / "Magistrado(a):" — no elemento seguinte ao rótulo ou no texto da capa,
  // cortando no rótulo seguinte (que pode ter várias palavras, ex.: "Classe da ação:")
  const RX_ROT_MAG = /^(?:Magistrad[oa](?:\(a\))?|Juiz\(a\)|Ju[ií]za|Juiz)\s*:?$/i;
  const RX_FIM_MAG = /\s+(?:Classe|Compet[eê]ncia|Assunto|[ÓO]rg[ãa]o|Situa[çc][ãa]o|Autua[çc][ãa]o|Data|Valor|Localizador|Processo|Ju[ií]zo|Prioridade|Segredo|Sigilo|N[íi]vel|Tipo|Rito|Polo|Partes?|Autor|R[ée]u|Procedimento|Distribui|Vara|Secretaria|Lembrete|Chave|Juizado)\b.*$/;
  function magistradoDaCapa(doc, texto) {
    for (const el of doc.querySelectorAll('label, span, td, th, dt, div, b, strong')) {
      if (el.children.length > 2 || (el.textContent || '').length > 40 || !RX_ROT_MAG.test(norm(el.textContent))) continue;
      const prox = el.nextElementSibling || (el.parentElement && el.parentElement.nextElementSibling);
      const v = prox ? norm(prox.textContent).replace(RX_FIM_MAG, '') : '';
      if (v && v.length >= 3 && v.length < 120 && !/:$/.test(v)) return v;
      const resto = norm((el.parentElement ? el.parentElement.textContent : '')).replace(/^.*?(?:Magistrad[oa](?:\(a\))?|Juiz\(a\)|Ju[ií]za|Juiz)\s*:\s*/i, '').replace(RX_FIM_MAG, '');
      if (resto && resto.length >= 3 && resto.length < 120) return resto;
    }
    const m = texto.match(/(?:Magistrad[oa](?:\(a\))?|Juiz\(a\)|Ju[ií]za|Juiz)\s*:\s*([^:]{3,160})/);
    if (!m) return '';
    return m[1].replace(RX_FIM_MAG, '').trim().slice(0, 100);
  }
  // v0.55: “Magistrado(s):” da caixa “Informações do Evento” da linha do evento (atributos como onmouseover/title ou elemento oculto).
  // Só o que já vem na página do processo; nenhuma consulta extra é feita. Com mais de um nome, prefere o “Juiz da Fase”.
  const entidades = (t) => t.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  function magistradoDoEvento(tr) {
    const fontes = [];
    for (const el of [tr, ...tr.querySelectorAll('*')]) for (const a of el.attributes) if (/magistrad/i.test(a.value)) fontes.push(a.value);
    if (/magistrad[oa]\s*\(s\)/i.test(tr.textContent || '')) fontes.push(tr.innerHTML);
    for (let f of fontes) {
      f = entidades(entidades(f)).replace(/<br\s*\/?>|<\/(?:td|tr|th|div|p|li|dd|dt|span|b|strong|u)>/gi, ' | ').replace(/<[^>]*>/g, ' ').replace(/\\n|\\r|\\t/g, ' ');
      const i = f.search(/Magistrad[oa]\s*\(s\)\s*:?|Magistrad[oa]s?\s*:/i); if (i < 0) continue;
      const resto = f.slice(i).replace(/^Magistrad[oa]s?\s*(?:\(s\))?\s*:?/i, '');
      const nomes = [];
      for (const seg of resto.split('|').map((x) => norm(x).replace(/^['",;]+|['",;)]+$/g, '').trim()).filter(Boolean)) {
        if (/:\s*$|^(?:data|evento|usu[aá]rio|documento|descri)/i.test(seg) || nomes.length >= 4) break;
        if (seg.length >= 3 && seg.length < 140) nomes.push(seg);
      }
      const v = nomes.find((x) => /fase/i.test(x)) || nomes[0];
      if (v) return v.slice(0, 120);
    }
    return '';
  }
  function lerProcesso(doc) {
    const texto = norm(doc.body ? doc.body.textContent : '');
    // valor de um campo da capa pelo id; se o elemento for só o rótulo ("Órgão Julgador:"), usa o elemento seguinte
    const porId = (rx) => {
      for (const el of [...doc.querySelectorAll('[id]')].filter((e) => rx.test(e.id) && !/^(SELECT|OPTION|SCRIPT|INPUT|TEXTAREA|FORM|TABLE)$/.test(e.tagName) && norm(e.textContent) && norm(e.textContent).length < 200)) {
        let t = norm(el.textContent);
        // rótulo sozinho (com ou sem dois-pontos): o valor está no elemento seguinte
        if (/:\s*$/.test(t) || /^(?:compet[êe]ncia|[óo]rg[ãa]o julgador|ju[ií]z\(a\)|magistrad[oa](?:\(a\))?|data de autua[çc][ãa]o)$/i.test(t)) t = el.nextElementSibling ? norm(el.nextElementSibling.textContent) : '';
        else t = t.replace(/^(?:[ÓO]rg[ãa]o Julgador|Ju[ií]zo(?: Deprecado)?|Magistrad[oa](?:\(a\))?|Juiz\(a\)|Data de autua[çc][ãa]o|Autua[çc][ãa]o|Compet[êe]ncia)\s*:\s*/i, '');
        if (t && t.length < 200) return t;
      }
      return '';
    };
    const aut = (porId(/autuacao/i).match(/\d{2}\/\d{2}\/\d{4}/) || texto.match(/autua[çc][ãa]o:?\s*(\d{2}\/\d{2}\/\d{4})/i) || [])[1] || (porId(/autuacao/i).match(/\d{2}\/\d{2}\/\d{4}/) || [''])[0];
    const juizo = porId(/orgaojulgador|txtjuizo|orgaojuizo/i) || (texto.match(/[ÓO]rg[ãa]o Julgador:?\s*(Ju[ií]zo[^:]{3,120}?)(?=\s+[A-ZÁÉÍÓÚ][a-zçãõáéíóú]+:|$)/) || [])[1] || '';
    const magistrado = porId(/magistrad|txtjuiz(?!o)/i) || magistradoDaCapa(doc, texto);
    // v0.67: campo “Competência” da capa (dado do eproc; o painel o usa antes da classe para separar a competência)
    // pelo id do campo; senão, pelo rótulo “Competência:” e o elemento seguinte; senão, “Competência: valor” num elemento só
    const competencia = (() => {
      let v = porId(/competencia/i);
      if (!v) {
        const els = [...doc.querySelectorAll('label,span,dt,dd,th,td,b,strong,div,p,li')];
        const rot = els.find((e) => /^compet[êe]ncia\s*:?$/i.test(norm(e.textContent)));
        if (rot) v = norm((rot.nextElementSibling && rot.nextElementSibling.textContent) || '');
        if (!v) { const um = els.find((e) => !e.children.length && /^compet[êe]ncia\s*:\s*\S/i.test(norm(e.textContent))); if (um) v = norm(um.textContent).replace(/^compet[êe]ncia\s*:\s*/i, ''); }
      }
      return v && v.length <= 150 && !/evento|data\/hora/i.test(v) && !/^compet[êe]ncia\s*:?$/i.test(v) ? v : '';
    })();
    const tEv = [...doc.querySelectorAll('table')].map((t) => {
      const trs = [...t.rows]; const hi = trs.findIndex((r) => /evento/i.test(r.textContent) && /data/i.test(r.textContent) && r.querySelector('th,td'));
      return hi < 0 ? null : { t, trs, hi };
    }).filter(Boolean).sort((a, b) => b.trs.length - a.trs.length)[0];
    const ev = [];
    if (tEv) {
      const cab = [...tEv.trs[tEv.hi].cells].map((c) => norm(c.textContent).toLowerCase());
      const iD = cab.findIndex((h) => /data/.test(h)), iDesc = cab.findIndex((h) => /descri/.test(h)), iU = cab.findIndex((h) => /usu[aá]rio/.test(h));
      for (const r of tEv.trs.slice(tEv.hi + 1)) {
        const cs = [...r.cells].map((c) => textoCelula(c));
        const dt = ((cs[iD] || cs.join(' ')).match(/\d{2}\/\d{2}\/\d{4}(?:\s+\d{2}:\d{2}(?::\d{2})?)?/) || [])[0];
        const desc = iDesc >= 0 ? cs[iDesc] : cs.filter((c, j) => j !== iD && c.length > 8).sort((a, b) => b.length - a.length)[0];
        // usuário que lançou o evento (sigla/nome do eproc): serve para atribuir o ato ao magistrado ou ao juiz leigo; fica só no navegador
        const usr = iU >= 0 && r.cells[iU] ? (norm(r.cells[iU].getAttribute('title') || '') || cs[iU] || '').slice(0, 80) : '';
        // v0.55: no evento de conclusão, o magistrado indicado em “Informações do Evento” (“Magistrado(s): … - Juiz da Fase”), quando vem na página
        const magEv = desc && /conclus/i.test(desc) ? magistradoDoEvento(r) : '';
        if (dt && desc) ev.push(magEv ? [dt, desc.slice(0, 160), usr, magEv] : usr ? [dt, desc.slice(0, 160), usr] : [dt, desc.slice(0, 160)]);
      }
    }
    return { aut, juizo: juizo.slice(0, 140), magistrado: magistrado.slice(0, 100), competencia: competencia.slice(0, 150), ev, temTabela: !!tEv };
  }

  // Guarda só o necessário: primeiro evento, eventos de audiência/conclusão/decisão/baixa e os 25 mais recentes
  const RX_EV_CHAVE = /audi[eê]ncia|conclus|despacho|decis|senten|julgad|homolog|baixa|arquiv|distribu|transit|leigo|remetid|devolvid|proferid|projeto|extint|procedente|deferid|concedid|negad|recebid|determinad|decretad|revogad|mantid|rejeitad|acolhid|convertid|declarad|suspens|absolvi|condena|punibilidade|pronunci|desclassific|embargos|tutela|liminar|cancelad|expediente|transa[cç]|acordo|peti[cç][aã]o inicial/i;
  const VERSAO_CACHE = 8;   // v8: competência da capa com rótulo sem dois-pontos; v7: competência da capa; v6: magistrado do evento de conclusão; v5: magistrado da capa pelo rótulo “Juiz(a)” (v4 com magistrado continua válido)
  const cacheValido = (c) => !!c && ((c.v || 0) >= VERSAO_CACHE || ((c.v || 0) >= 4 && !!c.magistrado));
  // v2: usuário do evento e eventos de juiz leigo; v3: juízo/magistrado da capa sem o rótulo; v4: todos os atos do magistrado (produtividade)
  function compactar(p) {
    const ord = (s) => { const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/); return m ? `${m[3]}${m[2]}${m[1]}${m[4] || '00'}${m[5] || '00'}` : ''; };
    const ev = [...p.ev].sort((a, b) => ord(a[0]).localeCompare(ord(b[0])));
    const manter = new Set([0, ...ev.map((e, i) => RX_EV_CHAVE.test(e[1]) ? i : -1).filter((i) => i >= 0), ...ev.map((_, i) => i).slice(-25)]);
    return { v: VERSAO_CACHE, aut: p.aut, juizo: p.juizo, magistrado: p.magistrado, competencia: p.competencia || '', total: ev.length, ev: ev.filter((_, i) => manter.has(i)).slice(-200) };
  }

  // mantém no máximo 15.000 processos por unidade (os lidos há mais tempo saem primeiro)
  function limitarCache(cache) {
    const chaves = Object.keys(cache).sort((x, y) => (cache[y].lidoEm || '').localeCompare(cache[x].lidoEm || ''));
    void chaves;   // v0.92: o cache de eventos não descarta mais processos lidos (antes: só os 15.000 mais recentes)
  }

  // Lê a capa/eventos de uma amostra de processos (conclusos, audiências e baixados), reaproveitando o que já foi lido
  async function lerEventos(res, alvos) {
    const { eventosCache = {} } = await chrome.storage.local.get('eventosCache');
    const cache = eventosCache[res.unidade] || {};
    const out = { lidos: 0, doCache: 0, semTabela: 0, erros: 0, semLink: 0, motivos: {} };
    let n = 0;
    for (const a of alvos) {
      out.motivos[a.motivo] = (out.motivos[a.motivo] || 0) + 1;
      const c = cache[a.p];
      if (cacheValido(c) && (!a.minV || (c.v || 0) >= a.minV) && (!a.ultEv || new Date(c.lidoEm) >= a.ultEv) && (!a.campo || (c[a.campo] !== undefined && !/^compet[êe]ncia\s*:?$/i.test(c[a.campo])))) { out.doCache++; continue; }
      if (!a.href) { out.semLink++; if (a.motivo === 'situacao-conclusao') (out.semLinkConclusao = out.semLinkConclusao || []).push(a.p); continue; }
      if (n >= MAX_EVENTOS) continue;
      n++;
      ui(`Eventos dos processos ${n}/${Math.min(MAX_EVENTOS, alvos.length)}`);
      try {
        await sleep(PAUSA_EVENTO_MS);
        const r = await baixar(a.href);
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        const p = lerProcesso(r.doc);
        if (!p.temTabela) { out.semTabela++; if (!out.exemploSemTabela) out.exemploSemTabela = respostaDiag(r); continue; }
        cache[a.p] = { lidoEm: new Date().toISOString(), ...compactar(p) };
        out.lidos++;
      } catch (e) { out.erros++; if ((/sessão/.test(e.message) || parar)) throw e; }
    }
    limitarCache(cache);
    eventosCache[res.unidade] = cache;
    await chrome.storage.local.set({ eventosCache });
    out.naCache = Object.keys(cache).length;
    return out;
  }

  // v0.93: Relatório de Audiências lido por inteiro (todas as janelas futuras e as passadas dos últimos 12 meses)
  const pautaCompleta = (res) => !!(res.pautaRel && res.pautaRel.ok && res.pautaRel.completaFuturas && res.pautaRel.completaPassadas);
  // Escolhe os processos para ler eventos: conclusos (gabinete), audiências e amostra de baixados
  function alvosEventos(res, hist) {
    const det = res.detalhes, links = (det && det.links) || {};
    const alvos = [], vistos = new Set();
    const por = { conclusao: [], leigo: [], audiencia: [], requisicao: [] };
    if (det) for (const [loc, d] of Object.entries(det.porLocalizador)) {
      const k = /\brpv\b|precat[oó]rio|requisi[cç][aã]o de pag|pequeno valor|sequestr/i.test(loc) ? 'requisicao' : /^\(l\)|leig/i.test(loc) ? 'leigo' : /^\(g\)|gabinete|conclus|\(⚙️\).*concluso/i.test(loc) ? 'conclusao' : /audi[eê]ncia|concilia/i.test(loc) ? 'audiencia' : null;
      if (!k) continue;
      const iP = d.cab.findIndex((_, j) => d.linhas.filter((r) => RX_CNJ.test(r[j] || '')).length >= d.linhas.length * 0.6);
      const iEv = d.cab.findIndex((h) => /evento/i.test(h));
      for (const l of d.linhas) {
        const p = ((l[iP] || '').match(RX_CNJ) || [])[0]; if (!p) continue;
        const m = iEv >= 0 ? String(l[iEv]).match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/) : null;
        // v0.55: só com a data (sem hora), a leitura do mesmo dia pode ser anterior ao evento: vale a partir do dia seguinte
        por[k].push({ p, href: links[p], motivo: k, ultEv: m ? (m[4] ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) : new Date(+m[3], +m[2] - 1, +m[1] + 1)) : null });
      }
    }
    const add = (x) => { if (!vistos.has(x.p)) { vistos.add(x.p); alvos.push(x); } };
    por.conclusao.forEach(add);
    por.leigo.forEach(add);
    por.requisicao.forEach(add);
    if (!pautaCompleta(res)) por.audiencia.forEach(add);   // v0.93: com o Relatório de Audiências completo, a audiência sai dele
    if (hist && hist.processos) for (const [p, href] of Object.entries(hist.processos)) add({ p, href, motivo: 'baixa', ultEv: null });
    // v0.97: baixas dos últimos 12 meses pelo Relatório da Movimentação; leitura guardada anterior à baixa não serve
    const gb = res.eventosMov && res.eventosMov.ok && res.eventosMov.grupos && res.eventosMov.grupos.baixa;
    if (gb) for (const [p, href] of Object.entries(gb.processos)) { const d = gb.datas[p]; add({ p, href, motivo: 'baixa', ultEv: d ? new Date(d + 'T23:59') : null }); }
    return alvos;
  }

  // v0.67: processos cuja classe não indica a competência: lê a capa (campo “Competência”) — até 80 por coleta, guardados depois
  function alvosCompetencia(res) {
    const det = res.detalhes, links = (det && det.links) || {}, out = [], vistos = new Set();
    if (!det || typeof competenciaPelaClasse !== 'function') return out;
    for (const d of Object.values(det.porLocalizador || {})) {
      const iP = d.cab.findIndex((_, j) => d.linhas.filter((r) => RX_CNJ.test(r[j] || '')).length >= d.linhas.length * 0.6);
      const iC = d.cab.findIndex((h) => /^classe/i.test(norm(h)));
      if (iP < 0 || iC < 0) continue;
      for (const l of d.linhas) {
        const p = ((l[iP] || '').match(RX_CNJ) || [])[0]; if (!p || vistos.has(p)) continue; vistos.add(p);
        const cl = l[iC] || '';
        if (competenciaPelaClasse(cl) || CLASSES_COMP.civel.test(normClasse(cl))) continue;
        out.push({ p, href: links[p], motivo: 'competencia', ultEv: null, campo: 'competencia' });
      }
    }
    return out;
  }

  // v0.55: processos com situação de conclusão no eproc (Relatório Geral) sem eventos lidos depois de entrar na situação.
  // Lidos em toda coleta (mesmo dentro do intervalo de 12 h), para identificar o magistrado e a data da conclusão.
  const RX_SIT_CONC = /conclus|aguarda\s+(despacho|decis|senten)/i;
  // v0.90: dos endereços lidos no Relatório Geral, guarda só os dos processos em situação de conclusão (poucos)
  function linksConclusao(itens, mapa) {
    const out = {};
    for (const it of itens || []) if (RX_SIT_CONC.test(it.situacao)) for (const p of it.processos || []) if (mapa[p]) out[p] = mapa[p];
    return out;
  }
  function alvosConclusaoSituacao(res) {
    const sit = res.relGeral && res.relGeral.situacoes, det = res.detalhes;
    // v0.90: endereço pela coleta detalhada; se o processo não estava nas listas lidas, pelo Relatório Geral
    const links = Object.assign({}, (sit && sit.links) || {}, (det && det.links) || {});
    if (!det) return [];
    const dias = new Map(), daLista = new Set();
    for (const d of Object.values(det.porLocalizador || {})) {
      const iP = d.cab.findIndex((_, j) => d.linhas.filter((r) => RX_CNJ.test(r[j] || '')).length >= d.linhas.length * 0.6);
      const iD = d.cab.findIndex((h) => /dias\s+situa/i.test(h));
      // v0.57: coluna “Situação” da lista por localizador — alcança o concluso que a leitura do Relatório Geral não trouxe
      const iS = d.cab.findIndex((h) => /^situa/i.test(h));
      if (iP < 0) continue;
      for (const l of d.linhas) {
        const p = ((l[iP] || '').match(RX_CNJ) || [])[0]; if (!p) continue;
        const n = iD >= 0 ? parseInt(String(l[iD]).replace(/\D/g, ''), 10) : NaN;
        if (!isNaN(n) && !dias.has(p)) dias.set(p, n);
        if (iS >= 0 && RX_SIT_CONC.test(l[iS] || '')) daLista.add(p);
      }
    }
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const out = [], vistos = new Set();
    const doRG = sit && sit.itens ? sit.itens.filter((it) => RX_SIT_CONC.test(it.situacao)).flatMap((it) => it.processos || []) : [];
    for (const p of [...doRG, ...daLista]) {
      if (vistos.has(p)) continue; vistos.add(p);
      // entrou na situação há N dias: a leitura guardada precisa ser do dia seguinte em diante
      const ultEv = dias.has(p) ? new Date(hoje.getTime() - (dias.get(p) - 1) * 864e5) : null;
      out.push({ p, href: links[p], motivo: 'situacao-conclusao', ultEv, minV: 6 });
    }
    return out;
  }

  // Cada página é pedida com o formulário original e os mesmos filtros (como o navegador faria), mudando só a página.
  async function paginar(r, form, base, t, ajustes = {}, total = null) {   // v0.92: sem teto de linhas e de páginas
    const linhas = [...t.linhas];
    const vistos = new Set(linhas.map((l) => (l.join(' ').match(RX_CNJ) || [l.join('|')])[0]));
    const pag = r.doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || r.doc.querySelector('select[name^="selInfraPaginacao"]');
    const vals = pag && pag.options.length > 1 ? [...pag.options].map((o) => o.value).slice(1)
      : (t.linhas.length >= 20 ? paginasSeguintes() : []);
    let paginas = 1;
    for (const v of vals) {
      if (total && linhas.length >= total) break;
      await sleep(PAUSA_MS);
      r = await enviar(form, base, { ...ajustes, definir: Object.assign({}, ajustes.definir || {}, { hdnInfraPaginaAtual: v, selInfraPaginacaoSuperior: v, selInfraPaginacaoInferior: v }) });
      const tt = tabelaDeProcessos(r.doc);
      const novas = tt ? tt.linhas.filter((l) => { const k = (l.join(' ').match(RX_CNJ) || [l.join('|')])[0]; if (vistos.has(k)) return false; vistos.add(k); return true; }) : [];
      if (!novas.length) break;
      linhas.push(...novas); paginas++;
      if (tt.linhas.length < t.linhas.length) break;
    }
    return { linhas, paginas, voltar: paginas > 1 };
  }

  const legendaRegistros = (doc) => {
    const caps = [...doc.querySelectorAll('caption, .infraCaption')].map((c) => norm(c.textContent));
    const cap = caps.find((c) => /registro/i.test(c)) || '';
    const n = (cap.match(/(\d[\d.]*)\s*registros?/i) || [])[1];
    return { registros: n ? Number(n.replace(/\./g, '')) : null, legenda: cap.replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC').slice(0, 120) };
  };

  // Abre só as telas de audiência e de magistrados encontradas no menu
  async function telasValidacao(res) {
    const itens = mapearMenu();
    const aud = itens.filter((i) => RX_TELA_AUD.test(i.texto + ' ' + i.acao) && !RX_TELA_AUD_FORA.test(i.acao + ' ' + i.texto) && !RX_INCOMPATIVEL.test(i.texto + ' ' + i.acao) && ehLeitura(i.acao)).slice(0, 6);
    const mag = itens.filter((i) => ACOES_MAGISTRADOS.includes(i.acao));
    res.audiencias = []; res.magistrados = [];
    // v0.46: a pauta vem do Relatório de Audiências (dado primário, todas as janelas); as outras telas só conferem
    if (!(res.pautaRel && res.pautaRel.ok)) {   // v0.93: pode já ter sido lida antes dos eventos
      try { res.pautaRel = await pautaPeloRelatorio(itens.filter((i) => ehLeitura(i.acao)), res.orgao); }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.pautaRel = { ok: false, motivo: e.message }; }
    }
    const jaLida = (it) => res.pautaRel && res.pautaRel.ok && RX_TELA_REL_AUD.test(it.texto + ' ' + it.acao);
    // v0.47: Calendário de Audiências, até a última audiência futura do relatório (ou 6 meses)
    try {
      const ult = res.pautaRel && res.pautaRel.ok ? res.pautaRel.linhas.map((l) => l.join(' ').match(/(\d{2})\/(\d{2})\/(\d{4})/)).filter(Boolean).map((m) => new Date(+m[3], +m[2] - 1, +m[1])).reduce((a, d) => (d > a ? d : a), new Date()) : null;
      ui('Calendário de Audiências (pela tela)…');
      res.calendario = await calendarioPelaTela(itens, ult ? new Date(ult.getTime() + 7 * 864e5) : null);
    } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.calendario = { ok: false, motivo: e.message }; }
    for (const it of [...aud, ...mag]) {
      const url = linkDe(it.acao); if (!url) continue;
      ui(`Validação: ${it.texto.slice(0, 40)}`);
      await sleep(PAUSA_MS);
      try {
        const r = await baixar(url);
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        if (mag.includes(it)) res.magistrados.push(tabelaMagistrados(r, it));
        else if (jaLida(it)) res.audiencias.push({ acao: it.acao, texto: it.texto, cab: [], linhas: [], pessoas: pessoasDaTela(r.doc), fonte: 'Relatório de Audiências (pauta completa)', omitida: true });
        else res.audiencias.push(await consultarAudiencias(it, r, r.url || url, res.orgao));
      } catch (e) { (mag.includes(it) ? res.magistrados : res.audiencias).push({ acao: it.acao, texto: it.texto, erro: e.message }); if ((/sessão/.test(e.message) || parar)) throw e; }
    }
  }

  // ---------- v1.08: feriados e suspensões de prazo cadastrados no eproc (tela “Feriados”, só consulta) ----------
  // Lê a lista da própria tela; se ela tiver filtro de ano ou de período, pesquisa o ano anterior, o atual e o seguinte.
  // Só envia o formulário da própria tela de listagem (ação de leitura); nada é alterado no eproc.
  // v1.09: em Teixeira Soares (coletor 64) a tela listou feriados municipais de todas as localidades do Estado (coluna “Localidade”) e
  // mostrou 50 linhas por consulta (só a 1ª página foi lida). Agora: (1) a comarca é a opção do campo “Localidade” cujo nome encerra o
  // nome do órgão julgador (“… de Teixeira Soares”); (2) pesquisa o período com essa localidade e, à parte, cada tipo que não é municipal
  // (nacional, estadual, Justiça Estadual, recesso); (3) lê todas as páginas pelo campo de página da tela (hdnInfraPaginaAtual).
  // O filtro final (só a comarca e os registros sem localidade) é feito no painel.
  async function feriadosEproc(itens, orgao) {
    const it = itens.find((i) => /feriado/i.test(i.acao) && ehLeitura(i.acao)) || itens.find((i) => /feriado|suspens\w* de prazo/i.test(i.texto) && ehLeitura(i.acao));
    if (!it) return { ok: false, motivo: 'tela de feriados não encontrada no menu deste perfil' };
    const url = linkDe(it.acao); if (!url) return { ok: false, motivo: 'link da tela de feriados não encontrado' };
    const out = { ok: false, acao: it.acao, tela: it.texto, cab: [], linhas: [], consultas: [], formularios: [] };
    const RXD = /\d{2}\/\d{2}\/\d{4}/;
    const melhor = (doc) => tabelas(doc).filter((t) => t.linhas.some((l) => l.some((c) => RXD.test(c)))).sort((a, b) => b.total - a.total)[0] || null;
    const vistos = new Set();
    const juntar = (t, origem) => { if (!t) return 0; if (!out.cab.length) out.cab = t.cab; let n = 0;
      for (const l of t.linhas) { const k = l.join('|'); if (vistos.has(k)) continue; vistos.add(k); out.linhas.push(l); n++; } out.consultas.push({ origem, linhas: t.total, novas: n }); return n; };
    await sleep(PAUSA_MS);
    const r0 = await baixar(url);
    if (sessaoExpirada(r0)) throw new Error('sessão expirada');
    const base = r0.url || url;
    juntar(melhor(r0.doc), 'tela ao abrir');
    // formulário de filtro da própria tela (ação de leitura)
    const form = [...r0.doc.querySelectorAll('form')].find((f) => { const a = (f.getAttribute('action') || '').match(/acao=([\w\/]+)/); return a ? /feriado/i.test(a[1]) && ehLeitura(a[1]) : false; });
    if (form) {
      const campos = [...form.elements].filter((e) => e.name).map((e) => ({ nome: e.name, tipo: (e.type || e.tagName).toLowerCase(), opcoes: e.options ? [...e.options].slice(0, 30).map((o) => norm(o.text)) : undefined }));
      out.formularios.push({ id: form.id || '', acao: ((form.getAttribute('action') || '').match(/acao=([\w\/]+)/) || [])[1] || '', campos: campos.slice(0, 40) });
      const ano = new Date().getFullYear(), anos = [ano - 1, ano, ano + 1];
      const selAno = [...form.querySelectorAll('select')].find((e) => /ano|exerc/i.test(e.name + ' ' + e.id));
      const dIni = [...form.querySelectorAll('input')].find((e) => /(dat|dt|periodo).*(ini|de\b)|inicio/i.test(e.name + ' ' + e.id));
      const dFim = [...form.querySelectorAll('input')].find((e) => /(dat|dt|periodo).*(fim|final|ate)|termino/i.test(e.name + ' ' + e.id));
      const pag = (doc) => { const p = doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || doc.querySelector('select[name^="selInfraPaginacao"]'); return p ? [...p.options].map((o) => o.value) : []; };
      // comarca: opção do campo de localidade cujo nome está no fim do nome do órgão julgador (a mais longa, se houver mais de uma)
      const selLoc = [...form.querySelectorAll('select')].find((e) => /localidade|comarca|munic/i.test(e.name + ' ' + e.id));
      const selTipo = [...form.querySelectorAll('select')].find((e) => /tipo/i.test(e.name + ' ' + e.id));
      const nomesOrgao = orgao ? [orgao.nome, ...(orgao.juizos || [])].filter(Boolean).map((t) => norm(t).toLowerCase()) : [];
      const optCom = selLoc ? [...selLoc.options].filter((o) => o.value && norm(o.text)).filter((o) => { const t = norm(o.text).toLowerCase();
        return nomesOrgao.some((n) => n.endsWith(' ' + t) && /\s(de|do|da|dos|das)$/.test(n.slice(0, n.length - t.length - 1))); }).sort((a, b) => b.text.length - a.text.length)[0] : null;
      out.comarca = optCom ? norm(optCom.text) : null;
      if (!optCom) out.motivoComarca = !selLoc ? 'a tela não tem campo de localidade' : !nomesOrgao.length ? 'nome do órgão julgador não identificado' : 'nenhuma localidade da tela coincide com o fim do nome do órgão julgador';
      const assin = (t) => t ? `${t.total}:${t.linhas[0].join('|')}:${t.linhas[t.linhas.length - 1].join('|')}` : '';
      const consultar = async (definir, origem) => {
        checar(); await sleep(PAUSA_MS);
        const r = await enviar(form, base, { definir: Object.assign({}, PAG0, definir) });
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        const t1 = melhor(r.doc);
        if (!t1) { out.consultas.push({ origem, linhas: 0, novas: 0, totalDaTela: totalDaTela(r.doc) }); return; }
        juntar(t1, origem);
        const cons = out.consultas[out.consultas.length - 1]; cons.totalDaTela = totalDaTela(r.doc);
        const total = totalDaTela(r.doc), porPag = t1.total;
        const vs = pag(r.doc);
        if (cons) cons.paginacao = vs.length > 1 ? `seletor (${vs.length} páginas)` : form.querySelector('[name="hdnInfraPaginaAtual"]') ? 'campo de página' : 'sem paginação';
        if (vs.length > 1) { for (const v of vs.slice(1)) { checar(); await sleep(PAUSA_MS); const f = r.doc.querySelector(`form#${CSS.escape(form.id || 'x')}`) || form;
          const rr = await enviar(f, base, { definir: Object.assign({}, definir, { hdnInfraPaginaAtual: v, selInfraPaginacaoSuperior: v, selInfraPaginacaoInferior: v }) });
          if (!melhor(rr.doc)) break; juntar(melhor(rr.doc), origem + ' p' + v); } return; }
        // sem seletor de páginas: avança pelo campo de página da tela enquanto vierem páginas novas e cheias (ou até o total informado)
        if (!form.querySelector('[name="hdnInfraPaginaAtual"]')) return;
        let lidas = porPag, ant = assin(t1);
        for (let k = 1; (total ? lidas < total : true); k++) {
          checar(); await sleep(PAUSA_MS);
          const rr = await enviar(form, base, { definir: Object.assign({}, definir, { hdnInfraPaginaAtual: String(k), selInfraPaginacaoSuperior: String(k), selInfraPaginacaoInferior: String(k) }) });
          if (sessaoExpirada(rr)) throw new Error('sessão expirada');
          const t = melhor(rr.doc), a = assin(t);
          if (!t || a === ant) { if (cons) cons.paradaPaginacao = !t ? `página ${k + 1} sem tabela` : `página ${k + 1} igual à anterior (a tela não avançou)`; break; }
          juntar(t, origem + ' p' + (k + 1)); lidas += t.total; ant = a;
          if (!total && t.total < porPag) break;
        }
      };
      try {
        const per = dIni && dFim ? { [dIni.name]: `01/01/${ano - 1}`, [dFim.name]: `31/12/${ano + 1}` } : null, rotPer = `período 01/01/${ano - 1} a 31/12/${ano + 1}`;
        if (selAno) { for (const a of anos) if ([...selAno.options].some((o) => o.value === String(a) || norm(o.text) === String(a))) await consultar({ [selAno.name]: [...selAno.options].find((o) => o.value === String(a) || norm(o.text) === String(a)).value }, 'ano ' + a); }
        else if (per && selTipo) {
          if (optCom) await consultar({ ...per, [selLoc.name]: optCom.value }, `${rotPer}, localidade ${norm(optCom.text)}`);
          for (const o of [...selTipo.options].filter((o) => o.value && norm(o.text) && !/^selecione|^todos?$/i.test(norm(o.text)) && !/municip/i.test(o.text))) await consultar({ ...per, [selTipo.name]: o.value }, `${rotPer}, tipo ${norm(o.text)}`);
        }
        else if (per) await consultar(per, rotPer);
        else if (pag(r0.doc).length > 1) await consultar({}, 'todas as páginas');
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.erroConsulta = e.message; }
      // devolve a tela à primeira página, sem filtro
      try { await sleep(PAUSA_MS); await enviar(form, base, { definir: PAG0 }); } catch (_) { /* sem efeito */ }
    }
    out.ok = out.linhas.length > 0;
    if (!out.ok) out.motivo = 'a tela de feriados não mostrou datas';
    return out;
  }

  // ---------- v0.27: produtividade dos magistrados num período (sob demanda, pedida no painel) ----------
  // 1) "Relatório da Movimentação por Dia/Período" (pesquisa da própria tela, eventos de usuários internos): processos que tiveram
  //    movimentação no período; 2) capa/eventos desses processos (links processo_selecionar da lista), reaproveitando os já lidos.
  // A contagem é feita no painel, pela data/hora de cada evento. Nada é alterado no eproc.
  const MAX_PROD_PROC = Infinity, MAX_PAG_MOV = Infinity;   // v0.92: sem teto
  const progresso = (dados) => chrome.storage.local.set({ prodProgresso: { unidade: unidadeAtual(), em: Date.now(), ...dados } }).catch(() => {});

  // O botão "Pesquisar" desta tela chama uma função de script (ex.: listarEventos()) em vez de enviar o formulário direto.
  // Lê o corpo dessa função para reproduzir o mesmo envio: endereço (action) e campos escondidos que ela preenche.
  function envioDoBotao(doc, form) {
    const src = [...doc.querySelectorAll('script:not([src])')].map((x) => x.textContent || '').join('\n');
    const bt = [...doc.querySelectorAll('button,input[type=button],input[type=submit]')].find((x) => /pesquis|consult/i.test(x.textContent + ' ' + (x.value || '')) && /\w+\s*\(/.test(x.getAttribute('onclick') || ''));
    const fn = bt ? ((bt.getAttribute('onclick') || '').match(/(\w+)\s*\(/) || [])[1] : null;
    const out = { funcao: fn, definir: {}, url: null, urls: [], trecho: '' };
    const i = fn ? src.search(new RegExp('function\\s+' + fn + '\\s*\\(')) : -1;
    if (i >= 0) {
      let corpo = src.slice(i, i + 4000); const fimF = corpo.slice(20).search(/\n\s*function\s+\w+\s*\(/); if (fimF > 0) corpo = corpo.slice(0, fimF + 20);
      out.trecho = corpo.replace(/hash=[0-9a-f]+/gi, 'hash=X').replace(/\s+/g, ' ').slice(0, 1500);
      const act = corpo.match(/\.action\s*=\s*['"]([^'"]+)['"]/) || corpo.match(/url\s*:\s*['"]([^'"]+)['"]/) || corpo.match(/\$\.(?:post|get|ajax)\(\s*['"]([^'"]+)['"]/);
      if (act) out.url = act[1];
      const rxs = [/getElementById\(\s*['"]([\w\[\]]+)['"]\s*\)\.value\s*=\s*['"]([^'"]*)['"]/g, /\$\(\s*['"]#([\w\[\]]+)['"]\s*\)\.val\(\s*['"]([^'"]*)['"]\s*\)/g,
        /\[name=['"]?([\w\[\]]+)['"]?\]['"]\s*\)\.val\(\s*['"]([^'"]*)['"]\s*\)/g, /\.(hdn\w+|acao|sel\w+|opt\w+)\.value\s*=\s*['"]([^'"]*)['"]/g];
      for (const rx of rxs) { let m; while ((m = rx.exec(corpo))) { const el = form.querySelector(`[name="${CSS.escape(m[1])}"]`) || doc.getElementById(m[1]); out.definir[el && el.name ? el.name : m[1]] = m[2]; } }
    }
    // endereços desta tela citados nos scripts (com o hash da sessão), ex.: acao=relatorio_resumo_movimentacao_consultar
    out.urls = [...new Set((src.match(/controlador\.php\?acao=relatorio_resumo_movimentacao_\w+[^'"\s)]*/g) || []))].filter((u) => !/_listar(&|$)/.test(u));
    return out;
  }
  // Lê processos e links de uma resposta (página inteira, fragmento HTML ou JSON com HTML dentro)
  function processosDaResposta(r, base, mapa, datas, todas) {
    let doc = r.doc;
    if (!tabelaDeProcessos(doc) && /^\s*[\[{]/.test(r.txt || '')) doc = new DOMParser().parseFromString(String(r.txt).replace(/\\"/g, '"').replace(/\\\//g, '/'), 'text/html');
    const t = tabelaDeProcessos(doc);
    const antes = Object.keys(mapa).length;
    linksProcessos(doc, r.url || base, mapa);
    if (t) for (const l of t.linhas) { const n = (l.join(' ').match(RX_CNJ) || [])[0]; if (n && !(n in mapa)) mapa[n] = null; }
    // v0.97: data do evento de cada processo (coluna “Data do Evento” da lista), a mais recente quando houver mais de uma
    if (t && datas) {
      const iD = t.cab.findIndex((h) => /data\s+do\s+evento/i.test(h));
      if (iD >= 0) for (const l of t.linhas) {
        const n = (l.join(' ').match(RX_CNJ) || [])[0], m = String(l[iD] || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
        if (!n || !m) continue; const iso = `${m[3]}-${m[2]}-${m[1]}`;
        if (!datas[n] || datas[n] < iso) datas[n] = iso;
      }
    }
    // v1.14: todas as datas de evento de cada processo (uma por linha da lista), para ligar a minuta ao evento do mesmo dia
    if (t && todas) {
      const iD = t.cab.findIndex((h) => /data\s+do\s+evento/i.test(h));
      if (iD >= 0) for (const l of t.linhas) {
        const n = (l.join(' ').match(RX_CNJ) || [])[0], m = String(l[iD] || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
        if (n && m) (todas[n] = todas[n] || []).push(`${m[3]}-${m[2]}-${m[1]}`);
      }
    }
    return { t, doc, novos: Object.keys(mapa).length - antes };
  }

  // Tabela-resumo do relatório: "Eventos | Qtd. Evento(s)" (contagem de cada tipo de evento no período)
  function resumoEventos(doc) {
    const t = tabelas(doc).find((x) => x.cab.some((h) => /evento/i.test(h)) && x.cab.some((h) => /qtd|quantidade|total/i.test(h)) && !x.linhas.some((l) => RX_CNJ.test(l.join(' '))));
    if (!t) return null;
    const iE = t.cab.findIndex((h) => /evento/i.test(h)), iQ = t.cab.findIndex((h) => /qtd|quantidade|total/i.test(h));
    // v0.33: abaixo de cada evento a tabela traz uma linha por usuário (link listarProcessosPorUsuario(idEvento, 'desc', 'idUsuario'))
    const linhas = [], usuarios = {}; let evAtual = null, subLinhas = 0;
    t.linhas.forEach((l, i) => {
      const desc = l[iE], q = Number(String(l[iQ] || '').replace(/\D/g, '')) || 0;
      if (!desc || /^total/i.test(desc)) return;
      const lk = ((t.links || [])[i] || []).map((x) => (x.href || '') + ' ' + (x.onclick || '')).join(' ');
      const mu = lk.match(/listarProcessosPorUsuario\(\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\s*,\s*'(\d+)'/);
      // v0.52: guarda também o código do evento (3º item da linha), para pedir depois a lista de processos daquele evento
      if (mu) {
        subLinhas++;
        const id = mu[3]; if (!usuarios[id]) usuarios[id] = { nome: norm(desc), linhas: [] };
        usuarios[id].linhas.push([evAtual || mu[2], q, mu[1]]);
        return;
      }
      const me = lk.match(/listarProcessos\(\s*(\d+)\s*,/);
      evAtual = desc; linhas.push(me ? [desc, q, me[1]] : [desc, q]);
    });
    return { cab: t.cab, linhas, usuarios, subLinhas, links: (t.links || []).slice(0, 3) };
  }

  async function processosMovimentados(ini, fim, orgao, extra = {}) {
    const url = linkDe('relatorio_resumo_movimentacao_listar');
    if (!url) return { ok: false, motivo: 'o “Relatório da Movimentação por Dia/Período” não aparece no menu deste perfil' };
    const r0 = await baixar(url);
    if (sessaoExpirada(r0)) throw new Error('sessão expirada');
    const base = r0.url || url;
    const form = r0.doc.getElementById('frmProcessoLista') || r0.doc.querySelector('form[action*="relatorio_resumo_movimentacao"]');
    if (!form) return { ok: false, motivo: 'tela sem o formulário de pesquisa esperado', resposta: respostaDiag(r0) };
    const env = envioDoBotao(r0.doc, form);
    const definir = Object.assign({}, PAG0, { txtDtaInicial: dataBR(ini), txtDtaFinal: dataBR(fim) });
    camposUnidade(form, orgao, definir);
    const p100 = valorRadio100(form, r0.doc); if (p100) definir.paginacao = p100;
    // v1.24: __soExternos = só “Eventos de Usuário Externos” (o juiz leigo é usuário externo — Manual do Juiz Leigo)
    const soExt = !!extra.__soExternos;
    const marcar = soExt ? ['optUsuarioExterno', 'optTotaisLancamentosPorUsuario'] : ['optUsuarioInterno', 'optTotaisLancamentosPorUsuario', ...(extra.__marcar || [])];
    const desmarcar = soExt ? ['optUsuarioInterno'] : [];
    extra = Object.assign({}, extra); delete extra.__marcar; delete extra.__soExternos;
    // tentativas, da mais fiel ao botão para as alternativas
    const tentativas = [];
    if (env.url || Object.keys(env.definir).length) tentativas.push({ modo: 'função do botão', url: env.url, definir: env.definir });
    for (const u of env.urls) tentativas.push({ modo: 'endereço citado no script', url: u, definir: { acao: (u.match(/acao=(\w+)/) || [])[1] } });
    tentativas.push({ modo: 'campo acao = consultar', url: null, definir: { acao: 'relatorio_resumo_movimentacao_consultar' } });
    tentativas.push({ modo: 'formulário direto', url: null, definir: {} });
    const out = { ok: false, funcaoBotao: env.funcao, trechoScript: env.trecho, camposDaFuncao: Object.keys(env.definir), tentativas: [], processos: {}, paginas: 0 };
    let r = null, ok = null;
    for (const tt of tentativas) {
      checar();
      await sleep(PAUSA_MS);
      const def = Object.assign({}, definir, tt.definir, extra, { txtDtaInicial: dataBR(ini), txtDtaFinal: dataBR(fim) });
      if (p100) def.paginacao = p100;
      try { r = await enviar(form, base, { url: tt.url, definir: def, marcar, desmarcar }); }
      catch (e) { out.tentativas.push({ modo: tt.modo, erro: e.message }); if (parar) throw e; continue; }
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      const pr = processosDaResposta(r, base, out.processos);
      out.tentativas.push({ modo: tt.modo, url: tt.url ? String(tt.url).replace(/hash=[0-9a-f]+/gi, 'hash=X') : '(action do formulário)', campos: Object.keys(tt.definir), processos: pr.novos, ...respostaDiag(r) });
      const rs = !pr.novos ? resumoEventos(r.doc) : null;
      if (rs) {
        // v0.31: o relatório devolve a contagem por tipo de evento (não a lista de processos)
        const scripts = trechosScript(r.doc, /hdnIdUsuario|hdnIdEvento|hdnSubAcao/);
        return { ...out, ok: true, modo: tt.modo, resumo: rs, scriptsResultado: scripts, totalEventos: rs.linhas.reduce((a, l) => a + l[1], 0), processos: {}, tabelasResultado: tabelas(r.doc).map((x) => ({ cab: x.cab, linhas: x.total })) };
      }
      if (pr.novos) { ok = { tt, def, doc: pr.doc }; break; }
    }
    // v0.44: o envio direto não trouxe resultado: a mesma pesquisa pela própria tela (lista paginada ou tabela-resumo)
    if (!ok) {
      try {
        const pt = await movimentacaoPelaTela(base, ini, fim, orgao, Object.assign({}, extra, p100 ? { paginacao: p100 } : {}), marcar, out, desmarcar);
        out.tentativas.push(pt.diag);
        if (pt.ok) return pt.res;
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.tentativas.push({ modo: 'pela tela', erro: e.message }); }
      return { ...out, motivo: 'o Relatório da Movimentação não devolveu resultado, nem pelo envio direto nem pela pesquisa na própria tela' };
    }
    Object.assign(out, legendaRegistros(ok.doc));
    const tot = tabelas(ok.doc).find((t) => t.cab.some((h) => /usu[aá]rio/i.test(h)) && !t.linhas.some((l) => RX_CNJ.test(l.join(' '))));
    if (tot) out.totaisUsuario = { cab: tot.cab, linhas: tot.linhas };
    const t0 = tabelaDeProcessos(ok.doc); out.cab = t0 ? t0.cab : null;
    out.modo = ok.tt.modo; out.paginas = 1;
    const pag = ok.doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || ok.doc.querySelector('select[name^="selInfraPaginacao"]');
    const vals = pag && pag.options.length > 1 ? [...pag.options].map((o) => o.value) : [];
    let docPag = ok.doc;
    for (let i = 1; i < Math.min(vals.length, MAX_PAG_MOV); i++) {
      if (Object.keys(out.processos).length >= MAX_PROD_PROC) break;
      await sleep(PAUSA_MS);
      progresso({ fase: 'lista', n: i + 1, total: Math.min(vals.length, MAX_PAG_MOV) });
      ui(`Produtividade: lista de processos movimentados ${i + 1}/${Math.min(vals.length, MAX_PAG_MOV)}`);
      r = await enviar(form, base, { url: ok.tt.url, marcar, desmarcar, definir: Object.assign({}, ok.def, camposPaginacaoDaResposta(docPag), { hdnInfraPaginaAtual: vals[i], selInfraPaginacaoSuperior: vals[i], selInfraPaginacaoInferior: vals[i] }) });
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      const pr = processosDaResposta(r, base, out.processos);
      if (!pr.novos) break;
      out.paginas++; docPag = r.doc;
    }
    out.ok = true;
    out.incompleto = vals.length > MAX_PAG_MOV || Object.keys(out.processos).length >= MAX_PROD_PROC || !!(out.registros && Object.keys(out.processos).length < out.registros);
    return out;
  }

  async function movimentacaoPelaTela(url, ini, fim, orgao, valores, marcarNomes, out, desmarcarNomes = []) {
    const q = await abrirTelaQuadro(url);
    try {
      const fsel = q.doc.getElementById('frmProcessoLista') ? '#frmProcessoLista' : null;
      const prep = (d) => {
        const f = (fsel && d.querySelector(fsel)) || d.querySelector('form[action*="relatorio_resumo_movimentacao"]');
        preencher(d, 'txtDtaInicial', dataBR(ini)); preencher(d, 'txtDtaFinal', dataBR(fim));
        unidadeNoQuadro(d, f, orgao);
        for (const n of marcarNomes) preencher(d, n, true);
        for (const n of desmarcarNomes) preencher(d, n, false);
        for (const [k, v] of Object.entries(valores)) if (!/^(hdnInfraPaginaAtual|selInfraPaginacao)/.test(k)) preencher(d, k, v);
      };
      // resultado: lista de processos ou tabela-resumo "Eventos | Qtd."
      const ler = (d) => tabelaDeProcessos(d) || (() => { const rs = resumoEventos(d); return rs ? { cab: rs.cab, linhas: rs.linhas.map((l) => [l[0], String(l[1])]), resumo: true } : null; })();
      const procs = {};
      ui('Relatório da Movimentação: pesquisa pela tela…');
      const r = await pesquisarNoQuadro(q, { preparar: prep, ler, botaoForm: fsel, maxPaginas: MAX_PAG_MOV, rotulo: 'Processos movimentados',
        aoPaginar: (d) => processosDaResposta({ doc: d, url: d.location.href }, d.location.href, procs) });
      const diag = { modo: 'pela tela', botao: r.botao || null, paginas: r.paginas || 0, linhas: r.linhas ? r.linhas.length : 0, vazio: !!r.vazio, motivo: r.motivo || null, resposta: r.resposta || null };
      if (!r.ok) return { ok: false, diag };
      const rs = r.doc ? resumoEventos(r.doc) : null;
      if (rs) return { ok: true, diag, res: { ...out, ok: true, modo: 'pela tela', resumo: rs, totalEventos: rs.linhas.reduce((a, l) => a + l[1], 0), processos: {}, tabelasResultado: tabelas(r.doc).map((x) => ({ cab: x.cab, linhas: x.total })) } };
      const nProc = Object.keys(procs).length;
      return { ok: true, diag, res: { ...out, ok: true, modo: 'pela tela', processos: procs, cab: r.cab, paginas: r.paginas || 1, registros: r.registros ?? (r.vazio ? 0 : null), vazio: !!r.vazio,
        incompleto: !!(r.registros && nProc < r.registros) || nProc >= MAX_PROD_PROC } };
    } finally { q.fechar(); }
  }

  // ---------- v0.52: lista de processos de cada ato judicial (conferência da produtividade) ----------
  // Na tabela-resumo do Relatório da Movimentação, cada quantidade é um link da própria tela (listarProcessosPorUsuario):
  // a mesma pesquisa com o evento e o usuário escolhidos, sub-ação "listar". A extensão repete essa consulta só para os
  // eventos de despacho, decisão e sentença. A tela também tem a sub-ação "alterar" (muda localizador em lote): nunca é usada.
  const MAX_LISTAS = Infinity, MAX_PAG_LISTA = Infinity;   // v0.92: sem teto
  async function listasDeProcessos(ini, fim, orgao, pedidos, opc = {}) {   // v0.97: opc = { marcarExtra, rotulo, datas }; v1.14: todasDatas
    const out = { ok: false, pedidos: pedidos.length, consultados: 0, obtidas: 0, falhas: 0, limite: pedidos.length > MAX_LISTAS, itens: [], tentativas: [] };
    if (!pedidos.length) return { ...out, ok: true };
    const url = linkDe('relatorio_resumo_movimentacao_listar');
    if (!url) return { ...out, motivo: 'o “Relatório da Movimentação por Dia/Período” não aparece no menu deste perfil' };
    const r0 = await baixar(url);
    if (sessaoExpirada(r0)) throw new Error('sessão expirada');
    const base = r0.url || url;
    const form = r0.doc.getElementById('frmProcessoLista') || r0.doc.querySelector('form[action*="relatorio_resumo_movimentacao"]');
    if (!form) return { ...out, motivo: 'tela sem o formulário de pesquisa esperado' };
    const env = envioDoBotao(r0.doc, form);
    const definir = Object.assign({}, PAG0, { txtDtaInicial: dataBR(ini), txtDtaFinal: dataBR(fim) });
    camposUnidade(form, orgao, definir);
    const p100 = valorRadio100(form, r0.doc); if (p100) definir.paginacao = p100;
    const marcar = ['optUsuarioInterno', ...(opc.marcarExtra || [])];
    // endereço: o do botão Pesquisar (o campo "acao" indica a consulta), o de consulta citado no script ou o do formulário
    const candidatos = [...new Set([env.url || null, ...env.urls.filter((u) => /_consultar/.test(u)), null])];
    let urlOk;   // descoberto no primeiro pedido que der certo
    for (const pd of pedidos.slice(0, MAX_LISTAS)) {
      checar();
      out.consultados++;
      ui(`${opc.rotulo || 'Produtividade: lista de processos dos atos'} ${out.consultados}/${Math.min(pedidos.length, MAX_LISTAS)}`);
      if (!opc.rotulo) progresso({ fase: 'listas', n: out.consultados, total: Math.min(pedidos.length, MAX_LISTAS) });
      const def = Object.assign({}, definir, { acao: 'relatorio_resumo_movimentacao_consultar', hdnSubAcao: 'listar', hdnIdEvento: pd.idEv, hdnDesEvento: pd.desc, hdnIdUsuario: pd.uid || '' });
      if (def.hdnSubAcao !== 'listar') continue;   // trava: só a sub-ação de consulta
      const item = { uid: pd.uid, idEv: pd.idEv, desc: pd.desc, q: pd.q, procs: [], paginas: 0, incompleta: false };
      const mapa = {}, todas = opc.todasDatas ? {} : null;
      let r = null, usada;
      for (const u of urlOk !== undefined ? [urlOk] : candidatos) {
        await sleep(PAUSA_MS);
        try { r = await enviar(form, base, { url: u, definir: def, marcar }); }
        catch (e) { if (parar) throw e; if (out.tentativas.length < 6) out.tentativas.push({ url: u ? String(u).replace(/hash=[0-9a-f]+/gi, 'hash=X') : '(action do formulário)', erro: e.message }); continue; }
        if (sessaoExpirada(r)) throw new Error('sessão expirada');
        const pr = processosDaResposta(r, base, mapa, opc.datas, todas);
        if (out.tentativas.length < 6) out.tentativas.push({ url: u ? String(u).replace(/hash=[0-9a-f]+/gi, 'hash=X') : '(action do formulário)', processos: pr.novos, ...respostaDiag(r) });
        if (pr.novos) { usada = u; break; }
      }
      if (usada === undefined) {
        out.falhas++; item.erro = 'sem lista na resposta'; out.itens.push(item);
        // nenhum endereço funcionou no primeiro pedido: não insiste nos demais
        if (urlOk === undefined) { out.motivo = 'o eproc não devolveu a lista de processos do evento'; break; }
        continue;
      }
      urlOk = usada; item.paginas = 1;
      const leg = legendaRegistros(r.doc); if (leg && leg.registros) item.registros = leg.registros;
      const pag = r.doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || r.doc.querySelector('select[name^="selInfraPaginacao"]');
      const vals = pag && pag.options.length > 1 ? [...pag.options].map((o) => o.value) : [];
      if (out.paginacaoDiag === undefined && item.registros > 100) out.paginacaoDiag = paginacaoDiag(r.doc);
      let ultima = r;
      for (let i = 1; i < Math.min(vals.length, MAX_PAG_LISTA); i++) {
        checar(); await sleep(PAUSA_MS);
        const rr = await enviar(form, base, { url: urlOk, marcar, definir: Object.assign({}, def, camposPaginacaoDaResposta(ultima.doc), { hdnInfraPaginaAtual: vals[i], selInfraPaginacaoSuperior: vals[i], selInfraPaginacaoInferior: vals[i] }) });
        if (sessaoExpirada(rr)) throw new Error('sessão expirada');
        if (!processosDaResposta(rr, base, mapa, opc.datas, todas).novos) break;
        item.paginas++; ultima = rr;
      }
      // v1.16: sem seletor de páginas na resposta (Campo Largo e Astorga, coletores 68–69: listas de 121 a 428 eventos paravam na
      // 1ª página de 100 linhas), avança pelo campo de página da tela enquanto a legenda indicar mais linhas e vierem linhas novas
      if (vals.length <= 1) {
        const t1 = tabelaDeProcessos(r.doc), porPag = t1 ? t1.linhas.length : 0, assin = (t) => t ? t.linhas.slice(0, 3).map((l) => l.join('|')).join('#') + '#' + t.linhas.length : '';
        let lidas = porPag, ant = assin(t1), ultima = r, desloc = 0;
        item.hashCriterios = !!camposPaginacaoDaResposta(r.doc).hdnInfraHashCriterios;
        for (let k = 1; porPag && item.registros && lidas < item.registros && k < 500; k++) {
          checar(); await sleep(PAUSA_MS);
          const pg = String(k + desloc);
          const rr = await enviar(form, base, { url: urlOk, marcar, definir: Object.assign({}, def, camposPaginacaoDaResposta(ultima.doc), { hdnInfraPaginaAtual: pg, selInfraPaginacaoSuperior: pg, selInfraPaginacaoInferior: pg }) });
          if (sessaoExpirada(rr)) throw new Error('sessão expirada');
          const t = tabelaDeProcessos(rr.doc), a = assin(t);
          // contagem a partir de 1: a "página 1" repete a primeira; tenta uma vez a seguinte antes de parar
          if (t && a === ant && k === 1 && !desloc) { desloc = 1; k--; continue; }
          if (!t || a === ant) { item.paradaPaginacao = !t ? `página ${k + 1} sem tabela` : `página ${k + 1} igual à anterior`; break; }
          processosDaResposta(rr, base, mapa, opc.datas, todas);
          lidas += t.linhas.length; ant = a; item.paginas++; item.porCampoDePagina = true; ultima = rr;
          if (desloc) item.paginaContadaDe1 = true;
        }
        item.linhasLidas = lidas;
      }
      item.procs = Object.keys(mapa); if (opc.datas) item.mapa = mapa; if (todas) { item.datasEv = todas; item.comDatas = Object.keys(todas).length; }
      item.incompleta = vals.length > MAX_PAG_LISTA || (item.linhasLidas != null ? !!(item.registros && item.linhasLidas < item.registros) : !!(item.registros && item.procs.length < item.registros));
      out.obtidas++; out.itens.push(item);
    }
    out.ok = out.obtidas > 0;
    return out;
  }
  // v0.97: processos de grupos de eventos num período, pelo Relatório da Movimentação por Dia/Período: uma tabela-resumo
  // (usuários internos e externos) e a lista de processos de cada evento do grupo, com a data do evento. Só consulta.
  const RX_EVENTOS_MOV = {
    baixa: /^(baixa definitiva|arquivad[oa] definitivamente|arquivamento definitivo)/i,
    cancelamento: /^cancelad\w* a movimentacao processual/i,
    retificacao: /retificacao de conclusao/i,
    // v0.98: remessa a outra instância (recurso) — só com destino/grau de recurso na descrição; “Remetidos os Autos” sozinho é interno
    remessaInstancia: /^(remetid[oa]s? os autos|remessa)\b.*(grau de recurso|turma recursal|\btr\b|tribunal|\btj\b|\bstj\b|\bstf\b|\btnu\b|instancia superior|2o grau|segundo grau)/i,
    redistribuicao: /^redistribuid/i
  };
  // v0.98: descrições de evento parecidas com os grupos (para conferir, no diagnóstico, se a regra pegou todos os tipos da unidade)
  const RX_EVENTOS_CANDIDATOS = /remet|redistribu|recebid[oa]s? os autos|devolvid|declin|baixa|arquiv|instancia|recurs/i;
  async function processosPorEventosMov(ini, fim, orgao, grupos = RX_EVENTOS_MOV) {
    const r = await processosMovimentados(ini, fim, orgao, { __marcar: ['optUsuarioExterno'] });
    if (!r.ok || !r.resumo) return { ok: false, motivo: r.motivo || 'o Relatório da Movimentação não trouxe a tabela-resumo', periodo: [dataBR(ini), dataBR(fim)] };
    const sa = (t) => norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\d{3,}\s*-\s*/, '');
    const out = { ok: true, fonte: 'Relatório da Movimentação por Dia/Período', periodo: [dataBR(ini), dataBR(fim)], grupos: {},
      candidatos: r.resumo.linhas.filter((l) => RX_EVENTOS_CANDIDATOS.test(sa(l[0]))).map(([d, q]) => [norm(d).slice(0, 100), q]) };
    for (const [nome, rx] of Object.entries(grupos)) {
      checar();
      const evs = r.resumo.linhas.filter((l) => rx.test(sa(l[0]))).map(([desc, q, idEv]) => ({ desc: norm(desc), q, idEv: idEv || null }));
      const g = { eventos: evs.map((e) => ({ desc: e.desc, q: e.q, semCodigo: !e.idEv })), qtdEventos: evs.reduce((a, e) => a + e.q, 0), processos: {}, datas: {}, listas: null };
      const comId = evs.filter((e) => e.idEv);
      if (comId.length) {
        const L = await listasDeProcessos(ini, fim, orgao, comId, { marcarExtra: ['optUsuarioExterno'], rotulo: `Relatório da Movimentação (${nome}): lista de processos`, datas: g.datas });
        for (const it of L.itens || []) for (const [p, h] of Object.entries(it.mapa || {})) if (!g.processos[p]) g.processos[p] = h || null;
        g.listas = { ok: L.ok, motivo: L.motivo || null, obtidas: L.obtidas, falhas: L.falhas, incompletas: (L.itens || []).filter((x) => x.incompleta).length };
      }
      out.grupos[nome] = g;
    }
    return out;
  }
  // pessoas da tabela-resumo (linhas por usuário abaixo de cada evento), com o papel pelo nome (magistrado/leigo)
  function porUsuarioDaTabela(mov, pessoas = {}) {
    const usrRes = mov && mov.ok && mov.resumo ? Object.entries(mov.resumo.usuarios || {}) : [];
    if (!usrRes.length) return null;
    const sa = (t) => norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const nomes = [...(pessoas.mags || []).map((n) => ({ n, papel: 'magistrado' })), ...(pessoas.leigos || []).map((n) => ({ n, papel: 'leigo' }))];
    const casa = (txt, nome) => { const a = sa(txt), b = sa(nome); if (!b) return false; if (a.includes(b)) return true; const tk = b.split(' ').filter((x) => x.length > 2); return tk.length >= 2 && tk.every((x) => a.includes(x)); };
    const porUsuario = usrRes.map(([id, u]) => { const p = nomes.find((x) => casa(u.nome, x.n));
      return { id, nome: p ? p.n : u.nome.replace(/^[A-Za-z]{0,8}\d+\s*-\s*/, ''), nomeTela: u.nome, papel: p ? p.papel : '', ok: true, totalEventos: u.linhas.reduce((a2, l) => a2 + l[1], 0), linhas: u.linhas, filtroAplicado: true, fonte: 'linhas por usuário da tabela-resumo' }; });
    return { porUsuario, usuarios: { fonte: 'tabela-resumo', usuariosNaTabela: usrRes.length, subLinhas: mov.resumo.subLinhas, procurados: nomes.length, encontrados: porUsuario.filter((u) => u.papel).length } };
  }

  // v0.53: só as listas de processos (botão do painel), para uma apuração já feita sem elas: refaz a tabela-resumo
  // do mesmo período (para ter o código de cada evento) e consulta a lista de cada despacho/decisão/sentença
  async function listasProdutividade(iniTxt, fimTxt, pessoas = {}) {
    if (!contextoValido()) { ui(MSG_CONTEXTO); return { ok: false, motivo: MSG_CONTEXTO }; }
    if (ocupado) return { ok: false, motivo: 'há uma coleta em andamento nesta aba; aguarde e tente de novo' };
    const unidade = unidadeAtual();
    const { produtividade = {} } = await chrome.storage.local.get('produtividade');
    const res = produtividade[unidade];
    if (!res || res.ini !== iniTxt || res.fim !== fimTxt) return { ok: false, motivo: 'não há apuração deste período para esta unidade; clique em “Apurar no eproc”' };
    const [ai, mi, di] = iniTxt.split('-').map(Number), [af, mf, df] = fimTxt.split('-').map(Number);
    const ini = new Date(ai, mi - 1, di), fim = new Date(af, mf - 1, df);
    ocupado = true; btn.disabled = true;
    parar = false; ctlAbort = new AbortController(); btnParar.hidden = false; btnParar.disabled = false;
    try {
      ui('Produtividade: tabela-resumo do Relatório da Movimentação…'); progresso({ fase: 'lista', n: 1, total: 1 });
      const orgao = orgaoJulgador(document);
      const mov = await processosMovimentados(ini, fim, orgao);
      const pu = porUsuarioDaTabela(mov, pessoas);
      if (!pu) return { ok: false, motivo: 'o Relatório da Movimentação não trouxe as linhas por usuário, de onde sai a lista de processos; faça nova apuração' };
      res.mov = { ...mov, processos: Object.keys(mov.processos || {}) }; Object.assign(res, pu);
      res.listas = await listasDeProcessos(ini, fim, orgao, pedidosDeLista(res.porUsuario), { todasDatas: true });
      res.listasEm = new Date().toISOString();
      produtividade[unidade] = res; await chrome.storage.local.set({ produtividade });
      ui(res.listas.ok ? 'Listas de processos obtidas. Veja o painel.' : 'Lista de processos não obtida: ' + (res.listas.motivo || 'sem resposta')); setTimeout(() => ui(''), 6000);
      return { ok: res.listas.ok, motivo: res.listas.motivo || null };
    } catch (e) {
      ui(parar ? 'Consulta das listas interrompida.' : 'Erro ao obter as listas: ' + e.message);
      return { ok: false, motivo: parar ? 'interrompida pelo usuário' : e.message };
    } finally {
      ocupado = false; btn.disabled = false; btnParar.hidden = true; ctlAbort = null;
      chrome.storage.local.remove('prodProgresso').catch(() => {});
    }
  }

  // pedidos de lista: linhas de despacho/decisão/sentença de cada usuário (magistrados primeiro)
  function pedidosDeLista(porUsuario) {
    const ps = [];
    for (const u of porUsuario || []) {
      if (!u.id) continue;
      for (const l of u.linhas || []) {
        if (!l[2] || !l[1]) continue;
        // v1.00: com autor magistrado, também os movimentos do magistrado que a secretaria usa (ver tipoAtoMag) e, para conferência,
        // os eventos com movimento do grupo Serventuário da TPU lançados pelo próprio magistrado
        const mag = u.papel === 'magistrado', d = descEventoNorm(l[0]), t = tipoAtoAutor(d, mag);
        if (CAMPO_ATO_JUR[t] || (mag && !t && classeMovimento(d) === 'serv')) ps.push({ uid: u.id, idEv: l[2], desc: l[0], q: l[1], mag, jur: !!CAMPO_ATO_JUR[t] });
      }
    }
    return ps.sort((a, b) => (b.jur - a.jur) || (b.mag - a.mag) || (b.q - a.q));
  }

  // ---------- v0.31: campos "Contenham o evento" / "Usuário evento" do Relatório Geral ----------
  // Os campos são autocompletes da própria tela: a lista de eventos e de usuários vem do endereço que a tela usa para preenchê-los
  // (controlador.php?acao=relatorio_geral/listar_..., só consulta). O identificador obtido é usado nas pesquisas (Relatório Geral e
  // Relatório da Movimentação). Nada é gravado no eproc.
  function autocompletesRG(doc) {
    const src = [...doc.querySelectorAll('script:not([src])')].map((x) => x.textContent || '').join('\n');
    const out = {};
    const re = /autocomplete\.init\(\s*'(\w+)'\s*,\s*\[[^\]]*\]\s*,\s*"([^"]+)"\s*,\s*(true|false)\s*,\s*\{\s*"method":\s*"(\w+)",\s*"url":\s*"([^"]+)"/g;
    let m; while ((m = re.exec(src))) out[m[1]] = { campo: m[1], valor: m[2], multiplo: m[3] === 'true', metodo: m[4], url: m[5].replace(/\\\//g, '/') };
    return out;
  }
  // Uma consulta ao autocomplete: o termo vai nos nomes de parâmetro mais comuns (o servidor usa o que espera)
  async function consultarAutocomplete(ac, base, termo) {
    const p = new URLSearchParams(); for (const k of ['q', 'term', 'query', 'search', 'texto', 'valor', 'filtro', 'txtPesquisa', 'palavrasPesquisa']) p.set(k, termo);
    const url = new URL(ac.url, base).href;
    const r = await buscar(url, { method: 'POST', credentials: 'same-origin', body: p, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' } });
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt); } catch (_) { /* resposta não JSON */ }
    const itens = !j ? [] : Array.isArray(j) ? j : Array.isArray(j.data) ? j.data : typeof j === 'object' ? Object.values(j).filter((v) => v && typeof v === 'object') : [];
    return { status: r.status, json: !!j, itens, tamanho: txt.length };
  }
  async function idsUsuarios(rRG, nomes) {
    const ac = autocompletesRG(rRG.doc);
    const campo = ac.selUsuarioComEvento || ac.selUsuarioUltimoEvento;
    const out = { campo: campo ? campo.campo : null, consultas: [], usuarios: [] };
    if (!campo) return out;
    for (const nome of nomes.slice(0, 8)) {
      checar(); await sleep(PAUSA_MS);
      const partes = norm(nome).split(' ');
      let res = await consultarAutocomplete(campo, rRG.base, partes.slice(0, 2).join(' '));
      if (!res.itens.length && partes.length > 2) { await sleep(PAUSA_MS); res = await consultarAutocomplete(campo, rRG.base, partes[0] + ' ' + partes[partes.length - 1]); }
      out.consultas.push({ status: res.status, json: res.json, itens: res.itens.length, chaves: res.itens[0] ? Object.keys(res.itens[0]).slice(0, 8) : [] });
      const sa = (t) => norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const alvo = sa(nome);
      const cand = res.itens.filter((v) => v.IdUsuario && sa(v.NomePessoa || '') === alvo);
      const u = cand.find((v) => /magistrad|juiz/i.test(v.DesTipoUsuario || '')) || cand[0];
      if (u) out.usuarios.push({ nome, id: String(u.IdUsuario), tipo: norm(u.DesTipoUsuario || ''), sigla: norm(u.SiglaIdentificacao || ''), orgao: norm(u.SigOrgao || '') });
    }
    return out;
  }
  // v1.01: perfis de usuário do eproc de cada pessoa (campo “Usuário último evento” do Relatório Geral, que lista
  // “Sigla - Nome - Tipo de usuário - Órgão”; só consulta). Critério informado pela CGJ: juiz leigo efetivo tem um único perfil;
  // quem tem cadastro de juiz leigo e outros perfis é tratado como usuário da secretaria. Os nomes ficam só neste navegador.
  async function perfisDeUsuarios(rRG, nomes) {
    const ac = autocompletesRG(rRG.doc);
    const campo = ac.selUsuarioUltimoEvento || ac.selUsuarioComEvento;
    const out = { ok: false, campo: campo ? campo.campo : null, consultas: 0, pessoas: [] };
    if (!campo) return { ...out, motivo: 'campo de usuário do Relatório Geral não encontrado' };
    const sa = (t) => norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // v1.02: o nome da lista pode vir com acréscimos (sigla, cargo, “Dr(a).”); a comparação usa também a forma limpa
    const limpo = (t) => sa(t).replace(/\([^)]*\)/g, ' ').replace(/\s+-\s+.*$/, '').replace(/^(dr|dra|drª|sr|sra)\.?\s+/, '').replace(/\s+/g, ' ').trim();
    // v1.03: a mesma pessoa pode vir em várias listas com acréscimos diferentes (“Nome” e “Nome - SIGLA”): uma consulta por nome limpo
    const porChave = new Map();
    for (const it of nomes) { const nome = norm(typeof it === 'string' ? it : it.nome), origem = typeof it === 'string' ? null : it.origem;
      if (nome.length <= 3) continue; const k = limpo(nome);
      if (!porChave.has(k)) porChave.set(k, { nome, origens: new Set(), formas: new Set() });
      const e = porChave.get(k); if (origem) e.origens.add(origem); e.formas.add(norm(nome).replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d+/g, '9')); }
    for (const { nome, origens, formas } of porChave.values()) {
      checar(); await sleep(PAUSA_MS);
      const alvo = sa(nome), alvoL = limpo(nome), partes = alvoL.split(' ');
      const igual = (v) => { const n = sa(v.NomePessoa || ''); return n === alvo || n === alvoL || limpo(n) === alvoL; };
      let itens = []; const termos = [alvoL, partes.slice(0, 2).join(' '), partes[0] + ' ' + partes[partes.length - 1]], retornos = []; let parecidos = 0;
      for (const t of [...new Set(termos)].filter((t) => t.length > 2)) {
        const r = await consultarAutocomplete(campo, rRG.base, t); out.consultas++;
        retornos.push(r.itens.length);
        itens = r.itens.filter(igual);
        parecidos = Math.max(parecidos, r.itens.filter((v) => { const ps = limpo(v.NomePessoa || '').split(' '); return ps[0] === partes[0] && ps[ps.length - 1] === partes[partes.length - 1]; }).length);
        if (itens.length) break;
        await sleep(PAUSA_MS);
      }
      const vistos = new Map();
      for (const v of itens) { const k = [v.IdUsuario, sa(v.SiglaIdentificacao || ''), sa(v.DesTipoUsuario || ''), sa(v.SigOrgao || '')].join('|');
        if (!vistos.has(k)) vistos.set(k, { id: String(v.IdUsuario || ''), sigla: norm(v.SiglaIdentificacao || ''), tipo: norm(v.DesTipoUsuario || ''), orgao: norm(v.SigOrgao || '') }); }
      const perfis = [...vistos.values()];
      // forma do nome procurado (sem o nome): A = palavra, 9 = dígito; ajuda a ver acréscimos que impedem a comparação
      const forma = norm(nome).replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d+/g, '9');
      out.pessoas.push({ nome, encontrado: perfis.length > 0, perfis, usuariosDistintos: new Set(perfis.map((x) => x.id)).size, retornos, parecidos, forma, origens: [...origens], formas: [...formas] });
    }
    out.ok = true;
    return out;
  }
  // Processos que contêm um evento (Relatório Geral, "Contenham o evento"), para ler os eventos depois
  async function processosComEvento(rRG, termo, rxDesc) {
    const ac = autocompletesRG(rRG.doc);
    const campo = ac.selComEvento;
    const out = { termo, campo: !!campo, eventos: [], registros: null, processos: {} };
    const form = rRG.doc.getElementById('frmProcessoLista');
    if (!campo || !form) return { ...out, motivo: !campo ? 'campo “Contenham o evento” não encontrado na tela' : 'tela sem formulário' };
    await sleep(PAUSA_MS);
    const res = await consultarAutocomplete(campo, rRG.base, termo);
    const semAcento = (t) => norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const evs = res.itens.filter((v) => v.IdEventoJudicial && rxDesc.test(semAcento(v.DesEvento || '')));
    out.consulta = { status: res.status, json: res.json, itens: res.itens.length, chaves: res.itens[0] ? Object.keys(res.itens[0]).slice(0, 8) : [] };
    out.eventos = evs.map((v) => ({ cod: String(v.CodEvento || ''), desc: norm(v.DesEvento || '') }));
    if (!evs.length) return out;
    const el = form.querySelector(`#${CSS.escape(campo.valor)}`) || form.querySelector(`[name="${CSS.escape(campo.valor)}"]`);
    const nomeValor = el && el.name ? el.name : campo.valor;
    const definir = Object.assign({}, PAG0, { [nomeValor]: evs.map((v) => v.IdEventoJudicial).join(',') });
    const p100 = valorRadio100(form, rRG.doc); if (p100) definir.paginacao = p100;
    // v0.57: total sem filtro (uma vez por tela), para reconhecer a resposta que ignorou o filtro e trouxe todos os ativos
    if (rRG.totalSemFiltro === undefined) {
      try { await sleep(PAUSA_MS); const r1 = await enviarMinimo(form, rRG.base, { definir: Object.assign({}, PAG0, p100 ? { paginacao: p100 } : {}) }); rRG.totalSemFiltro = legendaRegistros(r1.doc).registros ?? null; }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; rRG.totalSemFiltro = null; }
    }
    const refTotal = rRG.totalSemFiltro ?? rRG.totalAtivosRef ?? null;
    const ignorouFiltro = (n) => n != null && refTotal != null && refTotal > 20 && n >= refTotal;
    await sleep(PAUSA_MS);
    const r = await enviarMinimo(form, rRG.base, { definir });
    if (sessaoExpirada(r)) throw new Error('sessão expirada');
    Object.assign(out, legendaRegistros(r.doc), { campoValor: nomeValor });
    linksProcessos(r.doc, r.url || rRG.base, out.processos);
    if (ignorouFiltro(out.registros)) { out.filtroIgnorado = { envio: 'direto', registros: out.registros, semFiltro: rRG.totalSemFiltro }; out.processos = {}; out.registros = null; }
    if (!Object.keys(out.processos).length) out.resposta = respostaDiag(r);
    // v0.44: sem resultado pelo envio direto, a mesma pesquisa pela própria tela (campo "Contenham o evento" preenchido com os eventos)
    if (!Object.keys(out.processos).length && out.registros == null) {
      try {
        const q = await abrirTelaQuadro(rRG.url || rRG.base);
        try {
          const ids = evs.map((v) => String(v.IdEventoJudicial));
          const pr = await pesquisarNoQuadro(q, { preparar: (d) => { preencher(d, nomeValor, ids.join(',')); }, botaoForm: '#frmProcessoLista', maxPaginas: Infinity,
            aoPaginar: (d) => linksProcessos(d, d.location.href, out.processos), pararSe: ignorouFiltro });
          out.pelaTela = { botao: pr.botao || null, ok: pr.ok, linhas: pr.linhas ? pr.linhas.length : 0, motivo: pr.motivo || null };
          if (pr.ok && ignorouFiltro(pr.registros ?? pr.linhas.length)) { out.filtroIgnorado = Object.assign({}, out.filtroIgnorado, { pelaTela: pr.registros ?? pr.linhas.length }); out.processos = {}; out.motivo = 'o Relatório Geral devolveu todos os processos ativos (o filtro “Contenham o evento” não foi aplicado); nada foi usado'; }
          else if (pr.ok) { out.registros = pr.registros ?? pr.linhas.length; for (const l of pr.linhas) { const n = (l.join(' ').match(RX_CNJ) || [])[0]; if (n && !(n in out.processos)) out.processos[n] = null; } }
        } finally { q.fechar(); }
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.pelaTela = { erro: e.message }; }
    }
    // deixa o Relatório Geral do usuário na consulta sem filtros
    try { await sleep(PAUSA_MS); await enviarMinimo(form, rRG.base, { definir: Object.assign({}, PAG0) }); } catch (_) { /* sem efeito */ }
    return out;
  }

  // ---------- v0.32: Estatística de Minutas (Minutas > Estatísticas): atos por usuário e tipo de documento ----------
  // Pesquisa da própria tela ("Consultar"), agrupada por Nome Usuário + Tipo Documento, no período escolhido e mês a mês.
  // Atenção: o filtro de data da tela é a "Data criação" da minuta (não a data da assinatura). Nada é alterado no eproc.
  function radiosStatusMinuta(form, doc) {
    return [...form.querySelectorAll('input[type=radio][name="radStatus"]')].map((r, i) => {
      const l = r.id ? doc.querySelector(`label[for="${CSS.escape(r.id)}"]`) : null;
      let txt = norm(l ? l.textContent : '');
      if (!txt) { let n = r.nextSibling, t = ''; while (n && t.length < 80 && n.tagName !== 'INPUT') { t += n.textContent || ''; n = n.nextSibling; } txt = norm(t); }
      return { i, valor: r.value, rotulo: txt.slice(0, 60), marcado: r.hasAttribute('checked') };
    });
  }
  // Tabela do resultado: usuário | tipo de documento | quantidade (linhas agrupadas com rowspan herdam o usuário da linha anterior)
  function tabelaMinutas(doc, rxGrupo = /usu[aá]rio|nome/i) {
    const t = tabelas(doc).filter((x) => x.cab.some((h) => /qtd|quantidade|total/i.test(h)) && x.cab.some((h) => rxGrupo.test(h) || /tipo|documento/i.test(h)) && !x.linhas.some((l) => RX_CNJ.test(l.join(' '))))
      .sort((a, b) => b.total - a.total)[0];
    if (!t) return null;
    const nc = t.cab.length;
    const iU = t.cab.findIndex((h) => rxGrupo.test(h)), iT = t.cab.findIndex((h) => /tipo|documento/i.test(h));
    let iQ = -1; t.cab.forEach((h, i) => { if (/qtd|quantidade|total/i.test(h)) iQ = i; });
    const linhas = []; let ant = [];
    for (let l of t.linhas) {
      if (l.length < nc) l = [...ant.slice(0, nc - l.length), ...l];
      ant = l;
      const x = { usuario: iU >= 0 ? norm(l[iU]) : '', tipo: iT >= 0 ? norm(l[iT]) : '', qtd: Number(String(l[iQ] || '').replace(/\D/g, '')) || 0 };
      // linha de total geral (sem tipo de documento) não é usuário
      if (/^total/i.test(x.usuario) || /^total/i.test(x.tipo) || (!x.usuario && !x.tipo) || (iT >= 0 && !x.tipo)) continue;
      linhas.push(x);
    }
    return { cab: t.cab, linhas };
  }
  async function estatisticaMinutas(ini, fim) {
    const url = linkDe('estatistica_minuta');
    if (!url) return { ok: false, motivo: 'a tela “Estatística de Minutas” não aparece no menu deste perfil' };
    const r0 = await baixar(url);
    if (sessaoExpirada(r0)) throw new Error('sessão expirada');
    const base = r0.url || url;
    const form = r0.doc.getElementById('frmEstatisticaMinuta') || r0.doc.querySelector('form[action*="estatistica_minuta"]');
    if (!form) return { ok: false, motivo: 'tela sem o formulário de pesquisa esperado', resposta: respostaDiag(r0) };
    const radios = radiosStatusMinuta(form, r0.doc);
    // atos efetivamente assinados/juntados: a opção que não é "Somente minuta" nem "Ambos" (na tela do TJPR, a do meio)
    const rad = radios.find((x) => /assinad|juntad|anexad|documento|finaliz/i.test(x.rotulo) && !/somente minuta|ambos/i.test(x.rotulo)) ||
      (radios.length === 3 && /minuta/i.test(radios[0].rotulo) && /ambos/i.test(radios[2].rotulo) ? radios[1] : null);
    const sbm = form.querySelector('[name="sbmConsultarEstatistica"]') || [...form.querySelectorAll('input[type=submit],button')].find((b) => b.name && /consult|pesquis/i.test((b.value || '') + ' ' + b.textContent));
    const marcar = ['chkUsuario', 'chkTipoDocumento'].filter((n) => form.querySelector(`[name="${n}"]`));
    const out = { ok: false, radios: radios.map((x) => ({ valor: x.valor, rotulo: x.rotulo, marcado: x.marcado })), status: rad ? { valor: rad.valor, rotulo: rad.rotulo } : null,
      agrupamento: marcar, botao: sbm ? sbm.name : null, criterio: 'data de criação da minuta (filtro da tela)', periodo: null, meses: [] };
    const consulta = async (di, df, mc = marcar, rxG) => {
      checar(); await sleep(PAUSA_MS);
      const definir = { txtDataInicial: dataBR(di), txtDataFinal: dataBR(df), hdnExcel: '' };
      if (rad) definir.radStatus = rad.valor;
      if (sbm) definir[sbm.name] = sbm.value || 'Consultar';
      const r = await enviar(form, base, { definir, marcar: mc });
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      const t = tabelaMinutas(r.doc, rxG);
      const vazio = !t && /nenhum (registro|resultado|dado)|n[ãa]o (foram encontrad|h[aá] (registro|dado))/i.test(textoSemScript(r.doc));
      return { t, vazio, r };
    };
    const p = await consulta(ini, fim);
    if (!p.t && !p.vazio) return { ...out, motivo: 'a resposta não trouxe a tabela de estatística', resposta: respostaDiag(p.r) };
    out.ok = true;
    out.cab = p.t ? p.t.cab : [];
    out.periodo = { ini: dataBR(ini), fim: dataBR(fim), linhas: p.t ? p.t.linhas : [] };
    out.formaUsuario = (p.t ? p.t.linhas : []).slice(0, 6).map((l) => l.usuario.replace(/[A-ZÀ-Ý]/g, 'A').replace(/[a-zà-ÿ]/g, 'a').replace(/\d/g, '9').replace(/A+/g, 'A').replace(/a+/g, 'a').slice(0, 40));
    // v0.33: o usuário da estatística é quem CRIOU a minuta (muitas vezes a assessoria); por Órgão/Juízo dá a produção de cada juízo
    if (form.querySelector('[name="chkOrgao"]')) {
      try {
        ui('Produtividade: Estatística de Minutas por Órgão/Juízo…');
        const q = await consulta(ini, fim, ['chkOrgao', 'chkTipoDocumento'].filter((n) => form.querySelector(`[name="${n}"]`)), /[óo]rg[ãa]o|ju[ií]zo/i);
        out.porOrgao = { cab: q.t ? q.t.cab : [], linhas: q.t ? q.t.linhas.map((l) => ({ orgao: l.usuario, tipo: l.tipo, qtd: l.qtd })) : [], ok: !!(q.t || q.vazio), resposta: q.t || q.vazio ? null : respostaDiag(q.r) };
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.porOrgao = { ok: false, erro: e.message, linhas: [] }; }
    }
    // v1.00: por Tipo de documento × Evento (agrupamentos da própria tela): mostra com que movimento cada documento assinado foi
    // lançado — permite apontar sentença, despacho ou decisão lançado com movimento do grupo Serventuário da TPU
    if (form.querySelector('[name="chkEvento"]') && form.querySelector('[name="chkTipoDocumento"]')) {
      try {
        ui('Produtividade: Estatística de Minutas por tipo de documento e evento…');
        const q = await consulta(ini, fim, ['chkTipoDocumento', 'chkEvento'], /^evento/i);
        out.porEvento = { cab: q.t ? q.t.cab : [], linhas: q.t ? q.t.linhas.map((l) => ({ evento: l.usuario, tipo: l.tipo, qtd: l.qtd })) : [], ok: !!(q.t || q.vazio), resposta: q.t || q.vazio ? null : respostaDiag(q.r) };
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.porEvento = { ok: false, erro: e.message, linhas: [] }; }
    } else out.porEvento = { ok: false, erro: 'a tela não tem os agrupamentos “Tipo Documento” e “Evento”', linhas: [] };
    // mês a mês (até 13 meses), para a evolução mensal
    const meses = [];
    for (let d = new Date(ini.getFullYear(), ini.getMonth(), 1); d <= fim && meses.length < 13; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) meses.push(d);
    if (meses.length > 1) {
      for (const m of meses) {
        const di = m < ini ? ini : m, ult = new Date(m.getFullYear(), m.getMonth() + 1, 0), df = ult > fim ? fim : ult;
        try {
          ui(`Produtividade: Estatística de Minutas ${String(m.getMonth() + 1).padStart(2, '0')}/${m.getFullYear()}…`);
          const q = await consulta(di, df);
          out.meses.push({ mes: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, linhas: q.t ? q.t.linhas : [], ok: !!(q.t || q.vazio) });
        } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.meses.push({ mes: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, erro: e.message, linhas: [] }); }
      }
    }
    return out;
  }

  // ---------- v0.32: distribuição mensal por competência (Relatório Geral: data de autuação × competência, todas as situações) ----------
  // Uma pesquisa por mês e por competência principal (opções do campo Competência agrupadas pelo nome antes do " - ").
  // Só lê a quantidade de registros da lista. Guardado por 24 horas.
  const INTERVALO_DIST_H = 24, MESES_DIST = 12;
  async function distribuicaoMensal(rRG) {
    const form = rRG.doc.getElementById('frmProcessoLista');
    if (!form) return { ok: false, motivo: 'Relatório Geral sem o formulário de pesquisa' };
    const selC = form.querySelector('select[name="selCompetencia[]"]') || form.querySelector('select[name^="selCompetencia"]');
    const selSt = form.querySelector('select[name="selStatusProcesso[]"]');
    const campos = [...form.querySelectorAll('input')].filter((el) => el.name && /autua/i.test(el.name));
    const fI = campos.find((el) => /ini|inicio/i.test(el.name)), fF = campos.find((el) => /fim|final/i.test(el.name));
    const out = { ok: false, fonte: 'Relatório Geral (data de autuação × competência)', campos: { competencia: selC ? selC.name : null, autuacao: [fI && fI.name, fF && fF.name], status: selSt ? selSt.options.length : 0 }, grupos: [], meses: [] };
    if (!selC || !fI || !fF) return { ...out, motivo: 'campos de competência ou de data de autuação não encontrados no Relatório Geral' };
    // v0.76: mesmo agrupamento da competência de cada processo (gruposCompetenciaRG), para o painel filtrar pelas competências escolhidas
    const porGrupo = gruposCompetenciaRG(selC);
    while (porGrupo.size > 12) porGrupo.delete([...porGrupo.keys()].pop());
    out.grupos = [...porGrupo.entries()].map(([nome, vs]) => ({ nome, opcoes: vs.length }));
    const sts = selSt ? [...selSt.options].filter((o) => o.value).map((o) => o.value) : [];
    const env = envioDoBotao(rRG.doc, form);
    // só aproveita a função do botão se ela for a própria pesquisa do Relatório Geral
    if (env.definir.acao && !/^relatorio_geral/.test(env.definir.acao)) env.definir = {};
    out.funcaoBotao = env.funcao; out.camposDaFuncao = Object.keys(env.definir);
    const sbm = [...form.querySelectorAll('input[type=submit],button')].find((b) => b.name && /consult|pesquis/i.test((b.value || '') + ' ' + b.textContent));
    const p100 = valorRadio100(form, rRG.doc);
    const contar = async (di, df, comps) => {
      checar(); await sleep(PAUSA_MS);
      const definir = Object.assign({}, PAG0, env.definir, sbm ? { [sbm.name]: sbm.value || 'Consultar' } : {}, p100 ? { paginacao: p100 } : {}, { [fI.name]: dataBR(di), [fF.name]: dataBR(df) });
      const multi = {}; if (sts.length) multi[selSt.name] = sts; if (comps) multi[selC.name] = comps;
      const r = await enviarMinimo(form, rRG.base, { definir, multi });
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      let n = legendaRegistros(r.doc).registros;
      if (n == null) { const m = (r.doc.body ? r.doc.body.textContent : '').match(/\((\d[\d.]*)\s+registros?\b/i); if (m) n = Number(m[1].replace(/\./g, '')); }
      if (n == null) { const t = tabelaDeProcessos(r.doc); if (t && t.total < 100) n = t.total; }
      if (n == null && /nenhum (registro|processo)|n[ãa]o (foram encontrad|h[aá] processo)/i.test(textoSemScript(r.doc))) n = 0;
      return { n, r };
    };
    const hoje = new Date();
    const meses = []; for (let k = MESES_DIST - 1; k >= 0; k--) meses.push(new Date(hoje.getFullYear(), hoje.getMonth() - k, 1));
    // sondagem: mês corrente, sem competência; sem quantidade legível, desiste e registra a resposta
    const ult = meses[meses.length - 1];
    const sonda = await contar(ult, hoje, null);
    if (sonda.n == null) { out.resposta = respostaDiag(sonda.r); out.motivo = 'o Relatório Geral não devolveu a quantidade de registros'; try { await enviarMinimo(form, rRG.base, { definir: Object.assign({}, PAG0) }); } catch (_) { /* sem efeito */ } return out; }
    for (const m of meses) {
      const fimM = m === ult ? hoje : new Date(m.getFullYear(), m.getMonth() + 1, 0);
      const mes = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
      ui(`Distribuição mensal por competência: ${mes.slice(5)}/${mes.slice(0, 4)}…`);
      const linha = { mes, total: m === ult ? sonda.n : (await contar(m, fimM, null)).n, porGrupo: {} };
      if (linha.total) for (const [g, vs] of porGrupo) linha.porGrupo[g] = (await contar(m, fimM, vs)).n;
      out.meses.push(linha);
    }
    out.ok = true;
    try { await sleep(PAUSA_MS); await enviarMinimo(form, rRG.base, { definir: Object.assign({}, PAG0) }); } catch (_) { /* sem efeito */ }
    return out;
  }

  // v0.76: opções do campo “Competência” do Relatório Geral agrupadas pelo nome principal (ex.: todas as “Fazenda Pública - …”) —
  // o mesmo agrupamento da competência de cada processo (competenciaPeloRG), para o painel cruzar as duas
  const RX_COMP_JUIZADO_LEIGO = /juizados?\s+especia(l|is)\s+(c[ií]vel|da\s+fazenda)/i;   // v0.95
  function gruposCompetenciaRG(sel) {
    const grupos = new Map();
    for (const o of sel ? sel.options : []) {
      if (!o.value || /^selecione/i.test(norm(o.text))) continue;
      const nome = norm(o.text).split(/\s[-–]\s/)[0].trim();
      if (!grupos.has(nome)) grupos.set(nome, []);
      if (!grupos.get(nome).includes(o.value)) grupos.get(nome).push(o.value);
    }
    return grupos;
  }
  const situacoesAtivasRG = (doc) => { const sel = doc.getElementsByName('selStatusProcesso[]')[0];
    return sel ? [...new Set([...sel.options].filter((o) => o.value && !/^selecione/i.test(o.text) && !RX_SIT_BAIXA.test(o.text)).map((o) => o.value))] : []; };
  const registrosDe = (r) => !r || !r.ok ? null : r.vazio ? 0 : r.registros != null ? r.registros : r.linhas.length < 100 ? r.linhas.length : null;

  // v0.76: distribuição mensal pela própria tela do Relatório Geral, quando o envio direto não devolve a quantidade:
  // data de autuação do mês × TODAS as situações (inclusive baixados) × competência. Só lê a quantidade de registros (1ª página).
  // Conferências: se todos os meses derem o mesmo total, o filtro de data não foi aplicado; se uma competência der o total do mês
  // (havendo mais de uma com processos), o filtro de competência não foi aplicado — nos dois casos nada é usado.
  // v0.82: preenche campos de data de calendário (Tempus Dominus/jQuery) pela função do próprio calendário, dentro da página da tela de
  // consulta; só altera o formulário da tela aberta no quadro (nada é enviado por aqui). O resultado fica num atributo, para o diagnóstico.
  // v0.83: na v0.82 o resultado não apareceu (calendario: null) — o script embutido na página provavelmente foi barrado pela política de
  // segurança da tela (não confirmado). Agora o pedido vai primeiro ao silenciar.js (que já roda no mundo da página, só no quadro).
  function datasPeloCalendario(d, pares) {
    try {
      const e = d.documentElement; e.removeAttribute('data-painel-datas');
      e.setAttribute('data-painel-datas-pedido', JSON.stringify(pares));
      d.dispatchEvent(new Event('painel-datas'));
      if (e.getAttribute('data-painel-datas')) return e.getAttribute('data-painel-datas');
    } catch (_) { /* tenta o script embutido */ }
    try {
      const s = d.createElement('script');
      s.textContent = '(function(p){var r=[];try{var $=window.jQuery;p.forEach(function(x){var el=document.getElementsByName(x[0])[0];if(!el){r.push(x[0]+":ausente");return;}' +
        'var alvo=$&&$(el).closest(".date, .input-group").length?$(el).closest(".date, .input-group"):($?$(el):null);' +
        'if(alvo&&alvo.datetimepicker){try{alvo.datetimepicker("date",x[1]);r.push(x[0]+":calendario")}catch(e){try{$(el).datetimepicker("date",x[1]);r.push(x[0]+":calendario-campo")}catch(e2){r.push(x[0]+":erro")}}}else{r.push(x[0]+":sem-calendario")}' +
        'el.value=x[1];el.dispatchEvent(new Event("change",{bubbles:true}));});}catch(e){r.push("falha")}document.documentElement.setAttribute("data-painel-datas",r.join(","));})(' + JSON.stringify(pares) + ');';
      (d.head || d.documentElement).appendChild(s); s.remove();
      return d.documentElement.getAttribute('data-painel-datas');
    } catch (_) { return null; }
  }
  async function distribuicaoPelaTela(url, selComp) {
    const out = { ok: false, pelaTela: true, fonte: 'Relatório Geral pela tela (data de autuação × competência, todas as situações, inclusive baixados)', grupos: [], meses: [], filtro: selComp || null };
    const q = await abrirTelaQuadro(url);
    try {
      const d0 = q.doc, form = d0.getElementById('frmProcessoLista');
      const selSt = d0.getElementsByName('selStatusProcesso[]')[0], selC = d0.getElementsByName('selCompetencia[]')[0];
      const campos = form ? [...form.querySelectorAll('input')].filter((el) => el.name && /autua/i.test(el.name)) : [];
      const cI = campos.find((el) => /ini|inicio/i.test(el.name)), cF = campos.find((el) => /fim|final/i.test(el.name));
      if (!selSt || !selC || !cI || !cF) return { ...out, motivo: 'campos de situação, competência ou data de autuação não encontrados no Relatório Geral (pela tela)' };
      const todas = [...new Set([...selSt.options].filter((o) => o.value && !/^selecione/i.test(o.text)).map((o) => o.value))];
      // v0.83: na v0.82 (Rebouças) a tela recusou a pesquisa com todas as situações marcadas, sem recarregar, com aviso junto aos campos
      // (texto mascarado: “… inválida no filtro … Processos … não … ser … em filtros … com …”). Se isso se repetir, a sondagem é refeita
      // sem situação marcada e, por fim, só com as situações não baixadas; a variante que responder é usada em todo o levantamento e anotada.
      const VARIANTES = [
        { id: 'todas', vals: todas, rotulo: 'todas as situações, inclusive baixados' },
        { id: 'semSituacao', vals: null, rotulo: 'sem situação marcada (o que a tela inclui nesse caso não foi verificado)' },
        { id: 'naoBaixadas', vals: situacoesAtivasRG(d0), rotulo: 'só situações não baixadas (os baixados ficam de fora)' }];
      let variante = VARIANTES[0];
      out.tentativasSituacao = [];
      let grupos = [...gruposCompetenciaRG(selC).entries()];
      if (selComp && selComp.length) grupos = grupos.filter(([nome]) => selComp.includes(nome));
      out.grupos = grupos.map(([nome, vs]) => ({ nome, opcoes: vs.length }));
      // v1.09: em Teixeira Soares (coletor 64) a pesquisa de uma competência que deu exatamente os mesmos processos da pesquisa anterior
      // (total do mês, quando a outra competência não teve processos) não foi reconhecida: a tela atualiza a lista no lugar, sem recarregar,
      // e a lista nova, idêntica à anterior, parece falta de resposta. Agora, se a tela já mostra uma lista antes do clique, a pesquisa não
      // é repetida na mesma tela; sem resposta e com a lista igual à anterior, é refeita numa tela recém-aberta (sem lista anterior).
      // Fica anotado no diagnóstico (refeitasEmTelaNova).
      out.refeitasEmTelaNova = [];
      const contar = async (di, df, vals, rot, opc = {}) => {
        checar(); ui(rot);
        let valores = null;
        let comLista = false; try { comLista = !!tabelaDeProcessos(q.doc); } catch (_) { /* sem lista */ }
        const prep = (d) => { limparFiltrosRG(d); const sv = opc.sit !== undefined ? opc.sit : variante.vals; if (sv) preencher(d, 'selStatusProcesso[]', sv); if (vals) preencher(d, 'selCompetencia[]', vals); preencher(d, cI.name, dataBR(di)); preencher(d, cF.name, dataBR(df));
            for (const nm of [cI.name, cF.name]) { const el = d.getElementsByName(nm)[0]; if (el) el.dispatchEvent(new Event('blur', { bubbles: true })); }
            // v0.82: os campos de data são de calendário (datetimepicker); a data também é passada pela função do próprio calendário da tela
            datasPeloCalendario(d, [[cI.name, dataBR(di)], [cF.name, dataBR(df)]]);
            // v0.77: para o diagnóstico — o que ficou nos campos de data depois de preenchidos (máscara/calendário da tela pode alterar)
            valores = [cI.name, cF.name].map((nm) => { const el = d.getElementsByName(nm)[0]; return el ? { campo: nm, tipo: el.type, valor: el.value, classe: String(el.className || '').slice(0, 80), leitura: !!el.readOnly } : { campo: nm, ausente: true }; }); };
        let r = await pesquisarNoQuadro(q, { preparar: prep, botaoForm: '#frmProcessoLista', maxPaginas: 1, vazioPorRecarga: true, semRepetir: !!opc.semRepetir || comLista });
        // v1.12: em Arapongas (coletor 67) meses inteiros ficaram sem resposta (03, 04, 09 e 10/2026) sem que a lista fosse igual à
        // anterior: toda pesquisa sem resposta — exceto a recusada pela tela por combinação inválida de filtros — é refeita em tela nova
        const recusaFiltro = r.resposta && (r.resposta.avisosCampos || []).some((a) => /inv[aá]lid|combina/i.test(a));
        if (!r.ok && !recusaFiltro && !opc.semTelaNova) {
          ui(String(rot || '').replace(/…$/, '') + ' (refeita em tela nova)…');
          const r2 = await pesquisaNovaTela(url, (d) => prep(d));
          out.refeitasEmTelaNova.push({ pesquisa: String(rot || '').replace(/…$/, '').replace(/^Distribuição mensal[^:]*: /, '').slice(0, 120), motivoNaMesmaTela: r.motivo || null, igualAntes: r.resposta ? r.resposta.igualAntesDoClique : null, ok: !!(r2 && r2.ok), registros: r2 && r2.ok ? registrosDe(r2) : null, tentativas: r2 ? r2.tentativas || null : null, motivo: r2 && !r2.ok ? r2.motivo || null : null });
          if (r2) r = r2;
        }
        if (!r.ok && !out.falha) out.falha = Object.assign(falhaDiag(r) || {}, { camposData: valores, situacoes: variante.vals ? variante.vals.length : 0, variante: variante.id, competencia: !!vals,
          calendario: (() => { try { return q.doc.documentElement.getAttribute('data-painel-datas'); } catch (_) { return null; } })(),
          situacoesDesativadas: [...selSt.options].filter((o) => o.disabled || (o.parentElement && o.parentElement.disabled)).length });
        return { n: registrosDe(r), r, motivo: r.ok ? null : r.motivo || 'sem resposta', recusada: !r.ok && !!r.resposta && (r.resposta.navegou === false || !!(r.resposta.avisosCampos && r.resposta.avisosCampos.length)) };
      };
      // v0.84: em Rebouças (coletor 48) a tela recusou todas as situações juntas (“Combinação inválida no filtro "Situação". Processos
      // baixados não podem ser … em filtros … com outras situações …”) e respondeu sem situação marcada. Para saber se os baixados entraram,
      // no período inteiro: total sem situação (S) × só não baixadas (A) × cada situação de baixa pesquisada sozinha (B = soma).
      // S = A e B > 0: os baixados ficaram de fora e são somados mês a mês, pela pesquisa de cada situação de baixa que teve processos.
      // S = A + B: já estavam incluídos. B = 0: não houve baixados no período. Outro resultado: nada é somado e o caso fica anotado.
      // Cada resposta de situação de baixa é conferida pela coluna “Situação” da 1ª página (todas as linhas com a situação pesquisada).
      const situacaoConfere = (r, texto) => { if (!r || !r.ok || r.vazio || !r.linhas || !r.linhas.length) return true;
        const i = (r.cab || []).findIndex((h) => /^situa/i.test(h)); if (i < 0) return null;
        const alvo = norm(texto).toUpperCase(); return r.linhas.filter((l) => RX_CNJ.test(l.join(' '))).every((l) => { const v = norm(l[i] || '').toUpperCase(); return !v || v === alvo || RX_SIT_BAIXA.test(v); }); };   // só linhas com número de processo (sublinhas de lembrete etc. ficam de fora)
      const baixadosNaDistribuicao = async (meses, ult, hoje, grupos) => {
        const ativasSet = new Set(situacoesAtivasRG(d0));
        const opsBaixa = [...selSt.options].filter((o) => o.value && !/^selecione/i.test(o.text) && !ativasSet.has(o.value));
        const B = { opcoes: opsBaixa.length, conclusao: null, somados: false, porSituacao: [] };
        out.baixadosNaDistribuicao = B;
        if (!opsBaixa.length) { B.conclusao = 'sem opções de situação de baixa no campo “Situação”'; return; }
        const ini = meses[0];
        const S = variante.id === 'semSituacao' ? (await contar(ini, hoje, null, 'Distribuição mensal: conferência dos baixados (sem situação, 12 meses)…', { semRepetir: true })).n : null;
        const A = (await contar(ini, hoje, null, 'Distribuição mensal: conferência dos baixados (não baixadas, 12 meses)…', { semRepetir: true, sit: [...ativasSet] })).n;
        Object.assign(B, { semSituacao: S, naoBaixadas: A });
        let soma = 0, falhou = 0;
        const vistos = new Set();
        for (const o of opsBaixa) {
          const txt = norm(o.text).toUpperCase(); if (vistos.has(o.value)) continue; vistos.add(o.value);
          const c = await contar(ini, hoje, null, `Distribuição mensal: baixados “${norm(o.text)}” (12 meses)…`, { semRepetir: true, sit: [o.value] });
          const conf = situacaoConfere(c.r, txt);
          const item = { situacao: norm(o.text), registros: conf === false ? null : c.n, recusada: !!c.recusada, conferida: conf };
          B.porSituacao.push(item);
          if (item.registros == null) falhou++; else soma += item.registros;
        }
        B.porSituacao = B.porSituacao.filter((x) => x.registros !== 0 || x.recusada || x.conferida === false);   // no diagnóstico, só as que importam
        B.baixadosPeriodo = falhou ? null : soma; B.situacoesSemResposta = falhou;
        if (falhou) { B.conclusao = `${falhou} situação(ões) de baixa sem resposta; nada foi somado`; return; }
        if (A == null) { B.conclusao = 'a pesquisa das situações não baixadas (12 meses) não respondeu; nada foi somado'; return; }
        if (soma === 0) { B.conclusao = 'nenhum processo baixado com autuação no período'; return; }
        if (variante.id === 'semSituacao' && S === A + soma) { B.conclusao = 'a pesquisa sem situação já incluía os baixados'; return; }
        if (variante.id === 'semSituacao' && S !== A) { B.conclusao = 'o total sem situação não coincide com o das não baixadas nem com essa soma mais os baixados; nada foi somado'; return; }
        // os baixados ficaram de fora: soma mês a mês as situações de baixa que tiveram processos no período
        const comBaixa = opsBaixa.filter((o) => B.porSituacao.some((x) => x.situacao === norm(o.text) && x.registros > 0));
        for (const m of meses) {
          const fimM = m === ult ? hoje : new Date(m.getFullYear(), m.getMonth() + 1, 0);
          const mes = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, rot = `${mes.slice(5)}/${mes.slice(0, 4)}`;
          const linha = out.meses.find((l) => l.mes === mes); if (!linha) continue;
          let bm = 0; const bg = {};
          for (const o of comBaixa) {
            const c = await contar(m, fimM, null, `Distribuição mensal: ${rot}, baixados “${norm(o.text)}”…`, { semRepetir: true, sit: [o.value] });
            const n = situacaoConfere(c.r, o.text) === false ? null : c.n;
            if (n == null) { bm = null; break; }
            bm += n;
            if (n) for (const [nome, vs] of grupos) {
              const cg = await contar(m, fimM, vs, `Distribuição mensal: ${rot}, ${nome}, baixados…`, { semRepetir: true, sit: [o.value] });
              bg[nome] = bg[nome] === null || cg.n == null ? null : (bg[nome] || 0) + cg.n;
            }
          }
          linha.baixados = bm;
          if (bm == null) { linha.total = null; for (const [nome] of grupos) linha.porGrupo[nome] = null; continue; }
          if (linha.total != null) linha.total += bm;
          for (const [nome] of grupos) if (linha.porGrupo[nome] != null) linha.porGrupo[nome] = bg[nome] === null ? null : linha.porGrupo[nome] + (bg[nome] || 0);
        }
        B.somados = true; B.conclusao = 'os baixados ficaram de fora da pesquisa sem situação e foram somados mês a mês';
      };
      const hoje = new Date(), meses = [];
      for (let k = MESES_DIST - 1; k >= 0; k--) meses.push(new Date(hoje.getFullYear(), hoje.getMonth() - k, 1));
      const ult = meses[meses.length - 1];
      let sonda = await contar(ult, hoje, null, 'Distribuição mensal (Relatório Geral pela tela): mês corrente…');
      out.tentativasSituacao.push({ variante: variante.id, situacoes: variante.vals ? variante.vals.length : 0, ok: sonda.n != null, recusada: !!sonda.recusada });
      for (const v of VARIANTES.slice(1)) {
        if (sonda.n != null || !sonda.recusada) break;
        if (v.vals && !v.vals.length) continue;
        variante = v;
        sonda = await contar(ult, hoje, null, `Distribuição mensal (Relatório Geral pela tela): mês corrente, ${v.id === 'semSituacao' ? 'sem situação marcada' : 'situações não baixadas'}…`, { semRepetir: true });
        out.tentativasSituacao.push({ variante: v.id, situacoes: v.vals ? v.vals.length : 0, ok: sonda.n != null, recusada: !!sonda.recusada });
      }
      out.situacoesUsadas = variante.id;
      out.fonte = `Relatório Geral pela tela (data de autuação × competência, ${variante.rotulo})`;
      if (sonda.n == null) return { ...out, motivo: 'a tela do Relatório Geral não informou a quantidade de registros' + (sonda.motivo ? ` (${sonda.motivo})` : ''), falha: out.falha || null };
      for (const m of meses) {
        const fimM = m === ult ? hoje : new Date(m.getFullYear(), m.getMonth() + 1, 0);
        const mes = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, rot = `${mes.slice(5)}/${mes.slice(0, 4)}`;
        const linha = { mes, total: m === ult ? sonda.n : (await contar(m, fimM, null, `Distribuição mensal (Relatório Geral pela tela): ${rot}…`)).n, porGrupo: {} };
        if (linha.total) for (const [nome, vs] of grupos) linha.porGrupo[nome] = (await contar(m, fimM, vs, `Distribuição mensal: ${rot}, ${nome}…`)).n;
        else for (const [nome] of grupos) linha.porGrupo[nome] = linha.total === 0 ? 0 : null;
        out.meses.push(linha);
      }
      if (variante.id !== 'todas') await baixadosNaDistribuicao(meses, ult, hoje, grupos);
      try { limparFiltrosRG(q.doc); } catch (_) { /* a tela é fechada em seguida */ }
      const tots = out.meses.map((l) => l.total).filter((v) => v != null);
      if (tots.length > 3 && tots[0] > 0 && tots.every((v) => v === tots[0])) return { ...out, meses: [], motivo: 'todos os meses deram o mesmo total (o filtro de data de autuação não foi aplicado pela tela); nada foi usado' };
      if (grupos.length > 1 && out.meses.some((l) => l.total > 20 && Object.values(l.porGrupo).filter((v) => v != null && v >= l.total).length > 1))
        return { ...out, meses: [], motivo: 'mais de uma competência deu o total do mês (o filtro de competência não foi aplicado pela tela); nada foi usado' };
      out.ok = true;
      return out;
    } finally { q.fechar(); }
  }

  // v0.76: botão “Coletar competências” do painel — só lista as competências do campo “Competência” do Relatório Geral e conta,
  // pela própria tela, os processos ativos (situações não baixadas) de cada uma. Só consulta; nada é alterado no eproc.
  // v0.77: cada pesquisa numa tela recém-aberta (em Rebouças, as pesquisas feitas em seguida na mesma tela não responderam);
  // se uma não responder, é repetida uma vez numa nova tela.
  const falhaDiag = (r) => r && !r.ok ? { motivo: r.motivo || null, botao: r.botao || null, alertas: r.alertas || null, resposta: r.resposta || null } : null;
  async function pesquisaNovaTela(url, preparar, opc = {}) {
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      checar();
      const q = await abrirTelaQuadro(url);
      try {
        await sleep(1500);   // deixa os scripts da tela terminarem de montar o formulário
        const r = await pesquisarNoQuadro(q, Object.assign({ preparar: (d) => preparar(d, q), botaoForm: '#frmProcessoLista', maxPaginas: 1, vazioPorRecarga: true, semRepetir: true }, opc));
        if (r.ok || tentativa === 2) return Object.assign(r, { tentativas: tentativa });
      } finally { q.fechar(); }
      await sleep(PAUSA_MS);
    }
  }
  // v0.79: o botão faz o mesmo caminho da coleta completa, que respondeu em Rebouças nas 5 competências (coletor v45):
  // uma tela do Relatório Geral, pesquisa das situações não baixadas e, na mesma tela, uma pesquisa por competência (competenciaPeloRG).
  // A competência que não responder é pesquisada de novo numa tela recém-aberta (modo da v0.77). Toda tentativa fica registrada,
  // inclusive a que termina em erro, para o painel não mostrar como atual uma leitura antiga.
  async function competenciasDisponiveis() {
    if (!contextoValido()) { ui(MSG_CONTEXTO); return { ok: false, motivo: MSG_CONTEXTO }; }
    if (ocupado) return { ok: false, motivo: 'há uma coleta em andamento nesta aba; aguarde e tente de novo' };
    const out = { ok: false, unidade: unidadeAtual(), em: new Date().toISOString(), fonte: 'Relatório Geral – campo “Competência” com as situações não baixadas (pela tela, mesmo caminho da coleta completa)', grupos: [], versao: 81 };
    const url = linkDe('relatorio_geral_listar');
    if (!url) return { ...out, motivo: 'o Relatório Geral não aparece no menu deste perfil' };
    const guardar = async (falha) => {
      const { competenciasUnidade = {} } = await chrome.storage.local.get('competenciasUnidade');
      if (falha) {
        // erro antes do fim: a leitura anterior (se houver) é mantida, com o registro desta tentativa
        const ant = competenciasUnidade[out.unidade];
        competenciasUnidade[out.unidade] = ant ? Object.assign({}, ant, { ultimaTentativa: { em: out.em, motivo: falha } }) : Object.assign(out, { motivo: falha, ultimaTentativa: { em: out.em, motivo: falha } });
      } else competenciasUnidade[out.unidade] = out;
      await chrome.storage.local.set({ competenciasUnidade });
    };
    ocupado = true; btn.disabled = true;
    parar = false; ctlAbort = new AbortController(); btnParar.hidden = false; btnParar.disabled = false;
    try {
      let grupos = [], ativas = [];
      const q = await abrirTelaQuadro(url);
      try {
        const selC = q.doc.getElementsByName('selCompetencia[]')[0];
        grupos = [...gruposCompetenciaRG(selC).entries()]; ativas = situacoesAtivasRG(q.doc);
        if (!grupos.length) { await guardar('campo “Competência” não encontrado no Relatório Geral (ou sem opções)'); return { ok: false, motivo: 'campo “Competência” não encontrado no Relatório Geral (ou sem opções)', unidade: out.unidade }; }
        ui('Competências: total de processos ativos…');
        const t0 = await pesquisarNoQuadro(q, { preparar: (d) => { limparFiltrosRG(d); if (ativas.length) preencher(d, 'selStatusProcesso[]', ativas); }, botaoForm: '#frmProcessoLista', maxPaginas: Infinity, rotulo: 'Competências (total de ativos)' });
        out.totalAtivos = registrosDe(t0); out.falhaTotal = falhaDiag(t0);
        const crg = await competenciaPeloRG(q, ativas, out.totalAtivos);
        out.mesmaTela = { ok: !!crg.ok, motivo: crg.motivo || null, filtroIgnorado: !!crg.filtroIgnorado };
        const porNome = new Map((crg.grupos || []).map((g) => [g.nome, g]));
        for (const [nome, vals] of grupos) { const g = porNome.get(nome); out.grupos.push({ nome, opcoes: vals.length, ativos: g && g.registros != null ? g.registros : null, modo: g && g.registros != null ? 'mesma tela' : null, motivo: g ? g.motivo : 'não pesquisada (a leitura na mesma tela parou antes)' }); }
        if (crg.filtroIgnorado) { out.filtroIgnorado = true; out.motivo = crg.motivo; }
      } finally { q.fechar(); }
      // total e competências sem resposta: nova pesquisa numa tela recém-aberta
      if (out.totalAtivos == null && !out.filtroIgnorado) {
        checar(); ui('Competências: total de ativos (nova tela)…');
        const t1 = await pesquisaNovaTela(url, (d) => { limparFiltrosRG(d); if (ativas.length) preencher(d, 'selStatusProcesso[]', ativas); });
        out.totalAtivos = registrosDe(t1); if (t1.ok) out.falhaTotal = null; else out.falhaTotalNovaTela = falhaDiag(t1);
      }
      if (!out.filtroIgnorado) for (const g of out.grupos.filter((x) => x.ativos == null)) {
        checar(); ui(`Competências: “${g.nome}” (nova tela)…`);
        const vals = (grupos.find(([n]) => n === g.nome) || [])[1] || [];
        const r = await pesquisaNovaTela(url, (d) => { limparFiltrosRG(d); if (ativas.length) preencher(d, 'selStatusProcesso[]', ativas); preencher(d, 'selCompetencia[]', vals); });
        const n = registrosDe(r);
        if (n != null) Object.assign(g, { ativos: n, modo: 'nova tela', motivoMesmaTela: g.motivo, motivo: null });
        else Object.assign(g, { motivoMesmaTela: g.motivo, motivo: r.motivo || 'sem resposta', tentativas: r.tentativas, falha: falhaDiag(r) });
      }
      if (!out.filtroIgnorado && out.totalAtivos > 20 && out.grupos.filter((g) => g.ativos != null && g.ativos >= out.totalAtivos).length > 1) {
        out.filtroIgnorado = true; out.motivo = 'mais de uma competência devolveu todos os processos ativos (o filtro “Competência” não foi aplicado pela tela); as quantidades não são confiáveis';
      }
      out.ok = out.grupos.some((g) => g.ativos != null) && !out.filtroIgnorado;
      if (!out.ok && !out.motivo) out.motivo = 'nenhuma pesquisa por competência devolveu a quantidade de processos';
      await guardar(null);
      const faltam = out.grupos.filter((g) => g.ativos == null).length;
      ui(out.ok ? `Competências lidas: ${out.grupos.length - faltam} de ${out.grupos.length}. Escolha no painel quais extrair.` : 'Competências sem quantidade: ' + (out.motivo || 'sem resposta')); setTimeout(() => ui(''), 8000);
      return { ok: out.ok, motivo: out.motivo || null, unidade: out.unidade };
    } catch (e) {
      const motivo = parar ? 'interrompida pelo usuário' : e.message;
      try { await guardar(motivo); } catch (_) { /* sem efeito */ }
      ui(parar ? 'Leitura das competências interrompida.' : 'Erro ao ler as competências: ' + e.message);
      return { ok: false, motivo };
    } finally {
      ocupado = false; btn.disabled = false; btnParar.hidden = true; ctlAbort = null;
    }
  }

  // v0.33: distribuições por mês pelo Relatório da Movimentação (tabela-resumo por tipo de evento), últimos 12 meses.
  // Conta os eventos "Distribuído…" e "Redistribuído…" da Unidade; inclui processos que já foram baixados. Sem competência.
  async function distribuicaoPorEventos(orgao) {
    const hoje = new Date(), out = { ok: false, fonte: 'Relatório da Movimentação por Dia/Período', meses: [], descricoes: {} };
    for (let k = MESES_DIST - 1; k >= 0; k--) {
      const m = new Date(hoje.getFullYear(), hoje.getMonth() - k, 1), f = k === 0 ? hoje : new Date(m.getFullYear(), m.getMonth() + 1, 0);
      const mes = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
      ui(`Distribuições do mês ${mes.slice(5)}/${mes.slice(0, 4)} (Relatório da Movimentação)…`);
      try {
        const r = await processosMovimentados(m, f, orgao, { __marcar: ['optUsuarioExterno'] });
        if (!r.ok || !r.resumo) { out.meses.push({ mes, ok: false, motivo: r.motivo || 'sem tabela-resumo' }); continue; }
        let dist = 0, redist = 0;
        for (const [d0, q] of r.resumo.linhas) {
          const d = norm(d0).replace(/^\d{3,}\s*-\s*/, '');
          if (/^distribu[ií]d/i.test(d)) { dist += q; out.descricoes[d.slice(0, 80)] = (out.descricoes[d.slice(0, 80)] || 0) + q; }
          else if (/^redistribu[ií]d/i.test(d)) { redist += q; out.descricoes[d.slice(0, 80)] = (out.descricoes[d.slice(0, 80)] || 0) + q; }
        }
        out.meses.push({ mes, ok: true, distribuidos: dist, redistribuidos: redist });
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.meses.push({ mes, ok: false, motivo: e.message }); }
    }
    out.ok = out.meses.some((m) => m.ok);
    return out;
  }

  /* ---------- v0.56: Área de Trabalho de Minutas (minuta_area_trabalho) — mesmo método do painel de produtividade multiunidades ----------
     Só PESQUISA pelo formulário frmMinutaLista; nunca os formulários/botões de assinar, anexar, alterar ou lote.
     Conta minutas de SENTENÇA e de DESPACHO/DECISÃO assinadas (filtro do histórico “Assinar minuta”), por assinante efetivo,
     cada minuta uma vez, no mês da sua última assinatura no período. Ao final, a tela volta aos filtros originais. */
  const semAcentoAT = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const dataBRAT = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const mascararAT = (s) => String(s || '').replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC').replace(/\d{20}/g, 'NUMPROC');
  const TIPOS_DESP_DEC = ['despacho/decisao', 'decisao monocratica', 'despacho/decisao - mandado - gm', 'despacho/oficio'];
  const chaveTexto = (t) => semAcentoAT(norm(t)).replace(/\s*\/\s*/g, '/').replace(/\s*-\s*/g, ' - ');
  // categoria do tipo de documento: 'sentencas', 'despDec' ou null (fora da contagem: juiz leigo, admissibilidade, transcrição etc.)
  function categoriaTipo(txt) {
    const t = chaveTexto(txt);
    if (!t || /desmarcar|leigo|projeto/.test(t)) return null;
    if (/senten/.test(t)) return 'sentencas';
    if (TIPOS_DESP_DEC.includes(t)) return 'despDec';
    return null;
  }
  const STATUS_FORA = ['anulada', 'excluida', 'desanexada', 'rascunho', 'para assinar', 'para conferir', 'devolvida'];
  const statusBase = (s) => norm(s).replace(/\s*\([^)]*\)\s*$/, '') || '(sem status)';
  const statusConta = (s) => !STATUS_FORA.includes(chaveTexto(statusBase(s)));
  const RX_DICA_AT = /^(title|onmouseover|onmouseenter|data-original-title|data-bs-original-title|data-title|data-tooltip|data-content|aria-label|alt)$/i;
  const textoDicaAT = (v) => norm(entidades(entidades(v)).replace(/<[^>]*>/g, ' ').replace(/^\s*(return\s+)?[\w.]+\(\s*['"]?/, '').replace(/['"]?\s*(,[^)]*)?\)\s*;?\s*$/, '').replace(/['"]/g, ' '));
  const escRxAT = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // assinantes da célula: um por linha (código do usuário) e, às vezes, o nome numa dica
  // v1.25: a célula “Assinante efetivo” pode trazer mais de um assinante na MESMA linha de texto (coletor 76: a minuta do juiz
  // leigo homologada aparecia só com o magistrado, embora a tela mostre os dois nomes). Ordem de leitura:
  //  1) um elemento por assinante (com dica/tooltip, ou elementos-folha com texto) → cada elemento é um assinante;
  //  2) linhas (quebra, “;” ou “,”) → cada linha é um assinante;
  //  3) numa mesma linha, dois ou mais códigos de usuário (letras + dígitos) → corta antes de cada código.
  // A dica (tooltip) da célula inteira só dá o nome quando há um único assinante e uma única dica.
  const RX_COD_USR = /\b[A-Za-z]{1,8}\d{3,}[A-Za-z]{0,4}\b/g;
  function assinantesDaCelula(td) {
    const dicas = [];
    for (const el of [td, ...td.querySelectorAll('*')]) for (const a of el.attributes) if (RX_DICA_AT.test(a.name) && norm(a.value)) dicas.push({ el, txt: textoDicaAT(a.value) });
    const limpa = (nome, cod) => { const n = norm(String(nome || '').replace(new RegExp('(^|\\s)' + escRxAT(cod) + '(\\s*-\\s*|\\s|$)'), ' ').replace(/^\s*-\s*/, '').replace(/\s*-\s*$/, ''));
      return n && n.length > 3 && !/^(assinante|usu[aá]rio)/i.test(n) ? n.slice(0, 120) : ''; };
    const codDe = (t) => { const m = t.match(RX_COD_USR); return m && m.length === 1 ? m[0] : null; };
    // 1) um elemento por assinante
    // só elementos cujo texto traz um código de usuário (evita tomar ícones ou o nome separado do código por outro assinante)
    const comDica = dicas.filter((d) => d.el !== td && codDe(norm(d.el.textContent)) && !dicas.some((o) => o !== d && o.el !== d.el && d.el.contains(o.el) && codDe(norm(o.el.textContent))));
    const folhas = [...td.querySelectorAll('*')].filter((e) => !e.children.length && !/^(BR|I|SVG|IMG)$/.test(e.tagName) && codDe(norm(e.textContent)));
    const porEl = comDica.length >= 2 ? comDica.map((d) => ({ t: norm(d.el.textContent), dica: d.txt })) : folhas.length >= 2 ? folhas.map((e) => ({ t: norm(e.textContent), dica: (dicas.find((d) => d.el === e || d.el.contains(e)) || {}).txt || '' })) : null;
    if (porEl && new Set(porEl.map((x) => x.t)).size >= 2) {
      const vistos = new Set();
      return porEl.filter((x) => !vistos.has(x.t) && vistos.add(x.t)).map((x) => { const c = codDe(x.t) || x.t; return { cod: c, nome: limpa(x.dica && x.dica !== x.t ? x.dica : x.t.replace(c, ''), c) }; });
    }
    // 2) linhas; 3) vários códigos na mesma linha
    const k = td.cloneNode(true); k.querySelectorAll('i, svg, img, [class*="icon"]').forEach((e) => e.remove());
    k.querySelectorAll('*').forEach((e) => e.after(' ')); k.querySelectorAll('br, div, li, p').forEach((e) => e.before('\n'));
    const linhas = [...new Set(k.textContent.split(/\n|;|,/).map(norm).filter((x) => x && x.length > 1))];
    const pecas = linhas.flatMap((x) => { const m = x.match(RX_COD_USR); return m && m.length >= 2 ? x.split(/(?=\b[A-Za-z]{1,8}\d{3,}[A-Za-z]{0,4}\b)/).map(norm).filter(Boolean).map((t) => ({ t, cortada: true })) : [{ t: x, cortada: false }]; });
    const uma = pecas.length === 1 && dicas.length === 1;
    return pecas.map(({ t, cortada }) => {
      if (cortada) { const c = codDe(t) || t; const d = dicas.find((x) => norm(x.el.textContent) === c || norm(x.el.textContent) === t); return { cod: c, nome: limpa(d ? d.txt : t.replace(c, ''), c) }; }
      const c = codDe(t), cod = c || t;   // “CÓDIGO - NOME” numa linha: o código identifica, o resto é o nome
      const d = dicas.find((x) => (norm(x.el.textContent) === t || norm(x.el.textContent) === cod) && x.txt && x.txt !== t) || (uma ? dicas[0] : null);
      return { cod, nome: d ? limpa(d.txt, cod) : c && t !== c ? limpa(t, c) : '' };
    });
  }
  // v1.26: texto bruto das dicas (tooltips) da célula, com as quebras de linha preservadas — a célula pode mostrar um só código e
  // trazer na dica os nomes de todos os assinantes efetivos (coletor 78: 235 minutas do juiz leigo com um código e uma dica)
  function dicaBrutaCelula(td) {
    if (!td) return '';
    const vs = [];
    for (const el of [td, ...td.querySelectorAll('*')]) for (const a of el.attributes) if (RX_DICA_AT.test(a.name) && norm(a.value))
      vs.push(entidades(entidades(a.value)).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').trim());
    return [...new Set(vs)].join('\n').slice(0, 500);
  }
  // v1.25: estrutura da célula para o diagnóstico (sem nomes): elementos com dica, elementos-folha, linhas, códigos
  function estruturaCelula(td) {
    if (!td) return null;
    const dicas = [...td.querySelectorAll('*'), td].filter((el) => [...el.attributes].some((a) => RX_DICA_AT.test(a.name) && norm(a.value))).length;
    const folhas = [...td.querySelectorAll('*')].filter((e) => !e.children.length && norm(e.textContent).length > 2).length;
    const k = td.cloneNode(true); k.querySelectorAll('*').forEach((e) => e.after(' ')); k.querySelectorAll('br, div, li, p').forEach((e) => e.before('\n'));
    const linhas = k.textContent.split(/\n/).map(norm).filter(Boolean).length, cods = (norm(k.textContent).match(RX_COD_USR) || []).length;
    const tags = [...new Set([...td.querySelectorAll('*')].map((e) => e.tagName.toLowerCase()))].slice(0, 6).join(',');
    return `dicas ${dicas} · folhas ${folhas} · linhas ${linhas} · códigos ${cods} · vírgula ${/,/.test(td.textContent) ? 'sim' : 'não'} · tags ${tags || '-'}`;
  }
  const opcoesDeAT = (sel) => { const vistos = new Set(); return sel ? [...sel.options].filter((o) => o.value && !/desmarcar|^selecione/i.test(o.text) && !vistos.has(o.value) && vistos.add(o.value)) : []; };
  const dataIsoAT = (t) => { const m = String(t || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  // tabela de minutas do resultado: cada linha = uma minuta
  function tabelaDeMinutas(doc) {
    let melhor = null;
    for (const t of doc.querySelectorAll('table')) {
      const trs = [...t.rows]; if (trs.length < 2) continue;
      const hi = trs.findIndex((r) => r.querySelector('th'));
      if (hi < 0) continue;
      const cab = [...trs[hi].cells].map((c) => norm(c.textContent));
      const iS = cab.findIndex((h) => /^status$/i.test(h) || /^status\b/i.test(h));
      const iA = cab.findIndex((h) => /assinante.*efetivo|efetivo/i.test(h));
      const iC = cab.findIndex((h) => /^c[oó]digo$/i.test(h));
      const iDC = cab.findIndex((h) => /data\s+cria/i.test(h)), iDS = cab.findIndex((h) => /data\s+do\s+status/i.test(h));
      const iP = cab.findIndex((h) => /^(nro\.?|n[uú]mero|n[ºo°]\.?)?\s*(do\s+)?processo$/i.test(h));
      const iSP = cab.findIndex((h) => /situa[cç][aã]o\s+(do\s+)?processo/i.test(h)), iDias = cab.findIndex((h) => /dias\b.*situa/i.test(h));
      const iAI = cab.findIndex((h) => /assinante\s+indicado/i.test(h));
      const iJP = cab.findIndex((h) => /ju[ií]zo\s+(do\s+)?processo/i.test(h));
      const iT = cab.findIndex((h) => /^tipo(\s+(de\s+)?documento)?$/i.test(h));
      let iCr = cab.findIndex((h) => /criador/i.test(h));   // v1.24: usuário criador (no juiz leigo, quem elabora o parecer)
      if (iCr < 0) iCr = cab.findIndex((h) => /^usu[aá]rio$/i.test(h));   // v1.28: no TJPR a coluna do criador da minuta se chama “Usuário”
      if (iS < 0 && iA < 0) continue;
      const linhas = [], nomes = {}, puladas = [];
      for (const r of trs.slice(hi + 1)) {
        const cs = [...r.cells]; if (!norm(r.textContent)) continue;
        if (cs.length < cab.length - 1) { puladas.push(cs.length); continue; }
        const cel = (i) => (i >= 0 && cs[i] ? cs[i] : null);
        const ass = cel(iA) ? assinantesDaCelula(cel(iA)) : [];
        for (const a of ass) if (a.nome) nomes[a.cod] = a.nome;
        const crs = cel(iCr) ? assinantesDaCelula(cel(iCr)) : [];   // v1.28: nome do criador pela dica da célula, quando houver
        for (const a of crs) if (a.nome && !nomes[a.cod]) nomes[a.cod] = a.nome;
        const chk = r.querySelector('input[type=checkbox][value]');
        const chave = (iC >= 0 && cs[iC] && norm(cs[iC].textContent)) || ((chk && chk.value) ? chk.value + '|' + norm(r.textContent).slice(0, 200) : norm(r.textContent).slice(0, 300));
        const txt = (i) => (cel(i) ? norm(cel(i).textContent) : '');
        linhas.push({ status: txt(iS), assinantes: [...new Set(ass.map((a) => a.cod))], chave, _txt: norm(r.textContent), tipo: txt(iT),
          dc: dataIsoAT(txt(iDC)), ds: dataIsoAT(txt(iDS)), jp: iJP >= 0 ? txt(iJP) : null, proc: ((txt(iP) || norm(r.textContent)).match(RX_CNJ) || [''])[0],
          sitProc: txt(iSP), dias: txt(iDias), ind: cel(iAI) ? [...new Set(assinantesDaCelula(cel(iAI)).map((a) => a.cod))] : [],
          criador: [...new Set(crs.map((a) => a.cod))],
          formaCr: iCr < 0 ? '(sem coluna)' : cel(iCr) ? (norm(cel(iCr).textContent).replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d/g, '9').slice(0, 40) || '(vazia)') : '(sem célula)', formaInd: cel(iAI) ? (norm(cel(iAI).textContent).replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d/g, '9').slice(0, 40) || '(vazia)') : null,
          formaAss: cel(iA) ? norm(cel(iA).textContent).replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d/g, '9').slice(0, 60) : null, partesAss: ass.length, estrAss: estruturaCelula(cel(iA)), dicaAss: cel(iA) ? dicaBrutaCelula(cel(iA)) : '' });
      }
      if (!melhor || linhas.length > melhor.linhas.length) melhor = { cab, iS, iA, iP, iDias, linhas, nomes, puladas };
    }
    return melhor;
  }
  const p2AT = (n) => String(n).padStart(2, '0');
  // “Data da ação”: no TJPR “dd/mm/aaaa” foi recusado (“Data inválida”); tenta com hora e memoriza o formato aceito
  const FORMATOS_DATA_HIST = [
    { nome: 'dd/mm/aaaa hh:mm', ini: (d) => `${dataBRAT(d)} ${p2AT(d.getHours())}:${p2AT(d.getMinutes())}`, fim: (d) => `${dataBRAT(d)} ${p2AT(d.getHours())}:${p2AT(d.getMinutes())}` },
    { nome: 'dd/mm/aaaa hh:mm:ss', ini: (d) => `${dataBRAT(d)} ${p2AT(d.getHours())}:${p2AT(d.getMinutes())}:00`, fim: (d) => `${dataBRAT(d)} ${p2AT(d.getHours())}:${p2AT(d.getMinutes())}:59` },
    { nome: 'dd/mm/aaaa', ini: (d) => dataBRAT(d), fim: (d) => dataBRAT(d) }
  ];
  const inicioDiaAT = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0);
  const fimDiaAT = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59);
  function mesesDoPeriodoAT(ini, fim) {
    const out = [];
    for (let d = new Date(ini.getFullYear(), ini.getMonth(), 1); d <= fim; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const ult = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      out.push({ mes: `${d.getFullYear()}-${p2AT(d.getMonth() + 1)}`, ini: d < ini ? ini : d, fim: ult > fim ? fim : ult });
    }
    return out;
  }
  // trava: a pesquisa só vai para a própria Área de Trabalho e nunca leva sub-ação diferente de “listar”
  async function enviarAT(M, ajustes) {
    const destino = new URL(M.form.getAttribute('action') || M.base, M.base).href;
    if (!/acao=minuta_area_trabalho(&|$)/.test(destino) || /controlador_ajax/i.test(destino)) throw new Error('Área de Trabalho: endereço de envio inesperado; pesquisa não enviada (trava de segurança)');
    const corpo = camposDoForm(M.form, ajustes), sub = corpo.get('hdnSubAcao');
    if (sub && sub !== 'listar') throw new Error('Área de Trabalho: sub-ação bloqueada pela trava de segurança');
    return enviar(M.form, M.base, ajustes);
  }
  function juntarRepetida(ja, l) { ja.assinantes = [...ja.assinantes, ...l.assinantes.filter((x) => !ja.assinantes.includes(x))]; }
  // monta e envia a pesquisa para um intervalo de assinatura e um grupo de tipos; lê todas as páginas
  async function pesquisarMinutas(M, ini, fim, tipos, paginaUnica = false, opc = {}) {
    const definir = Object.assign({}, PAG0, { selRecursoHistoricoMinuta: M.optAssinar.value, txtDataInicial: '', txtDataFinal: '', txtPessoaExecucaoHistoricoMinuta: '', hdnIdPessoaExecucaoHistoricoMinuta: '' });
    if (M.form.querySelector('[name="rdoMinutaBloqueio"][value="listar_tambem_minutas_bloqueadas"]')) definir.rdoMinutaBloqueio = 'listar_tambem_minutas_bloqueadas';
    if (M.pag500) definir.selTipoPaginacao = opc.menor && M.pagMenor ? M.pagMenor : M.pag500;
    if (M.juizoTodos != null) definir.selJuizo = M.juizoTodos;
    if (M.selSitProc) definir[M.selSitProc] = '';
    const multi = { 'selTipoDocumento[]': tipos.map((o) => o.value), 'selStatusMinuta[]': (opc.status || M.status).map((o) => o.value) };
    // v1.23: também “Assinante indicado” e “Situação do processo” (só colunas de exibição; usadas nos documentos do juiz leigo)
    const marcar = ['chkAssinanteEfetivo', 'chkStatus', 'chkDataStatus', 'chkDataCriacao', 'chkJuizoProcesso', 'chkTipoDocumento', 'chkAssinanteIndicado', 'chkStatusProcesso', ...(M.chkCriador || [])].filter((n) => M.form.querySelector(`[name="${n}"]`));
    const out = { total: null, lidas: 0, linhas: [], paginas: 0, nomes: {}, linhasNaTela: 0, puladas: [], repetidasNaPagina: 0 };
    const porChave = new Map();
    const ler = (doc) => { const t = tabelaDeMinutas(doc); if (!t) return null; Object.assign(out.nomes, t.nomes); out.linhasNaTela += t.linhas.length + t.puladas.length; out.puladas.push(...t.puladas); let n = 0;
      for (const l of t.linhas) { const ja = porChave.get(l.chave); if (!ja) { l.r = 1; porChave.set(l.chave, l); out.linhas.push(l); n++; } else { out.repetidasNaPagina++; ja.r = (ja.r || 1) + 1; juntarRepetida(ja, l); } }
      return { t, n }; };
    let r = null;
    out.formatosTentados = [];
    for (const f of M.fmtData ? [M.fmtData] : FORMATOS_DATA_HIST) {
      definir.txtDataInicialExecucaoHistoricoMinuta = f.ini(ini); definir.txtDataFinalExecucaoHistoricoMinuta = f.fim(fim);
      checar(); await sleep(PAUSA_MS);
      r = await enviarAT(M, { definir, multi, marcar });
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      const recusou = /data inv[aá]lida/i.test(textoSemScript(r.doc));
      out.formatosTentados.push({ formato: f.nome, recusado: recusou });
      if (!recusou) { M.fmtData = f; break; }
    }
    out.formatoData = M.fmtData ? M.fmtData.nome : null;
    if (!M.fmtData) return { ...out, ok: false, tentativa: respostaDiag(r), motivo: 'a Área de Trabalho recusou a data da ação em todos os formatos tentados (“Data inválida”)' };
    const p1 = ler(r.doc);
    out.tentativa = respostaDiag(r);
    if (!p1) {
      if (RX_VAZIO.test(textoSemScript(r.doc)) || /nenhuma minuta/i.test(textoSemScript(r.doc)) || totalDaTela(r.doc) === 0) return { ...out, ok: true, total: 0, vazio: true };
      return { ...out, ok: false, motivo: 'a Área de Trabalho não devolveu a tabela de minutas (colunas Status/Assinante efetivo)' };
    }
    out.cab = p1.t.cab;
    out.total = totalDaTela(r.doc); out.paginas = 1;
    if (!paginaUnica) {
      const pag = r.doc.querySelector('select[name="selInfraPaginacaoSuperior"]') || r.doc.querySelector('select[name^="selInfraPaginacao"]');
      const vals = pag && pag.options.length > 1 ? [...pag.options].map((o) => o.value) : [];
      for (let i = 1; i < vals.length && (out.total == null || out.linhas.length < out.total); i++) {
        checar(); await sleep(PAUSA_MS);
        const rr = await enviarAT(M, { multi, marcar, definir: Object.assign({}, definir, { hdnInfraPaginaAtual: vals[i], selInfraPaginacaoSuperior: vals[i], selInfraPaginacaoInferior: vals[i] }) });
        if (sessaoExpirada(rr)) throw new Error('sessão expirada');
        const pi = ler(rr.doc);
        if (!pi || !pi.n) { out.paginaFalhou = i + 1; break; }
        out.paginas++;
      }
    }
    out.lidas = out.linhas.length;
    return { ...out, ok: true };
  }
  // divide o intervalo ao meio SÓ quando a página veio cheia; se não veio cheia e faltam minutas, registra a diferença
  async function pesquisarIntervalo(M, ini, fim, tipos, nivel = 0, orc = { n: 48 }) {
    orc.n--;
    const q = await pesquisarMinutas(M, ini, fim, tipos);
    q.duplicadas = q.repetidasNaPagina || 0;
    if (!q.ok || q.total == null || q.lidas + q.duplicadas >= q.total) return { ...q, subintervalos: 1 };
    const cheia = M.tamPagina ? q.linhasNaTela >= M.tamPagina : q.lidas >= 500;
    if (!cheia) return { ...q, subintervalos: 1, motivo: `a tela informou ${q.total} minuta(s) e mostrou ${q.linhasNaTela} linha(s); não é limite de página` };
    const minutos = Math.floor((fim - ini) / 60000);
    if (nivel >= 10 || minutos < 2 || orc.n <= 0) return { ...q, subintervalos: 1, motivo: `a tela informou ${q.total} minuta(s) e entregou ${q.lidas}; o intervalo não pôde ser dividido mais` };
    const meio = new Date(ini.getTime() + Math.floor(minutos / 2) * 60000);
    ui(`Área de Trabalho: dividindo ${dataBRAT(ini)} a ${dataBRAT(fim)} (${q.total} minutas)`);
    const a = await pesquisarIntervalo(M, ini, meio, tipos, nivel + 1, orc);
    const b = await pesquisarIntervalo(M, new Date(meio.getTime() + 60000), fim, tipos, nivel + 1, orc);
    const porChave = new Map(), linhas = [];
    let repetidas = 0;
    for (const l of [...(a.linhas || []), ...(b.linhas || [])]) { const ja = porChave.get(l.chave); if (ja) { repetidas++; juntarRepetida(ja, l); continue; } porChave.set(l.chave, l); linhas.push(l); }
    const soma = (a.total ?? 0) + (b.total ?? 0);
    return { ...q, ok: a.ok && b.ok, linhas, lidas: linhas.length, total: q.total, somaSubintervalos: soma, duplicadas: (a.duplicadas || 0) + (b.duplicadas || 0) + repetidas,
      subintervalos: (a.subintervalos || 1) + (b.subintervalos || 1), nomes: Object.assign({}, q.nomes, a.nomes, b.nomes), motivo: a.motivo || b.motivo || (soma !== q.total ? `soma das partes (${soma}) ≠ total do intervalo (${q.total})` : null) };
  }
  const RX_SIT_CONCLUSO = /^(conclusao|movimento ?- ?aguarda (despacho|sentenca))$/;
  // Indicador A: processos HOJE nas situações de conclusão com minuta de sentença/despacho/decisão (qualquer status), com o
  // “Nº dias na situação” da tela. Por magistrado: assinante indicado das minutas ainda não assinadas (ou de todas, se não houver).
  async function conclusosComMinuta(M, tipos) {
    const out = { ok: false, em: new Date().toISOString() };
    if (!M.selSitProc || !M.optConclusao) return { ...out, motivo: 'a Área de Trabalho não tem o filtro “Situação” com a opção CONCLUSÃO' };
    const marcarA = ['chkStatus', 'chkStatusProcesso', 'chkDiasProcessoSituacao', 'chkAssinanteIndicado', 'chkTipoDocumento'].filter((n) => M.form.querySelector(`[name="${n}"]`));
    if (!marcarA.includes('chkDiasProcessoSituacao')) return { ...out, motivo: 'a Área de Trabalho não tem a coluna “Nº dias na situação”' };
    const multi = { 'selTipoDocumento[]': tipos.map((o) => o.value), 'selStatusMinuta[]': M.status.map((o) => o.value) };
    const definirBase = Object.assign({}, PAG0, { selRecursoHistoricoMinuta: '', txtDataInicialExecucaoHistoricoMinuta: '', txtDataFinalExecucaoHistoricoMinuta: '', txtPessoaExecucaoHistoricoMinuta: '', hdnIdPessoaExecucaoHistoricoMinuta: '' });
    if (M.form.querySelector('[name="rdoMinutaBloqueio"][value="listar_tambem_minutas_bloqueadas"]')) definirBase.rdoMinutaBloqueio = 'listar_tambem_minutas_bloqueadas';
    if (M.pag500) definirBase.selTipoPaginacao = M.pag500;
    if (M.juizoTodos != null) definirBase.selJuizo = M.juizoTodos;
    const procs = new Map(); let linhasTela = 0, repetidas = 0, consultas = 0, incompleto = false, diasRuins = 0;
    const pesquisar = async (dIni, dFim, nivel) => {
      consultas++;
      ui('Área de Trabalho: processos conclusos com minuta…');
      checar(); await sleep(PAUSA_MS);
      const r = await enviarAT(M, { definir: Object.assign({}, definirBase, { txtDataInicial: dIni ? dataBRAT(dIni) : '', txtDataFinal: dFim ? dataBRAT(dFim) : '' }), multi, marcar: marcarA });
      if (sessaoExpirada(r)) throw new Error('sessão expirada');
      const t = tabelaDeMinutas(r.doc);
      if (!t) { if (RX_VAZIO.test(textoSemScript(r.doc)) || /nenhuma minuta/i.test(textoSemScript(r.doc)) || totalDaTela(r.doc) === 0) return { ok: true, total: 0 }; return { ok: false, resposta: respostaDiag(r) }; }
      if (out.colunas == null) out.colunas = t.cab.map(mascararAT);
      if (t.iP < 0 || t.iDias < 0) return { ok: false, motivo: 'a tabela não trouxe as colunas de processo e de dias na situação' };
      const total = totalDaTela(r.doc), cheia = M.tamPagina ? t.linhas.length + t.puladas.length >= M.tamPagina : false;
      if (total != null && t.linhas.length < total && cheia && dIni && dFim && nivel < 14 && consultas < 80 && dFim - dIni >= 864e5) {
        const meio = new Date(dIni.getTime() + Math.floor((dFim - dIni) / 864e5 / 2) * 864e5);
        const a = await pesquisar(dIni, meio, nivel + 1), b = await pesquisar(new Date(meio.getTime() + 864e5), dFim, nivel + 1);
        return { ok: a.ok && b.ok, total: (a.total || 0) + (b.total || 0) };
      }
      if (total != null && t.linhas.length < total && cheia && !dIni) return { cheia: true };
      const vistas = new Set();
      for (const l of t.linhas) {
        linhasTela++;
        if (vistas.has(l.chave)) { repetidas++; continue; } vistas.add(l.chave);
        const dn = /^\d+$/.test(String(l.dias).trim()) ? Number(l.dias) : Number((String(l.dias).match(/^(\d+)\s*dias?$/i) || [])[1]);
        if (!Number.isFinite(dn)) { diasRuins++; continue; }
        if (!l.proc) continue;
        const p = procs.get(l.proc) || { p: l.proc, dias: dn, indPend: [], indTodos: [], sit: norm(l.sitProc) || '(sem situação)', minutas: 0, pendentes: 0 };
        p.dias = Math.max(p.dias, dn); p.minutas++;
        const pend = !statusConta(l.status) || chaveTexto(statusBase(l.status)) === 'para assinar';
        if (pend) p.pendentes++;
        for (const x of l.ind || []) { if (!p.indTodos.includes(x)) p.indTodos.push(x); if (pend && !p.indPend.includes(x)) p.indPend.push(x); }
        procs.set(l.proc, p);
      }
      if (total != null && t.linhas.length + t.puladas.length < total) incompleto = true;
      return { ok: true, total };
    };
    let falha = null;
    for (const opt of (M.optsConclusos.length ? M.optsConclusos : [M.optConclusao])) {
      definirBase[M.selSitProc] = opt.value;
      const antes = new Map(procs);
      let r = await pesquisar(null, null, 0);
      if (r.cheia) { procs.clear(); for (const [k, v] of antes) procs.set(k, v); const hoje = new Date(); r = await pesquisar(new Date(2020, 0, 1), new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()), 0); }
      if (!r.ok) { falha = r; break; }
    }
    if (falha) return { ...out, motivo: falha.motivo || 'a pesquisa pela situação CONCLUSÃO não devolveu a tabela', resposta: falha.resposta || null };
    // lista por processo (número só neste navegador; o diagnóstico leva só as contagens)
    return { ...out, ok: !incompleto && !diasRuins, motivo: incompleto ? 'a tela informou mais linhas do que mostrou' : diasRuins ? `${diasRuins} linha(s) sem número de dias reconhecível` : null,
      processos: [...procs.values()], conferencia: { linhasTela, repetidas, consultas, linhasSemDias: diasRuins } };
  }
  async function minutasAreaTrabalho(ini, fim) {
    const url = linkDe('minuta_area_trabalho');
    if (!url) return { ok: false, motivo: 'a Área de Trabalho de Minutas não aparece no menu deste perfil nesta Unidade' };
    checar(); await sleep(PAUSA_MS);
    const r0 = await baixar(url);
    if (sessaoExpirada(r0)) throw new Error('sessão expirada');
    const form = r0.doc.getElementById('frmMinutaLista') || r0.doc.querySelector('form[action*="minuta_area_trabalho"]');
    if (!form) return { ok: false, motivo: 'Área de Trabalho sem o formulário de pesquisa esperado (frmMinutaLista)', resposta: respostaDiag(r0) };
    const selTipo = form.querySelector('select[name="selTipoDocumento[]"]'), selSt = form.querySelector('select[name="selStatusMinuta[]"]'), selHist = form.querySelector('select[name="selRecursoHistoricoMinuta"]');
    const tiposTodos = opcoesDeAT(selTipo);
    const M = { form, base: r0.url || url, status: opcoesDeAT(selSt) };
    // v1.24: caixa de exibição da coluna “Usuário criador” (só exibição), achada pelo nome ou pelo rótulo
    const rotCaixa = (c) => norm(((c.id && r0.doc.querySelector(`label[for="${CSS.escape(c.id)}"]`)) || c.closest('label') || c.parentElement || {}).textContent || '');
    M.chkCriador = [...new Set([...form.querySelectorAll('input[type=checkbox][name]')].filter((c) => /criador/i.test(c.name) || /criador/i.test(rotCaixa(c))).map((c) => c.name))].filter((n) => /^chk/i.test(n)).slice(0, 2);
    // v1.28: no TJPR a coluna do criador se chama “Usuário” (caixa de exibição pelo nome ou pelo rótulo)
    if (!M.chkCriador.length) M.chkCriador = [...new Set([...form.querySelectorAll('input[type=checkbox][name]')].filter((c) => /^chkUsuario$/i.test(c.name) || /^usu[aá]rio$/i.test(rotCaixa(c))).map((c) => c.name))].filter((n) => /^chk/i.test(n)).slice(0, 1);
    M.optAssinar = selHist ? [...selHist.options].find((o) => /^assinar minuta$/i.test(norm(o.text))) : null;
    const pTam = form.querySelector('select[name="selTipoPaginacao"]'), numO = (o) => Number((o.text.match(/\d+/) || [0])[0]);
    const oMaior = pTam ? [...pTam.options].sort((a, b) => numO(b) - numO(a))[0] : null, oMenor = pTam ? [...pTam.options].sort((a, b) => numO(a) - numO(b))[0] : null;
    M.pag500 = oMaior ? oMaior.value : null; M.tamPagina = oMaior ? numO(oMaior) || null : null; M.pagMenor = oMenor ? oMenor.value : null;
    const selSP = form.querySelector('select[name="selStatusProcesso"]') || form.querySelector('select[name="selStatusProcesso[]"]');
    M.selSitProc = selSP ? selSP.name : null; M.optConclusao = selSP ? [...selSP.options].find((o) => chaveTexto(o.text) === 'conclusao') : null;
    M.optsConclusos = selSP ? [...selSP.options].filter((o) => RX_SIT_CONCLUSO.test(chaveTexto(o.text))) : [];
    const selJ = form.querySelector('select[name="selJuizo"]');
    M.juizoTodos = selJ && [...selJ.options].some((o) => o.value === '') ? '' : null;
    const grupos = { sentencas: tiposTodos.filter((o) => categoriaTipo(o.text) === 'sentencas'), despDec: tiposTodos.filter((o) => categoriaTipo(o.text) === 'despDec') };
    // v1.00: “Expedição de alvará de levantamento” é movimento do grupo Magistrado da TPU (Despacho, 12548). As minutas desse tipo
    // são lidas à parte; o painel só as conta como despacho quando o assinante efetivo é magistrado.
    const alvLev = tiposTodos.filter((o) => /^alvara (judicial )?de levantamento/.test(chaveTexto(o.text)));
    if (alvLev.length) grupos.alvaraLev = alvLev;
    // v1.20: documentos próprios do juiz leigo (ex.: “DESPACHO/DECISÃO - JUIZ LEIGO”, “EMBARGOS DECLARAÇÃO - JUIZ LEIGO”): lidos à parte,
    // fora da produtividade, só para conferir se foram assinados também por magistrado
    const tLeigo = tiposTodos.filter((o) => /leigo/.test(chaveTexto(o.text)));   // v1.22: só tipos com “leigo” no nome (“PROJETO DE SÚMULA” não é do juiz leigo) · v1.23: todos os modelos do Manual do Juiz Leigo (PARECER DO JUIZ LEIGO, DESPACHO/DECISÃO - JUIZ LEIGO, EMBARGOS DECLARAÇÃO - JUIZ LEIGO)
    if (tLeigo.length) grupos.leigo = tLeigo;
    const out = { ok: false, em: new Date().toISOString(), paginacao: oMaior ? norm(oMaior.text) : null,
      tipos: { sentencas: grupos.sentencas.map((o) => norm(o.text)), despDec: grupos.despDec.map((o) => norm(o.text)), alvaraLev: (grupos.alvaraLev || []).map((o) => norm(o.text)), leigo: (grupos.leigo || []).map((o) => norm(o.text)) },
      tiposNaoContados: tiposTodos.filter((o) => !categoriaTipo(o.text) && /despach|decis|senten|embarg|julg/i.test(semAcentoAT(o.text))).map((o) => norm(o.text)),
      status: M.status.map((o) => norm(o.text)), statusFora: STATUS_FORA, meses: [], periodo: {}, nomesDica: {}, colunaCriador: M.chkCriador };
    if (!M.optAssinar) return { ...out, motivo: 'o filtro “Histórico da minuta” não tem a ação “Assinar minuta”' };
    if (!grupos.sentencas.length && !grupos.despDec.length) return { ...out, motivo: 'nenhum tipo de documento de sentença ou despacho/decisão encontrado no filtro' };
    const meses = mesesDoPeriodoAT(ini, fim);
    // registro (só neste navegador): código da minuta → categoria, tipo, status, assinantes, meses com “Assinar minuta”, datas, juízo e processo
    const reg = {};
    let n = 0;
    try {
      for (const m of meses) {
        const item = { mes: m.mes, ok: true, cat: {} };
        for (const [cat, tipos] of Object.entries(grupos)) {
          if (!tipos.length) continue;
          n++; ui(`Produtividade: Área de Trabalho, minutas assinadas ${m.mes}`); progresso({ fase: 'areaTrabalho', n, total: meses.length * Object.keys(grupos).length });
          const q = await pesquisarIntervalo(M, inicioDiaAT(m.ini), fimDiaAT(m.fim), tipos);
          const st = { ok: q.ok, total: q.total, lidas: q.lidas, duplicadas: q.duplicadas || 0, paginas: q.paginas, motivo: q.motivo || null, formatoData: q.formatoData || null, subintervalos: q.subintervalos || 1, porStatus: {} };
          if (!q.ok) { if (cat === 'leigo') { out.leigoFalhou = (out.leigoFalhou || 0) + 1; item.cat[cat] = st; continue; } item.ok = false; if (!out.respostaFalha) out.respostaFalha = q.tentativa; item.cat[cat] = st; continue; }
          if (q.cab) out.colunas = q.cab.map(mascararAT);
          Object.assign(out.nomesDica, q.nomes || {});
          for (const l of q.linhas) {
            const sb = statusBase(l.status);
            st.porStatus[sb] = (st.porStatus[sb] || 0) + 1;
            const e = reg[l.chave] || (reg[l.chave] = { c: cat, ms: [] });
            e.c = cat; e.s = sb; e.a = l.assinantes; e.r = l.r || 1; e.t = l.tipo || '';
            e.j = l.jp == null ? '' : /ju[ií]zo\s+auxiliar/i.test(l.jp) ? 'a' : 't';
            if (l.dc) e.dc = l.dc; if (l.ds) e.ds = l.ds; if (l.proc) e.p = l.proc;
            if (cat === 'leigo') { e.i = l.ind || []; if (l.sitProc) e.sp = l.sitProc; e.cr = l.criador || []; e.fa = l.formaAss; e.na = l.partesAss; e.ea = l.estrAss; e.dn = l.dicaAss || ''; e.fc = l.formaCr; e.fi = l.formaInd; }   // v1.27: forma (mascarada) das células do criador e do assinante indicado   // e.dn: só neste navegador   // v1.23: assinante indicado (o magistrado, até homologar) e situação do processo
            if (!e.ms.includes(m.mes)) e.ms.push(m.mes);
          }
          item.cat[cat] = st;
        }
        out.meses.push(item);
      }
      // conferência do período inteiro: total da tela × minutas do registro (contando as linhas repetidas)
      for (const [cat, tipos] of Object.entries(grupos)) {
        if (!tipos.length) continue;
        const q = await pesquisarMinutas(M, inicioDiaAT(ini), fimDiaAT(fim), tipos, true, { menor: true });
        const esperado = Object.values(reg).reduce((a, e) => a + (e.c === cat ? (e.r || 1) : 0), 0);
        out.periodo[cat] = { ok: q.ok, total: q.ok ? (q.total ?? (q.vazio ? 0 : null)) : null, esperado, minutasDistintas: Object.values(reg).filter((e) => e.c === cat).length };
      }
      try { out.conclusos = await conclusosComMinuta(M, [...grupos.sentencas, ...grupos.despDec]); }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; out.conclusos = { ok: false, motivo: e.message }; }
    } finally {
      // deixa a Área de Trabalho do usuário com os filtros originais da tela (reenvio da pesquisa original, sem ajustes)
      if (!parar) { try { await sleep(PAUSA_MS); await enviarAT(M, {}); out.filtrosRestaurados = true; } catch (_) { out.filtrosRestaurados = false; } }
    }
    out.registro = reg;
    out.ok = out.meses.every((m) => m.ok);
    if (!out.ok) out.motivo = 'alguma pesquisa da Área de Trabalho não devolveu a tabela';
    return out;
  }

  async function apurarProdutividade(iniTxt, fimTxt, pessoas = {}) {
    if (!contextoValido()) { ui(MSG_CONTEXTO); return { ok: false, motivo: MSG_CONTEXTO }; }
    if (ocupado) return { ok: false, motivo: 'há uma coleta em andamento nesta aba; aguarde e tente de novo' };
    const [ai, mi, di] = iniTxt.split('-').map(Number), [af, mf, df] = fimTxt.split('-').map(Number);
    const ini = new Date(ai, mi - 1, di), fim = new Date(af, mf - 1, df), fimDia = new Date(af, mf - 1, df, 23, 59, 59);
    ocupado = true; btn.disabled = true; 
    parar = false; ctlAbort = new AbortController(); btnParar.hidden = false; btnParar.disabled = false;
    const unidade = unidadeAtual();
    const res = { versao: 40, unidade, ini: iniTxt, fim: fimTxt, iniciadoEm: new Date().toISOString(), parcial: false, leitura: { lidos: 0, doCache: 0, semLink: 0, semTabela: 0, erros: 0 } };
    const { eventosCache = {} } = await chrome.storage.local.get('eventosCache');
    const cache = eventosCache[unidade] || {};
    const salvarCache = async () => { limitarCache(cache); eventosCache[unidade] = cache; await chrome.storage.local.set({ eventosCache }); };
    const salvar = async () => {
      res.em = new Date().toISOString();
      const { produtividade = {} } = await chrome.storage.local.get('produtividade');
      produtividade[unidade] = res;
      await chrome.storage.local.set({ produtividade });
    };
    try {
      ui('Produtividade: processos movimentados no período…'); progresso({ fase: 'lista', n: 1, total: 1 });
      const orgao = orgaoJulgador(document);
      let mov = await processosMovimentados(ini, fim, orgao);
      res.mov = { ...mov, processos: Object.keys(mov.processos || {}) };
      // v0.33: a própria tabela-resumo já traz, abaixo de cada evento, a contagem por usuário — fonte preferida para cada pessoa
      const pu = porUsuarioDaTabela(mov, pessoas);
      if (pu) Object.assign(res, pu);
      // v0.31: sem as linhas por usuário, a contagem por pessoa vem do mesmo relatório filtrado pelo usuário (identificado pelo campo do Relatório Geral)
      else if (mov.ok && mov.resumo && (pessoas.mags || []).length + (pessoas.leigos || []).length) {
        const urlRG = linkDe('relatorio_geral_listar');
        if (urlRG) {
          ui('Produtividade: identificando magistrados no Relatório Geral…');
          const r0 = await baixar(urlRG); if (sessaoExpirada(r0)) throw new Error('sessão expirada');
          const rRG = { ...r0, base: r0.url || urlRG };
          const nomes = [...(pessoas.mags || []).map((n) => ({ n, papel: 'magistrado' })), ...(pessoas.leigos || []).map((n) => ({ n, papel: 'leigo' }))];
          const ids = await idsUsuarios(rRG, nomes.map((x) => x.n));
          res.usuarios = { campo: ids.campo, consultas: ids.consultas, encontrados: ids.usuarios.length, procurados: nomes.length };
          res.porUsuario = [];
          for (const u of ids.usuarios) {
            checar();
            ui(`Produtividade: movimentação de ${u.nome.split(' ')[0]}…`);
            const m = await processosMovimentados(ini, fim, orgao, { hdnIdUsuario: u.id });
            res.porUsuario.push({ id: u.id, nome: u.nome, papel: (nomes.find((x) => x.n === u.nome) || {}).papel, tipo: u.tipo, ok: !!(m.ok && m.resumo), totalEventos: m.totalEventos || 0, linhas: m.resumo ? m.resumo.linhas : [],
              filtroAplicado: !!(m.resumo && m.totalEventos !== mov.totalEventos) });
          }
        }
      }
      // v1.24: eventos de usuários externos (o juiz leigo é usuário externo, Manual do Juiz Leigo): mesma tabela-resumo, só externos
      try {
        checar(); ui('Produtividade: eventos de usuários externos (juízes leigos)…');
        const mx = await processosMovimentados(ini, fim, orgao, { __soExternos: true });
        const px = mx.ok && mx.resumo ? porUsuarioDaTabela(mx, pessoas) : null;
        const ident = px ? px.porUsuario.filter((u) => u.papel) : [];
        res.externos = { ok: !!(mx.ok && mx.resumo), motivo: mx.motivo || (mx.ok && !mx.resumo ? 'a pesquisa não devolveu a tabela-resumo' : null), modo: mx.modo || null,
          totalEventos: mx.totalEventos || 0, tiposEvento: mx.resumo ? mx.resumo.linhas.length : 0, filtroIgnorado: !!(mx.ok && mx.resumo && mov.ok && mov.resumo && mx.totalEventos === mov.totalEventos),
          resumo: mx.resumo ? mx.resumo.linhas.slice().sort((a, b) => b[1] - a[1]).slice(0, 80) : [], porUsuario: ident, usuariosNaTabela: px ? px.usuarios.usuariosNaTabela : 0, semPapel: px ? px.porUsuario.length - ident.length : 0 };
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.externos = { ok: false, motivo: e.message }; }
      await salvar();
      // v0.52: lista de processos de cada despacho/decisão/sentença por usuário, para conferência no painel
      if (res.porUsuario && res.porUsuario.length) {
        try { res.listas = await listasDeProcessos(ini, fim, orgao, pedidosDeLista(res.porUsuario), { todasDatas: true }); }
        catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.listas = { ok: false, motivo: e.message, itens: [] }; }
        await salvar();
      }
      if (mov.ok) {
        const lista = Object.entries(mov.processos);
        let n = 0;
        for (const [p, href] of lista) {
          n++;
          const c = cache[p];
          // já lido depois do fim do período, com a versão atual do cache: os eventos do período já estão lá
          if (cacheValido(c) && new Date(c.lidoEm) > fimDia) { res.leitura.doCache++; continue; }
          if (!href) { res.leitura.semLink++; continue; }
          if (n % 10 === 0 || n === 1) { ui(`Produtividade: eventos ${n}/${lista.length}`); progresso({ fase: 'eventos', n, total: lista.length }); }
          await sleep(PAUSA_EVENTO_MS);
          try {
            const r = await baixar(href);
            if (sessaoExpirada(r)) throw new Error('sessão expirada');
            const pr = lerProcesso(r.doc);
            if (!pr.temTabela) { res.leitura.semTabela++; continue; }
            cache[p] = { lidoEm: new Date().toISOString(), ...compactar(pr) };
            res.leitura.lidos++;
            if (res.leitura.lidos % 100 === 0) await salvarCache();
          } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.leitura.erros++; }
        }
      }
      // v0.32: Estatística de Minutas (atos por usuário e tipo de documento), no período e mês a mês
      checar();
      try { ui('Produtividade: Estatística de Minutas…'); res.minutas = await estatisticaMinutas(ini, fim); }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.minutas = { ok: false, motivo: e.message }; }
      await salvar();
      // v0.56: Área de Trabalho de Minutas — minutas assinadas por assinante efetivo (mês da última assinatura) e conclusos com minuta
      checar();
      try { ui('Produtividade: Área de Trabalho de Minutas…'); res.areaTrabalho = await minutasAreaTrabalho(ini, fim); }
      catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.areaTrabalho = { ok: false, motivo: e.message }; }
      await salvar();
      // v0.32: processos com cancelamento de movimentação / retificação de conclusão (Relatório Geral, "Contenham o evento"), lidos agora
      checar();
      const urlRGc = linkDe('relatorio_geral_listar');
      if (urlRGc) {
        try {
          const r0 = await baixar(urlRGc); if (sessaoExpirada(r0)) throw new Error('sessão expirada');
          const rRG = { ...r0, base: r0.url || urlRGc };
          // v0.59: total de ativos da última coleta desta unidade, para reconhecer o filtro “Contenham o evento” ignorado
          try { const { coletas = {} } = await chrome.storage.local.get('coletas'); const cg = coletas[unidade]; const n = cg && cg.relGeral && cg.relGeral.ativos && cg.relGeral.ativos.registros; if (n > 20) rRG.totalAtivosRef = n; } catch (_) { /* sem referência */ }
          res.conclusoesRG = []; const extra = [];
          for (const [termo, rx] of [['Cancelada a movimenta', /^cancelad\w* a movimentacao/i], ['Retificação de Conclusão', /retificacao de conclusao/i]]) {
            ui(`Produtividade: processos com “${termo}”…`);
            const pc = await processosComEvento(rRG, termo, rx);
            res.conclusoesRG.push({ ...pc, processos: Object.keys(pc.processos).length });
            for (const [p, href] of Object.entries(pc.processos)) if (href && !extra.some((x) => x.p === p)) extra.push([p, href]);
          }
          let n = 0;
          for (const [p, href] of extra) {
            n++;
            const c = cache[p];
            if (cacheValido(c) && new Date(c.lidoEm) > fimDia) { res.leitura.doCache++; continue; }
            if (n % 10 === 0 || n === 1) ui(`Produtividade: eventos de conclusões canceladas/retificadas ${n}/${Math.min(extra.length, 300)}`);
            await sleep(PAUSA_EVENTO_MS);
            try {
              const r = await baixar(href); if (sessaoExpirada(r)) throw new Error('sessão expirada');
              const pr = lerProcesso(r.doc);
              if (!pr.temTabela) { res.leitura.semTabela++; continue; }
              cache[p] = { lidoEm: new Date().toISOString(), ...compactar(pr) }; res.leitura.lidos++;
            } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.leitura.erros++; }
          }
        } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.conclusoesRG = [{ erro: e.message }]; }
      }
      // telas de audiência do menu, com o período escolhido (conferência de quem presidiu, quando a tela trouxer a coluna)
      checar();
      res.aud = [];
      const itens = mapearMenu().filter((i) => RX_TELA_AUD.test(i.texto + ' ' + i.acao) && !RX_TELA_AUD_FORA.test(i.acao + ' ' + i.texto) && !RX_INCOMPATIVEL.test(i.texto + ' ' + i.acao) && ehLeitura(i.acao)).slice(0, 4);
      for (const it of itens) {
        try {
          ui(`Produtividade: ${it.texto.slice(0, 40)}`);
          await sleep(PAUSA_MS);
          const r0 = await baixar(linkDe(it.acao));
          if (sessaoExpirada(r0)) throw new Error('sessão expirada');
          const a = await consultarAudiencias(it, r0, r0.url, orgao, [ini, fim]);
          res.aud.push({ acao: a.acao, texto: a.texto, cab: a.cab, linhas: a.linhas || [], registros: a.registros ?? null, fonte: a.fonte || null });
        } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.aud.push({ acao: it.acao, texto: it.texto, erro: e.message }); }
      }
      await salvarCache(); await salvar();
      ui('Produtividade apurada. Veja o painel.'); setTimeout(() => ui(''), 6000);
      return { ok: true };
    } catch (e) {
      // interrompida: guarda o que já foi lido, marcado como parcial
      res.parcial = true; res.motivoParcial = parar ? 'interrompida pelo usuário' : e.message;
      try { await salvarCache(); await salvar(); } catch (_) { /* contexto encerrado */ }
      ui(parar ? 'Apuração interrompida: o que já foi lido ficou guardado (parcial).' : 'Erro na apuração: ' + e.message);
      return { ok: false, motivo: res.motivoParcial };
    } finally {
      ocupado = false; btn.disabled = false; btnParar.hidden = true; ctlAbort = null;
      chrome.storage.local.remove('prodProgresso').catch(() => {});
    }
  }

  // ---------- Captura passiva: telas de resultado que o próprio usuário abriu ----------
  // Quando o usuário gera, nesta aba, o Relatório Geral, o Relatório/Atribuição de Audiências ou o Histórico de Processos por
  // Localizador, a extensão só LÊ a tabela que já está na tela (nenhuma requisição nova) e guarda neste navegador.
  const ACOES_CAPTURA = { relatorio_geral_listar: 'Relatório Geral', audiencia_relatorio: 'Relatório de Audiências', audiencia_conciliador_listar: 'Atribuição de Audiências', processo_localizador_historico: 'Histórico de Processos por Localizador', remessas_em_aberto: 'Relatório de remessas em aberto', requisicoes_pagamento: 'Requisições de pagamento (precatório/RPV)', movimentacao_periodo: 'Relatório da Movimentação por Dia/Período' };
  // Filtros preenchidos no formulário do Relatório Geral da página aberta pelo usuário (nomes dos campos; Situação: opções marcadas)
  function filtrosRelatorioGeral(doc) {
    const f = doc.getElementById('frmProcessoLista');
    const out = { situacoes: [], outros: [] };
    if (!f) return out;
    const sel = f.querySelector('select[name="selStatusProcesso[]"]');
    if (sel) out.situacoes = [...sel.options].filter((o) => o.selected && o.value).map((o) => norm(o.text));
    for (const el of f.elements) {
      if (!el.name || el === sel || el.disabled) continue;
      const tipo = (el.type || '').toLowerCase();
      if (['hidden', 'submit', 'button', 'image', 'reset', 'file', 'radio'].includes(tipo) || /pagina|ordena|^hdn|^sel.*value$|^selIdOrgaoJuizo$|^txtNumProcessoPesquisaRapida$/i.test(el.name)) continue;   // juízo da própria unidade não muda o que o total representa
      if (tipo === 'checkbox') { if (el.checked) out.outros.push(el.name); continue; }
      if (el.tagName === 'SELECT') { if ([...el.options].some((o) => o.selected && o.value && !/^selecione/i.test(o.text))) out.outros.push(el.name); continue; }
      if (String(el.value || '').trim()) out.outros.push(el.name);
    }
    out.outros = [...new Set(out.outros)];
    return out;
  }
  async function capturarTelaAtual() {
    try {
      let acao = (location.search.match(/acao=([a-z_0-9]+)/i) || [])[1] || ((document.querySelector('form[action*="acao="]') || {}).getAttribute ? ((document.querySelector('form[action*="acao="]').getAttribute('action') || '').match(/acao=([a-z_0-9]+)/i) || [])[1] : '');
      const tituloTela = norm((document.querySelector('#divInfraBarraLocalizacao, h1, .infraBarraLocalizacao') || {}).textContent || document.title);
      if (!ACOES_CAPTURA[acao] && (RX_TELA_REMESSAS.test(tituloTela) || /remessas?_?em_?aberto|remessa.*aberto/i.test(acao))) acao = 'remessas_em_aberto';
      if (!ACOES_CAPTURA[acao] && RX_TELA_REQ.test(tituloTela) && !RX_TELA_REQ_ESCRITA.test(tituloTela)) acao = 'requisicoes_pagamento';
      if (/relatorio_resumo_movimentacao/i.test(acao) || /Movimenta[çc][ãa]o por Dia/i.test(document.title)) acao = 'movimentacao_periodo';
      if (!ACOES_CAPTURA[acao] || !contextoValido()) return null;
      const t = acao === 'remessas_em_aberto' || acao === 'requisicoes_pagamento' ? tabelaRemessas(document) : tabelaDeProcessos(document);
      // v0.42: na tela de remessas, guarda a lista de juízes leigos e o leigo escolhido no filtro, mesmo sem tabela
      if (acao === 'remessas_em_aberto') {
        const sel = [...document.querySelectorAll('select')].find((el) => /leig/i.test(el.name + ' ' + el.id));
        const leigosOpcoes = opcoesLeigoRemessas(document), escolhido = sel && sel.value ? norm((sel.options[sel.selectedIndex] || {}).text || '') : '';
        if (leigosOpcoes.length) {
          const { capturas = {} } = await chrome.storage.local.get('capturas');
          const u0 = unidadeAtual(), c0 = capturas[u0] || {};
          c0.leigosRemessas = { nomes: leigosOpcoes, em: new Date().toISOString() };
          if (escolhido && !t && /nenhum (registro|processo)|n[aã]o (foram )?encontrad/i.test(norm(document.body.textContent))) { c0.remessasZero = c0.remessasZero || {}; c0.remessasZero[escolhido] = new Date().toISOString(); }
          capturas[u0] = c0; await chrome.storage.local.set({ capturas });
        }
        if (t && escolhido) t.filtroLeigo = escolhido;
      }
      if (!t || !t.linhas.length) return null;
      const lg = legendaRegistros(document);
      const { capturas = {} } = await chrome.storage.local.get('capturas');
      const u = unidadeAtual(), cu = capturas[u] || {};
      const ant = cu[acao];
      // páginas seguintes da mesma consulta (mesmo total de registros, até 2 horas depois) são somadas à captura anterior
      let linhas = t.linhas;
      // v0.40: filtros usados no Relatório Geral (só os nomes; da Situação, as opções marcadas) — para saber o que o total representa
      const filtros = acao === 'relatorio_geral_listar' ? filtrosRelatorioGeral(document) : null;
      const chaveF = filtros ? JSON.stringify(filtros) : '';
      // v0.43: tela de remessas paginada (25 por página, troca de página sem recarregar): total informado na tela e soma das páginas
      const remPag = acao === 'remessas_em_aberto';
      if (remPag && lg.registros == null) { const m = norm(document.body.textContent).match(/\bde\s+(\d[\d.]*)\s+(registros?|itens|resultados)(?![a-zà-ú])|(\d[\d.]*)\s+registros?\s+encontrad/i); if (m) lg.registros = Number(String(m[1] || m[3]).replace(/\./g, '')); }
      const chaveRem = remPag ? (t.filtroLeigo || '') : null;
      if (remPag && ant && Date.now() - new Date(ant.em).getTime() < 2 * 3600e3 && ant.cab.join('|') === t.cab.join('|') && (ant.filtroLeigo || '') === chaveRem) {
        const k = (l) => (l.join(' ').match(RX_CNJ) || [l.join('|')])[0];
        const vistos = new Set(ant.linhas.map(k));
        linhas = [...ant.linhas, ...t.linhas.filter((l) => !vistos.has(k(l)))];
      } else if (ant && ant.registros === lg.registros && lg.registros && Date.now() - new Date(ant.em).getTime() < 2 * 3600e3 && ant.cab.join('|') === t.cab.join('|') && (ant.chaveFiltros || '') === chaveF) {
        const k = (l) => (l.join(' ').match(RX_CNJ) || [l.join('|')])[0] + '|' + l.join('|').slice(0, 200);
        const vistos = new Set(ant.linhas.map(k));
        linhas = [...ant.linhas, ...t.linhas.filter((l) => !vistos.has(k(l)))];
      }
      cu[acao] = { acao, tela: ACOES_CAPTURA[acao], em: new Date().toISOString(), cab: t.cab, linhas, registros: lg.registros ?? (linhas.length < 100 && !remPag ? linhas.length : null), legenda: lg.legenda,
        ...(remPag ? { paginaLinhas: t.linhas.length } : {}) };
      // v0.42: remessas pesquisadas com um juiz leigo escolhido no filtro: guarda à parte, uma por leigo
      if (acao === 'remessas_em_aberto' && t.filtroLeigo) {
        cu[acao].filtroLeigo = t.filtroLeigo;
        cu.remessasPorLeigo = cu.remessasPorLeigo || {};
        cu.remessasPorLeigo[t.filtroLeigo] = { cab: t.cab, linhas, registros: cu[acao].registros, em: cu[acao].em };
        if (cu.remessasZero) delete cu.remessasZero[t.filtroLeigo];
      }
      if (filtros) {
        Object.assign(cu[acao], { filtros, chaveFiltros: chaveF });
        // consulta só com o filtro Situação: guarda à parte (uma por combinação de situações), com os números dos processos
        if (filtros.situacoes.length && !filtros.outros.length) {
          cu.rgSituacao = cu.rgSituacao || {};
          const nums = [...new Set(linhas.map((l) => (l.join(' ').match(RX_CNJ) || [''])[0]).filter(Boolean))];
          cu.rgSituacao[filtros.situacoes.join(' | ')] = { situacoes: filtros.situacoes, registros: cu[acao].registros ?? nums.length, processos: nums, em: cu[acao].em };
        }
        // sem nenhum filtro: total geral do Relatório Geral (como a tela mostra ao consultar sem preencher nada)
        if (!filtros.situacoes.length && !filtros.outros.length) cu.rgSemFiltro = { registros: cu[acao].registros, em: cu[acao].em };
      }
      if (acao === 'movimentacao_periodo') {
        // período pesquisado e links dos processos (para ler os eventos na apuração da produtividade)
        const v = (n) => norm((document.querySelector(`[name="${n}"]`) || {}).value || '');
        const periodo = [v('txtDtaInicial'), v('txtDtaFinal') || v('txtDtaInicial')];
        const links = ant && ant.periodo && ant.periodo.join() === periodo.join() && linhas !== t.linhas ? Object.assign({}, ant.links || {}) : {};
        linksProcessos(document, location.href, links);
        const tot = tabelas(document).find((x) => x.cab.some((h) => /usu[aá]rio/i.test(h)) && !x.linhas.some((l) => RX_CNJ.test(l.join(' '))));
        Object.assign(cu[acao], { periodo, links, totaisUsuario: tot ? { cab: tot.cab, linhas: tot.linhas } : (ant && ant.totaisUsuario) || null });
      }
      capturas[u] = cu;
      await chrome.storage.local.set({ capturas });
      return cu[acao];
    } catch (_) { return null; }
  }

  // ---------- Interface: botão flutuante ----------
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:18px;bottom:72px;z-index:2147483646';
  const sh = host.attachShadow({ mode: 'open' });
  sh.innerHTML = `<style>
    .b{font:600 13px/1.2 Inter,system-ui,Segoe UI,sans-serif;background:#1b1c1f;color:#fff;border:1px solid #1b1c1f;border-radius:999px;padding:11px 18px;box-shadow:0 10px 24px -8px rgba(0,0,0,.45);cursor:pointer;display:flex;gap:8px;align-items:center}
    .b:hover{background:#33353b}.b[disabled]{opacity:.85;cursor:progress}
    .bs{display:flex;gap:8px;justify-content:flex-end}.b2{background:#fbfbfb;color:#1b1c1f;border:1px solid #dcdcde}.b2:hover{background:#fff;border-color:#1b1c1f}
    .s{font:12px system-ui,sans-serif;background:#1b1c1f;color:#fff;border-radius:14px;padding:9px 13px;margin-bottom:8px;max-width:300px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
    .s:empty{display:none}
      .p{font:600 12px/1.2 system-ui,Segoe UI,sans-serif;background:#e0533f;color:#fff;border:0;border-radius:999px;padding:8px 12px;margin-bottom:8px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25)}
    .p:hover{background:#c23f2c}.p[hidden]{display:none}
    .tg{font:600 11px/1.2 system-ui,Segoe UI,sans-serif;align-self:center;background:#fff;color:#1b1c1f;border:1px solid #dcdcde;border-radius:999px;padding:5px 9px}
    .w{display:flex;flex-direction:column;align-items:flex-end}
  </style><div class="w"><div class="s" id="s"></div><button class="p" id="p" type="button" hidden title="Interrompe a coleta; nada é salvo e o painel continua com a coleta anterior">■ Parar coleta</button><div class="bs"><span class="tg">Correição</span><button class="b b2" id="a" type="button" title="Abre o painel com a última coleta guardada neste navegador (não consulta o eproc)">Abrir último relatório</button><button class="b" id="b" type="button" title="Faz uma nova coleta no eproc (somente consulta) e abre o painel">Nova coleta</button></div></div>`;
  document.documentElement.appendChild(host);
  // v0.80: o eproc tem botões fixos no mesmo canto (subir/descer a página, #backTop e #backBottom); os botões do painel
  // ficam à esquerda deles, sem sobreposição. Só muda a posição dos botões da extensão.
  const fixosDoEproc = () => [...document.querySelectorAll('#backTop, #backBottom, .back-to-top, [id^="btnTopo"], [id^="btnVoltarTopo"]')]
    .filter((e) => !host.contains(e)).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  const posicionar = () => {
    try {
      let right = 18;
      const hr = host.getBoundingClientRect(), vw = document.documentElement.clientWidth || innerWidth;
      for (const r of fixosDoEproc()) {
        // só os que ocupam a faixa vertical dos botões da extensão
        if (r.bottom > hr.top - 4 && r.top < innerHeight) right = Math.max(right, Math.round(vw - r.left) + 12);
      }
      if (host.style.right !== right + 'px') host.style.right = right + 'px';
    } catch (_) { /* segue na posição padrão */ }
  };
  posicionar(); addEventListener('resize', posicionar); addEventListener('scroll', posicionar, { passive: true }); setInterval(posicionar, 1500);
  const btn = sh.getElementById('b');
  const btnAbrir = sh.getElementById('a');
  const btnParar = sh.getElementById('p');
  btnParar.addEventListener('click', () => { parar = true; try { ctlAbort && ctlAbort.abort(); } catch (_) { /* já cancelado */ } ui('Interrompendo a coleta…'); btnParar.disabled = true; });
  const status = sh.getElementById('s');
  const ui = (t) => { status.textContent = t || ''; };

  let ocupado = false;
  // A aba ficou ligada a uma versão antiga da extensão (a extensão foi recarregada/atualizada depois que a aba abriu)
  const contextoValido = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const MSG_CONTEXTO = 'A extensão foi recarregada ou atualizada depois que esta aba do eproc foi aberta. Atualize a página (F5) e clique de novo em “Nova coleta”.';

  async function coletar({ abrir = true } = {}) {
    if (!contextoValido()) { ui(MSG_CONTEXTO); return; }
    if (ocupado) return;
    ocupado = true; btn.disabled = true; btn.textContent = 'Coletando…';
    parar = false; ctlAbort = new AbortController(); btnParar.hidden = false; btnParar.disabled = false;
    const res = {
      versao: 81, unidade: unidadeAtual(), coletadoEm: new Date().toISOString(),
      origem: location.origin, fontes: [], avisos: []
    };
    // v0.34: guarda o andamento da coleta neste navegador (etapa a etapa), para não perder o que já foi lido se a aba fechar
    const checkpoint = async (etapa) => {
      try {
        const copia = Object.assign({}, res, { parcial: true, etapaParcial: etapa, salvoEm: new Date().toISOString() });
        if (copia.detalhes && copia.detalhes.links) { copia.detalhes = Object.assign({}, copia.detalhes); delete copia.detalhes.links; }
        await chrome.storage.local.set({ coletaParcial: copia });
      } catch (_) { /* sem espaço ou contexto encerrado: segue a coleta */ }
    };
    try {
      // v0.76: competências escolhidas no painel para esta unidade (botão “Coletar competências”); sem escolha, todas
      try { const { config = {} } = await chrome.storage.local.get('config'); const sel = (config.compSel || {})[res.unidade]; res.filtroCompetencia = sel && sel.length ? sel.slice() : null; } catch (_) { res.filtroCompetencia = null; }
      // v0.44: todas as consultas são automáticas (pela consulta direta ou pela própria tela); telas abertas pelo usuário não são usadas
      let n = 0, rLista = null, rRG = null, rHist = null;
      for (const p of PAGINAS) {
        n++;
        ui(`Lendo ${n}/${PAGINAS.length}: ${p.nome}`);
        const url = linkDe(p.acao);
        if (!url) { res.avisos.push(`${p.nome}: não aparece no menu deste perfil.`); continue; }
        try {
          const r = await baixar(url);
          if (p.acao === 'localizador_processos_lista') rLista = { ...r, base: r.url || url };
          if (p.acao === 'relatorio_geral_listar') rRG = { ...r, base: r.url || url };
          if (p.acao === 'processo_localizador_historico') rHist = { ...r, base: r.url || url };
          if (sessaoExpirada(r)) { res.avisos.push('A sessão do eproc expirou. Entre de novo e repita.'); break; }
          if (!res.orgao) res.orgao = orgaoJulgador(r.doc);
          const log = {};
          const tabs = p.acao === 'localizador_orgao_listar' ? await localizadoresDoOrgao(r, r.url || url, res.avisos, log) : tabelas(r.doc);
          res.fontes.push({ acao: p.acao, nome: p.nome, titulo: norm(r.doc.title), status: r.status,
            tabelas: tabs, formularios: formularios(r.doc), botoes: botoes(r.doc), ...(Object.keys(log).length ? { paginacao: log } : {}) });
        } catch (e) {
          res.avisos.push(`${p.nome}: não foi possível ler (${e.message}).`);
        }
        await sleep(PAUSA_MS);
      }
      if (rLista) {
        ui('Contando processos ativos…');
        const nomesOrgao = new Set(localizadoresComQuantidade(res.fontes).map((x) => norm(x.nome)));
        res.listaLocalizadores = [...idsLocalizador(rLista.doc).keys()];
        try { res.ativos = await contarProcessosAtivos(rLista, rLista.base, nomesOrgao); } catch (e) { res.ativos = { ok: false, motivo: e.message }; }
        await sleep(PAUSA_MS);
      }
      // Relatório Geral: conferência do total e processos baixados (tempo de duração)
      const fRG = res.fontes.find((f) => f.acao === 'relatorio_geral_listar');
      if (fRG && rRG) {
        ui('Relatório Geral: conferindo ativos e baixados…');
        try { res.relGeral = await consultarRelatorioGeral(rRG, rRG.base); } catch (e) { res.relGeral = { ok: false, motivo: e.message }; }
        await sleep(PAUSA_MS);
        // v0.76: competência de cada processo ativo (filtro “Competência” do Relatório Geral, pela tela), base do filtro por competência do painel
        const selComp = res.filtroCompetencia;
        if (!(res.relGeral && res.relGeral.competenciaRG && res.relGeral.competenciaRG.ok)) {
          try {
            const q = await abrirTelaQuadro(rRG.base);
            try { const ativas = situacoesAtivasRG(q.doc); res.relGeral = res.relGeral || {}; res.relGeral.competenciaRG = await competenciaPeloRG(q, ativas, (res.relGeral.ativos && res.relGeral.ativos.registros) ?? null); }
            finally { q.fechar(); }
          } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.relGeral = res.relGeral || {}; res.relGeral.competenciaRG = { ok: false, motivo: e.message }; }
        }
        // v0.32: distribuição mensal por competência (no máximo a cada 24 horas por unidade); v0.76: inclui os baixados (todas as situações)
        const { distribuicao = {} } = await chrome.storage.local.get('distribuicao');
        const dAnt = distribuicao[res.unidade];
        const cobre = (d) => !selComp || !d.ok || !d.filtro || selComp.every((g) => d.filtro.includes(g));
        // v0.81: leitura que falhou pelo Relatório Geral (só os eventos responderam) vale por 1 hora; depois, nova tentativa pela tela
        const validadeDist = dAnt && dAnt.ok ? INTERVALO_DIST_H * 3600e3 : 3600e3;
        if (dAnt && dAnt.versaoDist === 85 && (dAnt.ok || (dAnt.eventos && dAnt.eventos.ok)) && cobre(dAnt) && Date.now() - new Date(dAnt.em).getTime() < validadeDist) res.distribuicao = { ...dAnt, doCache: true };
        else {
          try { ui('Distribuição mensal por competência (Relatório Geral)…'); res.distribuicao = await distribuicaoMensal(rRG); }
          catch (e) { res.distribuicao = { ok: false, motivo: e.message }; if (/sessão/.test(e.message) || parar) throw e; }
          // v0.76: sem a quantidade pelo envio direto, a mesma pesquisa pela própria tela (todas as situações, inclusive baixados)
          if (!res.distribuicao.ok) {
            const direta = { motivo: res.distribuicao.motivo || null, resposta: res.distribuicao.resposta || null };
            try { const t = await distribuicaoPelaTela(rRG.base, selComp); res.distribuicao = Object.assign(t, { direta }); }
            catch (e) { res.distribuicao = Object.assign(res.distribuicao, { pelaTela: { erro: String(e && e.message || e).slice(0, 200), etapa: String(status.textContent || '').slice(0, 160), pilha: String(e && e.stack || '').split('\n').slice(0, 3).map((x) => x.replace(/chrome-extension:\/\/[^/]+\//g, '').trim()).join(' | ').slice(0, 300) } }); if (/sessão/.test(e.message) || parar) throw e; }
          }
          res.distribuicao.versaoDist = 85;
          // v0.33: sem o Relatório Geral, conta as distribuições do mês pelo Relatório da Movimentação
          if (!res.distribuicao.ok) {
            try { res.distribuicao.eventos = await distribuicaoPorEventos(res.orgao); }
            catch (e) { res.distribuicao.eventos = { ok: false, motivo: e.message }; if (/sessão/.test(e.message) || parar) throw e; }
          }
          res.distribuicao.em = new Date().toISOString();
          if (res.distribuicao.ok || (res.distribuicao.eventos && res.distribuicao.eventos.ok)) { distribuicao[res.unidade] = res.distribuicao; await chrome.storage.local.set({ distribuicao }); }
        }
      }
      await checkpoint('telas e Relatório Geral');
      const { config = {} } = await chrome.storage.local.get('config');
      if (config.detalhado !== false && rLista) {
        const alvo = localizadoresComQuantidade(res.fontes);
        if (alvo.length) {
          try { res.detalhes = await detalharProcessos(rLista, rLista.base, alvo, res); }
          catch (e) { res.avisos.push('Coleta detalhada interrompida: ' + e.message); }
        } else res.avisos.push('Coleta detalhada: não foi possível obter a lista de localizadores com processos.');
      }
      checar();
      await checkpoint('coleta detalhada');
      // v0.97: baixas, cancelamentos de movimentação e retificações de conclusão dos últimos 12 meses (Relatório da Movimentação)
      try {
        ui('Relatório da Movimentação: baixas, remessas, redistribuições, cancelamentos e retificações dos últimos 12 meses…');
        const hj = new Date(), ini12 = new Date(hj.getFullYear(), hj.getMonth() - 11, 1);
        res.eventosMov = await processosPorEventosMov(ini12, hj, res.orgao);
      } catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.eventosMov = { ok: false, motivo: e.message }; }
      checar();
      // Eventos dos processos (amostra): no máximo a cada 12 horas por unidade
      if (config.eventos !== false && res.detalhes) {
        const { eventosEm = {} } = await chrome.storage.local.get('eventosEm');
        const ult = eventosEm[res.unidade];
        // a nova versão do cache (v2) relê os eventos sem esperar o intervalo
        if (!ult || eventosEm[res.unidade + '#v'] !== VERSAO_CACHE || Date.now() - new Date(ult).getTime() > INTERVALO_EVENTOS_H * 3600e3) {
          try {
            if (rHist) { ui('Histórico de baixas…'); res.histBaixa = await historicoBaixas(rHist, rHist.base); }
          } catch (e) { res.histBaixa = { ok: false, motivo: e.message }; }
          // v0.31: processos da Unidade com cancelamento de movimentação ou retificação de conclusão ("Contenham o evento", Relatório Geral)
          const extraConc = [];
          if (rRG) {
            res.conclusoesRG = [];
            // v0.59: referência para reconhecer o filtro ignorado: o total de ativos já lido no Relatório Geral pela tela
            if (res.relGeral && res.relGeral.ativos && res.relGeral.ativos.registros > 20) rRG.totalAtivosRef = res.relGeral.ativos.registros;
            for (const [termo, rx] of [['Cancelada a movimenta', /^cancelad\w* a movimentacao/i], ['Retificação de Conclusão', /retificacao de conclusao/i]]) {
              try {
                ui(`Relatório Geral: processos com “${termo}”…`);
                const pc = await processosComEvento(rRG, termo, rx);
                const motivoC = /cancel/i.test(termo) ? 'cancelamento' : 'retificacao';
                // v0.97: o Relatório Geral não aplicou o filtro (ou não achou): vale a lista do Relatório da Movimentação (12 meses)
                const gm = res.eventosMov && res.eventosMov.ok && res.eventosMov.grupos ? res.eventosMov.grupos[motivoC] : null;
                const usarMov = !Object.keys(pc.processos).length && gm && Object.keys(gm.processos).length;
                res.conclusoesRG.push({ ...pc, processos: Object.keys(pc.processos).length, pelaMovimentacao: usarMov ? Object.keys(gm.processos).length : null });
                for (const [p, href] of Object.entries(usarMov ? gm.processos : pc.processos)) if (href) extraConc.push({ p, href, motivo: motivoC, ultEv: null });
              } catch (e) { res.conclusoesRG.push({ termo, erro: e.message }); if (/sessão/.test(e.message) || parar) throw e; }
            }
          }
          // v0.93: o Relatório de Audiências é lido antes dos eventos; se vier completo (janelas futuras e passadas), a situação da
          // audiência de cada processo sai dele e não é preciso abrir os eventos dos processos só por causa da audiência
          if (!res.pautaRel) {
            try { ui('Relatório de Audiências…'); res.pautaRel = await pautaPeloRelatorio(mapearMenu().filter((i) => ehLeitura(i.acao)), res.orgao); }
            catch (e) { if (/sessão/.test(e.message) || parar) throw e; res.pautaRel = { ok: false, motivo: e.message }; }
            checar();
          }
          try {
            res.eventos = await lerEventos(res, [...alvosConclusaoSituacao(res), ...alvosCompetencia(res), ...extraConc, ...alvosEventos(res, res.histBaixa)]);
            if (pautaCompleta(res)) res.eventos.audienciaPeloRelatorio = true;
            checar();
            eventosEm[res.unidade] = new Date().toISOString(); eventosEm[res.unidade + '#v'] = VERSAO_CACHE; await chrome.storage.local.set({ eventosEm });
          } catch (e) { res.avisos.push('Leitura de eventos interrompida: ' + e.message); }
        } else {
          res.eventos = { pulado: true, ultimaLeitura: ult };
          // v0.55: mesmo dentro do intervalo, lê os processos conclusos pela situação que ainda não têm eventos lidos
          const aSit = alvosConclusaoSituacao(res);
          if (aSit.length) {
            try { const r = await lerEventos(res, aSit); res.eventos.conclusosPelaSituacao = { alvos: aSit.length, lidos: r.lidos, doCache: r.doCache, semLink: r.semLink, erros: r.erros, semTabela: r.semTabela }; if (r.semLinkConclusao) res.eventos.semLinkConclusao = r.semLinkConclusao; checar(); }
            catch (e) { res.avisos.push('Leitura de eventos dos conclusos interrompida: ' + e.message); if (/sessão/.test(e.message) || parar) throw e; }
          }
        }
        if (res.histBaixa && res.histBaixa.processos) res.histBaixa.processos = Object.keys(res.histBaixa.processos);
        if (res.eventosMov && res.eventosMov.grupos) for (const g of Object.values(res.eventosMov.grupos)) g.processos = Object.keys(g.processos);   // v0.97
      }
      checar();
      await checkpoint('eventos dos processos');
      // v0.95: remessas aos juízes leigos só existem no Juizado Especial Cível e no da Fazenda Pública. Pelas competências do campo
      // “Competência” do Relatório Geral: sem nenhuma dessas, a tela não é consultada. Sem o campo (competências desconhecidas), consulta.
      const compsRG = rRG && rRG.doc ? [...gruposCompetenciaRG(rRG.doc.getElementsByName('selCompetencia[]')[0]).keys()] : [];
      const temJuizado = compsRG.some((g) => RX_COMP_JUIZADO_LEIGO.test(g));
      // v0.96: com filtro de competência escolhido no painel, vale o filtro: sem Juizado Cível nem da Fazenda entre as escolhidas, não consulta
      const filtroComp = res.filtroCompetencia && res.filtroCompetencia.length ? res.filtroCompetencia : null;
      if (compsRG.length && !temJuizado) res.remessas = { ok: false, naoAplicavel: true, competencias: compsRG,
        motivo: 'não consultado: a unidade não tem competência de Juizado Especial Cível nem de Juizado Especial da Fazenda Pública (campo “Competência” do Relatório Geral)' };
      else if (filtroComp && !filtroComp.some((g) => RX_COMP_JUIZADO_LEIGO.test(g))) res.remessas = { ok: false, naoAplicavel: true, pelaSelecao: true, competencias: filtroComp,
        motivo: `não consultado: o filtro de competência desta coleta (${filtroComp.join(', ')}) não inclui Juizado Especial Cível nem Juizado Especial da Fazenda Pública` };
      else try { ui('Relatório de remessas em aberto…'); res.remessas = await remessasEmAberto(res.orgao); }
      catch (e) { res.remessas = { ok: false, motivo: e.message }; if ((/sessão/.test(e.message) || parar)) res.avisos.push('Remessas em aberto: ' + e.message); }
      checar();
      try { res.usuariosTipos = await usuariosPorTipo(res.orgao, String(res.unidade || '').split('/')[0]); }
      catch (e) { res.usuariosTipos = { ok: false, motivo: e.message }; if ((/sessão/.test(e.message) || parar)) res.avisos.push('Lista de Usuários: ' + e.message); }
      checar();
      try { ui('Requisições de pagamento (precatório/RPV)…'); res.requisicoes = await requisicoesPagamento(); }
      catch (e) { res.requisicoes = { ok: false, motivo: e.message }; if ((/sessão/.test(e.message) || parar)) throw e; }
      await sleep(PAUSA_MS);
      checar();
      // Telas de audiência e de magistrados (por último: a coleta principal já está garantida)
      try { await telasValidacao(res); }
      catch (e) { res.avisos.push('Telas de audiência/magistrados interrompidas: ' + e.message + '. Os demais dados desta coleta foram mantidos.'); }
      // v1.01: perfis no eproc das pessoas listadas como juiz leigo (Relatório de remessas em aberto e telas de audiência)
      try {
        const nomesL = [...((res.remessas && res.remessas.leigosOpcoes) || []).map((nome) => ({ nome, origem: 'Relatório de remessas em aberto' })),
          ...(res.audiencias || []).flatMap((t) => (t.pessoas || []).filter((ps) => /leig/.test(ps.papel || '')).flatMap((ps) => (ps.nomes || []).map((nome) => ({ nome, origem: 'tela ' + (t.texto || t.acao || 'de audiência') }))))];
        if (nomesL.length && rRG && rRG.doc) { ui('Perfis de usuário dos juízes leigos…'); res.perfisUsuarios = await perfisDeUsuarios(rRG, nomesL); }
      } catch (e) { res.perfisUsuarios = { ok: false, motivo: e.message }; if (/sessão/.test(e.message) || parar) throw e; }
      // v1.08: feriados e suspensões de prazo do eproc (contagem dos prazos em dias úteis)
      try { ui('Feriados e suspensões de prazo (eproc)…'); res.feriadosEproc = await feriadosEproc(mapearMenu(), res.orgao); }
      catch (e) { res.feriadosEproc = { ok: false, motivo: e.message }; if (/sessão/.test(e.message) || parar) throw e; }
      // v0.94: telas do menu deste perfil ligadas a baixa, arquivamento ou estatística (só nome e ação; nada é aberto)
      try { res.menuBaixa = mapearMenu().filter((i) => /baix|arquiv|estat[ií]stic|findo|encerrad/i.test(i.texto + ' ' + i.acao)).map((i) => ({ texto: i.texto, acao: i.acao })); } catch (_) { res.menuBaixa = null; }
      checar();
      if (res.detalhes) delete res.detalhes.links;   // endereços dos processos só servem para a leitura de eventos
      const { historico = {}, coletas = {} } = await chrome.storage.local.get(['historico', 'coletas']);
      historico[res.unidade] = res.coletadoEm;
      // v0.34: última coleta de cada unidade fica guardada (até 8 unidades), para reabrir o painel sem coletar de novo
      coletas[res.unidade] = res;
      const ord = Object.keys(coletas).sort((a, b) => String(coletas[b].coletadoEm).localeCompare(String(coletas[a].coletadoEm)));
      for (const k of ord.slice(8)) delete coletas[k];
      await chrome.storage.local.set({ coleta: res, historico, coletas });
      await chrome.storage.local.remove('coletaParcial');
      chrome.runtime.sendMessage({ tipo: abrir ? 'abrirPainel' : 'registrarAba' });
      ui(abrir ? '' : 'Painel atualizado. Clique para abrir.');
      if (!abrir) setTimeout(() => ui(''), 6000);
    } catch (e) {
      if (parar) { chrome.storage.local.remove('coletaParcial').catch(() => {}); ui('Coleta interrompida por você. Nada foi salvo; o painel continua com a coleta anterior.'); setTimeout(() => ui(''), 8000); return; }
      res.avisos.push('Coleta interrompida por erro: ' + e.message);
      ui(/context invalidated/i.test(e.message) || !contextoValido() ? MSG_CONTEXTO : 'Erro na coleta: ' + e.message + ' — o que já foi lido ficou guardado como coleta parcial (veja no painel).');
    } finally {
      ocupado = false; btn.disabled = false; btn.textContent = 'Nova coleta'; btnParar.hidden = true; ctlAbort = null;
    }
  }

  // v0.35: dois botões — "Nova coleta" sempre consulta o eproc; "Abrir último relatório" só abre o painel com o que está guardado
  btn.addEventListener('click', () => coletar({ abrir: true }));
  btnAbrir.addEventListener('click', async () => {
    if (!contextoValido()) { ui(MSG_CONTEXTO); return; }
    const u = unidadeAtual();
    const { coletas = {}, coleta } = await chrome.storage.local.get(['coletas', 'coleta']);
    const guardada = coletas[u] || (coleta && coleta.unidade === u ? coleta : null);
    if (guardada && (!coleta || coleta.unidade !== u || coleta.coletadoEm !== guardada.coletadoEm)) await chrome.storage.local.set({ coleta: guardada });
    if (!guardada && !coleta) { ui('Ainda não há coleta guardada neste navegador. Clique em “Nova coleta”.'); setTimeout(() => ui(''), 6000); return; }
    chrome.runtime.sendMessage({ tipo: 'abrirPainel' });
    ui(guardada ? `Painel aberto com a coleta de ${new Date(guardada.coletadoEm).toLocaleString('pt-BR')}.` : 'Esta unidade ainda não tem coleta guardada; o painel abriu com a última coleta de outra unidade.');
    setTimeout(() => ui(''), 6000);
  });

  chrome.runtime.onMessage.addListener((msg, _s, responder) => {
    if (msg && msg.tipo === 'coletar') { coletar({ abrir: false }).then(() => responder({ ok: true })); return true; }
    if (msg && msg.tipo === 'produtividade') { apurarProdutividade(msg.ini, msg.fim, msg.pessoas || {}).then(responder); return true; }
    if (msg && msg.tipo === 'competencias') { competenciasDisponiveis().then(responder); return true; }
    if (msg && msg.tipo === 'prodListas') { listasProdutividade(msg.ini, msg.fim, msg.pessoas || {}).then(responder); return true; }
  });

  // v0.47: sem coleta automática — a coleta só começa quando o usuário clica em “Nova coleta” (ou “Atualizar agora” no painel)
})();
