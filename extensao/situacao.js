/* v0.39: Situação processual do eproc como dado primário.
   Fonte 1 (preferida): Relatório Geral filtrado por cada opção do campo “Situação” (contagem e números dos processos).
   Fonte 2 (quando o Relatório Geral não responde à pesquisa automática): coluna “Situação” da Lista de Processos
   por Localizador, lida na coleta detalhada (só alcança processos que estão em algum localizador do órgão).
   Depois, cruza a situação de cada processo com os localizadores em que ele está.
   Regra: a situação processual prevalece sobre o localizador (ex.: suspensos = situação de suspensão no eproc). */

const GRUPOS_SIT = [
  // v0.40: inclui as abreviações do eproc, ex.: “SUSP/SOBR-Aguarda dec.Inst.Sup”, “SUSP/SOBR-P.Decisão Judicial”
  { id: 'suspenso', nome: 'Suspensão / sobrestamento', rx: /suspens|sobrest|(^|[^a-z])susp([^a-z]|$)|(^|[^a-z])sobr([^a-z]|$)/ },
  { id: 'baixa', nome: 'Baixa / arquivamento', rx: /baix|arquiv|findo|elimina/ },
  { id: 'remetido', nome: 'Remetido a outra instância', rx: /remetid|remessa/ },
  { id: 'conclusao', nome: 'Conclusão (aguarda despacho, decisão ou sentença)', rx: /conclus|aguarda (despacho|decis|senten)/ },
  { id: 'inicial', nome: 'Autuação / verificação inicial', rx: /autuad|prevenc|digitaliza|migrac/ },
  { id: 'movimento', nome: 'Em tramitação (movimento e demais)', rx: /[\s\S]/ }
];
const GRUPO_SIT = Object.fromEntries(GRUPOS_SIT.map((g) => [g.id, g]));
const grupoSituacao = (txt) => { const n = norm(String(txt || '').split(' / ')[0]); return n ? GRUPOS_SIT.find((g) => g.rx.test(n)).id : null; };
// Nome da situação como o eproc mostra (sem espaços duplicados)
const nomeSit = (s) => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();

