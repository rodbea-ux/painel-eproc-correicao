// Painel da Unidade – lê a última coleta guardada no navegador e monta os indicadores.
const $ = (s) => document.querySelector(s);
const fmtN = (n) => Number(n).toLocaleString('pt-BR');
const pct = (a, b) => (b ? (a / b * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^[^\p{L}\p{N}(\[📌]+/u, '');   // v0.23: emojis/símbolos no início não impedem reconhecer (G), (C), (M)…
const RX_CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
const RX_DATA = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const RX_NUM = /^\d{1,3}(\.\d{3})*$|^\d+$/;
const HOJE = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
// v1.07: prazos em dias úteis (CPC, art. 219). Não contam: sábados, domingos, feriados nacionais (Lei nº 662/1949, com as
// alterações das Leis nº 6.802/1980 e nº 14.759/2023), o período de 20 de dezembro a 20 de janeiro (CPC, art. 220) e os dias
// informados no painel (feriados e dias sem expediente do TJPR ou da comarca). Exclui-se o dia do começo (CPC, art. 224).
const FERIADOS_NAC = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
const isoDiaU = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function diaNaoUtil(d) {
  const w = d.getDay(); if (w === 0 || w === 6) return true;
  const m = d.getMonth() + 1, dd = d.getDate(), md = `${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  if (FERIADOS_NAC.includes(md) && !(md === '11-20' && d.getFullYear() < 2024)) return true;
  if ((m === 12 && dd >= 20) || (m === 1 && dd <= 20)) return true;
  if (typeof st === 'undefined') return false;
  const iso = isoDiaU(d);
  return !!((st.feriadosExtra && st.feriadosExtra.has(iso)) || (st.feriadosEproc && st.feriadosEproc.datas.has(iso)));
}
// dias corridos informados pelo eproc (ex.: coluna “Nº Dias Situação”) → dias úteis até hoje
const uteisDeCorridos = (n) => n == null || isNaN(n) ? null : diasUteis(new Date(HOJE.getTime() - n * 864e5), HOJE);
const cacheUteis = new Map();
// v1.07: dias sem expediente informados pelo usuário (TJPR/comarca), salvos em config.feriados (datas ISO)
function carregarFeriados(lista) {
  st.feriadosExtra = new Set(lista); const ch = [...st.feriadosExtra].sort().join(',');
  if (ch !== st.feriadosChave) { st.feriadosChave = ch; cacheUteis.clear(); }
  const el = document.getElementById('feriadosTxt'); if (el && document.activeElement !== el) el.value = [...st.feriadosExtra].sort().map((d) => d.split('-').reverse().join('/')).join('\n');
  const r = document.getElementById('feriadosResumo'); if (r) r.textContent = st.feriadosExtra.size ? `— ${st.feriadosExtra.size} dia(s) informado(s)` : '— nenhum dia informado';
}
// v1.08: feriados e suspensões de prazo da tela do eproc (coletados) → datas sem contagem de prazo
function feriadosDoEproc(F) {
  // v1.09: só valem os registros da comarca da Unidade (coluna de localidade) e os sem localidade; os de outras localidades ficam de fora
  const out = { ok: !!(F && F.ok), datas: new Set(), itens: [], ignorados: 0, semData: 0, outraLocalidade: 0, outrasLocalidades: 0, chave: '', tela: F && F.tela, motivo: F && F.motivo, comarca: (F && F.comarca) || null };
  const locsFora = new Set();
  if (!F || !F.linhas || !F.linhas.length) return out;
  const cab = (F.cab || []).map((h) => norm(h));
  const col = (rx, exc) => cab.findIndex((h) => rx.test(h) && !(exc && exc.test(h)));
  const EXC = /cadastr|inclus|alterac|atualiz|registro/;
  const iIni = col(/inicio|inicial|^de$|data de inicio|data inicial/, EXC), iFim = col(/fim|final|termino|^ate$|data final/, EXC);
  const iDesc = col(/descri|motivo|nome|feriado|evento|observ/, /data/), iTipo = col(/tipo|natureza|categoria|suspens/, /data/), iAbr = col(/abrang|localidade|comarca|orgao|secretaria|munic|estad|ambito|unidade/, /data/);
  const RXD = /(\d{2})\/(\d{2})\/(\d{4})/g;
  const datasDe = (t) => [...String(t || '').matchAll(RXD)].map((m) => new Date(+m[3], +m[2] - 1, +m[1], 12)).filter((d) => !isNaN(d));
  for (const l of F.linhas) {
    const txt = l.map((c, j) => EXC.test(cab[j] || '') ? '' : c);
    let ini = null, fim = null;
    if (iIni >= 0 && iFim >= 0) { ini = datasDe(l[iIni])[0] || null; fim = datasDe(l[iFim])[0] || ini; }
    else { const ds = txt.flatMap(datasDe); ini = ds[0] || null; fim = ds.length === 2 ? ds[1] : ini;
      if (ds.length > 2) { for (const d of ds) out.datas.add(isoDiaU(d)); } }
    const desc = iDesc >= 0 ? l[iDesc] : (txt.filter((c) => c && !/\d{2}\/\d{2}\/\d{4}/.test(c)).sort((a, b) => b.length - a.length)[0] || '');
    const tipo = iTipo >= 0 ? l[iTipo] : '', abr = iAbr >= 0 ? l[iAbr] : '';
    if (!ini) { out.semData++; continue; }
    if (iAbr >= 0) { const a = norm(abr).replace(/\s+/g, " ").trim(); const partes = a.split(/\s*[,;\/]\s*/).filter(Boolean);
      const vale = !a || /^(todas?|todos|-|estado do parana|parana|tjpr)$/.test(a) || (out.comarca && partes.includes(norm(out.comarca).trim()));
      if (!vale) { out.outraLocalidade++; locsFora.add(a); continue; } }
    // registro que expressamente não suspende prazo não entra na contagem
    if (/expediente normal|nao suspend|sem suspens/.test(norm(desc + ' ' + tipo))) { out.ignorados++; continue; }
    if (fim < ini || (fim - ini) / 864e5 > 400) fim = ini;
    let n = 0; for (let d = new Date(ini); d <= fim; d = new Date(d.getTime() + 864e5)) { out.datas.add(isoDiaU(d)); n++; }
    out.itens.push({ ini, fim, dias: n, desc: norm(desc).slice(0, 120) ? String(desc).replace(/\s+/g, ' ').trim().slice(0, 120) : '', tipo: String(tipo).trim().slice(0, 60), abr: String(abr).trim().slice(0, 80) });
  }
  out.outrasLocalidades = locsFora.size;
  out.itens.sort((a, b) => a.ini - b.ini);
  out.chave = [...out.datas].sort().join(',');
  out.colunas = { inicio: F.cab[iIni] || null, fim: F.cab[iFim] || null, descricao: F.cab[iDesc] || null, tipo: F.cab[iTipo] || null, abrangencia: F.cab[iAbr] || null };
  return out;
}
function carregarFeriadosEproc(F) {
  const R = feriadosDoEproc(F);
  if (!st.feriadosEproc || st.feriadosEproc.chave !== R.chave) cacheUteis.clear();
  st.feriadosEproc = R;
  const el = document.getElementById('feriadosEprocInfo');
  if (el) el.innerHTML = !F ? 'A tela de feriados do eproc ainda não foi lida (coleta anterior à versão 1.08).'
    : !R.itens.length ? `Feriados do eproc: ${esc(R.motivo || 'nenhuma data lida')}.`
    : `Do eproc (tela “${esc(R.tela || 'Feriados')}”): <b>${fmtN(R.itens.length)}</b> registro(s), <b>${fmtN(R.datas.size)}</b> dia(s) sem contagem de prazo${R.ignorados ? `; ${fmtN(R.ignorados)} registro(s) que não suspendem prazo ignorado(s)` : ''}.` +
      ` Valem só os registros ${R.comarca ? `da localidade <b>${esc(R.comarca)}</b> e ` : ''}sem localidade${R.outraLocalidade ? `; ${fmtN(R.outraLocalidade)} registro(s) de ${fmtN(R.outrasLocalidades)} outra(s) localidade(s) ficaram de fora` : ''}.` +
      (R.comarca ? '' : ' A comarca da Unidade não foi identificada na tela de feriados: feriados municipais da comarca precisam ser informados no campo abaixo.') +
      `<div class="sx"><table><thead><tr><th>Período</th><th>Descrição</th><th>Tipo</th><th>Abrangência</th></tr></thead><tbody>${R.itens.map((x) => `<tr><td>${x.ini.toLocaleDateString('pt-BR')}${x.dias > 1 ? ' a ' + x.fim.toLocaleDateString('pt-BR') : ''}</td><td>${esc(x.desc)}</td><td>${esc(x.tipo)}</td><td>${esc(x.abr)}</td></tr>`).join('')}</tbody></table></div>`;
}
function lerFeriados(txt) {
  const out = new Set(), erros = [];
  const dt = (s) => { const m = String(s).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1], 12); return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 ? d : null; };
  for (const linha of String(txt).split(/\n|;/).map((x) => x.trim()).filter(Boolean)) {
    const [a, b] = linha.split(/\s+a\s+|\s*-\s*(?=\d{1,2}\/)/i).map((x) => x && x.trim());
    const da = dt(a), db = b ? dt(b) : da;
    if (!da || !db || db < da) { erros.push(linha); continue; }
    for (let d = new Date(da); d <= db && out.size < 2000; d = new Date(d.getTime() + 864e5)) out.add(isoDiaU(d));
  }
  return { datas: [...out].sort(), erros };
}
function diasUteis(ini, fim) {
  if (!ini || !fim) return null;
  const a = new Date(ini), b = new Date(fim); a.setHours(12, 0, 0, 0); b.setHours(12, 0, 0, 0);
  if (isNaN(a) || isNaN(b) || b <= a) return 0;
  const k = a.getTime() + '|' + b.getTime() + '|' + ((typeof st !== 'undefined' && st.feriadosChave) || '') + '|' + ((typeof st !== 'undefined' && st.feriadosEproc && st.feriadosEproc.chave) || '');
  if (cacheUteis.has(k)) return cacheUteis.get(k);
  let n = 0; for (let d = new Date(a.getTime() + 864e5); d <= b; d = new Date(d.getTime() + 864e5)) if (!diaNaoUtil(d)) n++;
  cacheUteis.set(k, n); return n;
}

/* ---------- Etapas do fluxo ---------- */
const FASES = [
  { id: 'inicial', nome: 'Fase inicial', desc: 'triagem, emenda, competência' },
  { id: 'citacao', nome: 'Citação e intimações', desc: 'cartas, mandados, prazos' },
  { id: 'audiencia', nome: 'Audiências', desc: 'conciliação e instrução' },
  { id: 'concluso', nome: 'Conclusos / gabinete', desc: 'despachos, decisões, minutas' },
  { id: 'final', nome: 'Sentença e fase final', desc: 'sentença, trânsito, baixa' },
  { id: 'execucao', nome: 'Execução e cumprimento', desc: 'cumprimento, bloqueios, alvarás' },
  { id: 'recurso', nome: 'Recursos', desc: 'turma recursal, embargos', sec: true },
  { id: 'diligencias', nome: 'Diligências da Secretaria', desc: 'buscas, expedientes, verificações', sec: true },
  { id: 'suspenso', nome: 'Suspensos / sobrestados', desc: 'aguardando evento externo', sec: true },
  { id: 'outros', nome: 'Sinalizadores e outros', desc: 'marcadores (F), localizadores de competência e não classificados', sec: true }
];
const FASE = Object.fromEntries(FASES.map((f) => [f.id, f]));
const PRINCIPAIS = FASES.filter((f) => !f.sec);

// v0.23: localizador que só identifica a competência ou o acervo ("JEC - Ativos", "JeFaz", "Vara Fazenda", "FAM - Competência Família")
const TOKENS_CONT = new Set('jec jefaz jeefaz jee je faz vara varas da de do e fazenda publica fam familia competencia ativos ativo acervo geral crime criminal civel juizado juizados especial especiais sucessoes infancia juventude'.split(' '));
function ehConteiner(nome) {
  const t = norm(nome).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (!t.length) return false;
  const sig = st && st.coleta ? norm(String(st.coleta.unidade || '').split('/')[0]).replace(/\d.*$/, '') : '';
  return t.every((w) => TOKENS_CONT.has(w) || (sig && w === sig)) && t.some((w) => /^(jec|jefaz|jee|fazenda|fam|familia|crime|criminal|civel|ativos|acervo|competencia|infancia)$/.test(w));
}
// Classificação automática pelo nome do localizador. Pode ser corrigida no painel (fica salva).
// v0.19: "Retorno de conclusão" é localizador da Secretaria (o processo já saiu do gabinete), não de conclusão
// v0.34: inclui abreviações e sinônimos: "RET CONC - Despacho", "Devolvidos da conclusão", "Retorno do gabinete", "Pós-conclusão"…
const RX_RETORNO_CLS = /(?:^|[^a-z])(?:retorno|retornad[oa]s?|ret|devolvid[oa]s?|devolucao|devolv\w*|volta|voltou|voltaram|pos)[\s.\-–]*(?:d[aeo]s?\s*)?(?:conclus|conc(?![a-z])|cls(?![a-z])|gabinete|gab(?![a-z]))|(?:conclus\w*|conc|cls|gabinete|gab)(?![a-z])[\s.\-–]*(?:\w+\s*){0,2}(?:retorno|retornad|devolvid|devolucao)/;
function classificar(nome) {
  const n = norm(nome);
  if (RX_RETORNO_CLS.test(n)) return 'diligencias';
  if (/^conc(?![a-z])/.test(n)) return 'concluso';
  if (RX_GAB.test(n)) return 'concluso';   // v1.05: “Gab - Sentença”, “JEFAZ - GAB - Decisão”: gabinete (confirmado pela CGJ)   // v0.41: “CONC - Sentença”, “CONC - Despacho”… são conclusão ao magistrado (antes “Sentença” levava à fase final)
  if (ehConteiner(nome)) return 'outros';                          // competência/acervo: não é etapa
  if (/^\(f\)|📌/.test(n)) return 'outros';                       // sinalizadores: marcam o processo, não são etapa
  if (/suspens|sobrest|arquivo provis/.test(n)) return 'suspenso';
  if (/recurso|turma recursal|embargos de declara|embdec|contrarraz/.test(n)) return 'recurso';
  // buscas de endereço e diligências gerais são tarefas da Secretaria, mesmo quando usam Sisbajud/Renajud
  if (/busca|diligen/.test(n) && /endere|geral|copel|sanepar|inss|prevjud|nota pr|siel|infoseg|portaljud|sniper/.test(n)) return 'diligencias';
  if (/carta precat/.test(n)) return 'diligencias';
  if (/\[g\]|^\(g\)|\(l\)|juiz leigo|conclus|assinar|minuta|gabinete|homologacao juiz/.test(n)) return 'concluso';
  // v0.22: precatório aguardando pagamento depende do ente devedor (calendário do art. 100, § 5º, da Constituição): não é gargalo da Secretaria
  if (/precatorio/.test(n) && /aguard|\bag\b|pagamento/.test(n) && !/expedir|\bpag[oa]s?\b|levant|alvar/.test(n)) return 'suspenso';
  if (/execu|cumprimento de senten|sisbajud|serasa|scpc|infojud|renajud|teimosinha|bloqueio|penhora|alvar|deposit|rpv|precatorio|levantamento|desbloqueio/.test(n)) return 'execucao';
  if (/senten|transit|baixa|arquiv|homolog|extin|custas/.test(n)) return 'final';
  if (/audi[eê]ncia|concilia|cejusc|\baij\b|instru/.test(n)) return 'audiencia';
  if (/inicial|emenda|compet|distribu|autua|prevenc|cadastr/.test(n)) return 'inicial';
  if (/cita|intima|contesta|replica|treplica|carta|\bar\b|mandado|whatsapp|domic|edital|prazo|decurso|manifesta/.test(n)) return 'citacao';
  if (/^\(c\)/.test(n)) return 'diligencias';   // (C) = cumprimento pela Secretaria
  if (/^(cumprir|cumprimento de (decisao|despacho)|expedir)\b/.test(n)) return 'diligencias';   // v0.34: "Cumprir Urgente", "Cumprir/Expedir": tarefa da Secretaria, não conclusão
  if (/despacho|decis|tutela|(?<![a-z])liminar|urgente|reconsidera/.test(n)) return 'concluso';   // v0.41: “preliminares” não é “liminar”
  // o que sobra e começa com (C) "cumprir", ou descreve uma tarefa, é diligência pendente na Secretaria
  if (/^\(c\)|^\(⚙|triagem|cumpri|expedir|verificar|certificar|cobrar|erro|analis|anota|guia|ato ord|oficio|endere|cep|me\/epp|documento|peticao/.test(n)) return 'diligencias';
  return 'outros';
}
// Situação processual (fase do processo), para filtrar o fluxo
const SITUACOES = [
  { id: 'conhecimento', nome: 'Conhecimento' },
  { id: 'execucao', nome: 'Execução / cumprimento de sentença' },
  { id: 'recursal', nome: 'Recursal' },
  { id: 'encerramento', nome: 'Encerramento (trânsito, custas, baixa)' },
  { id: 'suspenso', nome: 'Suspensos' },
  { id: 'sinalizador', nome: 'Sinalizadores' }
];
function situacaoDe(loc, fase) {
  const f = fase || classificar(loc);
  if (/^\(f\)|📌/.test(norm(loc))) return 'sinalizador';
  return f === 'execucao' ? 'execucao' : f === 'recurso' ? 'recursal' : f === 'final' ? 'encerramento' : f === 'suspenso' ? 'suspenso' : 'conhecimento';
}

// Tipo do ato esperado (conclusões ao magistrado e remessas ao juiz leigo)
const TIPOS_ATO = [
  { id: 'julgamento', nome: 'Julgamento (sentença)', prazo: 30 },
  { id: 'decisao', nome: 'Decisão', prazo: 10 },
  { id: 'despacho', nome: 'Despacho', prazo: 5 },
  { id: 'despdec', nome: 'Decisão ou despacho', prazo: 10, nota: 'o evento ou o nome do localizador não distingue os dois' },
  { id: 'minuta', nome: 'Com minuta (revisar e assinar)', prazo: null, nota: 'minuta pronta; o tipo do ato não aparece no nome nem no evento' },
  { id: 'pessoal', nome: 'Localizadores pessoais', prazo: null, nota: 'localizadores com nome de pessoa (assessor ou servidor); o tipo provável aparece na lista' },
  { id: 'indef', nome: 'Tipo não identificado', prazo: null, nota: 'escolha o tipo na coluna “Tipo” da tabela de localizadores' }
];
// Pelo nome do localizador: vale o termo que aparece primeiro (ex.: "despacho - Anexar - Cumprimento de Sentença" → despacho)
const PADROES_TIPO = [
  ['despdec', /decis\w*\s*(?:\/|-|e|ou)?\s*despacho|despacho\w*\s*(?:\/|-|e|ou)?\s*decis/],
  ['minuta', /com minuta|minuta pronta|minutad/],
  ['julgamento', /senten|julgamento|julgar|merito|projeto|extin|homolog|embargos de declara|enviar concluso/],
  ['decisao', /decis|(?<![a-z])liminar|tutela|idpj/],
  ['despacho', /despacho|anexar|emenda|precatori|recurso inominado/]
];
function tipoPorTermos(n) {
  let melhor = null, pos = Infinity;
  for (const [id, rx] of PADROES_TIPO) { const m = n.match(rx); if (m && m.index < pos) { melhor = id; pos = m.index; } }
  return melhor;
}
function tipoPeloNome(nome) {
  const n = norm(nome);
  return tipoPorTermos(n) || (/urgente/.test(n) ? 'decisao' : 'indef');
}
// Localizador pessoal: de gabinete e com nome de pessoa no lugar do tipo (ex.: "(G) JEC - Fulano")
function ehPessoal(nome) {
  const n = norm(nome);
  if (!/^\(g\)|\[g\]|gabinete/.test(n) && !RX_GAB.test(n) || tipoPorTermos(n)) return false;
  const resto = (RX_GAB.test(n) ? String(nome).replace(/^.*?(^|[^a-z])gab([^a-z]|$)\s*-?\s*/i, '') : String(nome).replace(/^\s*[\(\[]g[\)\]]\s*/i, '').replace(/^\s*(jec|gabinete)\s*-?\s*/i, '')).replace(/^\s*-\s*/, '').replace(/[^\p{L}\s']/gu, ' ').trim();
  const ps = resto.split(/\s+/).filter(Boolean);
  if (!ps.length || ps.length > 6) return false;
  return ps.every((w) => PARTICULAS.test(w) || (/^\p{Lu}/u.test(w) && !VOCAB.has(norm(w))));
}
const tipoAuto = (nome) => ehPessoal(nome) ? 'pessoal' : tipoPeloNome(nome);
// Tipo do localizador: a escolha do usuário (salva no navegador) prevalece sobre o nome
const tipoLoc = (nome) => (st.tipoOv && st.tipoOv[nome]) || tipoAuto(nome);
// Tipo de um processo: 1) último evento "Conclusos para ..."; 2) tipo do localizador; 3) outros localizadores do mesmo processo
function tipoProc(nome, p) {
  if (p) { delete p.inferido; delete p.provavel; }
  const tl = tipoLoc(nome);
  if (tl === 'pessoal') { const pr = tipoBase(nome, p, 'indef'); if (p && pr !== 'indef') p.provavel = pr; return 'pessoal'; }
  return tipoBase(nome, p, tl);
}
function tipoBase(nome, p, tl) {
  const e = norm((p && p.ev) || '');
  if (/conclusos para julgamento/.test(e)) return 'julgamento';
  if (/conclusos para (decis|despacho)/.test(e)) return tl === 'decisao' || tl === 'despacho' ? tl : 'despdec';
  // evento de conclusão lido na capa do processo (quando o último evento já não é a conclusão)
  const ce = p && p.p && evDe(p.p) ? conclusaoPorEventos(p.p) : null;
  if (ce && ce.tem && !ce.posterior) {
    const d = norm(ce.desc);
    if (/conclusos para julgamento/.test(d)) { p.porEvento = true; return 'julgamento'; }
    if (/conclusos para (decis|despacho)/.test(d)) { p.porEvento = true; return tl === 'decisao' || tl === 'despacho' ? tl : 'despdec'; }
  }
  if (tl !== 'indef') return tl;
  // só localizadores de gabinete, de juiz leigo ou sinalizadores (evita "aguardando prazo - sentença" etc.)
  const outros = p && st.locsDoProc ? (st.locsDoProc.get(p.p) || []).filter((l) => l !== nome && (ehConclusao(l) || /^\(f\)|📌|leig|^\(l\)/.test(norm(l)))) : [];
  for (const l of outros) { const t = tipoLoc(l); if (!['indef', 'minuta', 'pessoal'].includes(t)) { p.inferido = true; return t; } }
  return 'indef';
}
// v1.05: “Gab”/“GAB” no nome indica gabinete (também quando o localizador é de homologação de projeto do leigo); e localizadores usados como gabinete (st.gabUso)
const RX_GAB = /(^|[^a-z])gab([^a-z]|$)/;
const ehConclusao = (nome) => { if (st.override && st.override[nome]) return st.override[nome] === 'concluso' && !RX_RETORNO_CLS.test(norm(nome)); if (st.gabUso && st.gabUso.has(nome)) return true;
  const n = norm(nome); if (RX_RETORNO_CLS.test(n)) return false; if (RX_GAB.test(n)) return true;
  return !/^\(c\)/.test(n) && !/leig/.test(n) && !/^\(l\)/.test(n) && /^\(g\)|\[g\]|gabinete|conclus|^conc(?![a-z])|com minuta/.test(n); };
// Alvarás e depósitos judiciais
const EST_ALV = [
  { id: 'deposito', nome: 'Depósitos a conferir', desc: 'depósitos judiciais e parcelados' },
  { id: 'conta', nome: 'Aguardando indicação de conta', desc: 'parte deve indicar conta' },
  { id: 'expedir', nome: 'Triagem e expedição de alvará', desc: 'inclui desbloqueios' },
  { id: 'intimacao', nome: 'Intimação / manifestação', desc: 'após o alvará' }
];
function estagioAlvara(nome) {
  const n = norm(nome);
  if (/intimar.*alvar|manifesta.*alvar|alvara pago/.test(n)) return 'intimacao';
  if (/indica.*conta|apresentar conta/.test(n)) return 'conta';
  if (/deposit|\bcef\b/.test(n)) return 'deposito';
  if (/alvar|desbloqueio|levantamento/.test(n)) return 'expedir';
  return null;
}

/* ---------- Anonimização de nomes de pessoas (para o diagnóstico) ---------- */
// Regra: só vira "[nome anonimizado]" (a) sequência de 2+ palavras com inicial maiúscula fora do vocabulário
// (aceitando "de/da/do/dos/das/e" no meio), (b) palavra logo após título ou cargo (Dr., Juíza, Leigo, Assessor…),
// (c) prenome comum isolado (Flávia, João…), (d) nome seguido de número de OAB e (e) nomes após "Advogado(s) / Procurador(es):".
const VOCAB = new Set(('jec jee juizado juizados especial especiais civel civeis criminal sentenca sentencas audiencia audiencias conciliacao instrucao julgamento ' +
  'citacao citar citacoes intimacao intimar intimacoes execucao execucoes emenda inicial iniciais controle despacho despachos decisao decisoes outros outras outro ' +
  'analisar analise assinar urgente urgentes tutela urgencia pedido pedidos reconsideracao conexao suspensao suspenso suspensos expedir expedido expedida carta cartas digital ' +
  'agendar aguarda aguardando aguardar confirmacao decurso triagem realizada realizado domicilio eletronico eletronica whatsapp dias dia cumprir cumprimento ' +
  'liminar liminares deferida deferido indeferida indeferido processo processos sem com advogado advogados devolucao busca infojud bloqueio sisbajud resposta oficio oficios ' +
  'retorno teimosinha precatoria precatorias recebida recebidas para competencia extincao extinto extinta obrigacao cumprida cumprido homologacao homologado homologada acordo acordos desistencia ' +
  'idpj aud conc prazo prazos minuta minutas minutar gabinete secretaria cartorio arquivo arquivado arquivamento baixa baixado transito julgado recurso recursos ' +
  'turma recursal embargos declaracao contrarrazoes manifestacao manifestacoes partes parte autor autora autores reu reus perito peritos pericia laudo calculo calculos ' +
  'contadoria alvara alvaras levantamento penhora renajud serasajud serasa scpc edital editais mandado mandados oficial justica sobrestado sobrestados provisorio definitivo ' +
  'prioridade prioritario idoso preso presos conclusos concluso conclusao correcao revisao conferir ' +
  'conferencia verificar certificar certidao juntada juntar peticao peticoes novos novo nova novas fazenda publica familia infancia juventude fiscal fiscais penal ' +
  'penais inquerito denuncia flagrante custodia medidas protetivas cejusc sessao virtual presencial designar designada designado redesignar cancelada aguardo devolvido ' +
  'devolvida negativa negativo positiva positivo encaminhar remeter remetido remetidos remessa distribuicao distribuido redistribuicao cadastro cadastrar retificar autuacao valor custas pagamento ' +
  'guia guias deposito depositos judicial judiciais transferencia rpv precatorio geral gerais pendente pendentes fase etapa urgentissimo lote lotes ' +
  'cumprimentos eletronicos cobranca cobrancas apenso apensos documento documentos analisada triagens despachar decidir sentenciar art lei cpc cpp jef tjpr stj stf ' +
  'oab cnj ofc sist sistema automatico automatica automatizado automatizada regra regras grupo grupos unidade vara secao segundo primeiro terceiro ' +
  'classe decorrido decorrida expedicao instituicoes instituicao indicacao movimento movimentacao ato ord ordinatorio ordinario rito comum procedimento acao agravo ' +
  'apelacao alegacoes finais quesitos apreciacao abertura forum interno regimental especial extraordinario recebimento recebido envio enviada enviado entregue ' +
  'evento eventos lembrete preferencia modelo situacao reativacao cancelamento retificacao generico generica erro track ponto online anexar indeferimento ' +
  'contestacao impugnacao efetivada extrajudicial titulo executado executados exequente transacao inteligente necessaria conhecimento monitoramento aprimoracao ' +
  'seguranca teste trilha derivadas possiveis djen dje start fluxo inominado gratuita ok verificacao resultado endereco enderecos atualizado cep falta docs ' +
  'tipo pessoa juridica fisica litisconsorcio representacao processual dado complementar classificador conteudo todos todas qualquer localizador localizadores ' +
  'segunda terca quarta quinta sexta sabado domingo feira janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro ' +
  'juiz juiza leigo leiga leigos magistrado magistrada assessor assessora assessoria servidor servidora estagiario estagiaria analista tecnico tecnica conciliador conciliadora dr dra sr sra des desa comarca foro regional central ' +
  'doenca grave pessoa pessoas deficiencia gestante lactante maior maiores anos oitenta superprioridade preferencial preferencia autismo autista obeso mobilidade reduzida neoplasia ' +
  'saneador saneamento dativo dativa nomeacao indefere defere ceman feriado retroativo conexos minutado devolvidos diligencias ' +
  'requisicao requisicoes requisitorio requisitorios pequeno pequenos precatorios sequestro paga pagas pago pagos comprovante comprovacao ente devedor credor credores acolhimento acolhido acolhida internacao alimentos civil prisao preventiva reu ' +
  'mista ativa ativo passivo polo autos ultimo ultimos dias uteis portaria intimada intimado citado citada mp policial efetivo ' +
  'concedida concedido negada negado empresas empresa aereas aerea transporte terrestre sociedade economia seguro seguros facultativo obrigatorio consorcio ' +
  'acidentes acidente transito telecomunicacoes servicos bancario bancos financeiras ensino saude plano planos residual materia cond condominio boleto revel revelia').split(/\s+/));
const TITULOS = /^(dr|dra|sr|sra|des|desa|juiz|juiza|juíza|leigo|leiga|assessor|assessora|servidor|servidora|estagiario|estagiaria|estagiário|estagiária|analista|tecnico|tecnica|técnico|técnica|conciliador|conciliadora|gab|magistrado|magistrada)\.?$/i;
const PRENOMES = new Set('ana maria mariana juliana fernanda patricia aline amanda camila carla carolina claudia cristina daniela debora eliane fabiana flavia gabriela helena isabela jessica joana julia larissa leticia luana lucia luciana marcia marina michele monica natalia paula priscila raquel renata rita roberta rosana sabrina sandra silvia simone sonia tatiana vanessa vera viviane adriana alessandra andrea angela beatriz bianca bruna cintia denise elaine elisa fatima gisele ingrid isabel jaqueline josiane karina karen kelly laura lilian luiza mara marta milena nadia regina rosangela sara sueli tais thais vitoria yasmin joao jose antonio francisco carlos paulo pedro lucas luiz luis marcos gabriel rafael daniel marcelo bruno eduardo felipe rodrigo fernando fabio andre ricardo sergio alexandre leandro gustavo thiago tiago diego leonardo mauricio roberto anderson adriano alberto alex alan caio cesar claudio cristiano danilo diogo edson elias emerson everton fabricio flavio gilberto guilherme henrique hugo igor jorge julio leonel marcio mario mateus matheus murilo nelson otavio renan renato ronaldo samuel sidnei vinicius wagner wellington william valdir vitor victor heitor arthur davi bernardo enzo miguel lorenzo theo nicolas samuel joaquim'.split(' '));
const PARTICULAS = /^(de|da|do|dos|das|e|d'|del)$/i;
// v1.15: palavras de sobrenomes comuns (e nomes próprios que aparecem em textos da TPU, como “Lei Maria da Penha”): nunca contam
// como vocabulário, para que nome de pessoa formado por elas continue sendo anonimizado
const NOMES_NAO_VOCAB = new Set(('silva santos oliveira souza sousa lima pereira ferreira costa rodrigues almeida nascimento alves carvalho araujo ribeiro gomes ' +
  'martins rocha barbosa lopes freitas fernandes cardoso teixeira correia dias mendes vieira moreira monteiro mello melo cavalcanti campos ramos rezende reis ' +
  'machado pinto leite castro franco prado nunes moraes morais cunha batista borges bastos barros cruz paz branco leal medeiros andrade fonseca miranda xavier ' +
  'aguiar guimaraes queiroz pacheco coelho farias amaral vasconcelos abreu vitoria penha maria henry borel justo bento fortes bispo sales sena serra porto rios ' +
  'vale bueno nogueira domingues siqueira toledo marques valente brito duarte sampaio azevedo calado pontes lacerda santana neves chaves torres goncalves ' +
  'magalhaes peixoto tavares lins garcia severo aragao bezerra mota motta assis rosa flores luz fontes paiva pires pinheiro matos mattos bento camargo').split(' '));
// v1.15: palavras dos textos dos movimentos da TPU (tpu.js) e termos do eproc que apareciam anonimizados no diagnóstico
// (“Serventuário da Tabela”, “Satisfação Voluntária”, “Exceção de Incompetência”, “Não Confirmada”…)
const VOCAB_EXTRA = new Set(('serventuario serventuarios tabela tabelas unificada unificadas magistratura satisfacao voluntaria convencao excecao incompetencia ' +
  'impedimento suspeicao confirmada confirmado confirmadas nao sim ciencia renuncia violencia domestica mulher crianca adolescente idosa idosos popular cartorio ' +
  'secretario juridico escrivao diretor auxiliar declinada declinado competente incompetente atualizacao representante legal tutela provisoria antecipacao ' +
  'mediacao conciliado conciliada sentenciado sentenciada vista vistas carga digitalizacao digitalizado migracao anotacao anotacoes distribuidor ' +
  'renajud bacenjud cumprir cumpra urgencia pericial periciais interessado interessados terceiro terceiros requerente requerido requerida exequentes classificacao credito creditos fonte').split(/\s+/));
const VOCAB_TPU = (() => { const v = new Set(); try { for (const x of (typeof TPU_MOVIMENTOS !== 'undefined' ? TPU_MOVIMENTOS : [])) for (const w of String(x[4]).split(/[^a-z]+/)) if (w.length >= 3) v.add(w); } catch (_) { /* sem tpu.js */ } return v; })();
const ehVocab = (k) => (VOCAB.has(k) || VOCAB_EXTRA.has(k) || VOCAB_TPU.has(k)) && !NOMES_NAO_VOCAB.has(k) && !PRENOMES.has(k);
// v1.18: localizadores que o usuário confirmou, no painel, que não contêm nome de pessoa (guardado só neste navegador, em
// config.locsVisiveisDiag): aparecem por inteiro no diagnóstico, em qualquer texto, sem passar pela anonimização
let LOCS_VISIVEIS = new Set();
function protegerLocs(txt, fn, json) {
  const lst = [...LOCS_VISIVEIS].filter((n) => n && n.length >= 3).sort((a, b) => b.length - a.length);
  if (!lst.length) return fn(txt);
  const guard = [];
  for (const n of lst) {
    const alvo = json ? JSON.stringify(n).slice(1, -1) : n;
    if (!txt.includes(alvo)) continue;
    txt = txt.split(alvo).join(`\uE000${guard.length}\uE001`); guard.push(alvo);
  }
  txt = fn(txt);
  return guard.length ? txt.replace(/\uE000(\d+)\uE001/g, (m, i) => guard[Number(i)] ?? m) : txt;
}
function anonimizador() {
  const f = anonimizadorBase();
  return (texto) => protegerLocs(String(texto ?? ''), f, false);
}
function anonimizadorBase() {
  return (texto) => {
    let s = String(texto ?? '');
    s = s.replace(/(Advogado\(s\)\s*\/\s*Procurador\(es\)\s*:\s*)([^:]*?)(?=\s*(?:[A-ZÀ-Ý][a-zà-ÿ][\w ()/]{2,40}:|$))/g, '$1[nome anonimizado]');
    s = s.replace(/((?:[A-ZÀ-Ý][A-Za-zÀ-ÿ'.-]*\s+(?:(?:de|da|do|dos|das|e)\s+)?){0,6}[A-ZÀ-Ý][A-Za-zÀ-ÿ'.-]*)\s*\(([A-Z]{2})\s?\d{3,7}[A-Z]?\)/g, '[nome anonimizado] (OAB/$2)');
    const tk = s.split(/(\s+)/);
    const ehCap = (w) => /^[A-ZÀ-Ý][a-zà-ÿ]{2,}$/.test(w) && !ehVocab(norm(w));
    const limpo = (t) => t.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, '');
    const marca = new Array(tk.length).fill(false);
    let titulo = false;
    for (let i = 0; i < tk.length; i++) {
      if (/^\s+$/.test(tk[i])) continue;
      const w = limpo(tk[i]);
      if (TITULOS.test(w)) { titulo = true; continue; }
      if (/^[-–:]$/.test(tk[i])) continue;           // "Leigo - Fulano"
      if (/^[A-ZÀ-Ý][a-zà-ÿ]{2,}$/.test(w) && (PRENOMES.has(norm(w)) || (titulo && !ehVocab(norm(w))))) marca[i] = true;
      titulo = false;
    }
    // sequências de 2+ palavras capitalizadas fora do vocabulário
    const pal = tk.map((t, i) => ({ i, t, w: limpo(t) })).filter((x) => !/^\s+$/.test(x.t));
    for (let a = 0; a < pal.length; a++) {
      if (!ehCap(pal[a].w)) continue;
      let b = a, caps = 1;
      while (b + 1 < pal.length) {
        const nx = pal[b + 1];
        if (ehCap(nx.w) && limpo(pal[b].t) === pal[b].t.replace(/[,.;]$/, '') ) { b++; caps++; continue; }
        if (PARTICULAS.test(nx.w) && pal[b + 2] && ehCap(pal[b + 2].w)) { b += 2; caps++; continue; }
        break;
      }
      if (caps >= 2) { for (let k = a; k <= b; k++) marca[pal[k].i] = true; a = b; }
    }
    let out = '';
    for (let i = 0; i < tk.length; i++) {
      if (!marca[i]) { out += tk[i]; continue; }
      const pre = tk[i].match(/^[^A-Za-zÀ-ÿ]*/)[0];
      let j = i;
      while (j + 2 < tk.length && marca[j + 2] && /^\s+$/.test(tk[j + 1]) && /[A-Za-zÀ-ÿ]$/.test(tk[j])) j += 2;
      out += pre + '[nome anonimizado]' + tk[j].match(/[^A-Za-zÀ-ÿ]*$/)[0];
      i = j;
    }
    return out;
  };
}

/* ---------- Leitura dos dados coletados ---------- */
const proporcao = (linhas, col, rx) => {
  const vals = linhas.map((r) => r[col]).filter((v) => v);
  return vals.length ? vals.filter((v) => rx.test(v)).length / vals.length : 0;
};
const paraNum = (v) => Number(String(v).replace(/\./g, '').replace(',', '.'));
const paraData = (v) => { const m = String(v || '').match(RX_DATA); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };

function acharTabelaLocalizadores(coleta) {
  if (coleta.filtroCompetencia) return null;   // v0.76: a tela de localizadores não separa competência; com o filtro, vale a coleta detalhada
  let melhor = null;
  for (const f of coleta.fontes) for (const t of f.tabelas) {
    if (/origem|destino/i.test(t.cab.join(' '))) continue;   // tabela de regras de automação
    let iNome = t.cab.findIndex((h) => /localizador/i.test(h) && !/sistema|descri/i.test(h));
    if (iNome < 0 && /localizador/i.test(t.titulo) && !/origem|destino/i.test(t.cab.join(' '))) iNome = t.cab.findIndex((_, j) => proporcao(t.linhas, j, RX_NUM) < 0.3);
    if (iNome < 0) continue;
    let iQtd = -1, soma = -1;
    t.cab.forEach((h, j) => {
      if (j === iNome || proporcao(t.linhas, j, RX_NUM) < 0.7) return;
      const s = t.linhas.reduce((a, r) => a + (paraNum(r[j]) || 0), 0) + (/qtd|quant|process|total/i.test(h) ? 1e9 : 0);
      if (s > soma) { soma = s; iQtd = j; }
    });
    if (iQtd < 0) continue;
    const itens = t.linhas.map((r) => [r[iNome], paraNum(r[iQtd]) || 0]).filter((x) => x[0]);
    const total = itens.reduce((a, x) => a + x[1], 0);
    const completa = /todas as p/i.test(t.titulo) ? 1 : 0;
    if (!melhor || completa > melhor.completa || (completa === melhor.completa && total > melhor.total)) {
      const iSis = t.cab.findIndex((h) => /sistema/i.test(h));
      const tipos = new Map(), valoresSis = new Map();
      t.linhas.forEach((r) => {
        if (!r[iNome]) return;
        const v = iSis >= 0 ? String(r[iSis] || '').trim() : null;
        if (v != null) valoresSis.set(v, (valoresSis.get(v) || 0) + 1);
        tipos.set(r[iNome], tipoLocalizador(r[iNome], v));
      });
      melhor = { fonte: f.nome, colQtd: t.cab[iQtd], itens, total, completa, tipos, porColuna: iSis >= 0, colSis: iSis >= 0 ? t.cab[iSis] : '', valoresSis, paginacao: f.paginacao || null };
    }
  }
  return melhor;
}

// Localizador de sistema (criado pelo eproc, igual em todas as unidades) ou do órgão (criado pela unidade).
// Com a coluna "Localizador Sistema" da tela Localizadores do Órgão: "Sim"/nome preenchido = sistema; vazio/"Não" = órgão.
// Sem a coluna: nomes com prefixo da unidade ("(C) JEC…", emoji) = órgão; nomes todos em maiúsculas = sistema (provável).
function tipoLocalizador(nome, valorColuna) {
  if (valorColuna != null) {
    const v = norm(valorColuna).trim();
    if (/^(nao|n|-|—|false|0)?$/.test(v)) return 'orgao';
    return 'sistema';
  }
  const n = String(nome || '').trim();
  if (/^[([{]|^[^\p{L}\d]/u.test(n)) return 'orgao';
  return n === n.toUpperCase() && /\p{L}/u.test(n) ? 'sistema' : 'orgao';
}

// Classe sem os marcadores que o eproc cola ao final (ex.: "EXECUÇÃO DE TÍTULO EXTRAJUDICIALIdoso" → "EXECUÇÃO DE TÍTULO EXTRAJUDICIAL")
// v0.23: a coluna Classe pode trazer a prioridade colada ao nome da classe (ex.: "...Fazenda PúblicaIdoso")
const RX_PRIO_CLASSE = /([a-zà-ÿA-ZÀ-Ý)])((?:Idos[oa]|Prioridade|Doen[çc]a [Gg]rave|Pessoa com [Dd]efici|Defici[êe]ncia|Crian[çc]a|Adolescente|Super ?[Pp]refer|Réu [Pp]reso|Violência [Dd]om)[\s\S]*)$/;
const prioridadeDaClasse = (s) => { const m = String(s || '').trim().match(RX_PRIO_CLASSE); return m ? m[2].trim() : ''; };
const limparClasse = (s) => { s = String(s || '').trim(); { const m = s.match(RX_PRIO_CLASSE); if (m) s = s.slice(0, m.index + 1).trim(); } const m = s.match(/^(.*?[A-ZÀ-Ý)]{2,})(?=[A-ZÀ-Ý][a-zà-ÿ])/); return m ? m[1].trim() : s; };
// Processos lidos na coleta detalhada → [{p, loc, classe, aut, ev, dataEv, dias, diasSit}]
function processosDetalhados(coleta) {
  const det = coleta.detalhes;
  if (!det || !det.porLocalizador) return [];
  const out = [];
  for (const [loc, d] of Object.entries(det.porLocalizador)) {
    const cab = d.cab || [];
    const col = (rx) => cab.findIndex((h) => rx.test(h));
    const iP = cab.findIndex((_, j) => proporcao(d.linhas, j, RX_CNJ) >= 0.6);
    const iCl = col(/classe/i), iAut = col(/autua/i), iEv = col(/evento/i), iDs = col(/dias/i), iSit = cab.findIndex((h) => /^situa/i.test(h)),
      iInc = col(/inclus/i), iAud = col(/audi[eê]ncia/i), iLocs = cab.findIndex((h) => /^localizadores?$/i.test(String(h).trim())), iJz = cab.findIndex((h) => /^ju[ií]zo$/i.test(String(h).trim()));
    for (const r of d.linhas) {
      const p = ((r[iP] || '').match(RX_CNJ) || [r[iP] || ''])[0];
      let dataEv = iEv >= 0 ? paraData(r[iEv]) : null;
      if (!dataEv) for (let j = 0; j < r.length; j++) if (![iAut, iP, iInc, iAud].includes(j) && RX_DATA.test(r[j])) { dataEv = paraData(r[j]); break; }
      const dInc = iInc >= 0 ? paraData(r[iInc]) : null;
      // v1.07: tempos de localizador e de situação em dias úteis (prazos da Unidade); “dias” (desde o último evento) segue corrido
      const diasLocC = dInc ? Math.max(0, Math.round((HOJE - dInc) / 864e5)) : null;
      const diasLoc = dInc ? diasUteis(dInc, HOJE) : null;
      const diasSitC = iDs >= 0 && RX_NUM.test(r[iDs] || '') ? paraNum(r[iDs]) : null;
      const diasSit = diasSitC != null ? diasUteis(new Date(HOJE.getTime() - diasSitC * 864e5), HOJE) : null;
      const dias = dataEv ? Math.max(0, Math.round((HOJE - dataEv) / 864e5)) : diasSitC;
      const diasU = dataEv ? diasUteis(dataEv, HOJE) : diasSit;
      out.push({ p, loc, classe: iCl >= 0 ? limparClasse(r[iCl]) || 'Não informada' : 'Não informada', prio: iCl >= 0 ? prioridadeDaClasse(r[iCl]) : '', aut: iAut >= 0 ? r[iAut] : '',
        ev: iEv >= 0 ? r[iEv] : '', dataEv, dias, diasU, diasSit, diasSitC, sit: iSit >= 0 ? r[iSit] || '' : '', diasLoc, diasLocC,
        dataAud: iAud >= 0 ? paraData(r[iAud]) : null, audTxt: iAud >= 0 ? r[iAud] || '' : null, locsTxt: iLocs >= 0 ? r[iLocs] || '' : '', juizo: iJz >= 0 ? nomeJuizo(r[iJz]) : '' });
    }
  }
  return out;
}

/* ---------- Regras de automação: tradução para linguagem simples ---------- */
const corta = (s, n = 70) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
// "texto truncado ... [ + Expandir ]texto completo" → texto completo
const semExp = (s) => { s = String(s || ''); const i = s.lastIndexOf('[ + Expandir ]'); return (i >= 0 ? s.slice(i + 14) : s).trim(); };
// "X - X" (sigla igual à descrição) → "X"
function nomeLocal(p) {
  p = String(p || '').trim();
  const ps = p.split(' - ');
  if (ps.length % 2 === 0) { const h = ps.length / 2, a = ps.slice(0, h).join(' - '), b = ps.slice(h).join(' - '); if (a === b) return a; }
  return p;
}
// Lista de localizadores ligados por " E " / " OU " → { itens, op }
function listaLocs(s) {
  s = semExp(s);
  if (!s) return { itens: [], op: '' };
  const tk = s.split(/ (E|OU) /);
  const itens = [tk[0]], ops = [];
  for (let i = 1; i < tk.length; i += 2) {
    const peca = tk[i + 1];
    // pedaço sem " - " é continuação do nome anterior (nome com " E " no meio)
    if (!/ - /.test(peca) && nomeLocal(peca) === peca) itens[itens.length - 1] += ` ${tk[i]} ${peca}`;
    else { itens.push(peca); ops.push(tk[i]); }
  }
  return { itens: itens.map(nomeLocal).map((x) => /^\d{12,}$/.test(x) ? 'localizador sem nome (código interno)' : nomeLoc(x)).filter(Boolean), op: ops.includes('OU') && !ops.includes('E') ? 'ou' : 'e' };
}
const juntar = (itens, op = 'e') => itens.length <= 1 ? (itens[0] || '') : itens.slice(0, -1).join(', ') + ` ${op} ` + itens[itens.length - 1];
// Até "max" itens por extenso; o resto vira "e mais N"
const resumir = (itens, max = 2, n = 80) => itens.length <= max + 1 ? juntar(itens.map((x) => corta(x, n))) : itens.slice(0, max).map((x) => corta(x, n)).join(', ') + ` e mais ${itens.length - max}`;

function origemRegra(s) {
  const t = semExp(s);
  if (!t || /n[aã]o remover/i.test(t)) return { itens: [], texto: 'qualquer localizador', qualquer: true };
  if (/remover de todos/i.test(t)) return { itens: [], texto: 'qualquer localizador (sai de todos)', qualquer: true };
  if (/^(qualquer|todos)/i.test(t)) return { itens: [], texto: 'qualquer localizador', qualquer: true };
  const L = listaLocs(t);
  return { itens: L.itens, op: L.op, texto: juntar(L.itens, L.op === 'ou' ? 'ou' : 'e') };
}

function gatilhoRegra(s) {
  const t = semExp(s);
  let m;
  if (!t) return { curto: 'Sem gatilho informado', frase: '' };
  if (/^Por Data/i.test(t)) { const q = t.split('/')[1]; return { curto: 'Verificação diária', frase: /todos os dias/i.test(q || '') || !q ? 'todos os dias' : `por data (${q.trim()})` }; }
  if ((m = t.match(/sem movimenta[çc][ãa]o\s*\/?\s*(\d+)/i))) return { curto: 'Sem movimentação', frase: `sem movimentação há ${m[1]} dia(s)` };
  if ((m = t.match(/^Por \S+ no Localizador\s*\/\s*(\d+)\s*dias?(.*)/i))) return { curto: 'Tempo no localizador', frase: `após ${m[1]} dia(s)${/[uú]teis/i.test(m[2]) ? ' úteis' : ''} no localizador` };
  if ((m = t.match(/^Por (\S+) de Localizador/i))) return { curto: /sa[ií]da/i.test(m[1]) ? 'Saída do localizador' : 'Entrada no localizador', frase: /sa[ií]da/i.test(m[1]) ? 'ao sair do localizador' : 'ao entrar no localizador' };
  if (/^Por A[çc][ãa]o Manual/i.test(t)) { const d = (t.match(/Descri[çc][ãa]o:\s*(.*)$/i) || [])[1]; return { curto: 'Botão manual', frase: `quando um servidor aciona o botão${d ? ` “${corta(d, 70)}”` : ''}` }; }
  if ((m = t.match(/^Por (Evento ou Peti[çc][ãa]o ou Documento|Evento|\S+ de Peti[çc][ãa]o)\s*\/\s*(.*)$/i))) {
    const tipo = /ou/i.test(m[1]) ? 'evento, petição ou documento' : /evento/i.test(m[1]) ? 'evento' : 'petição';
    const itens = m[2].replace(/(\S)Parte:\s*/g, '$1 (parte: ').replace(/\(parte: ([^()]*?)(?= OU |$)/g, '(parte: $1)').split(/ OU /).map((x) => x.replace(/^(EVENTO|PETI[ÇC][ÃA]O|DOCUMENTO)\s*-\s*/i, '').trim()).filter(Boolean);
    return { curto: tipo === 'evento' ? 'Evento' : tipo === 'petição' ? 'Petição' : 'Evento/petição', frase: `quando houver ${tipo}: ${resumir(itens)}`, itens };
  }
  return { curto: corta(t.split('/')[0], 40), frase: corta(t, 140) };
}

// Ações programadas do destino
const ACOES = [
  [/LAN[ÇC]AR EVENTO E DOCUMENTO BASEADO EM PREFER[ÊE]NCIA/, 'Lança evento com documento', 'Prefer[êe]ncia'],
  [/LAN[ÇC]AR EVENTO AUTOMATIZADO/, 'Lança evento', 'Evento'],
  [/PREPARAR MINUTA BASEADA EM PREFER[ÊE]NCIA/, 'Prepara minuta', 'Prefer[êe]ncia'],
  [/INCLUIR LEMBRETE/, 'Inclui lembrete', 'Lembrete'],
  [/CITA[ÇC][ÃA]O POR AR/, 'Expede citação por AR', 'Modelo'],
  [/INTIMA[ÇC][ÃA]O POR AR/, 'Expede intimação por AR', 'Modelo'],
  [/EXPEDI[ÇC][ÃA]O DE MANDADO/, 'Expede mandado', 'Modelo'],
  [/INSERIR DADO COMPLEMENTAR/, 'Altera dado complementar', 'Dado Complementar e Valor'],
  [/ALTERAR SITUA[ÇC][ÃA]O AUTOMATICAMENTE/, 'Altera a situação do processo', ''],
  [/ROTINA DE ABANDONO/, 'Rotina de abandono de processo', '']
];
const SUBROTULOS = /(Dias Validade|Org[ãa]o Destino|Órgão Destino|Órgão|Exibir Lembrete|Localizador de Erro|Alterar Situa[çc][ãa]o Automaticamente|Modelo|Prazo|Prefer[êe]ncia|Evento|Lembrete|Dado Complementar e Valor|Destinat[áa]rio|Tipo de Prazo|Data)\s*:/;
function valorRotulo(txt, rot) {
  const m = txt.match(new RegExp(rot + '\\s*:\\s*'));
  if (!m) return '';
  let v = txt.slice(m.index + m[0].length);
  const fim = v.slice(1).search(SUBROTULOS);
  if (fim >= 0) v = v.slice(0, fim + 1);
  return v.trim();
}
function acoesRegra(destino) {
  const i = destino.search(/\+\s*Executar A[çc][ãa]o Programada\s*:/i);
  if (i < 0) return [];
  const txt = destino.slice(i).replace(/^\+\s*Executar A[çc][ãa]o Programada\s*:\s*/i, '');
  const blocos = /#\d+\s*-/.test(txt) ? txt.split(/#\d+\s*-/).filter((b) => b.trim()) : [txt];
  const out = [];
  for (const b of blocos) {
    const def = ACOES.find(([rx]) => rx.test(b));
    if (!def) { const u = (b.match(/[A-ZÀ-Ý][A-ZÀ-Ý .]{5,}/) || [b])[0]; out.push({ acao: corta(u.toLowerCase().replace(/^./, (c) => c.toUpperCase()), 50), valor: '' }); continue; }
    let valor = def[2] ? valorRotulo(b, def[2]) : '';
    if (def[1] === 'Inclui lembrete') { const d = valorRotulo(b, 'Dias Validade'); if (d) valor += ` (vale ${d.replace(/\.$/, '')})`; }
    out.push({ acao: def[1], valor: corta(valor, 110) });
  }
  // "Alterar Situação" dentro de outra ação não vira ação própria
  return out.filter((a, k) => !(a.acao === 'Altera a situação do processo' && out.length > 1 && k > 0 && /minuta/i.test(out[k - 1].acao)));
}
function destinoRegra(d) {
  const base = semExp(d).split(/\+\s*Executar A[çc][ãa]o Programada/i)[0].trim();
  if (!base || /n[aã]o incluir|mant[eé]m|nenhum/i.test(base)) return { itens: [], texto: '' };
  const L = listaLocs(base);
  return { itens: L.itens, texto: juntar(L.itens) };
}

// Critérios adicionais ("Outros Critérios"), resumidos por rótulo
const ROTULOS = [
  ['Localizador \\(Que N[ÃA]O[^)]*\\)', 'Não estar em', 'loc'],
  ['Localizador \\(Que[^)]*ao menos[^)]*\\)', 'Estar em ao menos um de', 'loc'],
  ['Localizador \\(Que[^)]*\\)', 'Estar também em', 'loc'],
  ['Evento/Tipo de Peti[çc][ãa]o', 'Eventos', 'ev'],
  ['Documentos Evento/Peti[çc][ãa]o', 'Documentos', ''],
  ['Situa[çc][ãa]o do Processo', 'Situação', ''],
  ['Compet[êe]ncia', 'Competência', ''],
  ['Classe', 'Classe', ''],
  ['Rito', 'Rito', ''],
  ['Valor da Causa', 'Valor da causa', ''],
  ['[ÚU]ltimo Evento', 'Último evento', ''],
  ['Prazo', 'Prazo', ''],
  ['Representa[çc][ãa]o [^:]{0,30}das Partes', 'Representação', ''],
  ['Litiscons[óo]rcio', 'Litisconsórcio', ''],
  ['Tipo de Pessoa', 'Tipo de pessoa', ''],
  ['Tipo Parte [^:]{1,25}', 'Tipo de parte', ''],
  ['Dado Complementar do Processo', 'Dado complementar', ''],
  ['Classificador por [^:]{1,20}', 'Classificador', ''],
  ['Ju[íi]zo do Processo', 'Juízo', ''],
  ['Assunto', 'Assunto', ''],
  ['[ÚU]ltima Movimenta[çc][ãa]o', 'Última movimentação', ''],
  ['D[íi]gito Distribui[çc][ãa]o', 'Dígito da distribuição', ''],
  ['Advogado\\(s\\) / Procurador\\(es\\)', 'Advogado/procurador', 'pessoa'],
  ['Motivo da [^:]{1,40}', 'Motivo da devolução', ''],
  ['Remessa [^:]{1,30}', 'Remessa', ''],
  ['Entidade', 'Entidade', 'pessoa']
];
const RX_ROT = new RegExp('(' + ROTULOS.map((r) => r[0]).join('|') + ')\\s*:', 'g');
function criteriosRegra(s) {
  const t = semExp(s);
  if (!t) return [];
  const pos = [...t.matchAll(RX_ROT)];
  if (!pos.length) return [{ rotulo: 'Outros', resumo: corta(t, 90), itens: [t], n: 1 }];
  const out = [];
  pos.forEach((m, k) => {
    const def = ROTULOS.find((r) => new RegExp('^' + r[0] + '$').test(m[1]));
    const valor = t.slice(m.index + m[0].length, k + 1 < pos.length ? pos[k + 1].index : t.length).trim();
    let itens, resumo;
    if (def[2] === 'loc') { itens = listaLocs(valor).itens; resumo = itens.length > 3 ? `${itens.length} localizadores` : juntar(itens.map((x) => corta(x, 50)), def[1] === 'Não estar em' ? 'nem' : 'e'); }
    else if (def[2] === 'ev') {
      const janela = (valor.match(/\[considerar apenas os eventos dos [úu]ltimos (\d+) dias\]/i) || [])[1];
      const partes = valor.replace(/\[considerar[^\]]*\]/gi, '').split(/(?:^|\s(?:E|OU)\s)(Que N[ÃA]O contenha|Que contenha) o\(s\) ([^:]+):\s*/i);
      const frases = []; itens = [];
      for (let i = 1; i < partes.length; i += 3) {
        const lst = partes[i + 2].split(/ OU /).map((x) => x.trim()).filter(Boolean);
        itens.push(...lst);
        frases.push(`${/N[ÃA]O/i.test(partes[i]) ? 'sem' : 'com'} ${/grupo/i.test(partes[i + 1]) ? 'grupo de evento' : 'evento'} ${resumir(lst, 1, 90)}`);
      }
      if (!frases.length) { itens = valor.split(/ OU /); frases.push(resumir(itens, 1, 50)); }
      resumo = frases.join('; ') + (janela ? ` (últimos ${janela} dias)` : '');
    } else {
      itens = valor.split(/ OU /).map((x) => x.trim()).filter(Boolean);
      resumo = def[2] === 'pessoa' ? `${itens.length} indicado(s)` : itens.length > 2 ? `${itens.length} opções` : juntar(itens.map((x) => corta(x, 100)), 'ou');
    }
    out.push({ rotulo: def[1], resumo, itens, n: itens.length, pessoa: def[2] === 'pessoa' });
  });
  return out;
}

const grupoRegra = (g) => { const t = String(g || '').split(/==\s*ALTERAR/)[0].trim(); return /^\[\s*\+\s*\]$/.test(t) ? '' : t; };

function lerRegras(coleta) {
  const fa = coleta.fontes.find((f) => f.acao === 'automatizar_localizadores');
  const ta = fa && fa.tabelas.find((t) => t.cab.some((h) => /origem/i.test(h)));
  if (!ta) return null;
  const c = (rx) => ta.cab.findIndex((h) => rx.test(h));
  const iN = c(/n[ºo°]|prioridade/i), iG = c(/grupo/i), iO = c(/origem/i), iT = c(/tipo de controle|crit[eé]rio/i), iD = c(/destino/i), iX = c(/outros/i);
  const todas = ta.linhas.map((r, k) => {
    const bruta = { num: r[iN] || '', grupo: r[iG] || '', origem: r[iO] || '', tipo: r[iT] || '', destino: r[iD] || '', outros: iX >= 0 ? r[iX] || '' : '' };
    const est = ta.estado && ta.estado[k] ? ta.estado[k].est : '';
    return {
      bruta, est,
      num: (bruta.num.match(/\d+/) || [''])[0],
      // o coletor diz se a marca está visível (desativada) ou só escondida (ativa); sem essa informação, usa o texto
      marcaDesativada: est === 'desativada' || ((!est || est === 'sem-marca') && /DESATIVAD/i.test(bruta.num)),
      grupo: grupoRegra(bruta.grupo),
      origem: origemRegra(bruta.origem),
      gatilho: gatilhoRegra(bruta.tipo),
      destino: destinoRegra(bruta.destino),
      acoes: acoesRegra(semExp(bruta.destino)),
      criterios: criteriosRegra(bruta.outros)
    };
  });
  // Se TODAS vierem marcadas como desativadas, a marca não é confiável (texto escondido na página)
  const marcadas = todas.filter((r) => r.marcaDesativada).length;
  const confiavel = marcadas < todas.length || todas.some((r) => r.est === 'ativa');
  for (const r of todas) r.ativa = confiavel ? !r.marcaDesativada : true;
  return { titulo: ta.titulo, todas, regras: todas.filter((r) => r.ativa), desativadas: todas.filter((r) => !r.ativa).length, marcaIncerta: !confiavel && marcadas > 0 };
}

/* ---------- Audiências por responsável e remessas aos juízes leigos ---------- */
// Responsável pela audiência, estimado pelo nome do localizador (pode ser corrigido no painel)
const RESP = [
  { id: 'conciliador', nome: 'Conciliador(a)' },
  { id: 'leigo', nome: 'Juiz(a) leigo(a)' },
  { id: 'magistrado', nome: 'Magistrado(a)' },
  { id: 'definir', nome: 'A definir' }
];
function respPadrao(nome) {
  const n = norm(nome);
  if (/leig/.test(n)) return 'leigo';
  if (/\bjuiz\b|\bjuiza\b|magistrad|togad/.test(n)) return 'magistrado';
  if (/instru|\baij\b/.test(n)) return 'definir';
  if (/concilia|cejusc/.test(n)) return 'conciliador';
  return 'definir';
}
// Etapa da remessa ao juiz leigo, pelo nome do localizador
const EST_LEIGO = [
  { id: 'remeter', nome: 'A remeter ao juiz leigo', desc: 'triagem e localizadores de remessa' },
  { id: 'com', nome: 'Com o juiz leigo', desc: 'aguardando projeto de sentença ou decisão' },
  { id: 'homolog', nome: 'Devolvidos para homologação', desc: 'projeto pronto, aguardando o magistrado' },
  { id: 'cumprir', nome: 'Cumprir decisão do juiz leigo', desc: 'secretaria' },
  { id: 'outros', nome: 'Outros ligados ao juiz leigo', desc: 'análises de petição etc.' }
];
function estagioLeigo(nome) {
  const n = norm(nome);
  if (!/leig/.test(n) && !/^\(l\)/.test(n)) return null;
  if (/remetidos juiz leigo|^\(l\)|projeto/.test(n)) return 'com';
  if (/remeter|triagem/.test(n)) return 'remeter';
  if (/homolog|recebidos juiz leigo/.test(n)) return 'homolog';
  if (/cumprir/.test(n)) return 'cumprir';
  return 'outros';
}

/* ---------- Estado ---------- */
const st = { coleta: null, classe: '', fase: '', faseAuto: '', grupoAuto: '', busca: '', override: {}, resp: {}, filtroResp: '', situacao: '', tipoOv: {}, fc: null, fl: null, listas: {}, locsDoProc: null };
// Situação de um processo lido: a classe (execução/cumprimento de sentença) prevalece sobre o localizador
const situacaoProc = (x) => /execu|cumprimento de senten/i.test(x.classe || '') && !/^\(f\)|📌/.test(norm(x.loc)) ? 'execucao' : situacaoDe(x.loc, faseDe(x.loc));
const respDe = (loc) => st.resp[loc] || respPadrao(loc);
const faseDe = (loc) => st.override[loc] || (st.gabUso && st.gabUso.has(loc) ? 'concluso' : classificar(loc));
const quantil = (arr, q) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]; };
const sevDias = (d) => d == null ? 'none' : d <= 15 ? 'ok' : d <= 30 ? 'att1' : d <= 60 ? 'att2' : 'crit';
// Nome da unidade = órgão julgador (campo "Juízo" do eproc); coletas antigas: procura nos formulários lidos
function nomeUnidade(c) {
  if (c.orgao && c.orgao.nome) return concordar(c.orgao.nome);
  for (const f of c.fontes || []) for (const fm of f.formularios || []) for (const cp of fm.campos || []) {
    if (cp.nome !== 'selIdOrgaoJuizo' || !cp.opcoes) continue;
    const js = cp.opcoes.filter((t) => t && !/^selecione/i.test(t));
    if (js.length) return concordar(js.find((t) => /^ju[ií]zo/i.test(t)) || js[0]);
  }
  return c.unidade;
}
// v0.17: "Juízo da 3º Juizado…" → "Juízo do 3º Juizado…" (ordinal masculino); "Juízo do 2ª Vara…" → "Juízo da 2ª Vara…"
const concordar = (s) => String(s || '').replace(/(Ju[ií]zo)\s+da\s+(?=\d+\s*[º°o]\s|Juizado)/gi, '$1 do ').replace(/(Ju[ií]zo)\s+do\s+(?=\d+\s*ª\s|Vara\b|Turma\b)/gi, '$1 da ');
const semPrefixoJuizo = (s) => concordar(s).replace(/^\s*Ju[ií]zo\s+d[aoe]s?\s+/i, '').trim();
// Código do juízo (ex.: LON26VJ01) → nome da unidade; com mais de um código, o código fica entre parênteses
const RX_COD_JUIZO = /^[A-Z]{2,6}\d{1,3}[A-Z]{1,4}\d{0,3}$/;
function nomeJuizo(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (RX_COD_JUIZO.test(v)) {
    // v0.53: com mais de um juízo, o nome vem da capa dos processos daquele código (ex.: 1º Juízo Auxiliar)
    const cap = st.nomesJuizoCod && st.nomesJuizoCod.get(v);
    if (cap) return cap;
    const base = st.coleta && st.coleta.orgao && st.coleta.orgao.nome ? semPrefixoJuizo(nomeUnidade(st.coleta)) : '';
    if (!base) return v;
    return st.codsJuizo && st.codsJuizo.size > 1 ? `${base} (${v})` : base;
  }
  return semPrefixoJuizo(v) || v;
}
const juizoCapa = (v) => nomeJuizo(valorCapa(v));
function codigosJuizo(c) {
  const out = new Set();
  for (const d of Object.values((c.detalhes && c.detalhes.porLocalizador) || {})) {
    const i = (d.cab || []).findIndex((h) => /^ju[ií]zo$/i.test(String(h).trim()));
    if (i >= 0) for (const r of d.linhas) if (RX_COD_JUIZO.test(String(r[i] || '').trim())) out.add(String(r[i]).trim());
  }
  return out;
}
// v0.53: código do juízo (coluna “Juízo” da lista) → nome do juízo pela capa dos processos lidos (o mais frequente);
// o juízo que não é auxiliar/substituto, quando há outro auxiliar, recebe a marca “titular”
function nomesJuizoPorCodigo(c, ev) {
  const cont = new Map();
  for (const d of Object.values((c.detalhes && c.detalhes.porLocalizador) || {})) {
    const cab = d.cab || [], i = cab.findIndex((h) => /^ju[ií]zo$/i.test(String(h).trim())), iP = cab.findIndex((_, j) => proporcao(d.linhas, j, RX_CNJ) >= 0.6);
    if (i < 0 || iP < 0) continue;
    for (const r of d.linhas) {
      const cod = String(r[i] || '').trim(); if (!RX_COD_JUIZO.test(cod)) continue;
      const p = ((r[iP] || '').match(RX_CNJ) || [])[0], e = p && ev[p]; if (!e) continue;
      const nome = semPrefixoJuizo(valorCapa(e.juizo)) || ''; if (!nome) continue;
      if (!cont.has(cod)) cont.set(cod, new Map()); const m = cont.get(cod); m.set(nome, (m.get(nome) || 0) + 1);
    }
  }
  const out = new Map();
  if (cont.size < 2) return out;
  const nomes = new Map([...cont].map(([cod, m]) => [cod, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  if (new Set(nomes.values()).size < nomes.size) return out;   // dois códigos com o mesmo nome: mantém o código
  const temAux = [...nomes.values()].some((n) => /auxiliar|substitut/i.test(n));
  for (const [cod, n] of nomes) out.set(cod, `${n}${temAux && !/auxiliar|substitut/i.test(n) ? ' — titular' : ''} (${cod})`);
  return out;
}
const siglaUnidade = (c) => String(c.unidade || '').split('/')[0].trim();
const nomeLoc = (n) => String(n).replace(/^\d+\s*\(\s*jec\s*\)\s*|^\(\s*\d+\s*\)\s*jec\s*/i, '');

// v1.05: localizador sem indicativo de gabinete no nome, mas usado como gabinete: pelo menos ${GAB_USO.min} processos e
// ${GAB_USO.pct}% ou mais deles com situação de conclusão no eproc (dado primário). Não entram: localizador de sistema, de competência/acervo,
// sinalizador, de juiz leigo, “retorno de conclusão”, de aguardo, o que tem no nome outra etapa (citação, audiência, diligência, execução…)
// e o que você classificou manualmente em outra etapa.
const GAB_USO = { min: 2, pct: 80 };
function gabinetePeloUso(S, Dall, L) {
  const out = new Map();
  if (!S || !S.fonte || !S.porProc || !S.porProc.size) return out;
  const porLoc = new Map();
  for (const x of Dall) { if (!x.p || !x.loc) continue; if (!porLoc.has(x.loc)) porLoc.set(x.loc, new Set()); porLoc.get(x.loc).add(x.p); }
  for (const [loc, ps] of porLoc) {
    const n = norm(loc);
    if (st.override[loc] || (L && L.tipos && L.tipos.get(loc) === 'sistema') || ehConteiner(loc) || /^\(f\)|📌/.test(n) || /leig|^\(l\)/.test(n) || RX_RETORNO_CLS.test(n)) continue;
    // só localizador cujo nome não indica outra etapa (sem etapa, ou de fase final como “Sentença”); aguardo de prazo nunca
    if (ehConclusaoNome(loc) || ehAguardo(loc) || !['outros', 'final'].includes(classificar(loc))) continue;
    const conc = [...ps].filter((p) => (S.porProc.get(p) || {}).grupo === 'conclusao').length;
    if (ps.size >= GAB_USO.min && conc * 100 >= GAB_USO.pct * ps.size) out.set(loc, { processos: ps.size, conclusao: conc });
  }
  return out;
}
const ehConclusaoNome = (nome) => { const g = st.gabUso; st.gabUso = null; try { return ehConclusao(nome); } finally { st.gabUso = g; } };
function calcular() {
  const c = st.coleta;
  const L = acharTabelaLocalizadores(c);
  const Dall = processosDetalhados(c);
  const D = Dall.filter((x) => !st.classe || x.classe === st.classe);
  const usarD = !!st.classe || !!c.filtroCompetencia;   // com classe (ou competência, v0.76) escolhida, as contagens vêm só da coleta detalhada
  // v0.39: situação processual do eproc (dado primário) e situação final de cada processo
  const S = situacaoProcessual(c, Dall);
  const linhasDoProc = new Map(); for (const x of Dall) if (x.p) { if (!linhasDoProc.has(x.p)) linhasDoProc.set(x.p, []); linhasDoProc.get(x.p).push(x); }
  const sitFinal = new Map(); for (const [p, ls] of linhasDoProc) sitFinal.set(p, situacaoFinal(S, p, ls));
  st.gabUso = gabinetePeloUso(S, Dall, L);
  const porProcSit = !!(st.situacao && Dall.length);   // filtro de situação: conta por processo (situação do eproc primeiro)
  const etapas = Object.fromEntries(FASES.map((f) => [f.id, { ...f, qtd: 0, locs: new Map(), dias: [], procs: [] }]));
  const okSit = (n) => !st.situacao || situacaoDe(n, faseDe(n)) === st.situacao;
  if (!usarD && !porProcSit && L) for (const [n, q] of L.itens) { if (!okSit(n)) continue; const e = etapas[faseDe(n)]; e.qtd += q; e.locs.set(n, { qtd: q, dias: [] }); }
  for (const x of D) {
    // sem classe escolhida, conta pelo localizador (igual à contagem dos localizadores); com classe, a classe de execução também vale
    // v0.39: com filtro de situação, vale a situação do processo (situação do eproc > classe > localizadores)
    if (st.situacao && (porProcSit ? sitFinal.get(x.p) : situacaoDe(x.loc, faseDe(x.loc))) !== st.situacao) continue;
    const e = etapas[faseDe(x.loc)];
    if (usarD || porProcSit || !L) { e.qtd++; if (!e.locs.has(x.loc)) e.locs.set(x.loc, { qtd: 0, dias: [] }); e.locs.get(x.loc).qtd++; }
    if (!e.locs.has(x.loc)) e.locs.set(x.loc, { qtd: 0, dias: [] });
    if (x.dias != null) { e.dias.push(x.dias); e.locs.get(x.loc).dias.push(x.dias); }
    e.procs.push(x);
  }
  // v0.39: “Suspensos / sobrestados” = processos com situação de suspensão no eproc (não a soma dos localizadores de suspensão)
  if (S.fonte && !st.classe && !st.situacao) {
    const e = etapas.suspenso, susp = [...S.porProc.entries()].filter(([, v]) => v.grupo === 'suspenso').map(([p]) => p);
    e.qtdLoc = e.qtd; e.qtd = S.porGrupo.suspenso || 0; e.porSituacao = true;
    e.dias = []; e.procs = [];
    for (const p of susp) { const ls = linhasDoProc.get(p) || []; if (ls[0]) { e.procs.push(ls[0]); if (ls[0].dias != null) e.dias.push(ls[0].dias); } }
  }
  const total = Object.values(etapas).reduce((a, e) => a + e.qtd, 0);
  for (const e of Object.values(etapas)) {
    e.med = quantil(e.dias, 0.5); e.p90 = quantil(e.dias, 0.9); e.max = e.dias.length ? Math.max(...e.dias) : null;
    // carga = volume × tempo típico (processo-dias); sem tempo, usa só o volume
    e.carga = e.med != null ? e.qtd * e.med : e.qtd;
  }
  const cand = Object.values(etapas).filter((e) => e.qtd > 0 && e.id !== 'outros').sort((a, b) => b.carga - a.carga);
  if (cand[0]) cand[0].gargalo = 'principal';
  if (cand[1] && cand[1].carga >= cand[0].carga * 0.7) cand[1].gargalo = 'sim';
  // transições automatizadas entre etapas (regras origem → destino)
  const R = lerRegras(c);
  const trans = new Map();
  const faseLista = (itens) => { for (const x of itens) { const f = faseDe(x); if (f !== 'outros') return f; } return 'outros'; };
  if (R) for (const r of R.todas) {
    const fo = faseLista(r.origem.itens), fd = faseLista(r.destino.itens);
    r.fase = fo !== 'outros' ? fo : fd !== 'outros' ? fd : classificar(r.grupo + ' ' + r.acoes.map((a) => a.acao + ' ' + a.valor).join(' '));
    r.busca = norm([r.num, r.grupo, r.origem.texto, r.gatilho.frase, r.destino.texto, ...r.acoes.map((a) => a.acao + ' ' + a.valor), ...r.criterios.map((c) => c.rotulo + ' ' + c.itens.join(' '))].join(' '));
    if (r.ativa && fo !== 'outros' && fd !== 'outros') { const k = fo + '>' + fd; trans.set(k, (trans.get(k) || 0) + 1); }
  }
  const temTempo = Object.values(etapas).some((e) => e.dias.length);
  // Processos ativos: processos distintos da coleta detalhada, sem os baixados/arquivados
  const inativo = (x) => /baix|arquiv|elimin/i.test(x.sit);
  const distintos = new Map(); for (const x of (st.classe ? D : processosDetalhados(c))) if (x.p) distintos.set(x.p, distintos.has(x.p) ? distintos.get(x.p) && !inativo(x) : !inativo(x));
  const ativosDet = [...distintos.values()].filter(Boolean).length;
  const A = { det: distintos.size ? ativosDet : null, inativos: distintos.size - ativosDet, eproc: c.ativos && c.ativos.ok && c.ativos.localizadoresOrgao ? c.ativos.registros : null, eprocTodos: c.ativos && c.ativos.ok ? (c.ativos.todosLocalizadores ? c.ativos.todosLocalizadores.registros : c.ativos.registros) : null,
    detCompleta: !!(c.detalhes && L && L.completa && Object.keys(c.detalhes.porLocalizador).length >= new Set(L.itens.map(([n]) => n)).size) };
  // Audiências: localizadores da etapa "audiências", por responsável
  const qtdLoc = new Map();
  if (!usarD && L) for (const [n, q] of L.itens) qtdLoc.set(n, q);
  else for (const x of D) qtdLoc.set(x.loc, (qtdLoc.get(x.loc) || 0) + 1);
  const porLoc = new Map(); for (const x of D) { if (!porLoc.has(x.loc)) porLoc.set(x.loc, []); porLoc.get(x.loc).push(x); }
  st.locsDoProc = new Map(); for (const x of processosDetalhados(c)) { if (!st.locsDoProc.has(x.p)) st.locsDoProc.set(x.p, []); st.locsDoProc.get(x.p).push(x.loc); }
  const em30 = new Date(HOJE.getTime() + 30 * 864e5);
  const resumoLoc = (n) => { const ps = porLoc.get(n) || []; const dl = ps.map((x) => x.diasLoc ?? x.diasU).filter((d) => d != null);
    const datas = ps.map((x) => x.dataAud).filter(Boolean); const fut = datas.filter((d) => d >= HOJE).sort((a, b) => a - b);
    return { nome: n, qtd: qtdLoc.get(n) || 0, lidos: ps.length, comData: datas.length, prox30: fut.filter((d) => d <= em30).length, proxima: fut[0] || null, med: quantil(dl, 0.5), max: dl.length ? Math.max(...dl) : null, procs: ps }; };
  const audLocs = [...qtdLoc.keys()].filter((n) => faseDe(n) === 'audiencia').map((n) => ({ ...resumoLoc(n), resp: respDe(n) })).sort((a, b) => b.qtd - a.qtd);
  const temColAud = D.some((x) => x.audTxt != null);
  // Juízes leigos: localizadores ligados à remessa, por etapa
  const leigoLocs = [...qtdLoc.keys()].map((n) => ({ n, e: estagioLeigo(n) })).filter((x) => x.e).map((x) => ({ ...resumoLoc(x.n), est: x.e })).sort((a, b) => b.qtd - a.qtd);
  let limiarLeigo = null;
  if (R) for (const r of R.regras) {
    if (!r.origem.itens.some((i) => /^\(l\)|leig/i.test(i))) continue;
    const m = r.gatilho.frase.match(/h[aá] (\d+) dia|ap[oó]s (\d+) dia/);
    if (m && /cobran|ato ord/i.test(r.acoes.map((a) => a.valor + ' ' + a.acao).join(' '))) { limiarLeigo = { dias: +(m[1] || m[2]), regra: r.num }; break; }
  }
  const regrasLeigo = R ? R.regras.filter((r) => /leig/i.test(r.busca)).length : 0;
  // Conclusões ao magistrado, por tipo de ato
  const concLocs = [...qtdLoc.keys()].filter(ehConclusao).map((n) => ({ ...resumoLoc(n), tipoNome: tipoLoc(n) })).sort((a, b) => b.qtd - a.qtd);
  // v0.41: conclusos — mesma base no topo e no detalhamento; a situação processual (“MOVIMENTO-AGUARDA DESPACHO/SENTENÇA”, “CONCLUSÃO”) é o dado primário
  const concDist = new Set(concLocs.flatMap((l) => l.procs.map((x) => x.p)).filter(Boolean));
  const concResumo = { somaLoc: concLocs.reduce((a, l) => a + l.qtd, 0), distintos: concDist.size || null, locs: concLocs.length,
    sit: S.fonte ? (S.porGrupo.conclusao || 0) : null, sitItens: S.fonte ? S.itens.filter((x) => x.grupo === 'conclusao') : [] };
  // v0.75: dois tempos de conclusão, com nomes distintos para não se confundirem (retrato de hoje, conclusões em aberto):
  // (1) no LOCALIZADOR de conclusão — dias úteis desde a inclusão no localizador (coluna “Inclusão no localizador”); processo em mais de um, vale o mais antigo;
  // (2) na SITUAÇÃO PROCESSUAL de conclusão — coluna “Nº Dias Situação” dos processos com situação de conclusão no eproc (ex.: MOVIMENTO-AGUARDA DESPACHO/SENTENÇA)
  const resumoDias = (m) => { const v = [...m.values()]; return { n: v.length, media: media(v), mediana: quantil(v, 0.5), max: v.length ? Math.max(...v) : null }; };
  const diasLocConc = new Map();
  for (const l of concLocs) for (const x of l.procs) if (x.p && x.diasLoc != null) diasLocConc.set(x.p, Math.max(diasLocConc.get(x.p) ?? 0, x.diasLoc));
  const diasSitConc = new Map();
  if (S.porProc) for (const x of Dall) { const v = x.p && S.porProc.get(x.p); if (v && v.grupo === 'conclusao' && !(v.daLista && !v.contado) && x.diasSit != null && !diasSitConc.has(x.p)) diasSitConc.set(x.p, x.diasSit); }
  concResumo.tempoLoc = resumoDias(diasLocConc);
  concResumo.tempoSit = { ...resumoDias(diasSitConc), semDado: Math.max(0, (concResumo.sit || 0) - diasSitConc.size) };
  for (const x of leigoLocs) x.tipoNome = tipoLoc(x.nome);
  const alvLocs = [...qtdLoc.keys()].map((n) => ({ n, e: estagioAlvara(n) })).filter((x) => x.e).map((x) => ({ ...resumoLoc(x.n), est: x.e, urgente: /urgente|🔴/i.test(x.n) })).sort((a, b) => b.qtd - a.qtd);
  const regrasAlv = R ? R.regras.filter((r) => /alvar|deposit/i.test(r.busca)).length : 0;
  // contagem por situação processual (sem o filtro), para os botões
  // v0.39: com a coleta detalhada, conta processos distintos pela situação final (situação do eproc > classe > localizadores);
  // processos só do Relatório Geral (sem localizador) entram pelo grupo da situação. Sem coleta detalhada: soma dos localizadores.
  const porSit = {};
  if (sitFinal.size) {
    for (const k of sitFinal.values()) porSit[k] = (porSit[k] || 0) + 1;
    for (const [p, v] of S.porProc) if (!sitFinal.has(p) && v.grupo !== 'baixa' && (S.fonte === 'rg' || v.capturado)) { const k = v.grupo === 'suspenso' ? 'suspenso' : v.grupo === 'remetido' ? 'recursal' : 'conhecimento'; porSit[k] = (porSit[k] || 0) + 1; }
  } else if (L) for (const [n, q] of L.itens) { const k = situacaoDe(n, faseDe(n)); porSit[k] = (porSit[k] || 0) + q; }
  const porSitFonte = sitFinal.size ? 'processos' : 'localizadores';
  const T = temposAcervo(c), P = pautaAudiencias(c);
  T.durEv = duracaoPorEventos(c);
  const AG = agendaAudiencias(c, P);
  AG.CAL = calendarioAgenda(c, AG);
  const Mp = { audLocs, concLocs, P, pautaRel: c.pautaRel };   // v0.93: pauta para a conferência das audiências
  const MG = magistradosUnidade(c), TA = temposAtos(S, Dall);
  return { S, porSitFonte, concResumo, L, D, linhasDoProc, etapas, total, R, trans, temTempo, usarD, A, audLocs, temColAud, leigoLocs, limiarLeigo, regrasLeigo, concLocs, alvLocs, regrasAlv, porSit, T, P, AG,
    CA: conferenciaAudiencias(Mp), MP: movimentacaoProcessos(c), CC: conferenciaConclusoes(Mp), MG, TA, PS: pessoasUnidade(c, { MG, L, R }, TA), LG: maioresLitigantes(c) };
}
function calcularTudo() {
  const M = calcular();
  M.SP = M.S; M.SX = cruzarSituacao(M.S, M);
  M.RM = remessasLeigos(st.coleta, M);
  if (M.RM && M.RM.ok && M.RM.mapa && M.TA && M.TA.completarLeigo) M.TA.completarLeigo(M.RM.mapa);
  M.LC = producaoLeigosConc(M);
  M.CF = conferenciaCruzada(st.coleta, M);
  M.AL = analisarLocalizadores(st.coleta, M);
  M.CP = competenciasUnidade(st.coleta, M);
  M.P60 = paradosMais60(st.coleta, M);   // v0.57
  M.AC = acervoPorCompetencia(st.coleta, M);
  M.RQ = requisicoesPagamento(st.coleta, M, M.CP);
  M.CT = controlesCompetencia(st.coleta, M, M.CP);
  M.PR = prioridadesLista(st.coleta, M);
  M.PD = produtividadeMagistrados(st.coleta, M);
  try { M.AT = calcAreaTrabalho(M); } catch (e) { console.error(e); M.AT = null; }   // v0.56
  try { ligarLeigosAT(M.LC, M.AT); } catch (e) { console.error(e); }   // v1.23
  try { M.PU = produtividadeUnificada(M); } catch (e) { console.error(e); M.PU = null; }   // v0.76: minutas como fonte principal
  try { M.MS = atosComMovServentuario(M.PD && M.PD.ap && M.PD.ap.minutas, M.PD); } catch (e) { console.error(e); M.MS = null; }   // v1.00
  M.DS = distribuicaoPorCompetencia(st.coleta, M);
  const ordem = { alta: 0, media: 1, baixa: 2 };
  M.OR = ordenarOrientacoes([...orientacoesUnidade(st.coleta, M), ...orientacoesCompetencia(st.coleta, M)].map(aplicarRedacao));   // v1.29: determinações primeiro
  return M;
}

/* ---------- Desenho ---------- */
function noFluxo(e, M) {
  const sev = sevDias(e.med);
  const share = M.total ? e.qtd / M.total : 0;
  return `<button type="button" class="no sev-${sev} ${st.fase === e.id ? 'sel' : ''} ${e.gargalo ? 'garg' : ''}" data-fase="${e.id}" aria-label="${esc(e.nome)}: ${fmtN(e.qtd)} processos">
    ${e.gargalo ? `<span class="selo">${e.gargalo === 'principal' ? 'Principal gargalo' : 'Gargalo'}</span>` : ''}
    <span class="no-t">${esc(e.nome)}</span>
    <span class="no-q">${fmtN(e.qtd)}</span>
    <span class="no-s">processos · ${pct(e.qtd, M.total)}</span>
    <span class="no-vol"><i style="width:${Math.max(2, share * 100)}%"></i></span>
    <span class="no-d">${e.med != null ? `<b>${fmtN(e.med)} dias</b> parado (mediana)` : (M.temTempo ? 'sem processos lidos' : 'tempo: requer coleta detalhada')}</span>
    <span class="no-l">${e.porSituacao ? `pela situação no eproc · nos localizadores de suspensão: ${fmtN(e.qtdLoc)}` : `${e.locs.size} localizador(es)`}</span>
  </button>`;
}
function seta(a, b, M) {
  const n = (M.trans.get(a + '>' + b) || 0);
  return `<div class="seta" aria-hidden="true"><span class="seta-l">${n ? `${n} regra${n > 1 ? 's' : ''}<br>automática${n > 1 ? 's' : ''}` : ''}</span><span class="seta-a"></span></div>`;
}
function renderFluxo(M) {
  $('#fluxo').innerHTML = PRINCIPAIS.map((f, i) => noFluxo(M.etapas[f.id], M) + (i < PRINCIPAIS.length - 1 ? seta(f.id, PRINCIPAIS[i + 1].id, M) : '')).join('');
  $('#fluxoSec').innerHTML = FASES.filter((f) => f.sec).map((f) => noFluxo(M.etapas[f.id], M)).join('');
  const outrasTrans = [...M.trans.entries()].filter(([k]) => { const [a, b] = k.split('>'); const ia = PRINCIPAIS.findIndex((f) => f.id === a); return a !== b && !(PRINCIPAIS[ia + 1] && PRINCIPAIS[ia + 1].id === b); });
  $('#notaFluxo').textContent = (st.classe ? `Classe: ${st.classe} · ${fmtN(M.total)} processos lidos na coleta detalhada.` : `${fmtN(M.total)} processos distribuídos nas etapas pelos localizadores.`) +
    ' Cada localizador foi atribuído a uma etapa pelo nome; a atribuição pode ser corrigida ao abrir a etapa.' +
    (M.etapas.suspenso.porSituacao ? ' “Suspensos / sobrestados” conta os processos com situação de suspensão no eproc (dado primário), não a soma dos localizadores de suspensão.' : '');
  $('#legenda').innerHTML = `<span><i class="lg sev-ok"></i>até 15 dias</span><span><i class="lg sev-att1"></i>16 a 30</span><span><i class="lg sev-att2"></i>31 a 60</span><span><i class="lg sev-crit"></i>mais de 60</span><span><i class="lg sev-none"></i>sem medida de tempo</span>
    <span class="lg-txt">Tempo = dias desde o último evento do processo (mediana da etapa). Gargalo = etapa com maior carga (processos × mediana de dias).</span>` +
    (outrasTrans.length ? `<span class="lg-txt">Outras transições automáticas: ${outrasTrans.map(([k, n]) => { const [a, b] = k.split('>'); return `${FASE[a].nome} → ${FASE[b].nome} (${n})`; }).join('; ')}.</span>` : '');
}
function renderResumo(M) {
  const linhas = FASES.map((f) => M.etapas[f.id]).filter((e) => e.qtd || e.locs.size);
  $('#tabFases').innerHTML = `<thead><tr><th>Etapa</th><th class="r">Processos</th><th class="r">% do acervo</th><th class="r">Localizadores</th><th class="r">Mediana parado</th><th class="r">90% até</th><th class="r">Mais antigo</th><th class="r">Regras automáticas</th><th></th></tr></thead><tbody>${
    linhas.map((e) => { const regras = M.R ? M.R.regras.filter((r) => r.fase === e.id).length : 0;
      return `<tr class="clic ${st.fase === e.id ? 'sel' : ''}" data-fase="${e.id}"><td><b>${esc(e.nome)}</b><div class="nota0">${esc(e.desc)}</div></td><td class="r">${fmtN(e.qtd)}</td><td class="r">${pct(e.qtd, M.total)}</td><td class="r">${e.locs.size}</td>
      <td class="r">${e.med != null ? `<span class="pill sev-${sevDias(e.med)}">${fmtN(e.med)} dias</span>` : '—'}</td><td class="r">${e.p90 != null ? fmtN(e.p90) + ' dias' : '—'}</td><td class="r">${e.max != null ? fmtN(e.max) + ' dias' : '—'}</td><td class="r">${regras || '—'}</td>
      <td>${e.gargalo ? `<span class="pill crit">${e.gargalo === 'principal' ? 'Principal gargalo' : 'Gargalo'}</span>` : ''}</td></tr>`; }).join('')}</tbody>`;
}
function renderFase(M) {
  if (!st.fase) { $('#cardFase').hidden = true; return; }
  const e = M.etapas[st.fase];
  $('#cardFase').hidden = false;
  $('#faseTitulo').textContent = `${e.nome}: ${fmtN(e.qtd)} processos`;
  $('#faseNota').textContent = 'Localizadores desta etapa. Se algum estiver na etapa errada, escolha a etapa correta: a mudança fica salva neste navegador.';
  const locs = [...e.locs.entries()].sort((a, b) => b[1].qtd - a[1].qtd);
  const opts = (atual) => FASES.map((f) => `<option value="${f.id}" ${f.id === atual ? 'selected' : ''}>${esc(f.nome)}</option>`).join('');
  $('#faseLocs').innerHTML = `<thead><tr><th>Localizador</th><th class="r">Processos</th><th class="r">Mediana parado</th><th class="r">Mais antigo</th><th>Etapa</th></tr></thead><tbody>${
    locs.map(([n, d], i) => { const med = quantil(d.dias, 0.5); return `<tr><td>${esc(nomeLoc(n))}</td><td class="r">${fmtN(d.qtd)}</td><td class="r">${med != null ? `<span class="pill sev-${sevDias(med)}">${fmtN(med)} d</span>` : '—'}</td><td class="r">${d.dias.length ? fmtN(Math.max(...d.dias)) + ' d' : '—'}</td>
      <td><select class="sel-fase" id="fase_${i}" data-loc="${esc(n)}" aria-label="Etapa do localizador">${opts(faseDe(n))}</select></td></tr>`; }).join('') || '<tr><td colspan="5" class="vazio">Nenhum localizador nesta etapa.</td></tr>'}</tbody>`;
  const ant = e.procs.filter((x) => x.dias != null).sort((a, b) => b.dias - a.dias).slice(0, 12);
  $('#faseAntigos').innerHTML = `<thead><tr><th>Processo parado há mais tempo</th><th>Localizador</th><th class="r">Dias</th></tr></thead><tbody>${
    ant.map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${esc(nomeLoc(x.loc))}</td><td class="r"><b>${fmtN(x.dias)}</b></td></tr>`).join('') || '<tr><td colspan="3" class="vazio">Requer a coleta detalhada por processo.</td></tr>'}</tbody>`;
}
function renderAudiencias(M) {
  const card = $('#cardAud');
  if (!M.audLocs.length) { card.hidden = true; return; }
  card.hidden = false;
  const tot = (lst) => lst.reduce((a, x) => a + x.qtd, 0);
  const grupos = RESP.map((r) => ({ ...r, locs: M.audLocs.filter((x) => x.resp === r.id) })).filter((g) => g.locs.length);
  $('#notaAud').textContent = 'O responsável é estimado pelo nome do localizador. Ajuste na coluna “Responsável”: a escolha fica salva neste navegador. ' +
    (M.temColAud ? 'Datas pela coluna “Data da Audiência” da coleta detalhada.' : 'Datas de audiência dependem da coleta detalhada (coluna “Data da Audiência”).');
  $('#chipsAud').innerHTML = `<button type="button" class="chip ${!st.filtroResp ? 'on' : ''}" data-resp="">Todos <b>${fmtN(tot(M.audLocs))}</b></button>` +
    grupos.map((g) => `<button type="button" class="chip ${st.filtroResp === g.id ? 'on' : ''}" data-resp="${g.id}">${esc(g.nome)} <b>${fmtN(tot(g.locs))}</b></button>`).join('');
  $('#tabAudResp').innerHTML = `<thead><tr><th>Responsável</th><th class="r">Localizadores</th><th class="r">Processos</th><th class="r">Com audiência marcada</th><th class="r">Nos próximos 30 dias</th><th class="r">Mediana no localizador</th></tr></thead><tbody>${
    grupos.map((g) => { const dl = g.locs.flatMap((x) => x.procs.map((p) => p.diasLoc ?? p.diasU)).filter((d) => d != null); const med = quantil(dl, 0.5);
      return `<tr class="clic ${st.filtroResp === g.id ? 'sel' : ''}" data-resp="${g.id}"><td><b>${esc(g.nome)}</b></td><td class="r">${g.locs.length}</td><td class="r">${fmtN(tot(g.locs))}</td>
      <td class="r">${M.temColAud ? fmtN(g.locs.reduce((a, x) => a + x.comData, 0)) : '—'}</td><td class="r">${M.temColAud ? fmtN(g.locs.reduce((a, x) => a + x.prox30, 0)) : '—'}</td>
      <td class="r">${med != null ? `<span class="pill sev-${sevDias(med)}">${fmtN(med)} dias</span>` : '—'}</td></tr>`; }).join('')}</tbody>`;
  const lst = M.audLocs.filter((x) => !st.filtroResp || x.resp === st.filtroResp);
  const opts = (atual) => RESP.map((r) => `<option value="${r.id}" ${r.id === atual ? 'selected' : ''}>${esc(r.nome)}</option>`).join('');
  $('#tabAudLocs').innerHTML = `<thead><tr><th>Localizador</th><th class="r">Processos</th><th class="r">Com data</th><th class="r">Próxima audiência</th><th class="r">Mediana no localizador</th><th class="r">Mais antigo</th><th>Responsável</th></tr></thead><tbody>${
    lst.map((x, i) => `<tr><td>${esc(nomeLoc(x.nome))}</td><td class="r">${fmtN(x.qtd)}</td><td class="r">${M.temColAud ? fmtN(x.comData) : '—'}</td>
      <td class="r">${x.proxima ? x.proxima.toLocaleDateString('pt-BR') : '—'}</td><td class="r">${x.med != null ? `<span class="pill sev-${sevDias(x.med)}">${fmtN(x.med)} d</span>` : '—'}</td>
      <td class="r">${x.max != null ? fmtN(x.max) + ' d' : '—'}</td>
      <td><select class="sel-resp" id="resp_${i}" data-loc="${esc(x.nome)}" aria-label="Responsável pela audiência">${opts(x.resp)}</select></td></tr>`).join('')}</tbody>`;
}

// Lista de processos de um filtro (números só no painel local; nunca vão para o diagnóstico)
const nomeTipo = (k) => (TIPOS_ATO.find((t) => t.id === k) || { nome: k }).nome;
function listaProcs(id, titulo, procs, naoLidos, colEtapa) {
  const ps = [...procs].sort((a, b) => (b.d ?? -1) - (a.d ?? -1));
  st.listas[id] = ps.map((x) => x.p).filter(Boolean);
  const filtro = id === 'concLista' ? st.fc : st.fl;
  $('#' + id).innerHTML = `<div class="lp-cab"><b>${esc(titulo)}</b> <span class="pill">${fmtN(ps.length)} processo(s)</span>
    <button type="button" class="btn btn-s" data-copiar="${id}" ${ps.length ? '' : 'disabled'}>Copiar números</button>
    ${filtro ? `<button type="button" class="btn btn-s btn-sec" data-limpar="${id}">Mostrar todos</button>` : ''}</div>
    ${naoLidos ? `<p class="nota">${fmtN(naoLidos)} processo(s) deste filtro não foram lidos na coleta detalhada; os números deles não aparecem aqui.</p>` : ''}
    <div class="sx lp"><table><thead><tr><th>Processo</th>${colEtapa ? '<th>Etapa</th>' : ''}<th>Tipo</th><th>Localizador</th><th>Último evento</th><th class="r">Dias no localizador</th></tr></thead><tbody>${
    ps.map((x) => { const t = TIPOS_ATO.find((k) => k.id === x.tipo) || {};
      return `<tr><td class="mono">${esc(x.p)}</td>${colEtapa ? `<td>${esc(colEtapa(x))}</td>` : ''}<td>${esc(nomeTipo(x.tipo))}${x.inferido ? ' <span class="nota0" title="Tipo deduzido de outro localizador do mesmo processo">(por outro localizador)</span>' : ''}${x.provavel ? ` <span class="nota0" title="Pelo último evento ou por outro localizador do processo">(provável: ${esc(nomeTipo(x.provavel))})</span>` : ''}</td>
      <td>${esc(nomeLoc(x.loc))}</td><td class="ev">${esc(corta(String(x.ev || '').replace(/^[\d\/: ]+-?\s*/, ''), 60))}</td>
      <td class="r">${x.d != null ? `<b class="${(x.lim ?? t.prazo) && x.d > (x.lim ?? t.prazo) ? 'tx-crit' : ''}">${fmtN(x.d)}</b>` : '—'}</td></tr>`; }).join('')
    || `<tr><td colspan="${colEtapa ? 6 : 5}" class="vazio">Nenhum processo lido neste filtro${st.coleta && st.coleta.detalhes ? '' : ' (requer a coleta detalhada por processo)'}.</td></tr>`}</tbody></table></div>`;
}
const optsTipo = (nome) => `<option value="">Automático (${esc(nomeTipo(tipoAuto(nome)))})</option>` +
  TIPOS_ATO.filter((t) => t.id !== 'indef').map((t) => `<option value="${t.id}" ${st.tipoOv[nome] === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
const igual = (f, k, v) => f && f.k === k && f.v === String(v);
const attr = (pref, k, v, f) => `data-${pref}k="${k}" data-${pref}v="${esc(String(v))}" ${igual(f, k, v) ? 'data-on="1"' : ''}`;

function renderLeigos(M) {
  const card = $('#cardLeigo');
  if (!M.leigoLocs.length) { card.hidden = true; return; }
  card.hidden = false;
  const lim = M.limiarLeigo ? M.limiarLeigo.dias : 30;
  const f = st.fl;
  $('#notaLeigo').textContent = `Localizadores com “leigo” no nome ou com o prefixo (L). Tempo = dias desde a inclusão no localizador (coleta detalhada). ` +
    (M.limiarLeigo ? `Referência de ${lim} dias tirada da regra ${M.limiarLeigo.regra} da unidade, que cobra o juiz leigo.` : `Referência de ${lim} dias (nenhuma regra de cobrança do juiz leigo foi encontrada).`) +
    (M.regrasLeigo ? ` ${M.regrasLeigo} regra(s) ativa(s) tratam de juiz leigo; busque “leigo” nas automatizações.` : '') +
    ' Clique em uma etapa, tipo, faixa de tempo ou localizador para ver a lista de processos.';
  // todos os processos lidos, com etapa, tipo e dias
  const todos = M.leigoLocs.flatMap((l) => l.procs.map((p) => { const tipo = tipoProc(l.nome, p); return { ...p, est: l.est, tipo, d: p.diasLoc ?? p.diasU, lim: l.est === 'com' ? lim : null }; }));
  const naoLidosDe = (locs) => locs.reduce((a, l) => a + Math.max(0, l.qtd - l.procs.length), 0);
  const porEst = EST_LEIGO.map((e) => ({ ...e, locs: M.leigoLocs.filter((x) => x.est === e.id) })).filter((e) => e.locs.length);
  $('#leigoEtapas').innerHTML = porEst.map((e) => {
    const q = e.locs.reduce((a, x) => a + x.qtd, 0);
    const dl = todos.filter((p) => p.est === e.id).map((p) => p.d).filter((d) => d != null);
    const acima = dl.filter((d) => d > lim).length, med = quantil(dl, 0.5);
    return `<div class="lg-et clic ${e.id === 'com' ? 'lg-princ' : ''}" ${attr('fl', 'est', e.id, f)} role="button" tabindex="0"><div class="l">${esc(e.nome)}</div><div class="v">${fmtN(q)}</div><div class="s">${esc(e.desc)}</div>
      ${dl.length ? `<div class="s">mediana ${fmtN(med)} dias · <b class="lk ${acima ? 'tx-crit' : ''}" ${attr('fl', 'acima', e.id, f)}>${fmtN(acima)} acima de ${lim} dias</b></div>` : ''}</div>`;
  }).join('');
  const locsTipo = M.leigoLocs.filter((x) => x.est === 'com' || x.est === 'homolog' || x.est === 'cumprir');
  const tiposL = porTipoAto(locsTipo);
  $('#leigoTipos').innerHTML = tiposL.length ? `<h3 class="sub">Por tipo de ato (com o leigo, para homologar e a cumprir)</h3><div class="lg-etapas">${tilesTipo(tiposL, false, 'fl', f)}</div>` : '';
  const com = todos.filter((p) => p.est === 'com' && p.d != null);
  const faixas = [[`até ${lim} dias`, (d) => d <= lim, 'ok'], [`${lim + 1} a ${lim * 2} dias`, (d) => d > lim && d <= lim * 2, 'att2'], [`mais de ${lim * 2} dias`, (d) => d > lim * 2, 'crit']];
  $('#leigoFaixas').innerHTML = com.length ? `<h3 class="sub">Com o juiz leigo: tempo desde a remessa</h3>` + faixas.map(([n, fx, sv], i) => { const q = com.filter((p) => fx(p.d)).length;
    return `<div class="bar clic" ${attr('fl', 'faixa', i, f)} role="button" tabindex="0"><span class="n">${esc(n)}</span><span class="t"><i class="sv-${sv}" style="width:${q / com.length * 100}%"></i></span><span class="q">${fmtN(q)}</span></div>`; }).join('')
    : '<p class="vazio">O tempo com o juiz leigo depende da coleta detalhada por processo.</p>';
  $('#leigoLocs').innerHTML = `<thead><tr><th>Localizador</th><th>Etapa</th><th class="r">Processos</th><th class="r">Mediana</th><th class="r">Mais antigo</th><th>Tipo</th></tr></thead><tbody>${
    M.leigoLocs.map((x, i) => `<tr class="clic ${igual(f, 'loc', x.nome) ? 'sel' : ''}" ${attr('fl', 'loc', x.nome, f)}><td>${esc(nomeLoc(x.nome))}</td><td>${esc(EST_LEIGO.find((e) => e.id === x.est).nome)}</td><td class="r">${fmtN(x.qtd)}</td>
      <td class="r">${x.med != null ? `<span class="pill sev-${sevDias(x.med)}">${fmtN(x.med)} d</span>` : '—'}</td><td class="r">${x.max != null ? fmtN(x.max) + ' d' : '—'}</td>
      <td><select class="sel-tipo" id="tipoL_${i}" data-loc="${esc(x.nome)}" aria-label="Tipo de ato do localizador">${optsTipo(x.nome)}</select></td></tr>`).join('')}</tbody>`;
  // filtro escolhido → lista de processos
  let titulo = 'Todos os processos ligados ao juiz leigo', ps = todos, nl = naoLidosDe(M.leigoLocs);
  if (f) {
    const nEst = (id) => EST_LEIGO.find((e) => e.id === id).nome;
    if (f.k === 'est') { ps = todos.filter((p) => p.est === f.v); titulo = nEst(f.v); nl = naoLidosDe(M.leigoLocs.filter((l) => l.est === f.v)); }
    else if (f.k === 'acima') { ps = todos.filter((p) => p.est === f.v && p.d != null && p.d > lim); titulo = `${nEst(f.v)} há mais de ${lim} dias`; nl = 0; }
    else if (f.k === 'tipo') { const est = new Set(locsTipo.map((l) => l.nome)); ps = todos.filter((p) => est.has(p.loc) && p.tipo === f.v); titulo = `Tipo: ${nomeTipo(f.v)}`; nl = (tiposL.find((t) => t.id === f.v) || {}).naoLidos || 0; }
    else if (f.k === 'faixa') { ps = com.filter((p) => faixas[+f.v][1](p.d)); titulo = `Com o juiz leigo: ${faixas[+f.v][0]}`; nl = 0; }
    else if (f.k === 'loc') { ps = todos.filter((p) => p.loc === f.v); titulo = `Localizador: ${nomeLoc(f.v)}`; nl = naoLidosDe(M.leigoLocs.filter((l) => l.nome === f.v)); }
  }
  listaProcs('leigoLista', titulo, ps, nl, (x) => EST_LEIGO.find((e) => e.id === x.est).nome);
}

// Bloco "por tipo de ato" (contagem por processo quando houver coleta detalhada; senão, pelo nome do localizador)
function porTipoAto(locs) {
  const t = Object.fromEntries(TIPOS_ATO.map((x) => [x.id, { ...x, qtd: 0, dias: [], procs: [], naoLidos: 0 }]));
  for (const l of locs) {
    if (l.procs.length) for (const p of l.procs) { const k = tipoProc(l.nome, p); const d = p.diasLoc ?? p.diasU; t[k].qtd++; if (d != null) t[k].dias.push(d); t[k].procs.push({ ...p, tipo: k, d }); }
    // não lidos na coleta detalhada: tipo pelo nome do localizador (v0.90: contados à parte, para o cartão e a lista dizerem isso)
    const nl = Math.max(0, l.qtd - l.procs.length);
    if (nl) { t[l.tipoNome].qtd += nl; t[l.tipoNome].naoLidos += nl; }
  }
  return TIPOS_ATO.map((x) => t[x.id]).filter((x) => x.qtd);
}
function tilesTipo(tipos, comPrazo, pref, f) {
  return tipos.map((t) => { const med = quantil(t.dias, 0.5); const acima = comPrazo && t.prazo ? t.dias.filter((d) => d > t.prazo).length : null;
    return `<div class="lg-et clic ${t.id === 'julgamento' ? 'lg-princ' : ''} ${t.id === 'indef' ? 'lg-urg' : ''}" ${attr(pref, 'tipo', t.id, f)} role="button" tabindex="0"><div class="l">${esc(t.nome)}</div><div class="v">${fmtN(t.qtd)}</div>
      ${t.dias.length ? `<div class="s">mediana ${fmtN(med)} dias${acima != null ? ` · <b class="lk ${acima ? 'tx-crit' : ''}" ${attr(pref, 'acima', t.id, f)}>${fmtN(acima)} acima de ${t.prazo} dias</b>` : ''}</div>` : ''}
      ${t.naoLidos ? `<div class="s">${t.naoLidos === t.qtd ? 'nenhum processo lido na coleta detalhada: o número vem só do total do localizador' : `${fmtN(t.naoLidos)} não lido(s) na coleta detalhada (contados pelo total do localizador)`}</div>` : ''}
      ${t.nota ? `<div class="s">${esc(t.nota)}</div>` : ''}</div>`; }).join('');
}
function renderConclusoes(M) {
  const card = $('#cardConc');
  if (!M.concLocs.length) { card.hidden = true; return; }
  card.hidden = false;
  const f = st.fc;
  const tipos = porTipoAto(M.concLocs);
  const temD = M.concLocs.some((l) => l.procs.length);
  const C = M.concResumo;
  const GU = [...(st.gabUso || new Map())];
  $('#notaConc').textContent = (GU.length ? `Tratados como gabinete pelo uso (sem indicativo no nome; ${GAB_USO.pct}% ou mais dos processos, no mínimo ${GAB_USO.min}, com situação de conclusão no eproc): ${GU.map(([n, x]) => `${nomeLoc(n)} (${x.conclusao} de ${x.processos})`).join('; ')}. Para desfazer, ajuste a etapa do localizador no painel. ` : '') + (C.sit ? `Situação processual no eproc (dado primário): ${C.sitItens.map((x) => `${x.situacao} ${fmtN(x.qtd)}`).join('; ')} = ${fmtN(C.sit)} processo(s). ` : '') +
    `Nos localizadores de conclusão: ${fmtN(C.distintos ?? C.somaLoc)} processo(s)${C.distintos != null && C.distintos !== C.somaLoc ? ` distintos (soma dos localizadores: ${fmtN(C.somaLoc)})` : ''}` +
    (C.sit && C.distintos != null && C.sit !== C.distintos ? ` — a diferença está detalhada no cruzamento da seção “Situação processual (eproc)”. ` : '. ') +
    'Localizadores do gabinete (prefixo (G)) e de conclusão. Tipo do ato, nesta ordem: último evento do processo (“Conclusos para julgamento” ou “para decisão/despacho”); tipo escolhido por você na tabela; ' +
    'primeiro termo do nome do localizador (ex.: “despacho - … - Cumprimento de Sentença” conta como despacho); outro localizador de gabinete, de juiz leigo ou sinalizador em que o mesmo processo esteja. ' +
    (C.tempoLoc && C.tempoLoc.n ? `Tempo médio no localizador de conclusão: ${fmtN(C.tempoLoc.media)} dias (${fmtN(C.tempoLoc.n)} processos). ` : '') +
    (C.tempoSit && C.tempoSit.n ? `Tempo médio na situação processual de conclusão (coluna “Nº Dias Situação”): ${fmtN(C.tempoSit.media)} dias (${fmtN(C.tempoSit.n)} processos). ` : '') +
    'Tempo nesta seção = dias úteis (CPC, art. 219) desde a inclusão no localizador (não é o tempo na situação processual). Os prazos de 5, 10 e 30 dias são apenas referência (CPC, art. 226, para despachos, decisões interlocutórias e sentenças); a contagem aqui é em dias corridos e por isso tende a superestimar o atraso. ' +
    'Clique em um tipo, no número acima do prazo ou em um localizador para ver a lista de processos.';
  $('#concTipos').innerHTML = tilesTipo(tipos, temD, 'fc', f);
  const lista = M.concLocs.map((l) => ({ ...l, tipos: l.procs.length ? [...new Set(l.procs.map((p) => tipoProc(l.nome, p)))] : [l.tipoNome] }));
  $('#concLocs').innerHTML = `<thead><tr><th>Localizador</th><th>Tipos encontrados</th><th class="r">Processos</th><th class="r">Mediana</th><th class="r">Mais antigo</th><th>Tipo do localizador</th></tr></thead><tbody>${
    lista.map((l, i) => `<tr class="clic ${igual(f, 'loc', l.nome) ? 'sel' : ''}" ${attr('fc', 'loc', l.nome, f)}><td>${esc(nomeLoc(l.nome))}</td><td>${esc(l.tipos.map(nomeTipo).join(', '))}</td><td class="r">${fmtN(l.qtd)}</td>
      <td class="r">${l.med != null ? `<span class="pill sev-${sevDias(l.med)}">${fmtN(l.med)} d</span>` : '—'}</td><td class="r">${l.max != null ? fmtN(l.max) + ' d' : '—'}</td>
      <td><select class="sel-tipo ${l.tipos.includes('indef') && !st.tipoOv[l.nome] ? 'sel-alerta' : ''}" id="tipoC_${i}" data-loc="${esc(l.nome)}" aria-label="Tipo de ato do localizador">${optsTipo(l.nome)}</select></td></tr>`).join('')}</tbody>`;
  const todos = tipos.flatMap((t) => t.procs);
  const naoLidosDe = (locs) => locs.reduce((a, l) => a + Math.max(0, l.qtd - l.procs.length), 0);
  let titulo = 'Todos os processos conclusos (do mais antigo ao mais recente)', ps = todos, nl = naoLidosDe(M.concLocs);
  if (f) {
    if (f.k === 'tipo') { ps = todos.filter((p) => p.tipo === f.v); titulo = `Tipo: ${nomeTipo(f.v)}`; nl = (tipos.find((t) => t.id === f.v) || {}).naoLidos || 0; }
    else if (f.k === 'acima') { const t = TIPOS_ATO.find((k) => k.id === f.v); ps = todos.filter((p) => p.tipo === f.v && p.d != null && p.d > t.prazo); titulo = `${t.nome}: acima de ${t.prazo} dias`; nl = 0; }
    else if (f.k === 'loc') { ps = todos.filter((p) => p.loc === f.v); titulo = `Localizador: ${nomeLoc(f.v)}`; nl = naoLidosDe(M.concLocs.filter((l) => l.nome === f.v)); }
  }
  listaProcs('concLista', titulo, ps, nl);
}
function renderAlvaras(M) {
  const card = $('#cardAlv');
  if (!M.alvLocs.length) { card.hidden = true; return; }
  card.hidden = false;
  const urg = M.alvLocs.filter((l) => l.urgente).reduce((a, l) => a + l.qtd, 0);
  $('#notaAlv').textContent = `Localizadores de depósitos judiciais, indicação de conta, expedição e intimação de alvarás. Tempo = dias desde a inclusão no localizador.` +
    (urg ? ` ${fmtN(urg)} processo(s) em localizador marcado como urgente.` : '') + (M.regrasAlv ? ` ${M.regrasAlv} regra(s) ativa(s) tratam de alvará ou depósito; busque “alvará” nas automatizações.` : '');
  $('#alvEtapas').innerHTML = EST_ALV.map((e) => ({ ...e, locs: M.alvLocs.filter((l) => l.est === e.id) })).filter((e) => e.locs.length).map((e) => {
    const q = e.locs.reduce((a, l) => a + l.qtd, 0), dl = e.locs.flatMap((l) => l.procs.map((p) => p.diasLoc ?? p.diasU)).filter((d) => d != null);
    const u = e.locs.filter((l) => l.urgente).reduce((a, l) => a + l.qtd, 0);
    return `<div class="lg-et ${u ? 'lg-urg' : ''}"><div class="l">${esc(e.nome)}</div><div class="v">${fmtN(q)}</div><div class="s">${esc(e.desc)}</div>
      ${dl.length ? `<div class="s">mediana ${fmtN(quantil(dl, 0.5))} dias · mais antigo ${fmtN(Math.max(...dl))} dias</div>` : ''}${u ? `<div class="s"><b class="tx-crit">${fmtN(u)} urgente(s)</b></div>` : ''}</div>`; }).join('');
  $('#alvLocs').innerHTML = `<thead><tr><th>Localizador</th><th>Etapa</th><th class="r">Processos</th><th class="r">Mediana</th><th class="r">Mais antigo</th></tr></thead><tbody>${
    M.alvLocs.map((l) => `<tr><td>${l.urgente ? '<span class="pill crit">urgente</span> ' : ''}${esc(nomeLoc(l.nome))}</td><td>${esc(EST_ALV.find((e) => e.id === l.est).nome)}</td><td class="r">${fmtN(l.qtd)}</td>
      <td class="r">${l.med != null ? `<span class="pill sev-${sevDias(l.med)}">${fmtN(l.med)} d</span>` : '—'}</td><td class="r">${l.max != null ? fmtN(l.max) + ' d' : '—'}</td></tr>`).join('')}</tbody>`;
  const ant = M.alvLocs.flatMap((l) => l.procs.map((p) => ({ ...p, d: p.diasLoc ?? p.diasU, urg: l.urgente }))).filter((p) => p.d != null).sort((a, b) => b.d - a.d).slice(0, 12);
  $('#alvAntigos').innerHTML = `<thead><tr><th>Parado há mais tempo</th><th>Localizador</th><th class="r">Dias</th></tr></thead><tbody>${
    ant.map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${x.urg ? '<span class="pill crit">urgente</span> ' : ''}${esc(nomeLoc(x.loc))}</td><td class="r"><b>${fmtN(x.d)}</b></td></tr>`).join('')
    || '<tr><td colspan="3" class="vazio">Requer a coleta detalhada por processo.</td></tr>'}</tbody>`;
}

function cartaoRegra(r) {
  const onde = r.origem.qualquer ? r.origem.texto : r.origem.itens.length > 1 && r.origem.op === 'e' ? `em todos estes: ${r.origem.texto}` : r.origem.texto;
  const faz = [];
  if (r.destino.texto) faz.push(`<li><b>Move para</b> ${esc(r.destino.texto)}</li>`);
  for (const a of r.acoes) faz.push(`<li><b>${esc(a.acao)}</b>${a.valor ? ` ${esc(a.valor)}` : ''}</li>`);
  const conds = r.criterios.map((c) => `<span class="cond" title="${esc(c.rotulo)}"><i>${esc(c.rotulo)}:</i> ${esc(c.resumo)}</span>`).join('');
  const longos = r.criterios.filter((c) => c.n > 3 || c.resumo !== c.itens.join(', '));
  const detalhe = (r.gatilho.itens && r.gatilho.itens.length > 3) || longos.length ? `<details class="rg-det"><summary>Ver listas completas</summary>${
    r.gatilho.itens && r.gatilho.itens.length > 3 ? `<p><b>Gatilho (${r.gatilho.itens.length}):</b></p><ul>${r.gatilho.itens.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${
    longos.map((c) => `<p><b>${esc(c.rotulo)} (${c.n}):</b></p><ul>${c.itens.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</details>` : '';
  return `<article class="regra">
    <div class="rg-cab"><span class="rg-num">Regra ${esc(r.num || '—')}</span><span class="rg-tipo">${esc(r.gatilho.curto)}</span>${r.ativa ? '' : '<span class="rg-off">desativada</span>'}</div>
    <dl class="rg-dl">
      <dt>Quando</dt><dd>${esc(r.gatilho.frase || '—')}</dd>
      <dt>Onde</dt><dd>${esc(onde || '—')}</dd>
      <dt>Faz</dt><dd>${faz.length ? `<ul class="rg-faz">${faz.join('')}</ul>` : 'nada informado'}</dd>
      ${conds ? `<dt>Só se</dt><dd class="rg-conds">${conds}</dd>` : ''}
    </dl>${detalhe}</article>`;
}
function renderAuto(M) {
  if (!M.R) { $('#cardAuto').hidden = true; return; }
  $('#cardAuto').hidden = false;
  const R = M.R.regras;
  const nota = [`${fmtN(R.length)} regra(s) ativa(s) em Automatizar Tramitação Processual, separadas pela etapa do localizador de origem e pelo grupo da unidade.`];
  if (M.R.desativadas) nota.push(`${fmtN(M.R.desativadas)} regra(s) desativada(s) não aparecem.`);
  if (M.R.marcaIncerta) nota.push('Atenção: todas as regras vieram com a marca “DESATIVADA”, o que indica texto escondido na página; por isso todas são exibidas. Recarregue a extensão e colete de novo para separar as ativas.');
  $('#notaAuto').textContent = nota.join(' ');
  const SEM = '__sem_grupo__';
  const porFase = R.filter((r) => !st.grupoAuto || (r.grupo || SEM) === st.grupoAuto);
  const cont = new Map(); for (const r of porFase) cont.set(r.fase, (cont.get(r.fase) || 0) + 1);
  if (st.faseAuto && !cont.get(st.faseAuto)) st.faseAuto = '';
  $('#chipsAuto').innerHTML = `<button type="button" class="chip ${!st.faseAuto ? 'on' : ''}" data-fa="">Todas as etapas <b>${porFase.length}</b></button>` +
    FASES.filter((f) => cont.get(f.id)).map((f) => `<button type="button" class="chip ${st.faseAuto === f.id ? 'on' : ''}" data-fa="${f.id}">${esc(f.nome)} <b>${cont.get(f.id)}</b></button>`).join('');
  const grupos = new Map(); for (const r of R) grupos.set(r.grupo, (grupos.get(r.grupo) || 0) + 1);
  const ordGrupo = (g) => { const m = g.match(/fluxo\s*(\d+)/i); return m ? String(+m[1]).padStart(3, '0') : g ? 'z' + norm(g) : 'zzz'; };
  $('#selGrupoAuto').innerHTML = `<option value="">Todos os grupos (${R.length})</option>` + [...grupos.entries()].sort((a, b) => ordGrupo(a[0]).localeCompare(ordGrupo(b[0])))
    .map(([g, n]) => `<option value="${esc(g || SEM)}" ${st.grupoAuto === (g || SEM) ? 'selected' : ''}>${esc(g || 'Sem grupo')} (${n})</option>`).join('');
  const q = norm(st.busca);
  const lista = porFase.filter((r) => (!st.faseAuto || r.fase === st.faseAuto) && (!q || r.busca.includes(q)));
  const html = [];
  for (const f of FASES) {
    const lf = lista.filter((r) => r.fase === f.id);
    if (!lf.length) continue;
    const gs = new Map(); for (const r of lf) { if (!gs.has(r.grupo)) gs.set(r.grupo, []); gs.get(r.grupo).push(r); }
    html.push(`<details class="rg-fase" ${st.faseAuto || lista.length <= 40 ? 'open' : ''}><summary><h3>${esc(f.nome)} <span>${lf.length}</span></h3></summary>${
      [...gs.entries()].sort((a, b) => ordGrupo(a[0]).localeCompare(ordGrupo(b[0]))).map(([g, l]) => `<div class="rg-grupo"><h4>${esc(g || 'Sem grupo')} <span>${l.length}</span></h4><div class="rg-lista">${
        l.sort((a, b) => (+a.num || 0) - (+b.num || 0)).map(cartaoRegra).join('')}</div></div>`).join('')}</details>`);
  }
  $('#regras').innerHTML = html.join('') || '<p class="vazio">Nenhuma regra com esse filtro.</p>';
}
function contarTipos(L) {
  const o = { orgao: { n: 0, q: 0 }, sistema: { n: 0, q: 0 } };
  for (const [n, q] of L.itens) { const t = o[L.tipos.get(n) || 'orgao']; t.n++; t.q += q; }
  return o;
}
function barras(el, itens) {
  const max = Math.max(1, ...itens.map((x) => x[1]));
  el.innerHTML = itens.map(([n, q]) => `<div class="bar"><span class="n" title="${esc(n)}">${esc(n)}</span><span class="t"><i style="width:${q / max * 100}%"></i></span><span class="q">${fmtN(q)}</span></div>`).join('');
}

/* ---------- Idade do acervo, duração até a baixa, pauta e outras telas do menu ---------- */
const media = (arr) => arr.length ? Math.round(arr.reduce((a, x) => a + x, 0) / arr.length) : null;
const emAnos = (d) => d == null ? '' : ` (${(d / 365.25).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} anos)`;
const FAIXAS_IDADE = [[365, 'Até 1 ano'], [730, '1 a 2 anos'], [1095, '2 a 3 anos'], [1825, '3 a 5 anos'], [Infinity, 'Mais de 5 anos']];

function temposAcervo(c) {
  // Ativos: data de autuação de cada processo distinto da coleta detalhada (sem baixados)
  const porP = new Map();
  for (const x of processosDetalhados(c)) {
    if (!x.p || /baix|arquiv|elimin/i.test(x.sit) || porP.has(x.p)) continue;
    const d = paraData(x.aut); if (d) porP.set(x.p, { p: x.p, d, classe: x.classe, loc: x.loc });
  }
  const ativos = [...porP.values()].map((x) => ({ ...x, idade: Math.round((HOJE - x.d) / 864e5) })).sort((a, b) => b.idade - a.idade);
  const idades = ativos.map((x) => x.idade);
  let ant = 0;
  const faixas = FAIXAS_IDADE.map(([lim, nome]) => { const n = idades.filter((d) => d > ant && d <= lim || (ant === 0 && d === 0)).length; ant = lim; return [nome, n]; });
  // Baixados (Relatório Geral): autuação até a baixa (ou até o último evento, se a tela não trouxer a data da baixa)
  const rg = c.relGeral || null, b = rg && rg.baixados;
  let dur = null;
  if (b && b.cab && b.linhas && b.linhas.length) {
    const iAut = b.cab.findIndex((h) => /autua/i.test(h));
    const iBx = b.cab.findIndex((h) => /baixa|arquiv/i.test(h) && !/situa/i.test(h) && proporcao(b.linhas, b.cab.indexOf(h), RX_DATA) >= 0.5);
    const iEv = b.cab.findIndex((h) => /evento/i.test(h));
    const iFim = iBx >= 0 ? iBx : iEv;
    if (iAut >= 0 && iFim >= 0) {
      const umAno = new Date(HOJE.getTime() - 365 * 864e5);
      const itens = b.linhas.map((r) => ({ a: paraData(r[iAut]), f: paraData(r[iFim]) })).filter((x) => x.a && x.f && x.f >= x.a)
        .map((x) => ({ dias: Math.round((x.f - x.a) / 864e5), f: x.f }));
      const ult = itens.filter((x) => x.f >= umAno).map((x) => x.dias), todos = itens.map((x) => x.dias);
      dur = { base: iBx >= 0 ? `coluna “${b.cab[iBx]}”` : `data do último evento (coluna “${b.cab[iEv]}”)`, porEvento: iBx < 0,
        total: b.registros, lidos: b.linhas.length, validos: itens.length, completo: !b.registros || b.linhas.length >= b.registros,
        ult12: { n: ult.length, media: media(ult), mediana: quantil(ult, 0.5) }, geral: { n: todos.length, media: media(todos), mediana: quantil(todos, 0.5) } };
    } else dur = { erro: `a lista de baixados não trouxe ${iAut < 0 ? 'a data de autuação' : ''}${iAut < 0 && iFim < 0 ? ' nem ' : ''}${iFim < 0 ? 'a data da baixa ou do último evento' : ''}`, cab: b.cab };
  } else if (b) dur = { erro: b.registros === 0 ? 'nenhum processo baixado na consulta' : 'a consulta de baixados não retornou lista legível', cab: b.cab || [] };
  return { ativos, idades, mediaIdade: media(idades), medianaIdade: quantil(idades, 0.5), maisAntigo: ativos[0] || null, faixas, dur, rg };
}

// v0.46: situação da audiência na pauta (coluna “Situação” do Relatório de Audiências)
function sitAud(s) {
  const n = norm(s);
  if (!n) return 'designada';
  if (/nao realizad|nao houve|cancelad|desmarcad|exclu|sem efeito|retirad/.test(n)) return 'cancelada';
  if (/redesignad|remarcad|adiad|prorrogad|transferid/.test(n)) return 'redesignada';
  if (/realizad|conclu|encerrad|finalizad/.test(n)) return 'realizada';
  if (/designad|agendad|marcad|pendente|aguard|a realizar|confirmad|abert|prevista/.test(n)) return 'designada';
  return 'outra';
}
const NOMES_SIT_AUD = { designada: 'Designada / a realizar', realizada: 'Realizada', cancelada: 'Cancelada / não realizada', redesignada: 'Redesignada / adiada', outra: 'Outra situação' };
const chaveAud = (x) => `${x.p || Math.random()}|${x.data ? x.data.getTime() : ''}|${tipoAudTexto(x.tipo) || ''}`;

// Pauta de audiências. v0.46: dado primário = Relatório de Audiências do menu Audiência, lido em janelas de 90 dias
// (futuras até a última designada e últimos 12 meses). Sem ele, as outras telas de audiência, sem somar a mesma audiência duas vezes.
function pautaAudiencias(c) {
  const R = c.pautaRel && c.pautaRel.ok && c.pautaRel.linhas && c.pautaRel.linhas.length ? c.pautaRel : null;
  let ps;
  if (R) ps = [{ acao: R.acao, texto: R.tela, cab: R.cab, linhas: R.linhas, registros: R.linhas.length, periodo: R.periodoFuturas, ok: true, primaria: true }];
  else {
    const cap = Object.values(st.cap || {}).filter((x) => /^audiencia_/.test(x.acao)).map((x) => ({ acao: x.acao, texto: `${x.tela} (tela aberta por você em ${new Date(x.em).toLocaleString('pt-BR')})`, cab: x.cab, linhas: x.linhas, registros: x.registros, legenda: x.legenda, capturada: true }));
    const auto = (c.audiencias || (c.menu && c.menu.pautas) || []).filter((p) => !p.omitida && !cap.some((x) => x.acao === p.acao && x.linhas.length));
    ps = [...cap, ...auto].map((p) => ({ ...p, ok: !p.erro }));
  }
  const telas = [];
  for (const p of ps) {
    if (!p.ok || !p.linhas || !p.linhas.length) { telas.push({ ...p, itens: [] }); continue; }
    const cab = p.cab || [];
    const iP = cab.findIndex((_, j) => proporcao(p.linhas, j, RX_CNJ) >= 0.5);
    let iD = cab.findIndex((h, j) => /data|hora|dia/i.test(h) && proporcao(p.linhas, j, RX_DATA) >= 0.5);
    if (iD < 0) iD = cab.findIndex((_, j) => j !== iP && proporcao(p.linhas, j, RX_DATA) >= 0.6);
    const iT = cab.findIndex((h) => /tipo|natureza|modalidade/i.test(h));
    const iS = cab.findIndex((h) => /situa|status/i.test(h));
    const iC = cab.findIndex((h) => /concilia|leig/i.test(h));
    const iM = cab.findIndex((h, j) => j !== iC && /magistrad|presid|ju[ií]z/i.test(h));
    const iSa = cab.findIndex((h) => /sala|local/i.test(h));
    const itens = p.linhas.map((r) => ({ p: iP >= 0 ? ((r[iP] || '').match(RX_CNJ) || [''])[0] : '', data: iD >= 0 ? (dataHora(r[iD]) || paraData(r[iD])) : null,
      tipo: iT >= 0 ? corta(r[iT], 50) : '', sit: iS >= 0 ? corta(r[iS], 40) : '', sitId: sitAud(iS >= 0 ? r[iS] : ''),
      conc: iC >= 0 ? limparNome(r[iC] || '') : '', mag: iM >= 0 ? limparNome(r[iM] || '') : '', sala: iSa >= 0 ? corta(r[iSa], 60) : '' }));
    telas.push({ ...p, itens, colData: iD >= 0 ? cab[iD] : null, colTipo: iT >= 0 ? cab[iT] : null, colSit: iS >= 0 ? cab[iS] : null, colConc: iC >= 0 ? cab[iC] : null, colMag: iM >= 0 ? cab[iM] : null });
  }
  // a mesma audiência (processo + data/hora + tipo) lida em mais de uma tela conta uma vez
  const unicas = new Map(); let repetidas = 0;
  for (const t of telas) for (const x of t.itens) { const k = chaveAud(x); if (unicas.has(k)) repetidas++; else unicas.set(k, x); }
  const todas = [...unicas.values()];
  const vale = (x) => x.sitId === 'designada' || x.sitId === 'outra';
  const itens = todas.filter((x) => (!x.data || x.data >= HOJE) && vale(x));                 // pauta futura (designadas)
  const futurasCanceladas = todas.filter((x) => x.data && x.data >= HOJE && !vale(x));
  const passadas = todas.filter((x) => x.data && x.data < HOJE);
  const procs = new Set(itens.map((x) => x.p).filter(Boolean));
  // Conferência com os localizadores
  const locs = st.locsDoProc || new Map();
  const semLocAud = [...procs].filter((p) => locs.has(p) && !locs.get(p).some((l) => faseDe(l) === 'audiencia'));
  const foraColeta = [...procs].filter((p) => !locs.has(p));
  const aguardaSemPauta = R ? [...locs.entries()].filter(([p, ls]) => ls.some((l) => esperadoAud(l) === 'aguarda') && !procs.has(p)).map(([p]) => p) : [];
  // Processos com “Data Audiência Próxima” dentro do período pesquisado que não aparecem na pauta
  const fimPauta = R && R.periodoFuturas ? (paraData(R.periodoFuturas[1]) || new Date(HOJE.getTime() + 90 * 864e5)) : new Date(HOJE.getTime() + 90 * 864e5);
  const comDataLoc = new Set(processosDetalhados(c).filter((x) => x.dataAud && x.dataAud >= HOJE && x.dataAud <= fimPauta).map((x) => x.p));
  const naoNaPauta = procs.size ? [...comDataLoc].filter((p) => !procs.has(p)) : [];
  // data da coluna “Data Audiência Próxima” × próxima audiência do processo na pauta
  const proxPauta = new Map(); for (const x of itens) if (x.p && x.data && (!proxPauta.has(x.p) || x.data < proxPauta.get(x.p))) proxPauta.set(x.p, x.data);
  let dataIgual = 0; const dataDif = [];
  for (const x of processosDetalhados(c)) { if (!x.p || !x.dataAud || x.dataAud < HOJE || !proxPauta.has(x.p)) continue; if (Math.abs(proxPauta.get(x.p) - x.dataAud) < 864e5) dataIgual++; else dataDif.push(x.p); }
  return { telas, itens, todas, passadas, futurasCanceladas, repetidas, procs, semLocAud, foraColeta, aguardaSemPauta, comDataLoc, naoNaPauta, dataIgual, dataDif: [...new Set(dataDif)],
    fimPauta, R, primaria: !!R, tentou: ps.length > 0 || !!(c.pautaRel) };
}

function renderTempos(M) {
  const T = M.T, card = $('#cardTempo');
  if (!T.ativos.length && !T.dur && !T.rg && !(T.durEv && T.durEv.amostra)) { card.hidden = true; return; }
  card.hidden = false;
  const tiles = [];
  if (T.maisAntigo) tiles.push(['Processo ativo mais antigo', `${fmtN(T.maisAntigo.idade)} dias`, `${T.maisAntigo.p} · autuado em ${T.maisAntigo.d.toLocaleDateString('pt-BR')}${emAnos(T.maisAntigo.idade)}`]);
  if (T.mediaIdade != null) tiles.push(['Idade média dos ativos', `${fmtN(T.mediaIdade)} dias`, `mediana ${fmtN(T.medianaIdade)} dias · ${fmtN(T.ativos.length)} processos com data de autuação`]);
  const D = T.dur;
  if (D && !D.erro) {
    tiles.push(['Duração média até a baixa (12 meses)', D.ult12.n ? `${fmtN(D.ult12.media)} dias` : '—', D.ult12.n ? `mediana ${fmtN(D.ult12.mediana)} dias · ${fmtN(D.ult12.n)} processos baixados nos últimos 12 meses${emAnos(D.ult12.media)}` : 'nenhum baixado nos últimos 12 meses entre os lidos']);
    tiles.push(['Duração média até a baixa (todos os lidos)', `${fmtN(D.geral.media)} dias`, `mediana ${fmtN(D.geral.mediana)} dias · ${fmtN(D.geral.n)} processos`]);
  }
  const E = T.durEv;
  if (E && E.baixas12) tiles.unshift(['Baixas nos últimos 12 meses', fmtN(E.baixas12.processos), `processos com evento de baixa definitiva de ${E.baixas12.periodo ? `${E.baixas12.periodo[0]} a ${E.baixas12.periodo[1]}` : 'últimos 12 meses'} · Relatório da Movimentação`]);   // v0.97
  if (E && E.geral.n) tiles.unshift(['Duração até a baixa, pelos eventos', E.ult12.n ? `${fmtN(E.ult12.media)} dias` : `${fmtN(E.geral.media)} dias`,
    `${E.ult12.n ? `baixados nos últimos 12 meses (${fmtN(E.ult12.n)}) · mediana ${fmtN(E.ult12.mediana)} dias` : `todos os lidos (${fmtN(E.geral.n)}) · mediana ${fmtN(E.geral.mediana)} dias`}${emAnos(E.ult12.n ? E.ult12.media : E.geral.media)}`]);
  const rg = T.rg && T.rg.ativos ? T.rg.ativos.registros : null;
  if (rg != null) tiles.push(['Relatório Geral (consulta padrão)', fmtN(rg), M.A.det != null ? (rg === M.A.det ? 'igual ao número de ativos do painel' : `painel: ${fmtN(M.A.det)} · diferença de ${fmtN(Math.abs(rg - M.A.det))}`) : 'processos do órgão']);
  $('#tempoTiles').innerHTML = tiles.map(([l, v, s]) => `<div class="lg-et"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`).join('');
  const notas = [];
  if (E && E.baixas12) notas.push(`Baixas e duração até a baixa: todos os processos com evento de baixa definitiva no período (Relatório da Movimentação por Dia/Período, eventos ${E.baixas12.tipos.join('; ') || '—'}; ${fmtN(E.baixas12.processos)} processo(s)). Por mês (data da baixa): ${Object.entries(E.baixas12.porMes).sort().map(([m, q]) => `${m.slice(5)}/${m.slice(0, 4)}: ${fmtN(q)}`).join(' · ') || '—'}. Duração = data de autuação (capa do processo) até a data do evento de baixa; capa lida de ${fmtN(E.lidos)} de ${fmtN(E.amostra)}${E.semCapa ? ` (${fmtN(E.semCapa)} ainda sem leitura da capa; entram na próxima leitura de eventos)` : ''}.`);
  else if (E && E.amostra) notas.push(`Duração pelos eventos: processos que passaram pelos localizadores de baixa/arquivamento nos últimos 12 meses (Histórico de Processos por Localizador, ${fmtN(E.amostra)} processos; eventos lidos de ${fmtN(E.lidos)}${E.semBaixa ? `, ${fmtN(E.semBaixa)} sem evento de baixa` : ''}). Duração = data de autuação (capa) ou primeiro evento até o evento de baixa/arquivamento.`);
  if (D && D.erro && !(E && E.geral.n)) notas.push(`Relatório Geral: lista de baixados não lida (${D.erro}).`);
  if (D && !D.erro) notas.push(`Duração = data de autuação até a ${D.porEvento ? 'data do último evento (a tela não trouxe a data da baixa; o último evento de um processo baixado costuma ser a própria baixa, mas pode ser posterior)' : 'data da baixa'}. Fonte: Relatório Geral, situações de baixa/arquivamento.` +
    (D.completo ? '' : ` Foram lidos ${fmtN(D.lidos)} de ${fmtN(D.total)} baixados (limite por coleta); o resultado vale para essa amostra, na ordem em que o eproc lista.`));
  if (T.ativos.length) notas.push('Idade dos ativos = hoje menos a data de autuação (coleta detalhada).');
  $('#tempoNota').textContent = notas.join(' ');
  barras($('#tempoFaixas'), T.ativos.length ? T.faixas : []);
  if (!T.ativos.length) $('#tempoFaixas').innerHTML = '<p class="vazio">Requer a coleta detalhada com a coluna “Data de Autuação”.</p>';
  const top = T.ativos.slice(0, 15);
  $('#tabMaisAntigos').innerHTML = top.length ? `<thead><tr><th>Processo</th><th>Classe</th><th>Localizador</th><th>Autuação</th><th class="r">Dias</th></tr></thead><tbody>${top.map((x) =>
    `<tr><td class="mono">${esc(x.p)}</td><td>${esc(corta(x.classe, 50))}</td><td>${esc(nomeLoc(x.loc))}</td><td>${x.d.toLocaleDateString('pt-BR')}</td><td class="r"><b>${fmtN(x.idade)}</b></td></tr>`).join('')}</tbody>` : '';
}

function renderPauta(M) {
  const P = M.P, card = $('#cardPauta');
  if (!P.tentou) { card.hidden = true; return; }
  card.hidden = false;
  const R = P.R;
  const notaFonte = R
    ? `Fonte: ${R.tela} (menu Audiência do eproc), pesquisado automaticamente em janelas de 90 dias — audiências futuras pesquisadas de ${R.periodoFuturas ? R.periodoFuturas.join(' a ') : '—'} (até a primeira janela sem audiência)${R.completaFuturas ? '' : ' (leitura das futuras incompleta)'}` +
      `${R.periodoPassadas ? `; últimos 12 meses de ${R.periodoPassadas.join(' a ')}${R.completaPassadas ? '' : ' (incompleto)'}` : ''}. Cada audiência conta uma vez (processo + data/hora + tipo).`
    : 'Fonte: telas de audiência do eproc (o Relatório de Audiências não pôde ser pesquisado em janelas; período de hoje até 90 dias). ' + P.telas.map((t) => `${t.texto}: ${t.ok ? (t.itens.length ? `${fmtN(t.itens.length)} linha(s)` : 'nenhuma linha lida') : `não consultada (${t.motivo || t.erro || 'erro'})`}`).join(' · ') +
      (P.repetidas ? ` · ${fmtN(P.repetidas)} audiência(s) repetida(s) entre as telas contadas uma vez.` : '') + (st.coleta && st.coleta.pautaRel && st.coleta.pautaRel.motivo ? ` Relatório de Audiências: ${st.coleta.pautaRel.motivo}.` : '');
  $('#pautaNota').textContent = notaFonte;
  const it = P.itens;
  if (!it.length && !P.passadas.length) { $('#pautaCorpo').innerHTML = '<p class="vazio">Nenhuma audiência lida nas telas do menu Audiência. Se persistir, comunique a equipe responsável pela extensão.</p>'; return; }
  const em30 = new Date(HOJE.getTime() + 30 * 864e5);
  const comData = it.filter((x) => x.data);
  const ult = comData.length ? comData.reduce((a, x) => (x.data > a ? x.data : a), comData[0].data) : null;
  const pas = P.passadas, real = pas.filter((x) => x.sitId === 'realizada'), canc = pas.filter((x) => x.sitId === 'cancelada'), redes = pas.filter((x) => x.sitId === 'redesignada');
  const tiles = [[R ? 'Audiências futuras (designadas)' : 'Na pauta (90 dias)', fmtN(it.length), `${fmtN(P.procs.size)} processos distintos${ult ? ` · última em ${ult.toLocaleDateString('pt-BR')}` : ''}`],
    ['Próximos 30 dias', fmtN(comData.filter((x) => x.data <= em30).length), comData.length ? `próxima em ${comData.map((x) => x.data).filter((d) => d >= HOJE).sort((a, b) => a - b)[0]?.toLocaleDateString('pt-BR') || '—'}` : 'sem coluna de data']];
  if (pas.length) tiles.push(['Realizadas nos últimos 12 meses', fmtN(real.length), `de ${fmtN(pas.length)} na pauta do período · canceladas/não realizadas ${fmtN(canc.length)} · redesignadas/adiadas ${fmtN(redes.length)}`]);
  if (R) tiles.push(['Aguardando audiência sem data na pauta', fmtN(P.aguardaSemPauta.length), 'em localizador de “aguardar audiência”, sem audiência futura no relatório']);
  tiles.push(['Na pauta sem localizador de audiência', fmtN(P.semLocAud.length), 'processos lidos nos localizadores, mas em nenhum da etapa “audiências”'],
    ['Com data próxima e fora da pauta', fmtN(P.naoNaPauta.length), 'pela coluna “Data Audiência Próxima” da coleta detalhada']);
  const conta = (xs, f) => { const m = new Map(); for (const x of xs) { const k = f(x) || '—'; m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const nomeTipoLinha = (x) => (tipoAudTexto(x.tipo) ? nomeTipoAud(tipoAudTexto(x.tipo)) : x.tipo) || 'Tipo não informado';
  const porTipo = conta(it, nomeTipoLinha);
  const porSem = new Map(); for (const x of comData) { const s2 = Math.floor((x.data - HOJE) / (7 * 864e5)); if (s2 < 0 || s2 > 12) continue; const ini = new Date(HOJE.getTime() + s2 * 7 * 864e5); const k = `Semana de ${ini.toLocaleDateString('pt-BR')}`; porSem.set(k, (porSem.get(k) || 0) + 1); }
  st.listas.pautaSemLoc = P.semLocAud; st.listas.pautaFora = P.naoNaPauta; st.listas.pautaAguarda = P.aguardaSemPauta; st.listas.pautaDataDif = P.dataDif;
  // por conciliador / juiz leigo: futuras e realizadas nos 12 meses
  const pessoas = new Map();
  for (const x of it) { const k = x.conc || '— (sem conciliador/juiz leigo na pauta)'; const v = pessoas.get(k) || { fut: 0, real: 0, canc: 0 }; v.fut++; pessoas.set(k, v); }
  for (const x of pas) { const k = x.conc || '— (sem conciliador/juiz leigo na pauta)'; const v = pessoas.get(k) || { fut: 0, real: 0, canc: 0 }; if (x.sitId === 'realizada') v.real++; else if (x.sitId === 'cancelada' || x.sitId === 'redesignada') v.canc++; pessoas.set(k, v); }
  const temConc = P.telas.some((t) => t.colConc);
  // por mês (últimos 12 meses): realizadas por tipo
  const meses = new Map(); for (const x of pas) { const k = `${x.data.getFullYear()}-${String(x.data.getMonth() + 1).padStart(2, '0')}`; const v = meses.get(k) || { conc: 0, aij: 0, cij: 0, outra: 0, canc: 0, total: 0 }; v.total++; if (x.sitId === 'realizada') v[tipoAudTexto(x.tipo) || 'outra']++; else if (x.sitId !== 'designada') v.canc++; meses.set(k, v); }
  const sitTodas = conta([...pas, ...it, ...P.futurasCanceladas], (x) => x.sit || NOMES_SIT_AUD[x.sitId]);
  $('#pautaCorpo').innerHTML = `<div class="lg-etapas">${tiles.map(([l, v, s2]) => `<div class="lg-et"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s2)}</div></div>`).join('')}</div>
    <div class="grid"><div><h3 class="sub">Futuras por tipo</h3><div class="bars" id="pautaTipo"></div></div><div><h3 class="sub">Futuras por semana</h3><div class="bars" id="pautaSem"></div></div></div>
    ${temConc ? `<h3 class="sub">Por conciliador(a) / juiz(a) leigo(a) (coluna da pauta)</h3><div class="sx"><table><thead><tr><th>Conciliador(a) / juiz(a) leigo(a)</th><th class="r">Futuras</th>${pas.length ? '<th class="r">Realizadas (12 meses)</th><th class="r">Canceladas/redesignadas (12 meses)</th>' : ''}</tr></thead><tbody>${
      [...pessoas.entries()].sort((a, b) => (b[1].fut + b[1].real) - (a[1].fut + a[1].real)).map(([n, v]) => `<tr><td>${esc(n)}</td><td class="r">${fmtN(v.fut)}</td>${pas.length ? `<td class="r">${fmtN(v.real)}</td><td class="r">${fmtN(v.canc)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : ''}
    ${meses.size ? `<h3 class="sub">Últimos 12 meses, por mês (data da audiência)</h3><div class="sx"><table><thead><tr><th>Mês</th><th class="r">Na pauta</th><th class="r">Realizadas: conciliação</th><th class="r">Instrução e julgamento</th><th class="r">Conc., instr. e julg.</th><th class="r">Tipo não identificado</th><th class="r">Canceladas/redesignadas</th></tr></thead><tbody>${
      [...meses.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([m, v]) => `<tr><td>${m.slice(5)}/${m.slice(0, 4)}</td><td class="r">${fmtN(v.total)}</td><td class="r">${fmtN(v.conc)}</td><td class="r">${fmtN(v.aij)}</td><td class="r">${fmtN(v.cij)}</td><td class="r">${fmtN(v.outra)}</td><td class="r">${fmtN(v.canc)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <details style="margin-top:10px"><summary>Situações encontradas na pauta (${fmtN(sitTodas.length)})</summary><div class="in"><p class="nota">Valores da coluna “Situação” e como o painel os classificou (designada, realizada, cancelada, redesignada). Se alguma estiver mal classificada, comunique a equipe responsável pela extensão.</p><div class="sx"><table><thead><tr><th>Situação na tela</th><th>Classificação</th><th class="r">Audiências</th></tr></thead><tbody>${sitTodas.map(([n, q]) => `<tr><td>${esc(n)}</td><td>${esc(NOMES_SIT_AUD[sitAud(n)])}</td><td class="r">${fmtN(q)}</td></tr>`).join('')}</tbody></table></div></div></details>
    <p style="margin-top:12px">${R ? `<button type="button" class="btn btn-s" data-copiar="pautaAguarda" ${P.aguardaSemPauta.length ? '' : 'disabled'}>Copiar números: aguardando audiência sem data na pauta</button> ` : ''}<button type="button" class="btn btn-s" data-copiar="pautaSemLoc" ${P.semLocAud.length ? '' : 'disabled'}>Copiar números: na pauta sem localizador de audiência</button>
    <button type="button" class="btn btn-s" data-copiar="pautaFora" ${P.naoNaPauta.length ? '' : 'disabled'}>Copiar números: data próxima fora da pauta</button>
    ${P.dataDif.length ? `<button type="button" class="btn btn-s" data-copiar="pautaDataDif">Copiar números: data da lista diferente da pauta (${fmtN(P.dataDif.length)})</button>` : ''}</p>`;
  barras($('#pautaTipo'), porTipo.slice(0, 12));
  barras($('#pautaSem'), [...porSem.entries()]);
}

/* ---------- Eventos dos processos, juízos/magistrados e agenda de audiências (v0.12) ---------- */
const dataHora = (s) => { const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/); return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : null; };
const TIPOS_AUD = [
  { id: 'conc', nome: 'Conciliação', cor: '#3b7dd8' },
  { id: 'aij', nome: 'Instrução e julgamento', cor: '#d9822b' },
  { id: 'cij', nome: 'Conciliação, instrução e julgamento', cor: '#7a5cc7' },
  { id: 'outra', nome: 'Tipo não identificado', cor: '#8a96a3' }
];
const nomeTipoAud = (id) => (TIPOS_AUD.find((t) => t.id === id) || TIPOS_AUD[3]).nome;
function tipoAudTexto(t) {
  const n = norm(t);
  if (/concilia\w*,? instru|concilia\w* e instru|instru\w* e concilia/.test(n)) return 'cij';
  if (/instru/.test(n)) return 'aij';
  if (/concilia/.test(n)) return 'conc';
  return null;
}
const evDe = (p) => (st.ev && st.ev[p]) || null;
// Último evento de audiência do processo: situação, tipo e data marcada (quando citada na descrição)
function audPorEventos(p) {
  const e = evDe(p); if (!e) return null;
  const aud = e.ev.filter((x) => /audi[eê]ncia/i.test(x[1]) && !/^\s*juntada/i.test(x[1]));
  if (!aud.length) return { sit: 'sem', tipo: null, lido: true };
  const [dt, desc] = aud[aud.length - 1];
  const n = norm(desc);
  const sit = /cancelad|nao realizad|adiad|retirad|sem efeito/.test(n) ? 'cancelada' : /realizad/.test(n) ? 'realizada' : /designad|redesignad|remarcad|agendad|pautad/.test(n) ? 'designada' : 'outra';
  const marcada = (desc.match(/\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/) || [])[0];
  const tipoDesig = [...aud].reverse().map((x) => /designad|redesignad|remarcad|agendad/.test(norm(x[1])) ? tipoAudTexto(x[1]) : null).find(Boolean) || tipoAudTexto(desc);
  return { sit, tipo: tipoDesig, marcada: marcada ? dataHora(marcada) : null, data: dataHora(dt), desc, lido: true };
}
// O que se espera do localizador de audiência: "designada" (aguarda audiência) ou "sem designação" (pautar)
// v0.93: também “Audiência de … - Aguarda Realização” (aguardar) e “Audiência de … - Agendar” (pautar)
const esperadoAud = (loc) => { const n = norm(loc); return (/pautar/.test(n) || (/audi/.test(n) && /\bagendar\b/.test(n))) ? 'pautar' : (/ag\.? (prazos )?audi|aguard\w* audi|cumprir audi/.test(n) || (/audi/.test(n) && /aguard\w* (a )?realizacao/.test(n))) ? 'aguarda' : 'outro'; };

// v0.93: situação da audiência do processo pelo Relatório de Audiências (pauta completa: futuras e últimos 12 meses).
// Audiência futura designada → designada; senão, a mais recente: realizada, cancelada/redesignada (→ cancelada) ou designada já vencida.
function audPelaPauta(lista) {
  if (!lista || !lista.length) return { sit: 'sem' };
  const fut = lista.filter((x) => (x.sitId === 'designada' || x.sitId === 'outra') && (!x.data || x.data >= HOJE));
  if (fut.length) return { sit: 'designada', marcada: fut.map((x) => x.data).filter(Boolean).sort((a, b) => a - b)[0] || null };
  const ult = lista.filter((x) => x.data).sort((a, b) => b.data - a.data)[0] || lista[0];
  const sit = ult.sitId === 'realizada' ? 'realizada' : (ult.sitId === 'cancelada' || ult.sitId === 'redesignada') ? 'cancelada' : 'designada';
  return { sit, marcada: ult.data || null };
}
function conferenciaAudiencias(M) {
  const linhas = [];
  const pelaPauta = !!(M.pautaRel && M.pautaRel.ok && M.pautaRel.completaFuturas && M.pautaRel.completaPassadas && M.P && M.P.R);
  const porProc = new Map();
  if (pelaPauta) for (const x of M.P.todas || []) if (x.p) { if (!porProc.has(x.p)) porProc.set(x.p, []); porProc.get(x.p).push(x); }
  for (const l of M.audLocs) {
    const esp = esperadoAud(l.nome);
    const r = { nome: l.nome, esp, qtd: l.qtd, lidos: 0, designada: 0, realizada: 0, cancelada: 0, sem: 0, divergentes: [] };
    for (const p of l.procs) {
      const a = pelaPauta ? audPelaPauta(porProc.get(p.p)) : audPorEventos(p.p); if (!a) continue;
      r.lidos++; r[a.sit === 'outra' ? 'sem' : a.sit]++;
      const fut = a.sit === 'designada' && (!a.marcada || a.marcada >= HOJE);
      if ((esp === 'aguarda' && !fut) || (esp === 'pautar' && fut)) r.divergentes.push(p.p);
    }
    linhas.push(r);
  }
  linhas.fonte = pelaPauta ? 'pauta' : 'eventos';
  if (pelaPauta) linhas.periodo = [M.pautaRel.periodoPassadas && M.pautaRel.periodoPassadas[0], M.pautaRel.periodoFuturas && M.pautaRel.periodoFuturas[1]];
  return linhas;
}

// Conclusões: evento de conclusão, ato posterior e indicação de juízo/magistrado
function conclusaoPorEventos(p) {
  const e = evDe(p); if (!e) return null;
  const ev = e.ev;
  let i = -1; for (let k = ev.length - 1; k >= 0; k--) if (/conclus/i.test(ev[k][1])) { i = k; break; }
  const indic = i >= 0 ? (ev[i][1].match(/\(([^)]{3,80})\)/) || ev[i][1].match(/conclusos? para [^-–]+[-–]\s*(.{3,80})$/i) || [])[1] || '' : '';
  let r = -1; for (let k = ev.length - 1; k >= 0; k--) if (RX_REDIST.test(norm(ev[k][1]))) { r = k; break; }
  const herdada = r >= 0 && r > i;   // v0.56: a última conclusão é anterior à redistribuição
  const posterior = i >= 0 ? ev.slice(i + 1).find((x) => /proferid|despacho|decis[aã]o|senten|julgad|homolog|extint/i.test(x[1]) && !/conclus|intima|juntada|expedid|publicad/i.test(x[1])) : null;
  return { tem: i >= 0, herdada, data: i >= 0 ? dataHora(ev[i][0]) : null, desc: i >= 0 ? ev[i][1] : '', indic: indic.trim(), posterior: posterior ? posterior[1] : null,
    juizo: juizoCapa(e.juizo), magistrado: herdada ? '' : (i >= 0 && ev[i][3] ? limparNome(ev[i][3]) : '') || limparNome(valorCapa(e.magistrado)) };   // v0.55: magistrado do evento de conclusão, senão o da capa
}
function conferenciaConclusoes(M) {
  const procs = new Map(); for (const p of porTipoAto(M.concLocs).flatMap((t) => t.procs)) if (!procs.has(p.p)) procs.set(p.p, p);
  const out = { lidos: 0, semEvento: [], posterior: [], herdada: [], grupos: new Map() };
  for (const p of procs.values()) {
    const c = conclusaoPorEventos(p.p);
    const juizo = (p.juizo || (c && c.juizo) || 'Juízo não informado').trim();
    const mag = c && c.herdada ? '— (conclusão anterior à redistribuição; sem nova conclusão nesta Unidade)' : (c && (c.magistrado || c.indic)) || '';
    const k = juizo + '§' + mag;
    if (!out.grupos.has(k)) out.grupos.set(k, { juizo, mag, procs: [] });
    out.grupos.get(k).procs.push(p);
    if (!c) continue;
    out.lidos++;
    if (c.herdada) out.herdada.push(p.p);
    else if (!c.tem) out.semEvento.push(p.p);
    else if (c.posterior) out.posterior.push(p.p);
  }
  out.lista = [...out.grupos.values()].sort((a, b) => b.procs.length - a.procs.length);
  return out;
}
// Magistrados das telas "Associação de Magistrados" e "Regime de Colaboração", com a função (titular, substituto, auxiliar…)
function magistradosUnidade(c) {
  const out = [];
  for (const t of c.magistrados || []) {
    if (!t.linhas || !t.linhas.length) continue;
    const iN = t.cab.findIndex((h) => /magistrad|juiz|nome/i.test(h));
    const iF = t.cab.findIndex((h) => /tipo|fun[çc]|cargo|v[ií]nculo|atua|situa|perfil/i.test(h));
    for (const l of t.linhas) {
      const txt = l.join(' ');
      const papel = /auxil/i.test(txt) ? 'Auxiliar' : /substitut/i.test(txt) ? 'Substituto(a)' : /colabora|designad|coopera/i.test(txt) ? 'Colaboração/designação' : /titular/i.test(txt) ? 'Titular' : (iF >= 0 ? l[iF] : '');
      out.push({ tela: t.texto, nome: limparNome(iN >= 0 ? l[iN] : l.find((x) => x && x.length > 5) || ''), papel, linha: l });
    }
  }
  return out;
}

// Duração até a baixa pelos eventos: da autuação (capa) ou primeiro evento até o evento de baixa/arquivamento
function duracaoPorEventos(c) {
  // v0.97: fonte principal = todas as baixas dos últimos 12 meses no Relatório da Movimentação (evento de baixa definitiva, com a data);
  // sem ela, a amostra do Histórico de Processos por Localizador (um dia por mês nos localizadores de baixa)
  const gb = c.eventosMov && c.eventosMov.ok && c.eventosMov.grupos ? c.eventosMov.grupos.baixa : null;
  const lista = (x) => Array.isArray(x) ? x : Object.keys(x || {});
  const psMov = gb ? lista(gb.processos) : [], pelaMov = psMov.length > 0;
  const ps = pelaMov ? psMov : ((c.histBaixa && Array.isArray(c.histBaixa.processos)) ? c.histBaixa.processos : []);
  const umAno = new Date(HOJE.getTime() - 365 * 864e5);
  const itens = []; let lidos = 0, semBaixa = 0, semCapa = 0;
  for (const p of ps) {
    const e = evDe(p); if (!e) { semCapa++; continue; }
    lidos++;
    const bx = [...e.ev].reverse().find((x) => /baixa definitiva|arquivad|arquivamento|baixado|baixa -/i.test(x[1]) && !/desarquiv|remessa.*arquivo para/i.test(x[1]));
    const ini = dataHora(e.aut) || dataHora(e.ev[0] && e.ev[0][0]);
    const dMov = pelaMov && gb.datas && gb.datas[p] ? new Date(gb.datas[p] + 'T00:00') : null;
    const f = dMov || (bx ? dataHora(bx[0]) : null);
    if (!f || !ini) { semBaixa++; continue; }
    if (f >= ini) itens.push({ dias: Math.round((f - ini) / 864e5), f });
  }
  const ult = itens.filter((x) => x.f >= umAno).map((x) => x.dias), todos = itens.map((x) => x.dias);
  const porMes = {}; if (pelaMov) for (const d of Object.values(gb.datas || {})) { const k = d.slice(0, 7); porMes[k] = (porMes[k] || 0) + 1; }
  return { fonte: pelaMov ? 'movimentacao' : 'historico', amostra: ps.length, lidos, semCapa, semBaixa, ult12: { n: ult.length, media: media(ult), mediana: quantil(ult, 0.5) }, geral: { n: todos.length, media: media(todos), mediana: quantil(todos, 0.5) },
    baixas12: pelaMov ? { processos: psMov.length, eventos: gb.qtdEventos || 0, tipos: (gb.eventos || []).map((x) => `${x.desc} (${x.q})`), porMes, periodo: c.eventosMov.periodo } : null };
}

// Agenda: audiências futuras por processo (pauta das telas do eproc ou "Data Audiência Próxima" da coleta detalhada)
function agendaAudiencias(c, P) {
  const porP = new Map();
  const tipoLocs = (p) => { const ls = (st.locsDoProc && st.locsDoProc.get(p)) || []; for (const l of ls) { const t = tipoAudTexto(l); if (t) return t; } return null; };
  // v0.46: uma entrada por audiência (o mesmo processo pode ter conciliação e instrução marcadas)
  for (const x of P.itens) if (x.data && x.data >= HOJE) porP.set(chaveAud(x), { p: x.p, data: x.data, tipo: tipoAudTexto(x.tipo) || (x.p && (audPorEventos(x.p) || {}).tipo) || tipoLocs(x.p) || 'outra', fonte: 'pauta' });
  const fontePauta = porP.size > 0;
  if (!fontePauta) for (const x of processosDetalhados(c)) {
    if (!x.p || !x.dataAud || porP.has(x.p)) continue;
    const dt = dataHora(x.audTxt) || x.dataAud;
    if (dt < HOJE) continue;
    const a = audPorEventos(x.p);
    porP.set(x.p, { p: x.p, data: dt, tipo: (a && a.tipo) || tipoLocs(x.p) || 'outra', fonte: 'coleta' });
  }
  const itens = [...porP.values()].sort((a, b) => a.data - b.data);
  const dias = new Map(); for (const x of itens) { const k = x.data.toDateString(); dias.set(k, (dias.get(k) || 0) + 1); }
  const uteis = (a, b) => { let n = 0; for (let d = new Date(a); d <= b; d = new Date(d.getTime() + 864e5)) if (d.getDay() > 0 && d.getDay() < 6) n++; return n; };
  const ult = itens.length ? itens[itens.length - 1].data : null;
  const porDow = [0, 0, 0, 0, 0, 0, 0]; for (const x of itens) porDow[x.data.getDay()]++;
  const semanas = ult ? Math.max(1, Math.ceil((ult - HOJE) / (7 * 864e5))) : 1;
  // última audiência designada (a mais distante), no total e por tipo, e conferência com os eventos de designação lidos
  const ultPorTipo = TIPOS_AUD.map((t) => { const xs = itens.filter((x) => x.tipo === t.id); return { ...t, ult: xs.length ? xs[xs.length - 1].data : null }; }).filter((t) => t.ult);
  let ultEv = null; for (const p of Object.keys(st.ev || {})) { const a = audPorEventos(p); if (a && a.sit === 'designada' && a.marcada && a.marcada >= HOJE && (!ultEv || a.marcada > ultEv)) ultEv = a.marcada; }
  // v0.76: audiências passadas da pauta (Relatório de Audiências, últimos 12 meses), para a agenda seguir o período escolhido
  const passadas = (P.passadas || []).filter((x) => x.data).map((x) => ({ p: x.p, data: x.data, tipo: tipoAudTexto(x.tipo) || (x.p && (audPorEventos(x.p) || {}).tipo) || tipoLocs(x.p) || 'outra', fonte: 'pauta', sit: x.sitId, passada: true })).sort((a, b) => a.data - b.data);
  const iniPauta = (P.R && P.R.periodoPassadas && paraData(P.R.periodoPassadas[0])) || (passadas[0] && passadas[0].data) || null;
  return { itens, passadas, iniPauta, fontePauta, total: itens.length, diasCom: dias.size, mediaDiaCom: dias.size ? itens.length / dias.size : 0,
    mediaDiaUtil: ult ? itens.length / Math.max(1, uteis(HOJE, ult)) : 0, ult, ultPorTipo, ultEv, ultDias: ult ? Math.round((ult - HOJE) / 864e5) : null, porDow: porDow.map((n) => n / semanas),
    porTipo: TIPOS_AUD.map((t) => ({ ...t, n: itens.filter((x) => x.tipo === t.id).length })) };
}
// v0.47: Calendário de Audiências (menu Audiência) × agenda do Relatório de Audiências, por dia
function calendarioAgenda(c, AG) {
  const C = c.calendario; if (!C) return null;
  if (!C.ok) return { ok: false, motivo: C.motivo || 'não lido', diag: C.diag || null };
  const porDiaCal = new Map(); const mais = C.soContadorMais || 0;
  if (C.porDia) for (const [k, n] of Object.entries(C.porDia)) porDiaCal.set(k, n);
  else for (const e of C.eventos || []) { const m = String(e.s).match(/(\d{4})-(\d{2})-(\d{2})/); if (m) porDiaCal.set(m[0], (porDiaCal.get(m[0]) || 0) + 1); }
  const porDiaAg = new Map(); for (const x of AG.itens) { const k = isoDia(x.data); porDiaAg.set(k, (porDiaAg.get(k) || 0) + 1); }
  const hoje = isoDia(HOJE), lim = C.limite || isoDia(new Date(HOJE.getTime() + 180 * 864e5));
  const dias = [...new Set([...porDiaCal.keys(), ...porDiaAg.keys()])].filter((k) => k >= hoje && k <= lim).sort();
  const linhas = dias.map((k) => ({ dia: k, cal: porDiaCal.get(k) || 0, ag: porDiaAg.get(k) || 0 }));
  const soma = (f) => linhas.reduce((a, l) => a + l[f], 0);
  // v0.48: calendário aberto, mas sem nenhuma audiência lida — não exibe o zero na agenda nem na conferência cruzada
  if (!soma('cal')) return { ok: false, vazio: true, motivo: 'nenhuma audiência lida no calendário', diag: C.diag || null };
  return { ok: true, linhas, div: linhas.filter((l) => l.cal !== l.ag), totCal: soma('cal'), totAg: soma('ag'), porDiaCal, fonte: C.fonte, versao: C.versao, passos: C.passos, mais, lim, tela: C.tela, diag: C.diag || null };
}
const segunda = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const n1 = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

// Desenha a agenda semanal (dias × horários, por tipo) num canvas, para ver no painel e exportar como imagem
// v0.76: período da agenda — escolhido no card; sem escolha, o período selecionado na produtividade (se houver) ou toda a pauta lida
function periodoAgenda(AG) {
  const ult = AG.ult || HOJE, iniP = AG.iniPauta || HOJE;
  const pauta = { ini: isoDia(iniP < HOJE ? iniP : HOJE), fim: isoDia(ult > HOJE ? ult : HOJE), rot: 'Toda a pauta lida' };
  const per = st.agPeriodo || (st.prodPeriodo ? { ...st.prodPeriodo, rot: 'Período da produtividade' } : pauta);
  return { ini: deIso(per.ini), fim: deIso(per.fim, true), isoIni: per.ini, isoFim: per.fim, pauta, prod: st.prodPeriodo || null };
}
// todas as audiências do período: passadas (pauta) + futuras designadas; canceladas/redesignadas ficam fora da grade
function audienciasDoPeriodo(AG, per) {
  const dentro = (x) => x.data >= per.ini && x.data <= per.fim;
  const pas = (AG.passadas || []).filter(dentro);
  return { grade: [...pas.filter((x) => x.sit !== 'cancelada' && x.sit !== 'redesignada'), ...AG.itens.filter(dentro)].sort((a, b) => a.data - b.data),
    foraGrade: pas.filter((x) => x.sit === 'cancelada' || x.sit === 'redesignada') };
}
function desenharAgenda(cv, AG, offset, per) {
  per = per || periodoAgenda(AG);
  const ini = new Date(segunda(HOJE).getTime() + offset * 7 * 864e5), fimS = new Date(ini.getTime() + 7 * 864e5);
  const AP = audienciasDoPeriodo(AG, per), naSemana = (x) => x.data >= ini && x.data < fimS;
  const semana = AP.grade.filter(naSemana), foraSem = AP.foraGrade.filter(naSemana);
  const temSab = semana.some((x) => x.data.getDay() === 6);
  const nd = temSab ? 6 : 5;
  const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const horas = [...new Set(semana.map((x) => hhmm(x.data)))].sort();
  if (!horas.length) horas.push('—');
  const W = 1400, top = 150, rowH = 34, colH = 120, leftW = 90, legW = 300;
  const fyBase = Math.max(top + 40 + horas.length * rowH + 40, top + 310);   // v0.76: a legenda tem mais linhas; o rodapé não a sobrepõe
  const H = fyBase + 150;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#17202a'; g.font = '700 26px system-ui, Segoe UI, sans-serif';
  g.fillText('Agenda semanal de audiências', 30, 46);
  g.font = '15px system-ui, Segoe UI, sans-serif'; g.fillStyle = '#4a5560';
  g.fillText(`${nomeUnidade(st.coleta)} · semana de ${ini.toLocaleDateString('pt-BR')} a ${new Date(fimS.getTime() - 864e5).toLocaleDateString('pt-BR')} · período escolhido: ${per.ini.toLocaleDateString('pt-BR')} a ${per.fim.toLocaleDateString('pt-BR')}`, 30, 74);
  g.fillText(`Fonte: ${AG.fontePauta ? 'Relatório de Audiências do eproc (pauta)' : 'coluna “Data Audiência Próxima” da Lista de Processos por Localizador'}${AG.CAL && AG.CAL.ok ? '; conferência: Calendário de Audiências' : ''}; tipo pela coluna “Tipo”. Gerado em ${new Date().toLocaleString('pt-BR')}.`, 30, 98);
  const gridW = W - 60 - leftW - legW, colW = gridW / nd;
  const DIAS = ['Dom', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  g.font = '600 15px system-ui, Segoe UI, sans-serif';
  for (let i = 0; i < nd; i++) {
    const d = new Date(ini.getTime() + i * 864e5), x = 30 + leftW + i * colW;
    const tot = semana.filter((s) => s.data.toDateString() === d.toDateString()).length;
    g.fillStyle = '#eef2f6'; g.fillRect(x, top, colW - 4, 36);
    g.fillStyle = '#17202a'; g.fillText(`${DIAS[d.getDay()]} ${d.toLocaleDateString('pt-BR').slice(0, 5)}`, x + 8, top + 16);
    const nCal = AG.CAL && AG.CAL.ok && isoDia(d) >= isoDia(HOJE) ? (AG.CAL.porDiaCal.get(isoDia(d)) || 0) : null;   // o calendário só é lido de hoje em diante
    g.font = '13px system-ui, Segoe UI, sans-serif'; g.fillStyle = nCal != null && nCal !== tot ? '#b42318' : '#4a5560';
    g.fillText(`${tot} audiência(s)${nCal != null ? ` · calendário ${nCal}` : ''}`, x + 8, top + 31); g.font = '600 15px system-ui, Segoe UI, sans-serif';
  }
  const maxCel = Math.max(1, ...horas.flatMap((h) => Array.from({ length: nd }, (_, i) => { const d = new Date(ini.getTime() + i * 864e5); return semana.filter((s) => s.data.toDateString() === d.toDateString() && hhmm(s.data) === h).length; })));
  horas.forEach((h, r) => {
    const y = top + 40 + r * rowH;
    g.fillStyle = r % 2 ? '#fafbfc' : '#ffffff'; g.fillRect(30, y, leftW + gridW, rowH);
    g.fillStyle = '#17202a'; g.font = '600 14px system-ui, Segoe UI, sans-serif'; g.fillText(h, 36, y + 22);
    for (let i = 0; i < nd; i++) {
      const d = new Date(ini.getTime() + i * 864e5), x = 30 + leftW + i * colW;
      const cel = semana.filter((s) => s.data.toDateString() === d.toDateString() && hhmm(s.data) === h);
      if (!cel.length) continue;
      let xx = x + 4; const wTot = (colW - 60) * cel.length / maxCel;
      for (const t of TIPOS_AUD) { const n = cel.filter((s) => s.tipo === t.id).length; if (!n) continue; const w = wTot * n / cel.length; g.fillStyle = t.cor; g.fillRect(xx, y + 7, Math.max(3, w), rowH - 14); xx += w; }
      g.fillStyle = '#17202a'; g.font = '600 13px system-ui, Segoe UI, sans-serif'; g.fillText(String(cel.length), xx + 6, y + 22);
    }
  });
  // legenda e totais da semana por tipo
  const lx = W - legW - 10; let ly = top + 10;
  g.font = '700 16px system-ui, Segoe UI, sans-serif'; g.fillStyle = '#17202a'; g.fillText('Tipo de audiência (semana)', lx, ly); ly += 26;
  g.font = '14px system-ui, Segoe UI, sans-serif';
  for (const t of TIPOS_AUD) { const n = semana.filter((s) => s.tipo === t.id).length; g.fillStyle = t.cor; g.fillRect(lx, ly - 12, 16, 16); g.fillStyle = '#17202a'; g.fillText(`${t.nome}: ${n}`, lx + 24, ly + 1); ly += 24; }
  g.font = '700 15px system-ui, Segoe UI, sans-serif'; g.fillText(`Total na semana: ${semana.length}`, lx, ly + 8);
  const diasSem = new Set(semana.map((s) => s.data.toDateString())).size;
  g.font = '14px system-ui, Segoe UI, sans-serif';
  g.fillText(`Média por dia com audiência: ${diasSem ? n1(semana.length / diasSem) : '0'}`, lx, ly + 32);
  g.fillText(`Média por dia útil da semana: ${n1(semana.length / 5)}`, lx, ly + 54);
  // v0.76: semana com datas já passadas — situação lida na pauta
  const pasSem = semana.filter((x) => x.passada);
  if (pasSem.length || foraSem.length) {
    const nSit = (id) => pasSem.filter((x) => x.sit === id).length;
    g.fillText(`Já passadas na semana: ${pasSem.length}`, lx, ly + 80);
    g.fillText(`realizadas ${nSit('realizada')} · sem baixa ${nSit('designada')} · outra ${nSit('outra')}`, lx, ly + 102);
    g.fillText(`Fora da grade (cancel./redesig.): ${foraSem.length}`, lx, ly + 124);
  }
  // rodapé: médias de todo o período agendado
  const fy = fyBase;
  g.fillStyle = '#17202a'; g.font = '700 16px system-ui, Segoe UI, sans-serif';
  g.fillText(`Última audiência designada (a mais distante): ${AG.ult ? `${AG.ult.toLocaleDateString('pt-BR')} ${hhmm(AG.ult)}, daqui a ${AG.ultDias} dias` : '—'} · total agendado: ${AG.total} audiências`, 30, fy);
  g.font = '14px system-ui, Segoe UI, sans-serif'; g.fillStyle = '#4a5560';
  g.fillText(`Média diária: ${n1(AG.mediaDiaCom)} por dia com audiência · ${n1(AG.mediaDiaUtil)} por dia útil (seg. a sex.) de hoje até a última data.`, 30, fy + 26);
  g.fillText(`Média semanal por dia da semana: ${['Seg', 'Ter', 'Qua', 'Qui', 'Sex'].map((d, i) => `${d} ${n1(AG.porDow[i + 1])}`).join(' · ')}`, 30, fy + 50);
  g.fillText(`Por tipo: ${AG.porTipo.filter((t) => t.n).map((t) => `${t.nome} ${t.n}`).join(' · ') || '—'} · última por tipo: ${AG.ultPorTipo.map((t) => `${t.nome} ${t.ult.toLocaleDateString('pt-BR')}`).join(' · ')}`, 30, fy + 74);
  g.fillText('Sem números de processo nem nomes de partes. Dados lidos do eproc com a sessão do usuário (somente consulta).', 30, fy + 104);
  return { semana: semana.length, ini, AP };
}

function renderAgenda(M) {
  const AG = M.AG, card = $('#cardAgenda');
  if (!AG.total && !(AG.passadas || []).length) { card.hidden = true; return; }
  card.hidden = false;
  // v0.76: a agenda segue o período escolhido (passadas da pauta + futuras designadas); ◀ ▶ trocam a semana dentro do período
  const per = periodoAgenda(AG); st.agPer = per;
  $('#agIni').value = per.isoIni; $('#agFim').value = per.isoFim;
  const atalhos = [['Toda a pauta lida', per.pauta.ini, per.pauta.fim], ...(per.prod ? [['Período da produtividade', per.prod.ini, per.prod.fim]] : []), ['De hoje em diante', isoDia(HOJE), per.pauta.fim]];
  $('#agAtalhos').innerHTML = atalhos.map(([n, a, b]) => `<button type="button" class="chip ${a === per.isoIni && b === per.isoFim ? 'on' : ''}" data-ag-ini="${a}" data-ag-fim="${b}">${esc(n)}</button>`).join('');
  const sem = (d) => Math.round((segunda(d) - segunda(HOJE)) / (7 * 864e5));
  const a = sem(per.ini), b = Math.max(a, sem(per.fim));
  const AP = audienciasDoPeriodo(AG, per);
  // semana inicial: a primeira com audiência a partir da semana atual; se não houver, a última com audiência do período
  const comAud = [...new Set(AP.grade.map((x) => sem(x.data)))].filter((k) => k >= a && k <= b).sort((x, y) => x - y);
  const atual = comAud.find((k) => k >= 0) ?? (comAud.length ? comAud[comAud.length - 1] : a);
  if (st.semana == null || st.semana < a || st.semana > b || st.agChave !== per.isoIni + per.isoFim) st.semana = atual;
  st.agChave = per.isoIni + per.isoFim; st.semanaLim = [a, b];
  const r = desenharAgenda($('#cvAgenda'), AG, st.semana, per);
  $('#agAnt').disabled = st.semana <= a; $('#agProx').disabled = st.semana >= b;
  renderAgendaCal(AG, r.ini);
  const nPas = AP.grade.filter((x) => x.passada).length, nFut = AP.grade.length - nPas;
  $('#agendaNota').textContent = `Período ${per.ini.toLocaleDateString('pt-BR')} a ${per.fim.toLocaleDateString('pt-BR')}: ${fmtN(AP.grade.length)} audiência(s) na grade — ${fmtN(nPas)} já passada(s) (pauta do Relatório de Audiências, últimos 12 meses${AG.iniPauta ? ` desde ${AG.iniPauta.toLocaleDateString('pt-BR')}` : ''}) e ${fmtN(nFut)} futura(s) designada(s)` +
    `${AP.foraGrade.length ? `; ${fmtN(AP.foraGrade.length)} cancelada(s)/não realizada(s) ou redesignada(s) no período ficam fora da grade` : ''}. ` +
    `${AG.iniPauta && per.ini < AG.iniPauta ? `O período começa antes da pauta lida (${AG.iniPauta.toLocaleDateString('pt-BR')}): semanas anteriores aparecem vazias por falta de leitura, não por falta de audiência. ` : ''}` +
    `Total de futuras designadas (todas as datas): ${fmtN(AG.total)}; média de ${n1(AG.mediaDiaCom)} por dia com audiência e ${n1(AG.mediaDiaUtil)} por dia útil. Tipo: coluna “Tipo” da pauta; na falta, evento de designação ou nome do localizador. Use ◀ ▶ para trocar a semana.`;
  $('#agUltima').innerHTML = AG.ult ? `<div class="lg-et"><div class="l">Última audiência designada (a mais distante)</div><div class="v">${AG.ult.toLocaleDateString('pt-BR')}</div><div class="s">daqui a ${fmtN(AG.ultDias)} dias${AG.ultDias > 30 ? ` (cerca de ${n1(AG.ultDias / 30)} meses)` : ''} · ${AG.ultPorTipo.map((t) => `${esc(t.nome.toLowerCase())}: ${t.ult.toLocaleDateString('pt-BR')}`).join(' · ')}${AG.ultEv ? ` · pelos eventos lidos: ${AG.ultEv.toLocaleDateString('pt-BR')}` : ''}</div></div>` : '';
  $('#agSemana').textContent = `Semana de ${r.ini.toLocaleDateString('pt-BR')}`;
  $('#agTipos').innerHTML = TIPOS_AUD.map((t) => [t, AP.grade.filter((x) => x.tipo === t.id).length]).filter(([, n]) => n).map(([t, n]) => `<span class="chip"><i class="dot" style="background:${t.cor}"></i>${esc(t.nome)} <b>${fmtN(n)}</b></span>`).join('');
}

function renderAgendaCal(AG, iniSemana) {
  const C = AG.CAL, el = $('#agCal');
  if (!C || C.vazio) { el.innerHTML = ''; return; }
  if (!C.ok) { el.innerHTML = `<p class="nota">Calendário de Audiências: não lido (${esc(C.motivo)}). Se persistir, comunique a equipe responsável pela extensão.</p>`; return; }
  const fmt = (k) => k.split('-').reverse().join('/');
  const fimS = isoDia(new Date(iniSemana.getTime() + 6 * 864e5)), iniS = isoDia(iniSemana);
  const sem = C.linhas.filter((l) => l.dia >= iniS && l.dia <= fimS);
  st.listas.agCalDiv = [];
  el.innerHTML = `<h3 class="sub">Conferência com o Calendário de Audiências</h3>
    <p class="nota">Fonte da conferência: ${esc(C.tela || 'Calendário de Audiências')} (${esc(C.fonte || 'sem eventos lidos')}${C.versao ? `, ${esc(C.versao)}` : ''}; ${fmtN(C.passos)} vista(s) percorrida(s) até ${fmt(C.lim)}). Agenda: Relatório de Audiências, só audiências designadas.${C.mais ? ` ${fmtN(C.mais)} audiência(s) do calendário vieram só do contador “+ mais” (sem hora).` : ''}</p>
    <div class="lg-etapas"><div class="lg-et"><div class="l">Relatório de Audiências (até ${fmt(C.lim)})</div><div class="v">${fmtN(C.totAg)}</div><div class="s">audiências designadas</div></div>
      <div class="lg-et"><div class="l">Calendário de Audiências</div><div class="v">${fmtN(C.totCal)}</div><div class="s">mesmo período</div></div>
      <div class="lg-et"><div class="l">Dias com diferença</div><div class="v">${fmtN(C.div.length)}</div><div class="s">de ${fmtN(C.linhas.length)} dias com audiência em alguma das fontes</div></div></div>
    ${sem.length ? `<p class="nota">Semana exibida: ${sem.map((l) => `${fmt(l.dia).slice(0, 5)}: relatório ${l.ag} · calendário ${l.cal}`).join(' — ')}.</p>` : ''}
    ${C.div.length ? `<details><summary>Dias com diferença (${fmtN(C.div.length)})</summary><div class="in"><div class="sx"><table><thead><tr><th>Dia</th><th class="r">Relatório</th><th class="r">Calendário</th><th class="r">Diferença</th></tr></thead><tbody>${
      C.div.slice(0, 60).map((l) => `<tr><td>${fmt(l.dia)}</td><td class="r">${fmtN(l.ag)}</td><td class="r">${fmtN(l.cal)}</td><td class="r"><b>${l.cal - l.ag > 0 ? '+' : ''}${fmtN(l.cal - l.ag)}</b></td></tr>`).join('')}</tbody></table></div></div></details>` : '<p class="nota">O relatório e o calendário trazem o mesmo número de audiências em todos os dias.</p>'}`;
}

// v0.98: remessas a outra instância, redistribuições e baixas por mês (Relatório da Movimentação, 12 meses, data do evento)
function movimentacaoProcessos(c) {
  const E = c.eventosMov; if (!E || !E.ok || !E.grupos) return null;
  const lista = (x) => Array.isArray(x) ? x : Object.keys(x || {});
  const G = (k) => E.grupos[k] || null;
  const ativos = new Set(processosDetalhados(c).map((x) => x.p).filter(Boolean));
  const baixados = new Set(G('baixa') ? lista(G('baixa').processos) : []);
  const meses = new Map(), add = (mes, k) => { if (!meses.has(mes)) meses.set(mes, { remessa: 0, redRec: 0, redFora: 0, baixa: 0 }); meses.get(mes)[k]++; };
  const porGrupo = (k, campo) => { const g = G(k); if (!g) return null; const ps = lista(g.processos); for (const p of ps) { const d = g.datas && g.datas[p]; if (d) add(d.slice(0, 7), typeof campo === 'function' ? campo(p) : campo); }
    return { processos: ps.length, eventos: g.qtdEventos || 0, tipos: (g.eventos || []).map((x) => `${x.desc} (${x.q})`), listas: g.listas, ps }; };
  const rem = porGrupo('remessaInstancia', 'remessa');
  // redistribuição: está no acervo ativo da unidade → recebida; fora do acervo e não baixada aqui → fora do acervo atual
  const red = porGrupo('redistribuicao', (p) => ativos.has(p) || baixados.has(p) ? 'redRec' : 'redFora');
  const bx = porGrupo('baixa', 'baixa');
  const redRec = red ? red.ps.filter((p) => ativos.has(p) || baixados.has(p)) : [], redFora = red ? red.ps.filter((p) => !ativos.has(p) && !baixados.has(p)) : [];
  return { periodo: E.periodo, rem, red, bx, redRec, redFora, temAtivos: ativos.size > 0, meses: [...meses.entries()].sort((a, b) => a[0].localeCompare(b[0])) };
}
function renderMovProcessos(M) {
  const card = $('#cardMovProc'); if (!card) return;
  const X = M.MP;
  if (!X || (!X.rem && !X.red && !X.bx)) { card.hidden = true; return; }
  card.hidden = false;
  st.listas = st.listas || {};
  st.listas.mpRem = X.rem ? X.rem.ps : []; st.listas.mpRedRec = X.redRec; st.listas.mpRedFora = X.redFora; st.listas.mpBx = X.bx ? X.bx.ps : [];
  const bt = (k, n) => n ? ` <button type="button" class="btn btn-s btn-sec" data-copiar="${k}">copiar números</button>` : '';
  const tiles = [
    ['Remessas a outra instância', X.rem ? fmtN(X.rem.processos) : '—', X.rem ? (X.rem.tipos.length ? 'processos com evento de remessa em grau de recurso' : 'nenhum evento de remessa em grau de recurso no período') : 'não lido'],
    ['Redistribuições: no acervo da unidade', X.red ? fmtN(X.redRec.length) : '—', 'processos redistribuídos que estão (ou foram baixados) nesta unidade: recebidas'],
    ['Redistribuições: fora do acervo atual', X.red ? fmtN(X.redFora.length) : '—', 'processos redistribuídos que não estão no acervo ativo nem foram baixados aqui: em regra, enviadas a outra unidade'],
    ['Baixas', X.bx ? fmtN(X.bx.processos) : '—', 'processos com evento de baixa definitiva']
  ];
  $('#movProcTiles').innerHTML = tiles.map(([l, v, s2]) => `<div class="lg-et"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s2)}</div></div>`).join('');
  const mesBR = (m) => `${m.slice(5)}/${m.slice(0, 4)}`;
  $('#movProcTab').innerHTML = X.meses.length ? `<thead><tr><th>Mês (data do evento)</th><th class="r">Remessas a outra instância</th><th class="r">Redistribuições recebidas</th><th class="r">Redistribuições fora do acervo</th><th class="r">Baixas</th></tr></thead><tbody>${
    X.meses.map(([m, v]) => `<tr><td>${mesBR(m)}</td><td class="r">${fmtN(v.remessa)}</td><td class="r">${fmtN(v.redRec)}</td><td class="r">${fmtN(v.redFora)}</td><td class="r">${fmtN(v.baixa)}</td></tr>`).join('')}</tbody>` : '';
  const tp = (g) => g && g.tipos.length ? g.tipos.map(esc).join('; ') : 'nenhum no período';
  $('#notaMovProc').innerHTML = `Fonte: Relatório da Movimentação por Dia/Período (${X.periodo ? `${esc(X.periodo[0])} a ${esc(X.periodo[1])}` : '12 meses'}, usuários internos e externos), lista de processos de cada evento, contada no mês da data do evento; cada processo conta uma vez por grupo (a data mais recente). ` +
    `<b>Remessas:</b> eventos ${tp(X.rem)}${bt('mpRem', X.rem && X.rem.processos)}. ` +
    `<b>Redistribuições:</b> eventos ${tp(X.red)}. O evento não diz o sentido; o painel separa pelo acervo: processo que está entre os ativos lidos na coleta detalhada (ou foi baixado aqui) conta como recebido${bt('mpRedRec', X.redRec.length)}; o que não está conta como fora do acervo atual (em regra, redistribuído a outra unidade)${bt('mpRedFora', X.redFora.length)}.${X.temAtivos ? '' : ' <b>Atenção:</b> sem a coleta detalhada, todos aparecem como fora do acervo.'} ` +
    `<b>Baixas:</b> eventos ${tp(X.bx)}${bt('mpBx', X.bx && X.bx.processos)}.`;
}

function renderConferenciaAud(M) {
  const el = $('#audEventos');
  const L = M.CA.filter((l) => l.lidos), pp = M.CA.fonte === 'pauta';
  if (!L.length) { el.innerHTML = pp || (st.ev && Object.keys(st.ev).length) ? '' : '<p class="nota">Conferência com os eventos: ainda não há eventos lidos.</p>'; return; }
  L.forEach((l, i) => { st.listas['audDiv' + i] = l.divergentes; });
  const per = pp && M.CA.periodo ? `${esc(M.CA.periodo[0] || '')} a ${esc(M.CA.periodo[1] || '')}` : '';
  el.innerHTML = pp
    ? `<h3 class="sub">Conferência dos localizadores com o Relatório de Audiências</h3><p class="nota">Fonte: Relatório de Audiências, todas as janelas (${per}). Para cada processo dos localizadores de audiência: audiência futura designada; se não houver, a situação da audiência mais recente no período. “Sem audiência no período”: nenhuma audiência do processo no relatório nesse intervalo. Divergente: processo em localizador de “aguardar audiência” sem audiência futura designada, ou em “pautar” com audiência futura já designada.</p>`
    : `<h3 class="sub">Conferência com os eventos dos processos</h3><p class="nota">Último evento de audiência de cada processo lido. Divergente: processo em localizador de “aguardar audiência” sem audiência designada vigente, ou em “pautar” com audiência já designada.</p>`;
  el.innerHTML += `
  <div class="sx"><table><thead><tr><th>Localizador</th><th class="r">Processos</th><th class="r">${pp ? 'Processos conferidos' : 'Eventos lidos'}</th><th class="r">Designada</th><th class="r">Realizada</th><th class="r">Cancelada/adiada</th><th class="r">${pp ? 'Sem audiência no período' : 'Sem evento de audiência'}</th><th class="r">Divergentes</th></tr></thead><tbody>${
    L.map((l, i) => `<tr><td>${esc(nomeLoc(l.nome))}</td><td class="r">${fmtN(l.qtd)}</td><td class="r">${fmtN(l.lidos)}</td><td class="r">${fmtN(l.designada)}</td><td class="r">${fmtN(l.realizada)}</td><td class="r">${fmtN(l.cancelada)}</td><td class="r">${fmtN(l.sem)}</td>
      <td class="r">${l.divergentes.length ? `<button type="button" class="btn btn-s" data-copiar="audDiv${i}">${fmtN(l.divergentes.length)} · copiar</button>` : '0'}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderConferenciaConc(M) {
  const C = M.CC, MG = M.MG, el = $('#concEventos');
  st.listas.concSemEv = C.semEvento; st.listas.concPost = C.posterior; st.listas.concHerd = C.herdada;
  const grupos = C.lista;
  const umJuizo = new Set(grupos.map((g) => g.juizo)).size <= 1;
  const aux = MG.filter((m) => /auxil|substitut|colabora/i.test(m.papel));
  const pj = (st.coleta.relGeral && st.coleta.relGeral.porJuizo) || [];
  // v0.53: conclusos pela situação (com a hora da leitura) e lista para conferir com uma pesquisa feita depois no eproc
  const sitConc = M.S && M.S.porProc ? [...M.S.porProc].filter(([, v]) => v.grupo === 'conclusao') : [];
  st.listas.concSit = sitConc.map(([p]) => p);
  const porSit = {}; for (const [, v] of sitConc) porSit[v.situacao] = (porSit[v.situacao] || 0) + 1;
  const boxSit = sitConc.length ? `<p class="nota"><b>Conclusos pela situação no eproc:</b> ${fmtN(sitConc.length)} processo(s) (${Object.entries(porSit).map(([k, q]) => `${esc(k)} ${fmtN(q)}`).join(' · ')}), lidos no Relatório Geral na coleta de ${new Date(st.coleta.coletadoEm).toLocaleString('pt-BR')}. <button type="button" class="btn btn-s btn-sec" data-copiar="concSit">copiar números</button> Para comparar com uma pesquisa feita depois no eproc: processos que entraram em conclusão após a coleta só aparecem na próxima coleta.</p>` : '';
  // a mesma pessoa em mais de um juízo (ex.: titular e juízo auxiliar): linhas com processos diferentes, sem contagem em dobro
  const magsJ = new Map(); for (const g of grupos) if (g.mag) { if (!magsJ.has(g.mag)) magsJ.set(g.mag, new Set()); magsJ.get(g.mag).add(g.juizo); }
  const multi = [...magsJ].filter(([, js]) => js.size > 1).map(([m]) => m);
  const rgJuizo = pj.length ? `<p class="nota">Relatório Geral, total por Órgão/Juízo: ${pj.map((x) => `${esc(nomeJuizo(x.juizo))}: <b>${x.registros != null ? fmtN(x.registros) : '—'}</b>`).join(' · ')}.</p>` : '';
  el.innerHTML = boxSit + rgJuizo + `<h3 class="sub">Por juízo e magistrado</h3>
    <p class="nota">Juízo pela coluna “Juízo” da Lista de Processos; magistrado indicado no evento de conclusão (“Informações do Evento” → “Magistrado(s)”) ou, sem ele, pela capa do processo. ${umJuizo ? 'Todos os processos conclusos estão no mesmo juízo.' : 'Há processos conclusos em mais de um juízo.'} ${MG.length ? (aux.length ? `Telas de magistrados do eproc indicam ${fmtN(aux.length)} vínculo(s) de auxílio/substituição/colaboração.` : 'As telas de magistrados do eproc não indicam auxílio, substituição ou colaboração.') : 'As telas de magistrados do eproc não foram lidas.'}${multi.length ? ` ${esc(multi.join(', '))} aparece em mais de um juízo porque a capa dos processos dos dois juízos indica a mesma pessoa (o que sugere que responde por ambos, ex.: juízo titular e juízo auxiliar). Cada linha tem processos diferentes; não há contagem em dobro.` : ''} Mediana = dias em conclusão do processo do meio (metade está abaixo, metade acima).</p>
    <div class="sx"><table><thead><tr><th>Juízo</th><th>Magistrado(a) indicado(a)</th><th class="r">Processos conclusos</th><th>Por tipo de ato</th><th class="r">Mediana</th></tr></thead><tbody>${
      grupos.map((g) => { const ds = g.procs.map((p) => p.d).filter((d) => d != null); const tp = {}; for (const p of g.procs) tp[p.tipo] = (tp[p.tipo] || 0) + 1;
        return `<tr><td>${esc(g.juizo)}</td><td>${esc(g.mag || '— (não identificado)')}</td><td class="r">${fmtN(g.procs.length)}</td><td>${esc(Object.entries(tp).map(([k, n]) => `${nomeTipo(k)} ${n}`).join('; '))}</td><td class="r">${ds.length ? fmtN(quantil(ds, 0.5)) + ' d' : '—'}</td></tr>`; }).join('')}</tbody></table></div>
    ${MG.length ? `<details style="margin-top:10px"><summary>Magistrados nas telas do eproc (${fmtN(MG.length)})</summary><div class="in"><div class="sx"><table><thead><tr><th>Tela</th><th>Magistrado(a)</th><th>Função/vínculo</th></tr></thead><tbody>${MG.map((m) => `<tr><td>${esc(m.tela)}</td><td>${esc(m.nome)}</td><td>${esc(m.papel)}</td></tr>`).join('')}</tbody></table></div></div></details>` : ''}
    ${C.lidos ? `<h3 class="sub" style="margin-top:14px">Conferência com os eventos dos processos</h3><p class="nota">${fmtN(C.lidos)} processo(s) conclusos com eventos lidos.
      ${C.posterior.length ? `<button type="button" class="btn btn-s" data-copiar="concPost">${fmtN(C.posterior.length)} com ato proferido após a conclusão (ainda no gabinete) · copiar</button>` : 'Nenhum com ato proferido após a conclusão.'}
      ${C.semEvento.length ? `<button type="button" class="btn btn-s" data-copiar="concSemEv">${fmtN(C.semEvento.length)} sem evento de conclusão · copiar</button>` : ''}
      ${C.herdada.length ? `<button type="button" class="btn btn-s" data-copiar="concHerd">${fmtN(C.herdada.length)} com a última conclusão anterior à redistribuição · copiar</button>` : ''}</p>` : ''}`;
}

// v0.53: explicação de média e mediana nos cabeçalhos e cartões (passar o mouse)
const DICA_MEDIA = 'Média: soma dos dias de todos os casos dividida pelo número de casos. Poucos casos muito demorados puxam a média para cima.';
const DICA_MEDIANA = 'Mediana: valor do meio quando os casos são ordenados do menor para o maior (metade está abaixo, metade acima). Mostra o tempo típico e não é distorcida por poucos casos extremos.';
function explicarMedidas() {
  for (const el of document.querySelectorAll('th, .lg-et .l')) {
    const t = el.textContent || '';
    const dica = /mediana/i.test(t) ? DICA_MEDIANA : /\bm[ée]di[ao]\b/i.test(t) ? DICA_MEDIA : '';
    if (dica && !el.title) { el.title = dica; el.classList.add('dica'); }
  }
}

/* ---------- Nome da pessoa sem códigos ---------- */
// O eproc junta login, nome, tipo de usuário e órgão ("JLE208410FERNANDA DUARTE SPINDOLAJUIZ LEIGO JE3º Juizado ...").
// Fica só o nome: tira o login do início e corta no tipo de usuário, no órgão ou em números.
const RX_CARGO = /(JU[IÍ]Z[AE]?S?\s*(?:\(A\)\s*)?LEIG[OA]S?|JU[IÍ]Z[AE]?S?\s+(?:DE\s+DIREITO|SUBSTITUT[OA])|MAGISTRAD[OA]|CONCILIADOR[AE]?S?|SERVIDOR[AE]?S?|ESTAGI[ÁA]RI[OA]|ASSESSOR[AE]?|ANALISTA\s+JUDICI|T[ÉE]CNIC[OA]\s+JUDICI|DIRETOR[AE]?\s+DE\s+SECRETARIA|CHEFE\s+DE\s+SECRETARIA|OFICIAL\s+DE\s+JUSTI|JU[IÍ]Z[AE]?\s*$|\bJE\d|\bJE\s*\d|\d+\s*[ºª°]|\bJEC\b|\(|\s-\s|\|)/i;
function limparNome(s) {
  let t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  t = t.replace(/^[A-Za-z]{0,6}\d{2,}\s*/, '').replace(/^\d+\s*/, '');          // login/sigla no início (JLE208410, PR12345…)
  const m = t.slice(3).search(RX_CARGO);                                             // cargo/órgão colado ao nome
  if (m >= 0) t = t.slice(0, m + 3);
  t = t.replace(/^(dr|dra|sr|sra)\.?\s+/i, '').replace(/^(conciliador[a]?|ju[ií]z[a]?\s+leig[oa]|leig[oa])\s+/i, '').replace(/[\s\-–,;:.]+$/, '').trim();
  return t.length >= 3 ? t : String(s || '').trim();
}
const valorCapa = (v) => { v = String(v || '').trim(); return /:\s*$/.test(v) ? '' : v; };   // descarta rótulo lido no lugar do valor

/* ---------- v0.14: pessoas que atuam, tempos de conclusão e maiores litigantes ---------- */
// Ato do magistrado (início da descrição do evento). "Proferida decisão por juiz leigo" é ato do leigo.
const RX_ATO_MAG = /^(despacho|decisao|sentenca|julgad|julgamento|homologad|extint|procedente|improcedente|parcialmente procedente|deferid|indeferid|acolhid|rejeitad|concedid|negad|declarad|determinad|recebid[oa]s? (os |o )?embargos|conhecid|nao conhecid|convertid|revogad|mantid|proferid|embargos de declaracao (acolhid|rejeitad|nao acolhid|parcialmente)|suspens[aã]o|suspenso o processo)/;
const RX_REMESSA_LEIGO = /remetid\w* os autos ao juiz leigo|remessa ao juiz leigo|remetidos ao juiz leigo/;
const RX_ATO_LEIGO = /proferid\w* (a )?(decisao|sentenca|projeto)\w* (de sentenca )?(por|pelo) juiz leigo|projeto de sentenca|minuta de sentenca/;
const RX_VOLTA_LEIGO = /remetid\w* os autos a vara|devolvid\w*.*leigo|recebid\w* do juiz leigo/;
// v0.42: depois do ato do leigo, a homologação pode vir só como o julgamento lançado pelo togado (ex.: “Julgado procedente o pedido”)
const RX_HOMOLOG_LEIGO = /homolog\w*.*(leig[oa]|projeto)|^julgad|procedente|improcedente|^extint/;
const chaveEv = (s) => String(s || '').slice(0, 16);
// v0.56: redistribuição para esta Unidade (ou entre os juízos dela): a conclusão aberta antes dela não é desta Unidade/juízo
const RX_REDIST = /^redistribu|^recebid\w* (os autos )?(por|em razao de) redistribui/;
const LIM_RECONC = 15;   // dias entre o cancelamento de uma conclusão e a nova conclusão para apontar a situação
const tipoConclusao = (d) => /julgamento|senten/.test(d) ? 'sentença' : /decisao\/despacho|despacho\/decisao/.test(d) ? 'decisão/despacho' : /decis/.test(d) ? 'decisão' : /despacho/.test(d) ? 'despacho' : 'outro';
// Nome do juiz leigo citado no texto (localizador "Remeter Leigo(a) Dra. Fulana" ou evento "... Juiz Leigo - Fulano")
const nomeLeigoDe = (t) => { const m = String(t || '').match(/[Ll][Ee][Ii][Gg][OoAa](?:\([Aa]\))?\s*[-–:]?\s*((?:[Dd][Rr][Aa]?|[Ss][Rr][Aa]?)\.?\s+[A-ZÀ-Ý][^,;()]{2,60}|[A-ZÀ-Ý][a-zà-ÿ]+(?:\s+(?:de|da|do|dos|das|e|[A-ZÀ-Ý][a-zà-ÿ]+)){1,6})\s*$/); return m ? m[1].trim() : ''; };

// Percorre os eventos guardados: conclusões (até o ato do magistrado) e remessas ao juiz leigo (até a devolução)
function temposAtos(S, Dall) {
  const um = new Date(HOJE.getTime() - 365 * 864e5);
  const conc = [], leigo = [], homolog = [], reconc = [], herdadas = [], ultRedist = new Map();
  let lidos = 0, comUsuario = 0, evTotal = 0, paraLeigo = 0, canceladas = 0, retificadas = 0;
  for (const [p, e] of Object.entries(st.ev || {})) {
    lidos++;
    const ev = e.ev || [];
    evTotal += ev.length; comUsuario += ev.filter((x) => x[2]).length;
    // movimentações canceladas: "Cancelada a movimentação processual - (Evento N - <descrição> - dd/mm/aaaa hh:mm:ss)"
    const cancel = new Set(ev.map((x) => (x[1].match(/^Cancelada a movimenta[çc][ãa]o processual.*?(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2})/i) || [])[1]).filter(Boolean));
    const magCapa = valorCapa(e.magistrado), mag = limparNome(magCapa), juizo = juizoCapa(e.juizo), capaV = e.v || 0;
    let aberta = null, rem = null, decLeigo = null, ultLeigo = null, ultCancel = null;
    for (const x of ev) {
      const d = norm(x[1]), dt = dataHora(x[0]), usr = limparNome(x[2]);
      if (!dt) continue;
      // v0.30: cancelamento de conclusão ZERA o tempo (a conclusão deixa de existir); a retificação NÃO zera (vale a primeira conclusão)
      if (/^cancelad/.test(d)) {
        if (/conclus/.test(d)) {
          canceladas++;
          const ref = (x[1].match(/(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2})/) || [])[1] || '';
          if (aberta && (aberta.chave === ref || (aberta.chavesAnt || []).includes(ref))) {
            if (aberta.chave === ref) { ultCancel = { ini: aberta.ini, tipo: aberta.tipo, dt, usr, usrBruto: x[2] || '' }; aberta = null; }
          } else if (!aberta) ultCancel = { ini: dataHora(ref) || dt, dt, usr, usrBruto: x[2] || '' };
        }
        continue;
      }
      if (cancel.has(chaveEv(x[0])) && !/conclus/.test(d)) continue;   // ato cancelado não encerra a conclusão
      // v0.56: a redistribuição encerra a conclusão aberta antes dela (aberta em outra Unidade/juízo, sem ato aqui): não conta para o magistrado atual
      if (RX_REDIST.test(d)) {
        ultRedist.set(p, dt);
        if (aberta) { herdadas.push({ p, ini: aberta.ini, redist: dt, tipo: aberta.tipo, ev: corta(x[1], 90) }); aberta = null; }
        ultCancel = null; continue;
      }
      if (/retific/.test(d) && /conclus/.test(d)) {
        retificadas++;
        if (aberta) { aberta.chavesAnt = [...(aberta.chavesAnt || []), aberta.chave]; aberta.chave = chaveEv(x[0]); aberta.tipo = tipoConclusao(d); aberta.retificada = true; if (x[3]) aberta.magEv = limparNome(x[3]); }
        else if (ultCancel && dt - ultCancel.dt <= 2 * 864e5) { aberta = { ini: ultCancel.ini, tipo: tipoConclusao(d), chave: chaveEv(x[0]), retificada: true, magEv: limparNome(x[3] || '') }; ultCancel = null; }
        else aberta = { ini: dt, tipo: tipoConclusao(d), chave: chaveEv(x[0]), retificada: true, magEv: limparNome(x[3] || '') };
        continue;
      }
      if (RX_REMESSA_LEIGO.test(d)) {
        if (aberta) { paraLeigo++; aberta = null; }
        if (!rem) rem = { ini: dt, nome: nomeLeigoDe(x[1]), ev: corta(x[1], 90) };
        continue;
      }
      if (rem && (RX_ATO_LEIGO.test(d) || RX_VOLTA_LEIGO.test(d))) {
        const quem = RX_ATO_LEIGO.test(d) && usr ? usr : limparNome(rem.nome || nomeLeigoDe(x[1]));
        ultLeigo = { p, quem, ini: rem.ini, fim: dt, dias: diasUteis(rem.ini, dt), ev: corta(x[1], 90), usrBruto: x[2] || '' };
        leigo.push(ultLeigo);
        if (RX_ATO_LEIGO.test(d)) decLeigo = { ini: dt, quem };
        rem = null; continue;
      }
      // "Remetidos os Autos à Vara" pode vir junto (ou antes) de "Proferida decisão por juiz leigo": o usuário desse evento é o leigo
      if (!rem && RX_ATO_LEIGO.test(d)) {
        if (ultLeigo && !ultLeigo.quem && usr && Math.abs(dt - ultLeigo.fim) <= 3 * 864e5) ultLeigo.quem = usr;
        decLeigo = { ini: dt, quem: usr || (ultLeigo && ultLeigo.quem) || '' };
        continue;
      }
      if (decLeigo && RX_HOMOLOG_LEIGO.test(d)) {
        homolog.push({ p, mag, juizo, usr, ini: decLeigo.ini, fim: dt, dias: diasUteis(decLeigo.ini, dt) });
        decLeigo = null;
      }
      if (/^conclus/.test(d)) {
        if (!aberta) {
          aberta = { ini: dt, tipo: tipoConclusao(d), chave: chaveEv(x[0]), magEv: limparNome(x[3] || '') };   // v0.55: magistrado indicado no evento de conclusão
          // nova conclusão logo depois de cancelar a anterior, sem ato do magistrado entre elas: o tempo foi zerado
          if (ultCancel && dt - ultCancel.dt <= LIM_RECONC * 864e5) {
            const r = { p, mag, juizo, iniOrig: ultCancel.ini, cancelEm: ultCancel.dt, nova: dt, usrCancel: ultCancel.usr, usrCancelBruto: ultCancel.usrBruto,
              diasZerados: diasUteis(ultCancel.ini, ultCancel.dt), intervaloH: Math.max(0, Math.round((dt - ultCancel.dt) / 36e5)) };
            reconc.push(r); aberta.reconc = r;
          }
          ultCancel = null;
        }
        continue;
      }
      if (RX_ATO_MAG.test(d) && !/leigo/.test(d)) ultCancel = null;
      if (aberta && RX_ATO_MAG.test(d) && !/leigo/.test(d)) {
        conc.push({ p, mag: aberta.magEv || mag, fonteMag: aberta.magEv ? 'evento' : mag ? 'capa' : '', juizo, usr, tipo: aberta.tipo, ini: aberta.ini, fim: dt, dias: diasUteis(aberta.ini, dt), ev: corta(x[1], 90), usrBruto: x[2] || '', magCapa, capaV, retificada: !!aberta.retificada });
        if (aberta.reconc) aberta.reconc.fim = dt;
        aberta = null;
      }
    }
    if (aberta) conc.push({ p, mag: aberta.magEv || mag, fonteMag: aberta.magEv ? 'evento' : mag ? 'capa' : '', juizo, tipo: aberta.tipo, ini: aberta.ini, aberta: true, dias: diasUteis(aberta.ini, HOJE), magCapa, capaV });
    if (rem) leigo.push({ p, quem: rem.nome, ini: rem.ini, aberta: true, dias: diasUteis(rem.ini, HOJE), ev: rem.ev });
  }
  // v0.51: a situação processual do eproc prevalece sobre eventos e localizadores. Conclusão em aberto = processo com situação de
  // conclusão (ex.: "MOVIMENTO-AGUARDA DESPACHO/SENTENÇA"). Conclusão aberta pelos eventos com outra situação não conta (fica à parte);
  // processo com situação de conclusão sem conclusão aberta nos eventos conta, com a idade pela coluna "Nº Dias Situação".
  const usaSit = !!(S && S.comNumeros && S.porProc && S.porProc.size);
  const sitP = (p) => usaSit && S.porProc.get(p) ? S.porProc.get(p).grupo : null;
  const semSit = [], foraAtivos = [];
  // só com a situação lida para (quase) todos os ativos: sem isso, processo ausente pode ser falha de leitura, não processo fora da Unidade
  const sitCompleta = usaSit && S.ativos > 0 && S.porProc.size >= S.ativos * 0.98;
  if (usaSit) {
    for (let i = conc.length - 1; i >= 0; i--) {
      const x = conc[i];
      if (x.aberta && sitP(x.p) && sitP(x.p) !== 'conclusao') { semSit.push({ p: x.p, tipo: x.tipo, dias: x.dias, situacao: S.porProc.get(x.p).situacao }); conc.splice(i, 1); }
      // v0.56: conclusão aberta nos eventos de processo que não está entre os ativos da Unidade no Relatório Geral (baixado, remetido ou redistribuído para outra)
      else if (sitCompleta && x.aberta && !S.porProc.has(x.p)) { foraAtivos.push({ p: x.p, tipo: x.tipo, dias: x.dias }); conc.splice(i, 1); }
    }
    const abertos = new Set(conc.filter((x) => x.aberta).map((x) => x.p));
    const dSit = new Map(); for (const d of Dall || []) if (d.p && d.diasSit != null && !dSit.has(d.p)) dSit.set(d.p, d.diasSit);
    for (const [p, v] of S.porProc) if (v.grupo === 'conclusao' && !abertos.has(p)) {
      const e = (st.ev || {})[p] || {}, magCapa = valorCapa(e.magistrado);
      const ultC = [...(e.ev || [])].reverse().find((x) => /conclus/i.test(x[1]) && !/^cancelad/i.test(x[1]));
      // v0.56: situação de conclusão sem conclusão lançada depois da redistribuição = situação que veio com o processo (conclusão anterior)
      const rd = ultRedist.get(p), dC = ultC ? dataHora(ultC[0]) : null;
      if (rd && (!dC || dC <= rd)) { herdadas.push({ p, ini: dC, redist: rd, tipo: /senten/i.test(v.situacao) ? 'sentença' : 'decisão/despacho', situacao: v.situacao, peloSit: true }); continue; }
      const magEv = ultC && ultC[3] ? limparNome(ultC[3]) : '', magC = limparNome(magCapa);
      conc.push({ p, mag: magEv || magC, fonteMag: magEv ? 'evento' : magC ? 'capa' : '', juizo: juizoCapa(e.juizo), tipo: /senten/i.test(v.situacao) ? 'sentença' : /despacho|decis/i.test(v.situacao) ? 'decisão/despacho' : 'outro',
        aberta: true, peloSit: true, semEventos: !st.ev || !st.ev[p], dias: dSit.has(p) ? dSit.get(p) : null, magCapa, capaV: e.v || 0 });
    }
  }
  const idades = (xs) => xs.map((x) => x.dias).filter((d) => d != null);
  // resumo por pessoa: atos dos últimos 12 meses (média/mediana) e pendentes (idade)
  const resumo = (itens, chave) => {
    const g = new Map();
    for (const x of itens) { const k = chave(x) || '— (não identificado)'; if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
    return [...g.entries()].map(([nome, xs]) => {
      const feitos = xs.filter((x) => !x.aberta && x.fim >= um).map((x) => x.dias), pend = xs.filter((x) => x.aberta);
      const porTipo = {}; for (const x of xs.filter((y) => !y.aberta && y.fim >= um && y.tipo)) { (porTipo[x.tipo] = porTipo[x.tipo] || []).push(x.dias); }
      return { nome, n: feitos.length, media: media(feitos), mediana: quantil(feitos, 0.5), max: feitos.length ? Math.max(...feitos) : null,
        pend: pend.length, pendMedia: media(idades(pend)), pendMax: idades(pend).length ? Math.max(...idades(pend)) : null, pendProcs: pend.map((x) => x.p),
        porTipo: Object.entries(porTipo).map(([t, ds]) => ({ t, n: ds.length, media: media(ds) })), juizo: xs.find((x) => x.juizo) ? xs.find((x) => x.juizo).juizo : '' };
    }).sort((a, b) => (b.n + b.pend) - (a.n + a.pend));
  };
  const geral = (itens) => { const f = itens.filter((x) => !x.aberta && x.fim >= um).map((x) => x.dias), pe = itens.filter((x) => x.aberta);
    return { n: f.length, media: media(f), mediana: quantil(f, 0.5), pend: pe.length, pendMedia: media(idades(pe)) }; };
  // v0.18: casos que aparecem como "— (não identificado)", para conferência individual
  const semLinkConc = new Set((st.coleta && st.coleta.eventos && st.coleta.eventos.semLinkConclusao) || []);   // v0.90
  const naoIdent = [
    ...conc.filter((x) => !x.mag).map((x) => ({ p: x.p, tabela: 'Conclusão por magistrado', ini: x.ini, fim: x.fim || null, aberta: !!x.aberta, ev: x.ev || '', lido: x.magCapa || '',
      motivo: x.semEventos && semLinkConc.has(x.p) ? 'o processo não apareceu nas listas lidas pela coleta (nem na coleta detalhada nem nas páginas lidas do Relatório Geral), por isso não havia endereço para abrir a capa e os eventos — conferir no eproc'
        : x.semEventos ? 'capa e eventos do processo ainda não lidos (conclusão pela situação no eproc; a próxima coleta lê este processo)'
        : x.magCapa ? 'a capa traz um valor que não foi reconhecido como nome de magistrado(a)'
        : x.capaV < 5 ? 'o campo “Juiz(a)” da capa não foi lido (capa guardada por versão anterior do coletor); a próxima coleta relê a capa deste processo'
        : 'o campo “Juiz(a)” não foi encontrado na capa lida (conferir a capa no eproc)' })),
    ...conc.filter((x) => !x.aberta && !x.usr).map((x) => ({ p: x.p, tabela: 'Conclusão pelo usuário do ato', ini: x.ini, fim: x.fim, aberta: false, ev: x.ev || '', lido: x.usrBruto || '',
      motivo: x.usrBruto ? 'o usuário do evento não foi reconhecido como nome' : 'o evento do ato não traz usuário na tabela de eventos' })),
    ...leigo.filter((x) => !x.quem).map((x) => ({ p: x.p, tabela: 'Tempo com o juiz leigo', ini: x.ini, fim: x.fim || null, aberta: !!x.aberta, ev: x.ev || '', lido: x.usrBruto || '',
      motivo: x.aberta ? 'remessa ainda sem ato do leigo: o evento de remessa não traz o nome do leigo' : 'a devolução não traz o nome do leigo nem usuário reconhecível' }))
  ];
  // tempo real desde a conclusão original, nos casos de cancelamento seguido de nova conclusão
  for (const r of reconc) { const f = r.fim || HOJE; r.diasDesdeOriginal = diasUteis(r.iniOrig, f); r.diasPeloEproc = Math.max(0, Math.round((f - r.nova) / 864e5)); r.emAberto = !r.fim; }
  return { lidos, evTotal, comUsuario, paraLeigo, canceladas, retificadas, reconc: reconc.sort((a, b) => b.diasZerados - a.diasZerados), naoIdent, concAbertas: conc.filter((x) => x.aberta).map((x) => ({ p: x.p, tipo: x.tipo, dias: x.dias })),
    fonteMag: { evento: conc.filter((x) => x.fonteMag === 'evento').length, capa: conc.filter((x) => x.fonteMag === 'capa').length, nenhuma: conc.filter((x) => !x.mag).length,
      semEventos: conc.filter((x) => x.semEventos).length },
    concHerdadas: (() => { const ab = new Set(conc.filter((x) => x.aberta).map((x) => x.p)), m = new Map();
      for (const x of herdadas) if (!ab.has(x.p) && (!usaSit || sitP(x.p) === 'conclusao')) m.set(x.p, Object.assign({}, m.get(x.p), x, { situacao: x.situacao || (m.get(x.p) || {}).situacao || (usaSit ? S.porProc.get(x.p).situacao : '') }));
      return [...m.values()]; })(), concForaAtivos: foraAtivos,
    concPelaSituacao: usaSit, concSemSituacao: semSit, concSitTotal: usaSit ? [...S.porProc.values()].filter((v) => v.grupo === 'conclusao').length : 0, concSoPelaSituacao: conc.filter((x) => x.peloSit).length,
    conc: { geral: geral(conc), porMag: resumo(conc, (x) => x.mag), porUsuario: conc.some((x) => x.usr) ? resumo(conc.filter((x) => !x.aberta), (x) => x.usr) : [],
      porTipo: ['sentença', 'decisão', 'despacho', 'decisão/despacho', 'outro'].map((t) => ({ t, ...geral(conc.filter((x) => x.tipo === t)) })).filter((x) => x.n || x.pend) },
    leigo: { geral: geral(leigo), porLeigo: resumo(leigo, (x) => x.quem) },
    homolog: { geral: geral(homolog), porMag: resumo(homolog, (x) => x.mag) },
    // v0.66: remessa sem o nome do leigo nos eventos: o nome vem do Relatório de remessas em aberto (coluna “Juiz Leigo”), processo a processo
    completarLeigo(mapa) {
      const feitos = new Set();
      for (const x of leigo) if (!x.quem && x.aberta && mapa.has(x.p) && !/não identificado/.test(mapa.get(x.p))) { x.quem = mapa.get(x.p); x.quemPeloRelatorio = true; feitos.add(x.p); }
      if (!feitos.size) return 0;
      this.leigo = { geral: geral(leigo), porLeigo: resumo(leigo, (x) => x.quem) };
      this.naoIdent = this.naoIdent.filter((y) => !(y.tabela === 'Tempo com o juiz leigo' && y.aberta && feitos.has(y.p)));
      this.leigoPeloRelatorio = feitos.size;
      return feitos.size;
    } };
}

// v0.42: comparação de nomes de pessoas (sem acento, sem tratamento; aceita nome abreviado com ao menos 2 partes iguais)
const chavePessoa = (nome) => norm(nome).replace(/^(dr|dra|sr|sra)\.?\s+/, '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
function mesmoNome(a, b) {
  a = chavePessoa(a); b = chavePessoa(b); if (!a || !b) return false;
  if (a === b) return true;
  const wa = a.split(' '), wb = b.split(' ');
  // nome de uma palavra só (ex.: “LEIGO BELTRANO” nas listas de audiência): basta ser o primeiro nome do outro
  if (wa.length === 1 || wb.length === 1) return (wa.length === 1 ? wa[0] === wb[0] : wb[0] === wa[0]) && Math.min(wa[0].length, wb[0].length) >= 4;
  if ((' ' + a + ' ').includes(' ' + b + ' ') || (' ' + b + ' ').includes(' ' + a + ' ')) return true;
  const ta = a.split(' ').filter((x) => x.length > 2 && !/^(de|da|do|dos|das)$/.test(x)), tb = b.split(' ').filter((x) => x.length > 2 && !/^(de|da|do|dos|das)$/.test(x));
  const [cu, lo] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return cu.length >= 2 && cu[0] === lo[0] && cu.every((x) => lo.includes(x));
}
// Quem atua na unidade: magistrados (capa, telas do eproc, usuários que lançaram atos), juízes leigos e conciliadores
// v1.03: papel atribuído pelo painel a um nome consultado (para o diagnóstico; sem nomes na saída)
function papelPessoaPainel(PS, nome) {
  if (!PS || !nome) return null;
  const em = (lst) => (lst || []).some((x) => mesmoNome(x.chave || x.nome, nome) || mesmoNome(x.nome, nome));
  if (em(PS.leigosPerfis)) return 'secretaria (mais de um perfil)';
  if (em(PS.leigos)) return 'juiz leigo';
  if (em(PS.concs)) return 'conciliador';
  return 'fora das listas do painel';
}
function pessoasUnidade(c, M, TA) {
  const mags = new Map();
  const addMag = (nome, fonte, juizo, papel) => { nome = limparNome(valorCapa(nome)); juizo = juizoCapa(juizo); if (!nome) return; const k = norm(nome);
    if (!mags.has(k)) mags.set(k, { nome, fontes: new Set(), juizos: new Set(), papel: '', procs: 0 });
    const m = mags.get(k); m.fontes.add(fonte); if (juizo) m.juizos.add(juizo); if (papel && !m.papel) m.papel = papel; if (fonte === 'capa do processo') m.procs++; };
  for (const e of Object.values(st.ev || {})) addMag(e.magistrado, 'capa do processo', e.juizo);
  for (const m of M.MG) addMag(m.nome, 'tela ' + m.tela, '', m.papel);
  const leigos = new Map(), concs = new Map();
  const addP = (mp, nome, fonte) => { nome = limparNome(nome); if (nome.length < 3) return; const k = chavePessoa(nome);
    const k2 = [...mp.keys()].find((x) => mesmoNome(x, k)) || k;
    if (!mp.has(k2)) mp.set(k2, { nome, fontes: new Set() }); mp.get(k2).fontes.add(fonte); };
  // v0.57: Lista de Usuários do eproc, pelos tipos “JUIZ LEIGO JE” e “CONCILIADOR JE” (só quando a pesquisa ficou restrita à Unidade): fonte principal do papel
  const LU = c.usuariosTipos && c.usuariosTipos.ok && c.usuariosTipos.restrita && (c.usuariosTipos.tipos || []).some((t) => (t.nomes || []).length) ? c.usuariosTipos : null;
  const luLeigo = [], luConc = [];
  if (LU) for (const t of LU.tipos) for (const nm of t.nomes || []) { const fonte = `Lista de Usuários do eproc (tipo “${t.tipo}”)`;
    // v0.71: magistrados ativos da Unidade pelo tipo de usuário da Lista de Usuários
    if (t.papel === 'magistrado') { addMag(nm, fonte, '', ''); continue; }
    if (t.papel === 'leigo') { addP(leigos, nm, fonte); luLeigo.push(chavePessoa(limparNome(nm))); } else { addP(concs, nm, fonte); luConc.push(chavePessoa(limparNome(nm))); } }
  const naLU = (arr, nm) => { const k = chavePessoa(limparNome(nm)); return arr.some((x) => mesmoNome(x, k)); };
  // v0.42: lista “Juiz leigo” do Relatório de remessas em aberto (consulta automática ou tela aberta por você): é a fonte que define quem é leigo
  const capL = st.cap && st.cap.leigosRemessas;
  for (const nm of (c.remessas && c.remessas.leigosOpcoes) || []) addP(leigos, nm, 'lista “Juiz leigo” do Relatório de remessas em aberto');
  for (const nm of (capL && capL.nomes) || []) addP(leigos, nm, 'lista “Juiz leigo” do Relatório de remessas em aberto (tela aberta por você)');
  const listaRemessas = leigos.size > 0;
  // localizadores e regras com o nome do leigo ("(C) JEC - Remeter Leigo(a) Dra. Fulana")
  const nomesLoc = new Set([...(M.L ? M.L.itens.map(([n]) => n) : []), ...Object.keys((c.detalhes && c.detalhes.porLocalizador) || {}),
    ...(M.R ? M.R.todas.flatMap((r) => [...r.origem.itens, ...r.destino.itens]) : [])]);
  for (const n of nomesLoc) if (/leig/i.test(n)) { const nm = nomeLeigoDe(nomeLoc(n)); if (nm) addP(leigos, nm, 'nome de localizador'); }
  // listas de seleção das telas de audiência (conciliador / leigo)
  // (lista “leigo/conciliador”: quem está na lista de juízes leigos do Relatório de remessas é leigo; os demais, conciliadores)
  const ehLeigoJa = (nm) => { const k = chavePessoa(limparNome(nm)); return [...leigos.keys()].some((x) => mesmoNome(x, k)); };
  for (const t of c.audiencias || []) for (const ps of t.pessoas || []) for (const nm of ps.nomes) {
    const fonte = `lista “${ps.rotulo || ps.campo}” da tela ${t.texto}`;
    if (naLU(luConc, nm)) addP(concs, nm, fonte);
    else if (naLU(luLeigo, nm) || ps.papel === 'leigo' || (ps.papel !== 'conciliador' && ehLeigoJa(nm))) addP(leigos, nm, fonte); else addP(concs, nm, fonte);
  }
  // usuários que lançaram "Proferida decisão por juiz leigo"
  for (const x of TA.leigo.porLeigo) if (x.n && !/não identificado/.test(x.nome)) addP(leigos, x.nome, 'eventos (usuário do ato do leigo)');
  // v1.01: critério da CGJ — juiz leigo efetivo tem um único perfil de usuário no eproc. Quem aparece como juiz leigo e tem mais
  // de um perfil (consulta ao campo de usuários do Relatório Geral; na falta dela, Lista de Usuários ou mais de uma sigla na
  // tabela-resumo do Relatório da Movimentação) sai da lista de juízes leigos e é tratado como usuário da secretaria.
  const perfisDe = (nm) => {
    const pus = c.perfisUsuarios && c.perfisUsuarios.ok ? (c.perfisUsuarios.pessoas || []).filter((x) => mesmoNome(x.nome, nm)) : [];
    const pu = pus.find((x) => x.encontrado) || pus[0] || null;   // v1.03: prefere a consulta que encontrou o usuário
    if (pu && pu.encontrado) return { n: pu.perfis.length, tipos: [...new Set(pu.perfis.map((x) => x.tipo).filter(Boolean))], siglas: pu.perfis.map((x) => x.sigla).filter(Boolean), orgaos: [...new Set(pu.perfis.map((x) => x.orgao).filter(Boolean))], fonte: 'campo de usuários do Relatório Geral' };
    const tl = ((c.usuariosTipos && c.usuariosTipos.usuarios) || []).filter((u) => mesmoNome(u.nome, nm));
    if (tl.length > 1) return { n: tl.length, tipos: [...new Set(tl.map((u) => u.tipo).filter(Boolean))], siglas: tl.map((u) => u.sigla).filter(Boolean), orgaos: [], fonte: 'Lista de Usuários do eproc' };
    const ap = st.prodApuracao, cods = new Set();
    for (const u of (ap && ap.porUsuario) || []) { const m = String(u.nomeTela || '').match(/^\s*([A-Za-z]{0,8}\d+)\s*-\s*(.+)$/); if (m && mesmoNome(limparNome(m[2]), nm)) cods.add(m[1].toUpperCase()); }
    if (cods.size > 1) return { n: cods.size, tipos: [], siglas: [...cods], orgaos: [], fonte: 'siglas distintas na tabela-resumo do Relatório da Movimentação' };
    return pu ? { n: pu.perfis.length, tipos: [], siglas: [], orgaos: [], fonte: 'campo de usuários do Relatório Geral (nome não encontrado)' } : null;
  };
  const leigosPerfis = [];
  for (const [k, x] of [...leigos.entries()]) { const pf = perfisDe(x.nome); x.perfis = pf;
    if (pf && pf.n > 1) { leigos.delete(k); leigosPerfis.push({ ...x, chave: k, fontes: [...x.fontes], perfis: pf }); } }
  // ajuste manual do papel, feito por você no painel (fica só neste navegador)
  const ov = (st.papeis && st.papeis[c.unidade]) || {};
  // o ajuste manual prevalece sobre o critério de perfis
  for (const [k, papel] of Object.entries(ov)) if (papel === 'leigo') { const i = leigosPerfis.findIndex((x) => mesmoNome(x.chave, k)); if (i >= 0) { const x = leigosPerfis.splice(i, 1)[0]; leigos.set(x.chave, { nome: x.nome, fontes: new Set([...x.fontes]), perfis: x.perfis }); } }
  for (const [k, papel] of Object.entries(ov)) {
    const de = papel === 'leigo' ? concs : leigos, para = papel === 'leigo' ? leigos : concs;
    const kk = [...de.keys()].find((x) => mesmoNome(x, k));
    if (kk) { const x = de.get(kk); de.delete(kk); x.fontes.add('papel ajustado por você no painel'); para.set(kk, x); }
  }
  // a mesma pessoa não fica nas duas listas: prevalece o tipo da Lista de Usuários; sem ele, a de juiz leigo
  for (const k of [...concs.keys()]) {
    const kl = [...leigos.keys()].find((x) => mesmoNome(x, k)); if (!kl) continue;
    if (ov[k] === 'conciliador' || (!ov[k] && naLU(luConc, concs.get(k).nome) && !naLU(luLeigo, concs.get(k).nome))) leigos.delete(kl); else concs.delete(k);
  }
  st.leigosPerfisAtual = leigosPerfis;   // v1.01: usado pela produtividade (papelEfetivo)
  const usuariosAtos = TA.conc.porUsuario.filter((x) => !/não identificado/.test(x.nome));
  const fmt = (mp) => [...mp.values()].map((x) => ({ ...x, fontes: [...x.fontes] })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const fmtK = (mp) => fmt(new Map([...mp.entries()].map(([k, x]) => [k, { ...x, chave: k }])));
  const LUi = c.usuariosTipos || null;
  // v0.71: cruzamento — quem aparece nas outras fontes e está (ou não) na Lista de Usuários ativos da Unidade, e com que tipo
  const LUusr = (LU && LU.usuarios) || [];
  // a mesma pessoa pode ter mais de um cadastro (ex.: servidor e juiz leigo): considera todos os tipos encontrados
  const tiposNaLista = (nm) => [...new Set(LUusr.filter((x) => mesmoNome(x.nome, nm)).map((u) => u.tipo || '(sem tipo)'))];
  const cruzarLista = (arr, rx) => { const r = { pessoas: arr.length, naLista: 0, tipoCompativel: 0, foraDaLista: 0, maisDeUmCadastro: 0, tiposEncontrados: {} };
    for (const x of arr) { const ts = tiposNaLista(x.nome); if (!ts.length) { r.foraDaLista++; continue; } r.naLista++; if (ts.length > 1) r.maisDeUmCadastro++;
      if (ts.some((t) => rx.test(t))) r.tipoCompativel++; for (const t of ts) r.tiposEncontrados[t] = (r.tiposEncontrados[t] || 0) + 1; } return r; };
  const cruzamentoLista = LUusr.length ? { usuariosNaLista: LUusr.length,
    magistrados: cruzarLista(fmt(mags), /magistrad|\bju[ií]z(a)?\b(?!\s+leig)|desembargador/i),
    leigos: cruzarLista(fmt(leigos), /leig/i), conciliadores: cruzarLista(fmt(concs), /concilia/i),
    usuariosQueLancaramAtos: (() => { const r = { pessoas: usuariosAtos.length, naLista: 0, foraDaLista: 0, tiposEncontrados: {} };
      for (const x of usuariosAtos) { const ts = tiposNaLista(x.nome); if (!ts.length) r.foraDaLista++; else { r.naLista++; for (const t of ts) r.tiposEncontrados[t] = (r.tiposEncontrados[t] || 0) + 1; } } return r; })() } : null;
  const listaUsuarios = LUi ? { usada: !!LU, cruzamento: cruzamentoLista, motivo: LU ? null : (LUi.motivo || (LUi.ok ? 'pesquisa sem restrição à Unidade' : 'sem resposta')), tipos: (LUi.tipos || []).map((t) => ({ tipo: t.tipo, papel: t.papel, n: (t.nomes || []).length, registros: t.registros, inativos: t.inativos || 0, foraDaUnidade: t.foraDaUnidade || 0, ok: t.ok, motivo: t.motivo || null, semCampoUnidade: !!t.semCampoUnidade, modo: t.modo || null, tentativas: t.tentativas || null })), restrita: LUi.restrita || null } : null;
  return { mags: [...mags.values()].map((m) => ({ ...m, fontes: [...m.fontes], juizos: [...m.juizos] })).sort((a, b) => b.procs - a.procs), leigos: fmtK(leigos), concs: fmtK(concs), leigosPerfis, usuariosAtos, listaRemessas, listaUsuarios, usuariosLista: LUusr,
    camposTela: (c.audiencias || []).flatMap((t) => (t.pessoas || []).map((ps) => ({ tela: t.texto, campo: ps.campo, rotulo: ps.rotulo, papel: ps.papel, qtd: ps.nomes.length }))) };
}

// Maiores litigantes: colunas "Autores Principais" e "Réus Principais" da coleta detalhada, por processo ativo distinto
const RX_PJ = /\b(LTDA|S\.?\s?A\.?|S\/A|EIRELI|EPP|MEI|BANCO|CIA|COMPANHIA|COOPERATIVA|ASSOCIA[CÇ][AÃ]O|INSTITUTO|SEGURADORA|SEGUROS|TELEF[OÔ]NICA|TELECOM|ENERGIA|SANEAMENTO|MUNIC[IÍ]PIO|ESTADO|UNI[AÃ]O|FAZENDA|CONDOM[IÍ]NIO|FUNDA[CÇ][AÃ]O|LIMITADA|SERVI[CÇ]OS|COM[EÉ]RCIO|IND[UÚ]STRIA|EMPREENDIMENTOS|PARTICIPA[CÇ][OÕ]ES|FINANCEIRA|CR[EÉ]DITO|PAGAMENTOS|INSTITUI[CÇ][AÃ]O|CONS[OÓ]RCIO|EDUCACIONAL|HOSPITAL|CL[IÍ]NICA|UNIMED|TELECOMUNICA|AIRLINES|LINHAS A[EÉ]REAS|TRANSPORTES|DISTRIBUIDORA|ADMINISTRADORA|INCORPORADORA|IMOBILI[AÁ]RIA|ME)\b/i;
const chaveParte = (s) => norm(s).replace(/\bs\s*[\/.]?\s*a\b\.?/g, ' sa').replace(/[.,\-\/()]/g, ' ').replace(/\s+/g, ' ').trim();
// v0.49: situação da parte que o eproc mostra junto do nome (ex.: "Citado e sem procurador"): não é parte; é contada à parte
const RX_SIT_PARTE = /^(n[ãa]o\s+)?(citad[oa]|intimad[oa]|notificad[oa])\b|\b(sem|com)\s+(procurador|advogad[oa]|defensor)\b|^revel\b|^aguardando\s+(cita|intima)/i;
const RX_SIT_SUFIXO = /\s*[-–(]\s*((n[ãa]o\s+)?(citad|intimad|notificad)\w*|(sem|com)\s+(procurador|advogad\w*))[^)]*\)?\s*$/i;
function partesDe(txt, sits) {
  const out = [];
  for (let x of String(txt || '').split(/\s*;\s*|\s\|\s/)) {
    x = x.replace(/^[\s;|]+/, '').replace(/\s+e outros?\.?$/i, '').replace(/\(?\d{3}\.?\d{3}\.?\d{3}-?\d{2}\)?|\(?\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\)?/g, '').replace(/\s+/g, ' ').trim();
    const suf = x.match(RX_SIT_SUFIXO);
    if (suf && x.length > suf[0].length + 2) { contaSit(sits, suf[0].replace(/^[\s\-–(]+|[)\s]+$/g, '')); x = x.slice(0, suf.index).trim(); }
    if (RX_SIT_PARTE.test(x)) { contaSit(sits, x); continue; }
    if (x.length > 2 && !/^(e outros?|outros?|-+|não informad\w*|sigilo\w*|segredo de justi\w*)$/i.test(x) && !/^[a-z_]+$/.test(x) && !RX_ROTULO_PARTE.test(x)) out.push(x);
  }
  return out;
}
const contaSit = (m, t) => { if (!m) return; const k = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); m.set(k, (m.get(k) || 0) + 1); };
// v0.30: avisos e dados complementares que o eproc mostra na célula das partes (não são partes)
const RX_ROTULO_PARTE = /manifesta\s+(o\s+)?(des)?interesse|autocomposi[cç]|concilia[cç][aã]o|justi[cç]a gratuita|assist[eê]ncia judici[aá]ria|^(autor|r[ée]u|parte|requerente|requerid[oa]|exequente|executad[oa])\s+(manifesta|preso|revel|menor|idos[oa]|com\b|sem\b|em\b|n[ãa]o\b|possui|deseja|requer|pede)|^(idos[oa]|prioridade|pessoa com defici|doen[cç]a grave|r[ée]u preso|menor de idade|incapaz)\b/i;
function maioresLitigantes(c) {
  const det = c.detalhes; if (!det || !det.porLocalizador) return null;
  const procs = new Map(), sits = new Map(); let colA = false, colR = false;
  for (const d of Object.values(det.porLocalizador)) {
    const cab = d.cab || [];
    const iA = cab.findIndex((h) => /^autor/i.test(String(h).trim())), iR = cab.findIndex((h) => /^r[ée]u/i.test(String(h).trim()));
    const iP = cab.findIndex((_, j) => proporcao(d.linhas, j, RX_CNJ) >= 0.6), iS = cab.findIndex((h) => /^situa/i.test(h));
    if (iA >= 0) colA = true; if (iR >= 0) colR = true;
    if (iA < 0 && iR < 0) continue;
    for (const r of d.linhas) {
      const p = ((r[iP] || '').match(RX_CNJ) || [])[0]; if (!p || procs.has(p)) continue;
      if (iS >= 0 && /baix|arquiv|elimin/i.test(r[iS] || '')) continue;
      procs.set(p, { a: iA >= 0 ? partesDe(r[iA], sits) : [], r: iR >= 0 ? partesDe(r[iR], sits) : [] });
    }
  }
  if (!colA && !colR) return { semColunas: true };
  const g = new Map();
  for (const [p, x] of procs) for (const [polo, lst] of [['a', x.a], ['r', x.r]]) for (const nome of new Set(lst)) {
    const k = chaveParte(nome); if (!k) continue;
    if (!g.has(k)) g.set(k, { nomes: new Map(), a: new Set(), r: new Set() });
    const o = g.get(k); o.nomes.set(nome, (o.nomes.get(nome) || 0) + 1); o[polo].add(p);
  }
  let lista = [...g.values()].map((o) => { const nome = [...o.nomes.entries()].sort((a, b) => b[1] - a[1])[0][0]; const todos = new Set([...o.a, ...o.r]);
    return { nome, pj: RX_PJ.test(nome), a: o.a.size, r: o.r.size, total: todos.size, procs: [...todos] }; }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  // texto que aparece nos dois polos e em mais de 25% dos processos não é parte: é rótulo da tela (ex.: aviso ou ícone da coluna)
  const rotulos = lista.filter((x) => x.a && x.r && x.total > procs.size * 0.25 && x.nome !== x.nome.toUpperCase());
  lista = lista.filter((x) => !rotulos.includes(x));
  const top10 = new Set(lista.slice(0, 10).flatMap((x) => x.procs));
  return { colA, colR, processos: procs.size, partes: lista.length, lista, top10procs: top10.size, rotulos: rotulos.map((x) => ({ nome: x.nome, total: x.total })), situacoes: [...sits.entries()].sort((a, b) => b[1] - a[1]),
    pjAtivo: lista.filter((x) => x.pj && x.a).reduce((s, x) => s + x.a, 0), pfAtivo: lista.filter((x) => !x.pj && x.a).reduce((s, x) => s + x.a, 0) };
}

const fmtD = (v) => v != null ? `${fmtN(v)} d` : '—';
function renderPessoas(M) {
  const TA = M.TA, PS = M.PS, LC = M.LC, card = $('#cardPessoas');
  if (!PS.leigos.length && !PS.concs.length && !(PS.leigosPerfis || []).length && !TA.leigo.geral.n && !TA.leigo.geral.pend && !(LC && LC.JL && LC.JL.total)) { card.hidden = true; return; }
  card.hidden = false;
  st.listas = st.listas || {};
  const per = LC.periodo ? `${brIso(LC.periodo.ini)} a ${brIso(LC.periodo.fim)}` : '';
  const somaL = (f) => LC.leigos.reduce((a, x) => a + (f(x) || 0), 0);
  const LUu = PS.listaUsuarios && PS.listaUsuarios.usada ? PS.listaUsuarios : null;   // v0.57
  // quem não está na Lista de Usuários (só em remessas, eventos, localizadores ou telas de audiência): pode ser ex-integrante ou de outra Unidade
  const foraLU = (arr) => { const n = arr.filter((x) => !x.fontes.some((f) => /^Lista de Usuários/.test(f))).length; return n ? ` · ${fmtN(n)} só por outras fontes (remessas, eventos, localizadores ou telas de audiência; pode ser ex-integrante ou de outra Unidade)` : ''; };
  const tiles = [
    ['Juízes leigos identificados', fmtN(PS.leigos.length), LUu ? `Lista de Usuários do eproc (${LUu.tipos.filter((t) => t.papel === 'leigo').map((t) => `${t.tipo}: ${fmtN(t.n)}`).join('; ') || 'sem tipo de juiz leigo'})${foraLU(PS.leigos)}` : PS.listaRemessas ? 'lista “Juiz leigo” do Relatório de remessas em aberto' : PS.leigos.length ? 'localizadores, telas de audiência e eventos' : 'nenhum nome encontrado'],
    ['Conciliadores identificados', fmtN(PS.concs.length), LUu ? `Lista de Usuários do eproc (${LUu.tipos.filter((t) => t.papel === 'conciliador').map((t) => `${t.tipo}: ${fmtN(t.n)}`).join('; ') || 'sem tipo de conciliador'})${foraLU(PS.concs)}` : PS.concs.length ? 'listas das telas de audiência (sem os juízes leigos)' : 'telas de audiência sem lista de conciliadores'],
    ...(LC.JL && LC.JL.total ? [['Atos do juiz leigo homologados', fmtN(LC.JL.homologados.length), `Área de Trabalho · ${brIso(LC.JL.ini)} a ${brIso(LC.JL.fim)} · ${fmtN(LC.JL.pendentes.length)} aguardando homologação`]] : []),
    ...(LC.projetosMinutas != null ? [['Projetos de sentença dos leigos juntados', fmtN(LC.projetosMinutas), `Estatística de Minutas · ${LC.minPeriodo ? LC.minPeriodo.ini + ' a ' + LC.minPeriodo.fim : ''}`]] : []),
    ...(LC.remOk ? [['Remessas em aberto aos leigos', fmtN(somaL((x) => x.rem && x.rem.n)), 'Relatório de remessas em aberto']] : []),
    ['Tempo médio com o juiz leigo (12 meses)', fmtD(TA.leigo.geral.media), TA.leigo.geral.n || TA.leigo.geral.pend ? `${fmtN(TA.leigo.geral.n)} devoluções · mediana ${fmtD(TA.leigo.geral.mediana)} · ${fmtN(TA.leigo.geral.pend)} remessas em aberto (média ${fmtD(TA.leigo.geral.pendMedia)})` : 'sem remessa ao leigo nos eventos lidos']
  ];
  $('#pessoasTiles').innerHTML = tiles.map(([l, v, s]) => `<div class="lg-et"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`).join('');
  $('#notaPessoas').innerHTML = `Nomes exibidos só neste navegador. ` +
    (LUu ? `<b>Fonte principal:</b> Lista de Usuários do eproc (consulta automática), tipos ${LUu.tipos.map((t) => `“${esc(t.tipo)}”`).join(' e ')}, restrita à Unidade (${esc(LUu.restrita)}); o tipo de usuário define o papel. `
      : PS.listaUsuarios ? `Lista de Usuários do eproc não usada: ${esc(PS.listaUsuarios.motivo || '')}.Enquanto isso, valem as demais fontes (remessas, telas de audiência, eventos). ` : '') + `<b>Quem é juiz leigo:</b> ${PS.listaRemessas ? 'as pessoas da lista “Juiz leigo” do Relatório de remessas em aberto; nas listas “leigo/conciliador” das telas de audiência, quem não está nessa lista fica como conciliador' : 'a lista “Juiz leigo” do Relatório de remessas em aberto ainda não foi lida (faça nova coleta); por enquanto, nomes em localizadores, telas de audiência e eventos'}. Se alguém estiver no grupo errado, ajuste na coluna “Papel” (fica só neste navegador). ` +
    `<b>Produção:</b> ${LC.ap ? `período da última apuração da produtividade (${per})` : 'clique em “Apurar no eproc” no card de produtividade para obter minutas e eventos do período'}.`;
  const sel = (x) => `<select class="sel-papel" data-papel-chave="${esc(x.chave)}" aria-label="Papel de ${esc(x.nome)}"><option value="leigo" ${x.papel === 'leigo' ? 'selected' : ''}>juiz(a) leigo(a)</option><option value="conciliador" ${x.papel === 'conciliador' ? 'selected' : ''}>conciliador(a)</option></select>`;
  const n = (v) => v == null ? '—' : fmtN(v);
  let h = htmlLeigosAT(LC);   // v1.23: fonte principal (Manual do Juiz Leigo)
  if (LC.leigos.length) {
    const nm = (x) => `${esc(x.nome)}<div class="nota">${esc(x.fontes.join('; '))}</div>`;
    h += `<h3 class="sub" style="margin-top:14px">Juízes leigos — conferência (Estatística de Minutas, eventos e remessas)</h3><div class="sx"><table><thead><tr><th>Nome · onde aparece</th><th class="r" title="Estatística de Minutas: minutas de sentença/projeto criadas pelo leigo e juntadas ao processo">Projetos de sentença juntados</th><th class="r">Outras minutas juntadas</th><th class="r" title="Relatório da Movimentação: eventos lançados pelo usuário">Eventos lançados · audiências</th><th class="r">Remessas em aberto · mais antiga</th><th class="r">Devoluções (12 meses) · tempo médio</th><th>Papel</th></tr></thead><tbody>${
      LC.leigos.map((x, i) => { if (x.rem && x.rem.procs) st.listas['pl' + i] = x.rem.procs;
        const rem = x.rem ? (x.rem.procs && x.rem.procs.length ? `<button type="button" class="btn btn-s btn-sec" data-copiar="pl${i}">${fmtN(x.rem.n)} · copiar</button>` : `<b>${fmtN(x.rem.n)}</b>`) + (x.rem.max != null ? ` · ${fmtD(x.rem.max)}` : '') : '—';
        return `<tr><td>${nm(x)}</td><td class="r"><b>${n(x.min && x.min.projetos)}</b></td><td class="r">${n(x.min && x.min.total - x.min.projetos)}</td><td class="r">${x.ev ? `${fmtN(x.ev.total)} · ${fmtN(x.ev.audiencias)}` : '—'}</td><td class="r">${rem}</td><td class="r">${x.tempo ? `${fmtN(x.tempo.n)} · ${fmtD(x.tempo.media)}` : '—'}</td><td>${sel(x)}</td></tr>`; }).join('')}</tbody></table></div>`;
    h += `<p class="nota">“—” = sem dado da fonte (minutas e eventos dependem da apuração da produtividade; remessas, do Relatório de remessas em aberto). Projetos de sentença juntados: minutas do tipo sentença ou PARECER DO JUIZ LEIGO criadas pelo leigo e anexadas ao processo, o que pressupõe a assinatura/homologação do togado (Lei 9.099/1995, art. 40); a data é a de criação da minuta.${!LC.remOk ? ' Remessas em aberto: a consulta automática não trouxe a tabela nesta coleta.' : ''}</p>`;
  } else h += '<p class="vazio">Nenhum juiz leigo identificado.</p>';
  // v1.01: conferência — juiz leigo sem projeto no período e com outros atos
  const spo = LC.leigos.filter((x) => x.semProjetoComOutrosAtos);
  if (spo.length) h += `<div class="aviso" style="margin-top:10px"><b>Juiz leigo sem projeto no período e com outros atos</b> (${esc(per)}): ${spo.map((x) => `${esc(x.nome)} — minutas juntadas ${n(x.min && x.min.total)}, das quais projetos ${n(x.min && x.min.projetos)}; eventos lançados ${n(x.ev && x.ev.total)}, dos quais “Proferida decisão por juiz leigo” ${n(x.ev && x.ev.projetos)}${x.ev && x.ev.top.length ? `; principais eventos: ${x.ev.top.slice(0, 4).map(([d, q]) => `${esc(corta(d, 50))} (${fmtN(q)})`).join('; ')}` : ''}`).join(' · ')}. Fontes: Estatística de Minutas e Relatório da Movimentação.</div>`;
  // v1.01: cadastro de juiz leigo com mais de um perfil — tratado como secretaria (critério da CGJ: juiz leigo efetivo tem um único perfil)
  if ((LC.perfis || []).length) h += `<h3 class="sub" style="margin-top:14px">Cadastro de juiz leigo com mais de um perfil no eproc — tratados como usuários da secretaria</h3><p class="nota">Critério: juiz leigo efetivo tem um único perfil de usuário no eproc. Estas pessoas aparecem como juiz leigo em alguma lista do eproc, mas têm mais de um perfil; por isso não entram como juízes leigos (nem nas remessas, projetos e homologações) e seus atos ficam com a secretaria. Para tratar alguém como juiz leigo mesmo assim, use o ajuste na última coluna (fica só neste navegador).</p><div class="sx"><table><thead><tr><th>Nome · onde aparece como juiz leigo</th><th>Perfis no eproc</th><th class="r">Minutas juntadas (projetos)</th><th class="r">Eventos lançados</th><th>Papel</th></tr></thead><tbody>${
    LC.perfis.map((x) => `<tr><td>${esc(x.nome)}<div class="nota">${esc(x.fontes.join('; '))}</div></td><td><b>${fmtN(x.perfis.n)}</b>${x.perfis.tipos.length ? ` · ${esc(x.perfis.tipos.join('; '))}` : ''}${x.perfis.siglas.length ? `<div class="nota">siglas: ${esc(x.perfis.siglas.join(', '))}${x.perfis.orgaos.length ? ` · órgãos: ${esc(x.perfis.orgaos.join(', '))}` : ''} · fonte: ${esc(x.perfis.fonte)}</div>` : `<div class="nota">fonte: ${esc(x.perfis.fonte)}</div>`}</td><td class="r">${x.min ? `${fmtN(x.min.total)} (${fmtN(x.min.projetos)})` : '—'}</td><td class="r">${x.ev ? fmtN(x.ev.total) : '—'}</td><td><select class="sel-papel" data-papel-chave="${esc(x.chave)}" aria-label="Papel de ${esc(x.nome)}"><option value="secretaria" selected>secretaria (critério de perfis)</option><option value="leigo">juiz(a) leigo(a)</option></select></td></tr>`).join('')}</tbody></table></div>`;
  if (LC.concs.length) h += `<h3 class="sub" style="margin-top:14px">Conciliadores</h3><div class="sx"><table><thead><tr><th>Nome · onde aparece</th><th class="r">Audiências realizadas (eventos)</th><th class="r">Eventos lançados</th><th class="r">Minutas juntadas</th><th>Papel</th></tr></thead><tbody>${
    LC.concs.map((x) => `<tr><td>${esc(x.nome)}<div class="nota">${esc(x.fontes.join('; '))}</div></td><td class="r"><b>${n(x.ev && x.ev.audiencias)}</b></td><td class="r">${n(x.ev && x.ev.total)}</td><td class="r">${n(x.min && x.min.total)}</td><td>${sel(x)}</td></tr>`).join('')}</tbody></table></div>`;
  else h += `<p class="nota">Conciliadores: ${PS.camposTela.length ? 'as listas de seleção lidas não trazem conciliadores.' : 'nenhuma lista de conciliadores foi encontrada nas telas de audiência lidas (Atribuição/Relatório de Audiências).'}</p>`;
  const cabT = (q) => `<thead><tr><th>${q}</th><th class="r">Devoluções (12 meses)</th><th class="r">Média</th><th class="r">Mediana</th><th class="r">Maior</th><th class="r">Em aberto</th><th class="r">Idade média em aberto</th></tr></thead>`;
  if (TA.leigo.porLeigo.length) h += `<h3 class="sub" style="margin-top:14px">Tempo com o juiz leigo (eventos dos processos lidos)</h3><div class="sx"><table>${cabT('Juiz(a) leigo(a)')}<tbody>${TA.leigo.porLeigo.map((x, i) => { st.listas['pcL' + i] = x.pendProcs || [];
      return `<tr><td>${esc(x.nome)}</td><td class="r">${fmtN(x.n)}</td><td class="r"><b>${fmtD(x.media)}</b></td><td class="r">${fmtD(x.mediana)}</td><td class="r">${fmtD(x.max)}</td><td class="r">${x.pend ? `<button type="button" class="btn btn-s btn-sec" data-copiar="pcL${i}">${fmtN(x.pend)} · copiar</button>` : '0'}</td><td class="r">${fmtD(x.pendMedia)}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="nota">Tempo do juiz leigo = de “Remetidos os Autos ao Juiz Leigo” até “Proferida decisão por juiz leigo” ou “Remetidos os Autos à Vara”.${TA.leigoPeloRelatorio ? ` Em ${fmtN(TA.leigoPeloRelatorio)} remessa(s) em aberto o evento não traz o nome do leigo; o nome veio do Relatório de remessas em aberto (coluna “Juiz Leigo”).` : ''}${TA.leigo.porLeigo.some((x) => /não identificado/.test(x.nome)) ? ' “Não identificado”: o evento de remessa é lançado pela secretaria, não traz o nome do leigo e o processo não está no Relatório de remessas em aberto lido.' : ''}</p>`;
  else if (TA.lidos) h += `<p class="nota" style="margin-top:10px">Nos eventos de ${fmtN(TA.lidos)} processo(s) lidos não há “Remetidos os Autos ao Juiz Leigo” nem “Proferida decisão por juiz leigo”: nesta Unidade o trabalho do leigo não aparece como evento próprio. Por isso a produção acima vem da Estatística de Minutas e do Relatório de remessas em aberto.</p>`;
  st.listas = st.listas || {};
  h += htmlNaoIdent(M, ((M.TA && M.TA.naoIdent) || []).filter((x) => x.tabela === TABELA_NI_LEIGO), 'naoIdentLeigo');   // v0.53: casos do juiz leigo ficam aqui
  $('#pessoasCorpo').innerHTML = avisoRemessasIncompletas(M.RM) + h;
  renderTemposMag(M);
}
// Casos “— (não identificado)”: lista para conferência (números só no painel local)
const TABELA_NI_LEIGO = 'Tempo com o juiz leigo';
function htmlNaoIdent(M, NI, chave) {
  if (!NI.length) return '';
  const RM = M.RM && M.RM.ok && M.RM.mapa ? M.RM.mapa : new Map();
  st.listas[chave] = [...new Set(NI.map((x) => x.p))];
  const dd = (d) => d ? d.toLocaleDateString('pt-BR') : '—';
  return `<details style="margin-top:14px" ${NI.length <= 60 ? 'open' : ''}><summary><b>Casos “— (não identificado)”</b> · ${fmtN(NI.length)} ocorrência(s) em ${fmtN(st.listas[chave].length)} processo(s)</summary><div class="in">
      <p class="nota">Lista para conferência no eproc. “Valor lido” é exatamente o que veio da capa ou da coluna “Usuário” dos eventos (fica só neste navegador). <button type="button" class="btn btn-s btn-sec" data-copiar="${chave}">copiar números</button></p>
      <div class="sx"><table><thead><tr><th>Processo</th><th>Tabela</th><th>Início</th><th>Fim</th><th>Evento</th><th>Valor lido no eproc</th><th>Motivo provável</th>${RM.size ? '<th>Pelo Relatório de remessas</th>' : ''}</tr></thead><tbody>${
      NI.map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${esc(x.tabela)}</td><td>${dd(x.ini)}</td><td>${x.aberta ? 'em aberto' : dd(x.fim)}</td><td class="ev">${esc(x.ev)}</td><td>${esc(x.lido || '(vazio)')}</td><td>${esc(x.motivo)}</td>${RM.size ? `<td>${esc(RM.get(x.p) || '—')}</td>` : ''}</tr>`).join('')}</tbody></table></div></div></details>`;
}
// v0.42: tempos de conclusão e conferências dos magistrados (saíram do card de pessoas e ficam no card de produtividade)
function renderTemposMag(M) {
  const TA = M.TA, PS = M.PS, el = $('#magTempos');
  if (!el) return;
  if (!PS.mags.length && !TA.lidos) { el.innerHTML = ''; return; }
  st.listas = st.listas || {};
  const tiles = [
    ['Magistrados identificados', fmtN(PS.mags.length), PS.mags.length ? 'pela capa dos processos lidos e telas do eproc' : 'nenhum nos dados lidos'],
    ['Tempo médio da conclusão ao ato (eventos, 12 meses)', fmtD(TA.conc.geral.media), TA.conc.geral.n ? `${fmtN(TA.conc.geral.n)} atos · mediana ${fmtD(TA.conc.geral.mediana)} · ${fmtN(TA.conc.geral.pend)} conclusões em aberto (média ${fmtD(TA.conc.geral.pendMedia)})` : 'sem ato após conclusão nos eventos lidos']
  ];
  if (TA.homolog.geral.n) tiles.push(['Homologação do projeto do leigo', fmtD(TA.homolog.geral.media), `${fmtN(TA.homolog.geral.n)} homologações · mediana ${fmtD(TA.homolog.geral.mediana)}`]);
  const tilesH = tiles.map(([l, v, s]) => `<div class="lg-et"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`).join('');
  const nota = `Nomes exibidos só neste navegador. Tempos calculados pelos eventos de ${fmtN(TA.lidos)} processo(s) lidos (conclusos, com juiz leigo e em audiência; os lidos ficam guardados e a amostra cresce a cada coleta). ` +
    `Tempo da conclusão ao ato = do evento “Conclusos para …” até o primeiro ato do magistrado (conclusões já resolvidas; não confundir com o tempo no localizador de conclusão nem com o tempo na situação de conclusão, que são retratos das conclusões em aberto hoje) (despacho, decisão, sentença, homologação, extinção etc.); o cancelamento da conclusão zera o tempo (conta da nova conclusão), a retificação da conclusão não zera (vale a primeira conclusão)${TA.canceladas || TA.retificadas ? ` — nos eventos lidos: ${fmtN(TA.canceladas)} cancelamento(s) e ${fmtN(TA.retificadas)} retificação(ões) de conclusão` : ''}${TA.paraLeigo ? ` e ${fmtN(TA.paraLeigo)} conclusão(ões) seguida(s) de remessa ao juiz leigo não entram na conta` : ''}. ` +
    `Tempo do juiz leigo = de “Remetidos os Autos ao Juiz Leigo” até “Proferida decisão por juiz leigo” ou “Remetidos os Autos à Vara”. Média e mediana consideram atos dos últimos 12 meses; “em aberto” = conclusões/remessas ainda sem ato, com a idade em dias corridos até hoje. ` +
    `Média = soma dos dias de todos os casos dividida pelo número de casos; mediana = valor do meio quando os casos são ordenados (metade abaixo, metade acima). Quando a média é bem maior que a mediana, poucos casos muito demorados estão puxando a média para cima — a mediana mostra o tempo típico; a média e o “maior” mostram o peso dos atrasos. ` +
    `Atribuição ao magistrado: pela capa do processo (magistrado atual)${TA.comUsuario ? '; há também a tabela pelo usuário que lançou o ato' : '; a tabela de eventos lida não trouxe a coluna “Usuário”, então o ato não pode ser atribuído a quem o assinou'}.`;
  const lp = (k, ps, rot) => { st.listas[k] = ps; return ps.length ? `<button type="button" class="btn btn-s btn-sec" data-copiar="${k}">${rot || fmtN(ps.length)} · copiar</button>` : '0'; };
  const linhaT = (x, i, pref) => `<tr><td>${esc(x.nome)}${x.juizo ? `<div class="nota">${esc(x.juizo)}</div>` : ''}</td><td class="r">${fmtN(x.n)}</td><td class="r"><b>${fmtD(x.media)}</b></td><td class="r">${fmtD(x.mediana)}</td><td class="r">${fmtD(x.max)}</td>
    <td class="r">${lp(pref + i, x.pendProcs || [], fmtN(x.pend))}</td><td class="r">${fmtD(x.pendMedia)}</td><td>${esc((x.porTipo || []).map((t) => `${t.t}: ${t.n} (${fmtD(t.media)})`).join('; '))}</td></tr>`;
  const cabT = (q) => `<thead><tr><th>${q}</th><th class="r">Atos (12 meses)</th><th class="r">Média</th><th class="r">Mediana</th><th class="r">Maior</th><th class="r">Em aberto</th><th class="r">Idade média em aberto</th><th>Por tipo de conclusão</th></tr></thead>`;
  const lista = (titulo, itens, extra) => itens.length ? `<h3 class="sub">${titulo}</h3><div class="sx"><table><thead><tr><th>Nome</th><th>Onde aparece</th>${extra ? `<th>${extra[0]}</th>` : ''}</tr></thead><tbody>${
    itens.map((x) => `<tr><td>${esc(x.nome)}</td><td>${esc(x.fontes.join('; '))}</td>${extra ? `<td>${esc(extra[1](x))}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '';
  let h = `<h3 class="sub" style="margin-top:18px">Magistrados e tempo de conclusão (eventos dos processos lidos)</h3><p class="nota">${esc(nota)}</p><div class="lg-etapas">${tilesH}</div>`;
  h += lista('Magistrados', PS.mags, ['Juízo / função · processos lidos', (m) => [m.juizos.join('; '), m.papel, m.procs ? `${m.procs} processo(s)` : ''].filter(Boolean).join(' · ')]);
  if (!PS.mags.length) h += '<p class="vazio">Nenhum magistrado identificado: a leitura dos eventos (capa dos processos) ainda não foi feita.</p>';
  if (TA.conc.porMag.length) h += `<h3 class="sub" style="margin-top:14px">Tempo de conclusão por magistrado (indicado no evento de conclusão ou, sem ele, na capa do processo)</h3><div class="sx"><table>${cabT('Magistrado(a)')}<tbody>${TA.conc.porMag.map((x, i) => linhaT(x, i, 'pcM')).join('')}</tbody></table></div>`;
  // v0.56: o mesmo tempo visto pela Área de Trabalho de Minutas (apuração da produtividade do período escolhido)
  if (M.AT && (M.AT.mags.length || (M.AT.A && M.AT.A.processos.length))) {
    const AT = M.AT, A = AT.A || {};
    const linhasAT = AT.mags.map((x) => { const ind = (A.porInd || []).find((y) => y.cod === x.cod || mesmoNome(y.nome, x.nome));
      return `<tr><td>${esc(x.nome)}</td><td class="r">${fmtN(x.total)}</td><td class="r">${x.B.n ? `<b>${fmtD(x.B.media)}</b>` : '—'}</td><td class="r">${fmtD(x.B.mediana)}</td><td class="r">${ind ? fmtN(ind.ps.length) : '0'}</td><td class="r">${ind ? fmtD(ind.D.media) : '—'}</td><td class="r">${ind ? fmtD(ind.D.mediana) : '—'}</td></tr>`; }).join('');
    h += `<h3 class="sub" style="margin-top:14px">Pela Área de Trabalho de Minutas (${brIso(AT.ini)} a ${brIso(AT.fim)})</h3><p class="nota">Outra fonte para o mesmo tema, para cruzamento: “criação → assinatura” = dias entre a criação da minuta e a data do status (assinada ou anexada), das minutas assinadas no período; “conclusos com minuta” = processos hoje em situação de conclusão que têm minuta, pelo assinante indicado da minuta pendente, com os dias na situação informados pelo eproc (retrato de ${A.em ? new Date(A.em).toLocaleString('pt-BR') : '—'}). Não mede o mesmo intervalo do tempo de conclusão pelos eventos (conclusão → ato).</p>
      <div class="sx"><table><thead><tr><th>Magistrado(a)</th><th class="r">Minutas assinadas</th><th class="r">Criação → assinatura: média</th><th class="r">Mediana</th><th class="r">Conclusos com minuta</th><th class="r">Dias na situação: média</th><th class="r">Mediana</th></tr></thead><tbody>${linhasAT || '<tr><td colspan="7" class="vazio">Nenhum magistrado nas minutas assinadas do período.</td></tr>'}</tbody></table></div>`;
  }
  if (TA.conc.porUsuario.length) h += `<details style="margin-top:8px"><summary>Pelo usuário que lançou o ato no eproc (${fmtN(TA.conc.porUsuario.length)})</summary><div class="in"><div class="sx"><table>${cabT('Usuário do evento')}<tbody>${TA.conc.porUsuario.map((x, i) => linhaT(x, i, 'pcU')).join('')}</tbody></table></div></div></details>`;
  if (TA.conc.porTipo.length) h += `<h3 class="sub" style="margin-top:14px">Tempo de conclusão por tipo</h3><div class="sx"><table><thead><tr><th>Conclusão para</th><th class="r">Atos (12 meses)</th><th class="r">Média</th><th class="r">Mediana</th><th class="r">Em aberto</th><th class="r">Idade média em aberto</th></tr></thead><tbody>${
    TA.conc.porTipo.map((x) => `<tr><td>${esc(x.t)}</td><td class="r">${fmtN(x.n)}</td><td class="r"><b>${fmtD(x.media)}</b></td><td class="r">${fmtD(x.mediana)}</td><td class="r">${fmtN(x.pend)}</td><td class="r">${fmtD(x.pendMedia)}</td></tr>`).join('')}</tbody></table></div>`;
  if (TA.homolog.porMag.length && TA.homolog.geral.n) h += `<h3 class="sub" style="margin-top:14px">Homologação dos projetos do juiz leigo, por magistrado</h3><div class="sx"><table>${cabT('Magistrado(a)')}<tbody>${TA.homolog.porMag.map((x, i) => linhaT(x, i, 'pcH')).join('')}</tbody></table></div>`;
  // v0.56: conclusões que não entram na conta do magistrado atual (redistribuição; processo fora dos ativos da Unidade)
  const H = TA.concHerdadas || [], FA = TA.concForaAtivos || [];
  if (H.length || FA.length) {
    const dt = (d) => d ? d.toLocaleDateString('pt-BR') : '—';
    h += `<details style="margin-top:14px" ${H.length + FA.length <= 40 ? 'open' : ''}><summary><b>Conclusões fora da conta dos magistrados desta Unidade</b> · ${fmtN(H.length + FA.length)} processo(s)</summary><div class="in">` +
      (H.length ? `<p class="nota"><b>Situação de conclusão anterior à redistribuição</b> (${fmtN(H.length)}): fato — o eproc mostra situação de conclusão, mas nos eventos a última conclusão é anterior à redistribuição do processo e não há conclusão lançada depois dela. A situação veio com o processo; a conclusão foi aberta para o juízo anterior. Não entra no tempo nem nos “em aberto” dos magistrados desta Unidade. Sugestão: conferir se o processo precisa ser concluso ao magistrado atual. ${lp('concHerdTA', H.map((x) => x.p), 'Copiar números')}</p>
        <div class="sx"><table><thead><tr><th>Processo</th><th>Situação no eproc</th><th>Última conclusão</th><th>Redistribuição</th></tr></thead><tbody>${H.map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${esc(x.situacao || '—')}</td><td>${dt(x.ini)}</td><td>${dt(x.redist)}</td></tr>`).join('')}</tbody></table></div>` : '') +
      (FA.length ? `<p class="nota"><b>Conclusão aberta nos eventos, mas o processo não está entre os ativos da Unidade</b> no Relatório Geral (${fmtN(FA.length)}): baixado, remetido ou redistribuído depois da leitura dos eventos. Não entra na conta. ${lp('concForaTA', FA.map((x) => x.p), 'Copiar números')}</p>` : '') + '</div></details>';
  }
  // v0.53: casos do juiz leigo saem deste quadro (só magistrados); aparecem no quadro dos juízes leigos e conciliadores
  h += htmlNaoIdent(M, (TA.naoIdent || []).filter((x) => x.tabela !== TABELA_NI_LEIGO), 'naoIdent');
  // v0.30: cancelamento de conclusão seguido de nova conclusão
  if (TA.reconc && TA.reconc.length) {
    st.listas.reconc = [...new Set(TA.reconc.map((x) => x.p))];
    const dh = (d) => d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
    h += `<details style="margin-top:14px" open><summary><b>Conclusão cancelada e enviada de novo à conclusão</b> · ${fmtN(TA.reconc.length)} caso(s) <span class="pill no">atenção</span></summary>
      <p class="nota">Fato: o eproc registra o cancelamento da conclusão e, em até ${LIM_RECONC} dias e sem ato do magistrado entre eles, nova conclusão. O cancelamento zera a contagem do tempo de conclusão; a nova conclusão logo em seguida diminui o tempo aferido sem que o ato tenha sido praticado. Pode haver motivo legítimo (ex.: conclusão lançada para o magistrado errado, que deveria ter sido retificada), por isso cada caso deve ser conferido no eproc. ${lp('reconc', st.listas.reconc, 'Copiar números')}</p>
      <div class="sx"><table><thead><tr><th>Processo</th><th>Conclusão original</th><th>Cancelada em</th><th>Nova conclusão</th><th class="r">Dias zerados</th><th class="r">Intervalo</th><th class="r">Tempo pelo eproc</th><th class="r">Tempo desde a original</th><th>Cancelada por</th><th>Situação</th></tr></thead><tbody>${
      TA.reconc.map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${dh(x.iniOrig)}</td><td>${dh(x.cancelEm)}</td><td>${dh(x.nova)}</td><td class="r"><b>${fmtN(x.diasZerados)}</b></td><td class="r">${x.intervaloH < 48 ? fmtN(x.intervaloH) + ' h' : fmtN(Math.round(x.intervaloH / 24)) + ' d'}</td><td class="r">${fmtN(x.diasPeloEproc)} d</td><td class="r"><b>${fmtN(x.diasDesdeOriginal)} d</b></td><td>${esc(x.usrCancel || '—')}</td><td>${x.emAberto ? 'ainda concluso' : 'ato proferido'}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  el.innerHTML = h;
}

function renderLitigantes(M) {
  const G = M.LG, card = $('#cardLitig');
  if (!G) { card.hidden = true; return; }
  card.hidden = false;
  if (G.semColunas) { $('#notaLitig').textContent = 'A coleta detalhada não trouxe as colunas “Autores Principais” e “Réus Principais”. Atualize a coleta com a v0.14.'; $('#litigTiles').innerHTML = ''; $('#tabLitig').innerHTML = ''; return; }
  const top = G.lista.slice(0, 25);
  $('#litigTiles').innerHTML = [
    ['Processos ativos analisados', fmtN(G.processos), 'processos distintos da coleta detalhada'],
    ['Partes distintas', fmtN(G.partes), 'nos polos ativo e passivo (partes principais)'],
    ['10 maiores litigantes', fmtN(G.top10procs), `${pct(G.top10procs, G.processos)} dos processos ativos têm pelo menos um deles`]
  ].map(([l, v, s]) => `<div class="lg-et"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`).join('');
  $('#notaLitig').textContent = 'Fonte: colunas “Autores Principais” e “Réus Principais” da Lista de Processos por Localizador (só as partes principais que o eproc mostra na lista). ' +
    (G.situacoes && G.situacoes.length ? `Situações das partes lidas na célula e não contadas como parte: ${G.situacoes.map(([t, n]) => `“${t}” (${fmtN(n)})`).join('; ')}. ` : '') +
    (G.rotulos.length ? `Textos desconsiderados por não serem partes (aparecem nos dois polos de mais de 25% dos processos): ${G.rotulos.map((x) => `“${x.nome}” (${fmtN(x.total)})`).join('; ')}. ` : '') +
    'Nomes iguais com pontuação diferente (S.A., S/A) são agrupados; grafias diferentes da mesma empresa (ex.: com e sem “Ltda”) podem aparecer separadas. Tipo de pessoa estimado pelo nome. Nomes exibidos só neste navegador.';
  $('#tabLitig').innerHTML = `<thead><tr><th>#</th><th>Parte</th><th>Tipo (estimado)</th><th class="r">Polo ativo</th><th class="r">Polo passivo</th><th class="r">Processos</th><th class="r">% dos ativos</th><th></th></tr></thead><tbody>${top.map((x, i) => {
    st.listas['lit' + i] = x.procs;
    return `<tr><td>${i + 1}</td><td>${esc(x.nome)}</td><td>${x.pj ? 'pessoa jurídica / ente' : 'pessoa física (provável)'}</td><td class="r">${fmtN(x.a)}</td><td class="r">${fmtN(x.r)}</td><td class="r"><b>${fmtN(x.total)}</b></td><td class="r">${pct(x.total, G.processos)}</td><td><button type="button" class="btn btn-s btn-sec" data-copiar="lit${i}">copiar números</button></td></tr>`; }).join('')}</tbody>`;
}

/* ---------- v0.15: conferência cruzada dos números (localizadores × colunas da lista × eventos × telas do eproc) ---------- */
function conferenciaCruzada(c, M) {
  const linhas = [];
  const add = (ind, fontes, status, obs, lista) => linhas.push({ ind, fontes: fontes.filter((f) => f[1] != null && f[1] !== ''), status, obs, lista: lista || [] });
  const D = processosDetalhados(c);
  const porP = new Map();
  for (const x of D) {
    if (!x.p) continue;
    if (!porP.has(x.p)) porP.set(x.p, { p: x.p, aut: paraData(x.aut), sit: x.sit, juizo: x.juizo, dataAud: x.audTxt ? (dataHora(x.audTxt) || x.dataAud) : x.dataAud, locs: new Set() });
    porP.get(x.p).locs.add(x.loc);
  }
  const ev = st.ev || {}, lidos = Object.keys(ev);
  // 1. Processos ativos
  const rgCap = st.cap && st.cap.relatorio_geral_listar, rgAuto = c.relGeral && c.relGeral.ativos && c.relGeral.ativos.registros;
  const vals = [['Pesquisa da Lista de Processos por Localizador (localizadores do órgão, operador OU)', c.ativos && c.ativos.ok ? c.ativos.registros : null],
    ['Processos distintos lidos na coleta detalhada, sem baixados', M.A.det],
    ['Relatório Geral (tela gerada por você nesta aba)', rgCap && rgCap.registros != null ? rgCap.registros : null],
    ['Relatório Geral (consulta automática)', rgAuto != null ? rgAuto : null],
    ['Relatório Geral por Situação (soma das situações, sem baixa)', M.S && M.S.fonte === 'rg' ? M.S.ativos : null]];
  const nums = vals.map((v) => v[1]).filter((v) => v != null);
  const dif = nums.length > 1 ? Math.max(...nums) - Math.min(...nums) : null;
  add('Processos ativos', vals, nums.length < 2 ? 'na' : dif <= Math.max(1, M.A.inativos || 0) ? 'ok' : 'div',
    nums.length < 2 ? 'Só uma fonte disponível nesta coleta (o Relatório Geral não respondeu).'
      : dif === 0 ? 'As fontes coincidem.' : dif <= Math.max(1, M.A.inativos || 0) ? `Diferença de ${fmtN(dif)}, explicada por ${fmtN(M.A.inativos)} processo(s) baixado(s) ainda em localizador.` : `Diferença de ${fmtN(dif)} entre as fontes.`);
  // 2. Soma dos localizadores × linhas lidas
  // v1.10: com filtro de competência as linhas lidas são só das competências escolhidas e os totais da tela são de todas (Irati, coletor 66)
  if (c.detalhes && c.filtroCompetencia) {
    add('Processos por localizador (soma)', [['Esperado nos localizadores pesquisados (todas as competências)', Object.values(c.detalhes.porLocalizador).reduce((a, d) => a + d.qtd, 0)], ['Processos das competências escolhidas', c.detalhes.total]], 'na',
      'Conferência não aplicável com filtro de competência: os totais da tela incluem todas as competências. Para conferir, faça a coleta sem filtro.');
  } else if (c.detalhes) {
    const falt = Object.entries(c.detalhes.porLocalizador).filter(([, d]) => d.linhas.length < d.qtd);
    const esp = Object.values(c.detalhes.porLocalizador).reduce((a, d) => a + d.qtd, 0);
    add('Processos por localizador (soma)', [['Total informado na tela Localizadores do Órgão', M.L ? M.L.itens.reduce((a, [, q]) => a + q, 0) : null], ['Esperado nos localizadores pesquisados', esp], ['Linhas lidas na Lista de Processos', c.detalhes.total]],
      !falt.length ? 'ok' : (esp - c.detalhes.total) <= Math.max(5, esp * 0.005) ? 'atencao' : 'div', (falt.length ? `${fmtN(falt.length)} localizador(es) com menos linhas que o total informado: ${falt.slice(0, 6).map(([n, d]) => `${nomeLoc(n)} (${d.linhas.length}/${d.qtd})`).join('; ')}${falt.length > 6 ? '…' : ''}. Diferença de ${fmtN(esp - c.detalhes.total)} linha(s), compatível com movimentação durante a leitura.` : 'Todos os localizadores pesquisados trouxeram o número de processos informado.') +
      (M.L && M.L.itens.reduce((a, [, q]) => a + q, 0) > esp ? ` A tela Localizadores do Órgão soma ${fmtN(M.L.itens.reduce((a, [, q]) => a + q, 0) - esp)} a mais porque inclui localizadores que não são pesquisados na lista (de sistema ou sem acesso pela pesquisa).` : ''));
  }
  // 3. Data de autuação: coluna da lista × capa do processo × primeiro evento
  let cmp = 0, igual = 0, evAntes = 0; const difA = [], antes = [];
  for (const p of lidos) {
    const x = porP.get(p), e = ev[p]; if (!x || !x.aut) continue;
    const capa = paraData(e.aut);
    if (capa) { cmp++; if (capa.getTime() === x.aut.getTime()) igual++; else difA.push(p); }
    const pe = e.ev && e.ev[0] ? paraData(e.ev[0][0]) : null;
    if (pe && (x.aut - pe) / 864e5 > 30) { evAntes++; antes.push(p); }
  }
  if (cmp) add('Data de autuação', [['Coluna “Data de Autuação” × capa do processo (processos com eventos lidos)', `${fmtN(igual)} iguais de ${fmtN(cmp)}`], ['Processos com evento mais de 30 dias anterior à autuação', fmtN(evAntes)]],
    difA.length ? 'div' : evAntes ? 'atencao' : 'ok',
    (difA.length ? `${fmtN(difA.length)} com data diferente entre a lista e a capa. ` : 'A lista e a capa trazem a mesma data. ') +
    (evAntes ? `${fmtN(evAntes)} processo(s) têm eventos anteriores à data de autuação; nesses casos a “idade” calculada pela autuação fica menor que a real (possível redistribuição ou migração de sistema — a confirmar).` : 'Nenhum evento anterior à autuação nos processos lidos.'), [...difA, ...antes]);
  // 4. Juízo: coluna × capa
  const jCol = new Set(D.map((x) => x.juizo).filter(Boolean)), jCapa = new Set(Object.values(ev).map((e) => juizoCapa(e.juizo)).filter(Boolean));
  if (jCol.size || jCapa.size) add('Juízo', [['Valores na coluna “Juízo” da lista', jCol.size ? `${fmtN(jCol.size)} (${[...jCol].slice(0, 3).join('; ')})` : null], ['Valores na capa dos processos lidos', jCapa.size ? `${fmtN(jCapa.size)} (${[...jCapa].slice(0, 3).join('; ')})` : null], ['Opções de Órgão/Juízo no Relatório Geral', c.relGeral && c.relGeral.opcoesOrgao ? fmtN(c.relGeral.opcoesOrgao.length) : null]],
    jCol.size === jCapa.size || !jCapa.size || !jCol.size ? 'ok' : 'atencao', jCol.size > 1 || jCapa.size > 1 ? 'Há processos em mais de um juízo (titular e auxiliar/substituto): veja o cartão de conclusões.' : 'Todos os processos lidos estão em um único juízo; não há indício de juízo auxiliar com processos neste acervo.');
  // 5. Audiências: localizador × coluna “Data Audiência Próxima” × evento de designação
  const aguarda = new Set(); for (const l of M.audLocs) if (esperadoAud(l.nome) === 'aguarda') for (const x of l.procs) aguarda.add(x.p);
  const semData = [...aguarda].filter((p) => { const x = porP.get(p); return !x || !x.dataAud || x.dataAud < HOJE; });
  let ambos = 0, mesma = 0; const difD = [];
  for (const p of lidos) { const x = porP.get(p), a = audPorEventos(p); if (!x || !x.dataAud || !a || !a.marcada || a.sit !== 'designada') continue; ambos++; if (Math.abs(a.marcada - x.dataAud) < 864e5) mesma++; else difD.push(p); }
  if (aguarda.size) add('Audiências designadas', [['Processos em localizador de “aguardar audiência”', fmtN(aguarda.size)], ['… sem data futura na coluna “Data Audiência Próxima”', fmtN(semData.length)], ['Data da coluna × data do evento de designação (processos lidos)', ambos ? `${fmtN(mesma)} iguais de ${fmtN(ambos)}` : null]],
    semData.length || difD.length ? 'div' : 'ok', `${semData.length ? `${fmtN(semData.length)} processo(s) aguardam audiência pelo localizador mas não têm data futura na lista. ` : ''}${difD.length ? `${fmtN(difD.length)} com data diferente entre a lista e o evento. ` : ''}${!semData.length && !difD.length ? 'Localizador, coluna e eventos coincidem.' : ''}`, [...semData, ...difD]);
  // 6. Conclusos: localizador de gabinete × coluna “Situação” × conclusão em aberto pelos eventos
  const gab = new Set(porTipoAto(M.concLocs).flatMap((t) => t.procs.map((p) => p.p)));
  const sitConc = new Set([...porP.values()].filter((x) => /conclus/i.test(x.sit)).map((x) => x.p));
  const abertasC = new Set(M.TA ? M.TA.conc.porMag.flatMap((x) => x.pendProcs) : []);
  const gabLidos = [...gab].filter((p) => ev[p]);
  const gabSemAberta = gabLidos.filter((p) => !abertasC.has(p));
  const abertaForaGab = [...abertasC].filter((p) => !gab.has(p) && porP.has(p));
  const locsFora = {}; for (const p of abertaForaGab) for (const l of porP.get(p).locs) locsFora[nomeLoc(l)] = (locsFora[nomeLoc(l)] || 0) + 1;
  M.CFx = { abertaForaGab, gabSemAberta, locsFora, semDataAud: semData };
  const pSit = M.TA && M.TA.concPelaSituacao;   // v0.51: situação processual do eproc prevalece
  if (gab.size || abertasC.size || pSit) add('Processos conclusos', [
      ...(pSit ? [['Situação de conclusão no eproc (dado primário), por processo', fmtN(M.TA.concSitTotal)]] : []),
      ...(pSit && (M.S.porGrupo.conclusao || 0) !== M.TA.concSitTotal ? [['… total do resumo por situação (Relatório Geral)', fmtN(M.S.porGrupo.conclusao || 0)]] : []),
      ['Em localizador de gabinete', fmtN(gab.size)], ['… com eventos lidos', fmtN(gabLidos.length)],
      [pSit ? '… sem situação de conclusão no eproc' : '… sem conclusão em aberto nos eventos (ato já proferido ou sem evento de conclusão)', fmtN(gabSemAberta.length)],
      [pSit ? 'Situação de conclusão no eproc, fora de localizador de gabinete' : 'Conclusão em aberto pelos eventos fora de localizador de gabinete', fmtN(abertaForaGab.length)],
      ...(pSit && (M.TA.concHerdadas || []).length ? [['… com a última conclusão anterior à redistribuição (situação veio com o processo; fora da conta dos magistrados)', fmtN(M.TA.concHerdadas.length)]] : []),
      ...(pSit ? [['“Conclusos para …” sem ato reconhecido nos eventos, mas sem situação de conclusão (não contados como conclusos)', fmtN(M.TA.concSemSituacao.length)]]
        : [['Com situação “CONCLUSÃO” na coluna da lista', sitConc.size ? fmtN(sitConc.size) : 'nenhum (a unidade usa “MOVIMENTO”)']])],
    gabSemAberta.length || abertaForaGab.length ? 'div' : 'ok',
    (pSit ? 'Conclusos contados pela situação processual do eproc (prevalece sobre localizadores e eventos). ' : '') +
    `${gabSemAberta.length ? `${fmtN(gabSemAberta.length)} processo(s) em localizador de gabinete sem ${pSit ? 'situação de conclusão no eproc' : 'conclusão em aberto nos eventos'}. ` : ''}` +
    `${abertaForaGab.length ? `${fmtN(abertaForaGab.length)} processo(s) ${pSit ? 'com situação de conclusão' : 'com “Conclusos para …” sem ato posterior'}, mas fora de localizador de gabinete; estão em: ${Object.entries(locsFora).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, q]) => `${n} (${q})`).join('; ')}. ` : ''}` +
    `${!gabSemAberta.length && !abertaForaGab.length ? 'Localizadores de gabinete e eventos de conclusão coincidem.' : ''}`, [...gabSemAberta, ...abertaForaGab]);
  // 7. Juiz leigo: localizador × eventos
  const comL = new Set(M.leigoLocs.filter((x) => x.est === 'com').flatMap((x) => x.procs.map((p) => p.p)));
  const remSis = M.L ? (M.L.itens.find(([n]) => /^remetidos juiz leigo/i.test(nomeLoc(n))) || [])[1] : null;
  const abertasEv = M.TA ? M.TA.leigo.porLeigo.flatMap((x) => x.pendProcs) : [];
  const evSemLoc = abertasEv.filter((p) => !comL.has(p)), locSemEv = [...comL].filter((p) => ev[p] && !abertasEv.includes(p));
  if (comL.size || abertasEv.length) add('Processos com o juiz leigo', [['Em localizador “com o juiz leigo”', fmtN(comL.size)], ['Localizador de sistema “REMETIDOS JUIZ LEIGO”', remSis != null ? fmtN(remSis) : null], ['Remessas sem devolução pelos eventos (processos lidos)', fmtN(abertasEv.length)]],
    evSemLoc.length || locSemEv.length ? 'div' : 'ok', `${fmtN(evSemLoc.length)} com remessa em aberto pelos eventos fora do localizador do leigo; ${fmtN(locSemEv.length)} no localizador do leigo cujos eventos não mostram remessa em aberto.`, [...evSemLoc, ...locSemEv]);
  // 7b. Relatório de remessas em aberto × localizador do leigo × eventos
  const RM = M.RM;
  if (RM && RM.ok) add('Remessas em aberto ao juiz leigo', [['Relatório de remessas em aberto', fmtN(RM.total)], ['Em localizador “com o juiz leigo”', fmtN(RM.qtdCom)], ['Remessas sem devolução pelos eventos (processos lidos)', fmtN(abertasEv.length)], ['Só no relatório / só no localizador (lidos)', `${fmtN(RM.soRelatorio.length)} / ${fmtN(RM.soLocalizador.length)}`]],
    RM.soRelatorio.length || RM.soLocalizador.length ? 'div' : 'ok', RM.soRelatorio.length || RM.soLocalizador.length ? 'O relatório de remessas e os localizadores do leigo não coincidem: veja “Determinações e recomendações à Unidade”.' : 'O relatório de remessas e os localizadores do leigo coincidem.', [...RM.soRelatorio, ...RM.soLocalizador]);
  // 5b. v0.46: pauta do Relatório de Audiências (dado primário) × localizadores × coluna “Data Audiência Próxima”
  const P = M.P;
  if (P && P.primaria) {
    const nDiv = P.aguardaSemPauta.length + P.semLocAud.length + P.dataDif.length;
    add('Pauta de audiências × localizadores', [['Relatório de Audiências: audiências futuras designadas', fmtN(P.itens.length)], ['… processos distintos', fmtN(P.procs.size)],
      ['Em localizador de “aguardar audiência”', fmtN(aguarda.size)], ['… sem audiência futura no relatório', fmtN(P.aguardaSemPauta.length)],
      ['Na pauta, mas em nenhum localizador de audiência', fmtN(P.semLocAud.length)],
      ['Coluna “Data Audiência Próxima” × próxima audiência do relatório', P.dataIgual + P.dataDif.length ? `${fmtN(P.dataIgual)} iguais de ${fmtN(P.dataIgual + P.dataDif.length)}` : null]],
      nDiv ? 'div' : 'ok', nDiv ? `${P.aguardaSemPauta.length ? `${fmtN(P.aguardaSemPauta.length)} processo(s) aguardam audiência pelo localizador sem audiência futura no relatório (audiência não designada, já realizada ou cancelada). ` : ''}${P.semLocAud.length ? `${fmtN(P.semLocAud.length)} processo(s) com audiência designada estão fora dos localizadores de audiência. ` : ''}${P.dataDif.length ? `${fmtN(P.dataDif.length)} com data diferente entre a lista e o relatório.` : ''}` : 'Relatório de Audiências, localizadores e coluna da lista coincidem.',
      [...P.aguardaSemPauta, ...P.semLocAud, ...P.dataDif]);
  }
  // 8. Agenda: coluna × tela de audiências × eventos (última data)
  const AG = M.AG;
  // 8b. v0.47: agenda (Relatório de Audiências) × Calendário de Audiências, por dia
  if (AG && AG.CAL && AG.CAL.ok) { const C = AG.CAL;
    add('Agenda × Calendário de Audiências', [['Relatório de Audiências (designadas, até ' + C.lim.split('-').reverse().join('/') + ')', fmtN(C.totAg)], ['Calendário de Audiências (mesmo período)', fmtN(C.totCal)], ['Dias com número diferente', `${fmtN(C.div.length)} de ${fmtN(C.linhas.length)}`]],
      C.div.length ? 'div' : 'ok', C.div.length ? `Dias com diferença: ${C.div.slice(0, 6).map((l) => `${l.dia.split('-').reverse().join('/')} (relatório ${l.ag} × calendário ${l.cal})`).join('; ')}${C.div.length > 6 ? '…' : ''}.` : 'O relatório e o calendário coincidem em todos os dias.'); }
  if (AG && AG.total) add('Audiências futuras e última data designada', [['Fonte da agenda', AG.fontePauta ? (M.P && M.P.primaria ? 'Relatório de Audiências (todas as janelas)' : 'telas de audiência') : 'coluna “Data Audiência Próxima”'], ['Audiências futuras', fmtN(AG.total)], ['Última data (agenda)', AG.ult ? AG.ult.toLocaleDateString('pt-BR') : null], ['Última data pelos eventos de designação (amostra)', AG.ultEv ? AG.ultEv.toLocaleDateString('pt-BR') : null]],
    AG.ultEv && AG.ult && AG.ultEv - AG.ult > 864e5 ? 'div' : 'ok', AG.ultEv && AG.ult && AG.ultEv - AG.ult > 864e5 ? 'Há evento de designação com data posterior à última data da agenda: confira se o processo ainda está em localizador de audiência.' : 'A última data da agenda não é contrariada pelos eventos lidos.');
  // v0.39: suspensos — situação do eproc (primária) × localizadores de suspensão
  const SX = M.SX;
  if (SX && SX.ok && SX.suspensos) {
    const a = SX.checagens.find((x) => x.id === 'suspSemLoc'), b = SX.checagens.find((x) => x.id === 'locSuspSemSit');
    const nDiv = (a ? a.procs.length : 0) + (b ? b.procs.length : 0);
    add('Suspensos / sobrestados', [['Situação de suspensão no eproc (dado primário)', fmtN(SX.suspensos.situacao)], ['Soma dos localizadores de suspensão', fmtN(SX.suspensos.localizadores)],
      ['Suspensos no eproc sem localizador de suspensão', a ? fmtN(a.procs.length) : null], ['Em localizador de suspensão sem a situação', b ? fmtN(b.procs.length) : null]],
      nDiv ? 'div' : 'ok', nDiv ? 'A situação processual e os localizadores de suspensão não coincidem; o painel conta os suspensos pela situação. Veja o cruzamento na seção “Situação processual”.' : 'A situação processual e os localizadores de suspensão coincidem.',
      [...(a ? a.procs : []), ...(b ? b.procs : [])].map((x) => x.p));
  }
  // 9. Baixados
  const bx = [...porP.values()].filter((x) => /baix|arquiv/i.test(x.sit)).map((x) => x.p);
  const locBaixa = M.L ? M.L.itens.filter(([n]) => /aguarda baixa|remeter ao distribuidor - baixa/i.test(n)).reduce((a, [, q]) => a + q, 0) : null;
  add('Baixa', [['Processos com situação de baixa ainda em localizador', fmtN(bx.length)], ['Em localizadores de baixa (Aguarda Baixa / Remeter ao Distribuidor - Baixa)', locBaixa != null ? fmtN(locBaixa) : null]],
    bx.length ? 'atencao' : 'ok', bx.length ? 'Processos já baixados continuam em localizador do órgão: verificar a retirada do localizador.' : 'Nenhum processo baixado permanece em localizador.', bx);
  return linhas;
}
const ST_CONF = { ok: ['✔', 'Confere', 'ok'], div: ['✖', 'Diverge', 'div'], atencao: ['!', 'Atenção', 'aten'], na: ['—', 'Sem fonte para cruzar', 'na'] };
function renderConferencia(M) {
  const R = M.CF, card = $('#cardConf');
  if (!R.length) { card.hidden = true; return; }
  card.hidden = false;
  const n = (s) => R.filter((r) => r.status === s).length;
  $('#notaConf').textContent = `Cada número do painel conferido em mais de uma fonte do eproc: localizadores, colunas da Lista de Processos, capa e eventos dos processos (amostra de ${fmtN(Object.keys(st.ev || {}).length)} processos) e telas de relatório. ${fmtN(n('ok'))} confere(m), ${fmtN(n('div'))} diverge(m), ${fmtN(n('atencao'))} pede(m) atenção.`;
  $('#tabConf').innerHTML = `<thead><tr><th>Indicador</th><th>Fontes e valores</th><th>Resultado</th><th>Observação</th></tr></thead><tbody>${R.map((r, i) => {
    st.listas['conf' + i] = r.lista; const s = ST_CONF[r.status];
    return `<tr><td><b>${esc(r.ind)}</b></td><td>${r.fontes.map(([f, v]) => `${esc(f)}: <b>${esc(typeof v === 'number' ? fmtN(v) : v)}</b>`).join('<br>')}</td><td><span class="conf conf-${s[2]}">${s[0]} ${s[1]}</span></td><td>${esc(r.obs)}${r.lista.length ? `<br><button type="button" class="btn btn-s btn-sec" data-copiar="conf${i}">${fmtN(r.lista.length)} processo(s) · copiar</button>` : ''}</td></tr>`; }).join('')}</tbody>`;
}

/* ---------- v0.17: remessas em aberto aos juízes leigos (tela “Relatório de remessas em aberto”) ---------- */
function remessasLeigos(c, M) {
  // v0.96: filtro de competência aplicado no painel sem Juizado Cível nem da Fazenda → remessas aos leigos não se aplicam
  const gf = c.filtroCompetencia && c.filtroCompetencia.grupos;
  if (gf && gf.length && !gf.some((g) => /juizados?\s+especia(l|is)\s+(c[ií]vel|da\s+fazenda)/i.test(g)))
    return { ok: false, naoAplicavel: true, motivo: `não considerado: o filtro de competência (${gf.join(', ')}) não inclui Juizado Especial Cível nem Juizado Especial da Fazenda Pública` };
  let cap = st.cap && st.cap.remessas_em_aberto; const aut = c.remessas;
  // v0.42: telas abertas por você com um juiz leigo escolhido no filtro (uma por leigo): somadas, com o nome do leigo pesquisado
  const pl = st.cap && st.cap.remessasPorLeigo, ents = pl ? Object.entries(pl).filter(([, x]) => x.linhas && x.linhas.length) : [];
  if (ents.length) cap = { em: ents.map(([, x]) => x.em).sort().pop(), cab: ['Pessoa selecionada na pesquisa', ...ents[0][1].cab], linhas: ents.flatMap(([n, x]) => x.linhas.map((l) => [n, ...l])), porPessoa: true, registros: null };
  const okCap = cap && cap.linhas && cap.linhas.length, okAut = aut && aut.linhas && aut.linhas.length;
  if (!okCap && aut && aut.zero) return { ok: true, zero: true, agregado: true, fonte: 'consulta automática', em: c.coletadoEm, cab: [], colunas: {}, total: 0, registros: 0, lim: M.limiarLeigo ? M.limiarLeigo.dias : 30, porLeigo: [], qtdCom: M.leigoLocs.filter((x) => x.est === 'com').reduce((a, x) => a + x.qtd, 0), soRelatorio: [], soLocalizador: [], ambos: null, mapa: new Map() };
  if (!okCap && aut && aut.naoAplicavel) return { ok: false, naoAplicavel: true, motivo: aut.motivo };   // v0.95
  if (!okCap && !okAut) return { ok: false, motivo: aut && aut.motivo ? aut.motivo : (aut ? 'a tela não trouxe processos' : 'tela ainda não consultada (coleta anterior à v0.17)'), tentativas: aut && aut.tentativas ? aut.tentativas.length : 0 };
  const usarCap = okCap && (!okAut || new Date(cap.em) > new Date(c.coletadoEm));
  const f = usarCap ? cap : aut, cab = f.cab || [], linhas = f.linhas || [];
  // v0.43: tela paginada (25 por página): menos linhas que o total informado, ou exatamente uma página cheia sem total
  const incompleta = f.fonte === 'pela tela' ? (f.incompleta ? { lidas: linhas.length, total: f.registros ?? null } : null) : f.registros != null ? (linhas.length < f.registros ? { lidas: linhas.length, total: f.registros } : null)
    : ([25, 50].includes(linhas.length) && (!f.paginaLinhas || f.paginaLinhas === linhas.length) ? { lidas: linhas.length, total: null } : null);
  const iP = cab.findIndex((_, j) => proporcao(linhas, j, RX_CNJ) >= 0.6);
  const lim0 = M.limiarLeigo ? M.limiarLeigo.dias : 30;
  if (iP < 0) {
    // a tela só totaliza (pessoa × quantidade): sem números de processo para cruzar
    const iQ = cab.findIndex((_, j) => proporcao(linhas, j, RX_NUM) >= 0.7), iNm = cab.findIndex((_, j) => j !== iQ && proporcao(linhas, j, RX_NUM) < 0.3);
    const porLeigo = linhas.filter((r) => r[iNm] && !/^total/i.test(r[iNm])).map((r) => ({ nome: limparNome(r[iNm]) || r[iNm], n: iQ >= 0 ? paraNum(r[iQ]) || 0 : 1, media: null, mediana: null, max: null, acima: 0, procs: [] })).sort((a, b) => b.n - a.n);
    const qtdCom0 = M.leigoLocs.filter((x) => x.est === 'com').reduce((a, x) => a + x.qtd, 0);
    return { ok: true, agregado: true, fonte: usarCap ? 'tela aberta por você nesta aba' : aut && aut.fonte === 'pela tela' ? 'consulta automática (pesquisa pela própria tela, todas as páginas)' : 'consulta automática', em: usarCap ? cap.em : c.coletadoEm, cab, colunas: { leigo: cab[iNm] || null, quantidade: cab[iQ] || null },
      total: porLeigo.reduce((a, x) => a + x.n, 0), registros: f.registros ?? null, lim: lim0, porLeigo, incompleta, qtdCom: qtdCom0, soRelatorio: [], soLocalizador: [], ambos: null, mapa: new Map() };
  }
  const comData = (j) => linhas.filter((r) => paraData(r[j])).length >= linhas.length * 0.5;
  let iD = cab.findIndex((h, j) => j !== iP && /remess|envi|data|desde/i.test(h) && comData(j));
  if (iD < 0) iD = cab.findIndex((_, j) => j !== iP && comData(j));
  const iDias = cab.findIndex((h, j) => /dias/i.test(h) && proporcao(linhas, j, RX_NUM) >= 0.6);
  const iN = f.porPessoa ? 0 : cab.findIndex((h, j) => ![iP, iD, iDias].includes(j) && /leig|destin|respons|juiz|usu[aá]rio|remetid|para$/i.test(h));
  const itens = []; let grupo = '';
  for (const r of linhas) {
    const p = iP >= 0 ? ((r[iP] || '').match(RX_CNJ) || [])[0] : null;
    if (!p) { const t = r.filter(Boolean).join(' ').trim(); if (t && !/total|registro/i.test(t)) grupo = limparNome(t); continue; }
    const d = iD >= 0 ? paraData(r[iD]) : null;
    const dias = iDias >= 0 ? paraNum(r[iDias]) : d ? Math.max(0, Math.round((HOJE - d) / 864e5)) : null;
    itens.push({ p, nome: (iN >= 0 ? limparNome(r[iN]) : grupo) || '— (não identificado)', d, dias });
  }
  const lim = M.limiarLeigo ? M.limiarLeigo.dias : 30;
  const g = new Map(); for (const x of itens) { if (!g.has(x.nome)) g.set(x.nome, []); g.get(x.nome).push(x); }
  const porLeigo = [...g.entries()].map(([nome, xs]) => { const ds = xs.map((x) => x.dias).filter((v) => v != null);
    return { nome, n: xs.length, media: media(ds), mediana: quantil(ds, 0.5), max: ds.length ? Math.max(...ds) : null, acima: ds.filter((v) => v > lim).length, procs: xs.map((x) => x.p) }; }).sort((a, b) => b.n - a.n);
  const rem = new Set(itens.map((x) => x.p));
  const comL = new Set(M.leigoLocs.filter((x) => x.est === 'com').flatMap((x) => x.procs.map((p) => p.p)));
  const qtdCom = M.leigoLocs.filter((x) => x.est === 'com').reduce((a, x) => a + x.qtd, 0);
  return { ok: true, fonte: usarCap ? 'tela aberta por você nesta aba' : aut && aut.fonte === 'pela tela' ? 'consulta automática (pesquisa pela própria tela, todas as páginas)' : 'consulta automática', em: usarCap ? cap.em : c.coletadoEm, cab, colunas: { processo: cab[iP] || null, data: cab[iD] || null, leigo: cab[iN] || (grupo ? '(agrupado por linha de título)' : null), dias: cab[iDias] || null },
    total: itens.length, registros: f.registros ?? null, lim, porLeigo, qtdCom, incompleta,
    soRelatorio: [...rem].filter((p) => !comL.has(p)), soLocalizador: [...comL].filter((p) => !rem.has(p)), ambos: [...rem].filter((p) => comL.has(p)).length,
    mapa: new Map(itens.map((x) => [x.p, x.nome])) };
}

/* ---------- v0.17: análise dos localizadores e das automatizações ---------- */
const chaveLoc = (s) => norm(nomeLoc(String(s || ''))).replace(/[^\p{L}\p{N}()]+/gu, ' ').trim();
const ehAguardo = (n) => /^\(m\)|\bag\.|\baguard/i.test(norm(n));
const ehDivisao = (n) => { const t = String(n || '').trim(); return /^\d{1,2}$/.test(t) || (/^[A-Za-zÀ-ÿ]{1,4}\s*[^\p{L}\p{N}\s()-]+$/u.test(t) && !/^\(/.test(t)); };
const ehMarcador = (n) => /^\(f\)|📌/.test(norm(n));
// Tipos de localizador genérico e a especificação sugerida (sugestões; a Unidade decide)
const GENERICOS = [
  ['pessoal', (n) => ehPessoal(n), 'Localizador com nome de pessoa', 'Trocar por localizadores por tipo de ato ou etapa (ex.: “(G) Sentença – mérito”, “(G) Decisão – urgente”) e indicar o responsável por outro meio, para que o controle não dependa da pessoa (férias, afastamentos, substituições).'],
  ['erro', (n) => /\berro/i.test(n), 'Localizador de erro', 'Identificar a causa recorrente (regra que leva ao erro, cadastro incompleto, intimação não expedida) e corrigir na origem; manter o localizador só como exceção, com conferência periódica.'],
  ['tecnico', (n) => /dado complementar|automa[cç][aã]o\s*🤖|🤖/i.test(n), 'Localizador de controle da automação', 'Verificar se o processo precisa permanecer nele depois que a regra fez o seu trabalho; se for só registro técnico, a própria regra pode retirá-lo, ou ele pode ser substituído por uma etapa com significado para o fluxo.'],
  ['generico', (n) => /gen[eé]ric|diversos|\boutros\b|\bgeral\b/i.test(n), 'Localizador genérico', 'Especificar o objeto do aguardo ou do ato (ex.: manifestação sobre contestação, sobre cálculo, sobre embargos, sobre proposta de acordo, pagamento voluntário), cada um com sua regra de decurso de prazo.'],
  ['triagem', (n) => /triagem\s*$|triagem\s*-\s*(geral|diversos|gen[eé]ric)/i.test(nomeLoc(n).replace(/[^\p{L}\s-]/gu, '').trim()), 'Localizador de triagem', 'Separar pela providência esperada depois da triagem (ex.: despacho inicial, emenda, tutela de urgência, designação de audiência), de preferência com regras que classifiquem pelo tipo de evento ou de petição.'],
  ['entrada', (n) => /^\s*(recebidos?|peti[cç][aã]o|peti[cç][oõ]es|nova[s]? peti[cç])/i.test(nomeLoc(n)) || /^recebidos$|^peti[cç][aã]o$/i.test(nomeLoc(n).trim()), 'Localizador de entrada', 'Separar por tipo de petição ou documento (contestação, réplica, recurso inominado, embargos de declaração, cumprimento de sentença, comprovante de pagamento), com regras pelo tipo de evento de juntada.'],
  ['decurso', (n) => /decurso de prazo/i.test(n), 'Localizador de decurso genérico', 'Separar o decurso pelo que se aguardava (prazo do autor, do réu, de pagamento, de recurso), para que cada grupo siga direto para o ato seguinte.'],
  ['djen', (n) => /djen|di[aá]rio/i.test(n), 'Localizador de pendência de publicação', 'Conferir as publicações com erro, corrigir o cadastro (advogado/parte) e refazer a intimação; registrar a causa mais frequente para evitar repetição.']
];
const limparEv = (s) => corta(String(s || '').replace(/^[\d\/: ]+-?\s*/, '').replace(/\s*-?\s*Refer\..*$/i, '').replace(/\(.*$/, '').replace(/\d+/g, '').replace(/\s{2,}/g, ' ').trim(), 55);
function analisarLocalizadores(c, M) {
  const R = M.R, L = M.L, D = processosDetalhados(c);
  const out = { duplicadas: [], sobrepostas: [], inexistentes: [], semSaida: [], teste: [], desativadas: [], erros: [], genericos: [], conhecidos: 0, regrasConclusao: 0, retornoCls: [], divisao: [] };
  const conhecidos = new Set((c.listaLocalizadores || []).map(chaveLoc));
  if (L) for (const [n] of L.itens) conhecidos.add(chaveLoc(n));
  out.conhecidos = (c.listaLocalizadores || []).length;
  const porLoc = new Map(); for (const x of D) { if (!porLoc.has(x.loc)) porLoc.set(x.loc, []); porLoc.get(x.loc).push(x); }
  if (R) {
    const ativas = R.regras;
    const sig = (r) => [r.origem.texto, r.gatilho.frase, r.destino.texto, r.acoes.map((a) => a.acao + ':' + a.valor).join('|'), r.criterios.map((k) => k.rotulo + ':' + k.itens.join('/')).join('|')].map(norm).join('§');
    const grupos = (fn) => { const g = new Map(); for (const r of ativas) { const k = fn(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); } return [...g.values()].filter((x) => x.length > 1); };
    out.duplicadas = grupos(sig).map((rs) => ({ regras: rs.map((r) => r.num), origem: rs[0].origem.texto, gatilho: rs[0].gatilho.frase, destino: rs[0].destino.texto }));
    const dup = new Set(out.duplicadas.flatMap((d) => d.regras));
    for (const rs of grupos((r) => norm(r.origem.texto) + '§' + norm(r.gatilho.frase))) {
      const destinos = new Set(rs.map((r) => norm(r.destino.texto)));
      if (destinos.size < 2 || rs.every((r) => dup.has(r.num))) continue;
      const semCrit = rs.filter((r) => !r.criterios.length);
      const critIg = new Set(rs.map((r) => r.criterios.map((k) => k.rotulo + k.itens.join('/')).join('|'))).size < rs.length;
      if (!semCrit.length && !critIg) continue;
      out.sobrepostas.push({ origem: rs[0].origem.texto, gatilho: rs[0].gatilho.frase, regras: rs.map((r) => ({ num: r.num, destino: r.destino.texto, criterios: r.criterios.map((k) => `${k.rotulo}: ${k.resumo}`).join('; ') || 'sem critério adicional' })), semCriterio: semCrit.map((r) => r.num) });
    }
    if (out.conhecidos >= 10) {
      const falt = new Map();
      const conhecL = [...conhecidos].filter((k) => k.length >= 20);
      const limpaItem = (n) => { n = String(n || '').replace(/\s+E\s+\d{12,}/g, '').replace(/(Origem da|Destino da).*$/i, '').trim(); const ps = n.split(' - '); if (ps.length % 2 === 0) { const h = ps.length / 2; if (ps.slice(0, h).join(' - ') === ps.slice(h).join(' - ')) n = ps.slice(0, h).join(' - '); } return n; };
      const existe = (k) => conhecidos.has(k) || (k.length >= 20 && conhecL.some((c) => c.includes(k) || k.includes(c)));
      const marca = (nome, num, onde) => { nome = limpaItem(nome); const k = chaveLoc(nome); if (!k || /^nenhum$/.test(k) || /codigo interno/.test(k) || existe(k)) return; if (!falt.has(k)) falt.set(k, { nome, regras: new Set(), onde: new Set() }); falt.get(k).regras.add(num); falt.get(k).onde.add(onde); };
      const ehLocCrit = (rot) => ROTULOS.some((d) => d[1] === rot && d[2] === 'loc');
      for (const r of ativas) {
        r.origem.itens.forEach((n) => marca(n, r.num, 'origem'));
        r.destino.itens.forEach((n) => marca(n, r.num, 'destino'));
        r.criterios.filter((k) => ehLocCrit(k.rotulo)).forEach((k) => k.itens.forEach((n) => marca(n, r.num, 'critério')));
      }
      out.inexistentes = [...falt.values()].map((x) => ({ nome: x.nome, regras: [...x.regras], onde: [...x.onde] }));
      // muitos "não encontrados" indicam que a lista lida está incompleta (ex.: campo só com parte dos localizadores): não aponta
      const citados = new Set(ativas.flatMap((r) => [...r.origem.itens, ...r.destino.itens].map(chaveLoc)));
      if (out.inexistentes.length > Math.max(8, citados.size * 0.25)) { out.inexistentesSuspenso = out.inexistentes.length; out.inexistentes = []; }
    }
    const origens = new Set(ativas.flatMap((r) => r.origem.itens.map(chaveLoc)));
    if (L) out.semSaida = L.itens.filter(([n, q]) => q > 0 && ehAguardo(n) && !/sobrest|suspens/i.test(n) && L.tipos.get(n) !== 'sistema' && !origens.has(chaveLoc(n)))
      .map(([n, q]) => { const ds = (porLoc.get(n) || []).map((x) => x.diasLoc ?? x.diasU).filter((d) => d != null); return { nome: n, qtd: q, mediana: quantil(ds, 0.5), max: ds.length ? Math.max(...ds) : null }; }).sort((a, b) => b.qtd - a.qtd);
    out.teste = ativas.filter((r) => /teste|monitor/i.test(r.grupo)).map((r) => ({ num: r.num, grupo: r.grupo }));
    out.desativadas = R.todas.filter((r) => !r.ativa).map((r) => r.num);
    out.regrasConclusao = ativas.filter((r) => /conclus/i.test(r.gatilho.frase + ' ' + r.criterios.map((k) => k.itens.join(' ')).join(' '))).length;
  }
  // localizadores "Retorno de conclusão": processos já devolvidos pelo gabinete, sem indicação da providência
  const nomesTodos = new Map(); if (L) for (const [n, q] of L.itens) nomesTodos.set(chaveLoc(n), [n, q]);
  for (const n of c.listaLocalizadores || []) if (!nomesTodos.has(chaveLoc(n))) nomesTodos.set(chaveLoc(n), [n, 0]);
  for (const [n, q] of nomesTodos.values()) {
    if (!RX_RETORNO_CLS.test(norm(n)) || /erro/i.test(n)) continue;
    const ps = porLoc.get(n) || [], ds = ps.map((x) => x.diasLoc ?? x.diasU).filter((d) => d != null);
    const k = chaveLoc(n), regras = R ? R.regras.filter((r) => [...r.origem.itens, ...r.destino.itens].some((i) => chaveLoc(i) === k)).map((r) => r.num) : [];
    const tp = new Map(); for (const x of ps) { const e = limparEv(x.ev); if (e) tp.set(e, (tp.get(e) || 0) + 1); }
    if (!q && !ps.length && !regras.length) continue;   // só existe na lista do eproc, sem uso
    out.retornoCls.push({ nome: n, qtd: q, mediana: quantil(ds, 0.5), max: ds.length ? Math.max(...ds) : null, regras, eventos: [...tp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), procs: ps.map((x) => x.p) });
  }
  out.retornoCls.sort((a, b) => b.qtd - a.qtd);
  // localizadores de divisão de trabalho (dígito do processo ou sigla/emoji de servidor), usados em paralelo às etapas
  if (L) out.divisao = L.itens.filter(([n, q]) => q > 0 && L.tipos.get(n) !== 'sistema' && ehDivisao(n)).map(([n, q]) => ({ nome: n, qtd: q }));
  if (L) {
    out.erros = L.itens.filter(([n, q]) => q > 0 && /\berro/i.test(n)).map(([n, q]) => ({ nome: n, qtd: q }));
    const top = (arr, k) => { const m = new Map(); for (const v of arr) if (v) m.set(v, (m.get(v) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k); };
    for (const [n, q] of L.itens) {
      if (q < 5 && !ehPessoal(n)) continue;
      const g = GENERICOS.find((x) => x[1](n));
      if (!g || (ehMarcador(n) && g[0] !== 'erro')) continue;
      const ps = porLoc.get(n) || [], ds = ps.map((x) => x.diasLoc ?? x.diasU).filter((d) => d != null);
      out.genericos.push({ nome: n, qtd: q, tipo: g[0], rotulo: g[2], sugestao: g[3], lidos: ps.length, mediana: quantil(ds, 0.5), acima30: ds.filter((d) => d > 30).length,
        eventos: top(ps.map((x) => limparEv(x.ev)), 4), classes: top(ps.map((x) => x.classe).filter((x) => x && x !== 'Não informada'), 3) });
    }
    out.genericos.sort((a, b) => b.qtd - a.qtd);
  }
  // v0.23: localizadores de competência/acervo e processos sem nenhum localizador de etapa
  out.conteiners = L ? L.itens.filter(([n, q]) => q > 0 && ehConteiner(n)).map(([n, q]) => ({ nome: n, qtd: q })).sort((a, b) => b.qtd - a.qtd) : [];
  out.regrasCompetencia = R ? R.regras.filter((r) => r.criterios.some((k) => /compet/i.test(k.rotulo))).length : 0;
  out.semEtapa = [];
  if (st.locsDoProc) for (const [p, ls] of st.locsDoProc) if (p && ls.length && ls.every((l) => faseDe(l) === 'outros')) out.semEtapa.push({ p, locs: ls });
  return out;
}

/* ---------- v0.17: orientações à Unidade (fatos constatados × sugestões) ---------- */
function orientacoesUnidade(c, M) {
  const X = M.CFx || {}, A = M.AL, RM = M.RM, itens = [];
  const add = (prio, tema, fato, sugestao, extra = {}) => itens.push({ prio, tema, fato, sugestao, ...extra });
  // 1. Conclusos fora do gabinete
  if (X.abertaForaGab && X.abertaForaGab.length) {
    const ab = new Map((M.TA.concAbertas || []).map((x) => [x.p, x]));
    const porL = new Map();
    for (const p of X.abertaForaGab) for (const l of (st.locsDoProc && st.locsDoProc.get(p)) || []) { if (!porL.has(l)) porL.set(l, []); porL.get(l).push(p); }
    const linhas = [...porL.entries()].map(([l, ps]) => {
      const tipos = {}; ps.forEach((p) => { const t = (ab.get(p) || {}).tipo || 'não identificado'; tipos[t] = (tipos[t] || 0) + 1; });
      const ds = ps.map((p) => (ab.get(p) || {}).dias).filter((d) => d != null);
      const orient = /^\(l\)|leig/i.test(norm(l)) ? 'Está no localizador do juiz leigo, mas os eventos mostram conclusão em aberto sem remessa ao leigo: registrar a remessa ao juiz leigo ou incluir o processo no localizador de gabinete, conforme o caso.'
        : ehAguardo(l) ? 'Concluso, mas em localizador de aguardo de prazo: sendo necessário o ato do magistrado, incluir no localizador de gabinete (G) do tipo do ato; não sendo, regularizar a conclusão.'
        : ehConteiner(l) ? 'Localizador de competência/acervo: identifica a competência, não a etapa. O processo concluso deve estar também num localizador de gabinete (G) do tipo da conclusão.'
        : ehDivisao(l) ? 'Localizador de divisão de trabalho (dígito ou servidor): não indica etapa. O processo concluso deve estar também num localizador de gabinete (G) do tipo da conclusão.'
        : RX_RETORNO_CLS.test(norm(l)) ? 'Está em “retorno de conclusão”, mas os eventos mostram conclusão ainda em aberto: conferir se o ato foi assinado; não tendo sido, devolver ao (G) do tipo da conclusão.'
        : ehMarcador(l) ? 'Localizador de marcação (F): o processo deve estar também num localizador de gabinete (G) do tipo da conclusão.'
        : /recebid|peti[cç]|decurso|triagem/i.test(l) ? 'Entrada ou decurso posterior à conclusão: se o processo segue concluso, incluí-lo também no (G) correspondente; se a petição exige nova análise, atualizar a conclusão.'
        : 'Incluir no localizador de gabinete (G) do tipo da conclusão ou, se a conclusão não é mais necessária, regularizá-la.';
      return { loc: l, ps, tipos, media: media(ds), max: ds.length ? Math.max(...ds) : null, orient };
    }).sort((a, b) => b.ps.length - a.ps.length);
    add('alta', 'Conclusos fora do gabinete',
      `${fmtN(X.abertaForaGab.length)} processo(s) ${M.TA.concPelaSituacao ? 'estão com situação de conclusão no eproc' : 'têm “Conclusos para …” sem ato posterior do magistrado nos eventos'}, mas não estão em localizador de gabinete. Estão em ${fmtN(linhas.length)} localizador(es); os principais: ${linhas.slice(0, 4).map((x) => `${nomeLoc(x.loc)} (${x.ps.length})`).join('; ')}.`,
      `conferir, no eproc, cada processo indicado e incluí-lo no localizador de gabinete (G) do tipo da conclusão ou, não sendo mais necessário o ato, regularizar a conclusão` +
      (M.R ? `; ${A && A.regrasConclusao ? `verificar por que as ${fmtN(A.regrasConclusao)} regra(s) ativa(s) ligadas à conclusão não alcançaram estes processos (localizador de origem não previsto na regra, conclusão lançada manualmente) e corrigi-las` : 'criar regra com gatilho no evento de conclusão que inclua o processo no (G) do tipo do ato'}; e manter conferência semanal dos processos conclusos × localizadores (G).` : '.'),
      { lista: X.abertaForaGab, tabela: linhas });
  }
  // v0.39: situação processual × localizadores (a situação do eproc é o dado primário)
  if (M.SX && M.SX.ok) for (const ch of M.SX.checagens) if (ch.procs.length && ch.id !== 'baixaEmLoc' && !(ch.id === 'concSemGab' && X.abertaForaGab && X.abertaForaGab.length)) {
    const porL = new Map(); for (const x of ch.procs) for (const l of x.locs.length ? x.locs : ['(sem localizador)']) porL.set(l, (porL.get(l) || 0) + 1);
    add(ch.prio, ch.titulo, `${fmtN(ch.procs.length)} processo(s). Principais localizadores: ${[...porL.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, n]) => `${nomeLoc(l)} (${fmtN(n)})`).join('; ')}. Fonte da situação: ${M.SP.fonte === 'rg' ? 'Relatório Geral (filtro Situação)' : 'coluna “Situação” da Lista de Processos'}.`,
      ch.orient, { lista: ch.procs.map((x) => x.p) });
  }
  // v1.01: juiz leigo (um único perfil no eproc) sem projeto no período e com outros atos
  const LCo = M.LC, spo = LCo ? LCo.leigos.filter((x) => x.semProjetoComOutrosAtos) : [];
  if (spo.length) add('media', 'Juiz leigo sem projeto no período e com outros atos',
    `${fmtN(spo.length)} pessoa(s) identificada(s) como juiz leigo (um único perfil de usuário no eproc) não tem(têm) projeto de sentença juntado nem evento “Proferida decisão por juiz leigo” no período da apuração${LCo.periodo ? ` (${brIso(LCo.periodo.ini)} a ${brIso(LCo.periodo.fim)})` : ''}, mas tem(têm) outros atos: ${spo.map((x) => `minutas juntadas ${fmtN(x.min ? x.min.total : 0)}, eventos lançados ${fmtN(x.ev ? x.ev.total : 0)}${x.ev && x.ev.top.length ? ` (principais: ${x.ev.top.slice(0, 3).map(([d, q]) => `${corta(d, 50)} ${fmtN(q)}`).join('; ')})` : ''}`).join(' · ')}. Fontes: Estatística de Minutas e Relatório da Movimentação.`,
    'Verificar a função efetivamente exercida e o cadastro de usuário no eproc. Se a pessoa atua como juiz leigo, os projetos devem ser lançados com o tipo de documento e o evento próprios do juiz leigo, para a homologação pelo magistrado; se atua na secretaria, ajustar o cadastro.');
  // v1.00: ato do magistrado lançado com movimento do grupo Serventuário da TPU (Estatística de Minutas: Tipo documento × Evento)
  const MS = M.MS;
  if (MS && MS.fonte === 'ok' && MS.nServ) add('media', 'Ato do magistrado lançado com movimento de serventuário',
    `${fmtN(MS.nServ)} documento(s) de sentença, despacho/decisão ou embargos assinado(s)/juntado(s) entre ${MS.periodo ? `${MS.periodo[0]} e ${MS.periodo[1]}` : 'as datas da apuração'} foram lançados com movimento do grupo Serventuário da Tabela Processual Unificada do CNJ (Estatística de Minutas, por tipo de documento e evento): ${MS.serv.slice(0, 6).map((x) => `${x.tipo} com “${corta(x.evento, 60)}” (${fmtN(x.qtd)})`).join('; ')}${MS.serv.length > 6 ? '…' : ''}.` +
    (MS.procsServ.length ? ` Processos em que esse(s) evento(s) foi(ram) lançado(s) por usuário magistrado no período (Relatório da Movimentação): ${fmtN(MS.procsServ.length)}.` : ''),
    'Lançar o ato do magistrado com o movimento correspondente do grupo Magistrado da TPU (Julgamento, Decisão ou Despacho), e não com movimento de secretaria (ato ordinatório, juntada, expedição, intimação etc.). Orientar a assessoria e o gabinete sobre a escolha do evento na assinatura da minuta e, quando cabível, retificar o movimento lançado.',
    { lista: MS.procsServ, tabelaServ: MS.serv.map((x) => ({ tipo: x.tipo, evento: x.evento, n: x.qtd })) });
  if (X.gabSemAberta && X.gabSemAberta.length) add('media', 'Processos no gabinete sem conclusão em aberto',
    `${fmtN(X.gabSemAberta.length)} processo(s) estão em localizador de gabinete, mas os eventos lidos não mostram conclusão em aberto (o ato já foi proferido, ou não houve evento de conclusão).`,
    'Verificar se o ato já foi assinado e o processo não saiu do gabinete (falta retirar o localizador) ou se falta lançar a conclusão; ajustar a regra que deveria retirar o processo do (G) após o ato.', { lista: X.gabSemAberta });
  if (X.semDataAud && X.semDataAud.length) add('media', 'Aguardando audiência sem data futura',
    `${fmtN(X.semDataAud.length)} processo(s) estão em localizador de “aguardar audiência”, mas não têm data futura na coluna “Data Audiência Próxima”.`,
    'Conferir se a audiência foi realizada, cancelada ou ainda precisa ser designada; atualizar o localizador. Uma regra de retirada após o evento de audiência realizada evita a permanência indevida.', { lista: X.semDataAud });
  // 1.1 v0.30: cancelamento de conclusão seguido de nova conclusão (zera o tempo de conclusão)
  const RC = M.TA.reconc || [];
  if (RC.length) {
    const rapidos = RC.filter((x) => x.intervaloH <= 48).length, zer = RC.reduce((a, x) => a + x.diasZerados, 0);
    add('alta', 'Conclusão cancelada e reenviada à conclusão', `${fmtN(RC.length)} caso(s) de cancelamento da conclusão seguido de nova conclusão em até ${LIM_RECONC} dias, sem ato do magistrado entre eles${rapidos ? ` (${fmtN(rapidos)} em até 48 horas)` : ''}. Soma de ${fmtN(zer)} dia(s) de conclusão zerados; maior caso: ${fmtN(RC[0].diasZerados)} dia(s).`,
      'O cancelamento zera o tempo de conclusão; cancelar e reenviar à conclusão reduz indevidamente o tempo aferido. Para corrigir o tipo da conclusão (ex.: despacho → sentença) ou o magistrado, usar a retificação da conclusão, que mantém a data original. Conferir cada caso no eproc, apurar o motivo e corrigir a prática.', { lista: [...new Set(RC.map((x) => x.p))] });
  }
  // v1.20: atos assinados só por juiz leigo (sem assinatura de magistrado) — Área de Trabalho de Minutas, assinante efetivo
  const SMg = M.AT && M.AT.semMag;
  if (SMg && SMg.leigo.length) {
    const c = (cat) => SMg.leigo.filter((x) => x.cat === cat).length, semPost = SMg.leigo.filter((x) => !x.atoPosteriorMag).length;
    add('alta', 'Atos de juiz leigo juntados sem assinatura de magistrado',
      `${fmtN(SMg.leigo.length)} minuta(s) anexada(s) ao processo, com assinatura entre ${brIso(M.AT.ini)} e ${brIso(M.AT.fim)}, assinada(s) só por juiz leigo: ${fmtN(c('sentencas'))} sentença(s), ${fmtN(c('despDec'))} despacho(s)/decisão(ões) e ${fmtN(c('leigo'))} documento(s) de juiz leigo. Em ${fmtN(semPost)} delas, não há minuta de sentença/despacho/decisão assinada por magistrado no mesmo processo, na mesma data ou depois, dentro do período. Fonte: assinante efetivo na Área de Trabalho de Minutas.`,
      'Ato do juiz leigo sem assinatura do magistrado é irregular: a decisão do juiz leigo deve ser submetida ao juiz togado (Lei nº 9.099/1995, art. 40); pelo Manual do Juiz Leigo, o documento só é inserido nos autos após a assinatura do magistrado. Conferir cada caso no eproc (assinaturas da minuta e eventual homologação por ato separado), orientar a regularização e, persistindo a prática, comunicar à Corregedoria.',
      { lista: [...new Set(SMg.leigo.map((x) => x.p).filter((p) => p !== '—'))] });
  }
  if (SMg && SMg.outros.length) add('alta', 'Sentenças/despachos/decisões sem assinatura de magistrado',
    `${fmtN(SMg.outros.length)} minuta(s) de sentença ou despacho/decisão anexada(s) ao processo, com assinatura no período, sem assinante magistrado (assinantes identificados com outro papel). Fonte: Área de Trabalho de Minutas.`,
    'Conferir cada caso no eproc e orientar a regularização.', { lista: [...new Set(SMg.outros.map((x) => x.p).filter((p) => p !== '—'))] });
  if (SMg && SMg.aConferir.length) add('media', 'Minutas sem assinante reconhecido como magistrado',
    `${fmtN(SMg.aConferir.length)} minuta(s) assinada(s) no período com assinante sem nome ou papel identificado e nenhum assinante reconhecido como magistrado. Fonte: Área de Trabalho de Minutas.`,
    'Conferir no eproc quem assinou; se for magistrado não reconhecido pelo painel, desconsiderar.', { lista: [...new Set(SMg.aConferir.map((x) => x.p).filter((p) => p !== '—'))] });
  // v1.23: Manual do Juiz Leigo — modelo comum assinado pelo leigo, pareceres aguardando homologação
  if (SMg && (SMg.modeloComum || []).length) add('media', 'Juiz leigo assinando modelo comum de minuta',
    `${fmtN(SMg.modeloComum.length)} minuta(s) de sentença ou despacho/decisão (modelo comum, não os modelos do juiz leigo) com assinatura de juiz leigo no período. Fonte: Área de Trabalho de Minutas.`,
    'O Manual do Juiz Leigo (TJPR, item 6.1) torna obrigatório o uso dos modelos PARECER DO JUIZ LEIGO, DESPACHO/DECISÃO - JUIZ LEIGO e EMBARGOS DECLARAÇÃO - JUIZ LEIGO, que garantem a dupla assinatura e a contabilização dos atos do juiz leigo. Orientar os juízes leigos e a Unidade.',
    { lista: [...new Set(SMg.modeloComum.map((x) => x.p).filter((p) => p !== '—'))] });
  const JLo = M.AT && M.AT.JL;
  if (JLo && JLo.pendentes.length) add('baixa', 'Atos do juiz leigo aguardando homologação',
    `${fmtN(JLo.pendentes.length)} minuta(s) dos modelos do juiz leigo assinada(s) por ele e ainda sem a assinatura do magistrado (Área de Trabalho de Minutas, assinatura no período ${brIso(JLo.ini)} a ${brIso(JLo.fim)})${JLo.P.n ? `; dias úteis desde a assinatura do leigo até a coleta: média ${fmtN(JLo.P.media)}, mais antiga ${fmtN(JLo.P.max)}` : ''}.`,
    'Conferir as minutas pendentes e encaminhá-las à assinatura do magistrado (Manual do Juiz Leigo, itens 12 e 13). O Manual sugere uma preferência da Área de Trabalho para esse controle (item 15: tipo “Parecer do Juiz Leigo”, status “Assinada”, situação “MOVIMENTO - AGUARDA SENTENÇA”).',
    { lista: [...new Set(JLo.pendentes.map((x) => x.p).filter((p) => p !== '—'))] });
  if (JLo && JLo.pendSitDif.length) add('media', 'Parecer do juiz leigo aguardando homologação fora da situação “aguarda sentença”',
    `${fmtN(JLo.pendSitDif.length)} parecer(es) do juiz leigo aguardando a assinatura do magistrado estão em processo com situação diferente de “MOVIMENTO - AGUARDA SENTENÇA” (coluna “Situação do processo” da Área de Trabalho).`,
    'O Manual do Juiz Leigo (item 11.2) informa que o sistema só permite a assinatura do magistrado no parecer se o processo estiver em “MOVIMENTO - AGUARDA SENTENÇA”, situação dada pelo evento “Conclusos para julgamento”. Conferir a movimentação desses processos.',
    { lista: [...new Set(JLo.pendSitDif.map((x) => x.p).filter((p) => p !== '—'))] });
  // 2. Remessas ao juiz leigo
  if (RM && RM.ok) {
    if (RM.soRelatorio.length || RM.soLocalizador.length) add('media', 'Remessas ao juiz leigo × localizadores',
      `O Relatório de remessas em aberto lista ${fmtN(RM.total)} processo(s). ${fmtN(RM.soRelatorio.length)} não estão em localizador “com o juiz leigo” e ${fmtN(RM.soLocalizador.length)} lidos nesses localizadores não aparecem no relatório.`,
      'Uniformizar: todo processo remetido ao juiz leigo deve estar no localizador do leigo, e sair dele na devolução. Verificar as remessas antigas sem devolução e os processos no localizador sem remessa registrada.', { lista: [...RM.soRelatorio, ...RM.soLocalizador] });
    const ac = RM.porLeigo.reduce((a, x) => a + x.acima, 0);
    if (ac) add('media', 'Remessas ao juiz leigo acima da referência', `${fmtN(ac)} remessa(s) em aberto há mais de ${RM.lim} dias (Relatório de remessas em aberto).`, 'Cobrar a devolução dos projetos e, se a demora for concentrada em uma pessoa, redistribuir a carga.', { lista: RM.porLeigo.flatMap((x) => x.procs) });
  }
  // 3. Automatizações
  if (A) {
    for (const d of A.duplicadas) add('media', 'Regras duplicadas', `As regras ${d.regras.join(', ')} têm a mesma origem (${corta(d.origem, 90)}), o mesmo gatilho, o mesmo destino (${corta(d.destino, 90)}) e os mesmos critérios.`, `Manter só uma delas (ex.: a de menor número) e desativar as demais, para evitar execução em duplicidade e facilitar a manutenção.`);
    for (const s of A.sobrepostas) add('media', 'Regras com a mesma origem e o mesmo gatilho, destinos diferentes',
      `Origem ${corta(s.origem, 80)} · gatilho “${corta(s.gatilho, 60)}”: ${s.regras.map((r) => `regra ${r.num} → ${corta(r.destino, 60)} (${corta(r.criterios, 70)})`).join('; ')}.`,
      s.semCriterio.length ? 'incluir critério excludente (ex.: “Não estar em” ou o critério contrário ao da outra regra) ou desativar a regra genérica.' : 'revisar as regras para que cada processo tenha um único destino.',
      { fund: s.semCriterio.length ? `A(s) regra(s) ${s.semCriterio.join(', ')} não tem(têm) critério que a(s) diferencie das outras: o mesmo processo pode ser levado a mais de um destino.` : 'Os critérios não distinguem as regras entre si.' });
    if (A.retornoCls.length) {
      const tot = A.retornoCls.reduce((a, x) => a + x.qtd, 0);
      add('alta', 'Localizador do tipo “retorno de conclusão”',
        `A Unidade usa ${fmtN(A.retornoCls.length)} localizador(es) desse tipo: ${A.retornoCls.map((x) => `${nomeLoc(x.nome)} (${fmtN(x.qtd)} processo(s)${x.mediana != null ? `, mediana ${fmtN(x.mediana)} d` : ''}${x.regras.length ? `; regra(s) ${x.regras.join(', ')}` : '; nenhuma regra ativa o usa'})`).join('; ')}. ` +
        (A.retornoCls.some((x) => x.eventos.length) ? `Últimos eventos dos processos lidos: ${[...new Map(A.retornoCls.flatMap((x) => x.eventos)).entries()].slice(0, 4).map(([e, q]) => `${e} (${q})`).join('; ')}.` : ''),
        '(1) cessar o uso desse localizador, tratando os ' + fmtN(tot) + ' processo(s) que estão nele; (2) substituí-lo por localizadores nomeados pela providência a cumprir (ex.: “(C) Intimar partes – despacho”, “(C) Cumprir decisão – expedir ofício/mandado”, “(C) Intimar sentença”, “(C) Cumprir decisão urgente”); ' +
        '(3) criar regras de automação com origem nos localizadores de gabinete (G) e gatilho no evento do ato do magistrado (ex.: despacho de mero expediente, decisão, sentença/julgamento), levando o processo direto ao localizador da providência e retirando-o do (G); ' +
        '(4) indicar a urgência no localizador da providência ou por marcador próprio, e não por um “retorno urgente”; (5) concluída a migração, desativar o localizador e as regras que o usam.',
        { lista: A.retornoCls.flatMap((x) => x.procs), fund: 'O nome indica de onde o processo veio (voltou do gabinete), e não o que deve ser feito; reúne numa só fila atos diferentes (despacho, decisão, sentença) e não permite medir o tempo de cada providência.' });
    }
    if (A.divisao.length >= 3) add('baixa', 'Localizadores de divisão de trabalho',
      `${fmtN(A.divisao.length)} localizador(es) servem para dividir o trabalho (dígito do processo ou sigla de servidor), somando ${fmtN(A.divisao.reduce((a, x) => a + x.qtd, 0))} inclusões: ${A.divisao.slice(0, 8).map((x) => `${nomeLoc(x.nome)} (${fmtN(x.qtd)})`).join('; ')}${A.divisao.length > 8 ? '…' : ''}.`,
      'A divisão de trabalho pode ser mantida, mas não substitui os localizadores de etapa: todo processo deve estar também num localizador que diga a providência pendente. Avaliar se o filtro por dígito de distribuição (já disponível nas pesquisas e regras do eproc) dispensa parte desses localizadores; nomes com sigla de pessoa dificultam a continuidade em afastamentos.');
    if (A.semEtapa && A.semEtapa.length) {
      const cnt = new Map(); for (const x of A.semEtapa) for (const l of x.locs) cnt.set(l, (cnt.get(l) || 0) + 1);
      add('media', 'Processos sem localizador de etapa',
        `${fmtN(A.semEtapa.length)} processo(s) estão apenas em localizadores que não indicam a providência pendente (competência/acervo, marcadores ou de sistema): ${[...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l, q]) => `${nomeLoc(l)} (${q})`).join('; ')}.`,
        'Conferir cada processo e incluí-lo no localizador da etapa em que se encontra (aguardando prazo, cumprir, concluso etc.). Sem isso, o processo só é encontrado por pesquisa e pode ficar sem andamento.', { lista: A.semEtapa.map((x) => x.p) });
    }
    if (A.conteiners && A.conteiners.length) add('baixa', 'Localizadores de competência/acervo',
      `${fmtN(A.conteiners.length)} localizador(es) só identificam a competência ou o acervo: ${A.conteiners.map((x) => `${nomeLoc(x.nome)} (${fmtN(x.qtd)})`).join('; ')}.${A.regrasCompetencia ? ` ${fmtN(A.regrasCompetencia)} regra(s) ativa(s) já usam o critério “Competência”.` : ''}`,
      'Separar a competência é útil num juízo com várias competências, mas esses localizadores não dizem o que falta fazer no processo. O eproc já permite filtrar por competência nas pesquisas (Relatório Geral) e nas regras (critério “Competência”). Se mantidos, usá-los como marcadores, garantindo que todo processo esteja também num localizador de etapa; o painel conta esses localizadores em “Sinalizadores e outros”, e não como etapa.');
    if (A.inexistentes.length) add('media', 'Localizadores citados em regras e não encontrados',
      `${fmtN(A.inexistentes.length)} localizador(es) usados em regras ativas não constam da lista de localizadores do campo “Localizador” da Lista de Processos: ${A.inexistentes.slice(0, 6).map((x) => `${nomeLoc(x.nome)} (regra ${x.regras.join(', ')}; ${x.onde.join('/')})`).join('; ')}${A.inexistentes.length > 6 ? '…' : ''}.`,
      'Conferir se o localizador foi renomeado ou desativado; se sim, atualizar a regra (destino inexistente faz a regra não incluir o processo em lugar nenhum; origem inexistente faz a regra nunca rodar). A diferença pode ser só de grafia: confirmar no eproc.');
    if (A.semSaida.length) add('media', 'Localizadores de aguardo sem regra de saída',
      `${fmtN(A.semSaida.length)} localizador(es) de aguardo com processos não são origem de nenhuma regra ativa: ${A.semSaida.slice(0, 6).map((x) => `${nomeLoc(x.nome)} (${x.qtd}${x.mediana != null ? `, mediana ${x.mediana} d` : ''})`).join('; ')}${A.semSaida.length > 6 ? '…' : ''}.`,
      'Criar regra de decurso de prazo (ou de juntada de petição) com origem nesses localizadores, ou incluí-los na origem de uma regra existente; sem isso, a saída depende de conferência manual.');
    if (A.teste.length) add('baixa', 'Regras em teste ativas', `${fmtN(A.teste.length)} regra(s) ativa(s) em grupo de teste ou monitoramento (${[...new Set(A.teste.map((x) => x.grupo))].map((g) => corta(g, 40)).join('; ')}).`, 'Concluir o teste: incorporar a regra ao grupo definitivo ou desativá-la. Regras em teste por tempo indeterminado dificultam saber qual automação está valendo.');
    if (false && A.desativadas.length) add('baixa', 'Regras desativadas', `${fmtN(A.desativadas.length)} regra(s) desativada(s): ${A.desativadas.slice(0, 15).join(', ')}${A.desativadas.length > 15 ? '…' : ''}.`, 'Avaliar a exclusão das que não serão reaproveitadas, para simplificar a lista.');
    if (A.erros.length) add('media', 'Localizadores de erro com processos', `${A.erros.map((x) => `${nomeLoc(x.nome)} (${x.qtd})`).join('; ')}.`, 'Tratar os processos e identificar a causa recorrente do erro (regra, cadastro, intimação); se vier de regra, corrigir a regra.');
    for (const g of A.genericos) add(g.qtd >= 50 ? 'media' : 'baixa', `${g.rotulo}: ${nomeLoc(g.nome)}`,
      `${fmtN(g.qtd)} processo(s)${g.mediana != null ? `; mediana de ${fmtN(g.mediana)} dias no localizador; ${fmtN(g.acima30)} há mais de 30 dias` : ''}.` +
      (g.eventos.length ? ` Últimos eventos mais frequentes: ${g.eventos.map(([e, q]) => `${e} (${q})`).join('; ')}.` : '') + (g.classes.length ? ` Classes: ${g.classes.map(([e, q]) => `${e} (${q})`).join('; ')}.` : ''),
      (g.tipo === 'generico' && /^\(g\)/i.test(norm(g.nome)) ? 'Especificar o tipo de ato esperado do gabinete (ex.: despacho inicial, saneamento, cumprimento de sentença, homologação de cálculo, embargos de declaração), para medir o tempo de cada tipo e priorizar.' : g.sugestao) + (g.eventos.length > 1 && g.tipo !== 'pessoal' ? ` Pelos eventos encontrados, uma divisão possível seria: ${g.eventos.slice(0, 3).map(([e]) => `“${e}”`).join(', ')}.` : ''));
  }
  const ordem = { alta: 0, media: 1, baixa: 2 };
  return itens.sort((a, b) => ordem[a.prio] - ordem[b.prio]);
}
const PRIO = { alta: ['Alta', 'div'], media: ['Média', 'aten'], baixa: ['Baixa', 'na'] };
/* ---------- v1.29: redação correicional — determinações (correção obrigatória) e recomendações ---------- */
// Cada ponto apurado recebe: natureza (det = determinação; rec = recomendação), destinatário, fundamento e providência.
// A providência é escrita no infinitivo, para compor “Determina-se à Unidade, no prazo de N dias: <providência>”.
// v1.32: o destinatário é sempre a Unidade (sem separar Secretaria e Gabinete); a coluna de destinatário da tabela fica só como registro.
// A natureza pode ser alterada no painel, item a item (fica salva neste navegador); o prazo é informado no painel.
const DEST_UNIDADE = 'à Unidade';
const REDACAO = [
  [/^Conclusos fora do gabinete$/, 'det', 'secGab', 'O processo concluso deve estar em localizador de gabinete do tipo do ato, para o controle do prazo do magistrado.', null],
  [/^Situação de suspensão no eproc, sem localizador de suspensão$/, 'det', 'sec', 'O processo suspenso ou sobrestado deve estar em localizador de suspensão, fora das etapas ativas.', 'incluir cada processo indicado no localizador de suspensão/sobrestamento, com o motivo e a data prevista de retomada, e retirá-lo dos localizadores de etapas ativas.'],
  [/^Em localizador de suspensão, sem situação de suspensão no eproc$/, 'det', 'sec', 'O localizador de suspensão deve corresponder à situação processual registrada no eproc.', 'conferir cada processo indicado: havendo determinação de suspensão, lançar o evento de suspensão/sobrestamento; não havendo, ou encerrada a suspensão, retirá-lo do localizador de suspensão e dar-lhe andamento.'],
  [/^Situação de baixa\/arquivamento ainda em localizador$/, 'det', 'sec', 'Processo baixado ou arquivado não deve permanecer em localizador do órgão.', 'retirar dos localizadores os processos baixados/arquivados indicados ou, se a baixa foi lançada por equívoco, regularizá-la.'],
  [/^Remetido a outra instância e em localizador de etapa ativa/, 'det', 'sec', 'Processo remetido a outra instância não deve permanecer em localizador de etapa ativa da Unidade.', 'conferir a remessa de cada processo indicado e transferi-lo para o localizador de aguardo do retorno da instância superior.'],
  [/^Situação de conclusão no eproc, fora de localizador de gabinete$/, 'det', 'secGab', 'O processo concluso deve estar em localizador de gabinete do tipo do ato.', 'incluir cada processo indicado no localizador de gabinete (G) do tipo do ato ou, não sendo mais necessário o ato, regularizar a conclusão.'],
  [/^Em localizador de gabinete, sem situação de conclusão no eproc$/, 'det', 'secGab', 'O localizador de gabinete deve corresponder à situação de conclusão no eproc.', 'conferir cada processo indicado e lançar a conclusão, se o ato do magistrado for necessário, ou retirá-lo do localizador de gabinete.'],
  [/^Processo ativo sem nenhum localizador do órgão$/, 'det', 'sec', 'Sem localizador do órgão, o processo fica fora do controle da Unidade.', 'incluir cada processo indicado no localizador da etapa em que se encontra.'],
  [/^Juiz leigo sem projeto no período e com outros atos$/, 'det', 'uni', 'O cadastro de usuário deve corresponder à função efetivamente exercida; os atos do juiz leigo devem ser lançados nos modelos e com o evento próprios, para homologação pelo magistrado.', 'verificar a função efetivamente exercida pela(s) pessoa(s) indicada(s) e regularizar o cadastro de usuário no eproc; atuando como juiz leigo, lançar os projetos nos modelos de documento e com o evento próprios do juiz leigo.'],
  [/^Ato do magistrado lançado com movimento de serventuário$/, 'det', 'gab', 'O ato do magistrado deve ser lançado com movimento do grupo Magistrado da Tabela Processual Unificada do CNJ (Julgamento, Decisão ou Despacho), e não com movimento do grupo Serventuário.', 'retificar, quando cabível, o movimento lançado nos processos indicados e adotar, na assinatura das minutas, o evento correspondente do grupo Magistrado da TPU.'],
  [/^Processos no gabinete sem conclusão em aberto$/, 'det', 'secGab', 'O processo só deve permanecer no gabinete enquanto houver ato do magistrado pendente.', 'conferir cada processo indicado: proferido o ato, retirá-lo do localizador de gabinete; pendente o ato, lançar a conclusão; e ajustar a regra de automação que deveria retirar o processo do gabinete após o ato.'],
  [/^Aguardando audiência sem data futura$/, 'det', 'sec', 'O localizador de aguardo de audiência só deve conter processos com audiência designada. Uma regra de retirada após o evento de audiência realizada evita a permanência indevida.', 'conferir cada processo indicado e: realizada ou cancelada a audiência, dar andamento e atualizar o localizador; pendente de designação, designá-la ou incluir o processo no localizador de designação de audiência.'],
  [/^Conclusão cancelada e reenviada à conclusão$/, 'det', 'sec', 'O cancelamento seguido de nova conclusão zera o tempo de conclusão e reduz indevidamente o tempo aferido. A correção do tipo da conclusão (ex.: despacho → sentença) ou do magistrado deve ser feita pela retificação da conclusão, que preserva a data original.', 'abster-se de cancelar e reenviar a conclusão para corrigir o tipo do ato ou o magistrado, utilizando a retificação da conclusão; e informar, para cada caso indicado, o motivo do cancelamento.'],
  [/^Atos de juiz leigo juntados sem assinatura de magistrado$/, 'det', 'magSec', 'A decisão do juiz leigo deve ser submetida ao juiz togado (Lei nº 9.099/1995, art. 40); pelo Manual do Juiz Leigo, o documento só é inserido nos autos após a assinatura do magistrado.', 'conferir cada caso indicado (assinaturas da minuta e eventual homologação por ato separado) e, não havendo homologação, submeter o ato ao magistrado ou adotar a providência cabível; abster-se de juntar aos autos ato do juiz leigo sem a assinatura do magistrado.'],
  [/^Sentenças\/despachos\/decisões sem assinatura de magistrado$/, 'det', 'magSec', 'Sentença, decisão ou despacho deve conter a assinatura do magistrado.', 'conferir cada caso indicado e regularizar o ato, submetendo-o à assinatura do magistrado ou adotando a providência cabível.'],
  [/^Minutas sem assinante reconhecido como magistrado$/, 'rec', 'uni', 'O painel não reconheceu o papel do assinante; o apontamento depende de conferência.', 'conferir no eproc quem assinou as minutas indicadas; tratando-se de magistrado, o apontamento fica sem efeito.'],
  [/^Juiz leigo assinando modelo comum de minuta$/, 'det', 'leigo', 'O Manual do Juiz Leigo (TJPR, item 6.1) torna obrigatório o uso dos modelos próprios do juiz leigo, que garantem a dupla assinatura e a contabilização dos atos.', 'utilizar exclusivamente os modelos PARECER DO JUIZ LEIGO, DESPACHO/DECISÃO - JUIZ LEIGO e EMBARGOS DECLARAÇÃO - JUIZ LEIGO para os atos do juiz leigo.'],
  [/^Atos do juiz leigo aguardando homologação$/, 'rec', 'gab', 'Manual do Juiz Leigo, itens 12, 13 e 15.', 'encaminhar as minutas indicadas à assinatura do magistrado e manter, na Área de Trabalho, a preferência de controle sugerida no item 15 do Manual (tipo “Parecer do Juiz Leigo”, status “Assinada”, situação “MOVIMENTO - AGUARDA SENTENÇA”).'],
  [/^Parecer do juiz leigo aguardando homologação fora da situação/, 'det', 'sec', 'O Manual do Juiz Leigo (item 11.2) informa que o sistema só permite a assinatura do magistrado no parecer se o processo estiver em “MOVIMENTO - AGUARDA SENTENÇA”, situação dada pelo evento “Conclusos para julgamento”.', 'regularizar a movimentação dos processos indicados, para viabilizar a assinatura do magistrado no parecer.'],
  [/^Remessas ao juiz leigo × localizadores$/, 'det', 'sec', 'Todo processo remetido ao juiz leigo deve estar no localizador do juiz leigo e dele sair na devolução.', 'conferir os processos indicados, regularizar as remessas sem devolução e os processos no localizador sem remessa registrada, e manter o localizador do juiz leigo de acordo com o Relatório de remessas em aberto.'],
  [/^Remessas ao juiz leigo acima da referência$/, 'rec', 'uni', 'A referência de dias é a configurada no painel.', 'cobrar a devolução dos projetos em atraso e, havendo concentração da demora, redistribuir a carga entre os juízes leigos.'],
  [/^Regras duplicadas$/, 'rec', 'chefia', 'Regras idênticas executam em duplicidade e dificultam a manutenção.', 'manter apenas uma das regras (ex.: a de menor número) e desativar as demais.'],
  [/^Regras com a mesma origem e o mesmo gatilho, destinos diferentes$/, 'rec', 'chefia', null, null],
  [/^Localizador do tipo “retorno de conclusão”$/, 'det', 'secGab', null, null],
  [/^Localizadores de divisão de trabalho$/, 'rec', 'chefia', 'A divisão de trabalho não substitui os localizadores de etapa; nomes com sigla de pessoa dificultam a continuidade em afastamentos.', 'assegurar que todo processo esteja também em localizador que indique a providência pendente e avaliar a substituição desses localizadores pelo filtro por dígito de distribuição, já disponível nas pesquisas e regras do eproc.'],
  [/^Processos sem localizador de etapa$/, 'det', 'sec', 'Sem localizador de etapa, o processo só é encontrado por pesquisa e pode ficar sem andamento.', 'incluir cada processo indicado no localizador da etapa em que se encontra (aguardando prazo, cumprir, concluso etc.).'],
  [/^Localizadores de competência\/acervo$/, 'rec', 'chefia', 'Esses localizadores identificam a competência, não a providência pendente; o eproc já permite filtrar por competência nas pesquisas e nas regras.', 'usar esses localizadores apenas como marcadores, assegurando que todo processo esteja também em localizador de etapa, ou substituí-los pelo filtro de competência.'],
  [/^Localizadores citados em regras e não encontrados$/, 'det', 'chefia', 'Destino inexistente faz a regra não incluir o processo em localizador algum; origem inexistente faz a regra nunca ser executada. A diferença pode ser só de grafia.', 'conferir, no eproc, os localizadores indicados e atualizar as regras que citam localizador renomeado ou desativado.'],
  [/^Localizadores de aguardo sem regra de saída$/, 'rec', 'chefia', 'Sem regra de saída, a retirada do processo depende de conferência manual.', 'criar regra de decurso de prazo ou de juntada de petição com origem nesses localizadores, ou incluí-los na origem de regra existente.'],
  [/^Regras em teste ativas$/, 'rec', 'chefia', 'Regras em teste por tempo indeterminado dificultam saber qual automação está valendo.', 'concluir o teste, incorporando a regra ao grupo definitivo ou desativando-a.'],
  [/^Localizadores de erro com processos$/, 'det', 'sec', 'Processos em localizador de erro dependem de tratamento manual.', 'tratar os processos dos localizadores de erro e corrigir a causa recorrente (regra de automação, cadastro ou intimação).'],
  [/^Precatórios e RPV sem localizador próprio$/, 'rec', 'chefia', null, null],
  [/^Localizador de RPV\/precatório comum/, 'rec', 'chefia', null, null],
  [/^Localizador que mistura RPV e precatório$/, 'rec', 'chefia', null, null],
  [/^RPV aguardando pagamento há mais de 60 dias/, 'det', 'secGab', null, null],
  [/^RPV expedida sem registro de pagamento nos eventos$/, 'det', 'sec', 'O registro do evento de pagamento é necessário para que o controle pelo eproc seja confiável.', 'conferir cada processo indicado: havendo pagamento, juntar o comprovante e dar andamento; desatendida a requisição, fazer conclusão ao magistrado; e registrar o evento de pagamento de forma padronizada.'],
  [/^Requisições a expedir paradas$/, 'rec', 'sec', 'O prazo de pagamento só começa com a entrega da requisição ao ente devedor. Não há prazo legal específico para a expedição conhecido pelo painel; os 30 dias são referência interna de acompanhamento.', 'priorizar a expedição das requisições pendentes.'],
  [/^Pagamentos de requisição aguardando levantamento$/, 'det', 'sec', 'Os 30 dias são referência interna de acompanhamento. Uma regra pelo evento de pagamento evita a espera.', 'expedir alvará ou transferência nos processos com pagamento comprovado, intimar a parte e dar prosseguimento (extinção da execução e arquivamento).'],
  [/^Aguardo de pagamento de RPV sem regra de saída$/, 'rec', 'chefia', null, 'criar regra de decurso de prazo (60 dias) com origem nesse localizador, levando a “(C) Verificar pagamento RPV”, e regra pelo evento de pagamento, levando a “(C) RPV paga – expedir alvará/transferência”.'],
  [/^Precatórios aguardando pagamento$/, 'rec', 'sec', null, 'manter conferência periódica (ao menos anual, conforme o calendário do art. 100, § 5º, da Constituição) da situação dos precatórios e do registro do pagamento no eproc.'],
  [/^Processos com prioridade legal sem movimentação há mais de 60 dias$/, 'det', 'secGab', 'Tramitação prioritária (CPC, art. 1.048).', 'verificar a providência pendente em cada processo indicado e dar-lhe andamento prioritário.'],
  [/^Prioridade legal sem filtro ou marcador próprio$/, 'rec', 'uni', 'Tramitação prioritária (CPC, art. 1.048).', 'usar a pesquisa por prioridade (coluna “Prioridade de Atendimento” da Lista de Processos) na rotina da Unidade, ou um marcador próprio.'],
  [/: acima de \d+ dias no localizador$/, 'det', 'uni', null, null],
  [/: sem localizador de controle$/, 'rec', 'uni', null, null],
];
// sugestão antiga → providência no infinitivo, com a primeira letra minúscula
const minIni = (s) => String(s || '').replace(/^\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ])(?=[a-záéíóúâêôãõç])/, (m, c) => c.toLowerCase());
function aplicarRedacao(x) {
  const r = REDACAO.find(([rx]) => rx.test(x.tema));
  x.natPadrao = r ? r[1] : (x.prio === 'alta' ? 'det' : 'rec');
  x.dest = r ? r[2] : 'uni';
  x.fund = x.fund || (r && r[3]) || '';
  x.prov = minIni((r && r[4]) || x.prov || x.sugestao || '');
  return x;
}
// natureza efetiva (padrão ou escolhida no painel) e texto da providência
const natDe = (x) => (st.natOv && st.natOv[x.tema]) || x.natPadrao || 'rec';
const NAT = { det: ['Determinação', 'div'], rec: ['Recomendação', 'aten'] };
const PRAZO_PADRAO = 60;   // v1.30: prazo padrão da CGJ para a regularização de todas as pendências (editável no painel)
const prazoTexto = () => { const n = st.prazoDet || PRAZO_PADRAO; return `${fmtN(n)} (${porExtenso(n)}) dias`; };
function porExtenso(n) {
  const u = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const d = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  n = Math.floor(+n); if (!(n >= 0) || n > 999) return String(n);
  if (n < 20) return u[n];
  if (n < 100) return d[Math.floor(n / 10)] + (n % 10 ? ' e ' + u[n % 10] : '');
  const c = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  if (n === 100) return 'cem';
  return c[Math.floor(n / 100)] + (n % 100 ? ' e ' + porExtenso(n % 100) : '');
}
function textoProvidencia(x) {
  const dest = DEST_UNIDADE;
  return natDe(x) === 'det' ? `Determina-se ${dest}, no prazo de ${prazoTexto()} a contar do recebimento da ata correicional: ${x.prov}` : `Recomenda-se ${dest}: ${x.prov}`;
}
function ordenarOrientacoes(O) {
  const ordem = { alta: 0, media: 1, baixa: 2 };
  return O.sort((a, b) => (natDe(a) === 'det' ? 0 : 1) - (natDe(b) === 'det' ? 0 : 1) || ordem[a.prio] - ordem[b.prio]);
}
function renderOrientacoes(M) {
  const O = M.OR, card = $('#cardOrient');
  if (!O.length) { card.hidden = true; return; }
  card.hidden = false;
  const nDet = O.filter((x) => natDe(x) === 'det').length;
  $('#notaOrient').textContent = `${fmtN(O.length)} ponto(s) apurado(s): ${fmtN(nDet)} determinação(ões) e ${fmtN(O.length - nDet)} recomendação(ões). “Fato constatado”: dado lido do eproc. “Determinação”: correção obrigatória, no prazo fixado; “Recomendação”: aperfeiçoamento da organização ou das rotinas, sem prazo. A natureza de cada item pode ser alterada na coluna “Natureza” (fica salva neste navegador).`;
  const pz = $('#prazoDet'); if (pz && document.activeElement !== pz) pz.value = st.prazoDet || '';
  if ($('#prazoMsg')) $('#prazoMsg').textContent = (st.prazoDet || PRAZO_PADRAO) === PRAZO_PADRAO ? `Prazo padrão: ${PRAZO_PADRAO} dias para a regularização de todas as pendências, a contar do recebimento da ata correicional pela Unidade.` : `Prazo alterado (o padrão é de ${PRAZO_PADRAO} dias).`;
  const cg = O.find((x) => x.tabela);
  $('#orientConc').innerHTML = cg ? `<h3 class="sub">Conclusos fora do gabinete, por localizador</h3><div class="sx"><table><thead><tr><th>Localizador onde está</th><th class="r">Processos</th><th>Conclusão para</th><th class="r">Idade média da conclusão</th><th class="r">Mais antiga</th><th>Providência</th><th></th></tr></thead><tbody>${
    cg.tabela.map((x, i) => { st.listas['ocg' + i] = x.ps; return `<tr><td>${esc(nomeLoc(x.loc))}</td><td class="r"><b>${fmtN(x.ps.length)}</b></td><td>${esc(Object.entries(x.tipos).map(([t, q]) => `${t} ${q}`).join('; '))}</td><td class="r">${x.media != null ? fmtN(x.media) + ' d' : '—'}</td><td class="r">${x.max != null ? fmtN(x.max) + ' d' : '—'}</td><td>${esc(x.orient)}</td><td><button type="button" class="btn btn-s btn-sec" data-copiar="ocg${i}">copiar números</button></td></tr>`; }).join('')}</tbody></table></div>
    <p class="nota">Um processo pode estar em mais de um localizador; por isso a soma da tabela pode passar do total.</p>` : '';
  $('#tabOrient').innerHTML = `<thead><tr><th title="Marcar para incluir no relatório">Incluir</th><th>Natureza</th><th>Prioridade</th><th>Tema</th><th>Fato constatado</th><th>Providência</th></tr></thead><tbody>${O.map((x, i) => {
    if (x.lista) st.listas['ori' + i] = x.lista; const p = PRIO[x.prio], nt = natDe(x);
    return `<tr><td><input type="checkbox" class="ori-sel" data-i="${i}" aria-label="Incluir no relatório" ${nt === 'det' || x.prio !== 'baixa' ? 'checked' : ''}></td>` +
      `<td><select class="ori-nat" data-i="${i}" aria-label="Natureza do item"><option value="det"${nt === 'det' ? ' selected' : ''}>Determinação</option><option value="rec"${nt === 'rec' ? ' selected' : ''}>Recomendação</option></select>${st.natOv && st.natOv[x.tema] && st.natOv[x.tema] !== x.natPadrao ? '<br><small>(alterada)</small>' : ''}</td>` +
      `<td><span class="conf conf-${p[1]}">${p[0]}</span></td><td><b>${esc(x.tema)}</b></td><td>${esc(x.fato)}${x.lista && x.lista.length ? `<br><button type="button" class="btn btn-s btn-sec" data-copiar="ori${i}">${fmtN(x.lista.length)} processo(s) · copiar</button>` : ''}</td>` +
      `<td>${esc(textoProvidencia(x))}${x.fund ? `<br><small><b>Fundamento:</b> ${esc(x.fund)}</small>` : ''}</td></tr>`; }).join('')}</tbody>`;
}
// v1.29: natureza (determinação/recomendação) escolhida item a item e prazo das determinações — salvos neste navegador
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('.ori-nat');
  if (sel && st.M && st.M.OR) {
    const x = st.M.OR[+sel.dataset.i]; if (!x) return;
    const marcados = new Set([...document.querySelectorAll('#tabOrient .ori-sel:checked')].map((c) => st.M.OR[+c.dataset.i]));
    st.natOv = { ...(st.natOv || {}) }; if (sel.value === x.natPadrao) delete st.natOv[x.tema]; else st.natOv[x.tema] = sel.value;
    await salvarConfig('naturezaOrientacao', st.natOv);
    ordenarOrientacoes(st.M.OR); renderOrientacoes(st.M);
    document.querySelectorAll('#tabOrient .ori-sel').forEach((c) => { const y = st.M.OR[+c.dataset.i]; c.checked = marcados.has(y) || y === x; });
    return;
  }
  if (e.target.id === 'prazoDet') {
    const v = Math.round(+e.target.value); st.prazoDet = v >= 1 && v <= 365 ? v : PRAZO_PADRAO;
    await salvarConfig('prazoDeterminacoes', st.prazoDet);
    const marcados = [...document.querySelectorAll('#tabOrient .ori-sel')].map((c) => c.checked);
    if (st.M) { renderOrientacoes(st.M); document.querySelectorAll('#tabOrient .ori-sel').forEach((c, i) => { c.checked = marcados[i]; }); }
  }
});
// v0.43: aviso de captura parcial da tela de remessas (só a página que estava aberta)
const avisoRemessasIncompletas = (RM) => !RM || !RM.incompleta ? '' : `<div class="aviso"><b>Remessas possivelmente incompletas:</b> ${RM.incompleta.total ? `a tela informa ${fmtN(RM.incompleta.total)} remessa(s), mas só ${fmtN(RM.incompleta.lidas)} foram lidas` : `foram lidas ${fmtN(RM.incompleta.lidas)} linhas, exatamente uma página cheia`}. A consulta automática percorre todas as páginas da tela; se faltar alguma, a próxima coleta completa a leitura.</div>`;
function renderRemessas(M) {
  const RM = M.RM, el = $('#leigoRemessas');
  if (!el) return;
  if (RM.naoAplicavel) { el.innerHTML = `<h3 class="sub">Relatório de remessas em aberto</h3><p class="nota">${esc(RM.motivo)}.</p>`; return; }   // v0.95
  if (!RM.ok) { el.innerHTML = `<h3 class="sub">Relatório de remessas em aberto</h3><p class="nota">Sem dados: ${esc(RM.motivo)}. A consulta automática (envio direto e pesquisa pela própria tela) não trouxe a tabela.</p>`; return; }
  if (RM.agregado) { el.innerHTML = `<h3 class="sub">Relatório de remessas em aberto</h3><p class="nota">Fonte: ${esc(RM.fonte)} em ${new Date(RM.em).toLocaleString('pt-BR')}. A tela trouxe só totais por pessoa (sem números de processo), por isso não há cruzamento processo a processo. Total: ${fmtN(RM.total)}; nos localizadores “com o juiz leigo”: ${fmtN(RM.qtdCom)}.</p>
    <div class="sx"><table><thead><tr><th>Juiz(a) leigo(a)</th><th class="r">Remessas em aberto</th></tr></thead><tbody>${RM.porLeigo.map((x) => `<tr><td>${esc(x.nome)}</td><td class="r"><b>${fmtN(x.n)}</b></td></tr>`).join('')}</tbody></table></div>`; return; }
  const avisoInc = avisoRemessasIncompletas(RM);
  el.innerHTML = `<h3 class="sub">Relatório de remessas em aberto</h3>${avisoInc}<p class="nota">Fonte: ${esc(RM.fonte)} em ${new Date(RM.em).toLocaleString('pt-BR')}. ${fmtN(RM.total)} remessa(s) em aberto${RM.registros != null && RM.registros !== RM.total ? ` (a tela informa ${fmtN(RM.registros)} registros)` : ''}. Cruzamento com os localizadores “com o juiz leigo” (${fmtN(RM.qtdCom)} processos): ${fmtN(RM.ambos)} nos dois, ${fmtN(RM.soRelatorio.length)} só no relatório, ${fmtN(RM.soLocalizador.length)} só no localizador (entre os lidos).</p>
    <div class="sx"><table><thead><tr><th>Juiz(a) leigo(a)</th><th class="r">Remessas em aberto</th><th class="r">Média (dias)</th><th class="r">Mediana</th><th class="r">Mais antiga</th><th class="r">Acima de ${RM.lim} dias</th><th></th></tr></thead><tbody>${
    RM.porLeigo.map((x, i) => { st.listas['rem' + i] = x.procs; return `<tr><td>${esc(x.nome)}</td><td class="r"><b>${fmtN(x.n)}</b></td><td class="r">${x.media != null ? fmtN(x.media) : '—'}</td><td class="r">${x.mediana != null ? fmtN(x.mediana) : '—'}</td><td class="r">${x.max != null ? fmtN(x.max) : '—'}</td><td class="r">${x.acima ? `<b class="tx-crit">${fmtN(x.acima)}</b>` : '0'}</td><td><button type="button" class="btn btn-s btn-sec" data-copiar="rem${i}">copiar números</button></td></tr>`; }).join('')}</tbody></table></div>`;
}

const VERSAO_COLETOR = 81;   // v1.28: coluna “Usuário” (criador) da Área de Trabalho; sigla da Lista de Usuários ·     v1.27: Área de Trabalho — forma das células do criador e do assinante indicado (diagnóstico) ·     v1.26: texto bruto da dica da célula “Assinante efetivo” (nomes dos assinantes) ·    v1.25: célula “Assinante efetivo” com mais de um assinante na mesma linha (juiz leigo + magistrado) ·    v1.24: eventos de usuários externos (juízes leigos); Área de Trabalho — coluna do criador e forma da célula de assinantes ·    v1.23: Área de Trabalho — todos os modelos do juiz leigo (inclui PARECER DO JUIZ LEIGO), com assinante indicado e situação do processo ·    v1.22: documentos de juiz leigo só pelos tipos com “leigo” no nome (sem “PROJETO DE SÚMULA”) ·    v1.20: Área de Trabalho — documentos de juiz leigo e atos sem assinatura de magistrado ·   v1.19: coleta detalhada — localizador sem tabela pesquisado de novo e registrado no diagnóstico ·   v1.18 (só painel): localizadores confirmados pelo usuário como sem nome de pessoa ficam visíveis no diagnóstico ·   v1.17: listas dos atos — páginas seguintes com o hdnInfraHashCriterios da própria resposta ·   v1.16: listas dos atos — páginas seguintes pelo campo de página quando a tela não traz o seletor ·  v1.14: listas dos atos com a data de cada evento (minuta × evento do mesmo dia) ·  v1.13: classificação de despacho/decisão pelos textos dos movimentos da TPU (tpu.js) ·  v1.12: distribuição — toda pesquisa mensal sem resposta refeita em tela nova; audiências por semana por tipo ·  v1.11: lista redesenhada igual vale como resposta; nomes de servidores fora do diagnóstico; erro da distribuição pela tela no diagnóstico ·  v1.10: baixados por situação refeitos em tela nova; feriados sem a consulta de tipo vazio ·  v1.09: distribuição — pesquisa com resultado igual ao da anterior refeita em tela nova ·  v1.08: feriados e suspensões de prazo do eproc ·  v1.03: perfis — uma consulta por nome limpo, origem e papel no diagnóstico; relatório completo; parados com os demais localizadores ·  v1.02: perfis — nome limpo e diagnóstico das consultas ·  v1.01: perfis de usuário dos juízes leigos (critério de perfil único) ·  v1.0: TPU (todos os atos do magistrado; movimento de serventuário em ato do magistrado: Estatística de Minutas Tipo × Evento) ·  v0.98: remessas a outra instância e redistribuições pelo Relatório da Movimentação; v0.97: baixas, cancelamentos e retificações pelo Relatório da Movimentação; leitura do Relatório Geral com recuperação e diagnóstico da página que não carrega; v0.96: remessas aos leigos também conforme o filtro de competência; v0.95: remessas aos leigos só com competência de Juizado Cível ou da Fazenda; v0.94: diagnóstico com as telas do menu ligadas a baixa/arquivamento; v0.93: Relatório de Audiências antes dos eventos; com a pauta completa, sem leitura de eventos por motivo de audiência; v0.92: nenhuma coleta com teto de linhas, páginas, processos ou consultas; v0.91: coleta detalhada sem teto de processos e de páginas por localizador; v0.90: links dos conclusos pelo Relatório Geral; localizadores de gabinete, conclusão e juiz leigo lidos primeiro na coleta detalhada; v0.86: diagnóstico da pesquisa sem resposta com as linhas que a tela já mostrava antes do clique; v0.84: distribuição pela tela — conferência dos baixados por situação de baixa e soma mês a mês quando ficaram de fora; v0.83: distribuição pela tela refeita sem situação marcada ou só com as não baixadas quando a tela recusa todas as situações; datas pelo calendário via silenciar.js; texto dos avisos mais legível; v0.82: datas da distribuição também pela função do calendário da tela; diagnóstico com navegação, avisos dos campos e situações desativadas; v0.81: distribuição pela tela tentada de novo após 1 hora quando falhou; mais palavras legíveis na forma do texto da resposta; v0.78: pesquisa pela tela repetida uma vez quando não responde; forma do texto da resposta no diagnóstico; v0.77: competências pelo botão em telas recém-abertas, diagnóstico da distribuição pela tela; v0.76: competências disponíveis (botão), filtro por competência na coleta, distribuição com baixados pela tela do Relatório Geral; v0.75: Relatório de Audiências — total conta audiências (linhas), não processos; v0.74: Relatório de Audiências — contador “(0)” vale como período vazio; v0.72: tipo de usuário da Lista de Usuários na produtividade; v0.71: Lista de Usuários pelo “Consultar” sem filtro; v0.70: Lista de Usuários – tabela pela legenda ou coluna “Usuário”, espera do script da tela; v0.69: Lista de Usuários pela lista que a tela já mostra ao abrir; v0.68: competência pelo filtro do Relatório Geral; v0.67: competência pela capa; v0.66: remessas em aberto (DataTables); v0.29: pesquisa do Relatório da Movimentação pela função do botão
// Critérios cujos valores são listas públicas do eproc (não passam pela anonimização)
const CRIT_PUBLICOS = /^(Competência|Classe|Rito|Prazo|Situação|Representação|Litisconsórcio|Tipo de pessoa|Tipo de parte|Juízo|Documentos|Motivo da devolução|Dígito da distribuição|Valor da causa|Dado complementar)$/;
// Opções de listas que podem conter nomes de pessoas (localizadores, grupos); as demais (órgãos, classes) são públicas
const listaComNomes = (cp) => /localizador|grupo/i.test(cp.nome + ' ' + (cp.rotulo || ''));
// Diagnóstico: tira de exemplos de eventos os nomes de partes ("(AUTOR - FULANO)", "Refer. ao Evento …") e sequências em maiúsculas
const MAIUSC_OK = /^(JEC|JEF|CEJUSC|CPC|CNJ|OAB|PR|TJPR|AR|SISBAJUD|RENAJUD|INFOJUD|PIX|PDF|URL|CPF|CNPJ|NUMPROC|RPV|FECHADO|ABERTO|PETIÇÃO|RÉPLICA|AUTOR|RÉU)$/;
function semPartes(s) {
  return String(s || '').replace(/Refer\.?\s*ao\s*Evento.*$/i, 'Refer. ao Evento […]')
    .replace(/\((AUTOR|AUTORA|RÉU|REU|RÉ|TERCEIRO|INTERESSADO|EXEQUENTE|EXECUTADO|REQUERENTE|REQUERIDO)[^)]*\)/gi, '($1 - [parte omitida])')
    .replace(/\b(?:[A-ZÀ-Ý][A-ZÀ-Ý.&'-]{1,}\s+){1,}[A-ZÀ-Ý][A-ZÀ-Ý.&'-]{1,}\b/g, (m) => m.split(/\s+/).every((w) => { const x = w.replace(/[.,]$/, ''); return MAIUSC_OK.test(x) || PARTICULAS.test(x) || /^(AO|AOS|A|O|OS|AS|COM|SEM|POR|PARA|EM|NO|NA)$/.test(x) || ehVocab(norm(x)); }) && m.split(/\s+/).some((w) => !PARTICULAS.test(w)) ? m : '[nome omitido]');
}
const contarFontes = (lst) => { const o = {}; for (const x of lst) for (const f of x.fontes) { const k = f.replace(/“[^”]*”/g, '“…”'); o[k] = (o[k] || 0) + 1; } return o; };
const anonResumo = (x, rot, i) => ({ quem: /não identificado/.test(x.nome) ? 'não identificado' : `${rot} ${i + 1} (nome omitido)`, atos12m: x.n, media: x.media, mediana: x.mediana, maior: x.max, emAberto: x.pend, idadeMediaEmAberto: x.pendMedia, porTipo: x.porTipo });
// v0.17: nome de pessoa em localizador pessoal (ex.: "(G) JEC - Fulano", mesmo de uma palavra só) sai do diagnóstico
// v1.15: textos de listas públicas do eproc (opções de campos que não são localizador/grupo — localidades, órgãos, classes,
// competências, situações —, juízos, órgão julgador, feriados e rótulos de prioridade): não passam pela troca de palavras dos nomes
// dos usuários (ex.: o sobrenome de um servidor apagava parte de “Cândido de Abreu” ou “São José dos Pinhais”)
function textosPublicosDiag(o, out = new Set(), chave = '') {
  if (Array.isArray(o)) { for (const x of o) textosPublicosDiag(x, out, chave); return out; }
  if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      if (k === 'opcoes' && Array.isArray(v)) { if (!listaComNomes({ nome: o.nome || '', rotulo: o.rotulo || '' })) for (const x of v) if (typeof x === 'string' && x) out.add(x); continue; }
      if (['opcoesOrgao', 'juizos', 'formasCompetenciaCapa', 'tiposDaTela', 'opcoesAtivasNomes'].includes(k) && Array.isArray(v)) { for (const x of v) if (typeof x === 'string' && x) out.add(x); continue; }
      if (['orgaoJulgador', 'comarca', 'juizo'].includes(k) && typeof v === 'string' && v) { out.add(v); continue; }
      if (k === 'amostra' && chave === 'feriadosEproc' && Array.isArray(v)) { for (const l of v) for (const x of (Array.isArray(l) ? l : [])) if (typeof x === 'string' && x) out.add(x); continue; }
      if (k === 'valores' && chave === 'prioridade' && Array.isArray(v)) { for (const l of v) if (Array.isArray(l) && typeof l[0] === 'string') out.add(l[0]); continue; }
      textosPublicosDiag(v, out, k);
    }
  }
  return out;
}
function semNomesPessoais(txt, M, publicos) { return protegerLocs(txt, (t) => semNomesPessoaisPub(t, M, publicos), true); }
function semNomesPessoaisPub(txt, M, publicos) {
  const guardados = [];
  if (publicos && publicos.size) for (const t of [...publicos].sort((a, b) => b.length - a.length)) {
    const q = JSON.stringify(t); if (!txt.includes(q)) continue;
    txt = txt.split(q).join(`"§§${guardados.length}§§"`); guardados.push(q);
  }
  txt = semNomesPessoaisTexto(txt, M);
  return guardados.length ? txt.replace(/"§§(\d+)§§"/g, (m, i) => guardados[Number(i)] || m) : txt;
}
function semNomesPessoaisTexto(txt, M) {
  const nomes = new Set();
  for (const [n] of (M.L ? M.L.itens : [])) if (ehPessoal(n) && !LOCS_VISIVEIS.has(nomeLoc(n)) && !LOCS_VISIVEIS.has(n)) {
    const resto = String(nomeLoc(n)).replace(/^\s*[\(\[]g[\)\]]\s*/i, '').replace(/^\s*(jec|gabinete)\s*-?\s*/i, '').replace(/^\s*-\s*/, '').replace(/[^\p{L}\s']/gu, ' ').trim();
    if (resto.length >= 3) nomes.add(resto);
  }
  for (const r of [...nomes].sort((a, b) => b.length - a.length)) txt = txt.replace(new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'g'), '[nome anonimizado]');
  // v1.10: em Teixeira Soares e Irati (coletores 64–66) prenomes de servidores apareceram em nomes de localizadores e de opções de campos
  // (ex.: “(F) PRENOME📌”, “🌈Prenome - Minuta Concluída”), de uma palavra só, em maiúsculas ou sem estar na lista de prenomes comuns.
  // Agora toda palavra (3+ letras, fora do vocabulário do eproc) dos nomes das pessoas lidas nesta coleta — Lista de Usuários da Unidade,
  // magistrados, juízes leigos e conciliadores — é trocada no diagnóstico, sem diferença de maiúsculas e acentos.
  const pal = new Set();
  const addNome = (n) => { for (const w of String(n || '').split(/[^\p{L}']+/u)) { const k = norm(w); if (k.length >= 3 && !PARTICULAS.test(k) && !VOCAB.has(k)) pal.add(k); } };
  const cc = (typeof st !== 'undefined' && st.coleta) || {};
  for (const u of ((cc.usuariosTipos && cc.usuariosTipos.usuarios) || [])) addNome(u.nome);
  for (const t of ((cc.usuariosTipos && cc.usuariosTipos.tipos) || [])) for (const n of (t.nomes || [])) addNome(n);
  const PS = M && M.PS;
  if (PS) for (const g of [PS.mags, PS.leigos, PS.concs]) for (const x of (g || [])) addNome(x.nome);
  if (pal.size) txt = txt.replace(/\p{L}[\p{L}']*/gu, (w) => pal.has(norm(w)) ? '[nome anonimizado]' : w);
  return txt;
}
function diagnostico(c, M) {
  const an = anonimizador();
  const mascarar = (s) => String(s || '').replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC').replace(/\d{20}/g, 'NUMPROC');
  const fa = c.fontes.find((f) => f.acao === 'automatizar_localizadores');
  const ta = fa && fa.tabelas.find((t) => t.estado);
  const estados = ta ? ta.estado.reduce((o, e) => { o[e.est] = (o[e.est] || 0) + 1; return o; }, {}) : null;
  return {
    versaoColetor: c.versao, versaoPainel: VERSAO_COLETOR, unidade: c.unidade, orgaoJulgador: nomeUnidade(c), juizos: c.orgao ? c.orgao.juizos : null, coletadoEm: c.coletadoEm, avisos: c.avisos,
    processosAtivos: { consultaEproc: c.ativos || null, distintosColetaDetalhada: M.A.det, baixadosExcluidos: M.A.inativos, coletaDetalhadaCompleta: M.A.detCompleta },
    // v0.39: situação processual (contagens, sem números de processo) e o resultado do cruzamento com os localizadores
    situacaoEproc: (() => { const S = M.SP, X = M.SX, g = c.relGeral && c.relGeral.situacoes;
      return { fonte: S.fonte, total: S.total, ativos: S.ativos ?? null, porGrupo: S.porGrupo, situacoes: S.itens.map((x) => `${x.situacao} [${x.grupo}]: ${x.qtd}`),
        relatorioGeral: g ? { ok: g.ok, motivo: g.motivo || null, opcoes: g.opcoes, opcoesAtivas: g.opcoesAtivas, consultadas: g.consultadas, variante: g.variante, paginasLidas: g.paginasLidas, paradaPorTotal: !!g.paradaPorTotal,
          totalDaTela: g.total ?? null, processosLidos: g.lidos ?? null, linhasLidas: g.linhasLidas ?? null, linhasSemNumero: g.semNumero ?? null, incompleta: !!g.incompleta, paradaDaLeitura: g.parada || null, detalheDaParada: g.detalheParada || null, recuperacoesDePagina: g.recuperacoes || null, filtrosDaTelaLimpos: g.camposLimpos || null,
          comProcessos: (g.itens || []).map((x) => `${x.situacao}: ${x.registros} (lidos ${(x.processos || []).length})`), resposta: g.resposta ? { titulo: g.resposta.titulo, mensagens: g.resposta.mensagens, tabelas: g.resposta.tabelas, tamanho: g.resposta.tamanho } : null } : 'não consultado (coleta anterior à v0.39 ou sem Relatório Geral no menu)',
        cruzamento: X && X.ok ? X.checagens.map((ch) => ({ conferencia: ch.titulo, processos: ch.procs.length, localizadores: [...new Set(ch.procs.flatMap((x) => x.locs))].slice(0, 8).map(an) })) : null,
        suspensos: X && X.suspensos ? { situacao: X.suspensos.situacao, somaLocalizadores: X.suspensos.localizadores, localizadores: X.suspensos.locs.map((l) => `${an(l.nome)}: ${l.qtd}`) } : null }; })(),
    listaLocalizadores: M.L ? { fonte: M.L.fonte, completa: !!M.L.completa, paginacao: M.L.paginacao, separacao: M.L.porColuna ? 'coluna ' + M.L.colSis : 'pelo nome (estimada)',
      valoresColunaSistema: M.L.porColuna ? [...M.L.valoresSis.entries()].slice(0, 12).map(([v, n]) => `${an(v) || '(vazio)'}: ${n}`) : null,
      totais: contarTipos(M.L) } : null,
    audiencias: M.audLocs.map((x) => ({ localizador: an(x.nome), responsavel: x.resp, corrigido: !!st.resp[x.nome], processos: x.qtd, lidos: x.lidos, comData: x.comData })),
    amostraColunaAudiencia: M.temColAud ? [...new Set(M.D.map((x) => x.audTxt).filter(Boolean).map((t) => an(t).replace(/\d/g, '9')))].slice(0, 8) : null,
    situacaoProcessual: M.porSit,
    conclusoes: M.concLocs.map((x) => ({ localizador: an(x.nome), tipoPeloNome: tipoAuto(x.nome), tipoEscolhido: st.tipoOv[x.nome] || null, processos: x.qtd, lidos: x.lidos, medianaDias: x.med })),
    temposConclusao: { noLocalizador: M.concResumo.tempoLoc || null, naSituacao: M.concResumo.tempoSit || null, daConclusaoAoAto: M.TA.conc.geral },
    conclusoesPorTipo: porTipoAto(M.concLocs).map((t) => ({ tipo: t.id, processos: t.qtd, porOutroLocalizador: t.procs.filter((p) => p.inferido).length, medianaDias: quantil(t.dias, 0.5) })),
    alvarasDepositos: M.alvLocs.map((x) => ({ localizador: an(x.nome), etapa: x.est, urgente: x.urgente, processos: x.qtd, lidos: x.lidos, medianaDias: x.med })),
    ultimosEventosConclusao: [...new Set(M.concLocs.flatMap((l) => l.procs.map((p) => an(String(p.ev || '').replace(/^[\d\/: ]+-?\s*/, '')))))].slice(0, 10),
    juizesLeigos: { limiar: M.limiarLeigo, regrasAtivas: M.regrasLeigo, localizadores: M.leigoLocs.map((x) => ({ localizador: an(x.nome), etapa: x.est, processos: x.qtd, lidos: x.lidos, medianaDias: x.med })) },
    localizadores: M.L ? M.L.itens.map(([n, q]) => ({ nome: an(n), tipo: M.L.tipos.get(n) === 'sistema' ? 'sistema' : 'órgão', etapa: faseDe(n), processos: q, corrigidoManualmente: !!st.override[n], ...(st.gabUso && st.gabUso.has(n) ? { gabinetePeloUso: true } : {}), ...(RX_GAB.test(norm(n)) ? { gabPeloNome: true } : {}) })) : [],
    // v1.05: localizadores tratados como gabinete pelo uso (situação de conclusão no eproc) e os de conclusão considerados
    contagemDeDias: { prazos: 'dias úteis (CPC, art. 219)', diasSemExpedienteInformados: st.feriadosExtra ? st.feriadosExtra.size : 0 },
    // v1.08: feriados e suspensões de prazo lidos da tela do eproc (dados públicos do calendário)
    feriadosEproc: c.feriadosEproc ? { ok: c.feriadosEproc.ok, motivo: c.feriadosEproc.motivo || null, tela: c.feriadosEproc.tela || null, acao: c.feriadosEproc.acao || null, cabecalho: c.feriadosEproc.cab || [],
      linhasLidas: (c.feriadosEproc.linhas || []).length, consultas: c.feriadosEproc.consultas || [], formularios: c.feriadosEproc.formularios || [], erroConsulta: c.feriadosEproc.erroConsulta || null,
      colunasUsadas: st.feriadosEproc ? st.feriadosEproc.colunas : null, registros: st.feriadosEproc ? st.feriadosEproc.itens.length : 0, diasSemPrazo: st.feriadosEproc ? st.feriadosEproc.datas.size : 0,
      ignorados: st.feriadosEproc ? st.feriadosEproc.ignorados : 0, semData: st.feriadosEproc ? st.feriadosEproc.semData : 0,
      comarca: c.feriadosEproc.comarca || null, motivoComarca: c.feriadosEproc.motivoComarca || null,
      foraPorLocalidade: st.feriadosEproc ? { registros: st.feriadosEproc.outraLocalidade, localidades: st.feriadosEproc.outrasLocalidades } : null,
      amostra: (c.feriadosEproc.linhas || []).slice(0, 12) } : 'não lida (coleta anterior à versão 1.08)',
    localizadoresGabinetePeloUso: [...(st.gabUso || new Map())].map(([n, x]) => ({ nome: an(n), processos: x.processos, comSituacaoDeConclusao: x.conclusao })),
    localizadoresDeConclusao: (M.concLocs || []).map((l) => ({ nome: an(l.nome), processos: l.qtd, tipo: tipoLoc(l.nome) })),
    automacao: M.R ? {
      total: M.R.todas.length, ativas: M.R.regras.length, desativadas: M.R.desativadas, marcaIncerta: M.R.marcaIncerta,
      marcaDesativadaNaPagina: estados, exemplosMarca: ta ? [...new Set(ta.estado.map((e) => e.est + ' | tr: ' + e.tr + ' | marca: ' + e.marca))].slice(0, 6) : null,
      regras: M.R.todas.map((r) => ({ num: r.num, ativa: r.ativa, etapa: r.fase, grupo: an(r.grupo), quando: an(r.gatilho.frase), onde: an(r.origem.texto),
        moveePara: an(r.destino.texto), acoes: r.acoes.map((a) => an(a.acao + (a.valor ? ': ' + a.valor : ''))),
        criterios: r.criterios.map((k) => k.rotulo + ': ' + (k.pessoa ? `${k.n} (omitido)` : CRIT_PUBLICOS.test(k.rotulo) ? k.resumo : an(k.resumo))) }))
    } : null,
    coletaDetalhada: c.detalhes ? { processos: c.detalhes.total, localizadores: Object.keys(c.detalhes.porLocalizador).length,
      cabecalhos: [...new Set(Object.values(c.detalhes.porLocalizador).map((d) => (d.cab || []).join(' | ')))],
      // v1.19: primeiro os localizadores com diferença entre esperado e lido (antes só os 60 primeiros apareciam)
      lidosVsEsperados: Object.entries(c.detalhes.porLocalizador).map(([n, d]) => ({ localizador: an(n), esperado: d.qtd, lidos: d.linhas.length }))
        .sort((a, b) => (a.esperado === a.lidos) - (b.esperado === b.lidos)).slice(0, 60),
      comDiferenca: Object.values(c.detalhes.porLocalizador).filter((d) => d.qtd !== d.linhas.length).length,
      semTabela: c.detalhes.semTabela ? c.detalhes.semTabela.map((x) => ({ ...x, nome: an(x.nome) })) : null,
      pesquisasRepetidasComSucesso: c.detalhes.repetidas || 0,
      localizadoresNaoLidos: (M.L ? [...new Set(M.L.itens.map(([n]) => n))] : []).filter((n) => !c.detalhes.porLocalizador[n]).map(an).slice(0, 20) } : null,
    relatorioGeral: c.relGeral ? (() => { const g = c.relGeral, b = g.baixados;
      return { ok: g.ok, motivo: g.motivo, envioDiag: g.envioDiag ? { ...g.envioDiag, trechos: (g.envioDiag.trechos || []).map(mascarar), respostaTrechos: (g.envioDiag.respostaTrechos || []).map(mascarar) } : null, opcoesOrgao: g.opcoesOrgao, porJuizo: g.porJuizo || null, scripts: g.scripts || null, statusPadrao: g.statusPadrao, statusBaixa: g.statusBaixa, ativos: g.ativos, ativosComOrgaoJulgador: g.ativosOrgao ?? null,
        baixados: b ? { registros: b.registros, fonte: b.fonte || null, porSituacao: b.porSituacao || null, legenda: b.legenda, cabecalhoTela: b.cabOriginal || null, colunasGuardadas: b.cab, lidos: b.lidos, paginas: b.paginas, tabelas: b.tabelas,
          amostraFormato: (b.linhas || []).slice(0, 3).map((r) => r.map((v) => mascarar(an(v)).replace(/\d/g, '9'))) } : null,
        baixadosDescartados: g.baixadosDescartados || null,
        baixadosPorSituacao: g.baixadosPorSituacao || null,
        // v0.57: sem movimentação há mais de 60 dias (só contagens)
        semMovimentacao: g.semMovimentacao ? (({ processos, ...x }) => ({ ...x, lidos: (processos || []).length }))(g.semMovimentacao) : null,
        paradosPainel: M.P60 ? { fonte: M.P60.rg ? 'relatorio-geral' : 'lista-por-localizador', n: M.P60.n, lista: M.P60.lista.length, pelaListaPorLocalizador: M.P60.pelaLista ?? null, lidosLista: M.P60.lidosLista, soNaLista: M.P60.soNaLista ? M.P60.soNaLista.length : null, motivoRG: M.P60.motivoRG || null } : null }; })() : null,
    tempos: { ativosComAutuacao: M.T.ativos.length, maisAntigoDias: M.T.maisAntigo ? M.T.maisAntigo.idade : null, idadeMedia: M.T.mediaIdade, idadeMediana: M.T.medianaIdade,
      faixas: M.T.faixas, duracaoAteBaixa: M.T.dur },
    pautaAudiencias: { telas: M.P.telas.map((t) => ({ acao: t.acao, tela: t.texto, ok: t.ok, motivo: t.motivo, periodo: t.periodo, campos: t.campos, registros: t.registros, legenda: t.legenda,
        cabecalho: t.cab, linhas: t.itens.length, colData: t.colData, colTipo: t.colTipo, colSituacao: t.colSit, tabelas: t.tabelas,
        tipos: [...new Set(t.itens.map((x) => an(mascarar(x.tipo))))].slice(0, 10) })),
      conferencia: { processosNaPauta: M.P.procs.size, semLocalizadorDeAudiencia: M.P.semLocAud.length, foraDaColeta: M.P.foraColeta.length, dataProximaForaDaPauta: M.P.naoNaPauta.length,
        aguardandoSemAudienciaNaPauta: M.P.aguardaSemPauta.length, dataListaIgualPauta: M.P.dataIgual, dataListaDiferente: M.P.dataDif.length, repetidasEntreTelas: M.P.repetidas },
      // v0.47: Calendário de Audiências (contagens e forma dos títulos, sem números nem nomes)
      calendario: (() => { const C = c.calendario; if (!C) return null; const A = M.AG && M.AG.CAL;
        const PAL = /^(concilia\w*|instru\w*|julgamento|audi[eê]ncia|sala|virtual|presencial|designada|cancelada|realizada|redesignada|de|e|da|do)$/i;
        const forma = (t) => String(t || '').replace(new RegExp(RX_CNJ.source, 'g'), 'NUMPROC').replace(/\d/g, '9').replace(/[A-Za-zÀ-ÿ]+/g, (w) => PAL.test(w) ? w : (/^[A-ZÀ-Ý]/.test(w) ? 'A' : 'a')).slice(0, 80);
        return { ok: C.ok, motivo: C.motivo || null, tela: C.tela || null, versao: C.versao || null, fonte: C.fonte || null, passos: C.passos || 0, limite: C.limite || null, eventos: (C.eventos || []).length,
          soDoContadorMais: C.soContadorMais || 0, dias: C.porDia ? Object.keys(C.porDia).length : null, formaTitulos: [...new Set((C.eventos || []).slice(0, 60).map((e) => forma(e.t)))].slice(0, 8),
          conferencia: A && A.ok ? { totalRelatorio: A.totAg, totalCalendario: A.totCal, dias: A.linhas.length, diasComDiferenca: A.div.length, primeirasDiferencas: A.div.slice(0, 15).map((l) => `${l.dia}: relatório ${l.ag} × calendário ${l.cal}`) } : null,
          diag: C.diag ? { ...C.diag, formsTela: (C.diag.formsTela || []).map((f) => ({ ...f, campos: f.campos.map((x) => ({ ...x, opcoes: x.opcoes ? x.opcoes.map((o) => an(mascarar(o))) : undefined })) })) } : null }; })(),
      // v0.46: Relatório de Audiências em janelas de 90 dias (sem números de processo nem nomes)
      relatorio: (() => { const R = c.pautaRel; if (!R) return null; if (!R.ok) return { ok: false, motivo: R.motivo || null, tentadas: (R.tentadas || []).map((t) => ({ tela: t.tela, janelas: t.janelas })) };
        const P = M.P, nomes = new Map(), anon = (n) => { if (!n) return '(vazio)'; if (!nomes.has(n)) nomes.set(n, `pessoa ${nomes.size + 1}`); return nomes.get(n); };
        const conta = (xs, f) => { const m = {}; for (const x of xs) { const k = f(x); m[k] = (m[k] || 0) + 1; } return m; };
        return { ok: true, tela: R.tela, acao: R.acao, cabecalho: R.cab, janelas: R.janelas, periodoFuturas: R.periodoFuturas, periodoPassadas: R.periodoPassadas, completaFuturas: R.completaFuturas, completaPassadas: R.completaPassadas,
          linhas: R.linhas.length, futuras: P.itens.length, futurasCanceladasOuRedesignadas: P.futurasCanceladas.length, passadas: P.passadas.length,
          situacoes: conta([...P.todas], (x) => `${an(mascarar(x.sit || '(vazia)'))} → ${x.sitId}`), tipos: conta(P.todas, (x) => an(mascarar(x.tipo || '(vazio)'))),
          passadasPorSituacao: conta(P.passadas, (x) => x.sitId), semData: P.todas.filter((x) => !x.data).length, semProcesso: P.todas.filter((x) => !x.p).length,
          porConciliador: Object.entries(conta(P.todas, (x) => anon(x.conc))).map(([k, n]) => `${k}: ${n}`), magistrados: new Set(P.todas.map((x) => x.mag).filter(Boolean)).size,
          ultimaFutura: P.itens.filter((x) => x.data).reduce((a, x) => (!a || x.data > a ? x.data : a), null)?.toISOString().slice(0, 10) || null,
          formsTela: (R.formsTela || []).map((f) => ({ ...f, campos: f.campos.map((x) => ({ ...x, opcoes: x.opcoes ? x.opcoes.map((o) => an(mascarar(o))) : undefined })) })),
          outrasTelas: R.outrasTelas || [] }; })() },
    validacaoAudiencias: (c.audiencias || []).map((t) => ({ acao: t.acao, tela: t.texto, erro: t.erro, fonte: t.fonte || null, linhas: (t.linhas || []).length, cabecalho: t.cab,
      tentativas: (t.tentativas || []).map((x) => ({ ...x, mensagens: (x.mensagens || []).map(an) })),
      tabelasTela: (t.tabelasTela || []).map((x) => ({ cab: x.cab, linhas: x.total })), scripts: t.scripts || null })),
    magistrados: (c.magistrados || []).map((t) => ({ acao: t.acao, tela: t.texto, erro: t.erro, cabecalho: t.cab, linhas: (t.linhas || []).length, resposta: t.resposta || null })),
    funcoesMagistrados: [...new Set(M.MG.map((m) => m.papel))],
    historicoBaixas: c.histBaixa ? { ok: c.histBaixa.ok, motivo: c.histBaixa.motivo, localizadores: (c.histBaixa.localizadores || []).map(an), consultas: c.histBaixa.consultas, comLinhas: c.histBaixa.comLinhas,
      processos: Array.isArray(c.histBaixa.processos) ? c.histBaixa.processos.length : null, resposta: c.histBaixa.resposta } : null,
    // v0.90: semLinkConclusao traz números de processo — no diagnóstico só a quantidade
    eventos: c.eventos ? { ...c.eventos, exemploSemTabela: c.eventos.exemploSemTabela || null, semLinkConclusao: (c.eventos.semLinkConclusao || []).length } : null,
    eventosGuardados: Object.keys(st.ev || {}).length,
    distribuicaoMensal: c.distribuicao ? { eventos: c.distribuicao.eventos || null, ok: c.distribuicao.ok, motivo: c.distribuicao.motivo || null, em: c.distribuicao.em || null, doCache: !!c.distribuicao.doCache, campos: c.distribuicao.campos || null,
      funcaoBotao: c.distribuicao.funcaoBotao || null, camposDaFuncao: c.distribuicao.camposDaFuncao || null, grupos: c.distribuicao.grupos || null, meses: c.distribuicao.meses || null, resposta: c.distribuicao.resposta || null,
      pelaTela: !!c.distribuicao.pelaTela, erroPelaTela: c.distribuicao.pelaTela && typeof c.distribuicao.pelaTela === 'object' ? c.distribuicao.pelaTela : null, falhaPelaTela: c.distribuicao.falha || null, situacoesUsadas: c.distribuicao.situacoesUsadas || null, tentativasSituacao: c.distribuicao.tentativasSituacao || null, baixadosNaDistribuicao: c.distribuicao.baixadosNaDistribuicao || null, refeitasEmTelaNova: c.distribuicao.refeitasEmTelaNova || null, direta: c.distribuicao.direta ? { motivo: c.distribuicao.direta.motivo } : null, filtroColeta: c.distribuicao.filtro || null, versaoDist: c.distribuicao.versaoDist || null } : null,
    // v0.76: filtro por competência em uso no painel (sem números de processo)
    filtroCompetencia: c.filtroCompetencia ? { grupos: c.filtroCompetencia.grupos, processos: c.filtroCompetencia.processos,
      aviso: 'diagnóstico gerado com filtro de competência: contagens por processo (ativos, coleta detalhada, situação, localizadores) referem-se só às competências escolhidas',
      semFiltro: (() => { const o = st.coletaOriginal || {}; return { ativosRelatorioGeral: o.relGeral && o.relGeral.ativos ? o.relGeral.ativos.registros ?? null : null, coletaDetalhada: o.detalhes ? o.detalhes.total ?? null : null, consultaEproc: o.ativos ? o.ativos.registros ?? null : null,
        // v0.85: baixados do acervo da Unidade (com filtro de competência o painel não usa esse total, que não separa competência)
        baixadosRelatorioGeral: o.relGeral && o.relGeral.baixados ? { registros: o.relGeral.baixados.registros ?? null, fonte: o.relGeral.baixados.fonte || null, porSituacao: o.relGeral.baixados.porSituacao || null } : null,
        baixadosRelatorioGeralFalha: o.relGeral ? (o.relGeral.baixadosPorSituacao || o.relGeral.baixadosDescartados || null) : null }; })(),
      // v0.89: informativo — a produtividade (Área de Trabalho) conta a Unidade inteira, sem o filtro
      minutasPorCompetencia: M.AT ? { dasCompetenciasEscolhidas: M.AT.dentro || null, outrasCompetencias: M.AT.foraOutra || 0, foraDosAtivosLidos: M.AT.semComp || 0, contagemDaUnidadeInteira: true } : null } : null,
    competenciasDisponiveis: st.compDisp ? { em: st.compDisp.em, versaoBotao: st.compDisp.versao || null, ok: st.compDisp.ok, motivo: st.compDisp.motivo || null, totalAtivos: st.compDisp.totalAtivos ?? null, falhaTotal: st.compDisp.falhaTotal || null, mesmaTela: st.compDisp.mesmaTela || null, ultimaTentativa: st.compDisp.ultimaTentativa || null, filtroIgnorado: !!st.compDisp.filtroIgnorado, grupos: st.compDisp.grupos } : null,
    distribuicaoPainel: M.DS ? { fonte: M.DS.fonte, filtro: M.DS.filtro || null, pelaTela: !!M.DS.pelaTela, grupos: M.DS.grupos, media: M.DS.media, meses: (M.DS.linhas || []).map((l) => [l.mes, l.total, l.porGrupo, l.outras]) } : null,
    conclusoesRelatorioGeral: (c.conclusoesRG || []).map((x) => ({ termo: x.termo, campo: x.campo, consulta: x.consulta || null, eventos: x.eventos, campoValor: x.campoValor || null, registros: x.registros ?? null, processos: x.processos, filtroIgnorado: x.filtroIgnorado || null, pelaTela: x.pelaTela || null, motivo: x.motivo || null, erro: x.erro || null, resposta: x.resposta || null })),
    capaLida: (() => { const v = Object.values(st.ev || {}); return { comAutuacao: v.filter((e) => e.aut).length, comJuizo: v.filter((e) => e.juizo).length, comMagistrado: v.filter((e) => e.magistrado).length, total: v.length }; })(),
    exemplosEventos: (() => { const v = Object.values(st.ev || {}).flatMap((e) => e.ev.map((x) => x[1])); const ex = (rx, n = 12) => [...new Set(v.filter((d) => rx.test(d)).map((d) => semPartes(an(mascarar(d))).replace(/\d/g, '9')))].slice(0, n);
      return { audiencia: ex(/audi[eê]ncia/i), conclusao: ex(/conclus/i), baixa: ex(/baixa|arquiv/i), leigo: ex(/leigo/i), retificacaoConclusao: ex(/retific/i, 8), cancelamentos: ex(/^cancelad/i, 8), atos: ex(/^(despacho|decis|senten|julgad|homolog|extint|procedente|improcedente|deferid|indeferid|proferid)/i, 20) }; })(),
    colunaUsuarioEventos: (() => { const v = Object.values(st.ev || {}).flatMap((e) => e.ev); const u = v.filter((x) => x[2]);
      return { eventos: v.length, comUsuario: u.length, formatos: [...new Set(u.map((x) => x[2].replace(/[A-Za-zÀ-ÿ]/g, 'A').replace(/\d/g, '9').replace(/A+/g, 'A')))].slice(0, 6) }; })(),
    pessoas: { magistrados: M.PS.mags.length, magistradosPorFonte: contarFontes(M.PS.mags), juizesLeigos: M.PS.leigos.length, leigosPorFonte: contarFontes(M.PS.leigos),
      conciliadores: M.PS.concs.length, conciliadoresPorFonte: contarFontes(M.PS.concs), usuariosQueLancaramAtos: M.PS.usuariosAtos.length,
      listasDasTelas: M.PS.camposTela.map((x) => ({ tela: x.tela, campo: x.campo, papel: x.papel, nomes: x.qtd })),
      listaDeUsuarios: M.PS.listaUsuarios ? { ...M.PS.listaUsuarios, tiposDaTela: (c.usuariosTipos && c.usuariosTipos.tiposDaTela) || null, campoUnidade: (c.usuariosTipos && c.usuariosTipos.campoUnidade) || null, campoUnidadeOpcao: (c.usuariosTipos && c.usuariosTipos.campoUnidadeOpcao) || null,
        colunas: ((c.usuariosTipos && c.usuariosTipos.tipos) || []).map((t) => t.colunas).find(Boolean) || null, lotacao: (c.usuariosTipos && c.usuariosTipos.lotacao) || null, inventarioDoFormulario: (c.usuariosTipos && c.usuariosTipos.inventario) || null,
        scriptsLotacao: ((c.usuariosTipos && c.usuariosTipos.scriptsLotacao) || []).map(mascarar), modoLeitura: (c.usuariosTipos && c.usuariosTipos.modo) || null, listaInicial: (c.usuariosTipos && c.usuariosTipos.listaInicial) || null, listaAoAbrir: (c.usuariosTipos && c.usuariosTipos.listaAoAbrir) || null } : 'não consultada (coleta anterior à v0.57)',
      // v0.42: lista de leigos do Relatório de remessas e produção (sem nomes)
      listaLeigosRemessas: { consulta: ((c.remessas && c.remessas.leigosOpcoes) || []).length, telaAberta: ((st.cap && st.cap.leigosRemessas && st.cap.leigosRemessas.nomes) || []).length },
      papeisAjustados: Object.keys((st.papeis && st.papeis[c.unidade]) || {}).length,
      // v1.24: eventos de usuários externos (pesquisa à parte; só as linhas dos juízes leigos são usadas)
      eventosUsuariosExternos: M.LC && M.LC.externos ? (() => { const E = M.LC.externos; return { ok: E.ok, motivo: E.motivo || null, modo: E.modo || null, totalEventos: E.totalEventos, tiposEvento: E.tiposEvento, filtroIgnorado: E.filtroIgnorado,
        usuariosNaTabela: E.usuariosNaTabela, comPapel: (E.porUsuario || []).map((u) => u.papel), semPapel: E.semPapel, principaisTipos: (E.resumo || []).slice(0, 15).map(([d, q]) => [semPartes(d).slice(0, 70), q]) }; })() : null,
      producaoLeigos: (M.LC ? M.LC.leigos : []).map((x, i) => ({ quem: `juiz(a) leigo(a) ${i + 1} (nome omitido)`, minutas: x.min, eventos: x.ev ? { externo: x.ev.externo, total: x.ev.total, projetos: x.ev.projetos, audiencias: x.ev.audiencias, julgamentos: x.ev.julgamentos, principais: x.ev.top.map(([d, q]) => [semPartes(d).slice(0, 70), q]) } : null, remessas: x.rem ? x.rem.n : null })),
      producaoConciliadores: (M.LC ? M.LC.concs : []).map((x, i) => ({ quem: `conciliador(a) ${i + 1} (nome omitido)`, minutas: x.min ? x.min.total : null, eventos: x.ev ? x.ev.total : null, audiencias: x.ev ? x.ev.audiencias : null })),
      homologatoriasPelaEstatisticaDeMinutas: M.LC ? M.LC.projetosMinutas : null,
      // v1.01: eventos do período separados (projeto do leigo, homologação de projeto, homologação de acordo/transação, remessas)
      eventosLeigoHomologacao: (() => { const H = homologacoesNoPeriodo(st.prodApuracao); if (!H) return null; const lim = (o) => Object.fromEntries(Object.entries(o).map(([k, q]) => [semPartes(an(mascarar(k))).slice(0, 80), q]));
        return { totais: H.n, projetosLeigo: lim(H.projetos), homologacaoDeProjeto: lim(H.homologProjeto), homologacaoDeAcordo: lim(H.homologAcordo), remessasAoLeigo: lim(H.remessasLeigo), devolucoesDoLeigo: lim(H.devolucoesLeigo) }; })(),
      // v1.01: critério de perfis (juiz leigo efetivo tem um único perfil): só contagens e tipos de usuário, sem nomes nem siglas
      perfisDosLeigos: c.perfisUsuarios ? { ok: c.perfisUsuarios.ok, motivo: c.perfisUsuarios.motivo || null, campo: c.perfisUsuarios.campo, consultas: c.perfisUsuarios.consultas,
        pessoas: (c.perfisUsuarios.pessoas || []).map((x, i, arr) => ({ quem: `pessoa ${i + 1}`, encontrado: x.encontrado,
          // v1.03: de onde veio o nome, o papel que o painel deu e se o mesmo usuário (IdUsuario) já apareceu em outra linha
          origens: x.origens || null, formasDoNome: x.formas || null, papelNoPainel: papelPessoaPainel(M.PS, x.nome),
          mesmoUsuarioQue: (() => { const ids = new Set(x.perfis.map((p) => p.id).filter(Boolean)); const j = arr.findIndex((y, jj) => jj < i && y.perfis.some((p) => ids.has(p.id))); return j >= 0 ? `pessoa ${j + 1}` : null; })(), perfis: x.perfis.length, usuariosDistintos: x.usuariosDistintos, tipos: x.perfis.map((p) => p.tipo), orgaos: [...new Set(x.perfis.map((p) => p.orgao))].length, itensDevolvidosPorConsulta: x.retornos || null, mesmoPrimeiroEUltimoNome: x.parecidos ?? null, formaDoNome: x.forma || null })) } : null,
      tratadosComoSecretariaPorPerfis: (M.PS.leigosPerfis || []).map((x, i) => ({ quem: `pessoa ${i + 1}`, perfis: x.perfis.n, tipos: x.perfis.tipos, fonte: x.perfis.fonte })),
      leigoSemProjetoComOutrosAtos: M.LC ? M.LC.leigos.filter((x) => x.semProjetoComOutrosAtos).length : null },
    temposAtos: { processosLidos: M.TA.lidos, conclusoesCanceladas: M.TA.canceladas, conclusoesRetificadas: M.TA.retificadas,
      cancelamentoSeguidoDeNovaConclusao: { casos: (M.TA.reconc || []).length, ate48h: (M.TA.reconc || []).filter((x) => x.intervaloH <= 48).length, diasZerados: (M.TA.reconc || []).reduce((a, x) => a + x.diasZerados, 0), emAberto: (M.TA.reconc || []).filter((x) => x.emAberto).length }, conclusoesSeguidasDeRemessaAoLeigo: M.TA.paraLeigo,
      // v0.55: de onde veio o magistrado das conclusões (contagens) e quantos eventos de conclusão guardados trazem “Magistrado(s)”
      fonteMagistradoConclusao: M.TA.fonteMag || null,
      areaTrabalho: M.AT ? (() => { const AT = M.AT, A = AT.A || {}; return { ok: AT.ok, motivo: AT.motivo || null, periodo: [AT.ini, AT.fim], minutasContadas: AT.minutasContadas, coassinadas: AT.coassinadas, naoContadasPorStatus: AT.fora, semAssinante: AT.semAss,
        conferenciaPeriodo: AT.periodo, mesesSemResposta: AT.meses.filter((m) => !m.ok).map((m) => m.mes), filtrosRestaurados: AT.filtrosRestaurados,
        porMagistrado: AT.mags.map((x, i) => ({ quem: `magistrado(a) ${i + 1} (nome omitido)`, sentencas: x.sentencas, despDec: x.despDec, processos: x.nProcs, titular: x.tit, juizoAuxiliar: x.aux, naoContadas: x.fora, criacaoAssinatura: x.B, movimentacao: x.mov })),
        outrosAssinantes: AT.outros.length,
        // v1.23: juízes leigos pela Área de Trabalho (Manual do Juiz Leigo): sem nomes nem números de processo
        juizesLeigos: AT.JL ? { tipos: AT.JL.tipos, minutas: AT.JL.total, homologadosNoPeriodo: AT.JL.homologCat, aguardandoHomologacao: AT.JL.pendentes.length, diasAguardando: AT.JL.P, foraDeAguardaSentenca: AT.JL.pendSitDif.length,
          homologadosComLeigoSoCriador: AT.JL.peloCriador, juntadosComMagistradoCriadorNaoIdentificado: AT.JL.soCriador.length, colunaCriadorNaTela: AT.JL.colunaCriador, partesNaCelulaAssinante: AT.JL.partes,
          // v1.27: minutas sem juiz leigo entre os assinantes — colunas da tela, papel do criador e do assinante indicado, pessoas na dica (sem nomes)
          colunasDaTabela: AT.JL.colunasTela, criadorDasMinutas: AT.JL.cr, criadorNasSemAssinanteLeigo: AT.JL.crSemLeigo, assinanteIndicadoNasSemAssinanteLeigo: AT.JL.indSemLeigo,
          pessoasNaDicaDasSemAssinanteLeigo: AT.JL.blocosDicaSemLeigo,
          formasDoCriador: Object.entries(AT.JL.formasCr || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}: ${v}`),
          formasDoAssinanteIndicado: Object.entries(AT.JL.formasInd || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}: ${v}`),
          leigoIdentificadoPelaDica: AT.JL.pelaDica, formasDaDica: Object.entries(AT.JL.formasDica || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k}: ${v}`),
          formasDaCelulaAssinante: Object.entries(AT.JL.formas).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}: ${v}`),
          juntadosSemMagistrado: AT.JL.semMag.length, excluidas: AT.JL.excluidas.length, rascunho: AT.JL.rascunho.length, semAssinanteLeigo: AT.JL.semLeigo.length, homologadosDepoisDoPeriodo: AT.JL.depoisDoPeriodo.length, outrosStatus: [...new Set(AT.JL.outros.map((x) => x.st))],
          statusDasMinutas: AT.JL.lista.length ? Object.entries([...AT.JL.homologados, ...AT.JL.pendentes, ...AT.JL.semMag, ...AT.JL.excluidas, ...AT.JL.rascunho, ...AT.JL.outros, ...AT.JL.depoisDoPeriodo, ...AT.JL.semLeigo, ...AT.JL.soCriador].reduce((o, x) => (o[x.st] = (o[x.st] || 0) + 1, o), {})).map(([k, v]) => `${k}: ${v}`) : [],
          porAssinante: AT.JL.lista.map((x, i) => ({ quem: `assinante ${i + 1} (${x.papel || 'papel não identificado'})`, homologados: x.homolog, dosQuaisLeigoSoCriador: x.peloCriador || 0, aguardando: x.pend, maisAntigaDias: x.P.max, juntadosSemMagistrado: x.semMag, excluidas: x.excluidas, rascunho: x.rascunho })),
          homologacoesPorMagistrado: [...AT.JL.porMag.values()].map((x, i) => ({ quem: `magistrado(a) ${i + 1} (nome omitido)`, total: x.total, porTipo: x.cat })) } : null,
        modeloComumAssinadoPorLeigo: AT.semMag ? (AT.semMag.modeloComum || []).length : null, assinadasNaoJuntadasSemMagistrado: AT.semMag ? (AT.semMag.pend || []).length : null,
        semAssinaturaDeMagistrado: AT.semMag ? { soJuizLeigo: { sentencas: AT.semMag.leigo.filter((x) => x.cat === 'sentencas').length, despDec: AT.semMag.leigo.filter((x) => x.cat === 'despDec').length, documentosDeLeigo: AT.semMag.leigo.filter((x) => x.cat === 'leigo').length, semAtoPosteriorDeMagistrado: AT.semMag.leigo.filter((x) => !x.atoPosteriorMag).length },
          outrosPapeis: AT.semMag.outros.length, assinanteNaoIdentificado: AT.semMag.aConferir.length, documentosDeLeigoAssinados: AT.semMag.docsLeigo, documentosDeLeigoComMagistrado: AT.semMag.docsLeigoComMag, tiposDeLeigoPesquisados: AT.semMag.tiposLeigo, mesesSemRespostaLeigo: AT.semMag.leigoFalhou } : null,
        conclusosComMinuta: { ok: A.ok, motivo: A.motivo || null, processos: (A.processos || []).length, dias: A.dias || null, cruzamento: A.cruz ? { situacaoConclusao: A.cruz.sitConc, comMinuta: A.cruz.comMinuta.length, semMinuta: A.cruz.semMinuta.length, soNaAreaDeTrabalho: A.cruz.soNaArea.length, anterioresARedistribuicaoComMinuta: A.cruz.herdadasComMinuta.length } : null } }; })() : null,
      eventosConclusaoComMagistrado: (() => { let c = 0, t = 0; for (const e of Object.values(st.ev || {})) for (const x of e.ev || []) if (/conclus/i.test(x[1]) && !/^cancelad/i.test(x[1])) { t++; if (x[3]) c++; } return { eventosDeConclusao: t, comMagistrado: c }; })(),
      conclusoesPelaSituacao: M.TA.concPelaSituacao ? { situacaoConclusao: M.TA.concSitTotal, situacaoConclusaoResumo: (M.S.porGrupo || {}).conclusao || 0, abertasPelosEventosSemSituacao: M.TA.concSemSituacao.length, anterioresARedistribuicao: (M.TA.concHerdadas || []).length, abertasForaDosAtivos: (M.TA.concForaAtivos || []).length, soPelaSituacao: M.TA.concSoPelaSituacao } : null,
      conclusao: { geral: M.TA.conc.geral, porTipo: M.TA.conc.porTipo, porMagistrado: M.TA.conc.porMag.map((x, i) => anonResumo(x, 'magistrado(a)', i)), porUsuario: M.TA.conc.porUsuario.map((x, i) => anonResumo(x, 'usuário', i)) },
      leigo: { geral: M.TA.leigo.geral, porLeigo: M.TA.leigo.porLeigo.map((x, i) => anonResumo(x, 'juiz(a) leigo(a)', i)) },
      homologacao: { geral: M.TA.homolog.geral } },
    produtividade: (() => { const PD = M.PD, ap = PD.ap;
      return { periodo: [PD.ini, PD.fim], apurado: PD.apurado, juizado: PD.juizado, processosConsiderados: PD.universo, comEventos: PD.lidos, semEventos: PD.semEventos, lidosAntesDoFim: PD.lidosAntesDoFim,
        apuracao: ap ? { em: ap.em, parcial: ap.parcial, motivoParcial: ap.motivoParcial || null, leitura: ap.leitura,
          movimentacao: ap.mov ? { ok: ap.mov.ok, motivo: ap.mov.motivo || null, registros: ap.mov.registros ?? null, legenda: ap.mov.legenda || null, paginas: ap.mov.paginas, processos: (ap.mov.processos || []).length, incompleto: !!ap.mov.incompleto,
            campos: ap.mov.campos || null, cabecalho: ap.mov.cab || null, modo: ap.mov.modo || null, funcaoBotao: ap.mov.funcaoBotao || null, camposDaFuncao: ap.mov.camposDaFuncao || null,
            trechoScript: ap.mov.trechoScript ? mascarar(ap.mov.trechoScript) : null, totalEventos: ap.mov.totalEventos ?? null, tiposEvento: ap.mov.resumo ? ap.mov.resumo.linhas.length : null,
            resumoAmostra: ap.mov.resumo ? ap.mov.resumo.linhas.slice(0, 25).map(([d, q]) => [semPartes(an(mascarar(d))), q]) : null, linksResumo: ap.mov.resumo ? JSON.stringify(ap.mov.resumo.links || []).replace(/hash=[0-9a-f]+/gi, 'hash=X').slice(0, 600) : null,
            scriptsResultado: (ap.mov.scriptsResultado || []).map(mascarar), tabelasResultado: ap.mov.tabelasResultado || null,
            usuarios: ap.usuarios || null, porUsuario: (ap.porUsuario || []).slice(0, 40).map((u, i) => ({ quem: `${papelEfetivo(u) || 'usuário'} ${i + 1} (nome omitido)`, ok: u.ok, fonte: u.fonte || 'filtro hdnIdUsuario', filtroAplicado: u.filtroAplicado, totalEventos: u.totalEventos, tipos: u.linhas.length, atos: (() => { const t = somarResumo(u.linhas); return { sentencas: t.sentencas, decisoes: t.decisoes, despachos: t.despachos, embargos: t.embargos, audiencias: t.audiencias, projetosLeigo: t.projetos }; })() })), tentativas: (ap.mov.tentativas || []).map((t) => ({ ...t, mensagens: (t.mensagens || []).map(an) })), totaisUsuarioCabecalho: ap.mov.totaisUsuario ? ap.mov.totaisUsuario.cab : null, totaisUsuarioLinhas: ap.mov.totaisUsuario ? ap.mov.totaisUsuario.linhas.length : 0, resposta: ap.mov.resposta || null } : null,
          minutas: ap.minutas ? (() => { const mn = ap.minutas, MN = PD.MN;
            return { ok: mn.ok, motivo: mn.motivo || null, radios: mn.radios || null, statusPesquisado: mn.status || null, agrupamento: mn.agrupamento || null, botao: mn.botao || null, cabecalho: mn.cab || null,
              linhas: mn.periodo ? mn.periodo.linhas.length : 0, meses: (mn.meses || []).map((m) => ({ mes: m.mes, linhas: (m.linhas || []).length, ok: m.ok, erro: m.erro || null })), resposta: mn.resposta || null,
              tiposDocumento: MN ? MN.tipos.slice(0, 30) : null, formaUsuario: mn.formaUsuario || null, porOrgao: mn.porOrgao ? { ok: mn.porOrgao.ok, cabecalho: mn.porOrgao.cab, linhas: (mn.porOrgao.linhas || []).length, erro: mn.porOrgao.erro || null, resposta: mn.porOrgao.resposta || null, totais: MN && MN.porOrgao ? MN.porOrgao.map((o) => ({ orgao: o.nome, total: o.total, categorias: o.cats })) : null } : null, totaisPorCategoria: MN ? MN.totCat : null,
              porUsuario: MN ? MN.usuarios.slice(0, 30).map((u, i) => ({ quem: `${u.papel || 'usuário'} ${i + 1} (nome omitido)`, total: u.total, categorias: u.cats })) : null }; })() : null,
          conclusoesRelatorioGeral: (ap.conclusoesRG || []).map((x) => ({ termo: x.termo, eventos: x.eventos, registros: x.registros ?? null, processos: x.processos, filtroIgnorado: x.filtroIgnorado || null, motivo: x.motivo || null, erro: x.erro || null })),
          telasAudiencia: PD.audTelas.map((t) => ({ tela: t.tela, linhas: t.linhas, cabecalho: t.cab, colPresidente: t.colPresidente || null, colSituacao: t.colSituacao || null, erro: t.erro || null })) } : null,
        totais: PD.totais, excluidosPorTipoDeUsuario: PD.excluidos, audiencias: { realizadas: PD.aud.total, porPapel: PD.aud.porPapel, porTipo: PD.aud.porTipo },
        audienciasRelatorio: PD.audRel ? { naPauta: PD.audRel.naPauta, realizadas: PD.audRel.realizadas, canceladas: PD.audRel.canceladas, redesignadas: PD.audRel.redesignadas, porTipo: PD.audRel.porTipo, cobreInicio: PD.audRel.cobreInicio, conciliadores: PD.audRel.porConc.length } : null,
        // v0.52: só quantidades das listas de processos (os números de processo ficam no painel local)
        listasDeProcessos: PD.listas ? { ok: PD.listas.ok, motivo: PD.listas.motivo || null, pedidos: PD.listas.pedidos, consultados: PD.listas.consultados, obtidas: PD.listas.obtidas, falhas: PD.listas.falhas, limite: !!PD.listas.limite,
          processos: (PD.listas.itens || []).reduce((a, i) => a + (i.procs || []).length, 0), incompletas: (PD.listas.itens || []).filter((i) => i.incompleta).length,
          eventosXprocessos: (PD.listas.itens || []).slice(0, 30).map((i) => [i.q, (i.procs || []).length, i.registros ?? null, i.erro || null, i.linhasLidas ?? null, i.paginas ?? null, i.paradaPaginacao || null, i.hashCriterios ?? null, i.paginaContadaDe1 || null]), paginacaoDaResposta: PD.listas.paginacaoDiag || null, tentativas: (PD.listas.tentativas || []).map((t) => ({ ...t, mensagens: (t.mensagens || []).map(an) })) } : null,
        outrosUsuariosComAtosJudiciais: (PD.porOutros || []).map((x, i) => ({ quem: `usuário ${i + 1} (nome omitido)`, sentencas: x.sentencas, decisoes: x.decisoes, despachos: x.despachos, indistintosTPU: x.indistintos || 0, embargos: x.embargos, total: x.total, processos: x.procs })),
        minutasPorGrupo: PD.MN ? (() => { const G = gruposMinutas(PD.MN, PD.ap); return { magistrados: G.mags.map((u) => u.jur), assessoria: G.assessoria.map((u) => u.jur), leigosConciliadores: G.leigosConc.length, secretaria: G.secretaria.map((u) => ({ documentos: u.sec, eventos: u.eventos, tambemAssessoria: !!u.jur })),
          // v0.72: tipo de usuário na Lista de Usuários do eproc, por grupo (só quantidades)
          tiposNaListaDeUsuarios: (() => { const cnt = (xs) => xs.reduce((o, u) => { const k = u.tipoEproc || (u.soEventos ? '(só eventos)' : '(fora da lista)'); o[k] = (o[k] || 0) + 1; return o; }, {});
            return { magistrados: cnt(G.mags), assessoria: cnt(G.assessoria), leigosConciliadores: cnt(G.leigosConc), secretaria: cnt(G.secretaria) }; })() }; })() : null,
        // v0.76: produtividade unificada (Área de Trabalho = fonte principal; eventos = conferência)
        unificada: M.PU ? { fonte: M.PU.fonte, periodo: [M.PU.ini, M.PU.fim], completa: M.PU.completa, totais: M.PU.tot, eventosConferencia: M.PU.movTot,
          // v0.89: totais da Unidade (todos os assinantes) × Estatística de Minutas; minutas criadas antes do período (só contagens)
          totaisUnidade: M.PU.unidade || null, criadasAntesDoPeriodo: M.PU.criadasAntes || null, semDataDeCriacao: M.PU.semCriacao || null,
          conferenciaEstatistica: (() => { const C = conferenciaEstatistica(M.PU, M.PD && M.PD.MN); return C ? { areaTrabalho: C.at, estatistica: C.est, diferenca: C.dif, periodoEstatistica: C.periodoEst } : null; })(),
          porMagistrado: M.PU.linhas.map((x, i) => ({ quem: `magistrado(a) ${i + 1} (nome omitido)`, sentencas: x.sentencas, despachosDecisoes: x.despDec, total: x.total, processos: x.procs, semMinuta: !!x.semMinuta, eventos: x.mov ? { sentencas: x.mov.sentencas, homolog: x.mov.homolog, decisoes: x.mov.decisoes, despachos: x.mov.despachos, indistintosTPU: x.mov.indistintos || 0, embargos: x.mov.embargos } : null })),
          // v1.13: despachos × decisões pela TPU (só quantidades)
          despDecPelaTPU: M.DD ? (M.DD.ok ? { periodo: M.DD.periodo, documentos: M.DD.total, por: M.DD.n, eventos: M.DD.linhas.slice(0, 40).map((x) => [x.tpu && x.tpu.via === 'texto' ? corta(x.evento.split(' - ')[0], 90) : semPartes(an(mascarar(corta(x.evento, 90)))), x.c, x.qtd, x.tpu ? `${x.tpu.cods.join(',')} ${x.tpu.grupos.join('/')} ${x.tpu.via}${x.tpu.inativos ? ' inativo' : ''}` : 'sem TPU']) } : { motivo: M.DD.motivo }) : null,
          despDecPorMagistrado: (M.DDM || []).map((x, i) => ({ quem: `magistrado(a) ${i + 1} (nome omitido)`, comListas: x.comListas, minutas: x.minutas, despacho: x.despacho, decisao: x.decisao, indistinto: x.despdec, maisDeUmTipo: x.misto, semEvento: x.semEvento, semProcesso: x.semProcesso, comDatas: x.comDatas, ligadasPeloDia: x.peloDia, ligadasPeloProcesso: x.peloProcesso })),
          textosTPU: typeof TPU_IDX !== 'undefined' ? TPU_IDX.n : 0 } : null,
        porMagistrado: PD.porMag.map((x, i) => ({ quem: `magistrado(a) ${i + 1} (nome omitido)`, papelConfirmado: x.papel === 'magistrado', pelaCapa: !!x.pelaCapa, sentencas: x.sentencas, homologatorias: x.homolog, homologSemTipo: x.homologOutro, decisoes: x.decisoes, despachos: x.despachos, indistintosTPU: x.indistintos || 0, embargos: x.embargos, audiencias: x.audiencias, processos: x.procs })),
        projetosLeigos: PD.porLeigo.map((x, i) => ({ quem: `juiz(a) leigo(a) ${i + 1} (nome omitido)`, projetos: x.projetos })),
        meses: PD.meses, descricoesContadas: PD.descricoes.map(([d, v]) => [semPartes(an(mascarar(d))), v.tipo, v.n, v.tpu ? `${v.tpu.cods.join(',')} ${v.tpu.grupos.join('/')} ${v.tpu.via}${v.tpu.inativos ? ' inativo' : ''}` : 'sem TPU']) }; })(),
    litigantes: M.LG ? (M.LG.semColunas ? { semColunas: true } : { colunaAutores: M.LG.colA, colunaReus: M.LG.colR, processos: M.LG.processos, partesDistintas: M.LG.partes, processosComTop10: M.LG.top10procs,
      top20: M.LG.lista.slice(0, 20).map((x) => ({ tipo: x.pj ? 'PJ' : 'PF', ativo: x.a, passivo: x.r, total: x.total })),
      // forma do texto dos 5 maiores (sem o nome): ajuda a achar rótulos que não são partes (ex.: ícones ou textos fixos da tela)
      situacoesDasPartes: (M.LG.situacoes || []).map(([t, n]) => `${t}: ${n}`),
      rotulosDesconsiderados: (M.LG.rotulos || []).map((x) => ({ processos: x.total, forma: x.nome.replace(/[A-ZÀ-Ý]/g, 'A').replace(/[a-zà-ÿ]/g, 'a').replace(/A+/g, 'A').replace(/a+/g, 'a') })),
      formaTop5: M.LG.lista.slice(0, 5).map((x) => ({ palavras: x.nome.split(/\s+/).length, caracteres: x.nome.length, maiusculas: x.nome === x.nome.toUpperCase(), temDigito: /\d/.test(x.nome), forma: x.nome.replace(/[A-ZÀ-Ý]/g, 'A').replace(/[a-zà-ÿ]/g, 'a').replace(/\d/g, '9').replace(/A+/g, 'A').replace(/a+/g, 'a').slice(0, 40) })) }) : null,
    menuTelasBaixa: c.menuBaixa || null,
    // v0.97: eventos pelo Relatório da Movimentação (só contagens e tipos de evento; sem números de processo)
    // v1.00: ato do magistrado lançado com movimento de serventuário (só contagens e descrições de evento/tipo de documento)
    atosComMovimentoServentuario: M.MS ? { fonte: M.MS.fonte, motivo: M.MS.motivo, periodo: M.MS.periodo, documentosJurisdicionais: M.MS.totalJur, comMovimentoMagistrado: M.MS.mag,
      comMovimentoServentuario: M.MS.nServ, comEventoLeigo: M.MS.leigo, naoIdentificados: M.MS.nNid, semEvento: M.MS.semEvento, processosComEventoPorMagistrado: M.MS.procsServ.length,
      serventuario: M.MS.serv.map((x) => [an(x.tipo), semPartes(an(mascarar(x.evento))).slice(0, 90), x.qtd, x.procsMag.length]),
      naoIdent: M.MS.nid.slice(0, 30).map((x) => [an(x.tipo), semPartes(an(mascarar(x.evento))).slice(0, 90), x.qtd]),
      eventosServPorMagistrado: M.MS.servMag.slice(0, 30).map((x) => [semPartes(an(mascarar(x.desc))).slice(0, 90), x.n, x.procs.length, x.semLista || 0]),
      cabecalhoTela: (((M.PD && M.PD.ap && M.PD.ap.minutas) || {}).porEvento || {}).cab || null } : null,
    produtividadeOutrosAtos: M.PD && M.PD.totais ? M.PD.totais.outros || 0 : null,
    areaTrabalhoAlvaras: M.AT ? { tipos: M.AT.tiposAlvara, contadosMagistrado: M.AT.alvarasMag, outrosAssinantes: M.AT.alvarasOutros } : null,
    movimentacaoProcessos: M.MP ? { remessas: M.MP.rem ? M.MP.rem.processos : null, redistribuicoesNoAcervo: M.MP.red ? M.MP.redRec.length : null, redistribuicoesForaDoAcervo: M.MP.red ? M.MP.redFora.length : null, baixas: M.MP.bx ? M.MP.bx.processos : null, meses: M.MP.meses } : null,
    eventosMovimentacao: c.eventosMov ? { ok: !!c.eventosMov.ok, motivo: c.eventosMov.motivo || null, periodo: c.eventosMov.periodo || null, candidatos: (c.eventosMov.candidatos || []).map(([d, q]) => [an(String(d)).replace(/\d{3,}/g, '999'), q]),
      grupos: c.eventosMov.grupos ? Object.fromEntries(Object.entries(c.eventosMov.grupos).map(([k, g]) => [k, { eventos: g.eventos, qtdEventos: g.qtdEventos, processos: (Array.isArray(g.processos) ? g.processos : Object.keys(g.processos || {})).length, comData: Object.keys(g.datas || {}).length, listas: g.listas }])) : null } : null,   // v0.94: telas do menu com baixa/arquivamento/estatística no nome (só nome e ação)
    conferenciaAudienciasFonte: M.CA.fonte || null,   // v0.93: 'pauta' (Relatório de Audiências) ou 'eventos'
    conferenciaAudiencias: M.CA.filter((l) => l.lidos).map((l) => ({ localizador: an(l.nome), esperado: l.esp, lidos: l.lidos, designada: l.designada, realizada: l.realizada, cancelada: l.cancelada, sem: l.sem, divergentes: l.divergentes.length })),
    conferenciaConclusoes: { lidos: M.CC.lidos, atoPosterior: M.CC.posterior.length, semEvento: M.CC.semEvento.length, anteriorARedistribuicao: M.CC.herdada.length, grupos: M.CC.lista.map((g, i) => ({ juizo: g.juizo, magistrado: g.mag ? `magistrado(a) ${i + 1} (nome omitido)` : '', processos: g.procs.length })) },
    duracaoPorEventos: M.T.durEv,
    conferenciaCruzada: M.CF.map((r) => ({ indicador: r.ind, resultado: r.status, fontes: r.fontes.map(([f, v]) => `${f}: ${v}`), processos: r.lista.length })),
    naoIdentificados: (() => { const NI = M.TA.naoIdent || [], g = {}; for (const x of NI) { const k = x.tabela + ' | ' + x.motivo; g[k] = (g[k] || 0) + 1; }
      return { total: NI.length, processos: new Set(NI.map((x) => x.p)).size, porMotivo: g, formasDoValorLido: [...new Set(NI.map((x) => String(x.lido || '').replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d/g, '9').slice(0, 40)))].slice(0, 8),
        comNomePeloRelatorioRemessas: M.RM && M.RM.mapa ? NI.filter((x) => M.RM.mapa.has(x.p)).length : 0,
        leigoAtribuidoPeloRelatorioRemessas: M.TA.leigoPeloRelatorio || 0 }; })(),
    remessasEmAberto: (() => { const RM = M.RM, r = c.remessas;
      return { consulta: r ? { ok: r.ok, motivo: r.motivo || null, tela: r.texto || null, acao: r.acao || null, linhas: r.linhas ? r.linhas.length : 0, registros: r.registros ?? null, cabecalho: r.cab || [], tentativas: r.tentativas || [], respostaPessoa: r.respostaPessoa || null, zero: !!r.zero, porPessoa: !!r.porPessoa, formsTela: r.formsTela || null, respostaTela: r.respostaTela ? { titulo: r.respostaTela.titulo, mensagens: r.respostaTela.mensagens, tabelas: r.respostaTela.tabelas, ajax: r.respostaTela.ajax } : null } : null, agregado: !!RM.agregado,
        ok: RM.ok, motivo: RM.motivo || null, fonte: RM.fonte || null, total: RM.total ?? null, colunas: RM.colunas || null, soRelatorio: RM.ok ? RM.soRelatorio.length : null, soLocalizador: RM.ok ? RM.soLocalizador.length : null, ambos: RM.ambos ?? null,
        incompleta: RM.incompleta || null, porLeigo: RM.ok ? RM.porLeigo.map((x, i) => ({ quem: /não identificado/.test(x.nome) ? 'não identificado' : `juiz(a) leigo(a) ${i + 1} (nome omitido)`, n: x.n, media: x.media, mediana: x.mediana, maior: x.max, acima: x.acima })) : [] }; })(),
    competencia: { ativas: M.CP.ativas, detectadas: M.CP.det, manual: M.CP.manual, acervo: M.AC ? M.AC.lista.map((g) => ({ id: g.id, n: g.n, gabinete: g.gabinete, mediana: g.mediana, parados60: g.parados60, prioridade: g.prioridade })) : null,
      // v0.67: competência pela capa e classes dos processos sem competência identificada (sem números de processo)
      pelaCapa: M.AC ? M.AC.pelaCapa || 0 : null, peloRelatorioGeral: M.AC ? M.AC.peloRG || 0 : null,
      relatorioGeralPorCompetencia: (() => { const R = st.coleta.relGeral && st.coleta.relGeral.competenciaRG; return R ? { ok: R.ok, motivo: R.motivo || null, filtroIgnorado: !!R.filtroIgnorado, totalAtivos: R.totalAtivos, processos: R.processos ?? null, ambiguos: R.ambiguos ?? null, grupos: (R.grupos || []).map((g) => ({ nome: g.nome, opcoes: g.opcoes, registros: g.registros, lidos: g.lidos, incompleta: g.incompleta, motivo: g.motivo })) } : null; })(),
      capasComCompetencia: Object.values(st.ev || {}).filter((e) => e.competencia).length, capasLidasV7: Object.values(st.ev || {}).filter((e) => e.competencia !== undefined).length,
      formasCompetenciaCapa: [...new Set(Object.values(st.ev || {}).map((e) => e.competencia).filter(Boolean))].slice(0, 15),
      naoIdentificadas: M.AC && M.AC.naoIdent ? (() => { const g = {}; for (const x of M.AC.naoIdent) { const k = `${x.classe || '(sem classe)'} | capa: ${x.compCapa || (x.capaLida ? 'sem o campo' : 'não lida')}`; g[k] = (g[k] || 0) + 1; } return g; })() : null,
      prioridade: M.PR ? { n: M.PR.n, total: M.PR.total, valores: M.PR.valores.map(([v, q]) => [an(v), q]), medianaCom: M.PR.medianaCom, medianaSem: M.PR.medianaSem, parados60: M.PR.parados60.length } : null, normasTJPRInformadas: Object.keys(st.normasTJPR || {}).filter((k) => st.normasTJPR[k]),
      controles: (M.CT || []).map((k) => ({ id: k.id, locs: k.locs.map((l) => ({ nome: an(nomeLoc(l.nome)), qtd: l.qtd, mediana: l.med })), acima: k.acima.length })) },
    requisicoes: (() => { const RQ = M.RQ, r = c.requisicoes; if (!RQ) return null;
      return { ativo: RQ.ativo, coleta: r ? { ok: r.ok, motivo: r.motivo || null, menu: r.menu || [], telas: (r.telas || []).map((t) => ({ texto: t.texto, acao: t.acao, tabela: t.tabela, cabecalho: t.cab, linhas: t.linhas.length, registros: t.registros ?? null, formsTela: t.formsTela, resposta: t.resposta ? { titulo: t.resposta.titulo, mensagens: t.resposta.mensagens, tabelas: t.resposta.tabelas } : undefined })) } : null,
        locs: RQ.locs.map((l) => ({ nome: an(nomeLoc(l.nome)), tipo: l.tipo, competencia: l.comp, etapa: l.est, qtd: l.qtd, lidos: l.procs.length, mediana: l.med, max: l.max })),
        eventos: { abertas: RQ.abertas.length, abertasRpvAcima60: RQ.abertasRpvAcima.length, pagas: RQ.pagas.length, canceladas: RQ.canceladas.length, sequestros: RQ.sequestros.length, rpvExpedicaoPagamento: RQ.rpvPagas, exemplos: RQ.exemplos.map((e) => semPartes(an(mascarar(e))).replace(/\d/g, '9')) },
        relatorioGeralComSaldo: c.relGeral && c.relGeral.rpvComSaldo ? { opcao: c.relGeral.rpvComSaldo.opcao, registros: c.relGeral.rpvComSaldo.registros, linhas: (c.relGeral.rpvComSaldo.linhas || []).length, cabecalho: c.relGeral.rpvComSaldo.cab, resposta: c.relGeral.rpvComSaldo.resposta ? { titulo: c.relGeral.rpvComSaldo.resposta.titulo, mensagens: c.relGeral.rpvComSaldo.resposta.mensagens, tabelas: c.relGeral.rpvComSaldo.resposta.tabelas } : undefined } : null,
        porCompetencia: Object.fromEntries(Object.entries(RQ.porComp).map(([k, x]) => [k || 'nd', { acervo: x.acervo, classesFaz: x.classesFaz, procsReq: x.procsReq, rpvAcima60: x.rpvAcima.length, abertas: x.abertas.length, abertasRpvAcima60: x.abertasRpvAcima.length }])),
        rpvAguardoAcima60: RQ.rpvAcima.length, classesCumprimentoFazenda: RQ.classesFaz, regras: RQ.regras.map((x) => x.num), regrasSaidaAguardo: RQ.saidaAguardo,
        tela: RQ.tela ? { fonte: RQ.tela.fonte.replace(/\d{2}\/\d{2}\/\d{4}.*/, ''), linhas: RQ.tela.linhas.length, cabecalho: RQ.tela.cab, porSituacao: RQ.tela.porSituacao ? { coluna: RQ.tela.porSituacao.coluna, valores: RQ.tela.porSituacao.valores.map(([v, q]) => [an(semPartes(v)), q]) } : null, porTipo: RQ.tela.porTipo ? { coluna: RQ.tela.porTipo.coluna, valores: RQ.tela.porTipo.valores.map(([v, q]) => [an(semPartes(v)), q]) } : null } : null }; })(),
    listaLocalizadoresCampo: (c.listaLocalizadores || []).length,
    analiseLocalizadores: { duplicadas: M.AL.duplicadas.map((d) => d.regras), sobrepostas: M.AL.sobrepostas.map((x) => ({ regras: x.regras.map((r) => r.num), semCriterio: x.semCriterio })),
      inexistentes: M.AL.inexistentes.map((x) => ({ nome: an(x.nome), regras: x.regras, onde: x.onde })), inexistentesSuspenso: M.AL.inexistentesSuspenso || 0, semSaida: M.AL.semSaida.map((x) => ({ nome: an(x.nome), qtd: x.qtd, mediana: x.mediana })),
      retornoConclusao: M.AL.retornoCls.map((x) => ({ nome: an(x.nome), qtd: x.qtd, mediana: x.mediana, regras: x.regras, eventos: x.eventos.map(([e, q]) => [an(semPartes(e)), q]) })), divisaoTrabalho: M.AL.divisao.length,
      conteiners: (M.AL.conteiners || []).map((x) => ({ nome: an(x.nome), qtd: x.qtd })), semEtapa: (M.AL.semEtapa || []).length, regrasCompetencia: M.AL.regrasCompetencia,
      teste: M.AL.teste.map((x) => x.num), desativadas: M.AL.desativadas, erros: M.AL.erros.map((x) => ({ nome: an(x.nome), qtd: x.qtd })), regrasConclusao: M.AL.regrasConclusao,
      genericos: M.AL.genericos.map((g) => ({ nome: an(g.nome), tipo: g.tipo, qtd: g.qtd, lidos: g.lidos, mediana: g.mediana, acima30: g.acima30, eventos: g.eventos.map(([e, q]) => [an(semPartes(e)), q]), classes: g.classes })) },
    orientacoes: M.OR.map((x) => ({ prioridade: x.prio, tema: an(x.tema), fato: an(semPartes(x.fato)), processos: x.lista ? x.lista.length : 0, porLocalizador: x.tabela ? x.tabela.map((t) => ({ loc: an(nomeLoc(t.loc)), n: t.ps.length, tipos: t.tipos, media: t.media })) : undefined })),
    capturas: Object.values(st.cap || {}).filter((x) => x && x.acao).map((x) => ({ acao: x.acao, em: x.em, registros: x.registros, linhas: (x.linhas || []).length, cabecalho: x.cab, filtros: x.filtros ? { situacoes: x.filtros.situacoes, outros: x.filtros.outros.length } : undefined })),
    capturasRelatorioGeral: { porSituacao: Object.values((st.cap && st.cap.rgSituacao) || {}).map((x) => `${x.situacoes.join(' + ')}: ${x.registros} (${new Date(x.em).toLocaleString('pt-BR')})`), semFiltro: st.cap && st.cap.rgSemFiltro ? st.cap.rgSemFiltro : null },
    agendaUltima: { ultima: M.AG.ult ? M.AG.ult.toISOString().slice(0, 10) : null, dias: M.AG.ultDias, porTipo: (M.AG.ultPorTipo || []).map((t) => [t.id, t.ult.toISOString().slice(0, 10)]), pelosEventos: M.AG.ultEv ? M.AG.ultEv.toISOString().slice(0, 10) : null },
    agenda: { fonte: M.AG.fontePauta ? 'pauta' : 'coleta', total: M.AG.total, diasCom: M.AG.diasCom, mediaDiaCom: M.AG.mediaDiaCom, mediaDiaUtil: M.AG.mediaDiaUtil, porTipo: M.AG.porTipo.map((t) => [t.id, t.n]) },
    telas: c.fontes.map((f) => ({
      acao: f.acao, nome: f.nome, titulo: f.titulo, status: f.status, ...(f.paginacao ? { paginacao: f.paginacao } : {}),
      formularios: (f.formularios || []).map((fm) => ({ ...fm, campos: fm.campos.filter((cp) => !/^selGrupoRegra_|^id_controle|^chkInfraItem|^customSwitch|^hdnRegraAtivada/.test(cp.nome)).slice(0, 90).map((cp) => cp.opcoes ? { ...cp, opcoes: listaComNomes(cp) ? cp.opcoes.map(an) : cp.opcoes } : cp) })),
      botoes: f.botoes,
      tabelas: f.tabelas.map((t) => ({ titulo: t.titulo, classe: t.classe, cabecalho: t.cab, linhas: t.total,
        exemploLinks: (t.links || []).slice(0, 2).map((ls) => ls.map((l) => ({ href: mascarar(l.href), onclick: mascarar(l.onclick) }))) }))
    }))
  };
}

// v0.40: localizadores considerados na “Soma dos localizadores”, com etapa e quantidade
// v0.57: processos sem movimentação há mais de 60 dias. Fonte primária: o próprio Relatório Geral (campo “Sem movimentação nos
// últimos (dias)” = 60, situações não baixadas). Sem ela: data do último evento da Lista de Processos por Localizador, um processo uma vez.
// v1.03: processos parados há mais tempo — uma linha por processo; o localizador principal é o que indica etapa
// (não “outros”), na falta dele o primeiro lido; os demais localizadores em que o processo está vão em “Também está em”
function processosParadosMaisTempo(M, n) {
  const vistos = new Set(), out = [];
  for (const x of M.D.filter((y) => y.dias != null && y.p).sort((a, b) => b.dias - a.dias)) {
    if (vistos.has(x.p)) continue; vistos.add(x.p);
    const locs = [...new Set(((M.linhasDoProc && M.linhasDoProc.get(x.p)) || [x]).map((y) => y.loc).filter(Boolean))];
    const princ = locs.find((l) => faseDe(l) !== 'outros') || x.loc;
    out.push({ p: x.p, dias: x.dias, loc: princ, outros: locs.filter((l) => l !== princ), sit: x.sit || '' });
    if (out.length >= n) break;
  }
  return out;
}
function paradosMais60(c, M) {
  const rg = c && c.relGeral && c.relGeral.semMovimentacao;
  const porP = new Map();
  for (const x of M.D) if (x.p) { const a = porP.get(x.p); if (!a) porP.set(x.p, { p: x.p, dias: x.dias, ev: x.ev, locs: [x.loc] }); else { if (!a.locs.includes(x.loc)) a.locs.push(x.loc); if (a.dias == null) a.dias = x.dias; } }
  const pelaLista = [...porP.values()].filter((x) => x.dias != null && x.dias > 60);
  const lidosLista = [...porP.values()].filter((x) => x.dias != null).length;
  if (rg && rg.ok) {
    const lista = (rg.processos || []).map((x) => { const d = x.data ? new Date(x.data + 'T00:00:00') : null, l = porP.get(x.p);
      return { p: x.p, sit: x.sit, ev: x.ev, dias: d ? Math.max(0, Math.round((HOJE - d) / 864e5)) : (l ? l.dias : null), locs: l ? l.locs : [] }; });
    return { rg: true, n: rg.registros ?? lista.length, lista, set: new Set(lista.map((x) => x.p)), incompleta: !!rg.incompleta, parada: rg.parada || null,
      fonte: rg.fonte, pelaLista: pelaLista.length, lidosLista, soNaLista: pelaLista.filter((x) => !lista.some((y) => y.p === x.p)).map((x) => x.p) };
  }
  return { rg: false, n: lidosLista ? pelaLista.length : null, lista: pelaLista.map((x) => ({ p: x.p, sit: '', ev: x.ev, dias: x.dias, locs: x.locs })), set: null, lidosLista,
    fonte: 'data do último evento na Lista de Processos por Localizador (processos distintos)', motivoRG: rg ? (rg.motivo || 'sem resposta') : 'consulta do Relatório Geral não feita nesta coleta (versão anterior à 0.57)' };
}
function renderParados60(M) {
  const card = $('#cardPar60'); if (!card) return;
  const P = M.P60;
  card.hidden = !st.verPar60 || !P;
  if (card.hidden) return;
  const ord = [...P.lista].sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1));
  st.listas.par60 = ord.map((x) => x.p);
  $('#notaPar60').textContent = (P.rg
    ? `Fonte: ${P.fonte}. É o mesmo critério do Relatório Geral do eproc. ${P.incompleta ? `Leitura parcial: ${fmtN(P.lista.length)} de ${fmtN(P.n)} processo(s) lidos${P.parada ? ` (${P.parada})` : ''}. ` : ''}` +
      `Para comparação: pela data do último evento na Lista de Processos por Localizador, ${fmtN(P.pelaLista)} de ${fmtN(P.lidosLista)} processo(s) lidos estão há mais de 60 dias sem evento.` +
      (P.soNaLista.length ? ` ${fmtN(P.soNaLista.length)} deles não constam na lista do Relatório Geral (a data da lista por localizador pode ser de evento que o Relatório Geral não considera movimentação, ou a lista foi lida em outro momento).` : '')
    : `Fonte: ${P.fonte}. A consulta do Relatório Geral (“Sem movimentação nos últimos (dias)”) não trouxe resultado: ${P.motivoRG}. A contagem pode divergir do Relatório Geral.`) +
    ' Dias = dias corridos desde o último evento.';
  $('#tabPar60').innerHTML = `<thead><tr><th>Processo</th><th>Situação</th><th>Último evento</th><th class="r">Dias</th><th>Localizador(es)</th></tr></thead><tbody>` +
    (ord.map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${esc(x.sit || '—')}</td><td class="ev">${esc(corta(String(x.ev || '').replace(/^[\d\/: ]+-?\s*/, ''), 60))}</td><td class="r"><b>${x.dias != null ? fmtN(x.dias) : '—'}</b></td><td>${esc(x.locs.map(nomeLoc).join('; ') || '—')}</td></tr>`).join('')
      || '<tr><td colspan="5" class="vazio">Nenhum processo.</td></tr>') + '</tbody>';
  $('#par60Copiar').disabled = !ord.length;
}
function renderSoma(itens, total) {
  const card = $('#cardSoma'); if (!card) return;
  card.hidden = !st.verSoma;
  if (!st.verSoma) return;
  const L = !st.classe && st.coleta ? acharTabelaLocalizadores(st.coleta) : null;
  const tipo = (n) => !L ? '' : (L.tipos.get(n) === 'sistema' ? 'sistema' : 'órgão');
  const ord = [...itens].sort((a, b) => b[1] - a[1]);
  $('#notaSoma').textContent = `${fmtN(ord.length)} localizador(es) com processos${st.classe ? ` na classe ${st.classe} (coleta detalhada)` : st.coleta.filtroCompetencia ? ` nas competências ${st.coleta.filtroCompetencia.grupos.join(', ')} (coleta detalhada)` : ' (tela Localizadores do Órgão)'}. A soma conta o processo uma vez em cada localizador em que está; por isso é maior que o número de processos ativos.`;
  $('#tabSoma').innerHTML = `<thead><tr><th>Localizador</th><th>Tipo</th><th>Etapa atribuída</th><th class="r">Processos</th><th class="r">% da soma</th></tr></thead><tbody>` +
    ord.map(([n, q]) => `<tr><td>${esc(nomeLoc(n))}</td><td>${esc(tipo(n))}</td><td>${esc(FASE[faseDe(n)].nome)}</td><td class="r">${fmtN(q)}</td><td class="r">${pct(q, total)}</td></tr>`).join('') +
    `<tr class="tot"><td><b>Soma</b></td><td></td><td></td><td class="r"><b>${fmtN(total)}</b></td><td></td></tr></tbody>`;
}
async function render() {
  const { coleta, config = {}, faseOverride = {}, respOverride = {}, tipoOverride = {}, eventosCache = {}, capturas = {}, produtividade = {}, coletas = {}, coletaParcial = null, competenciasUnidade = {} } = await chrome.storage.local.get(['coleta', 'config', 'faseOverride', 'respOverride', 'tipoOverride', 'eventosCache', 'capturas', 'produtividade', 'coletas', 'coletaParcial', 'competenciasUnidade']);
  // v0.34: última coleta de cada unidade guardada neste navegador; a de versões anteriores entra na lista
  if (coleta && !coleta.parcial && (!coletas[coleta.unidade] || String(coletas[coleta.unidade].coletadoEm) < String(coleta.coletadoEm))) { coletas[coleta.unidade] = coleta; chrome.storage.local.set({ coletas }).catch(() => {}); }
  renderGuardadas(coletas, coleta, coleta ? null : coletaParcial); st.guardadas = [coletas, coleta, coletaParcial];
  st.resp = respOverride; st.tipoOv = tipoOverride;
  LOCS_VISIVEIS = new Set(Array.isArray(config.locsVisiveisDiag) ? config.locsVisiveisDiag : []);
  st.natOv = config.naturezaOrientacao || {}; st.prazoDet = config.prazoDeterminacoes || PRAZO_PADRAO;   // v1.29 · v1.30: prazo padrão de 60 dias
  $('#detalhado').checked = config.detalhado !== false;
  $('#eventos').checked = config.eventos !== false;
  st.override = faseOverride;
  if (!coleta) { $('#notaFluxo').textContent = 'Nenhuma coleta ainda.'; return; }
  st.coleta = coleta; st.coletaOriginal = coleta;
  // v0.76: competências disponíveis (botão “Coletar competências”) e filtro por competência (cópia da coleta só com os processos escolhidos)
  st.compDisp = competenciasUnidade[coleta.unidade] || null;
  const selComp = selecaoCompetenciaAtiva(coleta);
  const cFilt = selComp && selComp.length ? coletaFiltrada(coleta, selComp) : null;
  if (cFilt) st.coleta = cFilt;
  st.ev = eventosCache[coleta.unidade] || {};
  // v0.44: telas abertas pelo usuário não são mais usadas (todas as consultas são automáticas); capturas antigas são descartadas
  st.cap = {}; if (Object.keys(capturas).length) chrome.storage.local.remove('capturas').catch(() => {});
  st.papeis = config.papeis || {};
  st.compManual = config.competencias || {}; st.normasTJPR = config.normasTJPR || {};
  carregarFeriados(config.feriados || []);
  carregarFeriadosEproc(coleta ? coleta.feriadosEproc : null);
  st.prodPeriodo = config.prodPeriodo || null; st.agPeriodo = config.agPeriodo || null; st.prodApuracao = produtividade[coleta.unidade] || null;
  st.codsJuizo = codigosJuizo(coleta); st.nomesJuizoCod = nomesJuizoPorCodigo(coleta, st.ev);
  const M = calcularTudo(); st.M = M;
  $('#unidade').textContent = nomeUnidade(coleta);
  $('#meta').textContent = `${siglaUnidade(coleta)} · Coletado em ${new Date(coleta.coletadoEm).toLocaleString('pt-BR')} · ${coleta.fontes.length} telas lidas` +
    (coleta.detalhes ? ` · ${fmtN(coleta.detalhes.total)} processos na coleta detalhada` : '') + ' · dados guardados só neste navegador';
  const foraMenu = coleta.avisos.filter((a) => /não aparece no menu/.test(a)).map((a) => a.split(':')[0]);
  const velha = (coleta.versao || 0) < VERSAO_COLETOR ? `<div class="aviso">Esta coleta foi feita por uma versão anterior da extensão (coletor v${coleta.versao || '?'}). Em chrome://extensions, clique em “Recarregar” na extensão, recarregue a aba do eproc (F5) e clique em “Atualizar agora”.</div>` : '';
  $('#avisos').innerHTML = velha + coleta.avisos.filter((a) => !/não aparece no menu/.test(a)).map((a) => `<div class="aviso">${esc(a)}</div>`).join('') +
    (foraMenu.length ? `<div class="aviso">Telas que não estão no menu deste perfil: ${esc(foraMenu.join('; '))}.</div>` : '');
  renderGuardadas(...st.guardadas);
  renderCompetenciasSel();

  // classes disponíveis (coleta detalhada)
  const todas = processosDetalhados(st.coleta);
  const cls = new Map(); for (const x of todas) cls.set(x.classe, (cls.get(x.classe) || 0) + 1);
  $('#selClasse').innerHTML = `<option value="">Todas as classes${todas.length ? ` (${fmtN(todas.length)})` : ''}</option>` +
    [...cls.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `<option value="${esc(k)}" ${st.classe === k ? 'selected' : ''}>${esc(k)} (${fmtN(n)})</option>`).join('');
  $('#selClasse').disabled = !todas.length;
  if (!todas.length) $('#selClasse').title = 'O filtro por classe depende da coleta detalhada por processo.';

  // KPIs
  const princ = Object.values(M.etapas).find((e) => e.gargalo === 'principal');
  const dAll = M.D.filter((x) => x.dias != null).map((x) => x.dias);
  const conc = M.etapas.concluso;
  const A = M.A;
  // v0.39: com o Relatório Geral por Situação, o total de ativos vem da situação processual (dado primário)
  const sitRG = !st.classe && M.S.fonte === 'rg';
  // v0.40: sem a consulta automática, vale o Relatório Geral sem filtros gerado pelo usuário na aba do eproc (captura recente)
  const capRG = !st.classe && !sitRG && st.cap && st.cap.rgSemFiltro && st.cap.rgSemFiltro.registros != null && new Date(st.cap.rgSemFiltro.em) > new Date(new Date(st.coleta.coletadoEm).getTime() - 864e5) ? st.cap.rgSemFiltro : null;
  const vAtivos = st.classe ? A.det : sitRG ? M.S.ativos : capRG ? capRG.registros : (A.det ?? A.eproc);
  const outrasFontes = () => (A.det != null ? ` · processos distintos nos localizadores do órgão: ${fmtN(A.det)}` : '') + (A.eprocTodos != null ? ` · com todos os localizadores do campo: ${fmtN(A.eprocTodos)}` : '');
  const sAtivos = st.classe ? `na classe ${st.classe} (coleta detalhada)`
    : sitRG ? `pela situação processual (Relatório Geral, sem baixados)${outrasFontes()}`
    : capRG ? `Relatório Geral sem filtros, gerado por você em ${new Date(capRG.em).toLocaleString('pt-BR')}${outrasFontes()}`
    : A.det != null ? `processos distintos nos localizadores do órgão${A.inativos ? `, sem ${fmtN(A.inativos)} baixado(s)` : ''}` +
      (A.eproc != null && A.eproc !== A.det ? ` · pesquisa do eproc: ${fmtN(A.eproc)}` : '') +
      (A.eprocTodos != null && A.eprocTodos !== A.det ? ` · com todos os ${fmtN(st.coleta.ativos.todosLocalizadores ? st.coleta.ativos.todosLocalizadores.localizadores : st.coleta.ativos.localizadores)} localizadores do campo: ${fmtN(A.eprocTodos)}` : '')
    : A.eproc != null ? 'pesquisa do eproc com os localizadores do órgão'
    : 'requer coleta detalhada';
  M.ativosTopo = { valor: vAtivos, desc: (st.coleta.filtroCompetencia ? `competências ${st.coleta.filtroCompetencia.grupos.join(', ')} · ` : '') + sAtivos };
  const Lt = M.L ? contarTipos(M.L) : null;
  // v0.40: suspensos/sobrestados de volta ao topo — pela situação processual (dado primário); sem ela, pelos localizadores de suspensão
  const eSusp = M.etapas.suspenso, nSusp = M.S.fonte ? (M.S.porGrupo.suspenso || 0) : eSusp.qtd, nSuspLoc = eSusp.porSituacao ? eSusp.qtdLoc : eSusp.qtd;
  const fonteSusp = { rg: 'Relatório Geral, filtro Situação', lista: 'coluna “Situação” da Lista de Processos', captura: 'Relatório Geral gerado por você' }[M.S.fonte];
  // v0.40: “Soma dos localizadores” com a lista dos localizadores considerados (e a quantidade de cada um)
  const somaItens = !st.classe && M.L ? M.L.itens.filter(([, q]) => q > 0) : [...M.D.reduce((m, x) => m.set(x.loc, (m.get(x.loc) || 0) + 1), new Map()).entries()];
  const somaLoc = somaItens.reduce((a, [, q]) => a + q, 0);
  st.somaItens = somaItens;
  const k = [
    ['Processos ativos', vAtivos != null ? fmtN(vAtivos) : '—', M.ativosTopo.desc],
    ['Suspensos / sobrestados', fmtN(nSusp), fonteSusp ? `situação no eproc (${fonteSusp}) · nos localizadores de suspensão: ${fmtN(nSuspLoc)}` : 'soma dos localizadores de suspensão (situação processual indisponível)', `<button type="button" class="lk-btn" data-ir="cardSit">ver situação e cruzamento</button>`],
    ['Soma dos localizadores', fmtN(somaLoc), (st.classe ? st.classe + ' · ' : '') + `${fmtN(somaItens.length)} localizadores${Lt && !st.classe ? ` (${fmtN(Lt.orgao.n)} do órgão, ${fmtN(Lt.sistema.n)} de sistema)` : ''} · um processo pode estar em mais de um`, `<button type="button" class="lk-btn" data-soma="1">${st.verSoma ? 'ocultar' : 'ver'} os localizadores somados</button>`],
    ['Principal gargalo', princ ? princ.nome : '—', princ ? `${fmtN(princ.qtd)} processos${princ.med != null ? ` · mediana ${fmtN(princ.med)} dias` : ''}` : ''],
    // v0.31: o destaque “Com juízes leigos” saiu do topo; o card de remessas aos juízes leigos é mais completo
    (() => { const C = M.concResumo, porSit = C.sit != null && C.sit > 0 && !st.classe;
      const nLoc = C.distintos ?? C.somaLoc;
      return ['Conclusos / gabinete', fmtN(porSit ? C.sit : nLoc),
        porSit ? `situação no eproc: ${C.sitItens.map((x) => `${x.situacao.replace(/^MOVIMENTO-/, '')} ${fmtN(x.qtd)}`).join(' · ')} · nos localizadores de conclusão: ${fmtN(nLoc)} processo(s)`
          : `processos nos ${fmtN(C.locs)} localizador(es) de conclusão (mesma base do detalhamento)${C.sit === 0 ? ' · a Unidade não usa as situações de conclusão no eproc' : ''}`,
        `<button type="button" class="lk-btn" data-ir="cardConc">ver conclusões ao magistrado</button>`]; })(),
    // v0.75: dois tempos de conclusão separados — no localizador de conclusão e na situação processual de conclusão
    (() => { const t = M.concResumo.tempoLoc; return ['Tempo médio no LOCALIZADOR de conclusão', t && t.n ? `${fmtN(t.media)} dias` : '—',
      t && t.n ? `dias desde a inclusão no localizador de conclusão (G) · ${fmtN(t.n)} processo(s) hoje · mediana ${fmtN(t.mediana)} · mais antigo ${fmtN(t.max)} dias` : 'requer a coleta detalhada (coluna “Inclusão no localizador”)']; })(),
    (() => { const t = M.concResumo.tempoSit; return ['Tempo médio na SITUAÇÃO de conclusão', t && t.n ? `${fmtN(t.media)} dias` : '—',
      t && t.n ? `coluna “Nº Dias Situação” dos processos com situação de conclusão no eproc · ${fmtN(t.n)} processo(s) hoje · mediana ${fmtN(t.mediana)} · mais antigo ${fmtN(t.max)} dias${t.semDado ? ` · ${fmtN(t.semDado)} sem o dado` : ''}`
        : M.concResumo.sit === 0 ? 'nenhum processo com situação de conclusão no eproc' : 'requer a situação processual e a coluna “Nº Dias Situação”']; })(),
    (() => { const P = M.P60, btn = P && P.lista.length ? `<button type="button" class="lk-btn" data-par60="1">${st.verPar60 ? 'ocultar' : 'ver'} a lista de processos</button>` : '';
      if (!P || P.n == null) return ['Parados há mais de 60 dias', '—', 'requer coleta detalhada'];
      return ['Parados há mais de 60 dias', fmtN(P.n), P.rg ? `Relatório Geral: “Sem movimentação nos últimos (dias)” = 60${P.incompleta ? ` · ${fmtN(P.lista.length)} lidos` : ''} · ${pct(P.n, vAtivos || P.lidosLista)} dos ativos`
        : `sem evento há mais de 60 dias, ${pct(P.n, P.lidosLista)} dos ${fmtN(P.lidosLista)} processos lidos (lista por localizador; Relatório Geral sem resposta)`, btn]; })(),
    ['Regras de automação ativas', M.R ? fmtN(M.R.regras.length) : '—', M.R && M.R.desativadas ? `${fmtN(M.R.desativadas)} desativada(s) fora da conta` : 'em Automatizar Tramitação'],
    ['Ativo mais antigo', M.T.maisAntigo ? `${fmtN(M.T.maisAntigo.idade)} dias` : '—', M.T.maisAntigo ? `autuado em ${M.T.maisAntigo.d.toLocaleDateString('pt-BR')} · idade média dos ativos ${fmtN(M.T.mediaIdade)} dias` : 'requer coleta detalhada']
  ];
  $('#kpis').innerHTML = k.map(([l, v, s, extra]) => `<div class="kpi"><div class="l">${esc(l)}</div><div class="v ${String(v).length > 10 ? 'v-txt' : ''}">${esc(v)}</div><div class="s">${esc(s)}</div>${extra || ''}</div>`).join('');
  renderSoma(somaItens, somaLoc); renderParados60(M);

  $('#chipsSit').innerHTML = `<span class="lbl" title="${M.porSitFonte === 'processos' ? 'Processos distintos; a situação do eproc (suspensão, remessa, baixa) prevalece sobre o localizador' : 'Soma dos localizadores'}">Situação processual${M.porSitFonte === 'processos' ? ' (processos)' : ''}:</span><button type="button" class="chip ${!st.situacao ? 'on' : ''}" data-sit="">Todas</button>` +
    SITUACOES.filter((x) => M.porSit[x.id] || x.id === 'suspenso').map((x) => `<button type="button" class="chip ${st.situacao === x.id ? 'on' : ''}" data-sit="${x.id}">${esc(x.nome)} <b>${fmtN(M.porSit[x.id])}</b></button>`).join('');
  renderSituacao(M); renderFluxo(M); renderResumo(M); renderConclusoes(M); renderAlvaras(M); renderCompetencia(M); renderRequisicoes(M); renderFase(M); renderLeigos(M); renderAudiencias(M); renderConferenciaAud(M); renderConferenciaConc(M); renderAgenda(M); renderPauta(M); renderTempos(M); renderPessoas(M); renderProdutividade(M); renderDistribuicao(M); renderMovProcessos(M); renderLitigantes(M); renderConferencia(M); renderOrientacoes(M); renderRemessas(M); renderAuto(M); explicarMedidas();

  if (M.L) {
    $('#cardLoc').hidden = false;
    const pg = M.L.paginacao;
    $('#notaLoc').textContent = `Fonte: ${M.L.fonte}. ` + (M.L.porColuna ? `Separação pela coluna “${M.L.colSis}” do eproc.` : 'Separação estimada pelo nome (a tela não trouxe a coluna “Localizador Sistema”).') +
      (pg && pg.seletorDePaginas > 1 && pg.paginasLidas < pg.seletorDePaginas ? ` Atenção: só ${pg.paginasLidas} de ${pg.seletorDePaginas} páginas foram lidas; a lista está incompleta.` : '');
    for (const tipo of ['orgao', 'sistema']) {
      const it = M.L.itens.filter(([n]) => M.L.tipos.get(n) === tipo).sort((a, b) => b[1] - a[1]);
      $(tipo === 'orgao' ? '#tLocOrg' : '#tLocSis').textContent = `${tipo === 'orgao' ? 'Localizadores do órgão' : 'Localizadores de sistema'} · ${fmtN(it.length)} com processos · ${fmtN(it.reduce((a, x) => a + x[1], 0))} processos`;
      const el = $(tipo === 'orgao' ? '#barLocOrg' : '#barLocSis');
      if (!it.length) { el.innerHTML = '<p class="vazio">Nenhum localizador deste tipo na lista lida.</p>'; continue; }
      barras(el, it.slice(0, 30).map(([n, q]) => [nomeLoc(n), q]));
      if (it.length > 30) el.insertAdjacentHTML('beforeend', `<p class="nota">e mais ${fmtN(it.length - 30)} localizadores</p>`);
    }
  }
  const ant = processosParadosMaisTempo(M, 15);
  $('#cardAntigos').hidden = !ant.length;
  $('#tabAntigos').innerHTML = `<thead><tr><th>Processo</th><th>Etapa</th><th>Localizador</th><th>Também está em</th><th class="r">Dias</th></tr></thead><tbody>${ant.map((x) =>
    `<tr><td class="mono">${esc(x.p)}</td><td>${esc(FASE[faseDe(x.loc)].nome)}</td><td>${esc(nomeLoc(x.loc))}</td><td>${x.outros.length ? esc(x.outros.map(nomeLoc).join('; ')) : '—'}</td><td class="r"><b>${fmtN(x.dias)}</b></td></tr>`).join('')}</tbody>`;

  renderDiag(M);
  if (typeof renderRelatorio === 'function') renderRelatorio(M);
  if (typeof renderBI === 'function') { renderBI(M); renderNav(); }
}

// v1.18: diagnóstico + lista local (com os nomes reais, só neste painel) dos localizadores que a anonimização alteraria;
// o usuário marca os que não contêm nome de pessoa e eles passam a aparecer por inteiro no diagnóstico
function locsAlteradosPelaAnonimizacao(M) {
  const an = anonimizadorBase(), out = [];
  for (const [n] of (M.L ? M.L.itens : [])) {
    const nm = nomeLoc(n), q = JSON.stringify(nm);
    if (ehPessoal(n) || an(nm) !== nm || semNomesPessoaisTexto(q, M) !== q) out.push(nm);
  }
  for (const nm of LOCS_VISIVEIS) if (!out.includes(nm)) out.push(nm);
  return [...new Set(out)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
function renderDiag(M) {
  if (!$('#diag')) return;   // versão Correição: sem o quadro de diagnóstico
  const D = diagnostico(st.coleta, M);
  $('#diag').textContent = semNomesPessoais(JSON.stringify(D, null, 1), M, textosPublicosDiag(D));
  const box = $('#diagLocs'); if (!box) return;
  const lst = locsAlteradosPelaAnonimizacao(M);
  box.hidden = !lst.length;
  box.innerHTML = lst.length ? `<h3 class="sub">Localizadores anonimizados no diagnóstico</h3><p class="nota">Estes nomes aparecem aqui só neste painel. Marque os que <b>não</b> contêm nome de pessoa: eles passam a constar por inteiro no diagnóstico. A escolha fica salva só neste navegador.</p>` +
    lst.map((nm, i) => `<label class="diag-loc"><input type="checkbox" data-loc-visivel="${i}"${LOCS_VISIVEIS.has(nm) ? ' checked' : ''}> ${esc(nm)}</label>`).join('') : '';
  box._lista = lst;
}
document.addEventListener('change', async (e) => {
  const cb = e.target.closest('[data-loc-visivel]'); if (!cb) return;
  const nm = (($('#diagLocs') || {})._lista || [])[Number(cb.dataset.locVisivel)]; if (!nm) return;
  if (cb.checked) LOCS_VISIVEIS.add(nm); else LOCS_VISIVEIS.delete(nm);
  await salvarConfig('locsVisiveisDiag', [...LOCS_VISIVEIS]);
  if (st.M) renderDiag(st.M); else render();
});

/* ---------- Eventos ---------- */
document.addEventListener('click', (e) => {
  const no = e.target.closest('[data-fase]');
  if (no && !e.target.closest('select')) { st.fase = st.fase === no.dataset.fase ? '' : no.dataset.fase; render().then(() => { if (st.fase) $('#cardFase').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }); return; }
  const p6 = e.target.closest('[data-par60]');
  if (p6) { st.verPar60 = !st.verPar60; p6.textContent = `${st.verPar60 ? 'ocultar' : 'ver'} a lista de processos`; renderParados60(st.M); if (st.verPar60) $('#cardPar60').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const sm = e.target.closest('[data-soma]');
  if (sm) { st.verSoma = !st.verSoma; sm.textContent = `${st.verSoma ? 'ocultar' : 'ver'} os localizadores somados`; renderSoma(st.somaItens || [], (st.somaItens || []).reduce((a, [, q]) => a + q, 0)); if (st.verSoma) $('#cardSoma').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const ir = e.target.closest('[data-ir]');
  if (ir) { const alvo = document.getElementById(ir.dataset.ir); if (alvo && !alvo.hidden) alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const sb = e.target.closest('[data-sit]');
  if (sb) { st.situacao = sb.dataset.sit; render(); return; }
  const rp = e.target.closest('[data-resp]');
  if (rp && !e.target.closest('select')) { st.filtroResp = st.filtroResp === rp.dataset.resp ? '' : rp.dataset.resp; render(); return; }
  const cp = e.target.closest('[data-copiar]');
  if (cp) { copiarNumeros(cp); return; }
  const lp = e.target.closest('[data-limpar]');
  if (lp) { if (lp.dataset.limpar === 'concLista') st.fc = null; else st.fl = null; render(); return; }
  if (!e.target.closest('select')) for (const pref of ['fc', 'fl']) {
    const el = e.target.closest(`[data-${pref}k]`);
    if (!el) continue;
    const k = el.getAttribute(`data-${pref}k`), v = el.getAttribute(`data-${pref}v`);
    st[pref] = igual(st[pref], k, v) ? null : { k, v };
    const alvo = pref === 'fc' ? 'concLista' : 'leigoLista';
    render().then(() => $('#' + alvo).scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    return;
  }
  const ch = e.target.closest('[data-fa]');
  if (ch) { st.faseAuto = ch.dataset.fa; render(); }
});
$('#fecharFase').addEventListener('click', () => { st.fase = ''; render(); });
$('#selClasse').addEventListener('change', (e) => { st.classe = e.target.value; render(); });
$('#selGrupoAuto').addEventListener('change', (e) => { st.grupoAuto = e.target.value; render(); });
let bT; $('#buscaAuto').addEventListener('input', (e) => { clearTimeout(bT); bT = setTimeout(() => { st.busca = e.target.value; render(); }, 200); });
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); } });
async function copiarNumeros(b) {
  const nums = st.listas[b.dataset.copiar] || [], txt = nums.join('\n'), rot = b.textContent;
  try { await navigator.clipboard.writeText(txt); b.textContent = `${fmtN(nums.length)} número(s) copiado(s)`; }
  catch (_) { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); b.textContent = 'Copiado'; }
  setTimeout(() => { b.textContent = rot; }, 2500);
}
document.addEventListener('change', async (e) => {
  const stp = e.target.closest('.sel-tipo');
  if (stp) {
    const { tipoOverride = {} } = await chrome.storage.local.get('tipoOverride');
    if (!stp.value) delete tipoOverride[stp.dataset.loc]; else tipoOverride[stp.dataset.loc] = stp.value;
    await chrome.storage.local.set({ tipoOverride });
    render(); return;
  }
  const sr = e.target.closest('.sel-resp');
  if (sr) {
    const { respOverride = {} } = await chrome.storage.local.get('respOverride');
    if (sr.value === respPadrao(sr.dataset.loc)) delete respOverride[sr.dataset.loc]; else respOverride[sr.dataset.loc] = sr.value;
    await chrome.storage.local.set({ respOverride });
    render(); return;
  }
  const s = e.target.closest('.sel-fase');
  if (!s) return;
  const { faseOverride = {} } = await chrome.storage.local.get('faseOverride');
  if (s.value === classificar(s.dataset.loc)) delete faseOverride[s.dataset.loc]; else faseOverride[s.dataset.loc] = s.value;
  await chrome.storage.local.set({ faseOverride });
  render();
});
if ($('#copiarDiag')) $('#copiarDiag').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#diag').textContent); $('#copiarDiag').textContent = 'Diagnóstico copiado'; }
  catch (_) { const r = document.createRange(); r.selectNodeContents($('#diag')); getSelection().removeAllRanges(); getSelection().addRange(r); $('#copiarDiag').textContent = 'Texto selecionado: use Ctrl+C'; }
  setTimeout(() => { $('#copiarDiag').textContent = 'Copiar diagnóstico'; }, 3000);
});
// v0.42: papel de uma pessoa (juiz leigo ou conciliador) ajustado manualmente no painel
document.addEventListener('change', async (e) => {
  const el = e.target.closest('.sel-papel'); if (!el || !st.coleta) return;
  const { config = {} } = await chrome.storage.local.get('config');
  config.papeis = config.papeis || {}; const u = st.coleta.unidade; config.papeis[u] = config.papeis[u] || {};
  if (el.value === 'secretaria') delete config.papeis[u][el.dataset.papelChave]; else config.papeis[u][el.dataset.papelChave] = el.value;   // v1.01
  await chrome.storage.local.set({ config }); render();
});
async function salvarConfig(chave, valor) { const { config = {} } = await chrome.storage.local.get('config'); config[chave] = valor; await chrome.storage.local.set({ config }); }
$('#detalhado').addEventListener('change', (e) => salvarConfig('detalhado', e.target.checked));
$('#eventos').addEventListener('change', (e) => salvarConfig('eventos', e.target.checked));
for (const [id, passo] of [['#agAnt', -1], ['#agProx', 1]]) $(id).addEventListener('click', () => {
  const AG = st.M && st.M.AG; if (!AG || !(AG.total || (AG.passadas || []).length)) return;
  const [a, b] = st.semanaLim || [0, 0]; st.semana = Math.min(b, Math.max(a, (st.semana || 0) + passo));
  const r = desenharAgenda($('#cvAgenda'), AG, st.semana, st.agPer);
  $('#agSemana').textContent = `Semana de ${r.ini.toLocaleDateString('pt-BR')}`;
  $('#agAnt').disabled = st.semana <= a; $('#agProx').disabled = st.semana >= b;
  renderAgendaCal(AG, r.ini);
});
// v0.76: período da agenda (campos De/até e atalhos); guardado nas configurações locais
async function definirPeriodoAgenda(ini, fim) {
  if (!ini || !fim) return; if (ini > fim) [ini, fim] = [fim, ini];
  st.agPeriodo = { ini, fim }; st.semana = null;
  const { config = {} } = await chrome.storage.local.get('config'); config.agPeriodo = st.agPeriodo; await chrome.storage.local.set({ config });
  if (st.M) renderAgenda(st.M);
}
for (const id of ['#agIni', '#agFim']) $(id).addEventListener('change', () => definirPeriodoAgenda($('#agIni').value, $('#agFim').value));
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ag-ini]'); if (b) definirPeriodoAgenda(b.dataset.agIni, b.dataset.agFim); });
$('#agPng').addEventListener('click', () => {
  $('#cvAgenda').toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = `agenda-audiencias-${siglaUnidade(st.coleta).replace(/\W+/g, '')}-${$('#agSemana').textContent.replace(/\D+/g, '')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }, 'image/png');
});
$('#atualizar').addEventListener('click', async () => {
  const { abaEproc } = await chrome.storage.local.get('abaEproc');
  const b = $('#atualizar');
  if (!abaEproc) { alertar('Abra o eproc numa aba e clique no botão “Nova coleta”.'); return; }
  b.disabled = true; b.textContent = 'Atualizando…';
  chrome.tabs.sendMessage(abaEproc, { tipo: 'coletar' }, () => {
    if (chrome.runtime.lastError) alertar('A aba do eproc foi fechada ou recarregada. Abra o eproc e clique em “Nova coleta”.');
    b.disabled = false; b.textContent = 'Atualizar agora';
  });
});
// v0.34: coletas guardadas neste navegador (última de cada unidade) e coleta interrompida (parcial)
function renderGuardadas(coletas, coleta, parcial) {
  const ks = Object.keys(coletas).sort((a, b) => String(coletas[b].coletadoEm).localeCompare(String(coletas[a].coletadoEm)));
  const sel = $('#guardadas');
  $('#guardadasWrap').hidden = !ks.length;
  sel.innerHTML = ks.map((k) => `<option value="${esc(k)}" ${coleta && coleta.unidade === k && !coleta.parcial ? 'selected' : ''}>${esc(k.split('/')[0])} · ${new Date(coletas[k].coletadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</option>`).join('') +
    (coleta && coleta.parcial ? `<option selected>coleta parcial em uso</option>` : '');
  const ban = $('#avisoParcial');
  const mostrar = parcial && (!coleta || coleta.parcial || coleta.unidade !== parcial.unidade || String(parcial.coletadoEm) > String(coleta.coletadoEm));
  if (ban) ban.remove();
  if (mostrar && !(coleta && coleta.parcial && coleta.coletadoEm === parcial.coletadoEm))
    $('#avisos').insertAdjacentHTML('afterbegin', `<div class="aviso" id="avisoParcial"><b>${Date.now() - new Date(parcial.salvoEm || parcial.coletadoEm).getTime() < 15 * 60000 ? 'Coleta em andamento (ou interrompida há pouco)' : 'Coleta interrompida guardada'}:</b> ${esc(String(parcial.unidade).split('/')[0])}, iniciada em ${new Date(parcial.coletadoEm).toLocaleString('pt-BR')} — dados lidos até a etapa “${esc(parcial.etapaParcial || '?')}”. <button type="button" class="btn" id="usarParcial">Abrir dados parciais</button></div>`);
  if (coleta && coleta.parcial && !$('#avisoEmUsoParcial')) $('#avisos').insertAdjacentHTML('afterbegin', `<div class="aviso" id="avisoEmUsoParcial"><b>Atenção:</b> o painel mostra uma coleta <b>parcial</b> (interrompida na etapa seguinte a “${esc(coleta.etapaParcial || '?')}”). Indicadores das etapas não concluídas podem faltar. Clique em “Atualizar agora” para uma coleta completa.</div>`);
  if (!(coleta && coleta.parcial)) { const e = $('#avisoEmUsoParcial'); if (e) e.remove(); }
}
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'guardadas') return;
  const { coletas = {} } = await chrome.storage.local.get('coletas');
  if (coletas[e.target.value]) await chrome.storage.local.set({ coleta: coletas[e.target.value] });
});
document.addEventListener('click', async (e) => {
  if (e.target.id !== 'usarParcial') return;
  const { coletaParcial } = await chrome.storage.local.get('coletaParcial');
  if (coletaParcial) await chrome.storage.local.set({ coleta: coletaParcial });
});
function alertar(t) { $('#avisos').insertAdjacentHTML('afterbegin', `<div class="aviso">${esc(t)}</div>`); }
chrome.storage.onChanged.addListener((ch) => { if (ch.coleta || ch.coletaParcial || ch.competenciasUnidade) render(); });
render();

// v1.07: aplicar os dias sem expediente informados
document.getElementById('feriadosAplicar')?.addEventListener('click', async () => {
  const { datas, erros } = lerFeriados(document.getElementById('feriadosTxt').value);
  const { config = {} } = await chrome.storage.local.get('config');
  config.feriados = datas; await chrome.storage.local.set({ config });
  carregarFeriados(datas);
  document.getElementById('feriadosMsg').textContent = `${datas.length} dia(s) aplicado(s).${erros.length ? ` Não reconhecido(s): ${erros.slice(0, 5).join('; ')}.` : ''}`;
  render();
});
