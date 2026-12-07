/* Competências da unidade: perfil (detectado pelo nome da unidade, localizadores e classes; ajustável no painel),
   referências normativas e pontos de controle próprios de cada competência.
   Usa as funções e o estado de painel.js (chamadas só depois que todos os scripts carregam).
   Referências normativas: só dispositivos de lei federal/Constituição/CNJ conferidos; as normas do TJPR são
   indicadas pelo próprio assessor no painel (o painel não cita artigos do TJPR para não arriscar referência incorreta). */

const COMPETENCIAS = [
  { id: 'jec', nome: 'Juizado Especial Cível', rxNome: /juizado especial civel|juizados especiais civeis|\bjec\b/, rxClasse: /procedimento do juizado especial civel/, rxLoc: /^(\(\w\)\s*)?jec\b|\bjec\s*-/ },
  { id: 'jecrim', nome: 'Juizado Especial Criminal', rxNome: /juizado especial (civel e )?criminal|criminal e da fazenda|\bjecrim\b/, rxClasse: /termo circunstanciado/ },
  // v0.25: Juizado Especial da Fazenda Pública (Lei nº 12.153/2009) separado da Fazenda Pública comum (vara, rito do CPC)
  { id: 'jefaz', nome: 'Juizado Especial da Fazenda Pública', rxNome: { test: (n) => /fazenda publica/.test(n) && /juizado/.test(n) }, rxClasse: /juizado especial da fazenda/, rxLoc: /\bjefaz\b|\bje ?faz\b|\bjee\b/ },
  { id: 'vfaz', nome: 'Fazenda Pública comum (Vara)', rxNome: { test: (n) => /fazenda publica/.test(n) && (/\bvaras?\b/.test(n) || !/juizado/.test(n)) }, rxClasse: /execucao fiscal|improbidade|acao popular/, rxLoc: /vara (da )?fazenda|\bvfp\b/ },
  { id: 'civel', nome: 'Cível', rxNome: /vara civel|varas civeis|\bcivel\b(?!.*juizado)/, rxClasse: null },
  { id: 'familia', nome: 'Família e Sucessões', rxNome: /familia|sucess/, rxClasse: /alimentos|divorcio|guarda|uniao estavel|inventario|arrolamento/, rxLoc: /^(\(\w\)\s*)?fam\b|\bfam\s*-|familia/ },
  { id: 'infancia', nome: 'Infância e Juventude', rxNome: /infancia|juventude/, rxClasse: /ato infracional|acolhimento|medida de protecao|adocao|destituicao do poder familiar/, rxLoc: /acolhim|internacao provis/ },
  { id: 'criminal', nome: 'Criminal', rxNome: /vara criminal|varas criminais|\bcrime\b|tribunal do juri|\bjuri\b|violencia domestica|\bpenal\b/, rxClasse: /acao penal|inquerito policial|medidas protetivas/, rxLoc: /reus? presos?\b|\(f\) preso/ }
];
const COMP = Object.fromEntries(COMPETENCIAS.map((x) => [x.id, x]));

// Referências conferidas (texto legal). "tema" diz para que o painel usa a referência.
const NORMAS = {
  geral: [
    ['CPC, art. 12', 'ordem cronológica de conclusão (preferencialmente) para sentença ou acórdão'],
    ['CPC, art. 226', 'prazos do juiz: despachos em 5 dias, decisões interlocutórias em 10 dias, sentenças em 30 dias'],
    ['CPC, art. 1.048', 'prioridade de tramitação (idosos, doença grave, ECA, entre outras hipóteses)']
  ],
  jec: [['Lei nº 9.099/1995', 'Juizados Especiais Cíveis e Criminais (critérios do art. 2º; juízes leigos e conciliadores, art. 7º)']],
  jecrim: [['Lei nº 9.099/1995, arts. 60 a 92', 'Juizado Especial Criminal: termo circunstanciado, transação penal, suspensão condicional do processo']],
  jefaz: [
    ['Lei nº 12.153/2009', 'Juizados Especiais da Fazenda Pública (competência até 60 salários mínimos, art. 2º)'],
    ['Lei nº 12.153/2009, art. 13', 'obrigação de pequeno valor paga em até 60 dias da entrega da requisição; desatendida, sequestro do numerário (§ 1º)'],
    ['Constituição, art. 100', 'regime de precatórios; § 3º: pequeno valor fora da ordem dos precatórios'],
    ['ADCT, art. 87', 'pequeno valor até lei do ente: 40 salários mínimos (Estados e DF) e 30 salários mínimos (Municípios)'],
    ['Resolução CNJ nº 303/2019', 'gestão dos precatórios e das requisições de pequeno valor no Poder Judiciário']
  ],
  vfaz: [
    ['CPC, arts. 534 e 535', 'cumprimento de sentença contra a Fazenda Pública; art. 535, § 3º: precatório ou requisição de pequeno valor, esta paga em 2 meses da entrega da requisição'],
    ['Constituição, art. 100', 'regime de precatórios; § 3º: pequeno valor fora da ordem dos precatórios; § 5º: precatórios apresentados até 2 de abril são pagos até o fim do exercício seguinte'],
    ['ADCT, art. 87', 'pequeno valor até lei do ente: 40 salários mínimos (Estados e DF) e 30 salários mínimos (Municípios)'],
    ['Resolução CNJ nº 303/2019', 'gestão dos precatórios e das requisições de pequeno valor no Poder Judiciário']
  ],
  civel: [['CPC', 'procedimento comum, cumprimento de sentença e execução']],
  familia: [
    ['CPC, arts. 693 a 699', 'ações de família (solução consensual, mediação e conciliação)'],
    ['Lei nº 5.478/1968', 'ação de alimentos'],
    ['CPC, arts. 528 a 533', 'cumprimento de sentença que reconhece obrigação de prestar alimentos (inclusive prisão civil)']
  ],
  infancia: [
    ['ECA, art. 19, §§ 1º e 2º', 'acolhimento: situação reavaliada no máximo a cada 3 meses; permanência não superior a 18 meses, salvo necessidade comprovada'],
    ['ECA, arts. 108 e 183', 'internação provisória: prazo máximo de 45 dias; procedimento com adolescente internado provisoriamente concluído em 45 dias'],
    ['ECA, art. 152, §§ 1º e 2º', 'prioridade absoluta na tramitação; prazos contados em dias corridos']
  ],
  criminal: [['CPP, art. 316, parágrafo único', 'necessidade da prisão preventiva revisada a cada 90 dias, por decisão fundamentada, sob pena de tornar a prisão ilegal']]
};

// Pontos de controle pelo nome do localizador. "limite" em dias no localizador (aproximação: o tempo no localizador não é a data do fato).
const CONTROLES = [
  { id: 'presos', comp: ['criminal', 'jecrim'], nome: 'Réus presos', rx: /reus? presos?\b|\bpresos?\b(?!.*civil)|preventiva|custodiad/, limite: 90, ref: 'CPP, art. 316, parágrafo único',
    sugestao: 'conferir, processo a processo, a data da última decisão que revisou a necessidade da prisão preventiva, submetendo ao magistrado os processos com revisão vencida; e manter localizador ou marcador próprio de réu preso, com regra/lembrete de revisão a cada 90 dias.',
    semLoc: 'criar localizador ou marcador próprio de réu preso (ex.: “(F) Réu preso”) e regra/lembrete de revisão a cada 90 dias, para o controle do CPP, art. 316, parágrafo único.' },
  { id: 'acolhimento', comp: ['infancia'], nome: 'Acolhimento institucional/familiar', rx: /acolhim|abrigad|institucional/, limite: 90, ref: 'ECA, art. 19, §§ 1º e 2º',
    sugestao: 'conferir a data da última reavaliação de cada criança/adolescente acolhido (no máximo a cada 3 meses) e o tempo total de acolhimento (até 18 meses, salvo necessidade comprovada), submetendo ao magistrado os casos vencidos; e manter regra/lembrete trimestral.',
    semLoc: 'criar localizador ou marcador próprio de acolhimento, com lembrete trimestral de reavaliação (ECA, art. 19, § 1º).' },
  { id: 'internacao', comp: ['infancia'], nome: 'Internação provisória', rx: /internac\w* provis|internad\w* provis/, limite: 45, ref: 'ECA, arts. 108 e 183',
    sugestao: 'conferir a data de início de cada internação provisória (prazo máximo de 45 dias) e priorizar as audiências e a sentença desses procedimentos.',
    semLoc: 'criar marcador próprio de internação provisória, para o controle do prazo de 45 dias (ECA, arts. 108 e 183).' },
  { id: 'alimentos', comp: ['familia'], nome: 'Alimentos e prisão civil', rx: /alimentos|prisao civil/, limite: null, ref: 'Lei nº 5.478/1968; CPC, arts. 528 a 533',
    sugestao: 'Acompanhar em separado as execuções de alimentos pelo rito da prisão civil (mandados de prisão expedidos, cumpridos e recolhidos).',
    semLoc: null },
  { id: 'prioridade', comp: ['*'], nome: 'Prioridade legal de tramitação', rx: /prioridad|idos[oa]|super ?prior|\b80\+|doenca grave/, limite: null, ref: 'CPC, art. 1.048',
    sugestao: 'Conferir se as prioridades legais estão identificadas (o eproc mostra a prioridade na capa) e se os localizadores/marcadores de prioridade são usados de forma uniforme.',
    semLoc: null }
];

/* ---------- Perfil da unidade ---------- */
// Opções de competência do eproc (filtro do Relatório Geral e critério das regras) → competência do painel
const RX_COMP_OPCAO = { jec: /^juizados? especia(l|is) civel/, jecrim: /^juizados? especia(l|is) criminal/, jefaz: /^juizados? especia(l|is) da fazenda/, vfaz: /^fazenda publica/, familia: /^familia/,
  infancia: /infancia|juventude/, criminal: /^(criminal|penal|crime|juri)|violencia domestica/, civel: /^civel\b/ };
function competenciasUnidade(c, M) {
  // v0.30: só o nome e a sigla da unidade (o perfil do usuário, ex.: "CHEFE DE SECRETARIA", não indica competência)
  const nome = norm(nomeUnidade(c) + ' ' + String(c.unidade || '').split('/')[0]);
  const locs = M.L ? M.L.itens.map(([n]) => norm(n)) : [...new Set(M.D.map((x) => norm(x.loc)))];
  const classes = [...new Set(processosDetalhados(c).map((x) => norm(x.classe)))];
  // v0.23: competências que o próprio eproc oferece no filtro do Relatório Geral e as citadas nos critérios das regras
  const fRG = (c.fontes || []).find((f) => f.acao === 'relatorio_geral_listar');
  const cpRG = fRG ? (fRG.formularios || []).flatMap((f) => f.campos || []).find((k) => /^selCompetencia/.test(k.nome)) : null;
  const optsRG = cpRG && cpRG.opcoes ? cpRG.opcoes.map(norm) : [];
  const critRegras = M.R ? M.R.regras.flatMap((r) => r.criterios.filter((k) => /compet/i.test(k.rotulo)).flatMap((k) => k.itens)).map(norm) : [];
  const det = COMPETENCIAS.map((x) => {
    const por = [];
    if (x.rxNome.test(nome)) por.push('nome da unidade');
    const rx = RX_COMP_OPCAO[x.id];
    const og = rx ? optsRG.filter((k) => rx.test(k)) : [];
    if (og.length) por.push(`competências do Relatório Geral (${og.length})`);
    if (rx && critRegras.some((k) => rx.test(k))) por.push('critério das regras');
    const cl = x.rxClasse ? classes.filter((k) => x.rxClasse.test(k)) : [];
    if (cl.length) por.push(`classes (${cl.length})`);
    const lc = x.rxLoc ? locs.filter((k) => x.rxLoc.test(k) && !/precatoria/.test(k)) : [];
    if (lc.length) por.push(`localizadores (${lc.length})`);
    return { id: x.id, nome: x.nome, por };
  }).filter((x) => x.por.length);
  // Criminal apontado só por localizador (ex.: marcador de réu preso) num Juizado Criminal fica no Juizado Criminal
  const soLoc = (x) => x.por.every((p) => /^localizadores/.test(p));
  const det2 = det.filter((x) => !(x.id === 'criminal' && soLoc(x) && det.some((y) => y.id === 'jecrim')));
  // "Juizado Especial Cível" no nome não deve acionar também "Cível" (num Juízo Único "do Cível", sim)
  const auto = det2.filter((x) => !(x.id === 'civel' && det.some((y) => y.id === 'jec' && y.por.includes('nome da unidade')))).map((x) => x.id);
  // competência só pelo nome, sem processo, localizador ou opção no eproc: pode tramitar em outro sistema
  for (const x of det) x.soNome = x.por.length === 1 && x.por[0] === 'nome da unidade';
  let man = st.compManual && st.compManual[c.unidade];
  if (Array.isArray(man) && man.includes('fazenda')) man = [...new Set(man.flatMap((x) => x === 'fazenda' ? ['jefaz', 'vfaz'] : [x]))];   // escolha salva antes da v0.25
  const ativas = Array.isArray(man) && man.length ? man : auto;
  const evid = (id) => { const d = det.find((x) => x.id === id); return !!d && !d.soNome; };
  return { auto, det, ativas, manual: Array.isArray(man) && man.length > 0, tem: (id) => ativas.includes(id), evid };
}