function situacaoProcessual(c, Dall) {
  const rg = c.relGeral && c.relGeral.situacoes;
  const porProc = new Map();   // processo → { situacao, grupo }
  const cont = new Map();      // situação → quantidade
  let fonte = null, nota = '', comNumeros = false;
  if (rg && rg.ok && rg.itens && rg.itens.length) {
    fonte = 'rg';
    for (const it of rg.itens) {
      const s = nomeSit(it.situacao);
      cont.set(s, (cont.get(s) || 0) + (it.registros || 0));
      for (const p of it.processos || []) porProc.set(p, { situacao: s, grupo: grupoSituacao(s) });
    }
    comNumeros = porProc.size > 0;
    nota = `Fonte: Relatório Geral do eproc, filtro “Situação” (${fmtN(rg.consultadas)} consulta(s), ${fmtN(rg.itens.length)} situação(ões) com processos; baixas e arquivamentos não são consultados um a um).`;
  }
  // v0.57: o total de ativos é o que a tela do Relatório Geral informa (também quando linhas se repetem entre páginas)
  const totTela = fonte === 'rg' && rg.fonte && /pela tela/.test(rg.fonte) ? Math.max(rg.total || 0, (c.relGeral.ativos && /pela tela/.test(c.relGeral.ativos.fonte || '') && c.relGeral.ativos.registros) || 0) : 0;
  let notaLista = '';
  // coluna “Situação” da coleta detalhada: fonte principal sem o Relatório Geral; complemento com ele (processos sem número no RG)
  const daLista = new Map();
  for (const x of Dall) if (x.p && x.sit && !daLista.has(x.p)) daLista.set(x.p, nomeSit(x.sit));
  if (!fonte && daLista.size) {
    fonte = 'lista'; comNumeros = true;
    for (const [p, s] of daLista) { porProc.set(p, { situacao: s, grupo: grupoSituacao(s) }); cont.set(s, (cont.get(s) || 0) + 1); }
    nota = 'Fonte: coluna “Situação” da Lista de Processos por Localizador (coleta detalhada), um processo contado uma vez. ' +
      'O Relatório Geral não devolveu resultado à pesquisa automática por Situação' + (rg && rg.motivo && !/não devolveu resultado/.test(rg.motivo) ? ` (${rg.motivo})` : rg ? '' : ' (coleta anterior à v0.39)') +
      '; por isso processos que não estão em nenhum localizador do órgão não entram nesta contagem.';
  } else if (fonte === 'rg' && daLista.size) {
    // processos da lista que o Relatório Geral não trouxe (ex.: baixados, que não são consultados um a um): entram só no cruzamento
    // v0.57: com a leitura do Relatório Geral incompleta (a tela informa mais processos do que os lidos), os ativos da lista que faltaram
    // entram também na contagem por situação, até o total informado pela tela
    const lidosRG = porProc.size, faltam = Math.max(0, Math.max(rg.incompleta && rg.total != null ? rg.total : 0, totTela) - lidosRG);
    let n = 0, somados = 0;
    for (const [p, s] of daLista) if (!porProc.has(p)) {
      const g = grupoSituacao(s), conta = somados < faltam && g !== 'baixa';
      porProc.set(p, { situacao: s, grupo: g, daLista: true, contado: conta }); n++;
      if (conta) { cont.set(s, (cont.get(s) || 0) + 1); somados++; }
    }
    if (somados) notaLista = ` A leitura do Relatório Geral ficou incompleta; ${fmtN(somados)} processo(s) ativo(s) que faltaram foram contados pela coluna “Situação” da Lista de Processos por Localizador.`;
    if (!comNumeros) { comNumeros = true; nota += ' Os números dos processos (para o cruzamento com os localizadores) vêm da coluna “Situação” da coleta detalhada.'; }
    else if (n) nota += ` Para o cruzamento, ${fmtN(n)} processo(s) em localizador que o Relatório Geral não trouxe (ex.: baixados) usam a coluna “Situação” da coleta detalhada.`;
  }
  // v0.40: Relatório Geral gerado pelo usuário na aba do eproc, filtrado só por Situação (captura passiva): prevalece sobre a coluna da lista
  const capS = (st.cap && st.cap.rgSituacao) || {}, capturadas = [];
  for (const cp of Object.values(capS)) {
    if (!cp || !cp.situacoes || !cp.situacoes.length) continue;
    const rotulo = cp.situacoes.map(nomeSit).join(' / '), g = grupoSituacao(cp.situacoes[0]);
    if (fonte === 'rg' && cp.situacoes.every((x) => cont.has(nomeSit(x)))) continue;   // a consulta automática já trouxe essas situações
    capturadas.push({ rotulo, registros: cp.registros, em: cp.em, processos: (cp.processos || []).length });
    for (const p of cp.processos || []) porProc.set(p, { situacao: rotulo, grupo: g, capturado: true });
    if (fonte === 'rg') cont.set(rotulo, cp.registros || 0);
    else if (!fonte) fonte = 'captura';
  }
  if (capturadas.length && fonte !== 'rg') {
    // recontagem pela situação de cada processo; a situação capturada usa o total informado pelo Relatório Geral
    // situações cobertas por uma consulta capturada: vale só a consulta (a coluna da lista pode estar desatualizada)
    const cobertas = new Set(Object.values(capS).flatMap((cp) => (cp && cp.situacoes || []).map(nomeSit)));
    for (const [p, v] of porProc) if (!v.capturado && cobertas.has(v.situacao)) porProc.delete(p);
    cont.clear();
    for (const v of porProc.values()) if (!v.capturado) cont.set(v.situacao, (cont.get(v.situacao) || 0) + 1);
    for (const cp of capturadas) cont.set(cp.rotulo, Math.max(cp.registros || 0, [...porProc.values()].filter((v) => v.situacao === cp.rotulo).length));
    comNumeros = true;
  }
  if (capturadas.length) nota += ` Situação(ões) conferida(s) no Relatório Geral gerado por você na aba do eproc (filtro “Situação”): ${capturadas.map((x) => `${x.rotulo} = ${fmtN(x.registros)} em ${new Date(x.em).toLocaleString('pt-BR')}`).join('; ')}.`;
  if (!fonte) return { fonte: null, motivo: rg && rg.motivo ? rg.motivo : 'sem Relatório Geral por Situação e sem a coluna “Situação” na coleta detalhada', itens: [], porGrupo: {}, porProc, total: 0 };
  const itens = [...cont.entries()].map(([situacao, qtd]) => ({ situacao, grupo: grupoSituacao(situacao), qtd })).sort((a, b) => b.qtd - a.qtd);
  const porGrupo = {}; for (const it of itens) porGrupo[it.grupo] = (porGrupo[it.grupo] || 0) + it.qtd;
  const total = itens.reduce((a, x) => a + x.qtd, 0);
  // v0.44: pesquisa pela tela com leitura parcial das páginas: o total ativo é o informado pelo Relatório Geral
  const ativosRG = fonte === 'rg' && ((rg.total != null && rg.incompleta) || totTela > total) ? Math.max(rg.total || 0, totTela) : null;
  if (fonte === 'rg' && rg.fonte && /pela tela/.test(rg.fonte)) nota = `Fonte: Relatório Geral do eproc, pesquisa feita pela própria tela com todas as situações não baixadas (${fmtN(rg.lidos || 0)} processo(s) lidos em ${fmtN(rg.paginasLidas || 1)} página(s)${rg.incompleta || totTela > (rg.lidos || 0) ? `; a tela informa ${fmtN(Math.max(rg.total || 0, totTela))} — leitura parcial${rg.parada ? ` (${rg.parada})` : ''}` : ''}), situação de cada processo pela coluna “Situação”.` + notaLista;
  return { fonte, nota, capturadas, itens, porGrupo, porProc, comNumeros, total, ativos: ativosRG ?? (total - (porGrupo.baixa || 0)), consultadas: rg ? rg.consultadas : 0, variante: rg ? rg.variante : null, motivoRG: rg && !rg.ok ? (rg.motivo || 'sem resposta') : null };
}

