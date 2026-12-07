/* Relatório da Unidade: dados do painel + texto final editável (v1.29: determinações e recomendações à Unidade; v1.34: título “Correição - eproc”).
   Usa as funções e o estado de painel.js (carregado antes). Nada sai do navegador: o relatório é
   impresso/salvo pelo próprio usuário. */

const somaQtd = (lst) => lst.reduce((a, x) => a + x.qtd, 0);
const dd = (d) => new Date(d).toLocaleDateString('pt-BR');
const plural = (n, s, p) => `${fmtN(n)} ${n === 1 ? s : p}`;

// Números consolidados usados pelo texto e pelas tabelas do relatório
function metricasRelatorio(M) {
  const c = st.coleta, A = M.A, Lt = M.L ? contarTipos(M.L) : null;
  const etapas = FASES.map((f) => M.etapas[f.id]).filter((e) => e.qtd);
  const princ = etapas.find((e) => e.gargalo === 'principal');
  const garg2 = etapas.find((e) => e.gargalo === 'sim');
  // conclusões
  const tipos = porTipoAto(M.concLocs);
  const concProcs = tipos.flatMap((t) => t.procs);
  const acimaConc = tipos.filter((t) => t.prazo).map((t) => ({ t, n: t.dias.filter((d) => d > t.prazo).length })).filter((x) => x.n);
  const pessoais = M.concLocs.filter((l) => tipoLoc(l.nome) === 'pessoal');
  const concMax = concProcs.filter((p) => p.d != null).sort((a, b) => b.d - a.d)[0];
  // leigos
  const lim = M.limiarLeigo ? M.limiarLeigo.dias : 30;
  const qL = (e) => somaQtd(M.leigoLocs.filter((x) => x.est === e));
  const comL = M.leigoLocs.filter((x) => x.est === 'com').flatMap((x) => x.procs.map((p) => ({ ...p, d: p.diasLoc ?? p.diasU }))).filter((p) => p.d != null);
  const leigo = { com: qL('com'), remeter: qL('remeter'), homolog: qL('homolog'), cumprir: qL('cumprir'), lim,
    acima: comL.filter((p) => p.d > lim).length, dobro: comL.filter((p) => p.d > lim * 2).length, med: quantil(comL.map((p) => p.d), 0.5), max: comL.length ? Math.max(...comL.map((p) => p.d)) : null };
  // alvarás
  const alv = Object.fromEntries(EST_ALV.map((e) => { const ls = M.alvLocs.filter((l) => l.est === e.id); const dl = ls.flatMap((l) => l.procs.map((p) => p.diasLoc ?? p.diasU)).filter((d) => d != null);
    return [e.id, { nome: e.nome, qtd: somaQtd(ls), med: quantil(dl, 0.5), max: dl.length ? Math.max(...dl) : null }]; }));
  const alvUrg = somaQtd(M.alvLocs.filter((l) => l.urgente));
  // audiências
  const audPorResp = RESP.map((r) => { const ls = M.audLocs.filter((x) => x.resp === r.id); return { nome: r.nome, id: r.id, qtd: somaQtd(ls), comData: ls.reduce((a, x) => a + x.comData, 0), prox30: ls.reduce((a, x) => a + x.prox30, 0) }; }).filter((x) => x.qtd);
  const pautar = M.audLocs.filter((x) => /pautar|designar/i.test(norm(x.nome)));
  const pautarSemData = pautar.reduce((a, x) => a + Math.max(0, x.lidos - x.comData), 0);
  // automação
  const R = M.R;
  const grpTeste = R ? [...new Set(R.regras.filter((r) => /teste|monitoramento|aprimora/i.test(r.grupo)).map((r) => r.grupo))] : [];
  const regrasTeste = R ? R.regras.filter((r) => /teste|monitoramento|aprimora/i.test(r.grupo)).length : 0;
  const semGrupo = R ? R.regras.filter((r) => !r.grupo).length : 0;
  // localizadores
  const itens = M.L ? M.L.itens : [];
  const pequenos = itens.filter(([, q]) => q > 0 && q <= 2).length;
  const erros = itens.filter(([n]) => /erro/i.test(norm(n)));
  const topLocs = [...itens].sort((a, b) => b[1] - a[1]).slice(0, 10);
  // tempos
  const dAll = M.D.filter((x) => x.dias != null).map((x) => x.dias);
  // v0.57: com a consulta do Relatório Geral (“Sem movimentação nos últimos (dias)” = 60), vale o número do eproc
  const P60 = M.P60 && M.P60.n != null ? M.P60 : null;
  const parados60 = P60 ? P60.n : dAll.filter((d) => d > 60).length;
  const dil = M.etapas.diligencias;
  return { c, A, Lt, etapas, princ, garg2, tipos, concProcs, acimaConc, pessoais, concMax, leigo, alv, alvUrg, audPorResp, pautar, pautarSemData,
    R, grpTeste, regrasTeste, semGrupo, itens, pequenos, erros, topLocs, dAll, parados60, P60, dil,
    ativos: M.ativosTopo ? M.ativosTopo.valor : M.S && M.S.fonte === 'rg' ? M.S.ativos : (A.det ?? A.eproc), total: M.total, concTotal: somaQtd(M.concLocs) };
}