/* ---------- Acervo por competência (unidades com mais de uma competência) ---------- */
// v0.67: as classes de cada competência ficam em classificacao.js (CLASSES_COMP), usadas também pelo coletor
const GRUPOS_COMP = [
  // v0.30: localizadores de competência como "🔵1JECÍVEL" e "🔴 1JEFAZ" (número colado à sigla)
  { id: 'jec', nome: 'Juizado Especial Cível', cl: CLASSES_COMP.jec, loc: /(?:^|[^a-z])jec(?:ivel)?(?![a-z])|\bjec\s*-|juizado especial civel/ },
  { id: 'jefaz', nome: 'Juizado Especial da Fazenda Pública', cl: CLASSES_COMP.jefaz, loc: /(?:^|[^a-z])je ?faz(?![a-z])|\bjee\b|juizado especial da fazenda/ },
  { id: 'vfaz', nome: 'Fazenda Pública comum (Vara)', cl: CLASSES_COMP.vfaz, loc: /vara (da )?fazenda/ },
  { id: 'familia', nome: 'Família e Sucessões', cl: CLASSES_COMP.familia, loc: /^(\(\w\)\s*)?fam\b|\bfam\s*-|familia/ },
  { id: 'infancia', nome: 'Infância e Juventude', cl: CLASSES_COMP.infancia, loc: /infancia|\bij\b/ },
  { id: 'criminal', nome: 'Criminal', cl: CLASSES_COMP.criminal, loc: /\bcrim|\bcrime\b|penal/ },
  { id: 'precatoria', nome: 'Cartas precatórias', cl: CLASSES_COMP.precatoria, loc: null },
  { id: 'civel', nome: 'Cível (procedimento comum e outros)', cl: CLASSES_COMP.civel, loc: /\bcivel\b/ },
  // v0.68: só pelo filtro “Competência” do Relatório Geral ou pela capa (nenhuma classe ou localizador decide sozinho)
  { id: 'prev', nome: 'Previdenciário (competência federal delegada)', cl: /(?!)/, loc: null }
];
const GRUPO_CIVEL = GRUPOS_COMP.find((g) => g.id === 'civel');
function acervoPorCompetencia(c, M) {
  const por = new Map();
  for (const x of processosDetalhados(c)) { if (!x.p) continue; if (!por.has(x.p)) por.set(x.p, { p: x.p, classe: x.classe, prio: x.prio, locs: [], dias: x.dias }); por.get(x.p).locs.push(x.loc); }
  if (!por.size) return null;
  const mapa = new Map(), fonte = new Map();
  const CRG = c.relGeral && c.relGeral.competenciaRG && c.relGeral.competenciaRG.ok ? c.relGeral.competenciaRG : null, RGc = CRG ? CRG.porProcesso : null;
  const grupos = new Map(GRUPOS_COMP.map((g) => [g.id, { ...g, procs: [] }])); grupos.set('nd', { id: 'nd', nome: 'Não identificada', procs: [] });
  for (const x of por.values()) {
    const cl = norm(x.classe);
    // v0.68: 1º o filtro “Competência” do Relatório Geral; v0.67: 2º o campo “Competência” da capa (ambos dados do eproc)
    x.compRG = RGc && RGc[x.p] ? RGc[x.p] : '';
    const gRG = x.compRG ? grupoDaCompetenciaEproc(x.compRG) : null;
    if (gRG && grupos.has(gRG)) { grupos.get(gRG).procs.push(x); mapa.set(x.p, gRG); fonte.set(x.p, 'rg'); continue; }
    const e = evDe(x.p); x.compCapa = e && e.competencia && !/^compet[êe]ncia\s*:?$/i.test(e.competencia) ? e.competencia : '';
    const gCapa = x.compCapa ? grupoDaCompetenciaEproc(x.compCapa) : null;
    if (gCapa && grupos.has(gCapa)) { grupos.get(gCapa).procs.push(x); mapa.set(x.p, gCapa); fonte.set(x.p, 'capa'); continue; }
    // 1º a classe (exceto as genéricas, que valem para mais de uma competência); 2º o prefixo dos localizadores
    let g = GRUPOS_COMP.find((k) => k.id !== 'civel' && k.cl.test(cl));
    if (!g || g.id === 'vfaz') { const votos = new Map(); for (const l of x.locs) { const k = GRUPOS_COMP.find((k) => k.loc && k.loc.test(norm(l))); if (k) votos.set(k.id, (votos.get(k.id) || 0) + 1); }
      const v = [...votos.entries()].sort((a, b) => b[1] - a[1])[0]; if (v) g = GRUPOS_COMP.find((k) => k.id === v[0]); }
    if (!g && GRUPO_CIVEL.cl.test(cl)) g = GRUPO_CIVEL;
    // v0.30: classe genérica (cumprimento de sentença, execução de título extrajudicial etc.) + competência da Unidade:
    // numa Unidade de Juizado sem competência cível comum, vai para o Juizado (da Fazenda, se a classe for contra a Fazenda Pública)
    const CP = M.CP;
    if (CP && g && (g.id === 'civel' || g.id === 'vfaz') && !CP.tem(g.id)) {
      const alvo = /fazenda/.test(cl) && CP.tem('jefaz') ? 'jefaz' : CP.tem('jec') ? 'jec' : CP.tem('jefaz') ? 'jefaz' : null;
      if (alvo) { g = GRUPOS_COMP.find((k) => k.id === alvo); x.porClasseGenerica = true; }
    }
    grupos.get(g ? g.id : 'nd').procs.push(x); mapa.set(x.p, g ? g.id : 'nd'); fonte.set(x.p, g ? 'classe/localizador' : '');
  }
  const lista = [...grupos.values()].filter((g) => g.procs.length).map((g) => {
    const ds = g.procs.map((x) => x.dias).filter((d) => d != null);
    return { id: g.id, nome: g.nome, n: g.procs.length, gabinete: g.procs.filter((x) => x.locs.some(ehConclusao)).length, mediana: quantil(ds, 0.5), parados60: M.P60 && M.P60.rg ? g.procs.filter((x) => M.P60.set.has(x.p)).length : ds.filter((d) => d > 60).length,
      prioridade: g.procs.filter((x) => x.prio).length, procs: g.procs.map((x) => x.p) };
  }).sort((a, b) => b.n - a.n);
  // processos sem competência identificada: classe, localizadores e o que a capa trouxe, para conferência
  const naoIdent = grupos.get('nd').procs.map((x) => ({ p: x.p, classe: x.classe || '', locs: [...new Set(x.locs)], compCapa: x.compCapa, compRG: x.compRG, capaLida: !!evDe(x.p) }));
  return { total: por.size, lista, mapa, naoIdent, pelaCapa: [...fonte.values()].filter((v) => v === 'capa').length, peloRG: [...fonte.values()].filter((v) => v === 'rg').length, CRG, multi: lista.filter((g) => g.id !== 'nd' && g.id !== 'precatoria').length > 1 };
}
// Prioridade de tramitação lida na coluna Classe (o eproc a mostra junto do nome da classe)
function prioridadesLista(c, M) {
  const por = new Map(); for (const x of processosDetalhados(c)) if (x.p && !por.has(x.p)) por.set(x.p, x);
  const todos = [...por.values()], comP = todos.filter((x) => x.prio);
  if (!todos.length) return null;
  // várias prioridades podem vir coladas (ex.: "Doença GravePessoa com deficiência")
  const val = {}; for (const x of comP) for (const v of x.prio.split(/(?<=[a-zà-ÿ])(?=[A-ZÀ-Ý])/).map((t) => t.trim()).filter(Boolean)) val[v] = (val[v] || 0) + 1;
  const med = (arr) => quantil(arr.map((x) => x.dias).filter((d) => d != null), 0.5);
  return { total: todos.length, n: comP.length, valores: Object.entries(val).sort((a, b) => b[1] - a[1]), medianaCom: med(comP), medianaSem: med(todos.filter((x) => !x.prio)),
    // v0.57: com a consulta do Relatório Geral (“Sem movimentação nos últimos 60 dias”), vale o critério do eproc
    parados60: (M && M.P60 && M.P60.rg ? comP.filter((x) => M.P60.set.has(x.p)) : comP.filter((x) => x.dias != null && x.dias > 60)).map((x) => x.p), procs: comP.map((x) => x.p) };
}

