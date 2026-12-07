/* Resumo gráfico (estilo BI) e navegação do painel.
   Usa as funções e o estado de painel.js e competencias.js (chamadas só depois que todos os scripts carregam).
   Gráficos em HTML/CSS puro (sem bibliotecas externas): barras horizontais, colunas e barra empilhada.
   Cores por função: categórica (identidade, ordem fixa), sequencial (faixas de tempo) e status (prioridade/situação),
   sempre com rótulo e legenda — a cor nunca é o único meio de identificação. */

/* ---------- Dica flutuante (tooltip) ---------- */
const tipEl = (() => { const d = document.createElement('div'); d.className = 'bi-tip'; d.setAttribute('role', 'tooltip'); d.hidden = true; document.body.appendChild(d); return d; })();
function mostrarDica(alvo, x, y) {
  const v = alvo.dataset.tipV, l = alvo.dataset.tipL;
  if (!v && !l) return;
  tipEl.replaceChildren();
  const b = document.createElement('b'); b.textContent = v || ''; tipEl.appendChild(b);
  if (l) { const s = document.createElement('span'); s.textContent = l; tipEl.appendChild(s); }
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  tipEl.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14)) + 'px';
  tipEl.style.top = Math.max(8, y - r.height - 10) + 'px';
}
document.addEventListener('pointermove', (e) => { const a = e.target.closest && e.target.closest('[data-tip-v]'); if (a) mostrarDica(a, e.clientX, e.clientY); else tipEl.hidden = true; });
document.addEventListener('focusin', (e) => { const a = e.target.closest && e.target.closest('[data-tip-v]'); if (a) { const r = a.getBoundingClientRect(); mostrarDica(a, r.left + r.width / 2, r.top); } });
document.addEventListener('focusout', () => { tipEl.hidden = true; });
const atrDica = (v, l) => `data-tip-v="${esc(v)}" data-tip-l="${esc(l || '')}" tabindex="0"`;