/* ---------- Texto final (gerado a partir dos dados; o usuário edita) ---------- */
function gerarTextoRelatorio(M) {
  const m = metricasRelatorio(M);
  const li = (t) => `<li>${t}</li>`;
  const fatos = [], atencao = [], orient = [], plano = [];
  const data = dd(m.c.coletadoEm);

  // 1. Situação constatada (fatos) — v1.06: texto objetivo; fontes e critérios de cálculo vão para as “Referências técnicas”
  const CP = M.CP, RQ = M.RQ, T = M.T, Dd = T.dur, P = M.P, E = T.durEv, AG = M.AG, CA = M.CA.filter((l) => l.lidos), CC = M.CC;
  const TA = M.TA, PS = M.PS, LG = M.LG, CR = M.concResumo || {};
  const divAud = CA.reduce((a, l) => a + l.divergentes.length, 0), lidAud = CA.reduce((a, l) => a + l.lidos, 0);
  const audPP = M.CA.fonte === 'pauta';
  const CFd = M.CF.filter((r) => r.status === 'div' || r.status === 'atencao');
  const top = [...m.etapas].filter((e) => e.id !== 'outros').sort((a, b) => b.qtd - a.qtd).slice(0, 3);
  // acervo
  if (m.ativos != null) fatos.push(li(`Acervo de <b>${fmtN(m.ativos)}</b> processos ativos em ${data}${M.AC && M.AC.multi ? ` (${M.AC.lista.map((g) => `${esc(g.nome.toLowerCase())} ${fmtN(g.n)}`).join('; ')})` : ''}.`));
  if (M.SP && M.SP.fonte) fatos.push(li(`Situação processual: ${GRUPOS_SIT.filter((g) => M.SP.porGrupo[g.id]).map((g) => `${esc(g.nome.toLowerCase())} ${fmtN(M.SP.porGrupo[g.id])}`).join('; ')}.`));
  if (T.maisAntigo) fatos.push(li(`Processo ativo mais antigo autuado há ${fmtN(T.maisAntigo.idade)} dias${emAnos(T.maisAntigo.idade)}; idade média do acervo de ${fmtN(T.mediaIdade)} dias.`));
  if (m.parados60) fatos.push(li(`${fmtN(m.parados60)} processos sem movimentação há mais de 60 dias.`));
  if (M.PR && M.PR.n) fatos.push(li(`${fmtN(M.PR.n)} processo(s) com prioridade de tramitação (${M.PR.valores.slice(0, 4).map(([v, q]) => `${esc(v)} ${fmtN(q)}`).join('; ')})${M.PR.parados60 && M.PR.parados60.length ? `, dos quais ${fmtN(M.PR.parados60.length)} sem movimentação há mais de 60 dias` : ''}.`));
  if (top.length) fatos.push(li(`Etapas com maior volume: ${top.map((e) => `${esc(e.nome)} (${fmtN(e.qtd)}${e.med != null ? `; mediana de ${fmtN(e.med)} dias úteis` : ''})`).join('; ')}.${m.princ ? ` Principal gargalo: <b>${esc(m.princ.nome)}</b>.` : ''}`));
  // conclusões
  if (CR.sit || m.concTotal) {
    const ts = CR.tempoSit, foraG = M.CFx && M.CFx.abertaForaGab ? M.CFx.abertaForaGab.length : 0;
    fatos.push(li(`Conclusos ao magistrado: <b>${fmtN(CR.sit != null ? CR.sit : m.concTotal)}</b> processo(s)${ts && ts.n ? `, há ${fmtN(ts.media)} dias úteis em média (mais antigo: ${fmtN(ts.max)} dias úteis)` : ''}${m.tipos.length ? `; por tipo: ${m.tipos.map((t) => `${esc(t.nome.toLowerCase())} ${fmtN(t.qtd)}`).join('; ')}` : ''}${foraG ? `; <b>${fmtN(foraG)} fora de localizador de gabinete</b>` : ''}.`));
    if (m.acimaConc.length) fatos.push(li(`Conclusos acima do prazo de referência (CPC, art. 226): ${m.acimaConc.map((x) => `${fmtN(x.n)} ${esc(x.t.nome.toLowerCase())} (mais de ${x.t.prazo} dias úteis)`).join('; ')}.`));
    if (m.pessoais.length) fatos.push(li(`${fmtN(somaQtd(m.pessoais))} processo(s) conclusos em localizador com nome de pessoa, sem indicação do tipo do ato.`));
  }
  if (TA.conc.geral.n) fatos.push(li(`Tempo médio entre a conclusão e o ato do magistrado (últimos 12 meses): <b>${fmtN(TA.conc.geral.media)} dias úteis</b> (mediana ${fmtN(TA.conc.geral.mediana)}).`));
  if (M.SX && M.SX.ok) { const chs = M.SX.checagens.filter((ch) => ch.procs.length && ch.id !== 'concSemGab');
    if (chs.length) fatos.push(li(`Localizadores que não correspondem à situação processual: ${chs.map((ch) => `${esc(ch.titulo.toLowerCase())} (${fmtN(ch.procs.length)})`).join('; ')}.`)); }
  // juízes leigos, alvarás, requisições
  if (M.leigoLocs.length || TA.leigo.geral.n) fatos.push(li(`Juízes leigos: ${fmtN(m.leigo.com)} processo(s) com o juiz leigo${m.leigo.acima ? ` (${fmtN(m.leigo.acima)} há mais de ${m.leigo.lim} dias úteis)` : ''}; ${fmtN(m.leigo.homolog)} devolvido(s) para homologação${TA.leigo.geral.n ? `; tempo médio com o juiz leigo de ${fmtN(TA.leigo.geral.media)} dias úteis` : ''}.`));
  if (M.alvLocs.length) fatos.push(li(`Alvarás e depósitos: ${EST_ALV.filter((e) => m.alv[e.id].qtd).map((e) => `${esc(m.alv[e.id].nome.toLowerCase())} ${fmtN(m.alv[e.id].qtd)}${m.alv[e.id].med != null ? ` (mediana ${fmtN(m.alv[e.id].med)} dias úteis)` : ''}`).join('; ')}${m.alvUrg ? `; ${fmtN(m.alvUrg)} urgente(s)` : ''}.`));
  if (RQ && RQ.ativo) { const q = (id) => somaQtd(RQ.locs.filter((l) => l.est === id));
    fatos.push(li(`Precatórios e RPV: ${RQ.locs.length ? EST_REQ.filter((e) => q(e.id)).map((e) => `${esc(e.nome.toLowerCase())} ${fmtN(q(e.id))}`).join('; ') : 'a Unidade não tem localizador próprio'}${RQ.rpvAcima.length ? `; ${fmtN(RQ.rpvAcima.length)} RPV aguardando pagamento há mais de ${RQ.LIM_RPV} dias` : ''}.`)); }
  for (const k of (M.CT || []).filter((k) => k.qtd && k.limite)) fatos.push(li(`${esc(k.nome)}: ${fmtN(k.qtd)} processo(s); ${fmtN(k.acima.length)} há mais de ${k.limite} dias.`));
  // audiências
  if (P.itens.length || AG.total) fatos.push(li(`Audiências: ${fmtN(AG.total || P.itens.length)} designadas${M.AG.ult ? `, a mais distante em <b>${M.AG.ult.toLocaleDateString('pt-BR')}</b> (daqui a ${fmtN(M.AG.ultDias)} dias)` : ''}${AG.total ? `; média de ${n1(AG.mediaDiaUtil)} por dia útil` : ''}.`));
  if (P.passadas.length) fatos.push(li(`Últimos 12 meses: ${fmtN(P.passadas.filter((x) => x.sitId === 'realizada').length)} audiências realizadas e ${fmtN(P.passadas.filter((x) => x.sitId === 'cancelada').length)} canceladas ou não realizadas.`));
  if (divAud || P.semLocAud.length || P.aguardaSemPauta.length) fatos.push(li(`Pauta × localizadores de audiência: ${[divAud ? `${fmtN(divAud)} em localizador que não corresponde à situação da audiência` : '', P.semLocAud.length ? `${fmtN(P.semLocAud.length)} com audiência marcada fora de localizador de audiência` : '', P.aguardaSemPauta.length ? `${fmtN(P.aguardaSemPauta.length)} aguardando audiência sem data na pauta` : ''].filter(Boolean).join('; ')}.`));
  // produção e duração
  if (E && E.ult12.n) fatos.push(li(`Duração média dos processos baixados nos últimos 12 meses: <b>${fmtN(E.ult12.media)} dias</b>${emAnos(E.ult12.media)}.`));
  else if (Dd && !Dd.erro && Dd.ult12.n) fatos.push(li(`Duração média dos processos baixados nos últimos 12 meses: <b>${fmtN(Dd.ult12.media)} dias</b>${emAnos(Dd.ult12.media)}.`));
  if (PS.mags.length || PS.leigos.length || PS.concs.length) fatos.push(li(`Atuam na Unidade: ${plural(PS.mags.length, 'magistrado(a)', 'magistrados(as)')}, ${plural(PS.leigos.length, 'juiz(a) leigo(a)', 'juízes leigos')} e ${plural(PS.concs.length, 'conciliador(a)', 'conciliadores')} (seção 8).`));
  if (LG && !LG.semColunas && LG.partes) fatos.push(li(`Os 10 maiores litigantes estão em ${pct(LG.top10procs, LG.processos)} dos processos ativos (seção 9).`));
  if (m.R) fatos.push(li(`Automação: ${fmtN(m.R.regras.length)} regras ativas e ${fmtN(m.R.desativadas)} desativadas${m.erros.length ? `; ${fmtN(m.erros.reduce((a, [, q]) => a + q, 0))} processo(s) em localizadores de erro` : ''}.`));

  // 2. Pontos de atenção (fatos que merecem acompanhamento)
  if (M.CFx && M.CFx.abertaForaGab && M.CFx.abertaForaGab.length) atencao.push(li(`${fmtN(M.CFx.abertaForaGab.length)} processo(s) conclusos fora de localizador de gabinete.`));
  if (m.acimaConc.length) atencao.push(li(`Há processos conclusos acima dos prazos de referência (${fmtN(m.acimaConc.reduce((a, x) => a + x.n, 0))} no total).`));
  if (m.pessoais.length) atencao.push(li(`Os localizadores pessoais impedem saber, pelo localizador, se o processo aguarda despacho, decisão ou sentença, o que dificulta o controle de prazos.`));
  if (m.leigo.acima) atencao.push(li(`${fmtN(m.leigo.acima)} processos estão com o juiz leigo há mais de ${m.leigo.lim} dias úteis${m.leigo.dobro ? `, dos quais ${fmtN(m.leigo.dobro)} há mais de ${m.leigo.lim * 2} dias úteis` : ''}.`));
  if (m.alvUrg) atencao.push(li(`${fmtN(m.alvUrg)} processos aguardam expedição de alvará ou desbloqueio marcados como urgentes.`));
  if (m.alv.deposito && m.alv.deposito.med != null && m.alv.deposito.med > 15) atencao.push(li(`Depósitos a conferir com mediana de ${fmtN(m.alv.deposito.med)} dias no localizador.`));
  if (RQ && RQ.ativo && (RQ.rpvAcima.length || RQ.abertasRpvAcima.length)) atencao.push(li(`RPV possivelmente fora do prazo de pagamento de 60 dias: ${fmtN(Math.max(RQ.rpvAcima.length, RQ.abertasRpvAcima.length))}.`));
  for (const k of (M.CT || []).filter((k) => k.acima.length)) atencao.push(li(`${esc(k.nome)}: ${fmtN(k.acima.length)} processo(s) há mais de ${k.limite} dias no localizador (${esc(k.ref)}).`));
  if (m.pautarSemData) atencao.push(li(`${fmtN(m.pautarSemData)} processos em localizadores de “pautar audiência” ainda sem data de audiência.`));
  if (m.dil.qtd && m.dil.med != null && m.dil.med > 15) atencao.push(li(`Diligências da Secretaria: ${fmtN(m.dil.qtd)} processos, com mediana de ${fmtN(m.dil.med)} dias parados.`));
  if (m.erros.length) atencao.push(li(`Localizadores de erro com processos: ${m.erros.map(([n, q]) => `${esc(nomeLoc(n))} (${fmtN(q)})`).join('; ')}.`));
  if (T.maisAntigo && T.maisAntigo.idade > 1825) atencao.push(li(`${fmtN(T.ativos.filter((x) => x.idade > 1825).length)} processos ativos foram autuados há mais de 5 anos.`));
  if (divAud) atencao.push(li(`${fmtN(divAud)} processos em localizador de audiência que não corresponde à situação da audiência.`));
  if (CC.posterior.length) atencao.push(li(`${fmtN(CC.posterior.length)} processos continuam em localizador de gabinete embora já exista ato proferido após a conclusão.`));
  if (P.semLocAud.length || P.naoNaPauta.length) atencao.push(li(`Divergência entre a pauta de audiências e os localizadores: ${[P.semLocAud.length ? `${fmtN(P.semLocAud.length)} na pauta sem localizador de audiência` : '', P.naoNaPauta.length ? `${fmtN(P.naoNaPauta.length)} com data próxima fora da pauta` : ''].filter(Boolean).join('; ')}.`));
  const pendConc = TA.conc.geral.pend;
  if (pendConc && TA.conc.geral.pendMedia > 30) atencao.push(li(`As ${fmtN(pendConc)} conclusões em aberto têm idade média de ${fmtN(TA.conc.geral.pendMedia)} dias úteis.`));
  if (TA.leigo.geral.pend && TA.leigo.geral.pendMedia > m.leigo.lim) atencao.push(li(`As ${fmtN(TA.leigo.geral.pend)} remessas ao juiz leigo em aberto têm idade média de ${fmtN(TA.leigo.geral.pendMedia)} dias úteis (referência de ${m.leigo.lim} dias úteis).`));
  if (LG && !LG.semColunas && LG.processos && LG.top10procs / LG.processos > 0.3) atencao.push(li(`Concentração de litigantes: ${pct(LG.top10procs, LG.processos)} dos processos ativos envolvem um dos 10 maiores litigantes.`));
  { const dv = M.CF.filter((x) => x.status === 'div'); if (dv.length) atencao.push(li(`Divergência entre fontes do eproc em: ${dv.map((r) => esc(r.ind.toLowerCase())).join('; ')} (detalhes nas Referências técnicas).`)); }
  if (m.pequenos > 15) atencao.push(li(`${fmtN(m.pequenos)} localizadores têm apenas 1 ou 2 processos.`));
  if (!atencao.length) atencao.push(li('Não foram identificados pontos críticos pelos critérios automáticos do painel.'));

  // v1.29: 3. Determinações (correção obrigatória, com prazo), 4. Recomendações, 5. Acompanhamento do cumprimento
  const dets = [], recs = [];
  // v1.32: destinatário sempre a Unidade (sem separar Secretaria e Gabinete); acompanhamento sem a coluna de responsável
  const det = (t) => dets.push(li(`Determina-se à Unidade: ${t}`));
  const rec = (t) => recs.push(li(`Recomenda-se à Unidade: ${t}`));
  const acao = (a, ind) => plano.push(`<tr><td>${a}</td><td>${ind}</td></tr>`);
  const X = M.CFx || {};
  if (X.abertaForaGab && X.abertaForaGab.length) {
    det(`regularizar os ${fmtN(X.abertaForaGab.length)} processo(s) conclusos que estão fora de localizador de gabinete, incluindo cada um no localizador (G) do tipo da conclusão ou, não sendo mais necessário o ato, regularizando a conclusão (relação por localizador no “Detalhamento dos pontos apurados”).`);
    acao('Regularização dos conclusos fora do gabinete', 'conclusos fora de localizador de gabinete, a cada coleta (meta: zero)');
  }
  if (M.AL && M.AL.retornoCls && M.AL.retornoCls.length) {
    det(`cessar o uso do(s) localizador(es) do tipo “retorno de conclusão” (${M.AL.retornoCls.map((x) => esc(nomeLoc(x.nome))).join('; ')}), substituindo-os por localizadores nomeados pela providência a cumprir, com regras disparadas pelo evento do ato do magistrado (detalhamento ao final).`);
    acao('Substituição dos localizadores “retorno de conclusão” por localizadores de providência', 'processos em “retorno de conclusão” (meta: zero) e localizador desativado');
  }
  if (M.AL && M.AL.inexistentes.length) {
    det(`corrigir as regras de automação que citam ${fmtN(M.AL.inexistentes.length)} localizador(es) não encontrado(s) (detalhamento ao final).`);
    acao('Correção das regras com localizador inexistente', 'regras com localizador inexistente (meta: zero)');
  }
  if (M.AL && (M.AL.duplicadas.length || M.AL.sobrepostas.length || M.AL.semSaida.length)) {
    rec(`revisar as automatizações apontadas: ${[M.AL.duplicadas.length ? `${fmtN(M.AL.duplicadas.length)} grupo(s) de regras duplicadas` : '', M.AL.sobrepostas.length ? `${fmtN(M.AL.sobrepostas.length)} caso(s) de regras com a mesma origem e o mesmo gatilho e destinos diferentes` : '', M.AL.semSaida.length ? `${fmtN(M.AL.semSaida.length)} localizador(es) de aguardo sem regra de saída` : ''].filter(Boolean).join('; ')} (detalhamento ao final).`);
    acao('Revisão das regras de automação duplicadas, sobrepostas ou sem saída', 'número de inconsistências apontadas pelo painel');
  }
  if (M.AL && M.AL.genericos.filter((g) => g.qtd >= 50).length) rec(`especificar os localizadores genéricos com mais processos (${M.AL.genericos.filter((g) => g.qtd >= 50).map((g) => `${esc(g.rotulo.toLowerCase())}, ${fmtN(g.qtd)}`).join('; ')}), conforme o detalhamento ao final.`);
  if (m.acimaConc.length) {
    det('priorizar os processos conclusos acima dos prazos de referência (CPC, art. 226), a começar pelos mais antigos (relação no painel, por tipo de ato).');
    acao('Redução do estoque de conclusos acima do prazo de referência', 'conclusos acima do prazo, por tipo, a cada coleta');
  }
  if (m.pessoais.length) {
    rec('padronizar os localizadores do gabinete pelo tipo do ato (despacho, decisão, sentença), mantendo, se necessário, a divisão por assessor no próprio nome (ex.: “(G) Sentença – Assessor X”).');
    acao('Revisão dos localizadores pessoais do gabinete', 'processos em localizadores sem tipo identificado');
  }
  if (m.leigo.acima) {
    rec(`acompanhar semanalmente os processos com o juiz leigo há mais de ${m.leigo.lim} dias úteis, cobrar a devolução dos projetos em atraso e avaliar a distribuição de carga entre os juízes leigos.`);
    acao('Redução dos processos com juiz leigo acima da referência', `processos com o juiz leigo há mais de ${m.leigo.lim} dias`);
  }
  if (M.TA.conc.geral.n || M.TA.leigo.geral.n) {
    rec('acompanhar mensalmente o tempo médio de conclusão e o tempo com cada juiz leigo, com atenção às conclusões e remessas em aberto mais antigas.');
    acao('Acompanhamento do tempo de conclusão e do tempo com os juízes leigos', 'média e mediana em dias (conclusão → ato; remessa → devolução) e quantidade em aberto');
  }
  if (m.leigo.homolog) rec('dar prioridade à homologação dos projetos já devolvidos pelos juízes leigos, que dependem apenas do magistrado.');
  if (m.alvUrg || (m.alv.deposito && m.alv.deposito.qtd)) {
    rec('manter rotina diária de conferência de depósitos e de expedição de alvarás, com atenção aos localizadores urgentes.');
    acao('Rotina diária de depósitos e alvarás', 'mediana de dias em “depósitos a conferir” e em “expedição de alvará”');
  }
  if (RQ && RQ.ativo) {
    if (RQ.rpvAcima.length || RQ.abertasRpvAcima.length) det('verificar o pagamento das RPV com mais de 60 dias apontadas no detalhamento e, desatendida a requisição, fazer conclusão ao magistrado para as providências cabíveis.');
    rec('manter localizadores de precatórios e RPV por etapa (expedir, intimar, aguardar pagamento, pago/levantamento), separando RPV de precatório, com regra de decurso de 60 dias para verificar o pagamento da RPV e conclusão ao magistrado quando a requisição for desatendida.');
    acao('Controle das requisições de pagamento (precatório/RPV)', 'RPV aguardando pagamento há mais de 60 dias; tempo da expedição ao pagamento');
  }
  for (const k of (M.CT || []).filter((k) => k.acima.length)) {
    det(`${esc(k.nome)} (${esc(k.ref)}): ${esc(k.sugestao)}`);
    acao(`Controle: ${esc(k.nome.toLowerCase())}`, `processos há mais de ${k.limite} dias (${esc(k.ref)})`);
  }
  if (m.pautarSemData) {
    det('designar as audiências dos processos que aguardam designação.');
    acao('Designação das audiências pendentes', 'processos em “pautar audiência” sem data');
  }
  if (m.princ && !['concluso'].includes(m.princ.id)) {
    rec(`adotar medidas para reduzir o tempo na etapa “${esc(m.princ.nome)}” (força-tarefa, revisão das rotinas e das automações dessa etapa).`);
    acao(`Redução do tempo parado na etapa “${esc(m.princ.nome)}”`, 'mediana de dias parados na etapa');
  }
  if (m.erros.length) {
    det('tratar os processos dos localizadores de erro e corrigir a causa recorrente nas regras de automação correspondentes.');
    acao('Tratamento dos localizadores de erro', 'processos em localizadores de erro (meta: zero)');
  }
  if (m.R && m.regrasTeste) {
    rec(`concluir a avaliação das regras de automação em grupos de teste ou monitoramento (${fmtN(m.grpTeste.length)} grupo(s)).`);
    acao('Avaliação das regras em teste ou monitoramento', 'regras em teste ou monitoramento');
  }
  if (T.maisAntigo && T.maisAntigo.idade > 1825) {
    det('levantar os processos ativos autuados há mais de 5 anos (relação no painel), identificar em cada um a providência pendente e dar-lhe andamento.');
    acao('Saneamento dos processos ativos mais antigos', 'ativos autuados há mais de 5 anos');
  }
  if (divAud || CC.posterior.length) {
    det('corrigir os localizadores dos processos apontados nas conferências de audiências e de conclusões (relações no painel) e ajustar as regras de automação que deveriam movimentá-los.');
    acao('Correção dos localizadores divergentes', 'divergências entre localizador e a situação da audiência ou da conclusão, a cada coleta');
  }
  if (P.semLocAud.length || P.naoNaPauta.length) {
    det('conciliar a pauta de audiências com os localizadores de audiência, para que todo processo com audiência designada esteja no localizador correspondente.');
    acao('Conciliação da pauta de audiências e dos localizadores', 'divergências entre pauta e localizadores');
  }
  if (m.pequenos > 15) rec('sanear os localizadores com pouquíssimos processos, unificando os que tiverem a mesma finalidade.');
  if (m.parados60) det('verificar os processos sem movimentação há mais de 60 dias, dando andamento aos que não aguardam providência externa.');

  // v1.03: estrutura completa; v1.29: redação correicional
  const anon = document.getElementById('relAnon') ? document.getElementById('relAnon').checked : true;
  const pz = typeof prazoTexto === 'function' ? prazoTexto() : '60 (sessenta) dias';
  return `<h3>1. Situação constatada</h3><p>Dados lidos do eproc em ${data}, unidade ${esc(nomeUnidade(m.c))} (${esc(siglaUnidade(m.c))}).</p><ul>${fatos.join('')}</ul>
<h3>2. Inconsistências e pontos de atenção</h3><ul>${atencao.join('') || '<li>Nenhum ponto de atenção pelos critérios automáticos.</li>'}</ul>
<h3>3. Determinações</h3><p>Prazo para a regularização de todas as pendências: ${pz}, a contar do recebimento da ata correicional pela Unidade.</p>${dets.length ? `<ol>${dets.join('')}</ol>` : '<p>Não há determinações pelos critérios automáticos.</p>'}
<h3>4. Recomendações</h3>${recs.length ? `<ul>${recs.join('')}</ul>` : '<p>Não há recomendações pelos critérios automáticos.</p>'}
<h3>5. Acompanhamento do cumprimento</h3><p>O cumprimento será acompanhado no expediente administrativo “ata correicional”, ao qual este relatório será juntado.</p>
<table><thead><tr><th>Providência</th><th>Indicador de verificação</th></tr></thead><tbody>${plano.join('') || '<tr><td colspan="2">Sem providências a acompanhar pelos critérios automáticos.</td></tr>'}</tbody></table>
<h3>6. Disposições finais</h3><ul>
<li>A Unidade deverá conferir no eproc cada caso indicado e, confirmada a inconsistência, proceder à correção; o apontamento que não se confirmar deverá ser justificado.</li>
<li>O cumprimento das determinações deverá ser informado na ata correicional, no prazo de ${pz} a contar do seu recebimento pela Unidade, com a indicação, para cada processo apontado, da providência adotada.</li>
<li>As recomendações visam ao aperfeiçoamento da organização e das rotinas da Unidade e serão consideradas nas próximas correições.</li>
<li>Fontes, critérios de cálculo e limitações dos dados estão nas Referências técnicas, ao final do relatório.</li></ul>` +
    (M.OR && M.OR.length ? blocoOrientacoes(M, orientacoesMarcadas(M), anon) : '');
}