/* ---------- Precatórios e RPV ---------- */
const RX_REQ_LOC = /\brpv\b|precatorio|pequeno valor|requisic\w* de pag|sequestro/;
const EST_REQ = [
  { id: 'expedir', nome: 'Expedir requisição', desc: 'elaborar, cadastrar e conferir RPV/precatório' },
  { id: 'intimar', nome: 'Intimação das partes', desc: 'ciência/manifestação sobre a requisição' },
  { id: 'pagamento', nome: 'Aguardando pagamento', desc: 'requisição enviada ao ente devedor' },
  { id: 'pago', nome: 'Pagamento e levantamento', desc: 'comprovação, alvará ou transferência' },
  { id: 'sequestro', nome: 'Sequestro / bloqueio', desc: 'requisição desatendida' },
  { id: 'outro', nome: 'Outros', desc: 'nome não indica a etapa' }
];
function estagioReq(n) {
  n = norm(n);
  if (/sequestr|bloquei/.test(n)) return 'sequestro';
  if (/\bpag[oa]s?\b|depositad|levant|alvar|transfer|saque|liberad|comprovante/.test(n)) return 'pago';
  if (/expedir|expedicao|elabor|cadastr|minut|preench|emitir|gerar|confeccion|requisitar|conferir/.test(n)) return 'expedir';
  if (/intim|manifest|vista|ciencia|impugn/.test(n)) return 'intimar';
  if (/aguard|\bag\b|pagamento|prazo|sobrest|\d+ dias/.test(n)) return 'pagamento';
  return 'outro';
}
const tipoReq = (n) => { n = norm(n); const r = /\brpv\b|pequeno valor/.test(n), p = /precatorio/.test(n); return r && !p ? 'rpv' : p && !r ? 'precatorio' : 'ambos'; };
const NOME_TIPO_REQ = { rpv: 'RPV', precatorio: 'Precatório', ambos: 'RPV e precatório (não distingue)' };
// Eventos: o texto exato varia; os padrões são tolerantes e os exemplos encontrados vão para o diagnóstico
const RX_EV_REQ = /requisic\w* de pequeno valor|\brpv\b|precatorio|requisic\w* de pagamento|requisicoes de pagamento|obrigacao de pequeno valor/;
const RX_EV_EXPED = /expedid|expedicao|emitid|transmitid|enviad|cadastrad|protocolad|remetid|encaminhad|requisitad|autuad/;
const RX_EV_PAGO = /\bpag[oa]s?\b|pagamento (efetuad|realizad|informad|comprovad|liberad)|comprovante de pagamento|depositad|deposito|liberad|levantad|disponibilizad/;
const RX_EV_CANC = /cancelad|cancelament|estornad|estorno|devolvid|sem efeito|rejeitad/;
function requisicoesPagamento(c, M, CP) {
  const qtd = new Map();
  if (M.L) for (const [n, q] of M.L.itens) qtd.set(n, q); else for (const x of M.D) qtd.set(x.loc, (qtd.get(x.loc) || 0) + 1);
  const porLoc = new Map(); for (const x of M.D) { if (!porLoc.has(x.loc)) porLoc.set(x.loc, []); porLoc.get(x.loc).push(x); }
  const locs = [...qtd.keys()].filter((n) => RX_REQ_LOC.test(norm(n)) && !/precatoria/.test(norm(n))).map((n) => {
    const ps = porLoc.get(n) || [], dl = ps.map((x) => x.diasLoc ?? x.diasU).filter((d) => d != null);
    return { nome: n, qtd: qtd.get(n) || 0, est: estagioReq(n), tipo: tipoReq(n), procs: ps, med: quantil(dl, 0.5), max: dl.length ? Math.max(...dl) : null };
  }).sort((a, b) => b.qtd - a.qtd);
  // Eventos dos processos lidos (amostra)
  const abertas = [], pagas = [], canceladas = [], sequestros = [], exemplos = new Set();
  for (const [p, e] of Object.entries(st.ev || {})) {
    let exp = null, tipo = null;
    for (const [dt, desc] of e.ev || []) {
      const n = norm(desc);
      if (/sequestr/.test(n)) sequestros.push({ p, data: dataHora(dt) });
      if (!RX_EV_REQ.test(n) || /^juntada de peticao/.test(n) && !RX_EV_PAGO.test(n)) continue;
      exemplos.add(limparEv(desc));
      const t = /precatorio/.test(n) ? 'precatorio' : 'rpv';
      if (RX_EV_CANC.test(n)) { if (exp) canceladas.push({ p, tipo }); exp = null; continue; }
      if (RX_EV_PAGO.test(n)) { if (exp) pagas.push({ p, tipo, dias: Math.round((dataHora(dt) - exp) / 864e5) }); exp = null; continue; }
      if (RX_EV_EXPED.test(n)) { exp = dataHora(dt); tipo = t; }
    }
    if (exp) abertas.push({ p, tipo, data: exp, dias: Math.round((HOJE - exp) / 864e5), loc: ((st.locsDoProc && st.locsDoProc.get(p)) || []).join('; ') });
  }
  abertas.sort((a, b) => b.dias - a.dias);
  const rpvPagas = pagas.filter((x) => x.tipo === 'rpv' && x.dias >= 0).map((x) => x.dias);
  // RPV em aguardo de pagamento acima de 60 dias no localizador
  const LIM_RPV = 60;
  const aguardoRpv = locs.filter((l) => l.est === 'pagamento' && l.tipo !== 'precatorio');
  const rpvAcima = aguardoRpv.flatMap((l) => l.procs.map((x) => ({ p: x.p, loc: l.nome, d: x.diasLocC ?? x.dias }))).filter((x) => x.d != null && x.d > LIM_RPV);   // v1.07: prazo da RPV (60 dias) em dias corridos
  const abertasRpvAcima = abertas.filter((x) => x.tipo === 'rpv' && x.dias > LIM_RPV);
  // Classes de cumprimento contra a Fazenda (coleta detalhada)
  const procs = new Map(); for (const x of processosDetalhados(c)) if (x.p) procs.set(x.p, x.classe);
  const classesFaz = [...procs.values()].filter((k) => /fazenda/i.test(k || '') && /cumprimento|execu/i.test(k || '')).length;
  // Automação
  const R = M.R, regras = R ? R.regras.filter((r) => /\brpv\b|precat[oó]rio|requisi[cç][aã]o de pag|pequeno valor/i.test(r.busca) && !/precatoria/.test(r.busca)) : [];
  const nomesAguardo = new Set(aguardoRpv.map((l) => chaveLoc(l.nome)));
  const saidaAguardo = R ? R.regras.filter((r) => r.origem.itens.some((i) => nomesAguardo.has(chaveLoc(i)))).map((r) => r.num) : [];
  // Telas de requisição (consulta automática por GET ou captura da tela aberta pelo usuário)
  const cap = st.cap && st.cap.requisicoes_pagamento;
  const col = c.requisicoes || null;
  const tela = cap && cap.linhas && cap.linhas.length ? { fonte: `tela aberta por você em ${new Date(cap.em).toLocaleString('pt-BR')}`, cab: cap.cab, linhas: cap.linhas, registros: cap.registros }
    : col && col.ok ? (() => { const t = col.telas.find((x) => x.tabela); return { fonte: `consulta automática (${t.texto})`, cab: t.cab, linhas: t.linhas, registros: t.registros }; })() : null;
  if (tela) {
    const agrega = (rx) => { const i = tela.cab.findIndex((h) => rx.test(norm(h))); if (i < 0) return null; const o = {}; for (const l of tela.linhas) { const v = String(l[i] || '').trim() || '(vazio)'; o[v] = (o[v] || 0) + 1; } return { coluna: tela.cab[i], valores: Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 15) }; };
    tela.porSituacao = agrega(/situac|status|fase|estado/);
    tela.porTipo = agrega(/tipo|natureza|especie|modalidade/);
  }
  // v0.23: filtro "RPV/Precatório: Com Saldo" do Relatório Geral (consulta feita pelo coletor)
  const g = c.relGeral && c.relGeral.rpvComSaldo;
  const rg = g ? { registros: g.registros, procs: [...new Set((g.linhas || []).map((l) => (l.join(' ').match(RX_CNJ) || [])[0]).filter(Boolean))], semTabela: g.registros == null } : null;
  // v0.25: separação Juizado Especial da Fazenda Pública × Fazenda Pública comum (vara)
  const AC = M.AC || acervoPorCompetencia(c, M);
  const compProc = (p) => { const k = AC && AC.mapa.get(p); return k === 'jefaz' || k === 'vfaz' ? k : ''; };
  for (const l of locs) {
    const n = norm(l.nome);
    if (/\bjefaz\b|\bje ?faz\b|\bjee\b|juizado/.test(n)) l.comp = 'jefaz';
    else if (/\bvara\b|\bvfp\b/.test(n)) l.comp = 'vfaz';
    else { const cs = new Set(l.procs.map((x) => compProc(x.p)).filter(Boolean)); l.comp = cs.size > 1 ? 'misto' : cs.size ? [...cs][0] : ''; }
  }
  const compLoc = new Map(locs.map((l) => [l.nome, l.comp]));
  for (const x of rpvAcima) x.comp = compProc(x.p) || (['jefaz', 'vfaz'].includes(compLoc.get(x.loc)) ? compLoc.get(x.loc) : '');
  for (const x of abertas) x.comp = compProc(x.p);
  const clsFaz = (id) => [...procs.entries()].filter(([p, k]) => /fazenda/i.test(k || '') && /cumprimento|execu/i.test(k || '') && compProc(p) === id).length;
  const porComp = Object.fromEntries(['jefaz', 'vfaz', ''].map((id) => {
    const ps = new Set(locs.flatMap((l) => l.procs.filter((x) => (compProc(x.p) || (['jefaz', 'vfaz'].includes(l.comp) ? l.comp : '')) === id).map((x) => x.p)));
    return [id, { procsReq: ps.size, rpvAcima: rpvAcima.filter((x) => x.comp === id), abertas: abertas.filter((x) => x.comp === id), abertasRpvAcima: abertasRpvAcima.filter((x) => x.comp === id), classesFaz: id ? clsFaz(id) : 0,
      acervo: id && AC ? ((AC.lista.find((g) => g.id === id) || {}).n || 0) : 0 }];
  }));
  const ativo = CP.tem('jefaz') || CP.tem('vfaz') || locs.length > 0 || abertas.length > 0 || !!tela || !!(rg && rg.registros);
  return { ativo, locs, abertas, pagas, canceladas, sequestros, exemplos: [...exemplos].slice(0, 20), rpvPagas: { n: rpvPagas.length, mediana: quantil(rpvPagas, 0.5), media: media(rpvPagas) },
    LIM_RPV, aguardoRpv, rpvAcima, abertasRpvAcima, classesFaz, rg, porComp, regras, saidaAguardo, tela, menu: col && col.menu ? col.menu : [], coletaMotivo: col && !col.ok ? col.motivo : '' };
}

