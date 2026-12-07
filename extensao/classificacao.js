// Painel da Unidade – eproc · v0.52: classificação dos eventos de ato judicial (despacho, decisão, sentença…).
// Arquivo compartilhado pelo painel (produtividade.js) e pelo coletor (content.js), para que os dois usem o mesmo critério.
// Classificação pela descrição do evento (movimentos da Tabela Processual Unificada – Res. CNJ 46/2007).
const RX_PD = {
  leigo: /proferid\w* (a )?(decisao|sentenca|projeto)\w* (de sentenca )?(por|pelo) juiz leigo|^projeto de sentenca/,
  homolog: /homolog\w*.*(leig[oa]|projeto de sentenca|projeto de decisao)|^homologad\w* (o |a )?(projeto|minuta)/,
  embargos: /^embargos de declaracao|^(acolhid|rejeitad|nao acolhid|nao-acolhid)\w* (os |o )?embargos de declaracao/,
  sentenca: /^(reconhecid[oa] a (decadencia|prescricao)|julgad[oa]s?\b|julgamento|sentenca|extint[oa] (o processo|a execucao|o cumprimento|a punibilidade|o feito)|extinta a execucao|extinto o processo|declarad[oa] (a )?(extint|decadencia|prescricao)|indeferid[oa] a (peticao )?inicial|homologad[oa] (a |o )?(transacao|acordo|desistencia|renuncia|reconhecimento|pedido de desistencia|composicao)|homologado o acordo|absolvid|condenad|pronunciad|impronunciad|desclassificad|procedente|improcedente|parcialmente procedente|resolvido o merito|concedida a seguranca|denegada a seguranca|homologada a (renuncia|desistencia))/,
  despacho: /^(proferido despacho|despacho|mero expediente)/,
  decisao: /^(decisao|decidid|concedid|nao concedid|deferid|indeferid|recebid[oa] (o |a )?(recurso|denuncia|queixa|embargos|apelacao)|determinad|decretad|revogad|mantid[oa]|rejeitad|acolhid|convertid|declarad|conhecid|nao conhecid|negad|reconsiderad|antecipad|liminar|tutela|suspens[aã]o|suspenso o processo|sobrestad|homologad|deferida|indeferida|nao homologad|nao recebid|nao admitid|admitid|afetad|desafetad|autorizad|nomead|ordenad|prorrogad|ratificad|nao ratificad|reconhecid|reformad|relaxad|requisitad|suscitad|unificad|prejudicad|desacolhid|desinternad|denegad|dessobrestad|levantad[oa] a suspensao)/,
  audiencia: /audiencia.*\brealizad|realizad\w* (a )?audiencia/,
  audNao: /nao[ -]realizad|cancelad|redesignad|adiad|nao houve/
};
// v1.13: movimento da TPU pela descrição do evento do eproc (textos dos movimentos do SGT/CNJ, em tpu.js). A descrição do eproc não
// traz o código da TPU; por isso a comparação é pelo texto padrão de cada movimento: 1º texto igual; 2º, para o movimento com
// complemento variável (ex.: “Determinada a citação de #{nome_da_parte}”), o início do texto, preferindo o mais longo; 3º o mesmo
// com a descrição antes do “ - ” (complemento acrescentado pelo eproc); 4º o nome do item na árvore, igual à descrição. Havendo movimento ativo e inativo com o mesmo texto, vale o
// ativo. Resultado: { g: grupo único ou null, grupos, cods, via: 'texto'|'inicio'|'nome'|'antiga', inativos }; null = texto sem correspondência.
const TPU_IDX = (() => {
  const ex = new Map(), px = [], nm = new Map();
  for (const [cod, g, a, pref, t] of (typeof TPU_MOVIMENTOS !== 'undefined' ? TPU_MOVIMENTOS : [])) {
    const it = { cod, g, a: !!a };
    if (pref === 2) { if (!nm.has(t)) nm.set(t, []); nm.get(t).push(it); }
    else if (pref) { let e = px.find((y) => y.t === t); if (!e) px.push(e = { t, itens: [] }); e.itens.push(it); }
    else { if (!ex.has(t)) ex.set(t, []); ex.get(t).push(it); }
  }
  px.sort((a, b) => b.t.length - a.t.length);
  return { ex, px, nm, n: ex.size + px.length, cache: new Map() };
})();
function tpuDoEvento(d0) {
  const d = String(d0 || '').replace(/\((a|o|s|as|os|es)\)/g, '').replace(/\s+/g, ' ').trim().replace(/[ .;]+$/, '');
  if (!d || !TPU_IDX.n) return null;
  if (TPU_IDX.cache.has(d)) return TPU_IDX.cache.get(d);
  const tenta = (x) => {
    if (TPU_IDX.ex.has(x)) return { itens: TPU_IDX.ex.get(x), via: 'texto' };
    const e = TPU_IDX.px.find((y) => x === y.t || (x.startsWith(y.t) && /^[\s,.:;(–-]/.test(x.slice(y.t.length))));
    return e ? { itens: e.itens, via: 'inicio' } : null;
  };
  let r = tenta(d);
  if (!r) { const i = d.indexOf(' - '); if (i > 8) r = tenta(d.slice(0, i).trim()); }
  if (!r && TPU_IDX.nm.has(d)) r = { itens: TPU_IDX.nm.get(d), via: 'nome' };   // 4º nome do item na árvore (ex.: “Outras Decisões”)
  // 5º v1.14: “antecipação de tutela” → “tutela provisória”. Os glossários dos itens 339, 792 e 892 da TPU mandam não confundir
  // com “Decisão\Concessão\Antecipação de tutela” e “Decisão\Não-Concessão\Antecipação de tutela”, e o glossário do 332
  // (Concessão › Tutela Provisória) diz “decisão que concede a ordem de antecipação”. O eproc ainda usa a forma antiga.
  if (!r && /antecipacao de tutela/.test(d)) { const r2 = tenta(d.replace(/antecipacao de tutela/g, 'tutela provisoria')); if (r2) r = { ...r2, via: 'antiga' }; }
  let out = null;
  if (r) {
    const at = r.itens.filter((x) => x.a), uso = at.length ? at : r.itens;
    const grupos = [...new Set(uso.map((x) => x.g))];
    out = { g: grupos.length === 1 ? grupos[0] : null, grupos, cods: uso.map((x) => x.cod), via: r.via, inativos: !at.length };
  }
  TPU_IDX.cache.set(d, out);
  return out;
}
const GRUPOS_MAG_TPU = ['despacho', 'decisao', 'julgamento', 'outro'];
// Tipo do ato pela descrição normalizada do evento (sem acento, minúsculas)
function tipoAtoProd(d) {
  if (/^cancelad/.test(d)) return null;
  if (RX_PD.leigo.test(d)) return 'leigo';
  if (RX_PD.homolog.test(d)) return 'homolog';
  if (RX_PD.audiencia.test(d)) return RX_PD.audNao.test(d) ? null : 'audiencia';
  if (/^(designad|redesignad|ato ordinatorio|juntad|expedid|certificad|remetid|recebid[oa]s? os autos|conclus|decorrid|intimad|citad|publicad|disponibilizad|transitad|baixa|arquivad|distribu)/.test(d)) return null;
  if (RX_PD.embargos.test(d)) return 'embargos';
  // v1.13: TPU pelo texto do movimento (tpu.js); sem correspondência, seguem as regras abaixo
  const tp = tpuDoEvento(d);
  if (tp) {
    if (tp.g === 'despacho') return 'despacho';
    if (tp.g === 'decisao') return 'decisao';
    if (tp.g === 'julgamento') return 'sentenca';
    if (tp.g === 'leigo') return 'leigo';
    if (tp.g === 'serv') return null;
    // mesmo texto em Decisão e em Despacho: a TPU não permite separar pela descrição
    if (tp.grupos.every((g) => g === 'despacho' || g === 'decisao')) return 'despdec';
    // texto também no grupo Serventuário (ou Voto/Cooperação): depende de quem lançou (tipoAtoMag)
    return null;
  }
  // v0.99 (regras de reserva, para descrição sem texto correspondente na TPU): conferido com a árvore da TPU (consulta de 05/11/2026):
  // “Determinação de Citação” (15216) é Despacho; “impugnação à execução” julgada (12450–12453) é Julgamento
  if (/^determinad[oa] a citacao/.test(d)) return 'despacho';
  if (/impugnacao a execucao/.test(d) && /^(julgad[oa]|procedente|improcedente|parcialmente procedente)/.test(d)) return 'sentenca';
  if (/convertid\w* (o julgamento )?em diligencia|impugnacao|excecao de pre-?executividade/.test(d)) return 'decisao';
  if (RX_PD.sentenca.test(d)) return 'sentenca';
  if (RX_PD.despacho.test(d)) return 'despacho';
  if (RX_PD.decisao.test(d)) return 'decisao';
  return null;
}
// v1.00: movimentos do grupo Magistrado da TPU que a regra acima não alcança, porque a mesma descrição também é usada pela
// secretaria (estão também no grupo Serventuário da TPU) ou porque a forma do eproc começa por “Expedido…”. Só contam como ato
// do magistrado quando o evento foi lançado (assinado) por usuário magistrado — quem chama informa isso em “autorMagistrado”.
//   Despacho › Expedição de alvará de levantamento (12548); Despacho › Pauta (12310 e filhos; Serventuário tem 417/897/12103);
//   Decisão › Suspensão ou Sobrestamento (25) na forma “Processo Suspenso…”; Cooperação Judiciária (Magistrado 15185;
//   Serventuário 15186); Voto (14092 e filhos).
function tipoAtoMag(d) {
  if (!d || /^cancelad/.test(d)) return null;
  // v1.13: texto que a TPU tem no grupo Magistrado e também no Serventuário (ou em Voto/Cooperação): conta pelo grupo Magistrado
  const tp = tpuDoEvento(d);
  if (tp && !tp.g) { const gm = tp.grupos.filter((g) => GRUPOS_MAG_TPU.includes(g));
    if (gm.length === 1) return gm[0] === 'julgamento' ? 'sentenca' : gm[0]; if (gm.length && gm.every((g) => g === 'despacho' || g === 'decisao')) return 'despdec'; }
  if (tp && tp.g === 'outro') return 'outro';
  if (tp && tp.g === 'serv') return null;
  if (/alvara (judicial )?de levantamento/.test(d)) return 'despacho';
  if (/pedido de (inclusao|retirada) (em |de )?pauta|(inclusao|retirada) (em|de) pauta/.test(d)) return 'despacho';
  // Decisão › Suspensão ou Sobrestamento (25); o Serventuário tem “Cumprimento de Suspensão ou Sobrestamento” (12065)
  if (/^processo suspenso|^processo sobrestado/.test(d)) return 'decisao';
  if (/cooperacao judiciaria/.test(d)) return 'outro';
  if (/^voto\b|voto (do relator|divergente|vencedor)/.test(d)) return 'outro';
  return null;
}
// tipo do ato considerando quem lançou o evento
function tipoAtoAutor(d, autorMagistrado) { return tipoAtoProd(d) || (autorMagistrado ? tipoAtoMag(d) : null); }
// atos próprios da jurisdição e o campo de contagem de cada um (audiência e projeto do juiz leigo ficam fora)
// v1.00: “outros” = outros movimentos do grupo Magistrado da TPU (Cooperação Judiciária, Voto)
// v1.13: “indistintos” = despacho ou decisão: o mesmo texto de movimento está nos grupos Decisão e Despacho da TPU
const CAMPO_ATO_JUR = { sentenca: 'sentencas', homolog: 'homolog', decisao: 'decisoes', despacho: 'despachos', despdec: 'indistintos', embargos: 'embargos', outro: 'outros' };
// v1.00: movimentos do grupo Serventuário da TPU (Escrivão/Diretor de Secretaria, Distribuidor, Contador, Arquivista, Oficial de
// Justiça), pela forma da descrição no eproc. Usado para apontar ato do magistrado (sentença, despacho, decisão) lançado com
// movimento de serventuário — classificação que tira o ato da contagem do magistrado. A audiência (970) está no grupo Serventuário.
const RX_MOV_SERV = /^(ato ordinatorio|juntad|juntada|expedid|expedicao|certificad|certidao|remetid|remessa|recebid|recebimento|conclus|decorrid|decurso|intimad|intimacao|citad|citacao|confirmad[oa] a (citacao|intimacao)|publicad|publicacao|disponibilizad|disponibilizacao|redisponibilizad|republicad|transitad|transito|baixa|arquivad|arquivamento|desarquivad|distribu|redistribu|apensad|desapensad|desentranhad|retificad|alterad[oa] (a )?classe|evoluid|reativad|entregue|devolvid|protocolad|comunicacao eletronica|incluid[oa] em pauta|retirad[oa] de pauta|calculo|leilao|praca|audiencia|termo de audiencia|lavrad[oa] (a )?certidao|cumprid|mandado|cancelad[oa] a movimentacao)/;
// classe do movimento para a conferência: 'mag' (ato do magistrado), 'leigo' (projeto do juiz leigo, Auxiliar da Justiça),
// 'serv' (movimento de serventuário) ou 'nid' (não identificado pelas regras do painel)
function classeMovimento(d) {
  if (!d) return 'nid';
  if (RX_PD.leigo.test(d)) return 'leigo';
  const tp = tpuDoEvento(d);
  if (tp && tp.g === 'serv') return 'serv';   // v1.13: texto do grupo Serventuário da TPU
  const t = tipoAtoProd(d);
  if (t && t !== 'audiencia' && t !== 'leigo') return 'mag';
  if (tipoAtoMag(d)) return 'mag';
  if (t === 'audiencia' || RX_MOV_SERV.test(d)) return 'serv';
  return 'nid';
}
// descrição do evento sem acento, em minúsculas e sem o código numérico inicial (forma que tipoAtoProd espera)
const descEventoNorm = (s) => String(s || '').replace(/^\s*\d{3,}\s*-\s*/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// v0.67: competência do processo. Compartilhado pelo painel (competencias.js) e pelo coletor (content.js).
// 1º o campo “Competência” da capa do processo no eproc (dado do sistema); 2º a classe; 3º (só no painel) os localizadores.
const normClasse = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const CLASSES_COMP = {
  jec: /juizado especial civel/,
  jefaz: /juizado especial da fazenda/,
  vfaz: /fazenda publica|execucao fiscal/,
  familia: /alimentos|divorcio|guarda|uniao estavel|inventario|arrolamento|curatela|interdicao|investigacao de paternidade|averiguacao de paternidade|negatoria de paternidade|regulamentacao de visitas|nomeacao de advogado|alteracao de regime de bens|acao de partilha|sobrepartilha|cumprimento de testamento|separacao (consensual|litigiosa|judicial)/,
  infancia: /ato infracional|acolhimento|medida de protecao|adocao|destituicao do poder familiar|infancia/,
  criminal: /acao penal|inquerito|termo circunstanciado|medidas protetivas|execucao penal|auto de prisao/,
  precatoria: /carta precatoria/,
  civel: /procedimento comum civel|execucao de titulo|monitoria|cumprimento de sentenca/
};
// competência pela classe, sem as classes genéricas (procedimento comum, execução de título…), que servem a mais de uma competência
function competenciaPelaClasse(classe) {
  const cl = normClasse(classe);
  for (const id of ['jec', 'jefaz', 'vfaz', 'familia', 'infancia', 'criminal', 'precatoria']) if (CLASSES_COMP[id].test(cl)) return id;
  return null;
}
// texto do campo “Competência” do eproc (capa do processo ou opção do Relatório Geral) → grupo do painel
function grupoDaCompetenciaEproc(txt) {
  const t = normClasse(txt);
  if (!t) return null;
  if (/^juizados? especia(l|is) da fazenda/.test(t)) return 'jefaz';
  if (/^juizados? especia(l|is) civel/.test(t)) return 'jec';
  if (/^familia|sucess/.test(t)) return 'familia';
  if (/^fazenda publica|execucao fiscal/.test(t)) return 'vfaz';
  if (/infancia|juventude/.test(t)) return 'infancia';
  if (/criminal|penal|^crime/.test(t)) return 'criminal';
  if (/^civel/.test(t)) return 'civel';
  if (/^previdenci/.test(t)) return 'prev';   // v0.68: “Previdenciário - Competência Federal Delegada”
  return null;
}