/* ---------- Seções de dados do relatório ---------- */
function tabela(cab, linhas, alinhaDireita = []) {
  return `<table><thead><tr>${cab.map((h, i) => `<th${alinhaDireita.includes(i) ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    linhas.map((l) => `<tr>${l.map((v, i) => `<td${alinhaDireita.includes(i) ? ' class="r"' : ''}>${v}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cab.length}">Sem dados.</td></tr>`}</tbody></table>`;
}
function secoesRelatorio(M, op) {
  const m = metricasRelatorio(M);
  const ln = op.anonimizar ? (() => { const an = anonimizador(); return (n) => esc(an(nomeLoc(n))); })() : (n) => esc(nomeLoc(n));
  const d = (v) => v != null ? `${fmtN(v)} d` : '—';
  const out = [];
  // v1.06: fontes, critérios e limitações dos dados ficam nas “Referências técnicas”, ao final do relatório
  const tec = [], ref = (secao, txt) => { if (txt) tec.push([secao, txt]); };
  out.push(`<h2>1. Visão geral</h2>` + tabela(['Indicador', 'Valor', 'Observação'], [
    ['Processos ativos', m.ativos != null ? fmtN(m.ativos) : '—', ''],
    (() => { const S = M.SP, e = M.etapas.suspenso; const n = S && S.fonte ? (S.porGrupo.suspenso || 0) : e.qtd; return ['Suspensos / sobrestados', fmtN(n), S && S.fonte ? `${fmtN(e.porSituacao ? e.qtdLoc : e.qtd)} em localizador de suspensão` : '']; })(),
    ['Conclusos ao magistrado', M.concResumo && M.concResumo.sit != null ? fmtN(M.concResumo.sit) : fmtN(m.concTotal), M.CFx && M.CFx.abertaForaGab && M.CFx.abertaForaGab.length ? `${fmtN(M.CFx.abertaForaGab.length)} fora de localizador de gabinete` : ''],
    ['Principal gargalo', m.princ ? esc(m.princ.nome) : '—', m.princ ? `${fmtN(m.princ.qtd)} processos${m.princ.med != null ? ` · mediana ${fmtN(m.princ.med)} dias` : ''}` : ''],
    ['Sem movimentação há mais de 60 dias', m.P60 && m.P60.rg ? fmtN(m.parados60) : m.dAll.length ? fmtN(m.parados60) : '—', ''],
    ['Ativo mais antigo', M.T.maisAntigo ? `${fmtN(M.T.maisAntigo.idade)} dias` : '—', M.T.maisAntigo ? `autuado em ${M.T.maisAntigo.d.toLocaleDateString('pt-BR')}${op.numeros ? ' · ' + esc(M.T.maisAntigo.p) : ''}` : ''],
    ['Idade média dos ativos', M.T.mediaIdade != null ? `${fmtN(M.T.mediaIdade)} dias` : '—', M.T.mediaIdade != null ? `mediana ${fmtN(M.T.medianaIdade)} dias` : ''],
    (() => { const x = M.T.dur, e = M.T.durEv; const v = e && e.ult12.n ? e.ult12 : x && !x.erro && x.ult12.n ? x.ult12 : null; return ['Duração média até a baixa (12 meses)', v ? `${fmtN(v.media)} dias` : '—', v ? `mediana ${fmtN(v.mediana)} dias` : '']; })(),
    ['Localizadores com processos', m.Lt ? fmtN(m.Lt.orgao.n + m.Lt.sistema.n) : '—', m.Lt ? `${fmtN(m.Lt.orgao.n)} do órgão · ${fmtN(m.Lt.sistema.n)} de sistema` : ''],
    ['Regras de automação ativas', m.R ? fmtN(m.R.regras.length) : '—', m.R ? `${fmtN(m.R.desativadas)} desativada(s)` : ''],
    ...(M.AT && M.AT.semMag ? [(() => { const S = M.AT.semMag, t = S.leigo.length + S.outros.length + S.aConferir.length; return ['Atos sem assinatura de magistrado', t ? `<b>${fmtN(t)}</b>` : '0', `${t ? `só juiz leigo: ${fmtN(S.leigo.length)} · outros usuários: ${fmtN(S.outros.length)} · assinante não identificado: ${fmtN(S.aConferir.length)} · ` : ''}minutas assinadas de ${brIso(M.AT.ini)} a ${brIso(M.AT.fim)} (ver 8.6)`]; })()] : [])
  ], [1]));
  ref('Visão geral', `Processos ativos: ${M.ativosTopo ? esc(M.ativosTopo.desc) : M.S && M.S.fonte === 'rg' ? 'pela situação processual do eproc (Relatório Geral, filtro Situação), sem baixados' : 'processos distintos nos localizadores do órgão, sem baixados'}${M.T.rg && M.T.rg.ativos && M.T.rg.ativos.registros != null ? `; o Relatório Geral, na consulta padrão, informou ${fmtN(M.T.rg.ativos.registros)}` : ''}. Suspensos: situação processual do eproc (dado primário), comparada à soma dos localizadores de suspensão. Sem movimentação há mais de 60 dias: ${m.P60 && m.P60.rg ? 'Relatório Geral do eproc, campo “Sem movimentação nos últimos (dias)” = 60' : 'data do último evento na Lista de Processos por Localizador'}. Soma dos localizadores: ${fmtN(m.total)} (um processo pode estar em mais de um). Duração até a baixa: da autuação ao evento de baixa${M.T.dur && M.T.dur.porEvento ? ' (ou à data do último evento, quando a lista não traz a data da baixa)' : ''}.`);
  // v0.39: situação processual do eproc (dado primário) e cruzamento com os localizadores
  const S = M.SP, X = M.SX;
  if (S && S.fonte) {
    ref('Situação processual', `${esc(S.nota)} A situação processual prevalece sobre os localizadores nas contagens (suspensos, baixados e remetidos).`);
    out.push(`<h2>Situação processual</h2>` +
      tabela(['Situação no eproc', 'Grupo', 'Processos', '%'], [...S.itens.map((it) => [esc(it.situacao), esc(GRUPO_SIT[it.grupo].nome), fmtN(it.qtd), pct(it.qtd, S.total)]), ['<b>Total</b>', '', `<b>${fmtN(S.total)}</b>`, '']], [2, 3]) +
      (X && X.ok ? `<h3>Cruzamento: situação processual × localizadores</h3>` + tabela(['Conferência', 'Processos', 'Providência'],
        X.checagens.map((ch) => [esc(ch.titulo), fmtN(ch.procs.length), ch.procs.length ? esc(ch.orient) + (op.numeros ? `<br><small>${ch.procs.slice(0, 60).map((x) => esc(x.p)).join(', ')}${ch.procs.length > 60 ? '…' : ''}</small>` : '') : 'Situação e localizador coincidem.']), [1]) : ''));
  }
  // 1.0 Distribuição mensal por competência (destaque do topo do painel)
  const DS = M.DS;
  if (DS && DS.fonte !== 'nenhuma' && DS.linhas.length) {
    const gs = [...DS.grupos, ...(DS.linhas.some((l) => l.outras) ? ['Outras / sem competência'] : [])];
    const v = (l, g) => { const x = g === 'Outras / sem competência' ? l.outras : l.porGrupo[g]; return x == null ? '?' : fmtN(x); };
    const evR = DS.fonte === 'ativos' && DS.eventos ? DS.linhas.some((l) => l.distEv != null) : false;   // v0.77: total com baixados pelos eventos
    ref('Distribuição mensal', `${DS.fonte === 'rg' ? `Relatório Geral do eproc, por mês da data de autuação e campo Competência, ${textoSituacoesDS(DS, false)}.` : 'Processos ativos da coleta detalhada (data de autuação e competência estimada); as colunas por competência não incluem processos já baixados.'}${evR ? ' A última coluna traz o total distribuído, inclusive os já baixados, pelos eventos “Distribuído…” do Relatório da Movimentação por Dia/Período (sem separação por competência).' : ''}`);
    out.push(`<h2>Distribuição mensal de ações por competência</h2><p>${DS.filtro ? `Somente as competências selecionadas: ${esc(DS.filtro.join(', '))}. ` : ''}O mês corrente é parcial; a média considera só os meses completos.</p>` +
      tabela(['Mês', ...gs, DS.fonte === 'ativos' ? 'Total ainda ativo' : 'Total', ...(evR ? ['Distribuídos, inclui baixados (eventos)'] : [])], [...DS.linhas.map((l) => [`${l.mes.slice(5)}/${l.mes.slice(0, 4)}${l.mes === DS.mesAtual ? ' (parcial)' : ''}`, ...gs.map((g) => v(l, g)), l.total == null ? '?' : fmtN(l.total), ...(evR ? [l.distEv == null ? '—' : fmtN(l.distEv)] : [])]),
        ['<b>Média mensal</b>', ...gs.map((g) => DS.media[g] != null ? fmtN(DS.media[g]) : '—'), DS.media.total != null ? fmtN(DS.media.total) : '—', ...(evR ? [DS.media.distEv != null ? fmtN(DS.media.distEv) : '—'] : [])]], gs.map((_, i) => i + 1).concat(gs.length + 1, ...(evR ? [gs.length + 2] : []))));
  }
  if (M.T.ativos.length) out.push(`<h2>1.1 Idade do acervo ativo</h2>` + tabela(['Tempo desde a autuação', 'Processos', '%'], M.T.faixas.map(([n, q]) => [esc(n), fmtN(q), pct(q, M.T.ativos.length)]), [1, 2]));
  if (M.CP) {
    // v1.03: referências normativas e pontos de controle da competência de volta ao relatório (retirados na v0.60 durante a validação)
    const ids = ['geral', ...M.CP.ativas], tj = st.normasTJPR || {};
    out.push(`<h2>1.2 Competência e referências normativas</h2><p>Competência considerada: ${M.CP.ativas.map((id) => esc(COMP[id].nome)).join('; ') || '—'}${M.CP.manual ? ' (ajustada no painel)' : ''}.</p>` +
      tabela(['Competência', 'Referência', 'Uso no painel'], ids.flatMap((id) => (NORMAS[id] || []).map(([r, t]) => [esc(id === 'geral' ? 'Todas' : COMP[id].nome), esc(r), esc(t)]))) +
      (ids.some((id) => tj[id]) ? `<h3>Normas do TJPR e da CGJ indicadas pelo assessor</h3>` + tabela(['Competência', 'Normas'], ids.filter((id) => tj[id]).map((id) => [esc(id === 'geral' ? 'Todas' : COMP[id].nome), esc(tj[id]).replace(/\n/g, '<br>')])) : '') +
      (M.AC && M.AC.multi ? `<h3>Acervo por competência</h3>` + tabela(['Competência', 'Processos', '%', 'No gabinete', 'Mediana sem movimentação', 'Sem evento > 60 dias'], M.AC.lista.map((g) => [esc(g.nome), fmtN(g.n), pct(g.n, M.AC.total), fmtN(g.gabinete), d(g.mediana), fmtN(g.parados60)]), [1, 2, 3, 4, 5]) : '') +
      ((M.CT || []).length ? `<h3>Pontos de controle da competência</h3>` + tabela(['Controle', 'Referência', 'Processos', 'Acima do limite'], M.CT.map((k) => [esc(k.nome), esc(k.ref), fmtN(k.qtd), k.limite ? `${fmtN(k.acima.length)} (> ${k.limite} d)` : '—']), [2, 3]) : ''));
  }
  out.push(`<h2>2. Fluxo por etapa</h2><p>Tempos em dias úteis desde a inclusão no localizador.</p>` + tabela(['Etapa', 'Processos', '% do total', 'Mediana parado', '90% até', 'Mais antigo', 'Gargalo'],
    m.etapas.map((e) => [esc(e.nome), fmtN(e.qtd), pct(e.qtd, m.total), d(e.med), d(e.p90), d(e.max), e.gargalo === 'principal' ? 'Principal' : e.gargalo ? 'Sim' : '']), [1, 2, 3, 4, 5]));
  // v1.03: conclusões separadas pela situação processual (dado primário) e pelo localizador; conclusos fora do gabinete por localizador
  const CRs = M.concResumo || {}, cgOR = (M.OR || []).find((x) => x.tabela);
  if (M.concLocs.length || CRs.sit) {
    const tl = CRs.tempoLoc, ts = CRs.tempoSit;
    ref('Conclusões ao magistrado', `Dado primário: situação processual de conclusão no eproc (ex.: MOVIMENTO-AGUARDA DESPACHO/SENTENÇA); tempo em conclusão pela coluna “Nº Dias Situação”. Localizador de gabinete: nome com “(G)”, “Gab”, “gabinete”, “conclus” ou “com minuta”${st.gabUso && st.gabUso.size ? `; tratados como gabinete pelo uso (${GAB_USO.pct}% ou mais dos processos, no mínimo ${GAB_USO.min}, com situação de conclusão): ${[...st.gabUso].map(([n, x]) => `${ln(n)} (${fmtN(x.conclusao)} de ${fmtN(x.processos)})`).join('; ')}` : ''}. Tempo no localizador: dias desde a inclusão no localizador. Tipo do ato: último evento “Conclusos para…”, tipo escolhido no painel ou nome do localizador. Prazos de referência do CPC, art. 226 (5, 10 e 30 dias), contados em dias úteis (CPC, art. 219). Na tabela de conclusos fora do gabinete, um processo pode estar em mais de um localizador.`);
    out.push(`<h2>3. Conclusões ao magistrado</h2><p>Tempos em dias úteis.</p>` +
      (CRs.sit ? `<h3>Pela situação processual (eproc)</h3>` + tabela(['Situação no eproc', 'Processos'], [...CRs.sitItens.map((x) => [esc(x.situacao), fmtN(x.qtd)]), ['<b>Total</b>', `<b>${fmtN(CRs.sit)}</b>`]], [1]) +
        (ts && ts.n ? `<p>Tempo em conclusão: média de ${fmtN(ts.media)} dias úteis; mais antigo, ${fmtN(ts.max)} dias úteis.</p>` : '') : '') +
      `<h3>Pelos localizadores de conclusão</h3>` +
      (M.concLocs.length ? `<p>${fmtN(CRs.distintos ?? CRs.somaLoc)} processo(s) em ${plural(M.concLocs.length, 'localizador', 'localizadores')} de gabinete${tl && tl.n ? `, há ${fmtN(tl.media)} dias úteis em média` : ''}.</p>` +
        tabela(['Tipo do ato', 'Processos', 'Mediana', 'Acima da referência'],
          m.tipos.map((t) => [esc(t.nome), fmtN(t.qtd), d(quantil(t.dias, 0.5)), t.prazo ? `${fmtN(t.dias.filter((x) => x > t.prazo).length)} (mais de ${t.prazo} dias úteis)` : '—']), [1, 2, 3]) +
        tabela(['Localizador', 'Tipo', 'Processos', 'Mediana', 'Mais antigo'],
          M.concLocs.map((l) => [ln(l.nome), esc(nomeTipo(tipoLoc(l.nome))), fmtN(l.qtd), d(l.med), d(l.max)]), [2, 3, 4])
        : '<p>Nenhum localizador de gabinete ou de conclusão com processos.</p>') +
      (cgOR ? `<h3>Conclusos fora do gabinete, por localizador</h3><p>${fmtN(M.CFx.abertaForaGab.length)} processo(s) conclusos fora de localizador de gabinete. A providência indicada para cada localizador integra a determinação correspondente.</p>` +
        tabela(['Localizador onde está', 'Processos', 'Conclusão para', 'Idade média da conclusão', 'Mais antiga', 'Providência'],
          cgOR.tabela.map((x) => [ln(x.loc), fmtN(x.ps.length), esc(Object.entries(x.tipos).map(([t, q]) => `${t} ${fmtN(q)}`).join('; ')), d(x.media), d(x.max), esc(x.orient)]), [1, 3, 4]) : ''));
  }
  if (M.leigoLocs.length) {
    out.push(`<h2>4. Remessas aos juízes leigos</h2>` + tabela(['Etapa', 'Processos'], EST_LEIGO.map((e) => [esc(e.nome), fmtN(somaQtd(M.leigoLocs.filter((x) => x.est === e.id)))]).filter((r) => r[1] !== '0'), [1]) +
      `<p>Com o juiz leigo (dias úteis): mediana de ${m.leigo.med != null ? fmtN(m.leigo.med) : '—'} dias; ${fmtN(m.leigo.acima)} há mais de ${m.leigo.lim} dias; mais antigo ${d(m.leigo.max)}.</p>` +
      tabela(['Localizador', 'Etapa', 'Processos', 'Mediana', 'Mais antigo'], M.leigoLocs.map((x) => [ln(x.nome), esc(EST_LEIGO.find((e) => e.id === x.est).nome), fmtN(x.qtd), d(x.med), d(x.max)]), [2, 3, 4]));
  }
  if (M.alvLocs.length) out.push(`<h2>5. Alvarás e depósitos judiciais</h2>` + tabela(['Etapa', 'Processos', 'Mediana', 'Mais antigo'],
    EST_ALV.filter((e) => m.alv[e.id].qtd).map((e) => [esc(m.alv[e.id].nome), fmtN(m.alv[e.id].qtd), d(m.alv[e.id].med), d(m.alv[e.id].max)]), [1, 2, 3]) +
    (m.alvUrg ? `<p>${fmtN(m.alvUrg)} processo(s) em localizador marcado como urgente.</p>` : ''));
  if (M.RQ && M.RQ.ativo) { const RQ = M.RQ;
    out.push(`<h2>5.1 Precatórios e requisições de pequeno valor (RPV)</h2>` +
      (RQ.locs.length ? tabela(['Localizador', 'Tipo', 'Competência', 'Etapa', 'Processos', 'Mediana', 'Mais antigo'], RQ.locs.map((l) => [ln(l.nome), esc(NOME_TIPO_REQ[l.tipo]), esc(l.comp === 'jefaz' ? 'JEFAZ' : l.comp === 'vfaz' ? 'Vara' : l.comp === 'misto' ? 'JEFAZ e Vara' : '—'), esc(EST_REQ.find((e) => e.id === l.est).nome), fmtN(l.qtd), d(l.med), d(l.max)]), [4, 5, 6]) : ('<p>Nenhum localizador específico de RPV ou precatório.</p>' + (() => { const MOD = modeloRequisicoes(st.coleta, M); return MOD.length ? '<h3>Modelo sugerido de localizadores e regras (sugestão, a validar)</h3>' + tabela(['Competência', 'Localizador sugerido', 'Etapa', 'Regra / observação'], MOD.flatMap((x) => x.linhas.map((l) => [esc(COMP[x.id].nome), esc(l[0]), esc(l[1]), esc(l[2])]))) : ''; })())) +
      `<p>RPV aguardando pagamento há mais de ${RQ.LIM_RPV} dias: ${fmtN(Math.max(RQ.rpvAcima.length, RQ.abertasRpvAcima.length))}.${RQ.rpvPagas.n ? ` Tempo da expedição ao pagamento da RPV: mediana de ${fmtN(RQ.rpvPagas.mediana)} dias.` : ''}</p>`);
    ref('Precatórios e RPV', `Pelo tempo no localizador de aguardo (${fmtN(RQ.rpvAcima.length)} RPV acima de ${RQ.LIM_RPV} dias) e pelos eventos dos processos lidos (${fmtN(RQ.abertas.length)} requisição(ões) expedida(s) sem registro de pagamento, ${fmtN(RQ.abertasRpvAcima.length)} RPV acima de ${RQ.LIM_RPV} dias; ${fmtN(RQ.pagas.length)} paga(s)). O modelo sugerido de localizadores, quando exibido, é sugestão a validar.`);
  }
  if (m.audPorResp.length) out.push(`<h2>6. Audiências</h2>` + tabela(['Responsável', 'Processos', 'Com data marcada', 'Nos próximos 30 dias'],
    m.audPorResp.map((r) => [esc(r.nome), fmtN(r.qtd), M.temColAud ? fmtN(r.comData) : '—', M.temColAud ? fmtN(r.prox30) : '—']), [1, 2, 3]));
  // v1.33: gráfico “Audiências por semana” (o mesmo do resumo gráfico) no lugar da agenda semanal (calendário)
  if (M.AG.total && typeof dadosAudSemana === 'function') { try { const AS = dadosAudSemana(M), img = imagemAudSemana(M, AS);
    if (img) out.push(`<h3>Audiências por semana</h3><p>${esc(AS.sub)}.</p><img src="${img}" alt="Audiências por semana" style="width:100%;border:1px solid #ccc">`); } catch (e) { console.error(e); } }
  if (M.CC.lista.length) out.push(`<h3>Conclusões por juízo e magistrado</h3>` + tabela(['Juízo', 'Magistrado(a) indicado(a)', 'Processos'], M.CC.lista.map((g) => [esc(g.juizo), g.mag ? (op.anonimizar ? 'magistrado(a) indicado(a)' : esc(g.mag)) : '—', fmtN(g.procs.length)]), [2]));
  if (M.P.itens.length) {
    const porTipo = new Map(); for (const x of M.P.itens) porTipo.set(x.tipo || 'Tipo não informado', (porTipo.get(x.tipo || 'Tipo não informado') || 0) + 1);
    out.push(`<h3>Pauta de audiências${M.P.primaria ? '' : ' (próximos 90 dias)'}</h3>` + tabela(['Tipo', 'Audiências'], [...porTipo.entries()].sort((a, b) => b[1] - a[1]).map(([t, q]) => [esc(t), fmtN(q)]), [1]) +
      `<p>${fmtN(M.P.procs.size)} processos na pauta; ${fmtN(M.P.semLocAud.length)} sem localizador de audiência; ${fmtN(M.P.naoNaPauta.length)} com data próxima fora da pauta.</p>`);
  }
  if (m.R) {
    const porEt = FASES.map((f) => [esc(f.nome), fmtN(m.R.regras.filter((r) => r.fase === f.id).length)]).filter((r) => r[1] !== '0');
    out.push(`<h2>7. Automação</h2><p>${fmtN(m.R.regras.length)} regras ativas e ${fmtN(m.R.desativadas)} desativadas.${m.grpTeste.length ? ` Grupos em teste ou monitoramento: ${m.grpTeste.map((g) => esc(g)).join('; ')}.` : ''}</p>` + tabela(['Etapa do localizador de origem', 'Regras ativas'], porEt, [1]));
  }
  // 8. Pessoas que atuam e tempos
  const TA = M.TA, PS = M.PS, LG = M.LG;
  const nomeP = (rot) => { const vistos = new Map(); return (n) => { if (!op.anonimizar || /não identificado/.test(n)) return esc(n); if (!vistos.has(n)) vistos.set(n, vistos.size + 1); return `${rot} ${vistos.get(n)}`; }; };
  const nMag = nomeP('Magistrado(a)'), nLeigo = nomeP('Juiz(a) leigo(a)'), nConc = nomeP('Conciliador(a)'), nUsr = nomeP('Usuário(a)');
  const linTempo = (f) => (x) => [f(x.nome), fmtN(x.n), d(x.media), d(x.mediana), fmtN(x.pend), d(x.pendMedia)];
  const cabTempo = (q) => [q, 'Atos (12 meses)', 'Média', 'Mediana', 'Em aberto', 'Idade média em aberto'];
  // v0.42: 8. só juízes leigos e conciliadores (com a produção); magistrados vão para 8.1
  const LC = M.LC || { leigos: [], concs: [] }, nv = (v) => v == null ? '—' : fmtN(v);
  if (PS.leigos.length || PS.concs.length || TA.leigo.porLeigo.length || (LC.JL && LC.JL.total)) {
    ref('Juízes leigos e conciliadores', `Juiz leigo identificado pela lista “Juiz leigo” do Relatório de remessas em aberto${PS.listaRemessas ? '' : ' (ainda não lida nesta coleta: nomes de localizadores, telas de audiência e eventos)'}; os demais nomes das listas de audiência são conciliadores. Juiz leigo com mais de um perfil de usuário no eproc é tratado como usuário da secretaria (critério da CGJ). Produção: Estatística de Minutas (documentos criados pela pessoa e juntados, pela data de criação) e Relatório da Movimentação por Dia/Período (eventos lançados pela pessoa). Tempo com o juiz leigo: da remessa (“Remetidos os Autos ao Juiz Leigo”) à devolução (“Proferida decisão por juiz leigo” ou “Remetidos os Autos à Vara”).`);
    out.push(`<h2>8. Juízes leigos e conciliadores</h2><p>${LC.ap ? `Período: ${brIso(LC.ap.ini)} a ${brIso(LC.ap.fim)}.` : 'Produção do período: apuração ainda não feita.'}</p>` +
      // v1.23: atos homologados pela Área de Trabalho (Manual do Juiz Leigo, item 16) — fonte principal
      (() => { const JL = LC.JL; if (!JL) return '';
        ref('Juízes leigos e conciliadores', `Atos do juiz leigo (fonte principal), conforme o Manual do Juiz Leigo do TJPR (eproc 9.19.5, atualizado em 21/08/2026): o juiz leigo é usuário externo (perfil “Juiz Leigo JE”) e usa os modelos ${esc(JL.tipos.join(', ') || 'próprios do juiz leigo')}; a mesma minuta recebe a assinatura do juiz leigo e a do magistrado, que homologa. Homologado = minuta desses tipos anexada ao processo com o juiz leigo e o magistrado como assinantes efetivos ou, por critério da CGJ, com a assinatura do magistrado e o juiz leigo como criador da minuta (coluna “Usuário”); data = “Data do status” (data da homologação). Fonte: Minutas › Área de Trabalho (somente pesquisa), histórico “Assinar minuta” no período; minuta assinada pelo leigo antes do período e ainda não homologada não é lida. O Manual indica a exclusão da minuta como o procedimento de não homologação (item 13.2) e a volta a “Rascunho” quando o conteúdo é alterado (item 12.2). Eventos do juiz leigo (usuário externo): Relatório da Movimentação pesquisado à parte com “Eventos de Usuário Externos”, sem os internos; dessa pesquisa só são usadas as linhas dos juízes leigos.${JL.pelaDica ? ` Em ${fmtN(JL.pelaDica)} minuta(s), a célula “Assinante efetivo” mostra só um código e o juiz leigo foi identificado pelo nome no texto da dica (tooltip) da célula.` : ''}${JL.peloCriador ? ` Em ${fmtN(JL.peloCriador)} minuta(s) do modelo do juiz leigo juntada(s) com a assinatura do magistrado, o juiz leigo aparece só como criador (coluna “Usuário”), e não como assinante efetivo: por critério da CGJ, contam como atos homologados do juiz leigo e estão discriminadas na coluna “Dos quais: leigo só como criador”.` : ''}${JL.soCriador.length ? ` ${fmtN(JL.soCriador.length)} minuta(s) do modelo do juiz leigo juntada(s) com assinatura do magistrado têm criador não identificado como juiz leigo e não foram somadas a nenhum leigo.` : ''}`);
        if (!JL.total) return `<h3>Atos do juiz leigo homologados</h3><p>Nenhuma minuta dos modelos do juiz leigo com assinatura no período (tipos pesquisados: ${esc(JL.tipos.join(', ') || '—')}).</p>`;
        return `<h3>Atos do juiz leigo homologados</h3><p>Período: ${brIso(JL.ini)} a ${brIso(JL.fim)}. ${fmtN(JL.homologados.length)} ato(s) homologado(s) (${fmtN(JL.homologCat.parecer)} parecer(es) de projeto de sentença, ${fmtN(JL.homologCat.despDec)} despacho(s)/decisão(ões), ${fmtN(JL.homologCat.embargos)} embargos de declaração); ${fmtN(JL.pendentes.length)} aguardando homologação${JL.P.n ? ` (mais antiga: ${fmtN(JL.P.max)} dias úteis desde a assinatura do leigo)` : ''}; ${JL.semMag.length ? `<b>${fmtN(JL.semMag.length)} anexado(s) ao processo sem assinatura de magistrado</b>` : 'nenhum anexado ao processo sem assinatura de magistrado'}; ${fmtN(JL.excluidas.length)} minuta(s) excluída(s); ${fmtN(JL.rascunho.length)} em rascunho.${JL.pendSitDif.length ? ` ${fmtN(JL.pendSitDif.length)} parecer(es) aguardando homologação em processo fora da situação “MOVIMENTO - AGUARDA SENTENÇA”.` : ''}${JL.falhou ? ` <b>A pesquisa não respondeu em ${fmtN(JL.falhou)} mês(es).</b>` : ''}</p>` +
          tabela(['Juiz(a) leigo(a)', 'Pareceres homologados', 'Despachos/decisões homologados', 'Embargos homologados', 'Total homologado', 'Dos quais: leigo só como criador', 'Aguardando homologação', 'Mais antiga (dias úteis)', 'Anexados sem magistrado', 'Excluídas', 'Em rascunho'],
            JL.lista.map((x) => [(x.papel === 'leigo' ? nLeigo : nUsr)(x.nome) + (x.papel === 'leigo' ? '' : ` (${esc(x.papel || 'papel não identificado')})`), fmtN(x.homolog.parecer), fmtN(x.homolog.despDec), fmtN(x.homolog.embargos), `<b>${fmtN(x.homologTotal)}</b>`, fmtN(x.peloCriador || 0), fmtN(x.pend), x.P.max != null ? fmtN(x.P.max) : '—', x.semMag ? `<b>${fmtN(x.semMag)}</b>` : '0', fmtN(x.excluidas), fmtN(x.rascunho)]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); })() +
      (LC.leigos.length ? `<h3>Juízes leigos — conferência (Estatística de Minutas, eventos e remessas)</h3>` + tabela(['Nome', 'Projetos de sentença juntados', 'Outras minutas', 'Eventos lançados', 'Audiências realizadas (eventos)', 'Remessas em aberto', 'Onde aparece'],
        LC.leigos.map((x) => [nLeigo(x.nome), nv(x.min && x.min.projetos), nv(x.min && x.min.total - x.min.projetos), nv(x.ev && x.ev.total), nv(x.ev && x.ev.audiencias), nv(x.rem && x.rem.n), esc(x.fontes.join('; '))]), [1, 2, 3, 4, 5]) : '') +
      (LC.concs.length ? `<h3>Conciliadores</h3>` + tabela(['Nome', 'Audiências realizadas (eventos)', 'Eventos lançados', 'Minutas juntadas', 'Onde aparece'],
        LC.concs.map((x) => [nConc(x.nome), nv(x.ev && x.ev.audiencias), nv(x.ev && x.ev.total), nv(x.min && x.min.total), esc(x.fontes.join('; '))]), [1, 2, 3]) : '') +
      (TA.leigo.porLeigo.length ? `<h3>Tempo com o juiz leigo</h3>` + tabela(cabTempo('Juiz(a) leigo(a)'), TA.leigo.porLeigo.map(linTempo(nLeigo)), [1, 2, 3, 4, 5]) : ''));
  }
  if (PS.mags.length || TA.conc.porMag.length) {
    out.push(`<h2>8.1 Magistrados e tempo de conclusão</h2><p>Tempos em dias úteis.</p>` +
      (PS.mags.length ? tabela(['Nome', 'Juízo', 'Onde aparece'], PS.mags.map((x) => [nMag(x.nome), esc(x.juizos.join('; ')), esc(x.fontes.join('; '))])) : '') +
      (TA.conc.porMag.length ? (ref('Tempo de conclusão por magistrado', `Do evento “Conclusos para …” ao primeiro ato do magistrado; atribuição pela capa do processo; amostra de ${fmtN(TA.lidos)} processos com eventos lidos. Cancelamento da conclusão zera o tempo de conclusão; a retificação não zera (vale a primeira conclusão).`), `<h3>Tempo de conclusão por magistrado</h3>`) + tabela(cabTempo('Magistrado(a)'), TA.conc.porMag.map(linTempo(nMag)), [1, 2, 3, 4, 5]) : '') +
      (TA.conc.porTipo.length ? tabela(['Conclusão para', 'Atos (12 meses)', 'Média', 'Mediana', 'Em aberto', 'Idade média em aberto'], TA.conc.porTipo.map((x) => [esc(x.t), fmtN(x.n), d(x.media), d(x.mediana), fmtN(x.pend), d(x.pendMedia)]), [1, 2, 3, 4, 5]) : '') +
      ((TA.reconc || []).length ? `<h3>Conclusão cancelada e reenviada à conclusão</h3><p>Foram encontrados ${fmtN(TA.reconc.length)} caso(s) de cancelamento seguido de nova conclusão em até ${LIM_RECONC} dias, sem ato do magistrado entre eles, somando ${fmtN(TA.reconc.reduce((a, x) => a + x.diasZerados, 0))} dia(s) de conclusão zerados. A situação deve ser conferida caso a caso.</p>` +
        tabela([...(op.numeros ? ['Processo'] : []), 'Conclusão original', 'Cancelada em', 'Nova conclusão', 'Dias zerados', 'Tempo desde a original', 'Situação'],
          TA.reconc.slice(0, 50).map((x) => [...(op.numeros ? [esc(x.p)] : []), x.iniOrig.toLocaleDateString('pt-BR'), x.cancelEm.toLocaleDateString('pt-BR'), x.nova.toLocaleDateString('pt-BR'), fmtN(x.diasZerados), fmtN(x.diasDesdeOriginal) + ' d', x.emAberto ? 'ainda concluso' : 'ato proferido']),
          op.numeros ? [4, 5] : [3, 4]) : ''));
  }
  // 8.2 Produtividade dos magistrados no período escolhido no painel (data do evento = assinatura do ato)
  const PD = M.PD;
  const PU = M.PU;
  if (PU) {   // v0.76: fonte principal = Área de Trabalho de Minutas; eventos só como conferência
    const T = PD.totais || {}, MT = PU.movTot;
    const comH = !!(M.AT && M.AT.JL && M.AT.JL.total);   // v1.23: homologações de atos do juiz leigo (Área de Trabalho), não somadas ao total
    const cabU = ['Magistrado(a)', 'Sentenças assinadas', 'Despachos e decisões assinados', ...(comH ? ['Atos próprios', 'Homologações de atos do juiz leigo'] : []), 'Total de atos assinados', 'Processos', 'Eventos (conferência): sentenças / decisões / despachos / embargos'];
    const ev = (m) => m ? `${fmtN(m.sentencas + m.homolog)} / ${fmtN(m.decisoes)} / ${fmtN(m.despachos)}${m.indistintos ? ` (+${fmtN(m.indistintos)} despacho ou decisão)` : ''} / ${fmtN(m.embargos)}` : '—';
    const linU = PU.linhas.map((x) => [nMag(x.nome) + (x.semMinuta ? ' (sem minuta assinada no período)' : ''), fmtN(x.sentencas), fmtN(x.despDec), ...(comH ? [fmtN(x.proprios ?? x.total), fmtN(x.homolog || 0)] : []), `<b>${fmtN(x.total)}</b>`, fmtN(x.procs), ev(x.mov)]);
    if (PU.linhas.length > 1) linU.push(['<b>Total</b>', fmtN(PU.tot.sentencas), fmtN(PU.tot.despDec), ...(comH ? [fmtN(PU.tot.proprios ?? PU.tot.total), fmtN(PU.tot.homolog || 0)] : []), `<b>${fmtN(PU.tot.total)}</b>`, fmtN(PU.tot.procs), ev(MT)]);
    if (comH) ref('Produtividade dos magistrados', 'Homologações de atos do juiz leigo: minutas dos modelos do juiz leigo (Manual do Juiz Leigo do TJPR, item 6.1) assinadas pelo magistrado e juntadas ao processo (anexada ou enviada/disponibilizada no diário eletrônico), na data do status (item 16). O magistrado homologa assinando a própria minuta do juiz leigo (item 13.1); por isso esses atos não aparecem como minuta de sentença. O total de atos assinados soma os atos próprios (sentenças e despachos/decisões) e as homologações, que ficam também em colunas separadas.');
    ref('Produtividade dos magistrados', 'Fonte principal: Área de Trabalho de Minutas do eproc (somente pesquisa) — minutas de sentença e de despacho/decisão assinadas no período, por assinante efetivo, na data da assinatura; cada minuta conta uma vez. O eproc usa um só tipo de documento para despacho e decisão; por isso as duas espécies aparecem somadas na Área de Trabalho e são separadas, abaixo da tabela, pelo movimento da Tabela Processual Unificada do CNJ com que cada documento foi lançado. A última coluna repete, para conferência, os eventos do Relatório da Movimentação por Dia/Período (data do evento, usuário que lançou); diferenças são esperadas quando uma minuta gera mais de um evento (ou nenhum), quando o evento é lançado em outra data ou por outro usuário, ou em atos sem minuta. Para fins oficiais prevalecem os dados do sistema de estatística do TJPR.');
    out.push(`<h2>8.2 Produtividade dos magistrados</h2><p>Período: ${brIso(PU.ini)} a ${brIso(PU.fim)}. Sentenças e despachos/decisões assinados no período${PU.tot.homolog ? ', e homologações de atos do juiz leigo (somadas ao total, em coluna própria)' : ''}.${PU.completa ? '' : ' Atenção: a leitura não ficou completa; os números podem estar subestimados.'}</p>` +
      tabela(cabU, linU, comH ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5]) +
      // v1.13: despachos × decisões pela TPU
      (() => { const R = M.DD, PM = (M.DDM || []).filter((x) => x.comListas); let h = '';
        if (R && R.ok && R.total) { const n = R.n, q = (k) => fmtN(n[k] || 0);
          h += `<p>Despachos e decisões pelo movimento lançado (Estatística de Minutas, Unidade inteira, documentos criados de ${esc((R.periodo || [])[0] || '—')} a ${esc((R.periodo || [])[1] || '—')}): de ${fmtN(R.total)} documento(s) de despacho/decisão, ${q('despacho')} despacho(s) e ${q('decisao')} decisão(ões)${n.despdec ? `; ${q('despdec')} com movimento que a TPU tem nos dois grupos` : ''}${n.sentenca ? `; ${q('sentenca')} com movimento de julgamento` : ''}${n.serv ? `; ${q('serv')} com movimento de serventuário` : ''}${n.nid ? `; ${q('nid')} não identificado(s)` : ''}${n.semEvento ? `; ${q('semEvento')} sem evento` : ''}.</p>`;
          ref('Produtividade dos magistrados', 'Despachos × decisões: o eproc não informa o código da TPU do evento; a classificação compara a descrição do evento com o texto padrão de cada movimento da TPU (grupos Magistrado e Serventuário; versão de 12/09/2026; textos consultados no SGT/CNJ em 09/11/2026). A Estatística de Minutas não informa quem assinou e filtra pela data de criação da minuta.'); }
        if (PM.length) { h += tabela(['Magistrado(a)', 'Minutas de despacho/decisão', 'Despacho', 'Decisão', 'Despacho ou decisão (TPU)', 'Mais de um tipo no processo', 'Sem evento correspondente'], PM.map((x) => [nMag(x.nome), fmtN(x.minutas), fmtN(x.despacho), fmtN(x.decisao), fmtN(x.despdec), fmtN(x.misto), fmtN(x.semEvento + x.semProcesso)]), [1, 2, 3, 4, 5, 6]);
          ref('Produtividade dos magistrados', 'Divisão por magistrado: cada minuta de despacho/decisão assinada é ligada aos eventos de despacho e de decisão lançados pelo mesmo magistrado no mesmo processo, no período; processo com eventos dos dois tipos, ou sem evento, fica em coluna própria.'); }
        return h; })() +
      // v0.89: contagem da Unidade inteira e conferência com a Estatística de Minutas
      (() => { const C = conferenciaEstatistica(PU, PD && PD.MN); const fl = PU.filtro ? 'A contagem é da Unidade inteira, sem o filtro de competência (o processo sentenciado costuma ser baixado e sairia da seleção). ' : '';
        if (!C) { ref('Produtividade dos magistrados', fl); return ''; }
        ref('Produtividade dos magistrados', `${fl}Conferência com a Estatística de Minutas (Unidade inteira, todos os usuários): sentenças ${fmtN(C.at.sentencas)} na Área de Trabalho × ${fmtN(C.est.sentencas)} na Estatística; despachos/decisões ${fmtN(C.at.despDec)} × ${fmtN(C.est.despDec)}.${C.iguais ? '' : ' A Estatística filtra pela data de criação da minuta; a Área de Trabalho, pela data da assinatura.' + (C.criadasAntes && (C.criadasAntes.sentencas || C.criadasAntes.despDec) ? ` ${fmtN(C.criadasAntes.sentencas)} sentença(s) e ${fmtN(C.criadasAntes.despDec)} despacho(s)/decisão(ões) assinados no período foram criados antes dele.` : '')}`); return ''; })() +
      ((T.homolog || PD.homologMinutas) ? (ref('Produtividade dos magistrados', `Homologatórias de projeto do juiz leigo: ${T.homolog ? 'eventos “Homologada a decisão do juiz leigo”' : 'Estatística de Minutas (sentenças criadas pelos juízes leigos e juntadas; estimativa pela data de criação)'}.`), `<p>Homologatórias de projeto do juiz leigo (Lei nº 9.099/1995, art. 40): ${fmtN(T.homolog || PD.homologMinutas)}.</p>`) : '') +
      `<p>${PD.apurado ? `Embargos de declaração julgados no período: ${fmtN(T.embargos || 0)}.${(() => { const H = PD.HL || homologacoesNoPeriodo(PD.ap); return H ? esc(notaHomologacoes(H).replace(/^ · /, ' Juiz leigo: ')) + '.' : ''; })()}${T.outros ? ` Outros atos do magistrado da TPU (Cooperação Judiciária, Voto), lançados por magistrado: ${fmtN(T.outros)}.` : ''} Audiências realizadas no período: ${fmtN(PD.aud.total)}; presididas pelo magistrado: ${fmtN(T.audiencias || 0)}.` : ''}</p>`);
  } else if (PD && PD.apurado && (PD.porMag.length || PD.aud.total)) {
    const T = PD.totais, sh = PD.juizado || T.homolog || T.homologOutro;
    // v0.51: só despachos, decisões e sentenças de usuários reconhecidos como magistrado; os demais em tabela própria
    const si = !!(T.indistintos || (PD.porOutros || []).some((x) => x.indistintos));   // v1.13
    const cabP = ['Magistrado(a)', 'Sentenças próprias', ...(sh ? ['Homologatórias (juiz leigo)'] : []), 'Decisões interlocutórias', 'Despachos', ...(si ? ['Despacho ou decisão (TPU não distingue)'] : []), 'Embargos de declaração', 'Total de atos'];
    let linP = (x, nf = nMag) => [nf(x.nome), fmtN(x.sentencas), ...(sh ? [fmtN(x.homolog) + (x.homologOutro ? ` (+${fmtN(x.homologOutro)} sem tipo)` : '')] : []), fmtN(x.decisoes), fmtN(x.despachos), ...(si ? [fmtN(x.indistintos || 0)] : []), fmtN(x.embargos), fmtN(x.total)];
    const totP = ['<b>Total</b>', fmtN(T.sentencas), ...(sh ? [fmtN(T.homolog)] : []), fmtN(T.decisoes), fmtN(T.despachos), ...(si ? [fmtN(T.indistintos || 0)] : []), fmtN(T.embargos), fmtN(T.sentencas + T.homolog + T.homologOutro + T.decisoes + T.despachos + (T.indistintos || 0) + T.embargos + (T.outros || 0))];
    const magsP = PD.porMag.filter((x) => x.total), outrosP = PD.porOutros || [];
    if ([...magsP, ...outrosP].some((x) => x.procs != null)) { cabP.push('Processos distintos'); const f0 = linP; linP = (x, nf) => [...f0(x, nf), x.procs == null ? '—' : fmtN(x.procs)]; totP.push(''); }
    ref('Produtividade dos magistrados', (true ? `Processos com movimentação de usuário interno no período (Relatório da Movimentação por Dia/Período): ${fmtN(PD.universo)}; com eventos lidos: ${fmtN(PD.lidos)}${PD.ap.parcial ? ' (apuração parcial)' : ''}.` : `Sem apuração completa no eproc para o período: números da amostra de ${fmtN(PD.lidos)} processo(s) com eventos lidos.`) +
      ` Cada ato é contado na data do evento no eproc, lançado com a assinatura da minuta; movimentações canceladas não contam. Classificação pelo movimento da Tabela Processual Unificada (Resolução CNJ nº 46/2007)` +
      (sh ? `; nos Juizados, as sentenças homologatórias de projeto do juiz leigo (Lei nº 9.099/1995, art. 40) estão separadas das sentenças do próprio magistrado.` : '.') + (PD.homologMinutas ? ` Os eventos do período não trazem “Homologada a decisão do juiz leigo” (a homologação é lançada como julgamento comum); pela Estatística de Minutas, ${fmtN(PD.homologMinutas)} sentença(s) criada(s) pelos juízes leigos foram juntadas ao processo no período, o que indica o número de homologatórias (estimativa: a data é a de criação da minuta). Na tabela, as sentenças de cada magistrado incluem essas homologações.` : '') + ' Para fins oficiais prevalecem os dados do sistema de estatística do TJPR.');
    out.push(`<h2>8.2 Produtividade dos magistrados</h2><p>Período: ${brIso(PD.ini)} a ${brIso(PD.fim)}. Atos do magistrado no período, pelo movimento lançado no eproc.</p>` +
      tabela(cabP, [...magsP.map((x) => linP(x)), ...(magsP.length > 1 ? [totP] : [])], cabP.map((_, i) => i).slice(1)) +
      (outrosP.length ? `<p>Despachos, decisões e sentenças lançados por usuários não reconhecidos como magistrado (não somados acima; conferir se se trata de magistrado substituto/cooperador ou de servidor):</p>` + tabela(['Usuário', ...cabP.slice(1)], outrosP.map((x) => linP(x, nUsr)), cabP.map((_, i) => i).slice(1)) : '') +
      (PD.porLeigo.length ? tabela(['Juiz(a) leigo(a)', 'Projetos no período'], PD.porLeigo.map((x) => [nLeigo(x.nome), fmtN(x.projetos)]), [1]) : '') +
      `<p>Audiências realizadas no período: ${fmtN(PD.aud.total)}; presididas pelo magistrado: ${fmtN(T.audiencias)}.</p>`);
  }
  // 8.3 Estatística de Minutas (documentos juntados; data de criação da minuta)
  const MN = PD && PD.MN;
  if (MN && MN.usuarios.length) {
    const CJ = ['Sentença', 'Despacho/Decisão', 'Despacho', 'Embargos de declaração', 'Juiz leigo (projetos)'].filter((c) => MN.totCat[c]);
    const catsO = MN.porOrgao ? CAT_ORGAO_MIN.filter((c) => MN.porOrgao.some((o) => o.cats[c])) : [];
    ref('Estatística de Minutas', 'Tela “Estatística de Minutas” do eproc, documentos anexados ao processo, pela data de criação da minuta (critério da tela, diferente da data de assinatura usada em 8.2). O usuário dessa tela é quem criou a minuta, não necessariamente quem assinou. Assessoria: usuários não reconhecidos como magistrado, juiz leigo ou conciliador que elaboram minutas de despacho, decisão e sentença.');
    out.push(`<h2>8.3 Estatística de Minutas</h2><p>Documentos produzidos de ${esc(MN.periodo.ini)} a ${esc(MN.periodo.fim)}.</p>` +
      (CJ.length ? tabela(['Tipo de ato', 'Documentos (Unidade)'], CJ.map((c) => [esc(c), fmtN(MN.totCat[c])]), [1]) : '') +
      (MN.porOrgao ? tabela(['Órgão/Juízo', ...catsO, 'Total'], MN.porOrgao.map((o) => [esc(o.nome), ...catsO.map((c) => o.cats[c] ? fmtN(o.cats[c]) : '—'), fmtN(o.total)]), catsO.map((_, k) => k + 1).concat(catsO.length + 1)) : '') +
      (() => { // v0.51: assessoria (minutas de despacho, decisão e sentença) separada da secretaria (demais atos)
        const G = gruposMinutas(MN, PD.ap), cJ = CAT_JUR_MIN.filter((c) => MN.cats.includes(c));
        return (G.assessoria.length ? `<h3>Assessoria do magistrado — minutas de despacho, decisão e sentença</h3><p>Minutas elaboradas pela assessoria; não se somam à produtividade dos magistrados.</p>` +
            tabela(['Usuário', ...cJ, 'Total'], G.assessoria.map((u) => [nUsr(u.nome), ...cJ.map((c) => u.cats[c] ? fmtN(u.cats[c]) : '—'), fmtN(u.jur)]), cJ.map((_, k) => k + 1).concat(cJ.length + 1)) : '') +
          ''; })());
  }
  // v1.00: 8.3.1 ato do magistrado lançado com movimento de serventuário (TPU) — Estatística de Minutas, Tipo documento × Evento
  const MS = M.MS;
  if (MS && MS.fonte === 'ok' && MS.totalJur) ref('Movimento lançado nos atos do magistrado', `Estatística de Minutas agrupada por tipo de documento e evento (documentos criados de ${esc((MS.periodo || [])[0] || '—')} a ${esc((MS.periodo || [])[1] || '—')} e juntados). Na Tabela Processual Unificada do CNJ (Resolução CNJ nº 46/2007), sentença, decisão e despacho são movimentos do grupo Magistrado; ato ordinatório, juntada, expedição, intimação, remessa, conclusão e audiência são do grupo Serventuário.`);
  if (MS && MS.fonte === 'ok' && MS.totalJur) out.push(`<h3>8.3.1 Movimento lançado nos atos do magistrado (TPU do CNJ)</h3><p>Dos ${fmtN(MS.totalJur)} documento(s) de sentença, despacho/decisão e embargos: ${fmtN(MS.mag)} com movimento do grupo Magistrado; <b>${fmtN(MS.nServ)} com movimento de serventuário</b>; ${fmtN(MS.leigo)} com evento do juiz leigo; ${fmtN(MS.nNid)} com evento não identificado pelas regras do painel; ${fmtN(MS.semEvento)} sem evento.</p>` +
    (MS.serv.length ? tabela(['Tipo de documento', 'Evento lançado', 'Documentos'], MS.serv.map((x) => [esc(x.tipo), esc(corta(x.evento, 90)), fmtN(x.qtd)]), [2]) : ''));
  // 8.4 v0.52: atos da secretaria, separados da produtividade dos magistrados
  if (MN && MN.usuarios.length) {
    const G = gruposMinutas(MN, PD.ap);
    if (G.secretaria.length) ref('Atos da secretaria', `Documentos que não são despacho, decisão ou sentença (Estatística de Minutas, por usuário criador)${G.temEventos ? ' e total de eventos lançados por usuário no período (Relatório da Movimentação por Dia/Período)' : ''}.`);
    if (G.secretaria.length) out.push(`<h2>8.4 Atos da secretaria</h2><p>Período: ${esc(MN.periodo.ini)} a ${esc(MN.periodo.fim)}. Não integram a produtividade dos magistrados.</p>` +
      tabela(['Usuário', ...G.catsSec, 'Total de documentos', ...(G.temEventos ? ['Eventos lançados'] : [])], G.secretaria.slice(0, 40).map((u) => [nUsr(u.nome), ...G.catsSec.map((c) => u.cats[c] ? fmtN(u.cats[c]) : '—'), u.sec ? fmtN(u.sec) : '—', ...(G.temEventos ? [u.eventos != null ? fmtN(u.eventos) : '—'] : [])]), G.catsSec.map((_, k) => k + 1).concat(G.catsSec.length + 1, G.catsSec.length + 2)));
  }
  // v0.56: 8.5 Área de Trabalho de Minutas
  const AT = M.AT;
  if (AT && (AT.mags.length || (AT.A && AT.A.processos.length))) {
    const A = AT.A || {};
    ref('Área de Trabalho de Minutas', `Minutas › Área de Trabalho do eproc (somente pesquisa): minutas de sentença e de despacho/decisão com a ação “Assinar minuta”, por assinante efetivo; cada minuta conta uma vez, no mês da última assinatura. Não contam os status ${esc(ROT_STATUS_FORA_AT)}. A coluna “Movimentação” repete os eventos de 8.2 (outra fonte, outro critério de data), para cruzamento.`);
    out.push(`<h2>8.5 Área de Trabalho de Minutas</h2><p>Período: ${brIso(AT.ini)} a ${brIso(AT.fim)}.</p>` +
      (AT.mags.length ? tabela(['Magistrado(a)', 'Sentenças', 'Despachos/decisões', 'Total', 'Processos', 'Criação → assinatura (média)', 'Movimentação: sentenças / demais atos'],
        AT.mags.map((x) => [nMag(x.nome), fmtN(x.sentencas), fmtN(x.despDec), fmtN(x.total), fmtN(x.nProcs), x.B.n ? `${fmtN(x.B.media)} d` : '—', x.mov ? `${fmtN(x.mov.sentencas)} / ${fmtN(x.mov.despDec + x.mov.embargos)}` : '—']), [1, 2, 3, 4, 5, 6]) : '') +
      (A.processos && A.processos.length ? `<p>Processos conclusos com minuta pronta: ${fmtN(A.processos.length)}; dias em conclusão: média ${A.dias ? fmtN(A.dias.media) : '—'}, mediana ${A.dias ? fmtN(A.dias.mediana) : '—'}, maior ${A.dias ? fmtN(A.dias.max) : '—'}.${A.cruz ? ` Dos ${fmtN(A.cruz.sitConc)} processos conclusos, ${fmtN(A.cruz.comMinuta.length)} têm minuta e ${fmtN(A.cruz.semMinuta.length)} não têm.` : ''}</p>` : ''));
  }
  // v1.21: 8.6 atos sem assinatura de magistrado (Área de Trabalho de Minutas, assinante efetivo)
  const SM = AT && AT.semMag;
  if (SM) {
    const ROT = { sentencas: 'Sentença', despDec: 'Despacho/decisão', leigo: 'Documento de juiz leigo' };
    const nAss = (a) => (a.papel === 'leigo' ? nLeigo : a.papel === 'magistrado' ? nMag : a.papel === 'conciliador' ? nConc : nUsr)(a.nome) + ` (${esc(a.papel === 'leigo' ? 'juiz leigo' : a.papel || 'papel não identificado')})`;
    const cabS = [...(op.numeros ? ['Processo'] : []), 'Tipo', 'Documento', 'Assinatura', 'Status', 'Assinante(s)', 'Ato posterior de magistrado no processo'];
    const tabS = (xs) => tabela(cabS, xs.map((x) => [...(op.numeros ? [esc(x.p)] : []), ROT[x.cat] || '—', esc(x.d || '—'), esc(x.dt || '—'), esc(x.st || '—'), x.ass.map(nAss).join('<br>'), x.atoPosteriorMag ? 'sim' : '<b>não</b>']));
    const porCat = (xs) => ['sentencas', 'despDec', 'leigo'].map((c) => [c, xs.filter((x) => x.cat === c).length]).filter(([, n]) => n).map(([c, n]) => `${fmtN(n)} ${c === 'sentencas' ? 'sentença(s)' : c === 'despDec' ? 'despacho(s)/decisão(ões)' : 'documento(s) de juiz leigo'}`).join(', ');
    const tot = SM.leigo.length + SM.outros.length + SM.aConferir.length;
    const tiposTxt = SM.tiposLeigo.length ? `Tipos de documento de juiz leigo pesquisados: ${esc(SM.tiposLeigo.join(', '))}; ${fmtN(SM.docsLeigo)} assinado(s) no período, ${fmtN(SM.docsLeigoComMag)} com assinatura também de magistrado.` : 'A Área de Trabalho não ofereceu tipo de documento próprio de juiz leigo; foram verificadas as minutas de sentença e de despacho/decisão.';
    ref('Atos sem assinatura de magistrado', `Minutas › Área de Trabalho do eproc (somente pesquisa), filtro do histórico “Assinar minuta” no período: minutas de sentença, de despacho/decisão e documentos de juiz leigo anexados ao processo e sem nenhum assinante efetivo reconhecido como magistrado. Papel do assinante pelo cadastro da Lista de Usuários e pelos nomes do painel. “Ato posterior de magistrado”: minuta de sentença ou de despacho/decisão assinada por magistrado no mesmo processo, na mesma data ou depois, dentro do período; não substitui a conferência do processo no eproc (homologação por ato separado, assinatura fora do período).`);
    out.push(`<h2>8.6 Atos sem assinatura de magistrado</h2><p>Período: ${brIso(AT.ini)} a ${brIso(AT.fim)}. ${tot ? `Foram encontradas ${fmtN(tot)} minuta(s) anexada(s) ao processo, com assinatura no período, sem assinatura de magistrado.` : 'Não foi encontrada minuta de sentença, de despacho/decisão ou de juiz leigo anexada ao processo, com assinatura no período, sem assinatura de magistrado.'} A minuta do juiz leigo só assinada por ele e ainda não anexada aguarda a homologação e consta da seção 8 (Manual do Juiz Leigo, itens 12 e 13). ${tiposTxt}${SM.leigoFalhou ? ` <b>A pesquisa dos documentos de juiz leigo não respondeu em ${fmtN(SM.leigoFalhou)} mês(es); o resultado desses meses não foi verificado.</b>` : ''}${(AT.meses || []).some((x) => !x.ok) ? ` <b>A Área de Trabalho não respondeu em: ${esc(AT.meses.filter((x) => !x.ok).map((x) => x.mes).join(', '))}; esses meses não foram verificados.</b>` : ''}</p>` +
      (SM.leigo.length ? `<h3>Atos do juiz leigo anexados sem assinatura de magistrado</h3><p><b>${fmtN(SM.leigo.length)} ato(s) anexado(s) ao processo com assinatura só de juiz leigo, sem assinatura de magistrado</b> (${porCat(SM.leigo)}); ${fmtN(SM.leigo.filter((x) => !x.atoPosteriorMag).length)} sem ato posterior de magistrado no mesmo processo, dentro do período. Na Lei nº 9.099/1995, art. 40, a decisão do juiz leigo é submetida ao juiz togado, que poderá homologá-la, proferir outra em substituição ou determinar diligências; pelo Manual do Juiz Leigo do TJPR, o documento só é inserido nos autos após a assinatura do magistrado.${op.numeros ? '' : ' Números dos processos omitidos neste relatório (opção do painel).'}</p>` + tabS(SM.leigo) : '') +
      (SM.outros.length ? `<h3>Sentenças, despachos e decisões assinados por outros usuários</h3><p>${fmtN(SM.outros.length)} minuta(s) (${porCat(SM.outros)}) anexada(s) ao processo com assinante(s) identificado(s) com papel diferente de magistrado.</p>` + tabS(SM.outros) : '') +
      ((SM.modeloComum || []).length ? `<h3>Modelo comum de minuta assinado por juiz leigo</h3><p>${fmtN(SM.modeloComum.length)} minuta(s) (${porCat(SM.modeloComum)}) de modelo comum com assinatura de juiz leigo. O Manual do Juiz Leigo (item 6.1) torna obrigatório o uso dos modelos próprios do juiz leigo.</p>` + tabS(SM.modeloComum) : '') +
      (SM.aConferir.length ? `<h3>Minutas com assinante não identificado</h3><p>${fmtN(SM.aConferir.length)} minuta(s) (${porCat(SM.aConferir)}) sem assinante reconhecido como magistrado, com assinante sem nome ou sem papel identificado no painel; pode ser magistrado não reconhecido.</p>` + tabS(SM.aConferir) : ''));
  }
  // 9. Maiores litigantes (pessoa física anonimizada quando a opção está marcada; pessoas jurídicas e entes públicos ficam com o nome)
  if (LG && !LG.semColunas && LG.lista.length) {
    const nPF = nomeP('Pessoa física');
    ref('Maiores litigantes', 'Partes principais (colunas “Autores Principais” e “Réus Principais” da Lista de Processos). Tipo de pessoa estimado pelo nome; pessoa física anonimizada quando a opção está marcada.');
    out.push(`<h2>9. Maiores litigantes</h2><p>${fmtN(LG.processos)} processos ativos analisados.</p>` +
      tabela(['#', 'Parte', 'Tipo (estimado)', 'Polo ativo', 'Polo passivo', 'Processos', '% dos ativos'], LG.lista.slice(0, 15).map((x, i) => [String(i + 1), x.pj ? esc(x.nome) : nPF(x.nome), x.pj ? 'pessoa jurídica / ente' : 'pessoa física (provável)', fmtN(x.a), fmtN(x.r), fmtN(x.total), pct(x.total, LG.processos)]), [3, 4, 5, 6]));
  }
  // v1.06: a conferência cruzada (fontes e valores do eproc) vai para as Referências técnicas
  const tecConf = M.CF.length ? `<h3>Conferência cruzada dos números</h3>` + tabela(['Indicador', 'Fontes e valores', 'Resultado', 'Observação'],
    M.CF.map((r) => [esc(r.ind), r.fontes.map(([f, v]) => `${esc(f)}: <b>${esc(typeof v === 'number' ? fmtN(v) : v)}</b>`).join('<br>'), ST_CONF[r.status][1], esc(r.obs)])) : '';
  if (M.RM && M.RM.ok) ref('Remessas em aberto aos juízes leigos', `Fonte: ${esc(M.RM.fonte)}.`);
  if (M.RM && M.RM.ok) out.push(`<h2>10. Remessas em aberto aos juízes leigos</h2><p>${fmtN(M.RM.total)} remessa(s) em aberto${M.RM.soRelatorio.length || M.RM.soLocalizador.length ? `; ${fmtN(M.RM.soRelatorio.length)} só no relatório do eproc e ${fmtN(M.RM.soLocalizador.length)} só no localizador do leigo` : ''}.</p>` +
    tabela(['Juiz(a) leigo(a)', 'Remessas em aberto', 'Média (dias)', 'Mediana', 'Mais antiga', `Acima de ${M.RM.lim} dias`], M.RM.porLeigo.map((x) => [nLeigo(x.nome), fmtN(x.n), d(x.media), d(x.mediana), d(x.max), fmtN(x.acima)]), [1, 2, 3, 4, 5]));
  if (m.topLocs.length) out.push(`<h2>11. Localizadores com mais processos</h2>` + tabela(['Localizador', 'Tipo', 'Etapa', 'Processos'],
    m.topLocs.map(([n, q]) => [ln(n), M.L.tipos.get(n) === 'sistema' ? 'sistema' : 'órgão', esc(FASE[faseDe(n)].nome), fmtN(q)]), [3]));
  // v0.63: as Orientações à Unidade ficam só na seção editável “Orientações” (texto final), conforme a seleção no painel
  if (op.numeros) {
    const concAcima = m.concProcs.filter((p) => { const t = TIPOS_ATO.find((k) => k.id === p.tipo); return t && t.prazo && p.d != null && p.d > t.prazo; }).sort((a, b) => b.d - a.d);
    const leigoAcima = M.leigoLocs.filter((x) => x.est === 'com').flatMap((x) => x.procs.map((p) => ({ ...p, d: p.diasLoc ?? p.diasU }))).filter((p) => p.d != null && p.d > m.leigo.lim).sort((a, b) => b.d - a.d);
    out.anexo = (`<h2>Anexo – Processos acima das referências</h2><h3>Conclusos acima do prazo de referência (dias úteis)</h3>` +
      tabela(['Processo', 'Tipo', 'Localizador', 'Dias'], concAcima.map((p) => [esc(p.p), esc(nomeTipo(p.tipo)), ln(p.loc), fmtN(p.d)]), [3]) +
      `<h3>Com o juiz leigo há mais de ${m.leigo.lim} dias úteis</h3>` + tabela(['Processo', 'Localizador', 'Dias'], leigoAcima.map((p) => [esc(p.p), ln(p.loc), fmtN(p.d)]), [2]) +
      (M.RQ && M.RQ.rpvAcima.length ? `<h3>RPV aguardando pagamento há mais de ${M.RQ.LIM_RPV} dias no localizador</h3>` + tabela(['Processo', 'Competência', 'Localizador', 'Dias'], [...M.RQ.rpvAcima].sort((a, b) => b.d - a.d).map((p) => [esc(p.p), esc(p.comp ? COMP[p.comp].nome : '—'), ln(p.loc), fmtN(p.d)]), [3]) : '') +
      (M.RQ && M.RQ.abertasRpvAcima.length ? `<h3>RPV expedida sem pagamento registrado nos eventos (mais de ${M.RQ.LIM_RPV} dias)</h3>` + tabela(['Processo', 'Competência', 'Expedição', 'Dias'], M.RQ.abertasRpvAcima.map((x) => [esc(x.p), esc(x.comp ? COMP[x.comp].nome : '—'), x.data.toLocaleDateString('pt-BR'), fmtN(x.dias)]), [3]) : '') +
      (M.CT || []).filter((k) => k.acima.length).map((k) => `<h3>${esc(k.nome)}: mais de ${k.limite} dias no localizador</h3>` + tabela(['Processo', 'Localizador', 'Dias'], [...k.acima].sort((a, b) => b.d - a.d).map((p) => [esc(p.p), ln(p.loc), fmtN(p.d)]), [2])).join('') +
      (M.T.ativos.length ? `<h3>Ativos mais antigos (desde a autuação)</h3>` + tabela(['Processo', 'Classe', 'Autuação', 'Dias'], M.T.ativos.slice(0, 20).map((x) => [esc(x.p), esc(x.classe), x.d.toLocaleDateString('pt-BR'), fmtN(x.idade)]), [3]) : ''));
  }
  // v1.04: itens retirados pelo usuário saem do corpo e do anexo (a lista de itens usa a versão completa)
  const corpo = out.join('\n'), anexo = out.anexo || '';
  // v1.06: referências técnicas (fontes, critérios e limitações), agrupadas pela seção de origem
  const grupos = new Map(); for (const [sec, t] of tec) { if (!grupos.has(sec)) grupos.set(sec, []); if (!grupos.get(sec).includes(t)) grupos.get(sec).push(t); }
  const tecnico = grupos.size ? `<h2>Referências técnicas</h2><p>Fontes do eproc, critérios de cálculo e limitações dos dados usados neste relatório. Os dados foram obtidos por consulta ao eproc, somente leitura, pelo Painel da Unidade – eproc. A etapa e o tipo de ato de cada localizador são estimados pelo nome e podem ter sido ajustados no painel. Prazos e tempos de localizador, de conclusão, da conclusão ao ato e com o juiz leigo são contados em dias úteis (CPC, art. 219): não contam sábados, domingos, feriados nacionais, o período de 20 de dezembro a 20 de janeiro (CPC, art. 220) os feriados e suspensões de prazo cadastrados no eproc${st.feriadosEproc && st.feriadosEproc.itens.length ? ` (${fmtN(st.feriadosEproc.itens.length)} registro(s), ${fmtN(st.feriadosEproc.datas.size)} dia(s), tela “${esc(st.feriadosEproc.tela || 'Feriados')}”)` : ' (tela de feriados não lida nesta coleta)'} e os dias informados no painel${st.feriadosExtra && st.feriadosExtra.size ? ` (${fmtN(st.feriadosExtra.size)})` : ' (nenhum)'}; exclui-se o dia do começo (CPC, art. 224). Ficam em dias corridos: idade do acervo, duração até a baixa, tempo sem movimentação (critério do Relatório Geral), prazo de pagamento da RPV e os controles de réu preso e do ECA (CPP, art. 798; ECA, art. 152, § 2º).</p><ul>` +
    [...grupos].map(([sec, ts]) => `<li><b>${esc(sec)}:</b> ${ts.join(' ')}</li>`).join('') + '</ul>' + tecConf : '';
  return { corpo: filtrarRel(corpo, ''), anexo: filtrarRel(anexo, 'anexo:'), tecnico: filtrarRel(tecnico, 'tecnico:'), corpoCompleto: corpo, anexoCompleto: anexo, tecnicoCompleto: tecnico };
}

/* ---------- v1.04: incluir/retirar itens do relatório ---------- */
// Cada item é um título <h2>/<h3> do relatório; a chave é o título sem número nem parênteses (o h3 leva a chave da seção h2 acima)
let relFora = new Set();
const chaveTit = (t) => norm(String(t).replace(/<[^>]+>/g, '')).replace(/\([^)]*\)/g, ' ').replace(/^[\d.\s]+/, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function blocosRel(html, pref) {
  const out = []; let pai = '';
  for (const p of String(html).split(/(?=<h[23]>)/)) {
    const m = p.match(/^<h([23])>([\s\S]*?)<\/h\1>/);
    if (!m) { out.push({ nivel: 0, html: p }); continue; }
    const tit = m[2].replace(/<[^>]+>/g, '').trim(), k = chaveTit(tit);
    if (m[1] === '2') pai = k;
    out.push({ nivel: +m[1], titulo: tit, chave: pref + (m[1] === '2' ? k : (pai ? pai + '›' : '') + k), html: p });
  }
  return out;
}
function filtrarRel(html, pref) {
  let foraSec = false;
  return blocosRel(html, pref).filter((b) => { if (b.nivel === 2) foraSec = relFora.has(b.chave); return b.nivel === 0 ? !foraSec : !foraSec && !relFora.has(b.chave); }).map((b) => b.html).join('');
}
// Itens da parte editável: os títulos h3 de primeiro nível e o bloco das orientações à Unidade
function itensTexto(raiz) {
  return [...raiz.children].map((el) => { const h = el.tagName === 'H3' ? el : el.matches('[data-bloco]') ? el.querySelector('h3') : null;
    return h ? { el, bloco: el !== h, titulo: h.textContent.trim(), chave: 'texto:' + chaveTit(h.innerHTML) } : null; }).filter(Boolean);
}
function filtrarTexto(raiz) {
  let fora = false;
  for (const el of [...raiz.children]) {
    const it = itensTexto({ children: [el] })[0];
    if (it && it.bloco) { fora = false; if (relFora.has(it.chave)) el.remove(); continue; }
    if (it) fora = relFora.has(it.chave);
    if (fora) el.remove();
  }
}
async function carregarRelFora() { try { const { relItensFora = [] } = await chrome.storage.local.get('relItensFora'); relFora = new Set(relItensFora); } catch (_) { relFora = new Set(); } }
async function salvarRelFora() { await chrome.storage.local.set({ relItensFora: [...relFora] }); }
function renderItensRel(M) {
  const tab = $('#relItens'); if (!tab || !M) return;
  const sec = secoesRelatorio(M, opRel());
  const grupos = [['Dados do relatório', blocosRel(sec.corpoCompleto, '').filter((b) => b.nivel)],
    ['Determinações e recomendações (parte editável)', itensTexto($('#relTexto')).map((x) => ({ ...x, nivel: 3 }))],
    ...(opRel().numeros ? [['Anexo', blocosRel(sec.anexoCompleto, 'anexo:').filter((b) => b.nivel)]] : []),
    ['Final', blocosRel(sec.tecnicoCompleto, 'tecnico:').filter((b) => b.nivel)]];
  let total = 0, fora = 0;
  tab.innerHTML = '<tbody>' + grupos.filter(([, l]) => l.length).map(([g, l]) => `<tr class="grp"><td colspan="3">${esc(g)}</td></tr>` + l.map((b) => {
    const f = relFora.has(b.chave); total++; if (f) fora++;
    return `<tr class="${f ? 'fora' : ''}"><td class="tit ${b.nivel === 3 ? 'n3' : ''}">${esc(b.titulo)}</td><td>${f ? 'retirado' : 'incluído'}</td><td><button type="button" class="btn btn-s ${f ? '' : 'btn-sec'}" data-relitem="${esc(b.chave)}">${f ? 'Incluir no relatório' : 'Retirar do relatório'}</button></td></tr>`;
  }).join('')).join('') + '</tbody>';
  $('#relItensResumo').textContent = fora ? `— ${fmtN(fora)} de ${fmtN(total)} item(ns) retirado(s)` : `— todos os ${fmtN(total)} itens incluídos`;
}
$('#relItens').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-relitem]'); if (!b) return;
  const k = b.dataset.relitem; if (relFora.has(k)) relFora.delete(k); else relFora.add(k);
  await salvarRelFora(); renderItensRel(relM);
});
$('#relItensTodos').addEventListener('click', async () => { relFora.clear(); await salvarRelFora(); renderItensRel(relM); });
$('#relItensNenhum').addEventListener('click', async () => {
  const sec = secoesRelatorio(relM, opRel());
  for (const b of [...blocosRel(sec.corpoCompleto, ''), ...blocosRel(sec.anexoCompleto, 'anexo:'), ...blocosRel(sec.tecnicoCompleto, 'tecnico:')]) if (b.nivel) relFora.add(b.chave);
  for (const x of itensTexto($('#relTexto'))) relFora.add(x.chave);
  await salvarRelFora(); renderItensRel(relM);
});
$('#relNums').addEventListener('change', () => renderItensRel(relM));