const REF_RPV = {
  jefaz: 'Lei nº 12.153/2009, art. 13, I (pagamento em até 60 dias da entrega da requisição; desatendida, o § 1º prevê o sequestro do numerário)',
  vfaz: 'CPC, art. 535, § 3º, II (pagamento em 2 meses da entrega da requisição)',
  '': 'Lei nº 12.153/2009, art. 13, I, no Juizado Especial da Fazenda Pública (60 dias); CPC, art. 535, § 3º, II, na Fazenda Pública comum (2 meses)'
};
/* v0.26: modelo sugerido de localizadores e regras de RPV/precatório, por competência, com o prefixo já usado pela unidade */
function prefixoUnidade(c, M, id) {
  const rx = id === 'jefaz' ? /\bjefaz\b|\bje ?faz\b/ : /\bvara (da )?fazenda\b/;
  const nomes = [...new Set([...(c.listaLocalizadores || []), ...(M.L ? M.L.itens.map(([n]) => n) : [])])];
  const cont = new Map();
  for (const n of nomes) {
    if (!rx.test(norm(n)) || /\(g\)/i.test(n) || !/\s-\s/.test(n)) continue;   // só localizadores de etapa ("PREFIXO - providência")
    const pre = String(n).split(/\s+-\s+/)[0].replace(/[🟥⚠️🤖✉️📮]+/gu, '').trim();
    if (pre && pre.length <= 30 && rx.test(norm(pre))) cont.set(pre, (cont.get(pre) || 0) + 1);
  }
  const top = [...cont.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : (id === 'jefaz' ? 'JEFAZ' : 'VARA FAZENDA');
}
function modeloRequisicoes(c, M) {
  const ids = ['jefaz', 'vfaz'].filter((id) => M.CP.tem(id));
  return ids.map((id) => {
    const pre = prefixoUnidade(c, M, id), prazo = id === 'jefaz' ? '60 dias' : '2 meses';
    const crit = id === 'jefaz' ? 'critério Competência “Juizados Especiais da Fazenda Pública”' : 'critério Competência com as opções “Fazenda Pública – …” (as mesmas das regras da Vara)';
    return { id, pre, linhas: [
      [`${pre} - (C) Expedir RPV`, 'Expedir requisição', `ao trânsito/homologação dos cálculos, conforme a rotina da Unidade; ${crit}`],
      [`${pre} - (C) Expedir precatório`, 'Expedir requisição', crit],
      [`${pre} - Ag. pagamento RPV - ${prazo}`, 'Aguardando pagamento', `entrada pela juntada/expedição da requisição; saída “Por Tempo no Localizador” após ${id === 'jefaz' ? '60 dias' : '60 dias (aprox. 2 meses; conferir a contagem)'} → “${pre} - (C) Verificar pagamento RPV”`],
      [`${pre} - (C) Verificar pagamento RPV`, 'Aguardando pagamento', `conferir o comprovante; sem pagamento, conclusão ao magistrado (${id === 'jefaz' ? 'Lei nº 12.153/2009, art. 13, § 1º' : 'CPC, art. 535, § 3º, II'})`],
      [`${pre} - Ag. pagamento precatório`, 'Aguardando pagamento', 'conferência periódica conforme o calendário do art. 100, § 5º, da Constituição'],
      [`${pre} - (C) RPV paga - expedir alvará/transferência`, 'Pagamento e levantamento', 'entrada “Por Evento” de pagamento/juntada de comprovante (conferir o nome exato do evento no eproc)']
    ] };
  });
}

/* ---------- Pontos de controle das demais competências ---------- */
function controlesCompetencia(c, M, CP) {
  const qtd = new Map();
  if (M.L) for (const [n, q] of M.L.itens) qtd.set(n, q); else for (const x of M.D) qtd.set(x.loc, (qtd.get(x.loc) || 0) + 1);
  const porLoc = new Map(); for (const x of M.D) { if (!porLoc.has(x.loc)) porLoc.set(x.loc, []); porLoc.get(x.loc).push(x); }
  return CONTROLES.filter((k) => k.comp.includes('*') || k.comp.some((x) => CP.tem(x))).map((k) => {
    const locs = [...qtd.keys()].filter((n) => k.rx.test(norm(n))).map((n) => {
      const ps = porLoc.get(n) || [], dl = ps.map((x) => ({ p: x.p, d: x.diasLocC ?? x.dias })).filter((x) => x.d != null);   // v1.07: presos (CPP, art. 798) e ECA (art. 152, § 2º): dias corridos
      return { nome: n, qtd: qtd.get(n) || 0, med: quantil(dl.map((x) => x.d), 0.5), max: dl.length ? Math.max(...dl.map((x) => x.d)) : null, acima: k.limite ? dl.filter((x) => x.d > k.limite) : [] };
    }).sort((a, b) => b.qtd - a.qtd);
    return { ...k, locs, qtd: locs.reduce((a, l) => a + l.qtd, 0), acima: locs.flatMap((l) => l.acima.map((x) => ({ ...x, loc: l.nome }))) };
  });
}

/* ---------- Orientações próprias da competência (somadas às Orientações à Unidade) ---------- */
function orientacoesCompetencia(c, M) {
  const itens = [], add = (prio, tema, fato, sugestao, extra = {}) => itens.push({ prio, tema, fato, sugestao, ...extra });
  const RQ = M.RQ, CP = M.CP;
  const fz = ['jefaz', 'vfaz'].filter((id) => CP.tem(id));
  const refRpv = fz.length === 1 ? REF_RPV[fz[0]] : REF_RPV[''];
  if (RQ && RQ.ativo) {
    const temReq = RQ.classesFaz || RQ.abertas.length || (RQ.rg && RQ.rg.registros);
    if (!RQ.locs.length && (fz.length || RQ.abertas.length)) add(temReq ? 'media' : 'baixa', 'Precatórios e RPV sem localizador próprio',
      `A unidade tem competência de ${fz.length ? juntar(fz.map((id) => COMP[id].nome)) : 'Fazenda Pública'}${RQ.classesFaz ? ` (${fmtN(RQ.classesFaz)} cumprimento(s) de sentença contra a Fazenda entre os processos lidos)` : ''}${RQ.abertas.length ? `; há ${fmtN(RQ.abertas.length)} requisição(ões) expedida(s) sem pagamento nos eventos lidos` : ''}${RQ.rg && RQ.rg.registros ? `; o Relatório Geral (filtro “RPV/Precatório: Com Saldo”) mostra ${fmtN(RQ.rg.registros)} processo(s)` : ''}, mas nenhum localizador indica precatório ou RPV.` +
      (temReq ? '' : ' Não foram encontrados cumprimentos de sentença contra a Fazenda, requisições nos eventos lidos nem processos com saldo de RPV/precatório: a orientação é preventiva.'),
      (() => { const MOD = modeloRequisicoes(c, M);
        return 'Criar localizadores por etapa, separando RPV de precatório' + (MOD.length > 1 ? ' e separando também por competência, com o prefixo que a Unidade já usa' : '') + ': ' +
          MOD.map((m) => `${COMP[m.id].nome}: ${m.linhas.map((l) => `“${l[0]}”`).join(', ')}`).join('; ') +
          '. Regras: decurso “Por Tempo no Localizador” no aguardo de pagamento da RPV (' + MOD.map((m) => `${m.id === 'jefaz' ? '60 dias, Lei nº 12.153/2009, art. 13, I' : '2 meses, CPC, art. 535, § 3º, II'}`).join('; ') + ') levando a “Verificar pagamento RPV”, e regra pelo evento de pagamento levando a “RPV paga – expedir alvará/transferência”, sempre com o critério “Competência” para não misturar os processos. Modelo completo no card “Precatórios e RPV”.'; })());
    const mistos = RQ.locs.filter((l) => l.comp === 'misto' && l.qtd);
    if (mistos.length) add('baixa', 'Localizador de RPV/precatório comum ao Juizado e à Vara da Fazenda',
      `${mistos.map((l) => `${nomeLoc(l.nome)} (${fmtN(l.qtd)})`).join('; ')}: reúne processos do Juizado Especial da Fazenda Pública e da Fazenda Pública comum.`,
      'Separar por competência (ou usar o critério “Competência” nas regras e pesquisas), porque o prazo e as providências da RPV têm fundamentos diferentes: Lei nº 12.153/2009, art. 13, no Juizado; CPC, art. 535, § 3º, II, na Vara.');
    const ambos = RQ.locs.filter((l) => l.tipo === 'ambos' && l.qtd);
    if (ambos.length) add('baixa', 'Localizador que mistura RPV e precatório',
      `${ambos.map((l) => `${nomeLoc(l.nome)} (${fmtN(l.qtd)})`).join('; ')}: o nome não distingue requisição de pequeno valor de precatório.`,
      `Separar RPV e precatório em localizadores distintos, porque os prazos são diferentes: RPV paga em até 60 dias/2 meses da entrega da requisição (${refRpv}); precatório segue o calendário do art. 100, § 5º, da Constituição (apresentado até 2 de abril, pago até o fim do exercício seguinte).`);
    for (const id of ['jefaz', 'vfaz', '']) {
      const xs = RQ.porComp[id].rpvAcima; if (!xs.length) continue;
      add('alta', `RPV aguardando pagamento há mais de 60 dias${id ? ' – ' + COMP[id].nome : ''}`,
        `${fmtN(xs.length)} processo(s)${id ? ` do ${COMP[id].nome}` : ' (competência não identificada)'} estão há mais de ${RQ.LIM_RPV} dias em localizador de aguardo de pagamento de RPV (tempo no localizador; mais antigo: ${fmtN(Math.max(...xs.map((x) => x.d)))} dias).`,
        'verificar, em cada processo indicado, a data de entrega da requisição e se houve pagamento; não havendo pagamento no prazo, fazer conclusão ao magistrado para as providências cabíveis.',
        { lista: xs.map((x) => x.p), fund: `Referência: ${REF_RPV[id]}. A contagem do painel é em dias corridos no localizador; a forma de contagem do prazo deve ser conferida.` });
    }
    if (RQ.abertasRpvAcima.length) add('alta', 'RPV expedida sem registro de pagamento nos eventos',
      `Entre os processos com eventos lidos, ${fmtN(RQ.abertasRpvAcima.length)} têm evento de expedição/envio de RPV há mais de ${RQ.LIM_RPV} dias sem evento posterior de pagamento ou cancelamento (mais antigo: ${fmtN(RQ.abertasRpvAcima[0].dias)} dias).`,
      'Conferir se o pagamento ocorreu e não foi registrado (juntar comprovante e dar andamento) ou se a requisição foi desatendida (conclusão ao magistrado). Padronizar o lançamento do evento de pagamento, para que o controle pelo eproc seja confiável.',
      { lista: RQ.abertasRpvAcima.map((x) => x.p) });
    const est = (id) => RQ.locs.filter((l) => l.est === id && l.qtd);
    const dlEst = (id) => est(id).flatMap((l) => l.procs.map((x) => x.diasLoc ?? x.diasU)).filter((d) => d != null);
    const exp = dlEst('expedir');
    if (exp.length && quantil(exp, 0.5) > 30) add('media', 'Requisições a expedir paradas',
      `${fmtN(est('expedir').reduce((a, l) => a + l.qtd, 0))} processo(s) em localizador de expedição de requisição; mediana de ${fmtN(quantil(exp, 0.5))} dias no localizador (mais antigo ${fmtN(Math.max(...exp))} dias).`,
      'Priorizar a expedição: o prazo de pagamento só começa com a entrega da requisição ao ente devedor. Não há prazo legal específico para a expedição conhecido pelo painel; os 30 dias são referência interna de acompanhamento.',
      { lista: est('expedir').flatMap((l) => l.procs.map((x) => x.p)) });
    const pg = dlEst('pago');
    if (pg.length && quantil(pg, 0.5) > 30) add('media', 'Pagamentos de requisição aguardando levantamento',
      `${fmtN(est('pago').reduce((a, l) => a + l.qtd, 0))} processo(s) em localizador de RPV/precatório pago ou levantamento; mediana de ${fmtN(quantil(pg, 0.5))} dias.`,
      'Com o pagamento comprovado, expedir alvará ou transferência e intimar a parte; depois, extinguir a execução e arquivar. Uma regra pelo evento de pagamento evita a espera.',
      { lista: est('pago').flatMap((l) => l.procs.map((x) => x.p)) });
    if (RQ.aguardoRpv.length && M.R && !RQ.saidaAguardo.length) add('media', 'Aguardo de pagamento de RPV sem regra de saída',
      `${RQ.aguardoRpv.map((l) => nomeLoc(l.nome)).join('; ')} não é origem de nenhuma regra ativa.`,
      'Criar regra de decurso de prazo (60 dias) com origem nesse localizador, levando a “(C) Verificar pagamento RPV”, e regra pelo evento de pagamento, levando a “(C) RPV paga – expedir alvará/transferência”.');
    const prec = RQ.locs.filter((l) => l.est === 'pagamento' && l.tipo === 'precatorio' && l.qtd);
    if (prec.length) add('baixa', 'Precatórios aguardando pagamento',
      `${fmtN(prec.reduce((a, l) => a + l.qtd, 0))} processo(s) aguardando pagamento de precatório (${prec.map((l) => nomeLoc(l.nome)).join('; ')}). Desde esta versão, o painel conta esses localizadores em “Suspensos / sobrestados” (aguardam o ente devedor), e não como gargalo da Secretaria.`,
      'Manter conferência periódica (ao menos anual, conforme o calendário do art. 100, § 5º, da Constituição) da situação dos precatórios e do registro do pagamento no eproc.');
  }
  const PR = M.PR;
  if (PR && PR.n) {
    const semLocPrio = !((M.CT || []).find((k) => k.id === 'prioridade') || { locs: [] }).locs.length;
    if (PR.parados60.length) add('media', 'Processos com prioridade legal sem movimentação há mais de 60 dias',
      `${fmtN(PR.parados60.length)} dos ${fmtN(PR.n)} processo(s) com prioridade indicada na coluna Classe (${PR.valores.slice(0, 4).map(([v, q]) => `${v} ${q}`).join('; ')}) estão sem evento há mais de 60 dias.`,
      'Verificar a providência pendente em cada um e dar-lhes andamento prioritário (CPC, art. 1.048).', { lista: PR.parados60 });
    if (semLocPrio) add('baixa', 'Prioridade legal sem filtro ou marcador próprio',
      `${fmtN(PR.n)} processo(s) têm prioridade indicada na coluna Classe (${PR.valores.slice(0, 4).map(([v, q]) => `${v} ${q}`).join('; ')}); mediana de ${PR.medianaCom != null ? fmtN(PR.medianaCom) : '—'} dia(s) sem movimentação, contra ${PR.medianaSem != null ? fmtN(PR.medianaSem) : '—'} dos demais. Nenhum localizador ou marcador de prioridade foi encontrado.`,
      'Para garantir a tramitação prioritária (CPC, art. 1.048), usar a pesquisa por prioridade (coluna “Prioridade de Atendimento” da Lista de Processos) na rotina da Unidade, ou um marcador próprio.', { lista: PR.procs });
  }
  for (const k of M.CT || []) {
    if (k.acima.length) add(k.id === 'acolhimento' ? 'media' : 'alta', `${k.nome}: acima de ${k.limite} dias no localizador`,
      `${fmtN(k.acima.length)} processo(s) há mais de ${k.limite} dias em ${juntar([...new Set(k.acima.map((x) => nomeLoc(x.loc)))].slice(0, 4))} (referência: ${k.ref}).`, k.sugestao, { lista: k.acima.map((x) => x.p), fund: `Referência: ${k.ref}. O tempo no localizador é aproximação; a data do fato deve ser conferida em cada processo.` });
    else if (!k.locs.length && k.semLoc && M.CP.tem(k.comp[0]) && M.CP.evid(k.comp[0])) add('media', `${k.nome}: sem localizador de controle`, `Competência ${k.comp.map((x) => (COMP[x] || {}).nome).filter(Boolean).join('/')}: nenhum localizador com esse tema.`, k.semLoc, { fund: `Referência: ${k.ref}.` });
  }
  return itens;
}

/* ---------- Desenho ---------- */
function renderCompetencia(M) {
  const CP = M.CP, card = $('#cardComp'), c = st.coleta;
  card.hidden = false;
  const det = new Map(CP.det.map((x) => [x.id, x]));
  $('#notaComp').textContent = (CP.manual ? 'Competências escolhidas por você (ficam salvas para esta unidade). ' : 'Competências detectadas automaticamente; marque ou desmarque para ajustar. ') +
    'Os pontos de controle, as orientações e as referências normativas abaixo seguem as competências marcadas.';
  $('#compSel').innerHTML = COMPETENCIAS.map((x) => `<label class="sw"><input type="checkbox" class="comp-sel" value="${x.id}" ${CP.tem(x.id) ? 'checked' : ''}> ${esc(x.nome)}${det.has(x.id) ? ` <span class="nota">(${esc(det.get(x.id).por.join(', '))})</span>` : ''}</label>`).join('') +
    (CP.manual ? ' <button type="button" class="btn btn-s btn-sec" id="compAuto">voltar à detecção automática</button>' : '');
  const ids = ['geral', ...CP.ativas];
  $('#compNormas').innerHTML = `<thead><tr><th>Competência</th><th>Referência (texto legal)</th><th>Uso no painel</th></tr></thead><tbody>${ids.flatMap((id) => (NORMAS[id] || []).map(([r, t]) =>
    `<tr><td>${esc(id === 'geral' ? 'Todas' : COMP[id].nome)}</td><td><b>${esc(r)}</b></td><td>${esc(t)}</td></tr>`)).join('')}</tbody>`;
  const tj = (st.normasTJPR || {});
  $('#compTJPR').innerHTML = ['geral', ...CP.ativas].map((id) => `<label class="tj"><span>${esc(id === 'geral' ? 'Todas as competências' : COMP[id].nome)}</span><textarea class="tj-txt" data-comp="${id}" rows="2" placeholder="Ex.: dispositivo do Código de Normas do Foro Judicial, instrução normativa ou provimento do TJPR/CGJ aplicável (indique número e artigo)">${esc(tj[id] || '')}</textarea></label>`).join('');
  // Acervo por competência e prioridades
  const AC = M.AC, PR = M.PR, soNome = CP.det.filter((x) => x.soNome && CP.tem(x.id));
  if (AC && AC.multi) AC.lista.forEach((g, i) => { st.listas['acv' + i] = g.procs; });
  $('#compAcervo').innerHTML = (soNome.length ? `<p class="nota">${esc(soNome.map((x) => x.nome).join('; '))}: competência indicada só pelo nome da unidade; nenhum processo, localizador ou opção do eproc dessa competência foi encontrado nesta coleta (os processos podem tramitar em outro sistema). Os controles dessa competência não geram orientação enquanto não houver dados.</p>` : '') +
    (AC && AC.multi ? `<h3 class="sub">Acervo por competência</h3><div class="sx"><table><thead><tr><th>Competência</th><th class="r">Processos</th><th class="r">%</th><th class="r">No gabinete</th><th class="r">Mediana sem movimentação</th><th class="r">Sem evento &gt; 60 dias</th><th class="r">Com prioridade</th><th></th></tr></thead><tbody>${
      AC.lista.map((g, i) => `<tr><td><b>${esc(g.nome)}</b></td><td class="r">${fmtN(g.n)}</td><td class="r">${pct(g.n, AC.total)}</td><td class="r">${fmtN(g.gabinete)}</td><td class="r">${g.mediana != null ? fmtN(g.mediana) + ' d' : '—'}</td><td class="r">${fmtN(g.parados60)}</td><td class="r">${fmtN(g.prioridade)}</td><td><button type="button" class="btn btn-s btn-sec" data-copiar="acv${i}">copiar números</button></td></tr>`).join('')}</tbody></table></div>
      <p class="nota">Competência pelo filtro “Competência” do Relatório Geral (${fmtN(AC.peloRG || 0)} processo(s))${AC.CRG ? '' : ' — consulta não disponível nesta coleta'}; depois, pelo campo “Competência” da capa do processo (${fmtN(AC.pelaCapa || 0)}); nos demais, estimada pela classe e, quando a classe não basta, pelo prefixo dos localizadores (JEC, JEFAZ, Vara Fazenda, FAM…). Processos distintos da coleta detalhada (${fmtN(AC.total)}).</p>` +
      (AC.naoIdent && AC.naoIdent.length ? (() => { st.listas.acvND = AC.naoIdent.map((x) => x.p);
        return `<h3 class="sub">Competência não identificada (${fmtN(AC.naoIdent.length)})</h3><p class="nota">A classe não indica a competência, nenhum localizador a indica e a capa ${AC.naoIdent.some((x) => x.capaLida) ? 'lida não trouxe uma competência reconhecida' : 'ainda não foi lida (a próxima coleta lê a capa destes processos)'}. Confira no eproc; nada foi presumido.</p><div class="sx"><table><thead><tr><th>Processo</th><th>Classe</th><th>Localizadores</th><th>Competência na capa</th></tr></thead><tbody>${
          AC.naoIdent.map((x) => `<tr><td>${esc(x.p)}</td><td>${esc(x.classe || '—')}</td><td>${esc(x.locs.map(nomeLoc).join('; '))}</td><td>${x.compCapa ? esc(x.compCapa) : x.capaLida ? 'capa lida, campo não encontrado' : 'capa não lida'}${AC.CRG ? ' · Relatório Geral: em nenhuma das pesquisas por competência' : ''}</td></tr>`).join('')}</tbody></table></div><button type="button" class="btn btn-s btn-sec" data-copiar="acvND">copiar números</button>`; })() : '')
      : '') +
    (PR && PR.n ? `<p class="nota"><b>Prioridade de tramitação</b> (indicada pelo eproc junto da classe): ${fmtN(PR.n)} de ${fmtN(PR.total)} processo(s) — ${esc(PR.valores.slice(0, 6).map(([v, q]) => `${v} ${q}`).join('; '))}. Mediana sem movimentação: ${PR.medianaCom != null ? fmtN(PR.medianaCom) : '—'} d com prioridade × ${PR.medianaSem != null ? fmtN(PR.medianaSem) : '—'} d sem prioridade.</p>` : '');
  // Pontos de controle
  const CT = M.CT || [];
  $('#compCtl').innerHTML = CT.length ? `<h3 class="sub">Pontos de controle da competência</h3><div class="sx"><table><thead><tr><th>Controle</th><th>Referência</th><th>Localizadores encontrados</th><th class="r">Processos</th><th class="r">Acima do limite</th><th></th></tr></thead><tbody>${CT.map((k, i) => {
    st.listas['ctl' + i] = k.acima.map((x) => x.p);
    return `<tr><td><b>${esc(k.nome)}</b>${k.limite ? `<br><span class="nota">limite: ${k.limite} dias no localizador</span>` : ''}</td><td>${esc(k.ref)}</td><td>${k.locs.length ? esc(k.locs.map((l) => `${nomeLoc(l.nome)} (${fmtN(l.qtd)}${l.med != null ? `, mediana ${fmtN(l.med)} d` : ''})`).join('; ')) : '<span class="nota">nenhum localizador</span>'}${k.id === 'prioridade' && M.PR && M.PR.n ? `<br><span class="nota">indicada pelo eproc na coluna Classe: ${fmtN(M.PR.n)} processo(s)</span>` : ''}</td><td class="r">${fmtN(k.id === 'prioridade' && M.PR ? Math.max(k.qtd, M.PR.n) : k.qtd)}</td><td class="r">${k.limite ? (k.acima.length ? `<b class="tx-crit">${fmtN(k.acima.length)}</b>` : '0') : '—'}</td><td>${k.acima.length ? `<button type="button" class="btn btn-s btn-sec" data-copiar="ctl${i}">copiar números</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="nota">O tempo é contado desde a inclusão no localizador (dias corridos), não desde a prisão, o acolhimento ou a internação: serve para apontar processos a conferir.</p>` : '';
}

function renderRequisicoes(M) {
  const RQ = M.RQ, card = $('#cardReq');
  if (!RQ || !RQ.ativo) { card.hidden = true; return; }
  card.hidden = false;
  const fz = ['jefaz', 'vfaz'].filter((id) => M.CP.tem(id));
  $('#notaReq').textContent = `Precatórios e requisições de pequeno valor (RPV). Fontes: localizadores (tempo desde a inclusão), eventos dos processos lidos (amostra de ${fmtN(Object.keys(st.ev || {}).length)}) e, quando houver, a tela de requisições do eproc. ` +
    `Referência de prazo da RPV: ${fz.length === 1 ? REF_RPV[fz[0]] : REF_RPV['']}.` +
    (RQ.regras.length ? ` ${fmtN(RQ.regras.length)} regra(s) ativa(s) tratam de RPV/precatório (regras ${RQ.regras.slice(0, 12).map((r) => r.num).join(', ')}).` : M.R ? ' Nenhuma regra ativa trata de RPV/precatório.' : '');
  const tiles = EST_REQ.map((e) => ({ ...e, ls: RQ.locs.filter((l) => l.est === e.id) })).filter((e) => e.ls.length).map((e) => {
    const q = e.ls.reduce((a, l) => a + l.qtd, 0), dl = e.ls.flatMap((l) => l.procs.map((p) => p.diasLoc ?? p.diasU)).filter((d) => d != null);
    return `<div class="lg-et"><div class="l">${esc(e.nome)}</div><div class="v">${fmtN(q)}</div><div class="s">${esc(e.desc)}</div>${dl.length ? `<div class="s">mediana ${fmtN(quantil(dl, 0.5))} dias · mais antigo ${fmtN(Math.max(...dl))} dias</div>` : ''}</div>`; });
  tiles.push(`<div class="lg-et ${RQ.abertasRpvAcima.length ? 'lg-urg' : ''}"><div class="l">Expedidas sem pagamento (eventos)</div><div class="v">${fmtN(RQ.abertas.length)}</div><div class="s">${fmtN(RQ.abertasRpvAcima.length)} RPV há mais de ${RQ.LIM_RPV} dias</div></div>`);
  if (RQ.rg) tiles.push(`<div class="lg-et"><div class="l">Relatório Geral: RPV/precatório com saldo</div><div class="v">${RQ.rg.registros != null ? fmtN(RQ.rg.registros) : '—'}</div><div class="s">${RQ.rg.registros != null ? 'processos no filtro “RPV/Precatório: Com Saldo”' : 'a consulta não trouxe resultado'}</div></div>`);
  if (RQ.rpvPagas.n) tiles.push(`<div class="lg-et"><div class="l">RPV: expedição → pagamento</div><div class="v">${fmtN(RQ.rpvPagas.mediana)} d</div><div class="s">mediana · ${fmtN(RQ.rpvPagas.n)} pagas nos eventos lidos · média ${fmtN(RQ.rpvPagas.media)} d</div></div>`);
  $('#reqEtapas').innerHTML = tiles.join('');
  // Juizado Especial da Fazenda Pública × Fazenda Pública comum
  const cols = ['jefaz', 'vfaz'].filter((id) => M.CP.tem(id) || RQ.porComp[id].procsReq || RQ.porComp[id].abertas.length);
  if (RQ.porComp[''].procsReq || RQ.porComp[''].abertas.length || RQ.porComp[''].rpvAcima.length) cols.push('');
  const nomeC = (id) => id ? COMP[id].nome : 'Competência não identificada';
  const linha = (rot, f) => `<tr><td>${esc(rot)}</td>${cols.map((id) => `<td class="r">${f(RQ.porComp[id], id)}</td>`).join('')}</tr>`;
  const MOD = !RQ.locs.length ? modeloRequisicoes(st.coleta, M) : [];
  $('#reqModelo').innerHTML = MOD.length ? `<h3 class="sub">Modelo sugerido de localizadores e regras (sugestão, a validar com a Unidade)</h3><div class="sx"><table><thead><tr><th>Competência</th><th>Localizador sugerido</th><th>Etapa</th><th>Regra / observação</th></tr></thead><tbody>${
    MOD.flatMap((m) => m.linhas.map((l, i) => `<tr>${i === 0 ? `<td rowspan="${m.linhas.length}"><b>${esc(COMP[m.id].nome)}</b><br><span class="nota0">prefixo usado pela Unidade: ${esc(m.pre)}</span></td>` : ''}<td class="mono" style="white-space:normal">${esc(l[0])}</td><td>${esc(l[1])}</td><td>${esc(l[2])}</td></tr>`)).join('')}</tbody></table></div>
    <p class="nota">Nenhum localizador de RPV/precatório foi encontrado. Os nomes seguem o prefixo que a Unidade já usa em cada competência; ajuste-os ao padrão local. As regras são do tipo “Por Tempo no Localizador” e “Por Evento”, disponíveis em Automatizar Tramitação Processual.</p>` : '';
  $('#reqComp').innerHTML = cols.length ? `<h3 class="sub">Por competência</h3><div class="sx"><table><thead><tr><th></th>${cols.map((id) => `<th class="r">${esc(nomeC(id))}</th>`).join('')}</tr></thead><tbody>
    ${linha('Processos no acervo (coleta detalhada)', (x, id) => id ? fmtN(x.acervo) : '—')}
    ${linha('Cumprimentos de sentença contra a Fazenda (classe)', (x, id) => id ? fmtN(x.classesFaz) : '—')}
    ${linha('Processos em localizador de RPV/precatório', (x) => fmtN(x.procsReq))}
    ${linha('RPV aguardando pagamento há mais de 60 dias (localizador)', (x) => x.rpvAcima.length ? `<b class="tx-crit">${fmtN(x.rpvAcima.length)}</b>` : '0')}
    ${linha('Expedidas sem pagamento nos eventos', (x) => fmtN(x.abertas.length))}
    ${linha('… RPV há mais de 60 dias', (x) => x.abertasRpvAcima.length ? `<b class="tx-crit">${fmtN(x.abertasRpvAcima.length)}</b>` : '0')}
    <tr><td>Referência do prazo da RPV</td>${cols.map((id) => `<td class="nota0">${esc(id === 'jefaz' ? 'Lei nº 12.153/2009, art. 13, I e § 1º (60 dias)' : id === 'vfaz' ? 'CPC, art. 535, § 3º, II (2 meses)' : '—')}</td>`).join('')}</tr></tbody></table></div>
    <p class="nota">Competência de cada processo pela classe (ex.: “Procedimento do Juizado Especial da Fazenda Pública”) e, quando a classe não basta, pelo prefixo dos localizadores (JEFAZ, Vara Fazenda). Localizadores de RPV com nome de uma só competência são atribuídos a ela.</p>` : '';
  $('#reqLocs').innerHTML = `<thead><tr><th>Localizador</th><th>Tipo</th><th>Competência</th><th>Etapa</th><th class="r">Processos</th><th class="r">Mediana</th><th class="r">Mais antigo</th></tr></thead><tbody>${
    RQ.locs.map((l) => `<tr><td>${esc(nomeLoc(l.nome))}</td><td>${esc(NOME_TIPO_REQ[l.tipo])}</td><td>${esc(l.comp === 'jefaz' ? 'JEFAZ' : l.comp === 'vfaz' ? 'Vara' : l.comp === 'misto' ? 'JEFAZ e Vara' : '—')}</td><td>${esc(EST_REQ.find((e) => e.id === l.est).nome)}</td><td class="r">${fmtN(l.qtd)}</td>
      <td class="r">${l.med != null ? `<span class="pill sev-${sevDias(l.med)}">${fmtN(l.med)} d</span>` : '—'}</td><td class="r">${l.max != null ? fmtN(l.max) + ' d' : '—'}</td></tr>`).join('') ||
    '<tr><td colspan="7" class="vazio">Nenhum localizador de RPV/precatório.</td></tr>'}</tbody>`;
  st.listas.reqAbertas = RQ.abertas.map((x) => x.p);
  $('#reqAbertas').innerHTML = `<thead><tr><th>Expedida sem pagamento (eventos)</th><th>Tipo</th><th>Localizador atual</th><th class="r">Dias</th></tr></thead><tbody>${
    RQ.abertas.slice(0, 15).map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${x.tipo === 'precatorio' ? 'Precatório' : 'RPV'}</td><td>${esc(corta(x.loc, 60))}</td><td class="r"><b class="${x.tipo === 'rpv' && x.dias > RQ.LIM_RPV ? 'tx-crit' : ''}">${fmtN(x.dias)}</b></td></tr>`).join('') ||
    '<tr><td colspan="4" class="vazio">Nenhuma requisição em aberto nos eventos lidos (ou os eventos ainda não foram lidos).</td></tr>'}</tbody>` +
    (RQ.abertas.length ? `<caption><button type="button" class="btn btn-s btn-sec" data-copiar="reqAbertas">copiar os ${fmtN(RQ.abertas.length)} números</button></caption>` : '');
  const T = RQ.tela;
  $('#reqTela').innerHTML = T ? `<h3 class="sub">Tela de requisições do eproc</h3><p class="nota">Fonte: ${esc(T.fonte)} · ${fmtN(T.linhas.length)} linha(s)${T.registros ? ` de ${fmtN(T.registros)} registro(s)` : ''}.</p>` +
      [T.porSituacao, T.porTipo].filter(Boolean).map((g) => `<div class="sx"><table><thead><tr><th>${esc(g.coluna)}</th><th class="r">Linhas</th></tr></thead><tbody>${g.valores.map(([v, q]) => `<tr><td>${esc(v)}</td><td class="r">${fmtN(q)}</td></tr>`).join('')}</tbody></table></div>`).join('')
    : `<p class="nota">${RQ.menu.length ? `Telas de requisição no menu: ${esc(RQ.menu.map((x) => x.texto).join('; '))}. ${esc(RQ.coletaMotivo || '')}. Abra a tela de consulta das requisições no eproc, faça a pesquisa e volte ao painel: a extensão só lê a tabela que estiver na tela.`
      : 'Nenhuma tela de requisição de pagamento no menu deste perfil.'}</p>`;
}

/* ---------- Eventos da página ---------- */
document.addEventListener('change', async (e) => {
  if (e.target.matches('.comp-sel')) {
    const ids = [...document.querySelectorAll('.comp-sel:checked')].map((x) => x.value);
    const { config = {} } = await chrome.storage.local.get('config');
    config.competencias = Object.assign({}, config.competencias, { [st.coleta.unidade]: ids });
    await chrome.storage.local.set({ config });
    render();
  }
  if (e.target.matches('.tj-txt')) {
    const { config = {} } = await chrome.storage.local.get('config');
    config.normasTJPR = Object.assign({}, config.normasTJPR, { [e.target.dataset.comp]: e.target.value.trim() });
    await chrome.storage.local.set({ config });
    st.normasTJPR = config.normasTJPR;
  }
});
document.addEventListener('click', async (e) => {
  if (!e.target.closest('#compAuto')) return;
  const { config = {} } = await chrome.storage.local.get('config');
  if (config.competencias) delete config.competencias[st.coleta.unidade];
  await chrome.storage.local.set({ config });
  render();
});

/* ---------- v0.32: distribuição mensal de ações por competência principal ---------- */
// Fonte 1: Relatório Geral (data de autuação × campo Competência, todas as situações, inclusive baixados).
// Fonte 2 (se a 1 falhar): processos ativos da coleta detalhada (data de autuação + competência estimada) — exclui os já baixados.
// v0.83: quais situações entraram na pesquisa pela tela (a tela pode recusar todas as situações juntas; ver content.js)
function textoSituacoesDS(DS, html) {
  const b = (t) => html ? `<b>${t}</b>` : t, B = DS.baixadosConf;
  if (DS.situacoes === 'todas') return `em ${b('todas as situações, inclusive os baixados')}`;
  const base = DS.situacoes === 'naoBaixadas' ? `nas ${b('situações não baixadas')}` : b('sem situação marcada');
  const recusa = ' (a tela recusou a pesquisa com todas as situações juntas)';
  // v0.84: conferência dos baixados feita situação por situação (ver content.js, baixadosNaDistribuicao)
  if (B && B.somados) return `${base}${recusa}, ${b('somados os baixados')} de cada mês, pesquisados situação de baixa por situação`;
  if (B && B.baixadosPeriodo === 0) return `${base}${recusa}; ${b('nenhum processo baixado')} com autuação no período (conferido em cada situação de baixa), então os números incluem todos os processos`;
  if (B && /já incluía/.test(B.conclusao || '')) return `${base}${recusa}, ${b('inclusive os baixados')} (conferido: o total sem situação é a soma das não baixadas com as de baixa)`;
  return DS.situacoes === 'naoBaixadas' ? `${base}${recusa}; ${b('os baixados ficaram de fora')}${B && B.conclusao ? ` (${B.conclusao})` : ''}`
    : `${base}${recusa}; ${b('não foi possível conferir se os baixados entraram')}${B && B.conclusao ? ` (${B.conclusao})` : ''}`;
}
const mesIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
function distribuicaoPorCompetencia(c, M) {
  const hoje = new Date(), meses = [];
  for (let k = 11; k >= 0; k--) meses.push(mesIso(new Date(hoje.getFullYear(), hoje.getMonth() - k, 1)));
  const D = c.distribuicao;
  let out;
  const FC = c.filtroCompetencia || null;   // v0.76: só as competências escolhidas
  if (D && D.ok && D.meses && D.meses.length) {
    let grupos = (D.grupos || []).map((g) => g.nome);
    const semDado = FC ? FC.grupos.filter((g) => !grupos.includes(g)) : [];
    if (FC) grupos = grupos.filter((g) => FC.grupos.includes(g));
    const linhas = D.meses.map((m) => {
      const pg = {}; for (const g of grupos) pg[g] = m.total === 0 ? 0 : m.porGrupo && m.porGrupo[g] != null ? m.porGrupo[g] : null;
      const soma = grupos.reduce((s, g) => s + (pg[g] || 0), 0);
      // com filtro, o total do mês é a soma das competências escolhidas
      const total = FC ? (m.total === 0 ? 0 : grupos.some((g) => pg[g] == null) ? null : soma) : m.total;
      return { mes: m.mes, total, porGrupo: pg, outras: !FC && m.total != null && m.total > soma ? m.total - soma : 0, falhou: m.total == null || grupos.some((g) => m.total && pg[g] == null) };
    });
    out = { fonte: 'rg', grupos, linhas, em: D.em, doCache: !!D.doCache, pelaTela: !!D.pelaTela, situacoes: D.situacoesUsadas || 'todas', baixadosConf: D.baixadosNaDistribuicao || null, filtro: FC ? FC.grupos : null, semDado };
  } else {
    const T = M.T; if (!T || !T.ativos || !T.ativos.length) return D ? { fonte: 'nenhuma', motivo: D.motivo || 'sem dados' } : null;
    const mapa = M.AC ? M.AC.mapa : new Map(), nome = (id) => (GRUPOS_COMP.find((g) => g.id === id) || { nome: id === 'nd' || !id ? 'Não identificada' : id }).nome;
    const cont = new Map(meses.map((m) => [m, {}])), tot = {};
    for (const x of T.ativos) { const m = mesIso(x.d); if (!cont.has(m)) continue; const g = nome(mapa.get(x.p)); cont.get(m)[g] = (cont.get(m)[g] || 0) + 1; tot[g] = (tot[g] || 0) + 1; }
    const grupos = Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([g]) => g);
    const linhas = meses.map((m) => { const pg = cont.get(m); return { mes: m, total: Object.values(pg).reduce((s, v) => s + v, 0), porGrupo: Object.fromEntries(grupos.map((g) => [g, pg[g] || 0])), outras: 0 }; });
    out = { fonte: 'ativos', grupos, linhas, motivoRG: D ? D.motivo || null : 'Relatório Geral não consultado nesta coleta' };
  }
  // v0.33: distribuições do mês pelos eventos do Relatório da Movimentação (inclui os já baixados)
  // com filtro de competência, os eventos (da Unidade inteira, sem competência) não entram
  const EV = D && D.eventos && D.eventos.ok && !FC ? D.eventos : null;
  if (FC && D && D.eventos && D.eventos.ok) out.eventosOmitidos = true;
  if (FC && !out.filtro) out.filtro = FC.grupos;
  if (EV) { const em = new Map(EV.meses.map((m) => [m.mes, m]));
    for (const l of out.linhas) { const m = em.get(l.mes); l.distEv = m && m.ok ? m.distribuidos : null; l.redistEv = m && m.ok ? m.redistribuidos : null; }
    out.eventos = { descricoes: Object.entries(EV.descricoes || {}).sort((a, b) => b[1] - a[1]) };
    // meses anteriores ao primeiro processo ativo: entram se houve distribuição pelos eventos
    if (out.fonte === 'ativos') for (const m of EV.meses) if (m.ok && (m.distribuidos || m.redistribuidos) && !out.linhas.some((l) => l.mes === m.mes)) out.linhas.push({ mes: m.mes, total: 0, porGrupo: Object.fromEntries(out.grupos.map((g) => [g, 0])), outras: 0, distEv: m.distribuidos, redistEv: m.redistribuidos, soEventos: true });
    out.linhas.sort((a, b) => a.mes.localeCompare(b.mes));
  }
  // descarta os meses iniciais sem nenhum processo (Unidade instalada há pouco, por exemplo)
  while (out.linhas.length > 1 && !out.linhas[0].total && !out.linhas[0].distEv && !out.linhas[0].redistEv) out.linhas.shift();
  const atual = mesIso(hoje), completos = out.linhas.filter((l) => l.mes !== atual && l.total != null);
  out.mesAtual = atual;
  out.media = {}; for (const g of [...out.grupos, 'total', 'distEv', 'redistEv']) { const vs = completos.filter((l) => g === 'distEv' || g === 'redistEv' || !l.soEventos).map((l) => g === 'total' || g === 'distEv' || g === 'redistEv' ? l[g] : l.porGrupo[g]).filter((v) => v != null); out.media[g] = vs.length ? Math.round(vs.reduce((s, v) => s + v, 0) / vs.length) : null; }
  out.mesesCompletos = completos.length;
  out.ultimo = completos[completos.length - 1] || null;
  // v0.77: sem ativos no período, o card ainda mostra o total pelos eventos (inclui baixados)
  return out.grupos.length || out.linhas.some((l) => l.total || l.distEv) ? out : null;
}
const CORES_DIST = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-7)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)', 'var(--series-8)'];   // v0.36: paleta do tema do painel
function renderDistribuicao(M) {
  const card = $('#cardDist'); if (!card) return;
  const DS = M.DS; card.hidden = !DS;
  if (!DS) return;
  if (DS.fonte === 'nenhuma') { $('#notaDist').innerHTML = `<span class="aviso">Distribuição mensal indisponível: ${esc(DS.motivo)}.</span>`; $('#distTab').innerHTML = ''; $('#distBarras').innerHTML = ''; $('#distTiles').innerHTML = ''; return; }
  const cor = (i) => CORES_DIST[i % CORES_DIST.length];
  const gs = [...DS.grupos, ...(DS.linhas.some((l) => l.outras) ? ['Outras / sem competência'] : [])];
  const val = (l, g) => g === 'Outras / sem competência' ? l.outras : l.porGrupo[g];
  // v0.77: sem o Relatório Geral, o total com baixados vem dos eventos de distribuição (Relatório da Movimentação); as competências, dos ativos
  const evTotal = DS.fonte === 'ativos' && DS.eventos && DS.media.distEv != null;
  const ultEv = evTotal ? [...DS.linhas].reverse().find((l) => l.mes !== DS.mesAtual && l.distEv != null) : null;
  $('#distTiles').innerHTML = (evTotal ? `<div class="lg-et"><div class="l">Distribuídos — total da Unidade, inclui baixados</div><div class="v">${fmtN(DS.media.distEv)}</div><div class="s">média mensal pelos eventos “Distribuído…” (Relatório da Movimentação)${ultEv ? ` · ${ultEv.mes.slice(5)}/${ultEv.mes.slice(0, 4)}: ${fmtN(ultEv.distEv)}` : ''} · sem separação por competência</div></div>` : '') +
    DS.grupos.slice(0, 5).map((g, i) => `<div class="lg-et"><div class="l"><i class="lg" style="background:${cor(i)}"></i> ${esc(g)}</div><div class="v">${DS.media[g] != null ? fmtN(DS.media[g]) : '—'}</div><div class="s">média mensal${DS.fonte === 'ativos' ? ' de processos ainda ativos (sem baixados)' : ''}${DS.mesesCompletos ? ` (${fmtN(DS.mesesCompletos)} mês(es) completo(s))` : ''}${DS.ultimo && DS.ultimo.porGrupo[g] != null ? ` · ${DS.ultimo.mes.slice(5)}/${DS.ultimo.mes.slice(0, 4)}: ${fmtN(DS.ultimo.porGrupo[g])}` : ''}</div></div>`).join('') +
    `<div class="lg-et"><div class="l">${DS.fonte === 'ativos' ? 'Total ainda ativo' : 'Total da Unidade'}${DS.filtro ? ' (competências escolhidas)' : ''}</div><div class="v">${DS.media.total != null ? fmtN(DS.media.total) : '—'}</div><div class="s">${DS.fonte === 'ativos' ? 'média mensal de ações distribuídas que ainda estão ativas (sem baixados)' : 'média mensal de ações, inclusive baixadas'}</div></div>`;
  const maxT = Math.max(1, ...DS.linhas.map((l) => l.total || 0));
  $('#distBarras').innerHTML = DS.linhas.map((l) => `<div class="dist-l"><span class="dist-m">${l.mes.slice(5)}/${l.mes.slice(2, 4)}${l.mes === DS.mesAtual ? '*' : ''}</span><span class="dist-b">${gs.map((g, i) => { const v = val(l, g) || 0; return v ? `<i style="width:${(v / maxT) * 100}%;background:${g === 'Outras / sem competência' ? 'var(--series-neutro)' : cor(i)}" title="${esc(g)}: ${fmtN(v)}"></i>` : ''; }).join('')}</span><span class="dist-n">${l.total != null ? fmtN(l.total) : '?'}</span></div>`).join('');
  const ev = !!DS.eventos, cEv = (v) => `<td class="r">${v == null ? '?' : fmtN(v)}</td>`;
  $('#distTab').innerHTML = `<thead><tr><th>Mês</th>${gs.map((g) => `<th class="r">${esc(g)}</th>`).join('')}<th class="r">Total${DS.fonte === 'ativos' ? ' (ativos)' : ''}</th>${ev ? '<th class="r">Distribuídos — total, inclui baixados (eventos)</th><th class="r">Redistribuídos (eventos)</th>' : ''}</tr></thead><tbody>${DS.linhas.map((l) => `<tr><td>${l.mes.slice(5)}/${l.mes.slice(0, 4)}${l.mes === DS.mesAtual ? ' <small>(parcial)</small>' : ''}${l.falhou ? ' <span class="tag">consulta incompleta</span>' : ''}</td>${gs.map((g) => `<td class="r">${val(l, g) == null ? '?' : fmtN(val(l, g))}</td>`).join('')}<td class="r"><b>${l.total == null ? '?' : fmtN(l.total)}</b></td>${ev ? cEv(l.distEv) + cEv(l.redistEv) : ''}</tr>`).join('')}` +
    `<tr class="tot"><td><b>Média mensal</b></td>${gs.map((g) => `<td class="r"><b>${DS.media[g] != null ? fmtN(DS.media[g]) : '—'}</b></td>`).join('')}<td class="r"><b>${DS.media.total != null ? fmtN(DS.media.total) : '—'}</b></td>${ev ? `<td class="r"><b>${DS.media.distEv != null ? fmtN(DS.media.distEv) : '—'}</b></td><td class="r"><b>${DS.media.redistEv != null ? fmtN(DS.media.redistEv) : '—'}</b></td>` : ''}</tr></tbody>`;
  $('#notaDist').innerHTML = DS.fonte === 'rg'
    ? `${DS.filtro ? `<b>Somente as competências selecionadas:</b> ${esc(DS.filtro.join(', '))}${DS.semDado && DS.semDado.length ? ` (sem dado nesta distribuição: ${esc(DS.semDado.join(', '))} — faça nova coleta)` : ''}; o total do mês é a soma delas. ` : ''}Fonte: <b>Relatório Geral</b> do eproc${DS.pelaTela ? ' (pesquisa feita pela própria tela)' : ''} — processos da Unidade por <b>mês da data de autuação</b> e campo <b>Competência</b> (opções agrupadas pelo nome principal), ${textoSituacoesDS(DS, true)}${DS.em ? `; consultado em ${new Date(DS.em).toLocaleString('pt-BR')}${DS.doCache ? ' (reaproveitado: a consulta é refeita a cada 24 h)' : ''}` : ''}. Processos redistribuídos para outra unidade deixam de aparecer aqui. * mês corrente, parcial; a média considera só os meses completos.`
    : `<b>Fonte alternativa:</b> processos <b>ativos</b> da coleta detalhada, pelo mês da data de autuação e pela competência (filtro “Competência” do Relatório Geral; senão campo “Competência” da capa; senão classe + localizadores).${DS.grupos.includes('Não identificada') ? ' “Não identificada”: a lista dos processos, com classe e localizadores, está no card de competências (“Competência não identificada”).' : ''} <b>Não inclui os processos já baixados</b>, então os meses mais antigos ficam subestimados. O Relatório Geral não devolveu as quantidades nem pelo envio direto nem pela própria tela${DS.motivoRG ? ` (${esc(DS.motivoRG)})` : ''}; faça nova coleta para tentar de novo.${DS.filtro ? ` Somente as competências selecionadas: ${esc(DS.filtro.join(', '))}.` : ''}${DS.eventosOmitidos ? ' Os eventos de distribuição do Relatório da Movimentação não separam competência e foram omitidos por causa do filtro.' : ''}${ev ? ` As colunas “Distribuídos/Redistribuídos (eventos)” vêm do <b>Relatório da Movimentação por Dia/Período</b> (eventos “Distribuído…” e “Redistribuído…” lançados no mês, de usuários internos e externos) e <b>incluem os processos já baixados</b>, mas não separam a competência${DS.eventos.descricoes.length ? ` — descrições contadas: ${DS.eventos.descricoes.slice(0, 6).map(([d, q]) => `${esc(d)} (${fmtN(q)})`).join('; ')}` : ''}. Diferença grande entre as duas fontes num mês indica baixas ou redistribuições.` : ''} * mês corrente, parcial.`;
}

/* ---------- v0.76: extração por competência ----------
   1) botão “Coletar competências da Unidade”: o coletor lê o campo “Competência” do Relatório Geral e conta os processos ativos de cada uma;
   2) o usuário marca uma ou mais competências; “Extrair dados” faz a coleta com essa seleção (ou “Aplicar ao painel” usa a coleta já feita);
   3) o painel passa a usar uma cópia da coleta só com os processos ativos das competências escolhidas (competência de cada processo pelo
      filtro “Competência” do Relatório Geral). Dados sem número de processo (totais de telas, eventos por usuário) não têm como ser filtrados. */
function mapaCompetenciaRG(c) { const R = c && c.relGeral && c.relGeral.competenciaRG; return R && R.ok && R.porProcesso ? R.porProcesso : null; }
function coletaFiltrada(c, sel) {
  const mapa = mapaCompetenciaRG(c);
  if (!mapa || !sel || !sel.length) return null;
  const ok = new Set(Object.entries(mapa).filter(([, g]) => sel.includes(g)).map(([p]) => p));
  const numDe = (l) => ([].concat(l).join(' ').match(RX_CNJ) || [])[0];
  const temP = (l) => { const p = numDe(l); return !!p && ok.has(p); };
  const f = { ...c, filtroCompetencia: { grupos: sel.slice(), processos: ok.size, set: ok, mapa } };
  if (c.detalhes && c.detalhes.porLocalizador) {
    const pl = {}; for (const [loc, d] of Object.entries(c.detalhes.porLocalizador)) pl[loc] = { ...d, linhas: (d.linhas || []).filter(temP) };
    f.detalhes = { ...c.detalhes, porLocalizador: pl, total: new Set(Object.values(pl).flatMap((d) => d.linhas.map(numDe))).size };
  }
  if (c.relGeral) {
    const rg = { ...c.relGeral };
    if (rg.situacoes && rg.situacoes.itens) {
      const itens = rg.situacoes.itens.map((it) => { const ps = (it.processos || []).filter((p) => ok.has(p)); return { ...it, processos: ps, registros: ps.length }; }).filter((it) => it.registros);
      const tot = itens.reduce((a, x) => a + x.registros, 0);
      rg.situacoes = { ...rg.situacoes, itens, total: tot, lidos: tot, incompleta: false };
    }
    if (rg.ativos) rg.ativos = { ...rg.ativos, registros: ok.size };
    for (const k of ['semMovimentacao', 'rpvComSaldo']) if (rg[k] && Array.isArray(rg[k].linhas)) { const ls = rg[k].linhas.filter(temP); rg[k] = { ...rg[k], linhas: ls, registros: ls.length }; }
    rg.baixados = null;   // os baixados não têm competência lida (só os ativos são pesquisados por competência)
    f.relGeral = rg;
  }
  f.ativos = null;   // contagem da Unidade pela lista de localizadores: não separa competência
  if (c.pautaRel && Array.isArray(c.pautaRel.linhas)) f.pautaRel = { ...c.pautaRel, linhas: c.pautaRel.linhas.filter(temP) };
  if (Array.isArray(c.audiencias)) f.audiencias = c.audiencias.map((p) => Array.isArray(p.linhas) ? { ...p, linhas: p.linhas.filter(temP), registros: p.linhas.filter(temP).length } : p);
  return f;
}
// seleção em uso no painel: a escolhida e aplicada nesta sessão; senão, a da própria coleta (extraída com seleção)
function selecaoCompetenciaAtiva(c) {
  const u = c && c.unidade, ap = st.compAplicada && st.compAplicada.unidade === u ? st.compAplicada.grupos : undefined;
  return ap !== undefined ? ap : (c && c.filtroCompetencia) || null;
}
function renderCompetenciasSel() {
  const card = $('#cardCompSel'); if (!card) return;
  const c0 = st.coletaOriginal || st.coleta;
  const u = c0 ? c0.unidade : null;
  card.hidden = !u;
  if (!u) return;
  const D0 = st.compDisp && st.compDisp.unidade === u ? st.compDisp : null;
  const CRG = c0.relGeral && c0.relGeral.competenciaRG;
  // v0.79: a contagem da última coleta completa (mesmo filtro do Relatório Geral, todas as competências) vale no lugar da do botão
  // quando é mais recente que a leitura do botão e respondeu em todas as competências
  const crgCompleta = !!(CRG && CRG.ok && !CRG.filtroIgnorado && CRG.grupos && CRG.grupos.length && CRG.grupos.every((g) => g.registros != null));
  const tentativa = D0 && D0.ultimaTentativa && (!D0.grupos.length || new Date(D0.ultimaTentativa.em) > new Date(D0.em)) ? D0.ultimaTentativa : null;
  const D = D0 && D0.grupos.length && !(crgCompleta && c0.coletadoEm && new Date(c0.coletadoEm) > new Date(D0.em)) ? D0 : null;
  const pelaColeta = !D && crgCompleta && D0 && D0.grupos.length;
  // lista: a do botão “Coletar competências” (com ativos); sem ela, a lida na última coleta
  // v0.77: quantidade do botão; se a pesquisa do botão não respondeu, vale a da última coleta (mesmo filtro do Relatório Geral)
  const daColeta = new Map((CRG && CRG.grupos ? CRG.grupos : []).map((g) => [g.nome, g.registros]));
  const grupos = D ? D.grupos.map((g) => ({ nome: g.nome, n: g.ativos != null ? g.ativos : daColeta.get(g.nome) ?? null, daColeta: g.ativos == null && daColeta.get(g.nome) != null, motivo: g.motivo }))
    : CRG && CRG.grupos ? CRG.grupos.map((g) => ({ nome: g.nome, n: g.registros })) : [];
  const usouColeta = grupos.filter((g) => g.daColeta).length, semNumero = grupos.filter((g) => g.n == null).length;
  const quando = (x) => new Date(x).toLocaleString('pt-BR');
  const notaTentativa = tentativa ? ` <span class="tx-crit">A última leitura pelo botão (${quando(tentativa.em)}) não terminou: ${esc(tentativa.motivo || 'sem resposta')}.</span>${pelaColeta ? ' Os números abaixo são os da coleta completa.' : D ? ' Os números abaixo são os da leitura anterior.' : ''}` : '';
  const marcadas = st.compMarcadas || selecaoCompetenciaAtiva(c0) || [];
  const emUso = selecaoCompetenciaAtiva(c0);
  $('#compSelLista').innerHTML = grupos.length ? grupos.map((g) => `<label class="chip comp-op${g.n === 0 ? ' zero' : ''}"><input type="checkbox" value="${esc(g.nome)}" ${marcadas.includes(g.nome) ? 'checked' : ''}> ${esc(g.nome)} <b>${g.n == null ? '?' : fmtN(g.n)}${g.daColeta ? '*' : ''}</b></label>`).join('')
    : '<p class="vazio">Nenhuma competência lida ainda. Clique em “Coletar competências da Unidade”.</p>';
  const filtrada = st.coleta && st.coleta.filtroCompetencia;
  $('#compSelNota').innerHTML = (D ? `Competências do campo “Competência” do Relatório Geral, com o número de processos ativos (situações não baixadas) em cada uma — lidas pelo botão em ${quando(D.em)}${(D.versao || 0) < 79 ? ' (por versão anterior do botão)' : ''}${D.totalAtivos != null ? `; total de ativos da Unidade: ${fmtN(D.totalAtivos)}` : ''}.${D.filtroIgnorado ? ` <span class="tx-crit">${esc(D.motivo)}</span>` : ''}${usouColeta ? ` <span class="tx-crit">Em ${fmtN(usouColeta)} competência(s) a pesquisa do botão não devolveu a quantidade</span>; o número marcado com * é o da última coleta completa (${quando(c0.coletadoEm)}), pelo mesmo filtro do Relatório Geral.` : ''}${semNumero ? ` <span class="tx-crit">Sem quantidade em ${fmtN(semNumero)} competência(s) (marcadas com ?).</span>` : ''}`
      : pelaColeta ? `Competências do campo “Competência” do Relatório Geral, com o número de processos ativos (situações não baixadas) — da coleta completa de ${quando(c0.coletadoEm)}, que respondeu em todas as competências e é mais recente que a última leitura pelo botão (${quando(D0.em)}).`
      : CRG && CRG.grupos ? 'Competências lidas na última coleta (Relatório Geral, processos ativos). Para atualizar a lista sem fazer a coleta inteira, clique em “Coletar competências da Unidade”.' : 'O botão “Coletar competências da Unidade” só lê o campo “Competência” do Relatório Geral e conta os ativos de cada uma (somente consulta).') + notaTentativa +
    ` Marque uma ou mais e clique em <b>Extrair dados das selecionadas</b> (nova coleta com a seleção) ou em <b>Aplicar ao painel</b> (usa a coleta já feita).` +
    (emUso && emUso.length ? (filtrada ? ` <b>Em uso: ${esc(emUso.join(', '))}</b> — ${fmtN(filtrada.processos)} processo(s) ativo(s).` : ` <span class="tx-crit">A seleção (${esc(emUso.join(', '))}) não pôde ser aplicada: esta coleta não tem a competência de cada processo pelo Relatório Geral${CRG && CRG.motivo ? ` (${esc(CRG.motivo)})` : ''}. Faça nova coleta.</span>`) : ' Em uso: todas as competências.');
  const b = $('#avisoFiltroComp'); if (b) b.remove();
  if (filtrada) $('#avisos').insertAdjacentHTML('afterbegin', `<div class="aviso" id="avisoFiltroComp"><b>Filtro de competência:</b> ${esc(filtrada.grupos.join(', '))} — ${fmtN(filtrada.processos)} processo(s) ativo(s) (competência de cada processo pelo filtro “Competência” do Relatório Geral). Os cartões por processo (fluxo, localizadores, situação, conclusões, tempos, pauta e agenda, minutas da Área de Trabalho, distribuição) mostram só essas competências. Ficam com o número da Unidade inteira, por não trazerem o número do processo: contagem de eventos por usuário (Relatório da Movimentação), Estatística de Minutas, telas de magistrados e usuários e processos baixados. <button type="button" class="btn btn-s btn-sec" data-comp-limpar="1">Ver todas as competências</button></div>`);
}
async function salvarSelecaoComp(grupos) {
  const u = (st.coletaOriginal || st.coleta).unidade;
  const { config = {} } = await chrome.storage.local.get('config');
  config.compSel = config.compSel || {}; if (grupos && grupos.length) config.compSel[u] = grupos; else delete config.compSel[u];
  await chrome.storage.local.set({ config });
}
const marcadasComp = () => [...document.querySelectorAll('#compSelLista input[type=checkbox]:checked')].map((i) => i.value);
document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('#compSelLista')) st.compMarcadas = marcadasComp(); });
document.addEventListener('click', async (e) => {
  const t = e.target.closest && e.target.closest('#compColetar, #compAplicar, #compExtrair, #compTodas, [data-comp-limpar]');
  if (!t) return;
  const c0 = st.coletaOriginal || st.coleta; if (!c0) return;
  if (t.id === 'compTodas') { const todos = [...document.querySelectorAll('#compSelLista input[type=checkbox]')]; const marcar = todos.some((i) => !i.checked); todos.forEach((i) => { i.checked = marcar; }); st.compMarcadas = marcadasComp(); return; }
  if (t.matches('[data-comp-limpar]')) { st.compAplicada = { unidade: c0.unidade, grupos: null }; st.compMarcadas = null; await salvarSelecaoComp(null); render(); return; }
  if (t.id === 'compAplicar') { const g = marcadasComp(); st.compAplicada = { unidade: c0.unidade, grupos: g.length ? g : null }; await salvarSelecaoComp(g); render(); return; }
  const { abaEproc } = await chrome.storage.local.get('abaEproc');
  if (!abaEproc) { alertar('Abra o eproc numa aba e clique no botão “Nova coleta”.'); return; }
  if (t.id === 'compColetar') {
    t.disabled = true; t.textContent = 'Lendo competências…';
    chrome.tabs.sendMessage(abaEproc, { tipo: 'competencias' }, (r) => {
      if (chrome.runtime.lastError) alertar('A aba do eproc foi fechada ou recarregada. Abra o eproc e tente de novo.');
      else if (r && !r.ok) alertar('Competências não lidas: ' + (r.motivo || 'sem resposta'));
      else if (r && r.unidade && r.unidade !== c0.unidade) alertar(`A aba do eproc está em outra unidade (${String(r.unidade).split('/')[0]}). As competências foram guardadas para ela; abra a coleta dessa unidade para usá-las.`);
      t.disabled = false; t.textContent = 'Coletar competências da Unidade'; render();
    });
    return;
  }
  if (t.id === 'compExtrair') {
    const g = marcadasComp();
    if (!g.length && !confirm('Nenhuma competência marcada: a coleta será feita com todas. Continuar?')) return;
    await salvarSelecaoComp(g); st.compAplicada = null;
    t.disabled = true; t.textContent = 'Coletando…';
    chrome.tabs.sendMessage(abaEproc, { tipo: 'coletar' }, () => {
      if (chrome.runtime.lastError) alertar('A aba do eproc foi fechada ou recarregada. Abra o eproc e clique em “Nova coleta”.');
      t.disabled = false; t.textContent = 'Extrair dados das selecionadas';
    });
  }
});