// Situação (para os botões do fluxo) de um processo: a situação do eproc prevalece; depois classe e localizadores
const PRIO_SIT = ['execucao', 'recursal', 'encerramento', 'conhecimento', 'suspenso', 'sinalizador'];
function situacaoFinal(S, p, linhas) {
  const g = S && S.porProc.get(p) ? S.porProc.get(p).grupo : null;
  if (g === 'suspenso') return 'suspenso';
  if (g === 'remetido') return 'recursal';
  if (g === 'baixa') return 'encerramento';
  const cand = new Set((linhas || []).map(situacaoProc));
  // com a situação do eproc conhecida e sem suspensão, localizador de suspensão não faz o processo “suspenso”
  if (g) { cand.delete('suspenso'); if (!cand.size) cand.add('conhecimento'); }
  if (cand.size > 1) cand.delete('sinalizador');
  return PRIO_SIT.find((k) => cand.has(k)) || 'conhecimento';
}

// Cruzamento: situação de cada processo × localizadores em que está
function cruzarSituacao(S, M) {
  const out = { ok: false, checagens: [] };
  if (!S || !S.fonte || !S.comNumeros) return out;
  const locs = st.locsDoProc || new Map();
  const temLista = locs.size > 0;
  const usaConclusao = (S.porGrupo.conclusao || 0) > 0;
  const chk = {};
  const def = (id, prio, titulo, orient) => { chk[id] = { id, prio, titulo, orient, procs: [] }; };
  def('suspSemLoc', 'media', 'Situação de suspensão no eproc, sem localizador de suspensão', 'O processo está suspenso/sobrestado no eproc, mas não está em localizador de suspensão: incluir no localizador de suspensão/sobrestamento da Unidade (com o motivo e a data de retomada) e retirar dos localizadores de etapas ativas.');
  def('locSuspSemSit', 'alta', 'Em localizador de suspensão, sem situação de suspensão no eproc', 'O localizador indica suspensão, mas a situação processual não: se a suspensão foi determinada, lançar o evento de suspensão/sobrestamento (a situação muda no eproc); se já terminou, retirar do localizador de suspensão e dar andamento.');
  def('baixaEmLoc', 'media', 'Situação de baixa/arquivamento ainda em localizador', 'Processo baixado/arquivado continua em localizador do órgão: retirar do localizador (ou conferir se a baixa foi lançada por engano).');
  def('remetidoEmLoc', 'baixa', 'Remetido a outra instância e em localizador de etapa ativa da Unidade', 'O processo consta como remetido (ex.: Turma Recursal/Tribunal), mas está em localizador de etapa ativa: conferir se a remessa foi concluída e ajustar o localizador (aguardando retorno da instância superior).');
  if (usaConclusao) {
    def('concSemGab', 'media', 'Situação de conclusão no eproc, fora de localizador de gabinete', 'A situação indica conclusão, mas o processo não está em localizador de gabinete (G): incluir no (G) do tipo do ato ou, se não está mais concluso, regularizar.');
    def('gabSemConc', 'baixa', 'Em localizador de gabinete, sem situação de conclusão no eproc', 'Está no gabinete, mas a situação processual não é de conclusão: conferir se falta lançar a conclusão ou retirar o localizador de gabinete.');
  }
  if (S.fonte === 'rg' && temLista && M.A && M.A.detCompleta) def('semLoc', 'media', 'Processo ativo sem nenhum localizador do órgão', 'O processo não está em nenhum localizador do órgão: incluir no localizador da etapa atual, para que não fique fora do controle da Unidade.');
  const todos = new Set([...S.porProc.keys(), ...locs.keys()]);
  for (const p of todos) {
    const sit = S.porProc.get(p), ls = locs.get(p) || [], fs = ls.map(faseDe);
    const g = sit ? sit.grupo : null;
    if (!sit) continue;   // processo sem situação conhecida (ex.: baixa não consultada no Relatório Geral)
    const item = { p, situacao: sit.situacao, locs: ls };
    if (g === 'suspenso' && temLista && !fs.includes('suspenso')) chk.suspSemLoc.procs.push(item);
    if (g !== 'suspenso' && fs.includes('suspenso')) chk.locSuspSemSit.procs.push(item);
    if (g === 'baixa' && ls.length) chk.baixaEmLoc.procs.push(item);
    if (g === 'remetido' && fs.some((f) => !['recurso', 'suspenso', 'outros'].includes(f))) chk.remetidoEmLoc.procs.push(item);
    // v0.41: “gabinete” = localizadores de conclusão ao magistrado (mesma regra da seção “Conclusões ao magistrado”)
    const gab = ls.some(ehConclusao);
    if (chk.concSemGab && g === 'conclusao' && temLista && !gab) chk.concSemGab.procs.push(item);
    if (chk.gabSemConc && g !== 'conclusao' && gab) chk.gabSemConc.procs.push(item);
    if (chk.semLoc && g !== 'baixa' && !ls.length && !sit.daLista) chk.semLoc.procs.push(item);
  }
  out.ok = true; out.temLista = temLista; out.usaConclusao = usaConclusao;
  out.checagens = Object.values(chk);
  // localizadores de suspensão × situação: resumo para o card e para a conferência cruzada
  const locSusp = M.L ? M.L.itens.filter(([n]) => faseDe(n) === 'suspenso') : [];
  out.suspensos = { situacao: S.porGrupo.suspenso || 0, localizadores: locSusp.reduce((a, [, q]) => a + q, 0), locs: locSusp.map(([n, q]) => ({ nome: n, qtd: q })) };
  return out;
}