/* ---------- Componentes ---------- */
// Barras horizontais (uma série): rótulo | barra | valor na ponta
function biBarrasH(itens, { cor = 'var(--series-1)', vazio = 'Sem dados.' } = {}) {
  const max = Math.max(1, ...itens.map((x) => x.valor));
  if (!itens.length) return `<p class="vazio">${esc(vazio)}</p>`;
  return `<div class="bi-hbars">${itens.map((x) => `<div class="bi-hrow${x.clicavel ? ' clic' : ''}" ${x.attrs || ''} ${atrDica(x.tipV ?? fmtN(x.valor), x.tipL ?? x.rotulo)}>
    <span class="bi-hl">${esc(x.rotulo)}${x.tag ? ` <em class="bi-tag">${esc(x.tag)}</em>` : ''}</span>
    <span class="bi-ht"><i style="width:${(x.valor / max * 100).toFixed(1)}%;background:${x.cor || cor}"></i></span>
    <span class="bi-hv">${esc(x.rotuloValor ?? fmtN(x.valor))}</span></div>`).join('')}</div>`;
}
// Colunas (uma série ou cores por faixa ordenada): valor no topo, rótulo embaixo
function biColunas(itens, { cor = 'var(--series-1)', vazio = 'Sem dados.' } = {}) {
  if (!itens.length || !itens.some((x) => x.valor)) return `<p class="vazio">${esc(vazio)}</p>`;
  const max = Math.max(1, ...itens.map((x) => x.valor));
  return `<div class="bi-cols">${itens.map((x) => `<div class="bi-col" ${atrDica(x.tipV ?? fmtN(x.valor), x.tipL ?? x.rotulo)}>
    <span class="bi-cv">${x.valor ? esc(fmtN(x.valor)) : ''}</span>
    <span class="bi-ct"><i style="height:${(x.valor / max * 100).toFixed(1)}%;background:${x.cor || cor}"></i></span>
    <span class="bi-cl">${esc(x.rotulo)}</span></div>`).join('')}</div>`;
}
// Barra empilhada (parte de um todo) com legenda — a legenda traz rótulo, valor e % (identidade nunca só pela cor)
function biEmpilhada(segs, { total = null, legenda = true, alto = false } = {}) {
  segs = segs.filter((s) => s.valor > 0);
  const tot = total ?? segs.reduce((a, s) => a + s.valor, 0);
  if (!tot) return '<p class="vazio">Sem dados.</p>';
  return `<div class="bi-stack${alto ? ' alto' : ''}">${segs.map((s) => `<i style="flex:${s.valor} 1 0;background:${s.cor}" ${atrDica(fmtN(s.valor) + ' (' + pct(s.valor, tot) + ')', s.rotulo)}></i>`).join('')}</div>` +
    (legenda ? `<ul class="bi-leg">${segs.map((s) => `<li><i style="background:${s.cor}"></i><span>${s.icone ? esc(s.icone) + ' ' : ''}${esc(s.rotulo)}</span><b>${fmtN(s.valor)}</b><small>${pct(s.valor, tot)}</small></li>`).join('')}</ul>` : '');
}
// v1.12: colunas empilhadas por categoria (ex.: tipos de audiência), com legenda de totais; a dica traz a composição da coluna
function biColunasPilha(itens, cats, { vazio = 'Sem dados.' } = {}) {
  const tot = (x) => cats.reduce((a, c) => a + (x.v[c.id] || 0), 0);
  if (!itens.length || !itens.some((x) => tot(x))) return `<p class="vazio">${esc(vazio)}</p>`;
  const max = Math.max(1, ...itens.map(tot));
  const cols = itens.map((x) => { const t = tot(x), comp = cats.filter((c) => x.v[c.id]).map((c) => `${c.nome}: ${fmtN(x.v[c.id])}`).join(' · ');
    return `<div class="bi-col" ${atrDica(fmtN(t), (x.tipL || x.rotulo) + (comp ? ' — ' + comp : ''))}>
    <span class="bi-cv">${t ? esc(fmtN(t)) : ''}</span>
    <span class="bi-ct"><span class="bi-pilha${x.esmaecida ? ' esm' : ''}" style="height:${(t / max * 100).toFixed(1)}%">${cats.filter((c) => x.v[c.id]).map((c) => `<i style="flex:${x.v[c.id]} 1 0;background:${c.cor}"></i>`).join('')}</span></span>
    <span class="bi-cl">${esc(x.rotulo)}</span></div>`; }).join('');
  return `<div class="bi-cols${itens.length > 16 ? ' denso' : ''}">${cols}</div>`;
}
const biCartao = (titulo, sub, corpo, extra = '') => `<article class="bi-card"><header><h3>${esc(titulo)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</header>${corpo}${extra}</article>`;