/* v0.27: identidade visual do modelo institucional TJPR (capa, cabeçalho com brasão, rodapé, cores).
   Imagens e fonte (Barlow, OFL, semelhante à D-DIN do modelo) vão embutidas como data URI,
   para que o HTML e o Word baixados fiquem completos sem depender da extensão. */
const ATIVOS_REL = { capa: 'img/capa_tjpr.jpg', brasao: 'img/brasao_pr.jpg',
  f400: 'fontes/barlow-latin-400-normal.woff2', f400i: 'fontes/barlow-latin-400-italic.woff2',
  f700: 'fontes/barlow-latin-700-normal.woff2', f700i: 'fontes/barlow-latin-700-italic.woff2' };
let ativosRel = null;
async function ativosRelatorio() {
  if (ativosRel) return ativosRel;
  const out = {};
  await Promise.all(Object.entries(ATIVOS_REL).map(async ([k, cam]) => {
    try {
      const blob = await (await fetch(chrome.runtime.getURL(cam))).blob();
      out[k] = await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(blob); });
    } catch (e) { out[k] = ''; }
  }));
  return (ativosRel = out);
}

// modo: 'print' (imprimir/PDF) ou 'html' (arquivo .html); o Word (.docx) é montado à parte em docx.js
function documentoRelatorio(M, op, texto, modo = 'html', A = {}) {
  const c = st.coleta, sec = secoesRelatorio(M, op);
  const unidade = esc(nomeUnidade(c)), sigla = esc(siglaUnidade(c));
  const coletado = new Date(c.coletadoEm).toLocaleString('pt-BR'), gerado = new Date().toLocaleString('pt-BR');
  const word = modo === 'word';
  const fonte = (n, peso, estilo) => A[n] ? `@font-face{font-family:"Barlow";src:local("D-DIN"),url(${A[n]}) format("woff2");font-weight:${peso};font-style:${estilo}}` : '';
  const cabecalho = `<div class="cab">${A.brasao ? `<img src="${A.brasao}" alt="Brasão do Estado do Paraná" width="76">` : ''}<div class="cab-tit">TRIBUNAL DE JUSTIÇA DO ESTADO DO PARANÁ</div></div>`;
  const rodape = `<div class="rod"><div class="rod-e">Corregedoria-Geral da Justiça<br>Tribunal de Justiça do Estado do Paraná</div><div class="rod-d">${unidade}<br>Correição - eproc</div></div>`;
  const meta = `<b>${unidade}</b> (${sigla})<br>Dados lidos do eproc em ${coletado} · relatório gerado em ${gerado}<br>
Fonte: consulta feita pela assessoria correicional, por meio do Painel da Unidade - eproc.`;
  const capa = (!word && A.capa) ? `<section class="capa"><div class="capa-in"><img class="capa-fundo" src="${A.capa}" alt="">
<div class="capa-txt"><h1>Correição - eproc</h1><div class="capa-uni">${unidade}</div><div class="capa-meta">${meta}</div></div></div></section>` : '';
  const corpo = `${capa ? '' : `<h1 class="tit-doc">Correição - eproc</h1><div class="meta">${meta}</div>`}
<div class="tit-pag">Correição - eproc</div>
${sec.corpo}
<h2>Determinações e recomendações</h2>
<div class="texto">${texto}</div>
${sec.anexo}
${sec.tecnico}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório – ${unidade}</title>
<style>
${fonte('f400', 400, 'normal')}${fonte('f400i', 400, 'italic')}${fonte('f700', 700, 'normal')}${fonte('f700i', 700, 'italic')}
:root{--navy:#143143;--navy2:#123141;--teal:#3bb5a5;--teal-cl:#98d5d4;--teal-zb:#e6f4f3;--div:#62a09f}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
body{font-family:"D-DIN","Barlow","DIN Alternate","Roboto Condensed",Arial,sans-serif;font-size:11.5pt;color:#1a1a1a;line-height:1.5;margin:0;background:#e9edf0}
p{text-align:justify;text-indent:12.5mm;margin:0 0 6px}
td p,th p,li p,.capa p{text-indent:0}
h1{font-size:17pt;margin:0 0 4px}
h2{font-size:11.5pt;font-weight:700;text-transform:uppercase;color:#111;margin:20px 0 6px;padding-left:12.5mm;break-after:avoid}
h3{font-size:11.5pt;font-weight:700;color:#111;margin:12px 0 4px;padding-left:12.5mm;break-after:avoid}
ul,ol{margin:4px 0 8px;padding-left:20mm}li{text-align:justify;margin:2px 0}
.meta{color:#444;font-size:10pt;margin-bottom:12px}
table{border-collapse:collapse;width:100%;margin:8px 0 12px;font-size:9.5pt;line-height:1.35}
th,td{border:1px solid #c9dedd;padding:4px 7px;text-align:left;vertical-align:top}
th{background:var(--teal);color:#fff;font-weight:700;border-color:var(--teal)}
tbody tr:nth-child(even) td{background:var(--teal-zb)}
tr{break-inside:avoid}thead{display:table-header-group}
.r{text-align:right}
.texto{margin-top:8px}
.tit-pag{text-align:center;font-weight:700;text-transform:uppercase;font-size:11.5pt;margin:4px 0 18px}
.tit-doc{text-align:center;text-transform:uppercase;font-size:14pt;color:var(--navy)}
.tit-doc+.meta{text-align:center}
.cab{text-align:center}.cab img{display:block;margin:0 auto 6px;height:22mm;width:auto}
.cab-tit{font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:14pt;color:#111;letter-spacing:.2px}
.rod{display:flex;justify-content:space-between;gap:12mm;border-top:1.2px solid var(--navy);padding-top:2.5mm;font-size:7.5pt;font-weight:700;color:var(--navy2);line-height:1.3}
.rod-d{text-align:right}
/* capa */
/* a capa ocupa toda a área da página (fundo branco) para cobrir o cabeçalho e o rodapé repetidos */
.capa{position:relative;z-index:10;width:210mm;height:283mm;padding:0 14mm 14mm;margin:0 auto;background:#fff;break-after:page}
.capa-in{position:relative;width:100%;height:100%;overflow:hidden;color:#fff;background:var(--navy)}
.capa-fundo{position:absolute;inset:0;width:100%;height:100%}
.capa-txt{position:absolute;left:52.5%;right:6%;top:54.85%;transform:translateY(-50%)}
.capa h1{font-size:19pt;font-weight:700;text-transform:uppercase;line-height:1.15;margin:0 0 3mm;letter-spacing:.3px}
.capa-uni{font-size:12pt;font-weight:700;text-transform:uppercase;line-height:1.25;margin-bottom:3mm}
.capa-meta{font-size:8.5pt;line-height:1.4;color:#d6e6ea}.capa-meta b{display:none}
/* tela (arquivo .html): folhas simuladas */
@media screen{
  .folha{background:#fff;max-width:210mm;margin:16px auto;padding:14mm 30mm 12mm;box-shadow:0 2px 10px rgba(0,0,0,.15)}
  .capa{margin:16px auto;height:297mm;padding:14mm;box-shadow:0 2px 10px rgba(0,0,0,.15)}
  .pg>thead .esp,.pg>tfoot .esp{display:none}
  .pg,.pg>tbody>tr>td{border:0;padding:0;background:none!important}
  .cab{margin-bottom:16px}.cab-fixo,.rod-fixo{display:none}
  .folha>.rod{margin-top:20px}
  @media (max-width:800px){.folha{padding:16px}.capa{width:100%;height:auto;padding:8px}.capa-in{aspect-ratio:182/269}}
}
@media print{
  @page{size:A4;margin:14mm 0 0 0;@top-right{content:counter(page);font-family:"Barlow",Arial,sans-serif;font-size:10pt;color:#333;padding-right:28mm}}
  @page:first{margin:14mm 0 0 0;@top-right{content:none}}
  body{background:#fff}
  .capa{margin:0 auto}
  .folha{padding:0;margin:0}
  .folha>.cab,.folha>.rod{display:none}
  .cab-fixo{position:fixed;top:0;left:0;right:0}
  .rod-fixo{position:fixed;bottom:0;left:24mm;right:20mm;padding-bottom:11mm;background:#fff}
  .pg{width:100%;border:0;margin:0;font-size:inherit;line-height:inherit}
  .pg>thead>tr>td,.pg>tfoot>tr>td,.pg>tbody>tr>td{border:0;padding:0;background:none!important}
  .pg>thead .esp{height:40mm}.pg>tfoot .esp{height:26mm}
  .pg>tbody>tr>td{padding:0 30mm}
  .pg>tbody>tr{break-inside:auto}
}
</style>${word ? '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->' : ''}</head><body>
${word
    ? `<div class="folha">${cabecalho}${corpo}${rodape}</div>`
    : `${capa}<div class="folha">${cabecalho}<div class="cab-fixo">${cabecalho}</div><div class="rod-fixo">${rodape}</div>
<table class="pg"><thead><tr><td class="esp"></td></tr></thead><tfoot><tr><td class="esp"></td></tr></tfoot><tbody><tr><td>
${corpo}
</td></tr></tbody></table>${rodape}</div>`}
</body></html>`;
}