function renderSituacao(M) {
  const S = M.SP, X = M.SX, card = $('#cardSit');
  if (!card) return;
  if (!S || !S.fonte) {
    card.hidden = false;
    $('#notaSit').textContent = `Situação processual indisponível nesta coleta: ${S ? S.motivo : 'sem dados'}. Faça uma nova coleta (versão 0.39 ou posterior) com a “Coleta detalhada por processo” ligada.`;
    $('#sitTiles').innerHTML = ''; $('#sitTab').innerHTML = ''; $('#sitCruz').innerHTML = '';
    return;
  }
  card.hidden = false;
  $('#notaSit').textContent = S.nota + ' A situação processual prevalece sobre o localizador nas contagens do painel (suspensos, baixados e remetidos); os localizadores são conferidos em seguida.';
  const cap0 = st.cap && st.cap.rgSemFiltro;
  const tiles = [['Processos ativos (situação)', S.ativos, (S.fonte === 'rg' ? 'todas as situações, sem baixa/arquivamento' : 'processos em localizador, sem baixa/arquivamento') +
    (S.fonte !== 'rg' && cap0 && cap0.registros != null ? ` · Relatório Geral sem filtros (gerado por você em ${new Date(cap0.em).toLocaleDateString('pt-BR')}): ${fmtN(cap0.registros)}` : ''), true]];
  for (const g of GRUPOS_SIT) if (g.id !== 'movimento' && (S.porGrupo[g.id] || g.id === 'suspenso')) tiles.push([g.nome, S.porGrupo[g.id] || 0, g.id === 'suspenso' && X && X.suspensos ? `nos localizadores de suspensão: ${fmtN(X.suspensos.localizadores)}` : '', false, g.id === 'suspenso']);
  if (S.porGrupo.movimento) tiles.push([GRUPO_SIT.movimento.nome, S.porGrupo.movimento, '', false]);
  $('#sitTiles').innerHTML = tiles.map(([l, v, s, princ, urg]) => `<div class="lg-et${princ ? ' lg-princ' : ''}${urg && X && X.suspensos && X.suspensos.situacao !== X.suspensos.localizadores ? ' lg-urg' : ''}"><div class="l">${esc(l)}</div><div class="v">${fmtN(v)}</div><div class="s">${esc(s)}</div></div>`).join('');
  $('#sitTab').innerHTML = `<thead><tr><th>Situação no eproc</th><th>Grupo</th><th class="r">Processos</th><th class="r">%</th></tr></thead><tbody>` +
    S.itens.map((it) => `<tr><td>${esc(it.situacao)}</td><td>${esc(GRUPO_SIT[it.grupo].nome)}</td><td class="r">${fmtN(it.qtd)}</td><td class="r">${pct(it.qtd, S.total)}</td></tr>`).join('') +
    `<tr class="tot"><td><b>Total</b></td><td></td><td class="r"><b>${fmtN(S.total)}</b></td><td></td></tr></tbody>`;
  if (!X || !X.ok) { $('#sitCruz').innerHTML = '<p class="vazio">Cruzamento com os localizadores indisponível: faltam os números dos processos por situação.</p>'; return; }
  const linhas = X.checagens.map((ch, i) => {
    st.listas['sit' + i] = ch.procs.map((x) => x.p);
    const porLoc = new Map(); for (const x of ch.procs) for (const l of x.locs.length ? x.locs : ['(sem localizador)']) porLoc.set(l, (porLoc.get(l) || 0) + 1);
    const top = [...porLoc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, n]) => `${esc(nomeLoc(l))} (${fmtN(n)})`).join('; ');
    const sits = new Map(); for (const x of ch.procs) sits.set(x.situacao, (sits.get(x.situacao) || 0) + 1);
    return `<tr><td><b>${esc(ch.titulo)}</b>${ch.procs.length ? `<br><span class="nota0">Situações: ${[...sits.entries()].slice(0, 3).map(([s, n]) => `${esc(s)} (${fmtN(n)})`).join('; ')}${top ? ` · Localizadores: ${top}` : ''}</span>` : ''}</td>
      <td class="r">${ch.procs.length ? `<span class="pill ${ch.prio === 'alta' ? 'crit' : 'sev-att2'}">${fmtN(ch.procs.length)}</span>` : '<span class="pill ok">0</span>'}</td>
      <td>${ch.procs.length ? esc(ch.orient) : 'Situação e localizador coincidem.'}${ch.procs.length ? `<br><button type="button" class="btn btn-s btn-sec" data-copiar="sit${i}">${fmtN(ch.procs.length)} processo(s) · copiar números</button>` : ''}</td></tr>`;
  }).join('');
  $('#sitCruz').innerHTML = `<h3 class="sub">Cruzamento: situação processual × localizadores</h3>
    <p class="nota">Para cada processo, a situação no eproc (dado primário) é comparada com os localizadores em que ele está.${X.usaConclusao ? '' : ' A Unidade não usa as situações de conclusão (os conclusos ficam em “MOVIMENTO”); por isso os conclusos são conferidos pelos eventos, na seção de conclusões.'}${X.temLista ? '' : ' Sem a coleta detalhada, não há como saber os localizadores de cada processo.'}</p>
    <div class="sx"><table><thead><tr><th>Conferência</th><th class="r">Processos</th><th>Orientação</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
}