/* ---------- Resumo gráfico ---------- */
const SERIES = (i) => `var(--series-${i})`;
const ORDEM_COMP = ['jec', 'jefaz', 'vfaz', 'familia', 'infancia', 'criminal', 'civel'];   // cor segue a competência (ordem fixa), nunca a posição no ranking
function renderBI(M) {
  const el = $('#biGrid'); if (!el) return;
  const cards = [];
  // 1. Processos por etapa (clique abre o detalhe da etapa)
  const et = FASES.map((f) => M.etapas[f.id]).filter((e) => e.qtd);
  cards.push(biCartao('Processos por etapa', 'Soma dos localizadores em cada etapa · clique para ver o detalhe',
    biBarrasH(et.map((e) => ({ rotulo: e.nome, valor: e.qtd, tag: e.gargalo === 'principal' ? 'gargalo' : e.gargalo ? 'atenção' : '', clicavel: true, attrs: `data-fase="${e.id}" role="button"`,
      tipL: `${e.nome}${e.med != null ? ` · mediana ${fmtN(e.med)} dias parado` : ''}${e.gargalo === 'principal' ? ' · principal gargalo' : ''}`,
      cor: e.sec ? 'var(--series-neutro)' : SERIES(1) })))));
  // 2. Tempo sem movimentação (processos distintos), faixas ordenadas em tons de um só matiz
  const por = new Map(); for (const x of M.D) if (x.p && x.dias != null && !por.has(x.p)) por.set(x.p, x.dias);
  const ds = [...por.values()];
  const FX = [[15, 'até 15 d'], [30, '16–30 d'], [60, '31–60 d'], [90, '61–90 d'], [Infinity, '> 90 d']];
  let ant = -1; const fx = FX.map(([lim, r], i) => { const n = ds.filter((d) => d > ant && d <= lim).length; ant = lim; return { rotulo: r, valor: n, cor: `var(--seq-${i + 1})`, tipL: `sem evento ${r.replace('> ', 'há mais de ').replace(' d', ' dias')} · ${pct(n, ds.length)} dos processos` }; });
  cards.push(biCartao('Tempo sem movimentação', ds.length ? `${fmtN(ds.length)} processos distintos · mediana ${fmtN(quantil(ds, 0.5))} dias desde o último evento` : 'Requer a coleta detalhada por processo',
    biColunas(fx, { vazio: 'Requer a coleta detalhada por processo.' })));
  // 3. Acervo por competência (ou situação processual)
  if (M.AC && M.AC.multi) {
    const outros = M.AC.lista.filter((g) => !ORDEM_COMP.includes(g.id)).reduce((a, g) => a + g.n, 0);
    const segs = ORDEM_COMP.map((id, i) => { const g = M.AC.lista.find((x) => x.id === id); return g ? { rotulo: g.nome, valor: g.n, cor: SERIES(i + 1) } : null; }).filter(Boolean);
    if (outros) segs.push({ rotulo: 'Outros (cartas precatórias / não identificada)', valor: outros, cor: 'var(--series-neutro)' });
    cards.push(biCartao('Acervo por competência', `${fmtN(M.AC.total)} processos distintos · classe e prefixo dos localizadores`, biEmpilhada(segs, { alto: true })));
  } else {
    const nomes = { conhecimento: 'Conhecimento', execucao: 'Execução / cumprimento', recursal: 'Recursal', encerramento: 'Encerramento', suspenso: 'Suspensos', sinalizador: 'Sinalizadores' };
    const segs = Object.keys(nomes).map((k, i) => ({ rotulo: nomes[k], valor: M.porSit[k] || 0, cor: k === 'sinalizador' ? 'var(--series-neutro)' : SERIES(i + 1) }));
    cards.push(biCartao('Situação processual', M.porSitFonte === 'processos' ? 'Processos distintos · a situação do eproc (suspensão, remessa, baixa) prevalece sobre o localizador' : 'Soma dos localizadores por fase do processo', biEmpilhada(segs, { alto: true })));
  }
  // 4. Conclusões ao magistrado: dentro × acima da referência (CPC, art. 226)
  const tipos = porTipoAto(M.concLocs);
  if (tipos.length) {
    const linhas = tipos.map((t) => { const acima = t.prazo ? t.dias.filter((d) => d > t.prazo).length : 0, dentro = t.prazo ? t.dias.length - acima : t.dias.length, sem = Math.max(0, t.qtd - t.dias.length);
      return `<div class="bi-srow"><span class="bi-hl">${esc(t.nome)}</span>${biEmpilhada([
        { rotulo: t.prazo ? 'Dentro da referência' : 'Lidos', valor: dentro, cor: SERIES(1) },
        { rotulo: `Acima de ${t.prazo} dias`, valor: acima, cor: 'var(--st-critico)' },
        { rotulo: 'Sem data de inclusão lida', valor: sem, cor: 'var(--series-neutro)' }], { legenda: false })}<span class="bi-hv">${fmtN(t.qtd)}</span></div>`; }).join('');
    cards.push(biCartao('Conclusões ao magistrado', `${fmtN(tipos.reduce((a, t) => a + t.qtd, 0))} processos · tempo no localizador × referência do CPC, art. 226 (dias úteis)`,
      `<div class="bi-stackrows">${linhas}</div><ul class="bi-leg mini"><li><i style="background:${SERIES(1)}"></i><span>Dentro da referência</span></li><li><i style="background:var(--st-critico)"></i><span>▲ Acima da referência</span></li><li><i style="background:var(--series-neutro)"></i><span>Sem data lida</span></li></ul>`));
  }
  // 5. Audiências por semana: até 8 semanas para trás (audiências da pauta já ocorridas, em cinza) e da semana atual até a da
  // última audiência designada (no mínimo 12 e no máximo 26 semanas para a frente)
  const AS = dadosAudSemana(M);   // v1.33: cálculo separado, usado também na imagem do relatório
  if (AS) {
    const leg = `<ul class="bi-leg mini">${AS.cats.map((t) => `<li><i style="background:${t.cor}"></i><span>${esc(t.nome)}</span><b>${fmtN(AS.totF[t.id] || 0)}</b>${AS.totP[t.id] ? `<small>+${fmtN(AS.totP[t.id])} já ocorridas</small>` : ''}</li>`).join('')}</ul>`;
    cards.push(biCartao('Audiências por semana', AS.sub,
      biColunasPilha(AS.sem.map((x, i) => ({ rotulo: i % AS.passo ? '\u00a0' : AS.dm(x.ini), v: x.v, esmaecida: x.pas,
        tipL: `semana de ${AS.dm(x.ini)}${x.pas ? ' (já ocorridas)' : ''}` })), AS.cats, { vazio: `Nenhuma audiência entre ${AS.dm(AS.ini)} e ${AS.dm(AS.fimJan)}.` }) + leg));
  }
  // 6. Orientações à Unidade por prioridade e conferência cruzada (status: sempre com ícone e rótulo)
  const nP = (p) => M.OR.filter((x) => x.prio === p).length;
  const nC = (s) => M.CF.filter((r) => r.status === s).length;
  cards.push(biCartao('Pontos de atenção', `${fmtN(M.OR.length)} orientações sugeridas · ${fmtN(M.CF.length)} indicadores conferidos em mais de uma fonte`,
    `<h4 class="bi-h4">Orientações por prioridade</h4>` + biEmpilhada([{ rotulo: 'Alta', icone: '▲', valor: nP('alta'), cor: 'var(--st-critico)' }, { rotulo: 'Média', icone: '●', valor: nP('media'), cor: 'var(--st-serio)' }, { rotulo: 'Baixa', icone: '▼', valor: nP('baixa'), cor: 'var(--st-baixo)' }]) +
    `<h4 class="bi-h4">Conferência cruzada dos números</h4>` + biEmpilhada([{ rotulo: 'Confere', icone: '✔', valor: nC('ok'), cor: 'var(--st-bom)' }, { rotulo: 'Diverge', icone: '✖', valor: nC('div'), cor: 'var(--st-critico)' }, { rotulo: 'Atenção', icone: '!', valor: nC('atencao'), cor: 'var(--st-alerta)' }, { rotulo: 'Sem fonte para cruzar', icone: '—', valor: nC('na'), cor: 'var(--series-neutro)' }]),
    `<a class="bi-link" href="#cardOrient">Ver orientações →</a>`));
  el.innerHTML = cards.join('');
  $('#biNota').textContent = `Resumo gráfico da coleta de ${new Date(st.coleta.coletadoEm).toLocaleString('pt-BR')}. Passe o mouse (ou use Tab) sobre as barras para ver os valores; os números completos estão nas seções abaixo.`;
}