/* ---------- Card no painel ---------- */
let relM = null, relChave = '', relTimer;
const MODELO_TEXTO = 8;   // v1.29: redação correicional (determinações, recomendações, acompanhamento, disposições finais) · v1.03: estrutura completa
async function renderRelatorio(M) {
  relM = M;
  await carregarRelFora();
  const c = st.coleta, el = $('#relTexto');
  const chave = c.unidade;
  if (relChave === chave && document.activeElement === el) return;   // não sobrescreve durante a edição
  const { relatorioTexto = {} } = await chrome.storage.local.get('relatorioTexto');
  // texto salvo em modelo anterior é refeito no modelo atual; v1.03: a versão anterior editada fica guardada (relatorioTextoAnterior)
  const salvo = relatorioTexto[chave] && relatorioTexto[chave].modelo === MODELO_TEXTO ? relatorioTexto[chave] : null;
  if (relatorioTexto[chave] && !salvo) {
    const { relatorioTextoAnterior = {} } = await chrome.storage.local.get('relatorioTextoAnterior');
    const kb = `${chave}#modelo${relatorioTexto[chave].modelo || 1}`;
    if (!relatorioTextoAnterior[kb]) { relatorioTextoAnterior[kb] = relatorioTexto[chave]; await chrome.storage.local.set({ relatorioTextoAnterior }); }
  }
  if (relChave !== chave || !el.innerHTML.trim()) {
    el.innerHTML = salvo ? salvo.html : gerarTextoRelatorio(M);
    relChave = chave;
    // v0.62: texto salvo antes desta versão (só pontos de atenção): acrescenta uma vez o bloco das orientações marcadas
    if (salvo && !salvo.orientInserido && M.OR && M.OR.length && !el.querySelector('[data-bloco="orientacoes"]')) {
      el.insertAdjacentHTML('beforeend', blocoOrientacoes(M, orientacoesMarcadas(M), $('#relAnon').checked));
      await salvarTextoRelatorio();
    }
  }
  $('#relSalvo').textContent = salvo
    ? `Texto editado salvo neste navegador em ${new Date(salvo.em).toLocaleString('pt-BR')}.` + (salvo.coletadoEm !== c.coletadoEm ? ' Os dados foram atualizados depois da edição; use “Gerar novo texto” se quiser refazê-lo com os dados atuais.' : '')
    : 'Texto gerado automaticamente a partir dos dados. Edite à vontade: as alterações ficam salvas neste navegador.';
  renderItensRel(M);
}
async function salvarTextoRelatorio() {
  const { relatorioTexto = {} } = await chrome.storage.local.get('relatorioTexto');
  relatorioTexto[st.coleta.unidade] = { html: $('#relTexto').innerHTML, em: Date.now(), coletadoEm: st.coleta.coletadoEm, modelo: MODELO_TEXTO, orientInserido: true };
  await chrome.storage.local.set({ relatorioTexto });
  $('#relSalvo').textContent = `Texto salvo neste navegador às ${new Date().toLocaleTimeString('pt-BR')}.`;
}
const opRel = () => ({ numeros: $('#relNums').checked, anonimizar: $('#relAnon').checked });
// O texto editável vai para o documento sem scripts nem atributos de evento
function textoLimpo() {
  const t = document.createElement('div'); t.innerHTML = $('#relTexto').innerHTML;
  t.querySelectorAll('script,style,iframe,object').forEach((x) => x.remove());
  t.querySelectorAll('*').forEach((x) => [...x.attributes].forEach((a) => { if (/^on/i.test(a.name) || a.name === 'contenteditable') x.removeAttribute(a.name); }));
  filtrarTexto(t);   // v1.04: itens retirados do relatório
  return t.innerHTML;
}
function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob(['﻿' + conteudo], { type: tipo }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const nomeArq = (ext) => `relatorio-${norm(st.coleta.unidade.split('/')[0]).replace(/[^a-z0-9]+/g, '-')}-${new Date(st.coleta.coletadoEm).toISOString().slice(0, 10)}.${ext}`;

$('#relTexto').addEventListener('input', () => { clearTimeout(relTimer); relTimer = setTimeout(salvarTextoRelatorio, 600); });
$('#relRegerar').addEventListener('click', async () => {
  if (!relM) return;
  if (!confirm('Substituir o texto atual por um novo texto gerado a partir dos dados? As edições feitas serão perdidas.')) return;
  $('#relTexto').innerHTML = gerarTextoRelatorio(relM);
  await salvarTextoRelatorio();
  renderItensRel(relM);
});
$('#relImprimir').addEventListener('click', async () => {
  if (!relM) return;
  const doc = documentoRelatorio(relM, opRel(), textoLimpo(), 'print', await ativosRelatorio());
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.srcdoc = doc;
  // aguarda a fonte embutida carregar antes de abrir a impressão
  f.onload = async () => { try { await f.contentDocument.fonts.ready; } catch (e) {} f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
  document.body.appendChild(f);
});
// v0.64: Word em .docx de verdade (docx.js), com capa, cabeçalho e rodapé em todas as páginas, cores e a fonte Barlow embutida
const ATIVOS_DOCX = { capa: 'img/capa_tjpr.jpg', brasao: 'img/brasao_pr.jpg', r: 'fontes/barlow-latin-400-normal.ttf',
  b: 'fontes/barlow-latin-700-normal.ttf', i: 'fontes/barlow-latin-400-italic.ttf', bi: 'fontes/barlow-latin-700-italic.ttf' };
let ativosDocx = null;
async function bytesDocx() {
  if (ativosDocx) return ativosDocx;
  const out = {};
  await Promise.all(Object.entries(ATIVOS_DOCX).map(async ([k, cam]) => {
    try { out[k] = new Uint8Array(await (await fetch(chrome.runtime.getURL(cam))).arrayBuffer()); } catch (e) { out[k] = null; }
  }));
  return (ativosDocx = out);
}
$('#relWord').addEventListener('click', async () => {
  if (!relM) return;
  const bt = $('#relWord'), rot = bt.textContent;
  bt.disabled = true; bt.textContent = 'Gerando o .docx…';
  try {
    const c = st.coleta, sec = secoesRelatorio(relM, opRel()), B = await bytesDocx();
    const html = `<div class="tit-pag">Correição - eproc</div>${sec.corpo}<h2>Determinações e recomendações</h2><div class="texto">${textoLimpo()}</div>${sec.anexo}${sec.tecnico}`;
    const bytes = gerarDocx({ unidade: nomeUnidade(c), sigla: siglaUnidade(c), coletado: new Date(c.coletadoEm).toLocaleString('pt-BR'),
      gerado: new Date().toLocaleString('pt-BR'), html, capa: B.capa, brasao: B.brasao, fontes: { r: B.r, b: B.b, i: B.i, bi: B.bi } });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const a = document.createElement('a'); a.href = url; a.download = nomeArq('docx'); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) {
    alert('Não foi possível gerar o arquivo .docx: ' + (e && e.message || e));
  } finally { bt.disabled = false; bt.textContent = rot; }
});
$('#relHtml').addEventListener('click', async () => { if (relM) baixar(nomeArq('html'), documentoRelatorio(relM, opRel(), textoLimpo(), 'html', await ativosRelatorio()), 'text/html'); });

/* ---------- v0.18: atalho — orientações à Unidade para o texto do relatório ---------- */
function blocoOrientacoes(M, idx, anonimizar) {
  const an = anonimizar ? anonimizador() : (x) => x;
  const tx = (v) => esc(an(String(v || '')));
  const itens = idx.map((i) => M.OR[i]).filter(Boolean);
  if (!itens.length) return '';
  // v0.87: números dos autos indicados em cada orientação (só no texto local do relatório; o diagnóstico continua só com a contagem)
  const autos = (x) => { const ns = [...new Set((x.lista || []).filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim()))];
    return ns.length ? `<br><small><b>Autos indicados (${fmtN(ns.length)}):</b> ${ns.map(esc).join(', ')}</small>` : ''; };
  // v0.88: a tabela “Conclusos fora do gabinete, por localizador” saiu da parte editável (fica no card do painel); a orientação correspondente segue na tabela abaixo, com os autos indicados
  // v1.29: detalhamento — natureza, providência redigida (determinação com prazo / recomendação), fundamento e autos indicados
  const ord = [...itens].sort((a, b) => (natDe(a) === 'det' ? 0 : 1) - (natDe(b) === 'det' ? 0 : 1));
  let nD = 0, nR = 0;
  return `<div data-bloco="orientacoes"><h3>Detalhamento dos pontos apurados</h3><p>“Fato constatado” é o dado lido do eproc na data da coleta. Determinações: correção obrigatória, no prazo fixado. Recomendações: aperfeiçoamento da organização e das rotinas.</p>` +
    `<table><thead><tr><th>Nº</th><th>Natureza</th><th>Tema</th><th>Fato constatado</th><th>Providência</th></tr></thead><tbody>${ord.map((x) => { const d = natDe(x) === 'det'; const n = d ? `D${++nD}` : `R${++nR}`;
      return `<tr><td>${n}</td><td>${NAT[d ? 'det' : 'rec'][0]}</td><td>${tx(x.tema)}</td><td>${tx(x.fato)}${autos(x)}</td><td>${tx(textoProvidencia(x))}${x.fund ? `<br><small><b>Fundamento:</b> ${tx(x.fund)}</small>` : ''}</td></tr>`; }).join('')}</tbody></table></div><p></p>`;
}
// v0.62: orientações marcadas no card “Orientações à Unidade” (sem o card renderizado, as de prioridade alta e média, como o padrão das caixas)
function orientacoesMarcadas(M) {
  const cx = [...document.querySelectorAll('#tabOrient .ori-sel')];
  if (cx.length) return cx.filter((c) => c.checked).map((c) => +c.dataset.i);
  return (M.OR || []).map((x, i) => (natDe(x) === 'det' || x.prio !== 'baixa' ? i : -1)).filter((i) => i >= 0);
}
$('#oriIncluir').addEventListener('click', async () => {
  if (!relM || !relM.OR) return;
  const idx = [...document.querySelectorAll('#tabOrient .ori-sel:checked')].map((c) => +c.dataset.i);
  if (!idx.length) { $('#oriMsg').textContent = 'Marque ao menos um item.'; return; }
  const el = $('#relTexto'), html = blocoOrientacoes(relM, idx, $('#relAnon').checked);
  const ant = el.querySelector('[data-bloco="orientacoes"]');
  if (ant) ant.outerHTML = html; else el.insertAdjacentHTML('beforeend', html);
  await salvarTextoRelatorio();
  renderItensRel(relM);
  $('#oriMsg').textContent = `${idx.length} item(ns) ${ant ? 'atualizado(s)' : 'incluído(s)'} no texto do relatório (“Detalhamento dos pontos apurados”). O texto continua editável.`;
  $('#cardRel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#oriTodas').addEventListener('click', () => document.querySelectorAll('#tabOrient .ori-sel').forEach((c) => { c.checked = true; }));
$('#oriNenhuma').addEventListener('click', () => document.querySelectorAll('#tabOrient .ori-sel').forEach((c) => { c.checked = false; }));