/* ---------- Navegação lateral (seções visíveis) ---------- */
const GRUPOS_NAV = [
  ['Visão geral', ['cardDist', 'cardBI', 'cardSit', 'cardOrient', 'cardConf', 'cardFluxo', 'cardEtapas']],
  ['Gabinete e pessoas', ['cardConc', 'cardProd', 'cardPessoas', 'cardLeigo', 'cardSec']],
  ['Competência', ['cardComp', 'cardReq', 'cardAlv']],
  ['Audiências', ['cardAud', 'cardAgenda', 'cardPauta']],
  ['Acervo e organização', ['cardTempo', 'cardLitig', 'cardAuto', 'cardLoc', 'cardAntigos']],
  ['Relatório', ['cardRel', 'cardDiag']]
];
let obsNav = null;
function renderNav() {
  const nav = $('#nav'); if (!nav) return;
  const tit = (id) => { const s = document.getElementById(id); if (!s || s.hidden) return null; const h = s.querySelector('h2'); return h ? h.textContent.trim() : null; };
  nav.innerHTML = GRUPOS_NAV.map(([g, ids]) => { const it = ids.map((id) => [id, tit(id)]).filter((x) => x[1]);
    return it.length ? `<div class="nav-g"><span>${esc(g)}</span>${it.map(([id, t]) => `<a href="#${id}" data-nav="${id}">${esc(t)}</a>`).join('')}</div>` : ''; }).join('');
  if (obsNav) obsNav.disconnect();
  obsNav = new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { nav.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.nav === e.target.id)); }
  }, { rootMargin: '-20% 0px -70% 0px' });
  nav.querySelectorAll('a').forEach((a) => { const s = document.getElementById(a.dataset.nav); if (s) obsNav.observe(s); });
}

/* ---------- v1.33: Audiências por semana — dados (card do resumo gráfico e imagem do relatório) ---------- */
// até 8 semanas para trás (audiências da pauta já ocorridas, esmaecidas) e da semana atual até a da última audiência
// designada (no mínimo 12 e no máximo 26 semanas para a frente), cada semana separada por tipo de audiência
function dadosAudSemana(M) {
  if (!M.AG || !M.AG.total) return null;
  const SEM = 7 * 864e5, s0 = segunda(HOJE);
  const pas = ((M.P && M.P.passadas) || []).filter((x) => x.data && x.data < HOJE);
  const recuo = pas.length ? Math.min(8, Math.max(0, Math.ceil((s0 - segunda(pas.reduce((a, x) => (x.data < a ? x.data : a), pas[0].data))) / SEM))) : 0;
  const ultS = M.AG.ult ? Math.floor((segunda(M.AG.ult) - s0) / SEM) + 1 : 12;
  const nF = Math.min(26, Math.max(12, ultS)), ini = new Date(s0.getTime() - recuo * SEM), nS = recuo + nF;
  const pasT = (M.AG.passadas && M.AG.passadas.length ? M.AG.passadas : pas.map((x) => ({ data: x.data, tipo: tipoAudTexto(x.tipo) || 'outra' }))).filter((x) => x.data && x.data < HOJE);
  const sem = Array.from({ length: nS }, (_, i) => ({ ini: new Date(ini.getTime() + i * SEM), v: {}, pas: i < recuo }));
  const somaT = (o, t) => { o[t] = (o[t] || 0) + 1; };
  const totF = {}, totP = {};
  let depois = 0, pasN = 0;
  for (const x of M.AG.itens) { const d = x.data; if (!d || d < s0) continue; const i = recuo + Math.floor((segunda(d) - s0) / SEM); const t = x.tipo || 'outra'; if (i < nS) { somaT(sem[i].v, t); somaT(totF, t); } else depois++; }
  for (const x of pasT) { const i = Math.floor((segunda(x.data) - ini) / SEM); if (i >= 0 && i < recuo) { somaT(sem[i].v, x.tipo || 'outra'); somaT(totP, x.tipo || 'outra'); pasN++; } }
  const dm = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const fimJan = new Date(s0.getTime() + nF * SEM - 864e5);
  const passo = Math.max(1, Math.ceil(nS / 12));   // muitas colunas: rótulo a cada “passo” semanas
  const cats = TIPOS_AUD.filter((t) => totF[t.id] || totP[t.id]);
  const sub = `${fmtN(M.AG.total)} audiências futuras · última em ${M.AG.ult ? M.AG.ult.toLocaleDateString('pt-BR') : '—'} · semanas de ${dm(ini)} a ${dm(fimJan)} · por tipo` +
    (recuo ? ` · colunas esmaecidas: ${fmtN(pasN)} audiência(s) da pauta já ocorridas (realizadas, canceladas ou redesignadas)` : '') +
    (depois ? ` · ${fmtN(depois)} audiência(s) depois de ${dm(fimJan)} não aparecem no gráfico` : '');
  return { sem, cats, totF, totP, recuo, pasN, depois, ini, fimJan, passo, dm, sub };
}
// imagem (PNG) do gráfico, em fundo branco, para o relatório impresso e o Word
function imagemAudSemana(M, AS = dadosAudSemana(M)) {
  if (!AS || !AS.cats.length) return null;
  const W = 1200, H = 470, mL = 24, mR = 24, mT = 34, baseY = 360, cv = document.createElement('canvas');
  cv.width = W; cv.height = H; const g = cv.getContext('2d'); if (!g) return null;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const tot = (x) => AS.cats.reduce((a, c) => a + (x.v[c.id] || 0), 0);
  const max = Math.max(1, ...AS.sem.map(tot)), n = AS.sem.length, larg = (W - mL - mR) / n, bw = Math.max(6, Math.min(34, larg * 0.62));
  g.strokeStyle = '#c9ced6'; g.lineWidth = 1; g.beginPath(); g.moveTo(mL, baseY + 0.5); g.lineTo(W - mR, baseY + 0.5); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  AS.sem.forEach((x, i) => {
    const cx = mL + larg * i + larg / 2, t = tot(x);
    let y = baseY;
    g.globalAlpha = x.pas ? 0.38 : 1;
    for (const c of AS.cats) { const v = x.v[c.id] || 0; if (!v) continue; const h = v / max * (baseY - mT - 18); g.fillStyle = c.cor; g.fillRect(cx - bw / 2, y - h, bw, h); y -= h; }
    g.globalAlpha = 1;
    if (t) { g.fillStyle = '#1b1c1f'; g.font = 'bold 15px Arial, sans-serif'; g.fillText(fmtN(t), cx, y - 6); }
    if (!(i % AS.passo)) { g.fillStyle = '#4a4f57'; g.font = '13px Arial, sans-serif'; g.fillText(AS.dm(x.ini), cx, baseY + 20); }
  });
  // legenda
  let lx = mL, ly = baseY + 58; g.textAlign = 'left'; g.font = '15px Arial, sans-serif';
  for (const c of AS.cats) {
    const txt = `${c.nome}: ${fmtN(AS.totF[c.id] || 0)}${AS.totP[c.id] ? ` (+${fmtN(AS.totP[c.id])} já ocorridas)` : ''}`;
    const tw = g.measureText(txt).width;
    if (lx + 22 + tw > W - mR) { lx = mL; ly += 26; }
    g.fillStyle = c.cor; g.fillRect(lx, ly - 12, 14, 14); g.fillStyle = '#1b1c1f'; g.fillText(txt, lx + 22, ly); lx += 22 + tw + 30;
  }
  if (AS.recuo) { g.fillStyle = '#6b7079'; g.font = 'italic 13px Arial, sans-serif'; g.fillText('Colunas esmaecidas: audiências da pauta já ocorridas.', mL, Math.min(H - 10, ly + 28)); }
  try { return cv.toDataURL('image/png'); } catch (_) { return null; }
}
