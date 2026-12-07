// Painel da Unidade – eproc · v0.27: produtividade dos magistrados por período.
// Contagem pelos eventos dos processos: cada ato entra na data/hora do evento, que no eproc só é lançado quando a minuta
// é assinada (minuta não assinada não gera evento). Movimentações canceladas não contam.
// Classificação pela descrição do evento (movimentos da Tabela Processual Unificada – Res. CNJ 46/2007):
// julgamento (sentença), decisão, despacho; nos Juizados, separa a homologação do projeto do juiz leigo (Lei 9.099/1995, art. 40).

/* ---------- Classificação dos eventos ---------- */
// v0.52: RX_PD e tipoAtoProd ficam em classificacao.js (usados também pelo coletor, para pedir a lista de processos de cada ato)
// Papel de quem lançou o evento, pelo texto do usuário no eproc (login + nome + tipo de usuário + órgão)
function papelUsuario(bruto, nomesMag) {
  const t = String(bruto || '');
  if (!t) return '';
  if (/LEIG[OA]/i.test(t)) return 'leigo';
  if (/CONCILIADOR/i.test(t)) return 'conciliador';
  if (/MAGISTRAD|JU[IÍ]Z[AE]?\s*(\(A\)\s*)?(DE\s+DIREITO|SUBSTITUT|TITULAR|SUPERVISOR|AUXILIAR|COOPERADOR)/i.test(t)) return 'magistrado';
  if (/SERVIDOR|ESTAGI|ASSESSOR|ANALISTA|T[ÉE]CNIC|DIRETOR|CHEFE|OFICIAL|SECRET[AÁ]RI|ESCRIV/i.test(t)) return 'servidor';
  const n = norm(limparNome(t));
  if (n && nomesMag.has(n)) return 'magistrado';
  return '';
}
// v1.01: pessoa listada como juiz leigo, mas com mais de um perfil no eproc (ver pessoasUnidade): tratada como secretaria
const comPerfisDeLeigo = (nome) => !!nome && (st.leigosPerfisAtual || []).some((x) => mesmoNome(x.nome, nome) || mesmoNome(x.nome, limparNome(nome)));
const papelEfetivo = (u) => (u.papel === 'leigo' && (comPerfisDeLeigo(u.nome) || comPerfisDeLeigo(limparNome(u.nomeTela || '')))) ? '' : u.papel;
// v0.72: tipo de usuário do eproc (Lista de Usuários ativos da Unidade, “Consultar” sem filtro) → papel; só quando o nome está na lista
function tiposEproc(M, nome) { const L = (M && M.PS && M.PS.usuariosLista) || []; if (!L.length || !nome) return [];
  const n = limparNome(nome) || nome; return [...new Set(L.filter((u) => mesmoNome(u.nome, n)).map((u) => u.tipo).filter(Boolean))]; }
function papelPorTipoEproc(tipos) {
  if (!tipos || !tipos.length) return '';
  // v1.01: juiz leigo efetivo tem um único perfil; cadastro de juiz leigo junto com outros perfis não faz a pessoa juiz leigo
  if (tipos.length > 1 && tipos.some((t) => /leig/i.test(t))) tipos = tipos.filter((t) => !/leig/i.test(t));
  if (tipos.some((t) => /leig/i.test(t))) return 'leigo';
  if (tipos.some((t) => /concilia/i.test(t))) return 'conciliador';
  if (tipos.some((t) => /magistrad|\bju[ií]z(a)?\b|desembargador/i.test(t))) return 'magistrado';
  return 'servidor';
}
const TIPOS_AUD_PD = [
  ['Conciliação, instrução e julgamento (una)', /conciliacao,? instrucao e julgamento|\buna\b/],
  ['Instrução e julgamento', /instrucao/],
  ['Conciliação / mediação', /concilia|mediac/],
  ['Custódia', /custodia/],
  ['Justificação', /justificac/],
  ['Outras', /./]
];
const tipoAudPD = (d) => TIPOS_AUD_PD.find(([, rx]) => rx.test(d))[0];

/* ---------- Período ---------- */
const isoDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const deIso = (s, fimDoDia) => { const [a, m, d] = String(s || '').split('-').map(Number); return a ? new Date(a, m - 1, d, fimDoDia ? 23 : 0, fimDoDia ? 59 : 0, fimDoDia ? 59 : 0) : null; };
const brIso = (s) => { const d = deIso(s); return d ? d.toLocaleDateString('pt-BR') : '—'; };
function periodoPadrao() { const h = new Date(); const ini = new Date(h.getFullYear(), h.getMonth() - 1, 1), fim = new Date(h.getFullYear(), h.getMonth(), 0); return { ini: isoDia(ini), fim: isoDia(fim) }; }
function atalhosPeriodo() {
  const h = new Date(), y = h.getFullYear(), m = h.getMonth();
  return [
    ['Mês anterior', new Date(y, m - 1, 1), new Date(y, m, 0)],
    ['Mês atual', new Date(y, m, 1), h],
    ['Últimos 30 dias', new Date(h.getTime() - 29 * 864e5), h],
    ['Trimestre anterior', new Date(y, Math.floor(m / 3) * 3 - 3, 1), new Date(y, Math.floor(m / 3) * 3, 0)],
    ['Ano atual', new Date(y, 0, 1), h],
    ['Ano anterior', new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)]
  ].map(([n, a, b]) => [n, isoDia(a), isoDia(b)]);
}

/* ---------- Cálculo ---------- */
// PD: { ini, fim, universo, porMag, porLeigo, aud, meses, excluidos, ... }
function produtividadeMagistrados(c, M) {
  const per = st.prodPeriodo || periodoPadrao();
  const ini = deIso(per.ini), fim = deIso(per.fim, true);
  const ap = st.prodApuracao && st.prodApuracao.ini === per.ini && st.prodApuracao.fim === per.fim ? st.prodApuracao : null;
  const nomesMag = new Set((M.PS ? M.PS.mags : []).map((m) => norm(m.nome)));
  if (ap && ap.mov && ap.mov.ok && ap.mov.resumo) return produtividadePorResumo(per, ap, M);
  // universo: só os processos movimentados no período, pela apuração no eproc. Sem ela não há contagem (amostra não representa a Unidade).
  const universo = ap && ap.mov && ap.mov.ok ? ap.mov.processos : [];
  const juizado = (M.CP ? M.CP.ativas : []).some((id) => /^je/.test(id));
  const pessoas = new Map(), leigos = new Map(), excl = { servidor: 0, leigo: 0, conciliador: 0 }, descr = new Map();
  const meses = new Map(), aud = { total: 0, porPapel: { magistrado: 0, leigo: 0, conciliador: 0, servidor: 0, '': 0 }, porTipo: {} };
  let lidos = 0, semEventos = 0, lidosAntesDoFim = 0, homologSemTipo = 0;
  const pessoa = (nome, papel) => { const k = norm(nome) || '—'; if (!pessoas.has(k)) pessoas.set(k, { nome: nome || '— (não identificado)', papel, sentencas: 0, homolog: 0, homologOutro: 0, decisoes: 0, despachos: 0, indistintos: 0, embargos: 0, outros: 0, audiencias: 0, procs: new Set(), itens: { sentencas: [], homolog: [], homologOutro: [], decisoes: [], despachos: [], indistintos: [], embargos: [], outros: [] } }); const p = pessoas.get(k); if (papel === 'magistrado') p.papel = 'magistrado'; return p; };
  const mesDe = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  const somaMes = (dt, campo) => { const k = mesDe(dt); if (!meses.has(k)) meses.set(k, { sentencas: 0, homolog: 0, homologOutro: 0, decisoes: 0, despachos: 0, indistintos: 0, embargos: 0, outros: 0, audiencias: 0 }); meses.get(k)[campo]++; };
  // v1.00: eventos lançados por usuário magistrado com movimento do grupo Serventuário da TPU (conferência; ver servMagistrado)
  const servMag = new Map();
  for (const p of universo) {
    const e = st.ev[p];
    if (!e) { semEventos++; continue; }
    lidos++;
    if (e.lidoEm && new Date(e.lidoEm) < Math.min(fim, ap ? new Date(ap.iniciadoEm) : Date.now())) lidosAntesDoFim++;
    const ev = e.ev || [];
    const cancel = new Set(ev.map((x) => (x[1].match(/^Cancelada a movimenta[çc][ãa]o processual.*?(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2})/i) || [])[1]).filter(Boolean));
    const magCapa = limparNome(valorCapa(e.magistrado));
    const itens = [];
    let ultLeigo = null;
    const vistos = new Set();
    for (const x of ev) {
      const d = norm(x[1]), dt = dataHora(x[0]);
      if (!dt || cancel.has(chaveEv(x[0]))) continue;
      const papelX = papelUsuario(x[2], nomesMag);
      const tipo = tipoAtoAutor(d, papelX === 'magistrado');   // v1.00: movimentos do magistrado que só contam com autor magistrado
      if (!tipo) {
        if (papelX === 'magistrado' && dt >= ini && dt <= fim && !cancel.has(chaveEv(x[0])) && classeMovimento(d) === 'serv') {
          const kd = String(x[1] || '').replace(/\s*(Refer\.|\().*$/, '').trim().slice(0, 90) || d; const g = servMag.get(kd) || { desc: kd, n: 0, procs: new Set() };
          g.n++; g.procs.add(p); servMag.set(kd, g);
        }
        continue;
      }
      if (tipo === 'leigo') ultLeigo = { dt, d };
      if (dt < ini || dt > fim) continue;
      const k = chaveEv(x[0]) + '|' + d; if (vistos.has(k)) continue; vistos.add(k);   // o mesmo evento repetido na tabela
      itens.push({ tipo, d, dt, usr: x[2] || '', papel: papelX, ultLeigo, txt: x[1] });
    }
    // homologação do projeto do juiz leigo: é sentença quando o texto indica julgamento, quando há julgamento no mesmo dia
    // (que passa a contar como homologatória, uma vez só) ou quando o ato do leigo foi projeto de sentença
    // v0.42: julgamento logo após o projeto do leigo no mesmo processo (até 60 dias, sem “Homologada…” no texto) também é homologatória
    for (const i of itens) if (i.tipo === 'sentenca' && i.ultLeigo && i.dt - i.ultLeigo.dt >= 0 && i.dt - i.ultLeigo.dt <= 60 * 864e5 && !/transac|acordo|desisten/.test(i.d) && !itens.some((h) => h.tipo === 'homolog' && Math.abs(h.dt - i.dt) <= 864e5)) { i.tipo = 'homolog'; i.sent = true; i.porSequencia = true; }
    for (const h of itens.filter((i) => i.tipo === 'homolog' && !i.porSequencia)) {
      const par = itens.find((i) => i.tipo === 'sentenca' && !i.usado && Math.abs(i.dt - h.dt) <= 864e5);
      if (/senten|procedent|improcedent|extint|julgad|transac|merito/.test(h.d)) h.sent = true;
      if (par) { par.usado = true; h.sent = true; }
      if (!h.sent && h.ultLeigo && /senten|projeto/.test(h.ultLeigo.d)) h.sent = true;
    }
    for (const i of itens) {
      if (i.usado) continue;
      if (i.tipo === 'leigo') {
        const nome = limparNome(i.usr) || '— (não identificado)'; const k = norm(nome);
        if (!leigos.has(k)) leigos.set(k, { nome, projetos: 0 }); leigos.get(k).projetos++;
        continue;
      }
      if (i.tipo === 'audiencia') {
        aud.total++; aud.porPapel[i.papel] = (aud.porPapel[i.papel] || 0) + 1;
        const t = tipoAudPD(i.d); aud.porTipo[t] = aud.porTipo[t] || { magistrado: 0, outros: 0 }; aud.porTipo[t][i.papel === 'magistrado' ? 'magistrado' : 'outros']++;
        if (i.papel === 'magistrado') { const pp = pessoa(limparNome(i.usr), 'magistrado'); pp.audiencias++; pp.procs.add(p); somaMes(i.dt, 'audiencias'); }
        continue;
      }
      // atos do magistrado: lançados por magistrado (ou por usuário sem tipo reconhecido; aí conta com “papel não confirmado”)
      if (i.papel && i.papel !== 'magistrado') { excl[i.papel] = (excl[i.papel] || 0) + 1; continue; }
      const nome = limparNome(i.usr) || magCapa;
      const pp = pessoa(nome, i.papel || (nome && nomesMag.has(norm(nome)) ? 'magistrado' : ''));
      if (!i.usr) pp.pelaCapa = true;
      pp.procs.add(p);
      const campo = i.tipo === 'homolog' ? (i.sent ? 'homolog' : 'homologOutro') : i.tipo === 'sentenca' ? 'sentencas' : i.tipo === 'decisao' ? 'decisoes' : i.tipo === 'despacho' ? 'despachos' : i.tipo === 'despdec' ? 'indistintos' : i.tipo === 'outro' ? 'outros' : 'embargos';
      pp[campo]++; pp.itens[campo].push({ p, d: i.txt || i.d, dt: i.dt });   // v0.52: processos de cada ato, para conferência
      if (campo === 'homologOutro') homologSemTipo++;
      if (pp.papel === 'magistrado') somaMes(i.dt, campo);
      const kd = i.d.replace(/\d+/g, '9').slice(0, 70); descr.set(kd, { tipo: campo, n: ((descr.get(kd) || {}).n || 0) + 1, tpu: tpuDoEvento(i.d) });
    }
  }
  const todos = [...pessoas.values()].map((x) => ({ ...x, procs: x.procs.size, total: x.sentencas + x.homolog + x.homologOutro + x.decisoes + x.despachos + x.indistintos + x.embargos + x.outros }))
    .filter((x) => x.total).sort((a, b) => b.total - a.total);
  // v0.51: na produtividade dos magistrados só entram despachos, decisões e sentenças lançados por usuário reconhecido como magistrado
  const porMag = todos.filter((x) => x.papel === 'magistrado'), porOutros = todos.filter((x) => x.papel !== 'magistrado');
  const soma = (campo) => porMag.reduce((a, x) => a + x[campo], 0);
  return {
    ini: per.ini, fim: per.fim, apurado: !!(ap && ap.mov && ap.mov.ok), ap, juizado, universo: universo.length, lidos, semEventos, lidosAntesDoFim, homologSemTipo,
    porMag, porOutros, porLeigo: [...leigos.values()].sort((a, b) => b.projetos - a.projetos), excluidos: excl, aud, fonteListas: 'eventos',
    totais: { sentencas: soma('sentencas'), homolog: soma('homolog'), homologOutro: soma('homologOutro'), decisoes: soma('decisoes'), despachos: soma('despachos'), indistintos: soma('indistintos'), embargos: soma('embargos'), outros: soma('outros'), audiencias: soma('audiencias') },
    servMag: [...servMag.values()].map((g) => ({ desc: g.desc, n: g.n, procs: [...g.procs] })).sort((a, b) => b.n - a.n),
    meses: [...meses.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    descricoes: [...descr.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40),
    audTelas: ap ? audienciasPorPresidente(ap.aud || []) : [], audRel: audienciasRelatorioNoPeriodo(M, ini, fim)
  };
}

// v0.31: contagem pela tabela-resumo do Relatório da Movimentação por Dia/Período ("Eventos | Qtd."), do eproc,
// para a Unidade e para cada pessoa (mesmo relatório filtrado pelo usuário identificado no Relatório Geral)
const descEvento = (d) => norm(String(d || '').replace(/^\s*\d{3,}\s*-\s*/, ''));
// v1.00: soMag = linhas de usuário magistrado (os movimentos que só contam com autor magistrado entram; ver tipoAtoMag)
function somarResumo(linhas, soMag = false) {
  const t = { sentencas: 0, homolog: 0, homologOutro: 0, decisoes: 0, despachos: 0, indistintos: 0, embargos: 0, outros: 0, audiencias: 0, projetos: 0, audPorTipo: {} };
  const CAMPO = { sentenca: 'sentencas', homolog: 'homolog', decisao: 'decisoes', despacho: 'despachos', despdec: 'indistintos', embargos: 'embargos', outro: 'outros', audiencia: 'audiencias', leigo: 'projetos' };
  for (const [d0, q] of linhas || []) {
    const d = descEvento(d0), tipo = tipoAtoAutor(d, soMag); if (!tipo) continue;
    t[CAMPO[tipo]] += q;
    if (tipo === 'audiencia') { const k = tipoAudPD(d); t.audPorTipo[k] = (t.audPorTipo[k] || 0) + q; }
  }
  t.total = t.sentencas + t.homolog + t.decisoes + t.despachos + t.indistintos + t.embargos + t.outros;
  return t;
}
function produtividadePorResumo(per, ap, M) {
  const U = somarResumo(ap.mov.resumo.linhas);
  // v0.42: leigos e conciliadores identificados no painel (pelo nome) não entram na produtividade dos magistrados
  const outrosPapeis = [...(M.PS ? M.PS.leigos.map((x) => [x.nome, 'leigo']) : []), ...(M.PS ? M.PS.concs.map((x) => [x.nome, 'conciliador']) : [])];
  const papelPorNome = (u) => { if (u.papel === 'magistrado') return u.papel; if (u.papel === 'leigo' && !papelEfetivo(u)) return '';
    const pe = papelPorTipoEproc([...tiposEproc(M, u.nome), ...tiposEproc(M, u.nomeTela || '')]); if (pe === 'leigo' || pe === 'conciliador') return pe; const f = outrosPapeis.find(([n]) => mesmoNome(n, u.nome) || mesmoNome(n, limparNome(u.nomeTela || ''))); return f ? f[1] : u.papel; };
  const pessoas = (ap.porUsuario || []).filter((u) => u.ok).map((u) => ({ ...u, papel: papelPorNome(u) }));
  // v0.52: listas de processos de cada evento de ato judicial, por usuário (link da quantidade na tabela-resumo do eproc)
  const LI = ap.listas && ap.listas.itens ? ap.listas.itens : [];
  const listasDe = (u) => {
    if (!u.id || !LI.some((i) => i.uid === u.id)) return { itens: null, faltam: null };
    const itens = { sentencas: [], homolog: [], homologOutro: [], decisoes: [], despachos: [], indistintos: [], embargos: [], outros: [] }, faltam = {};
    for (const l of u.linhas || []) {
      const d = descEvento(l[0]), campo = CAMPO_ATO_JUR[tipoAtoAutor(d, u.papel === 'magistrado')]; if (!campo || !l[1]) continue;
      const it = LI.find((i) => i.uid === u.id && i.idEv === l[2] && i.desc === l[0]);
      if (!it || it.erro) { faltam[campo] = (faltam[campo] || 0) + l[1]; continue; }
      if (it.incompleta) faltam[campo] = faltam[campo] || 0;
      for (const p of it.procs) itens[campo].push({ p, d: l[0], ds: it.datasEv ? it.datasEv[p] || [] : null });   // v1.14: datas dos eventos
    }
    return { itens, faltam };
  };
  const todos = pessoas.filter((u) => u.papel !== 'leigo' && u.papel !== 'conciliador').map((u) => { const t = somarResumo(u.linhas, u.papel === 'magistrado'), L = listasDe(u);
    const procs = L.itens ? new Set(Object.values(L.itens).flat().map((x) => x.p)).size : null;
    return { id: u.id, itens: L.itens, faltam: L.faltam, nome: u.nome, papel: u.papel === 'magistrado' || !u.fonte ? 'magistrado' : 'outro', filtroIncerto: !u.filtroAplicado, sentencas: t.sentencas, homolog: t.homolog, homologOutro: 0, decisoes: t.decisoes, despachos: t.despachos, indistintos: t.indistintos, embargos: t.embargos, outros: t.outros, audiencias: t.audiencias, procs, total: t.total, audPorTipo: t.audPorTipo }; });
  // v1.00: eventos lançados por usuário magistrado com movimento do grupo Serventuário da TPU (linhas do próprio usuário na tabela-resumo)
  const servMag = new Map();
  for (const u of pessoas.filter((y) => y.papel === 'magistrado' && y.filtroAplicado !== false)) for (const l of u.linhas || []) {
    const d = descEvento(l[0]); if (!l[1] || tipoAtoAutor(d, true) || classeMovimento(d) !== 'serv') continue;
    const g = servMag.get(l[0]) || { desc: l[0], n: 0, procs: [], semLista: 0 }; g.n += l[1];
    const it = LI.find((i) => i.uid === u.id && i.idEv === l[2] && i.desc === l[0]);
    if (it && !it.erro) g.procs.push(...it.procs); else g.semLista += l[1];
    servMag.set(l[0], g);
  }
  // v0.51: tabela dos magistrados só com despachos, decisões e sentenças de usuário reconhecido como magistrado; os demais vão para outra tabela
  const porMag = todos.filter((x) => x.papel === 'magistrado' && (x.total || x.audiencias)).sort((a, b) => b.total - a.total);
  const porOutros = todos.filter((x) => x.papel !== 'magistrado' && x.total).sort((a, b) => b.total - a.total);
  const magsOk = porMag.filter((x) => !x.filtroIncerto), somaM = (k) => magsOk.reduce((a, x) => a + x[k], 0);
  const porLeigo = pessoas.filter((u) => u.papel === 'leigo').map((u) => ({ nome: u.nome, projetos: somarResumo(u.linhas).projetos, filtroIncerto: !u.filtroAplicado })).filter((x) => x.projetos);
  const audMag = porMag.filter((x) => !x.filtroIncerto && x.papel === 'magistrado').reduce((a, x) => a + x.audiencias, 0);
  const porTipo = {}; for (const [k, q] of Object.entries(U.audPorTipo)) { const m = porMag.filter((x) => !x.filtroIncerto && x.papel === 'magistrado').reduce((a, x) => a + (x.audPorTipo[k] || 0), 0); porTipo[k] = { magistrado: m, outros: Math.max(0, q - m) }; }
  const CAMPO_TXT = { sentenca: 'sentencas', homolog: 'homolog', decisao: 'decisoes', despacho: 'despachos', despdec: 'indistintos', embargos: 'embargos', outro: 'outros' };
  const descricoes = (ap.mov.resumo.linhas || []).map(([d0, q]) => { const d = descEvento(d0), t = tipoAtoProd(d); return CAMPO_TXT[t] ? [d.slice(0, 70), { tipo: CAMPO_TXT[t], n: q, tpu: tpuDoEvento(d) }] : null; }).filter(Boolean).sort((a, b) => b[1].n - a[1].n).slice(0, 60);
  return {
    modo: 'resumo', ini: per.ini, fim: per.fim, apurado: true, ap, juizado: (M.CP ? M.CP.ativas : []).some((id) => /^je/.test(id)),
    universo: 0, lidos: 0, semEventos: 0, lidosAntesDoFim: 0, homologSemTipo: 0, totalEventos: ap.mov.totalEventos || 0, tiposEvento: (ap.mov.resumo.linhas || []).length,
    porMag, porOutros, porLeigo, excluidos: {}, usuarios: ap.usuarios || null, fonteListas: 'resumo', listas: ap.listas || null, totaisSoMagistrados: magsOk.length > 0, pessoasSemFiltro: pessoas.filter((u) => !u.filtroAplicado).map((u) => u.nome),
    aud: { total: U.audiencias, porPapel: { magistrado: audMag }, porTipo },
    totais: magsOk.length ? { sentencas: somaM('sentencas'), homolog: somaM('homolog'), homologOutro: 0, decisoes: somaM('decisoes'), despachos: somaM('despachos'), indistintos: somaM('indistintos'), embargos: somaM('embargos'), outros: somaM('outros'), audiencias: audMag }
      : { sentencas: U.sentencas, homolog: U.homolog, homologOutro: 0, decisoes: U.decisoes, despachos: U.despachos, indistintos: U.indistintos, embargos: U.embargos, outros: U.outros, audiencias: audMag },
    servMag: [...servMag.values()].map((g) => ({ ...g, procs: [...new Set(g.procs)] })).sort((a, b) => b.n - a.n),
    totaisUnidade: U, meses: [], descricoes, audTelas: audienciasPorPresidente(ap.aud || []), audRel: audienciasRelatorioNoPeriodo(M, deIso(per.ini), deIso(per.fim, true))
  };
}

// v1.01: eventos do período ligados ao juiz leigo e às homologações (tabela-resumo do Relatório da Movimentação, Unidade inteira):
// projetos do leigo, homologação de projeto, homologação de acordo/transação (sentença própria) e remessas ao leigo
function homologacoesNoPeriodo(ap) {
  const lin = ap && ap.mov && ap.mov.ok && ap.mov.resumo ? ap.mov.resumo.linhas || [] : null;
  if (!lin) return null;
  const g = { projetos: {}, homologProjeto: {}, homologAcordo: {}, remessasLeigo: {}, devolucoesLeigo: {} }, soma = (o) => Object.values(o).reduce((a, q) => a + q, 0);
  for (const [d0, q] of lin) {
    const d = descEvento(d0), t = tipoAtoProd(d), k = String(d0 || '').replace(/^\s*\d{3,}\s*-\s*/, '').trim().slice(0, 90);
    const add = (o) => { o[k] = (o[k] || 0) + (q || 0); };
    if (t === 'leigo') add(g.projetos);
    else if (t === 'homolog') add(g.homologProjeto);
    else if (t === 'sentenca' && /homolog/.test(d)) add(g.homologAcordo);
    else if (/^remetid\w* os autos (ao|para o) juiz leigo/.test(d)) add(g.remessasLeigo);
    else if (/^(devolvid|recebid)\w* os autos d[oe] juiz leigo/.test(d)) add(g.devolucoesLeigo);
  }
  return { ...g, n: { projetos: soma(g.projetos), homologProjeto: soma(g.homologProjeto), homologAcordo: soma(g.homologAcordo), remessasLeigo: soma(g.remessasLeigo), devolucoesLeigo: soma(g.devolucoesLeigo) } };
}
const notaHomologacoes = (H) => !H ? '' : !H.n.projetos && !H.n.homologProjeto
  ? ` · nenhum evento de projeto do juiz leigo (“Proferida decisão por juiz leigo”) nem de homologação de projeto no período${H.n.remessasLeigo ? `; remessas ao juiz leigo: ${fmtN(H.n.remessasLeigo)}` : '; nenhuma remessa ao juiz leigo'}${H.n.homologAcordo ? `; ${fmtN(H.n.homologAcordo)} homologação(ões) de acordo/transação contada(s) como sentença própria` : ''}`
  : ` · no período: ${fmtN(H.n.projetos)} projeto(s) do juiz leigo e ${fmtN(H.n.homologProjeto)} homologação(ões) de projeto (eventos)${H.n.homologAcordo ? `; ${fmtN(H.n.homologAcordo)} homologação(ões) de acordo/transação contada(s) como sentença própria` : ''}`;
// v0.46: audiências do período pelo Relatório de Audiências (pauta lida na coleta: últimos 12 meses), para conferir os eventos
function audienciasRelatorioNoPeriodo(M, ini, fim) {
  const P = M && M.P; if (!P || !P.primaria || !P.passadas.length || !P.R.periodoPassadas) return null;
  const iniLeit = paraData(P.R.periodoPassadas[0]);
  const xs = P.passadas.filter((x) => x.data >= ini && x.data <= fim), real = xs.filter((x) => x.sitId === 'realizada');
  const conta = (ys, f) => { const m = new Map(); for (const y of ys) { const k = f(y); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  return { cobreInicio: !!iniLeit && iniLeit <= ini, inicioLeitura: P.R.periodoPassadas[0], fimLeitura: P.R.periodoPassadas[1], naPauta: xs.length, realizadas: real.length,
    canceladas: xs.filter((x) => x.sitId === 'cancelada').length, redesignadas: xs.filter((x) => x.sitId === 'redesignada').length,
    porTipo: conta(real, (x) => (tipoAudTexto(x.tipo) ? nomeTipoAud(tipoAudTexto(x.tipo)) : x.tipo) || 'Tipo não informado'),
    porConc: conta(real, (x) => x.conc || '— (sem conciliador/juiz leigo na pauta)'), porMag: conta(real, (x) => x.mag || '— (sem magistrado na pauta)') };
}

// Telas de audiência consultadas com o período: se trouxerem coluna de quem presidiu e de situação, conta as realizadas
function audienciasPorPresidente(telas) {
  const out = [];
  for (const t of telas) {
    if (!t.cab || !t.linhas || !t.linhas.length) { out.push({ tela: t.texto, linhas: (t.linhas || []).length, cab: t.cab || [], erro: t.erro || null }); continue; }
    const iP = t.cab.findIndex((h) => /presid|magistrad|ju[ií]z(?!.*leig)/i.test(h));
    const iS = t.cab.findIndex((h) => /situa|status/i.test(h));
    const g = new Map();
    if (iP >= 0) for (const l of t.linhas) {
      if (iS >= 0 && !/realizad/i.test(l[iS] || '')) continue;
      if (iS >= 0 && /n[ãa]o realizad/i.test(l[iS] || '')) continue;
      const nome = limparNome(l[iP]) || '— (sem nome na tela)'; g.set(nome, (g.get(nome) || 0) + 1);
    }
    out.push({ tela: t.texto, linhas: t.linhas.length, cab: t.cab, colPresidente: iP >= 0 ? t.cab[iP] : null, colSituacao: iS >= 0 ? t.cab[iS] : null, porPresidente: [...g.entries()].sort((a, b) => b[1] - a[1]) });
  }
  return out;
}

/* ---------- Desenho ---------- */
function renderProdutividade(M) {
  const card = $('#cardProd'); if (!card) return;
  st.pessoasProd = { mags: (M.PS ? M.PS.mags : []).map((m) => m.nome), leigos: (M.PS ? M.PS.leigos : []).map((m) => m.nome) };
  card.hidden = false;
  const PD = M.PD, per = st.prodPeriodo || periodoPadrao();
  $('#prodIni').value = per.ini; $('#prodFim').value = per.fim;
  $('#prodAtalhos').innerHTML = atalhosPeriodo().map(([n, a, b]) => `<button type="button" class="chip ${a === per.ini && b === per.fim ? 'on' : ''}" data-prod-ini="${a}" data-prod-fim="${b}">${esc(n)}</button>`).join('');
  const ap = PD.ap;
  const apOutro = st.prodApuracao && !ap ? st.prodApuracao : null;
  $('#prodStatus').innerHTML = ap && !(ap.mov && ap.mov.ok)
    ? `<div class="aviso"><b>A apuração de ${new Date(ap.em).toLocaleString('pt-BR')} não obteve a lista de processos movimentados</b>: ${esc(ap.mov ? ap.mov.motivo : 'sem resposta')}<br>Sem essa lista o painel não mostra números, porque uma amostra não representa a produtividade da Unidade.</div>`
    : ap && ap.mov.resumo
    ? `<div class="${ap.parcial ? 'aviso' : 'ok-box'}">Apuração no eproc para este período em ${new Date(ap.em).toLocaleString('pt-BR')}: contagem do eproc por tipo de evento obtida (${fmtN(ap.mov.totalEventos || 0)} eventos de usuários internos)${ap.usuarios ? `; ${fmtN((ap.porUsuario || []).filter((u) => u.ok).length)} pessoa(s) com contagem individual` : ''}.${ap.parcial ? ` <b>Apuração parcial</b> (${esc(ap.motivoParcial || '')}).` : ''}</div>`
    : ap
    ? `<div class="${ap.parcial || ap.mov.incompleto ? 'aviso' : 'ok-box'}">Apuração no eproc para este período em ${new Date(ap.em).toLocaleString('pt-BR')}: ${fmtN(ap.mov.processos.length)} processo(s) com movimentação de usuário interno no período${ap.mov.registros ? ` (o eproc informou ${fmtN(ap.mov.registros)} registros)` : ''} — fonte: Relatório da Movimentação por Dia/Período${ap.mov.modo && /captura/.test(ap.mov.modo) ? ', lista pesquisada por você' : ''}${ap.mov.incompleto ? '. <b>Lista incompleta</b>: nem todos os processos informados foram lidos' : ''}; eventos lidos agora: ${fmtN(ap.leitura.lidos)}; já guardados: ${fmtN(ap.leitura.doCache)}${ap.leitura.erros ? `; erros: ${fmtN(ap.leitura.erros)}` : ''}${ap.leitura.semLink ? `; sem link: ${fmtN(ap.leitura.semLink)}` : ''}.${ap.parcial ? ` <b>Apuração parcial</b> (${esc(ap.motivoParcial || '')}): repita para completar; o que já foi lido é reaproveitado.` : ''}</div>`
    : `<div class="aviso">Ainda não houve apuração no eproc para este período. Com o eproc aberto noutra aba, clique em “Apurar no eproc”: a extensão pesquisa todos os processos movimentados no período e lê os eventos de cada um.${apOutro ? ` Última apuração: ${brIso(apOutro.ini)} a ${brIso(apOutro.fim)}.` : ''}</div>`;
  const vazio = !PD.apurado;
  // v0.32: Estatística de Minutas do mesmo período (aparece mesmo sem a contagem por eventos)
  const minAp = ap || (st.prodApuracao && st.prodApuracao.ini === per.ini && st.prodApuracao.fim === per.fim ? st.prodApuracao : null);
  PD.MN = minAp && minAp.minutas ? minutasPorUsuario(minAp.minutas, M) : null;
  $('#prodMin').innerHTML = minAp && minAp.minutas ? htmlMinutas(PD.MN, minAp.minutas, minAp) : '';
  $('#prodMin').hidden = !(minAp && minAp.minutas);
  renderSecretaria(PD.MN, minAp && minAp.minutas, minAp);
  // v1.00: ato do magistrado lançado com movimento de serventuário
  if ($('#prodServ')) { const R = atosComMovServentuario(minAp && minAp.minutas, PD); M.MS = R; $('#prodServ').innerHTML = htmlAtosServ(R); $('#prodServ').hidden = !$('#prodServ').innerHTML; }
  // v0.56: Área de Trabalho de Minutas (minutas assinadas e conclusos com minuta)
  if ($('#prodAT')) { $('#prodAT').innerHTML = M.AT ? htmlAreaTrabalho(M.AT) : (ap && ap.mov ? '<p class="nota">Área de Trabalho de Minutas: não consultada nesta apuração (apuração anterior à versão 0.56). Faça nova apuração para incluir as minutas assinadas e os conclusos com minuta.</p>' : ''); $('#prodAT').hidden = !$('#prodAT').innerHTML; }
  // v1.13: despachos × decisões pela TPU (Estatística de Minutas por evento; por magistrado, minutas × eventos no mesmo processo)
  M.DD = despDecPeloEvento(minAp && minAp.minutas); M.DDM = M.PU && !vazio ? despDecPorMagistrado(M.PU, PD, M.AT) : null;
  if ($('#prodDD')) { $('#prodDD').innerHTML = M.PU || (M.DD && M.DD.ok) ? htmlDespDecTPU(M.DD, M.DDM) : ''; $('#prodDD').hidden = !$('#prodDD').innerHTML; }
  for (const id of ['#notaProd', '#prodTiles', '#prodTab', '#prodDet']) $(id).hidden = vazio;
  if (vazio) return;
  const T = PD.totais;
  PD.HL = homologacoesNoPeriodo(PD.ap);   // v1.01
  // v0.42: sem evento de homologação, os projetos dos leigos vêm da Estatística de Minutas (sentenças criadas pelo leigo e juntadas no período)
  const LC = M.LC || producaoLeigosConc(M), HM = !T.homolog && LC.projetosMinutas ? LC.projetosMinutas : 0;
  PD.homologMinutas = HM;
  const tiles = [
    ['Sentenças (próprias)', HM ? Math.max(0, T.sentencas - HM) : T.sentencas, HM ? `${fmtN(T.sentencas)} julgamento(s) nos eventos menos ${fmtN(HM)} projeto(s) de juiz leigo juntado(s) (estimativa: critérios de data diferentes)${HM > T.sentencas ? ' — atenção: há mais projetos juntados que julgamentos nos eventos; confira os tipos de documento na Estatística de Minutas' : ''}` : 'julgamentos assinados pelo magistrado'],
    ...(PD.juizado || T.homolog || T.homologOutro || HM ? [['Sentenças homologatórias de projeto do juiz leigo', T.homolog || HM, HM ? `pela Estatística de Minutas: sentenças criadas pelos juízes leigos e juntadas ao processo (${LC.minPeriodo ? LC.minPeriodo.ini + ' a ' + LC.minPeriodo.fim : ''}) · Lei 9.099/1995, art. 40` : 'Lei 9.099/1995, art. 40' + (T.homologOutro ? ` · mais ${fmtN(T.homologOutro)} homologação(ões) sem tipo identificado` : '') + notaHomologacoes(PD.HL)]] : []),
    ['Decisões interlocutórias', T.decisoes, 'TPU: grupo Decisão'],
    ['Despachos', T.despachos, 'TPU: grupo Despacho'],
    ...(T.indistintos ? [['Despacho ou decisão (a TPU não distingue)', T.indistintos, 'o mesmo texto de movimento está nos grupos Decisão e Despacho da TPU']] : []),
    ['Embargos de declaração', T.embargos, 'julgados no período (contados à parte)'],
    ...(T.outros ? [['Outros atos do magistrado (TPU)', T.outros, 'Cooperação Judiciária e Voto, lançados por magistrado']] : [])
  ];
  // v0.53: cada cartão abre a lista dos processos (soma dos magistrados), para conferência e cópia dos números
  const CAMPO_TILE = ['sentencas', ...(PD.juizado || T.homolog || T.homologOutro || HM ? ['homolog'] : []), 'decisoes', 'despachos', ...(T.indistintos ? ['indistintos'] : []), 'embargos', ...(T.outros ? ['outros'] : [])];
  let attrTile = tiles.map((_, k) => `data-prodl="t|0|${CAMPO_TILE[k]}"`);
  // v0.76: com a Área de Trabalho de Minutas, os cartões passam a mostrar as minutas assinadas (fonte principal); eventos só na conferência
  const PU = M.PU;
  if (PU) {
    const MT = PU.movTot, hom = T.homolog || T.homologOutro || HM;
    st.prodAT = Object.assign(st.prodAT || {}, { t: [{ nome: PU.linhas.length === 1 ? PU.linhas[0].nome : 'Magistrados (soma)', itens: PU.itens }] });
    tiles.length = 0; attrTile = [];
    tiles.push(['Sentenças assinadas', PU.tot.sentencas, `minutas de sentença assinadas pelo magistrado (Área de Trabalho)${MT ? ` · conferência pelos eventos: ${fmtN(MT.sentencas + MT.homolog)} julgamento(s)` : ''}`]); attrTile.push('data-prodat="t|0|sentencas"');
    tiles.push(['Despachos e decisões assinados', PU.tot.despDec, `minutas de despacho/decisão assinadas (o eproc usa um só tipo de documento para os dois)${M.AT && M.AT.alvarasMag ? ` · inclui ${fmtN(M.AT.alvarasMag)} alvará(s) de levantamento assinado(s) por magistrado (TPU: Despacho, 12548)` : ''}${MT ? ` · conferência pelos eventos (TPU): ${fmtN(MT.decisoes)} decisões e ${fmtN(MT.despachos)} despachos${MT.indistintos ? ` e ${fmtN(MT.indistintos)} despacho(s) ou decisão(ões) que a TPU não distingue` : ''}` : ''}${M.DD && M.DD.ok && M.DD.total ? ` · pelo movimento lançado (Estatística de Minutas, Unidade): ${fmtN(M.DD.n.despacho || 0)} despacho(s) e ${fmtN(M.DD.n.decisao || 0)} decisão(ões) de ${fmtN(M.DD.total)} documento(s) — detalhes abaixo da tabela` : ''}`]); attrTile.push('data-prodat="t|0|despDec"');
    tiles.push(['Total de atos assinados', PU.tot.total, `${PU.tot.homolog ? `${fmtN(PU.tot.proprios)} ato(s) próprio(s) + ${fmtN(PU.tot.homolog)} homologação(ões) de atos do juiz leigo · ` : ''}${fmtN(PU.tot.procs)} processo(s) distinto(s)`]); attrTile.push('data-prodat="t|0|total"');
    const hAT = M.AT && M.AT.JL && M.AT.JL.total ? PU.tot.homolog : null;   // v1.23
    if (hAT != null) { tiles.push(['Homologações de atos do juiz leigo', hAT, `Área de Trabalho: minutas dos modelos do juiz leigo assinadas pelo magistrado e juntadas ao processo, na data do status (Manual do Juiz Leigo, itens 13.1 e 16) · somadas ao total, separadas dos atos próprios · Lei 9.099/1995, art. 40`]); attrTile.push(''); }
    if (PD.juizado || hom) { tiles.push([hAT != null ? 'Homologatórias pelos eventos (conferência)' : 'Homologatórias de projeto do juiz leigo', T.homolog || HM, `informativo, não somado ao total · ${T.homolog ? 'eventos “Homologada a decisão do juiz leigo”' : 'Estatística de Minutas: sentenças criadas pelos juízes leigos e juntadas ao processo'} · Lei 9.099/1995, art. 40${notaHomologacoes(PD.HL)}`]); attrTile.push(T.homolog ? 'data-prodl="t|0|homolog"' : ''); }
    tiles.push(['Embargos de declaração (eventos)', T.embargos, 'informativo, não somado ao total · Relatório da Movimentação; nas minutas, o julgamento dos embargos entra no tipo de documento usado']); attrTile.push('data-prodl="t|0|embargos"');
  }
  $('#prodTiles').innerHTML = tiles.map(([l, v, s], k) => `<div class="lg-et clic-proc${v ? '' : ' zero'}" ${v && attrTile[k] ? `${attrTile[k]} role="button" tabindex="0" title="Ver a lista de processos"` : ''}><div class="l">${esc(l)}</div><div class="v">${fmtN(v)}</div><div class="s">${esc(s)}</div>${v && attrTile[k] ? '<div class="ver">Ver processos ›</div>' : ''}</div>`).join('');
  if (PD.modo === 'resumo') $('#notaProd').innerHTML = `Período: <b>${brIso(PD.ini)} a ${brIso(PD.fim)}</b>. Fonte: <b>Relatório da Movimentação por Dia/Período</b> do eproc — contagem de cada tipo de evento no período (${fmtN(PD.tiposEvento)} tipos, ${fmtN(PD.totalEventos)} eventos de usuários internos); ${PD.usuarios && PD.usuarios.fonte === 'tabela-resumo' ? `por pessoa, as linhas por usuário que o próprio relatório traz abaixo de cada evento (${fmtN(PD.usuarios.usuariosNaTabela)} usuário(s) na tabela; ${fmtN(PD.usuarios.encontrados)} de ${fmtN(PD.usuarios.procurados)} magistrado(s)/leigo(s) reconhecido(s) pelo nome). Usuários não reconhecidos que lançaram atos judiciais aparecem com a marca “papel não confirmado”` : `por pessoa, o mesmo relatório filtrado pelo usuário identificado no campo “Usuário evento” do Relatório Geral${PD.usuarios ? ` (${fmtN(PD.usuarios.encontrados)} de ${fmtN(PD.usuarios.procurados)} pessoa(s) identificada(s))` : ''}`}.` +
    (PD.pessoasSemFiltro.length ? ` <b>Atenção:</b> para ${esc(PD.pessoasSemFiltro.join(', '))} o relatório devolveu o mesmo total da Unidade (o filtro por usuário pode não ter sido aplicado) — esses números não foram somados às audiências presididas.` : '') +
    (PD.totaisSoMagistrados ? ` Os cartões somam só os atos lançados por magistrados (total da Unidade, todos os usuários: ${fmtN(PD.totaisUnidade.total)} ato(s) judiciais); atos judiciais lançados por outros usuários aparecem na tabela própria, abaixo.` : ` Os totais da Unidade (cartões) são do relatório sem filtro; a tabela mostra cada pessoa.`) +
    (PD.totais.homolog ? ` Nesta fonte a contagem é por tipo de evento, sem ligar eventos do mesmo processo: se a Unidade lançar o evento de julgamento junto com “Homologada a decisão do juiz leigo”, o mesmo ato aparece nas duas colunas — confira em “Critérios de contagem”, nas descrições contadas.` : '');
  else $('#notaProd').innerHTML = `Período: <b>${brIso(PD.ini)} a ${brIso(PD.fim)}</b>. Processos considerados: ${fmtN(PD.universo)} · com eventos lidos: ${fmtN(PD.lidos)}` +
    (PD.semEventos ? ` · <b>sem eventos lidos: ${fmtN(PD.semEventos)}</b>` : '') + (PD.lidosAntesDoFim ? ` · lidos antes do fim do período (podem faltar atos dos últimos dias): ${fmtN(PD.lidosAntesDoFim)}` : '') + '.';
  if (PU) $('#notaProd').innerHTML = `Período: <b>${brIso(PU.ini)} a ${brIso(PU.fim)}</b>. <b>Fonte principal: Área de Trabalho de Minutas</b> do eproc — minutas de sentença e de despacho/decisão assinadas no período, por <b>assinante efetivo</b>, na data da assinatura; cada minuta conta uma vez. Os cartões e a tabela abaixo usam essa fonte.${PU.completa ? '' : ` <span class="tx-crit">Atenção: a leitura da Área de Trabalho não fechou com o total da tela${PU.mesesFalhos.length ? ` (sem resposta em ${esc(PU.mesesFalhos.join(', '))})` : ''}; repita a apuração.</span>`} ` +
    `As colunas “Movimentação (conferência)” repetem a contagem de eventos do Relatório da Movimentação por Dia/Período (${fmtN(PD.totalEventos || 0)} eventos de usuários internos): servem para cruzar e não se somam. Diferenças entre as duas fontes são esperadas quando uma minuta gera mais de um evento (ou nenhum), quando o evento é lançado em outra data ou por outro usuário, ou em atos sem minuta — clique no número para ver a lista de processos de cada fonte.` +
    (PU.linhas.some((x) => x.semMinuta) ? ' Magistrado com eventos de ato judicial e sem minuta assinada no período aparece com zero minutas, para conferência.' : '') +
    (PU.filtro ? ` <b>Filtro de competência (${esc(PU.filtro.join(', '))}):</b> não se aplica a esta contagem. As minutas são contadas na Unidade inteira, como na Estatística de Minutas e no Relatório da Movimentação, porque o processo sentenciado costuma ser baixado e sairia da seleção (só os processos ativos têm a competência lida).${PU.dentro ? ` Das minutas contadas, ${fmtN(PU.dentro.sentencas)} sentença(s) e ${fmtN(PU.dentro.despDec)} despacho(s)/decisão(ões) são de processos ativos das competências escolhidas; ${fmtN(PU.foraOutra || 0)} minuta(s) são de processos ativos de outras competências e ${fmtN(PU.semComp || 0)} de processos fora dos ativos lidos (em geral, já baixados).` : ''}` : '') +
    conferenciaEstatisticaHtml(PU, PD.MN);
  if (HM && !PU) $('#notaProd').innerHTML += ` <b>Homologatórias:</b> os eventos do período não trazem “Homologada a decisão do juiz leigo”; a homologação é lançada como julgamento comum. Por isso o número de homologatórias (${fmtN(HM)}) vem da Estatística de Minutas — sentenças criadas pelos juízes leigos identificados e juntadas ao processo (o que pressupõe a assinatura do togado). Na tabela por magistrado, a coluna de sentenças inclui esses julgamentos, porque a Estatística de Minutas não informa quem assinou. Estimativa: a data de criação da minuta pode diferir da data da assinatura.`;
  const sh = PD.juizado || T.homolog || T.homologOutro;
  // v0.51: só despachos, decisões e sentenças (atos próprios da jurisdição) de usuários reconhecidos como magistrado
  const so = !!(T.outros || (PD.porMag || []).some((x) => x.outros) || (PD.porOutros || []).some((x) => x.outros));   // v1.00
  const si = !!(T.indistintos || (PD.porMag || []).some((x) => x.indistintos) || (PD.porOutros || []).some((x) => x.indistintos));   // v1.13
  const cabAtos = (quem) => `<thead><tr><th>${quem}</th><th class="r">Sentenças próprias</th>${sh ? '<th class="r">Homologatórias (juiz leigo)</th>' : ''}<th class="r">Decisões interlocutórias</th><th class="r">Despachos</th>${si ? '<th class="r" title="O mesmo texto de movimento está nos grupos Decisão e Despacho da TPU">Despacho ou decisão (TPU não distingue)</th>' : ''}<th class="r">Embargos de declaração</th>${so ? '<th class="r" title="Movimentos do grupo Magistrado da TPU fora de Decisão, Despacho e Julgamento (Cooperação Judiciária, Voto), lançados por magistrado">Outros atos (TPU)</th>' : ''}<th class="r">Total de atos</th><th class="r">Processos</th></tr></thead>`;
  // v0.52: cada número abre a lista dos processos (conferência); números de processo só no painel local
  const cel = (x, g, i, campo, v, forte) => { const t = forte ? `<b>${fmtN(v)}</b>` : fmtN(v); return v ? `<a href="#" class="lk-proc" data-prodl="${g}|${i}|${campo}" title="Ver a lista de processos">${t}</a>` : t; };
  const lin = (g) => (x, i) => `<tr><td>${esc(x.nome)}${x.pelaCapa ? ' <span class="tag">pela capa</span>' : ''}${x.filtroIncerto ? ' <span class="tag">filtro por usuário não confirmado</span>' : ''}</td><td class="r">${cel(x, g, i, 'sentencas', x.sentencas, true)}</td>${sh ? `<td class="r">${cel(x, g, i, 'homolog', x.homolog)}${x.homologOutro ? ` <small>(+${cel(x, g, i, 'homologOutro', x.homologOutro)} s/ tipo)</small>` : ''}</td>` : ''}<td class="r">${cel(x, g, i, 'decisoes', x.decisoes)}</td><td class="r">${cel(x, g, i, 'despachos', x.despachos)}</td>${si ? `<td class="r">${cel(x, g, i, 'indistintos', x.indistintos || 0)}</td>` : ''}<td class="r">${cel(x, g, i, 'embargos', x.embargos)}</td>${so ? `<td class="r">${cel(x, g, i, 'outros', x.outros || 0)}</td>` : ''}<td class="r">${cel(x, g, i, 'total', x.total, true)}</td><td class="r">${x.procs == null ? '—' : cel(x, g, i, 'total', x.procs)}</td></tr>`;
  const tot = `<tr class="tot"><td><b>Total</b></td><td class="r"><b>${fmtN(T.sentencas)}</b></td>${sh ? `<td class="r"><b>${fmtN(T.homolog)}</b>${T.homologOutro ? ` <small>(+${fmtN(T.homologOutro)})</small>` : ''}</td>` : ''}<td class="r"><b>${fmtN(T.decisoes)}</b></td><td class="r"><b>${fmtN(T.despachos)}</b></td>${si ? `<td class="r"><b>${fmtN(T.indistintos || 0)}</b></td>` : ''}<td class="r"><b>${fmtN(T.embargos)}</b></td>${so ? `<td class="r"><b>${fmtN(T.outros || 0)}</b></td>` : ''}<td class="r"><b>${fmtN(T.sentencas + T.homolog + T.homologOutro + T.decisoes + T.despachos + (T.indistintos || 0) + T.embargos + (T.outros || 0))}</b></td><td></td></tr>`;
  const magsTab = PD.porMag.filter((x) => x.total);
  const outros = PD.porOutros || [];
  const nosCartoes = PD.modo === 'resumo' && PD.totaisSoMagistrados ? magsTab.filter((x) => !x.filtroIncerto) : magsTab;
  const soma = { nome: nosCartoes.length === 1 ? nosCartoes[0].nome : 'Magistrados (soma dos cartões)', itens: nosCartoes.length && nosCartoes.every((x) => x.itens) ? {} : null, faltam: {} };
  for (const c of Object.keys(ROT_CAMPO_PD)) {
    soma[c] = nosCartoes.reduce((a, x) => a + (x[c] || 0), 0);
    if (soma.itens) soma.itens[c] = nosCartoes.flatMap((x) => x.itens[c] || []);
    for (const x of nosCartoes) if (x.faltam && x.faltam[c] != null) soma.faltam[c] = (soma.faltam[c] || 0) + x.faltam[c];
  }
  st.prodGrupos = { m: magsTab, o: outros, t: [soma], fonte: PD.fonteListas, ap: PD.ap };
  $('#prodLista').hidden = true; $('#prodLista').innerHTML = '';
  const L = PD.listas, temLista = [...magsTab, ...outros].some((x) => x.itens);
  $('#prodListaNota').innerHTML = temLista ? `<b>Conferência:</b> clique num cartão acima ou num número da tabela para ver a lista dos processos correspondentes${PD.fonteListas === 'resumo' ? ` (consulta do próprio Relatório da Movimentação, por evento e usuário: ${fmtN(L.obtidas)} lista(s) obtida(s)${L.falhas ? `, ${fmtN(L.falhas)} sem resposta` : ''}${L.limite ? `; limite de ${fmtN(L.consultados)} consultas atingido` : ''})` : ' (eventos dos processos lidos na apuração)'}.`
    : PD.fonteListas === 'resumo' ? `${L && !L.ok ? `<span class="tx-crit">Lista de processos não obtida</span>: ${esc(L.motivo || 'sem resposta')}. ` : '<b>Conferência:</b> a lista de processos ainda não foi obtida para este período. '}${botaoListas()} Depois, clique num cartão ou num número da tabela.` : '';
  if (PU) {
    const cAT = (i, c, v, forte) => { const t = forte ? `<b>${fmtN(v)}</b>` : fmtN(v); return v && i >= 0 ? `<a href="#" class="lk-proc" data-prodat="m|${i}|${c}" title="Ver a lista de minutas (Área de Trabalho)">${t}</a>` : t; };
    const cEv = (m, c, v) => v && m && m.iEv >= 0 ? `<a href="#" class="lk-proc" data-prodl="m|${m.iEv}|${c}" title="Ver a lista de processos (eventos)">${fmtN(v)}</a>` : fmtN(v);
    const mv = (m) => m ? `<td class="r cf">${cEv(m, 'sentencas', m.sentencas)}${m.homolog ? ` <small>(+${cEv(m, 'homolog', m.homolog)} homolog.)</small>` : ''}</td><td class="r cf">${cEv(m, 'decisoes', m.decisoes)}</td><td class="r cf">${cEv(m, 'despachos', m.despachos)}${m.indistintos ? ` <small>(+${cEv(m, 'indistintos', m.indistintos)} despacho ou decisão)</small>` : ''}</td><td class="r cf">${cEv(m, 'embargos', m.embargos)}</td>` : '<td class="r cf">—</td><td class="r cf">—</td><td class="r cf">—</td><td class="r cf">—</td>';
    const MT = PU.movTot, comH = !!(M.AT && M.AT.JL && M.AT.JL.total);   // v1.24
    $('#prodTab').innerHTML = `<thead><tr><th rowspan="2">Magistrado(a)</th><th colspan="${comH ? 6 : 4}" class="c">Área de Trabalho de Minutas (fonte principal)</th><th colspan="4" class="c">Movimentação — eventos (conferência)</th></tr><tr><th class="r">Sentenças</th><th class="r">Despachos e decisões</th>${comH ? '<th class="r" title="Sentenças e despachos/decisões em minuta própria">Atos próprios</th><th class="r" title="Minutas dos modelos do juiz leigo assinadas pelo magistrado e juntadas (Manual do Juiz Leigo, item 13.1)">Homologações (juiz leigo)</th>' : ''}<th class="r">Total de atos assinados</th><th class="r">Processos</th><th class="r">Sentenças</th><th class="r">Decisões</th><th class="r">Despachos</th><th class="r">Embargos</th></tr></thead><tbody>` +
      PU.linhas.map((x) => `<tr><td>${esc(x.nome)}${x.semMinuta ? ' <span class="tag">sem minuta assinada no período</span>' : ''}</td><td class="r">${cAT(x.iAT, 'sentencas', x.sentencas, true)}</td><td class="r">${cAT(x.iAT, 'despDec', x.despDec)}</td>${comH ? `<td class="r">${fmtN(x.proprios ?? x.total)}</td><td class="r">${fmtN(x.homolog || 0)}</td>` : ''}<td class="r">${comH ? `<b>${fmtN(x.total)}</b>` : cAT(x.iAT, 'total', x.total, true)}</td><td class="r">${fmtN(x.procs)}</td>${mv(x.mov)}</tr>`).join('') +
      (PU.linhas.length > 1 ? `<tr class="tot"><td><b>Total</b></td><td class="r"><b>${fmtN(PU.tot.sentencas)}</b></td><td class="r"><b>${fmtN(PU.tot.despDec)}</b></td>${comH ? `<td class="r"><b>${fmtN(PU.tot.proprios)}</b></td><td class="r"><b>${fmtN(PU.tot.homolog)}</b></td>` : ''}<td class="r"><b>${fmtN(PU.tot.total)}</b></td><td class="r">${fmtN(PU.tot.procs)}</td>${MT ? `<td class="r cf">${fmtN(MT.sentencas)}${MT.homolog ? ` <small>(+${fmtN(MT.homolog)})</small>` : ''}</td><td class="r cf">${fmtN(MT.decisoes)}</td><td class="r cf">${fmtN(MT.despachos)}${MT.indistintos ? ` <small>(+${fmtN(MT.indistintos)})</small>` : ''}</td><td class="r cf">${fmtN(MT.embargos)}</td>` : '<td colspan="4"></td>'}</tr>` : '') + '</tbody>';
  } else
  $('#prodTab').innerHTML = magsTab.length ? cabAtos('Magistrado(a)') + `<tbody>${magsTab.map(lin('m')).join('')}${magsTab.length > 1 ? tot : ''}</tbody>` : '<tbody><tr><td class="vazio">Nenhum despacho, decisão ou sentença lançado por usuário reconhecido como magistrado no período.</td></tr></tbody>';
  const ex = PD.excluidos, nEx = (ex.servidor || 0) + (ex.leigo || 0) + (ex.conciliador || 0);
  const audP = PD.aud.porPapel;
  $('#prodDet').innerHTML =
    (outros.length ? `<h3 class="sub">Despachos, decisões e sentenças lançados por usuários não reconhecidos como magistrado</h3><p class="nota">Não somados à produtividade dos magistrados. O evento é lançado por quem assina; se o usuário for magistrado (ex.: substituto, cooperador ou em regime de colaboração, não identificado pela capa nem pelas telas de magistrados), confira e some manualmente; se for servidor, verifique o fluxo de assinatura.</p><div class="sx"><table>${cabAtos('Usuário')}<tbody>${outros.map(lin('o')).join('')}</tbody></table></div>` : '') +
    (PD.meses.length > 1 ? `<h3 class="sub">Por mês (data da assinatura)</h3><div class="sx"><table><thead><tr><th>Mês</th><th class="r">Sentenças próprias</th>${sh ? '<th class="r">Homologatórias</th>' : ''}<th class="r">Decisões</th><th class="r">Despachos</th><th class="r">Embargos</th></tr></thead><tbody>${PD.meses.map(([m, v]) => `<tr><td>${m.slice(5)}/${m.slice(0, 4)}</td><td class="r">${fmtN(v.sentencas)}</td>${sh ? `<td class="r">${fmtN(v.homolog)}${v.homologOutro ? ` <small>(+${fmtN(v.homologOutro)} s/ tipo)</small>` : ''}</td>` : ''}<td class="r">${fmtN(v.decisoes)}</td><td class="r">${fmtN(v.despachos)}${v.indistintos ? ` <small>(+${fmtN(v.indistintos)} despacho ou decisão)</small>` : ''}</td><td class="r">${fmtN(v.embargos)}</td></tr>`).join('')}</tbody></table></div>` : '') +
    (PD.porLeigo.length ? `<h3 class="sub">Projetos dos juízes leigos no período</h3><p class="nota">Eventos “Proferida decisão por juiz leigo” (o projeto é submetido ao juiz togado para homologação — Lei 9.099/1995, art. 40).</p><div class="sx"><table><thead><tr><th>Juiz(a) leigo(a)</th><th class="r">Projetos</th></tr></thead><tbody>${PD.porLeigo.map((x) => `<tr><td>${esc(x.nome)}</td><td class="r">${fmtN(x.projetos)}</td></tr>`).join('')}</tbody></table></div>` : '') +
    `<h3 class="sub">Audiências realizadas no período, por quem lançou o evento</h3><p class="nota">Considera presidida pelo magistrado a audiência cujo evento “… realizada” foi lançado por usuário magistrado. Quando o termo é lançado por servidor, o evento não permite saber quem presidiu.</p>` +
    `<div class="sx"><table><thead><tr><th>Tipo</th><th class="r">Lançadas pelo magistrado</th><th class="r">Por outros usuários</th></tr></thead><tbody>${Object.entries(PD.aud.porTipo).map(([t, v]) => `<tr><td>${esc(t)}</td><td class="r">${fmtN(v.magistrado)}</td><td class="r">${fmtN(v.outros)}</td></tr>`).join('') || '<tr><td colspan="3" class="vazio">Nenhum evento de audiência realizada no período.</td></tr>'}</tbody></table></div>` +
    `<p class="nota">Por papel de quem lançou: magistrado ${fmtN(audP.magistrado || 0)} · juiz leigo ${fmtN(audP.leigo || 0)} · conciliador ${fmtN(audP.conciliador || 0)} · servidor ${fmtN(audP.servidor || 0)} · não identificado ${fmtN(audP[''] || 0)}.</p>` +
    (PD.audTelas.some((t) => t.colPresidente) ? PD.audTelas.filter((t) => t.colPresidente).map((t) => `<p class="nota">Conferência pela tela “${esc(t.tela)}” (coluna “${esc(t.colPresidente)}”${t.colSituacao ? `, só situação “realizada”` : ''}): ${t.porPresidente.map(([n, q]) => `${esc(n)} ${fmtN(q)}`).join(' · ') || 'nenhuma'}.</p>`).join('') : '') +
    (PD.audRel ? (() => { const A = PD.audRel; return `<p class="nota"><b>Conferência pelo Relatório de Audiências</b> (menu Audiência; a coleta lê os últimos 12 meses, de ${esc(A.inicioLeitura)} a ${esc(A.fimLeitura)}${A.cobreInicio ? '' : ' — o período escolhido começa antes, então o relatório cobre só parte dele'}): ` +
      `${fmtN(A.realizadas)} realizada(s) de ${fmtN(A.naPauta)} na pauta do período (canceladas/não realizadas ${fmtN(A.canceladas)} · redesignadas ${fmtN(A.redesignadas)})${A.porTipo.length ? ` — ${A.porTipo.map(([t, q]) => `${esc(t)} ${fmtN(q)}`).join(' · ')}` : ''}. ` +
      `Eventos de audiência realizada na movimentação do período: ${fmtN(PD.aud.total)}.${A.realizadas !== PD.aud.total ? ' A diferença pode vir de audiências sem evento “… realizada” lançado, de eventos lançados em data diferente da audiência ou de audiências de outro juízo.' : ''}</p>` +
      (A.porConc.length ? `<p class="nota">Realizadas no período por conciliador(a)/juiz(a) leigo(a) (coluna da pauta): ${A.porConc.slice(0, 12).map(([n, q]) => `${esc(n)} ${fmtN(q)}`).join(' · ')}.</p>` : ''); })() : '') +
    (nEx ? `<p class="nota">Não contados como ato do magistrado (lançados por outro tipo de usuário): servidor ${fmtN(ex.servidor || 0)} · juiz leigo ${fmtN(ex.leigo || 0)} · conciliador ${fmtN(ex.conciliador || 0)}.</p>` : '') +
    `<details class="comp-normas"><summary>Critérios de contagem</summary><ul class="crit">
      ${PU ? '<li><b>Fonte principal:</b> Área de Trabalho de Minutas — minutas de sentença e de despacho/decisão assinadas no período, contadas por assinante efetivo, na data da (última) assinatura. Os critérios abaixo valem para as colunas de conferência (eventos do Relatório da Movimentação).</li>' : ''}
      <li><b>Marco temporal${PU ? ' (eventos)' : ''}:</b> data e hora do evento do ato no eproc. O evento só é lançado quando a minuta é assinada; minutas não assinadas não contam. (Critério definido pela CGJ para este painel; convém confirmar com a equipe do eproc que a data do evento coincide com a da assinatura em todos os fluxos, inclusive assinatura em bloco.)</li>
      <li><b>Classificação (v1.13):</b> pela Tabela Processual Unificada do CNJ (Resolução CNJ nº 46/2007). O eproc não informa o código da TPU do evento; o painel compara a descrição do evento com o <b>texto padrão de cada movimento</b> da TPU (grupos Magistrado e Serventuário, ${fmtN(TPU_IDX.n)} textos; versão de 12/09/2026, textos consultados no SGT/CNJ em 09/11/2026): texto igual; ou o início do texto, quando o movimento tem complemento variável (ex.: “Determinada a citação de #{nome_da_parte}”); ou o nome do item na árvore; “antecipação de tutela” é lida como “tutela provisória” (forma antiga citada nos glossários dos itens 339, 792 e 892 da TPU). Grupo Julgamento = sentença; Decisão = decisão interlocutória; Despacho = despacho; grupo Serventuário = não é ato do magistrado. Quando o mesmo texto está em Decisão e em Despacho, vale o movimento ativo; se ambos estiverem ativos (ou ambos inativos), o ato fica em “despacho ou decisão (a TPU não distingue)”. Sem texto correspondente na TPU, valem as regras anteriores do painel (pela forma da descrição: “Concedida/Deferida/Indeferida…” = decisão; “Proferido despacho…” = despacho; “Julgado/Extinto…” = sentença). Embargos de declaração ficam em coluna própria.</li>
      <li><b>Juizados:</b> “Homologada a decisão do juiz leigo” conta como sentença homologatória quando o texto indica julgamento, quando há julgamento no mesmo processo no mesmo dia (contado uma só vez) ou quando o ato do leigo foi projeto de sentença; nos demais casos aparece como “sem tipo identificado”. Sentença do próprio magistrado = julgamento sem homologação de projeto do leigo.</li>
      <li><b>Autoria:</b> usuário que lançou o evento (quem assinou). Sem usuário no evento, usa o magistrado da capa (marcado “pela capa”). Movimentações canceladas não contam.</li>
      <li><b>Abrangência:</b> processos que tiveram movimentação no período (Relatório da Movimentação por Dia/Período), inclusive os já baixados. Sem a apuração, só a amostra guardada.</li>
      <li>Para fins oficiais, prevalecem os números do sistema de estatística do TJPR (Justiça em Números – Resolução CNJ nº 76/2009; DataJud – Resolução CNJ nº 331/2020). Este quadro serve de apoio à correição.</li></ul>
      ${PD.descricoes.length ? `<p class="nota">Descrições de eventos contadas (formas mais frequentes):</p><div class="sx"><table><thead><tr><th>Descrição do evento</th><th>Contado como</th><th>TPU (código e grupo)</th><th class="r">Eventos</th></tr></thead><tbody>${PD.descricoes.map(([d, v]) => `<tr><td>${esc(d)}</td><td>${esc(ROT_CAMPO_PD[v.tipo])}</td><td>${esc(rotuloTPU(v.tpu))}</td><td class="r">${fmtN(v.n)}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>`;
}
// v0.52: lista dos processos de um número da tabela de produtividade
function mostrarListaProd(g, i, campo) {
  const G = st.prodGrupos || {}, x = G[g] && G[g][i], el = $('#prodLista');
  if (!x || !el) return;
  if (!x.itens) {
    el.hidden = false;
    el.innerHTML = `<div class="lp-cab"><b>${esc(x.nome)} — ${esc(campo === 'total' ? 'despachos, decisões e sentenças' : ROT_CAMPO_PD[campo])}</b> <button type="button" class="btn btn-s btn-sec" data-prodl-fechar="1">Fechar</button></div>
      <p class="nota">A lista de processos deste número ainda não foi obtida (a apuração deste período foi feita antes da versão 0.52 ou a consulta não respondeu). ${botaoListas()}</p>`;
    el.scrollIntoView({ block: 'nearest' }); return;
  }
  const campos = campo === 'total' ? Object.keys(ROT_CAMPO_PD) : [campo];
  const linhas = campos.flatMap((c) => (x.itens[c] || []).map((y) => ({ ...y, c }))).sort((a, b) => a.p.localeCompare(b.p) || (a.dt || 0) - (b.dt || 0));
  const procs = [...new Set(linhas.map((y) => y.p))];
  st.listas.prodLista = procs;
  const nAtos = campos.reduce((a, c) => a + (x[c] || 0), 0), F = x.faltam || {};
  const falt = campos.reduce((a, c) => a + (F[c] || 0), 0), incompleta = campos.some((c) => F[c] === 0);
  const ev = G.fonte === 'eventos';
  el.hidden = false;
  el.innerHTML = `<div class="lp-cab"><b>${esc(x.nome)} — ${esc(campo === 'total' ? 'despachos, decisões e sentenças' : ROT_CAMPO_PD[campo])}</b> <span class="pill">${fmtN(procs.length)} processo(s)</span> <span class="nota0">${fmtN(nAtos)} ato(s) contado(s)</span>
    <button type="button" class="btn btn-s" data-copiar="prodLista" ${procs.length ? '' : 'disabled'}>Copiar números</button> <button type="button" class="btn btn-s btn-sec" data-prodl-fechar="1">Fechar</button></div>
    <p class="nota">${ev ? 'Fonte: eventos dos processos lidos na apuração (data do evento, que é a da assinatura).' : 'Fonte: Relatório da Movimentação por Dia/Período — a mesma consulta que o eproc faz ao clicar na quantidade, por tipo de evento e usuário.'} Um processo com mais de um ato do mesmo tipo no período aparece uma vez por ato${ev ? '' : ' (no relatório do eproc, uma vez por tipo de evento)'}; por isso o número de processos pode ser menor que o de atos.` +
    `${falt ? ` <b>Atenção:</b> a lista não foi obtida para ${fmtN(falt)} ato(s) (tipo de evento sem resposta do eproc).` : ''}${incompleta ? ' <b>Atenção:</b> alguma lista veio com mais páginas do que o limite lido.' : ''}</p>
    <div class="sx lp"><table><thead><tr><th>Processo</th><th>Contado como</th><th>Descrição do evento</th>${ev ? '<th>Data</th>' : ''}</tr></thead><tbody>${
    linhas.map((y) => `<tr><td class="mono">${esc(y.p)}</td><td>${esc(ROT_CAMPO_PD[y.c])}</td><td class="ev">${esc(corta(y.d, 80))}</td>${ev ? `<td>${y.dt ? y.dt.toLocaleDateString('pt-BR') : '—'}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${ev ? 4 : 3}" class="vazio">Nenhum processo na lista obtida.</td></tr>`}</tbody></table></div>`;
  el.scrollIntoView({ block: 'nearest' });
}
const botaoListas = () => `<button type="button" class="btn btn-s" id="prodObterListas" title="Somente consulta: repete, no Relatório da Movimentação, a pesquisa do período e a lista de cada despacho, decisão e sentença">Obter a lista de processos no eproc</button>`;
// v0.53: pede ao eproc só as listas de processos da apuração já feita (sem refazer a leitura dos eventos)
async function obterListasProd(b) {
  const { abaEproc } = await chrome.storage.local.get('abaEproc');
  const per = st.prodPeriodo || periodoPadrao();
  if (!abaEproc) { alertar('Abra o eproc numa aba e clique em “Nova coleta” ou “Abrir último relatório”; depois volte e clique de novo.'); return; }
  document.querySelectorAll('#prodObterListas').forEach((x) => { x.disabled = true; x.textContent = 'Consultando o eproc…'; });
  chrome.tabs.sendMessage(abaEproc, { tipo: 'prodListas', ini: per.ini, fim: per.fim, pessoas: st.pessoasProd || {} }, (r) => {
    if (chrome.runtime.lastError) alertar('A aba do eproc foi fechada ou recarregada. Abra o eproc, clique em “Abrir último relatório” e tente de novo.');
    else if (r && !r.ok && r.motivo) alertar('Lista de processos: ' + r.motivo);
    document.querySelectorAll('#prodObterListas').forEach((x) => { x.disabled = false; x.textContent = 'Obter a lista de processos no eproc'; });
  });
}
const ROT_CAMPO_PD = { sentencas: 'sentença própria', homolog: 'sentença homologatória (juiz leigo)', homologOutro: 'homologação sem tipo identificado', decisoes: 'decisão interlocutória', despachos: 'despacho', indistintos: 'despacho ou decisão (a TPU não distingue)', embargos: 'embargos de declaração', outros: 'outro ato do magistrado (TPU: Cooperação Judiciária, Voto)' };
// v1.13: rótulo do movimento da TPU correspondente à descrição do evento (tpuDoEvento, classificacao.js)
const ROT_GRUPO_TPU = { despacho: 'Despacho', decisao: 'Decisão', julgamento: 'Julgamento', outro: 'Voto/Cooperação', serv: 'Serventuário', leigo: 'Juiz Leigo' };
const rotuloTPU = (tp) => !tp ? 'sem texto correspondente (regra do painel)' : `${tp.cods.join(', ')} · ${tp.grupos.map((g) => ROT_GRUPO_TPU[g] || g).join(' e ')}${tp.via === 'inicio' ? ' (início do texto)' : tp.via === 'nome' ? ' (nome do item)' : tp.via === 'antiga' ? ' (forma antiga “antecipação de tutela”, citada nos glossários da TPU)' : ''}${tp.inativos ? ' · inativo' : ''}`;

/* ---------- v0.32: Estatística de Minutas (Minutas > Estatísticas): documentos por usuário e tipo ---------- */
// Categoria do tipo de documento (nomes da lista "Tipo documento" da tela do eproc/TJPR)
function categoriaDocMinuta(t) {
  const n = norm(t);
  if (/leigo/.test(n)) return 'Juiz leigo (projetos)';
  if (/senten/.test(n)) return 'Sentença';
  if (/embargo/.test(n)) return 'Embargos de declaração';
  if (/despacho\/decis|^decis|decisao/.test(n)) return 'Despacho/Decisão';
  if (/^despacho/.test(n)) return 'Despacho';
  if (/ato ordinat/.test(n)) return 'Ato ordinatório';
  if (/certid/.test(n)) return 'Certidão';
  if (/alvar/.test(n)) return 'Alvará';
  if (/mandado/.test(n)) return 'Mandado';
  if (/oficio/.test(n)) return 'Ofício';
  if (/carta|edital|intima|cita/.test(n)) return 'Cartas, editais e comunicações';
  return 'Outros';
}
const ORDEM_CAT_MIN = ['Sentença', 'Despacho/Decisão', 'Despacho', 'Embargos de declaração', 'Juiz leigo (projetos)', 'Ato ordinatório', 'Certidão', 'Alvará', 'Mandado', 'Ofício', 'Cartas, editais e comunicações', 'Outros'];
function minutasPorUsuario(min, M) {
  if (!min || !min.ok || !min.periodo) return null;
  const nomesMag = (M.PS ? M.PS.mags : []).map((m) => norm(m.nome)), nomesLeig = (M.PS ? M.PS.leigos : []).map((m) => norm(m.nome)), nomesConc = (M.PS ? M.PS.concs : []).map((m) => m.nome);
  const papel = (u) => { const pe = papelPorTipoEproc(tiposEproc(M, u)); if (pe && pe !== 'servidor') return pe; const n = norm(limparNome(u)); if (nomesMag.some((x) => x && (n.includes(x) || x.includes(n)))) return 'magistrado'; if (nomesLeig.some((x) => x && (n.includes(x) || x.includes(n)))) return 'leigo';
    if (nomesConc.some((x) => mesmoNome(x, limparNome(u) || u))) return 'conciliador'; return papelUsuario(u, new Set(nomesMag)) || ''; };
  const agrupar = (linhas) => {
    const us = new Map(), tipos = new Map();
    for (const l of linhas || []) {
      const nome = (limparNome(l.usuario) || l.usuario || '').replace(/^[\s\-–:]+/, '') || '— (sem usuário)', cat = categoriaDocMinuta(l.tipo);
      if (!us.has(nome)) us.set(nome, { nome, papel: papel(l.usuario), tipoEproc: tiposEproc(M, l.usuario).join(' / '), cats: {}, tipos: {}, total: 0 });
      const u = us.get(nome); u.cats[cat] = (u.cats[cat] || 0) + l.qtd; u.tipos[l.tipo] = (u.tipos[l.tipo] || 0) + l.qtd; u.total += l.qtd;
      tipos.set(l.tipo, (tipos.get(l.tipo) || 0) + l.qtd);
    }
    const ordemPapel = { magistrado: 0, leigo: 1, '': 2, conciliador: 3, servidor: 4 };
    return { usuarios: [...us.values()].sort((a, b) => (ordemPapel[a.papel] ?? 2) - (ordemPapel[b.papel] ?? 2) || b.total - a.total), tipos: [...tipos.entries()].sort((a, b) => b[1] - a[1]) };
  };
  const g = agrupar(min.periodo.linhas);
  const cats = ORDEM_CAT_MIN.filter((c) => g.usuarios.some((u) => u.cats[c]));
  const meses = (min.meses || []).map((m) => { const a = agrupar(m.linhas); return { mes: m.mes, ok: m.ok !== false && !m.erro, mags: a.usuarios.filter((u) => u.papel === 'magistrado'), total: a.usuarios.reduce((s, u) => s + u.total, 0) }; });
  const totCat = {}; for (const u of g.usuarios) for (const [c, q] of Object.entries(u.cats)) totCat[c] = (totCat[c] || 0) + q;
  // por Órgão/Juízo (juízo titular, auxiliar…): produção de cada juízo, independente de quem criou a minuta
  let porOrgao = null;
  if (min.porOrgao && min.porOrgao.ok && min.porOrgao.linhas.length) {
    // v0.61: só atos jurisdicionais (sentença, despacho/decisão, embargos) e projetos do leigo; certidões, mandados, ofícios,
    // cartas, editais, atos ordinatórios e demais documentos da secretaria ficam fora (estão no card “Atos da secretaria”)
    const m = new Map(); for (const l of min.porOrgao.linhas) { const c = categoriaDocMinuta(l.tipo); if (!CAT_ORGAO_MIN.includes(c)) continue;
      if (!m.has(l.orgao)) m.set(l.orgao, { nome: l.orgao, cats: {}, total: 0 }); const o = m.get(l.orgao); o.cats[c] = (o.cats[c] || 0) + l.qtd; o.total += l.qtd; }
    porOrgao = [...m.values()].sort((a, b) => b.total - a.total);
  }
  return { ...g, cats, totCat, porOrgao, meses, status: min.status, porUsuario: !!(min.agrupamento || []).includes('chkUsuario'), periodo: min.periodo };
}
// v0.51: categorias de atos próprios da jurisdição (despacho, decisão, sentença) × demais atos (secretaria)
const CAT_JUR_MIN = ['Sentença', 'Despacho/Decisão', 'Despacho', 'Embargos de declaração'];
const CAT_ORGAO_MIN = [...CAT_JUR_MIN, 'Juiz leigo (projetos)'];
function gruposMinutas(MN, ap) {
  const somaC = (u, cs) => cs.reduce((a, c) => a + (u.cats[c] || 0), 0);
  const ehOutroPapel = (u) => u.papel === 'magistrado' || u.papel === 'leigo' || u.papel === 'conciliador';
  const mags = MN.usuarios.filter((u) => u.papel === 'magistrado').map((u) => ({ ...u, jur: somaC(u, CAT_JUR_MIN), outros: u.total - somaC(u, CAT_JUR_MIN) }));
  const assessoria = MN.usuarios.filter((u) => !ehOutroPapel(u) && somaC(u, CAT_JUR_MIN)).map((u) => ({ ...u, jur: somaC(u, CAT_JUR_MIN) })).sort((a, b) => b.jur - a.jur);
  const leigosConc = MN.usuarios.filter((u) => u.papel === 'leigo' || u.papel === 'conciliador');
  const catsSec = MN.cats.filter((c) => !CAT_JUR_MIN.includes(c) && c !== 'Juiz leigo (projetos)');
  // eventos lançados no período (Relatório da Movimentação, linhas por usuário): servidores sem minuta também entram
  const evUs = ((ap && ap.porUsuario) || []).filter((u) => u.ok && u.filtroAplicado !== false && u.papel !== 'magistrado' && papelEfetivo(u) !== 'leigo');
  const evDe = (nome) => { const u = evUs.find((x) => mesmoNome(x.nome, nome) || mesmoNome(limparNome(x.nomeTela || ''), nome)); return u ? u.totalEventos : null; };
  const secretaria = MN.usuarios.filter((u) => !ehOutroPapel(u) && somaC(u, catsSec)).map((u) => ({ nome: u.nome, tipoEproc: u.tipoEproc, cats: u.cats, sec: somaC(u, catsSec), eventos: evDe(u.nome), jur: somaC(u, CAT_JUR_MIN) }));
  const magNomes = mags.map((u) => u.nome), juntos = [...secretaria.map((x) => x.nome), ...assessoria.map((x) => x.nome), ...leigosConc.map((x) => x.nome)];
  for (const u of evUs) if (u.totalEventos && !juntos.some((n) => mesmoNome(n, u.nome)) && !magNomes.some((n) => mesmoNome(n, u.nome)))
    secretaria.push({ nome: u.nome, cats: {}, sec: 0, eventos: u.totalEventos, jur: 0, soEventos: true });
  secretaria.sort((a, b) => (b.sec - a.sec) || ((b.eventos || 0) - (a.eventos || 0)));
  return { mags, assessoria, leigosConc, secretaria, catsSec, temEventos: evUs.length > 0 };
}
function htmlMinutas(MN, min, ap) {
  if (!min) return '';
  if (!min.ok) return `<h3 class="sub">Estatística de Minutas (Minutas › Estatísticas)</h3><div class="aviso">Não foi possível obter a Estatística de Minutas: ${esc(min.motivo || 'sem resposta')}.</div>`;
  const mags = MN.usuarios.filter((u) => u.papel === 'magistrado');
  const nomesMesMag = [...new Set(MN.meses.flatMap((m) => m.mags.map((u) => u.nome)))];
  const cabC = MN.cats.map((c) => `<th class="r">${esc(c)}</th>`).join('');
  const lin = (u) => `<tr><td>${esc(u.nome)}${u.papel === 'magistrado' ? ' <span class="tag">magistrado</span>' : u.papel === 'leigo' ? ' <span class="tag">juiz leigo</span>' : ''}${u.tipoEproc ? ` <span class="tag" title="Tipo de usuário na Lista de Usuários do eproc">${esc(u.tipoEproc)}</span>` : ''}</td>${MN.cats.map((c) => `<td class="r">${u.cats[c] ? fmtN(u.cats[c]) : '—'}</td>`).join('')}<td class="r"><b>${fmtN(u.total)}</b></td></tr>`;
  const CJ = ['Sentença', 'Despacho/Decisão', 'Despacho', 'Embargos de declaração', 'Juiz leigo (projetos)'];
  const tilesJ = CJ.filter((c) => MN.totCat[c]).map((c) => `<div class="lg-et"><div class="l">${esc(c)}</div><div class="v">${fmtN(MN.totCat[c])}</div><div class="s">documentos juntados no período (todos os usuários)</div></div>`).join('');
  const catsO = MN.porOrgao ? CAT_ORGAO_MIN.filter((c) => MN.porOrgao.some((o) => o.cats[c])) : [];
  return `<h3 class="sub">Estatística de Minutas (Minutas › Estatísticas) — documentos juntados</h3>` +
    (tilesJ ? `<div class="lg-etapas">${tilesJ}</div>` : '') +
    (MN.porOrgao ? `<p class="nota"><b>Por Órgão/Juízo</b> (agrupamento “Órgão” da própria tela): produção de cada juízo (titular, auxiliar), independentemente de quem criou a minuta. Só despachos, decisões, sentenças, embargos e projetos do juiz leigo; certidões, mandados, ofícios, cartas, editais e demais documentos da secretaria não entram (estão em “Atos da secretaria”).</p><div class="sx"><table><thead><tr><th>Órgão/Juízo</th>${catsO.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total</th></tr></thead><tbody>${MN.porOrgao.map((o) => `<tr><td>${esc(o.nome)}</td>${catsO.map((c) => `<td class="r">${o.cats[c] ? fmtN(o.cats[c]) : '—'}</td>`).join('')}<td class="r"><b>${fmtN(o.total)}</b></td></tr>`).join('')}</tbody></table></div>` : '') +
    `<p class="nota"><b>Por usuário criador da minuta.</b> Atenção: nesta tela o “usuário” é quem <b>criou</b> a minuta — em geral a assessoria do gabinete —, não necessariamente o magistrado que assinou. Para atos por magistrado, use os números acima (eventos do eproc, por quem lançou/assinou). Aqui ficam só as minutas de atos próprios da jurisdição (despacho, decisão, sentença); os demais documentos e eventos dos servidores estão no quadro “Atos da secretaria”, separado.</p>` +
    `<p class="nota">Período (data de criação da minuta): <b>${esc(MN.periodo.ini)} a ${esc(MN.periodo.fim)}</b> · situação pesquisada: <b>${esc(MN.status ? (MN.status.rotulo || 'opção “' + MN.status.valor + '”') : 'padrão da tela')}</b> · agrupado por Nome Usuário e Tipo Documento. ` +
    `${mags.length ? `Magistrados: ${mags.map((u) => `${esc(u.nome)} ${fmtN(u.total)}`).join(' · ')}.` : 'Nenhum usuário reconhecido como magistrado (nomes da capa e das telas de magistrados).'}</p>` +
    (MN.usuarios.length ? (() => { const G = gruposMinutas(MN, ap), cJ = CAT_JUR_MIN.filter((c) => MN.cats.includes(c));
      const tabJ = (rot, xs, extra) => `<div class="sx"><table><thead><tr><th>${rot}</th>${cJ.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total (despachos, decisões e sentenças)</th>${extra ? `<th class="r">${extra}</th>` : ''}</tr></thead><tbody>${xs.map((u) => `<tr><td>${esc(u.nome)}${u.tipoEproc ? ` <span class="tag" title="Tipo de usuário na Lista de Usuários do eproc">${esc(u.tipoEproc)}</span>` : ''}</td>${cJ.map((c) => `<td class="r">${u.cats[c] ? fmtN(u.cats[c]) : '—'}</td>`).join('')}<td class="r"><b>${fmtN(u.jur)}</b></td>${extra ? `<td class="r">${u.outros ? fmtN(u.outros) : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
      return (G.mags.length ? `<h3 class="sub">Magistrados — minutas de despacho, decisão e sentença</h3>` + tabJ('Magistrado(a)', G.mags, G.mags.some((u) => u.outros) ? 'Outros documentos (não somados)' : '') : '') +
        (G.assessoria.length ? `<h3 class="sub">Assessoria do magistrado — minutas de despacho, decisão e sentença</h3><p class="nota">Usuários não reconhecidos como magistrado, juiz leigo ou conciliador que criaram minutas de atos jurisdicionais (em geral assessores do gabinete). São minutas elaboradas, não atos assinados: não se somam à produtividade dos magistrados.</p>` + tabJ('Usuário (assessoria)', G.assessoria) : '') +
        (G.leigosConc.length ? `<h3 class="sub">Juízes leigos e conciliadores</h3><div class="sx"><table><thead><tr><th>Usuário</th>${cabC}<th class="r">Total</th></tr></thead><tbody>${G.leigosConc.map(lin).join('')}</tbody></table></div>` : '') +
        ''; })()
      : '<p class="vazio">A Estatística de Minutas não trouxe documentos no período.</p>') +
    (MN.meses.length > 1 && nomesMesMag.length ? `<h3 class="sub">Minutas por mês — magistrados</h3><div class="sx"><table><thead><tr><th>Mês</th>${nomesMesMag.map((n) => `<th class="r">${esc(n)}</th>`).join('')}<th class="r">Todos os usuários</th></tr></thead><tbody>${MN.meses.map((m) => `<tr><td>${m.mes.slice(5)}/${m.mes.slice(0, 4)}${m.ok ? '' : ' <span class="tag">falhou</span>'}</td>${nomesMesMag.map((n) => { const u = m.mags.find((x) => x.nome === n); return `<td class="r">${u ? fmtN(u.total) : '—'}</td>`; }).join('')}<td class="r">${fmtN(m.total)}</td></tr>`).join('')}</tbody></table></div>` : '') +
    (MN.tipos.length ? `<details class="comp-normas"><summary>Tipos de documento encontrados (${fmtN(MN.tipos.length)})</summary><div class="sx"><table><thead><tr><th>Tipo de documento (eproc)</th><th>Agrupado como</th><th class="r">Documentos</th></tr></thead><tbody>${MN.tipos.map(([t, q]) => `<tr><td>${esc(t)}</td><td>${esc(categoriaDocMinuta(t))}</td><td class="r">${fmtN(q)}</td></tr>`).join('')}</tbody></table></div></details>` : '') +
    `<p class="nota">Fonte: tela “Estatística de Minutas” do eproc (consulta da própria tela). <b>Diferença de critério:</b> o filtro de data dessa tela é a <b>data de criação da minuta</b>, não a da assinatura; por isso os números podem diferir da contagem por eventos acima. O usuário é quem consta na estatística da tela. Use como conferência dos atos efetivamente juntados aos processos.</p>`;
}

/* ---------- v0.52: atos da secretaria (quadro separado da produtividade dos magistrados) ---------- */
function renderSecretaria(MN, min, ap) {
  const card = $('#cardSec'); if (!card) return;
  const G = MN && MN.usuarios.length ? gruposMinutas(MN, ap) : null;
  card.hidden = !(G && G.secretaria.length);
  if (card.hidden) { $('#secCorpo').innerHTML = ''; return; }
  $('#notaSec').innerHTML = `Período (data de criação da minuta): <b>${esc(MN.periodo.ini)} a ${esc(MN.periodo.fim)}</b>. Documentos que não são despacho, decisão ou sentença (ato ordinatório, certidão, cartas, mandados, ofícios…), pela Estatística de Minutas, por usuário criador` +
    `${G.temEventos ? `; e o total de eventos lançados por usuário no período da apuração (Relatório da Movimentação por Dia/Período; inclui atos sem documento, como remessas, intimações e juntadas)` : ''}. ` +
    'Este quadro não entra na produtividade dos magistrados. A lista de processos não é consultada para estes atos (o volume é de milhares de eventos); a conferência pode ser feita no próprio relatório do eproc, clicando na quantidade.';
  $('#secCorpo').innerHTML = `<div class="sx"><table><thead><tr><th>Usuário</th>${G.catsSec.map((c) => `<th class="r">${esc(c)}</th>`).join('')}<th class="r">Total de documentos</th>${G.temEventos ? '<th class="r">Eventos lançados</th>' : ''}</tr></thead><tbody>${
    G.secretaria.slice(0, 60).map((u) => `<tr><td>${esc(u.nome)}${u.tipoEproc ? ` <span class="tag" title="Tipo de usuário na Lista de Usuários do eproc">${esc(u.tipoEproc)}</span>` : ''}${u.jur ? ' <span class="tag">também na assessoria</span>' : ''}</td>${G.catsSec.map((c) => `<td class="r">${u.cats[c] ? fmtN(u.cats[c]) : '—'}</td>`).join('')}<td class="r"><b>${u.sec ? fmtN(u.sec) : '—'}</b></td>${G.temEventos ? `<td class="r">${u.eventos != null ? fmtN(u.eventos) : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>` +
    (G.secretaria.length > 60 ? `<p class="nota">Mostrando 60 de ${fmtN(G.secretaria.length)} usuários.</p>` : '');
}

/* ---------- v0.42: produção dos juízes leigos e conciliadores ---------- */
// Fontes (todas do eproc, só consulta): Estatística de Minutas (documentos juntados, por usuário criador), Relatório da Movimentação
// por Dia/Período (eventos lançados por usuário), Relatório de remessas em aberto e eventos dos processos lidos (tempo com o leigo).
function producaoLeigosConc(M) {
  const PS = M.PS || { leigos: [], concs: [] }, ap = st.prodApuracao || null;
  const MN = ap && ap.minutas && ap.minutas.ok ? minutasPorUsuario(ap.minutas, M) : null;
  // v1.24: o juiz leigo é usuário externo — eventos dele vêm da pesquisa com “Eventos de Usuário Externos”
  const usrsExt = ap && ap.externos && ap.externos.ok && !ap.externos.filtroIgnorado ? (ap.externos.porUsuario || []).map((u) => ({ ...u, externo: true })) : [];
  const usrs = [...(ap && ap.porUsuario ? ap.porUsuario.filter((u) => u.ok && u.filtroAplicado !== false) : []), ...usrsExt];
  const RM = M.RM || {}, TA = M.TA;
  const acha = (lst, nome, f) => lst.find((x) => mesmoNome(nome, f(x)));
  const um = (x, papel) => {
    const mn = MN ? acha(MN.usuarios, x.nome, (u) => u.nome) : null;
    const ev = (papel === 'leigo' ? acha(usrsExt, x.nome, (u) => limparNome(u.nomeTela || u.nome) || u.nome) : null) || acha(usrs, x.nome, (u) => limparNome(u.nomeTela || u.nome) || u.nome) || null;
    const te = ev ? somarResumo(ev.linhas) : null;
    const rm0 = RM.ok && RM.porLeigo ? acha(RM.porLeigo, x.nome, (r) => r.nome) : null;
    // relatório completo (sem paginação pendente) e a pessoa não aparece: zero remessas em aberto
    const rm = rm0 || (papel === 'leigo' && RM.ok && !RM.agregado && !RM.incompleta && RM.total ? { n: 0 } : null);
    const zero = RM.ok && RM.zero || ((st.coleta && st.coleta.remessas && st.coleta.remessas.vazioPorPessoa) || []).some((n) => mesmoNome(n, x.nome)) || (st.cap && st.cap.remessasZero && Object.keys(st.cap.remessasZero).some((n) => mesmoNome(n, x.nome)));
    const tl = papel === 'leigo' && TA ? acha(TA.leigo.porLeigo, x.nome, (r) => r.nome) : null;
    // projeto de sentença = minuta de tipo sentença/projeto (despacho/decisão do leigo fica em “outras minutas”)
    const projMin = mn ? Object.entries(mn.tipos).filter(([t]) => /senten|projeto|parecer/.test(norm(t))).reduce((a, [, q]) => a + q, 0) : null;   // v1.23: “PARECER DO JUIZ LEIGO” é o projeto de sentença (Manual do Juiz Leigo, item 6.1)
    return { ...x, papel, min: mn ? { total: mn.total, projetos: projMin } : null,
      ev: te ? { externo: !!ev.externo, total: ev.totalEventos || 0, projetos: te.projetos, audiencias: te.audiencias, julgamentos: te.sentencas + te.homolog, top: (ev.linhas || []).slice().sort((a, b) => b[1] - a[1]).slice(0, 5) } : null,
      rem: rm ? { n: rm.n, max: rm.max, media: rm.media, acima: rm.acima, procs: rm.procs } : zero ? { n: 0 } : null,
      tempo: tl ? { n: tl.n, media: tl.media, pend: tl.pend } : null };
  };
  const leigos = PS.leigos.map((x) => um(x, 'leigo')), concs = PS.concs.map((x) => um(x, 'conciliador'));
  // v1.01: conferência — juiz leigo (um perfil) sem nenhum projeto no período e com outros atos (documentos ou eventos de secretaria)
  for (const x of leigos) { const semProj = (!x.min || !x.min.projetos) && (!x.ev || (!x.ev.projetos && !x.ev.julgamentos));
    const outros = (x.min ? x.min.total - (x.min.projetos || 0) : 0) + (x.ev ? x.ev.total - (x.ev.projetos || 0) - (x.ev.audiencias || 0) : 0);
    x.semProjetoComOutrosAtos = !!(x.min || x.ev) && semProj && outros > 0; }
  // pessoas listadas como juiz leigo, mas com mais de um perfil no eproc (tratadas como secretaria): produção no período, para conferência
  const perfis = (PS.leigosPerfis || []).map((x) => um(x, 'secretaria'));
  const somaProj = leigos.reduce((a, x) => a + (x.min ? x.min.projetos : 0), 0);
  return { ap, MN, temMov: usrs.length > 0, externos: ap && ap.externos ? ap.externos : null, leigos, concs, perfis, periodo: ap ? { ini: ap.ini, fim: ap.fim } : null, minPeriodo: MN ? MN.periodo : null,
    projetosMinutas: MN && leigos.some((x) => x.min) ? somaProj : null, remOk: !!RM.ok, lim: RM.lim };
}

// v1.23: liga a produção pela Área de Trabalho (fonte principal, Manual do Juiz Leigo item 16) a cada juiz leigo do painel
function ligarLeigosAT(LC, AT) {
  if (!LC || !AT || !AT.JL) return;
  const usados = new Set();
  for (const x of LC.leigos) { const y = AT.JL.lista.find((z) => !usados.has(z) && mesmoNome(z.nome, x.nome)); if (y) { usados.add(y); x.at = y; } }
  LC.atSemCadastro = AT.JL.lista.filter((z) => !usados.has(z));   // assinantes de documentos do juiz leigo que não estão na lista de leigos do painel
  for (const x of LC.leigos) if (x.at && (x.at.homologTotal || x.at.pend || x.at.depois)) x.semProjetoComOutrosAtos = false;
  LC.JL = AT.JL;
}
// v1.23: quadro do painel — produção dos juízes leigos pela Área de Trabalho de Minutas, critérios do Manual do Juiz Leigo
function htmlLeigosAT(LC) {
  const JL = LC && LC.JL; if (!JL) return '';
  st.listas = st.listas || {};
  const lp = (k, ps, rot) => { const u = [...new Set(ps.filter((p) => p && p !== '—'))]; st.listas[k] = u; return u.length ? `<button type="button" class="btn btn-s btn-sec" data-copiar="${k}">${rot || fmtN(u.length)} · copiar</button>` : '0'; };
  const per = `${brIso(JL.ini)} a ${brIso(JL.fim)}`;
  let h = `<h3 class="sub">Juízes leigos — atos homologados (Área de Trabalho de Minutas)</h3>
    <p class="nota">Critério do Manual do Juiz Leigo (TJPR): o juiz leigo é usuário externo (perfil “Juiz Leigo JE”) e usa três modelos de minuta (PARECER DO JUIZ LEIGO, para o projeto de sentença; DESPACHO/DECISÃO - JUIZ LEIGO; EMBARGOS DECLARAÇÃO - JUIZ LEIGO). A mesma minuta recebe duas assinaturas: a do juiz leigo e a do magistrado, que homologa. <b>Homologado</b> = minuta desses tipos anexada ao processo com o juiz leigo <b>e</b> o magistrado como assinantes efetivos, ou — critério da CGJ — com a assinatura do magistrado e o juiz leigo como criador da minuta (coluna “Usuário”); a data é a “Data do status” (data da homologação), no período ${esc(per)}. Fonte: Minutas › Área de Trabalho (somente pesquisa), histórico “Assinar minuta” no período. Tipos pesquisados: ${esc(JL.tipos.join(', ') || '—')}.${JL.falhou ? ` <span class="tx-crit">A pesquisa dos documentos do juiz leigo não respondeu em ${fmtN(JL.falhou)} mês(es).</span>` : ''}</p>`;
  if (!JL.total) return h + '<p class="vazio">Nenhuma minuta dos tipos do juiz leigo com assinatura no período.</p>';
  h += `<div class="sx"><table><thead><tr><th>Assinante (juiz leigo)</th><th class="r">Pareceres homologados</th><th class="r">Despachos/decisões homologados</th><th class="r">Embargos homologados</th><th class="r"><b>Total homologado</b></th><th class="r" title="Assinada só pelo juiz leigo; aguarda a assinatura do magistrado">Aguardando homologação · mais antiga</th><th class="r" title="Anexada ao processo sem assinatura de magistrado">Juntados sem magistrado</th><th class="r" title="O Manual indica a exclusão da minuta como o procedimento de não homologação (item 13.2); a exclusão pode ter outro motivo">Excluídas</th><th class="r" title="Assinatura do juiz leigo retirada (conteúdo alterado) ou ainda não assinada">Em rascunho</th><th class="r">Homologados depois do período</th><th class="r" title="Já incluídos no total homologado: minuta do modelo do juiz leigo juntada com assinatura do magistrado em que o juiz leigo aparece só como criador (coluna “Usuário”), não como assinante efetivo">Dos quais: leigo só como criador</th></tr></thead><tbody>${
    JL.lista.map((x, i) => `<tr><td>${esc(x.nome)}${x.papel !== 'leigo' ? ` <span class="tag">${esc(x.papel || 'papel não identificado')}</span>` : ''}</td><td class="r">${fmtN(x.homolog.parecer)}</td><td class="r">${fmtN(x.homolog.despDec)}</td><td class="r">${fmtN(x.homolog.embargos)}</td><td class="r"><b>${lp('jlH' + i, x.itens.filter((y) => y.destino === 'homologados').map((y) => y.p), fmtN(x.homologTotal))}</b></td><td class="r">${x.pend ? `${lp('jlP' + i, x.itens.filter((y) => y.destino === 'pendentes').map((y) => y.p), fmtN(x.pend))} · ${fmtD(x.P.max)}` : '0'}</td><td class="r">${x.semMag ? `<b class="tx-crit">${fmtN(x.semMag)}</b>` : '0'}</td><td class="r">${fmtN(x.excluidas)}</td><td class="r">${fmtN(x.rascunho)}</td><td class="r">${fmtN(x.depois)}</td><td class="r">${x.peloCriador ? lp('jlC' + i, x.itens.filter((y) => y.destino === 'homologados' && y.peloCriador).map((y) => y.p), fmtN(x.peloCriador)) : '0'}</td></tr>`).join('')}</tbody></table></div>`;
  h += `<p class="nota">Unidade: ${fmtN(JL.homologados.length)} homologado(s) no período (${fmtN(JL.homologCat.parecer)} parecer(es), ${fmtN(JL.homologCat.despDec)} despacho(s)/decisão(ões), ${fmtN(JL.homologCat.embargos)} embargos); ${fmtN(JL.pendentes.length)} aguardando homologação${JL.P.n ? ` (dias úteis desde a assinatura do leigo até a coleta: média ${fmtD(JL.P.media)}, mais antiga ${fmtD(JL.P.max)})` : ''}; ${fmtN(JL.semMag.length)} juntado(s) sem magistrado; ${fmtN(JL.excluidas.length)} excluída(s); ${fmtN(JL.rascunho.length)} em rascunho.` +
    (JL.pendSitDif.length ? ` ${fmtN(JL.pendSitDif.length)} parecer(es) aguardando homologação em processo fora da situação “MOVIMENTO - AGUARDA SENTENÇA” (o Manual, item 11.2, informa que o sistema só permite a assinatura do magistrado nessa situação): ${lp('jlSit', JL.pendSitDif.map((y) => y.p))}.` : '') +
    (JL.peloCriador ? ` <b>${fmtN(JL.peloCriador)} dos homologados</b> são minutas do modelo do juiz leigo juntadas com a assinatura do magistrado em que o juiz leigo aparece só como criador (coluna “Usuário”), e não como assinante efetivo; foram contadas como atos homologados do juiz leigo (critério da CGJ) e estão discriminadas na última coluna.` : '') +
    (JL.soCriador.length ? ` ${fmtN(JL.soCriador.length)} minuta(s) do modelo do juiz leigo juntada(s) com assinatura do magistrado têm como criador um usuário que não foi identificado como juiz leigo: ${lp('jlSC', JL.soCriador.map((y) => y.p))}; não foram somadas a nenhum leigo.` : '') +
    (JL.pelaDica ? ` Em ${fmtN(JL.pelaDica)} minuta(s), a célula “Assinante efetivo” mostra só um código e o juiz leigo foi identificado pelo nome no texto da dica (tooltip) da célula.` : '') +
    (JL.semLeigo.length ? ` <b>${fmtN(JL.semLeigo.length)} minuta(s) dos tipos do juiz leigo sem juiz leigo entre os assinantes efetivos lidos</b>${JL.colunaCriador ? ' nem como criador' : ' (a tela não ofereceu a coluna do criador)'}: ${lp('jlSL', JL.semLeigo.map((y) => y.p))}. Não estão somadas aos homologados do leigo. Na dica (tooltip) da célula “Assinante efetivo”: ${esc(Object.entries(JL.blocosDicaSemLeigo).map(([k, v]) => `${fmtN(v)} com ${k}`).join('; ') || '—')}. Para conferir, abra uma delas na Área de Trabalho de Minutas e passe o mouse sobre a coluna “Assinante efetivo”.` : '') +
    ' Aguardando homologação: só aparecem as minutas com assinatura no período pesquisado; minuta assinada pelo leigo antes do início do período e ainda não homologada não é lida.</p>';
  const EX = LC.externos;
  if (EX) h += `<p class="nota"><b>Eventos de usuários externos</b> (Relatório da Movimentação com “Eventos de Usuário Externos”, sem os internos): ${EX.ok ? `${fmtN(EX.totalEventos)} evento(s) de ${fmtN(EX.tiposEvento)} tipo(s); ${fmtN((EX.porUsuario || []).filter((u) => u.papel === 'leigo').length)} juiz(es) leigo(s) encontrado(s) nas linhas por usuário.${EX.filtroIgnorado ? ' <span class="tx-crit">O total é igual ao dos usuários internos: o filtro pode não ter sido aplicado; os números não foram usados.</span>' : ''} Inclui eventos de advogados e outras partes externas; só as linhas dos juízes leigos são usadas.` : `<span class="tx-crit">não obtidos</span>: ${esc(EX.motivo || 'sem resposta')}.`}</p>`;
  if (LC.atSemCadastro && LC.atSemCadastro.length) h += `<p class="nota">Assinantes de documentos do juiz leigo que não estão na lista de juízes leigos do painel: ${esc(LC.atSemCadastro.map((x) => x.nome).join('; '))}.</p>`;
  return h;
}
/* ---------- Eventos da interface ---------- */
async function definirPeriodoProd(ini, fim) {
  if (!ini || !fim) return;
  if (ini > fim) [ini, fim] = [fim, ini];
  st.prodPeriodo = { ini, fim };
  const { config = {} } = await chrome.storage.local.get('config');
  config.prodPeriodo = st.prodPeriodo; await chrome.storage.local.set({ config });
  render();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-prod-ini]');
  if (b) definirPeriodoProd(b.dataset.prodIni, b.dataset.prodFim);
  const l = e.target.closest('[data-prodl]');
  if (l) { e.preventDefault(); const [g, i, c] = l.dataset.prodl.split('|'); mostrarListaProd(g, Number(i), c); }
  const ob = e.target.closest('#prodObterListas'); if (ob && !ob.disabled) obterListasProd(ob);
  if (e.target.closest('[data-prodl-fechar]')) { const el = $('#prodLista'); el.hidden = true; el.innerHTML = ''; }
  // v0.56: listas da Área de Trabalho
  const la = e.target.closest('[data-prodat]');
  if (la) { e.preventDefault(); const [g, i, c] = la.dataset.prodat.split('|'); mostrarListaAT(g, Number(i), c); }
  if (e.target.closest('[data-prodat-fechar]')) { const el = $('#prodATLista'); if (el) { el.hidden = true; el.innerHTML = ''; } }
});
document.addEventListener('keydown', (e) => {
  const t = e.target.closest && e.target.closest('.clic-proc[data-prodl]');
  if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const [g, i, c] = t.dataset.prodl.split('|'); mostrarListaProd(g, Number(i), c); }
  const ta = e.target.closest && e.target.closest('.clic-proc[data-prodat]');
  if (ta && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const [g, i, c] = ta.dataset.prodat.split('|'); mostrarListaAT(g, Number(i), c); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'prodIni' || e.target.id === 'prodFim') definirPeriodoProd($('#prodIni').value, $('#prodFim').value);
});
document.addEventListener('DOMContentLoaded', () => {
  const b = document.getElementById('prodApurar'); if (!b) return;
  b.addEventListener('click', async () => {
    const { abaEproc } = await chrome.storage.local.get('abaEproc');
    const per = st.prodPeriodo || periodoPadrao();
    if (!abaEproc) { alertar('Abra o eproc numa aba e clique em “Nova coleta” ou “Abrir último relatório”; depois volte e clique em “Apurar no eproc”.'); return; }
    b.disabled = true; b.textContent = 'Apurando no eproc…';
    chrome.tabs.sendMessage(abaEproc, { tipo: 'produtividade', ini: per.ini, fim: per.fim, pessoas: st.pessoasProd || {} }, (r) => {
      if (chrome.runtime.lastError) alertar('A aba do eproc foi fechada ou recarregada. Abra o eproc, clique em “Abrir último relatório” e tente de novo.');
      else if (r && !r.ok && r.motivo) alertar('Apuração da produtividade: ' + r.motivo);
      b.disabled = false; b.textContent = 'Apurar no eproc';
    });
  });
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.prodProgresso) {
      const p = ch.prodProgresso.newValue, el = document.getElementById('prodProg');
      if (el) el.textContent = p ? (p.fase === 'lista' ? `Lendo a lista de processos movimentados (página ${p.n}/${p.total})…` : p.fase === 'listas' ? `Lendo a lista de processos dos atos judiciais: ${fmtN(p.n)} de ${fmtN(p.total)}…` : p.fase === 'areaTrabalho' ? `Área de Trabalho de Minutas: pesquisa ${fmtN(p.n)} de ${fmtN(p.total)}…` : `Lendo eventos dos processos: ${fmtN(p.n)} de ${fmtN(p.total)}…`) : '';
    }
    if (ch.produtividade && st.coleta) render();
  });
});

/* ---------- v0.56: Área de Trabalho de Minutas (minutas assinadas por assinante efetivo; conclusos com minuta) ---------- */
const ROT_STATUS_FORA_AT = 'anulada, excluída, desanexada, rascunho, para assinar, para conferir, devolvida';
const STATUS_B_AT = ['assinada', 'anexada ao processo'];
const chaveStAT = (t) => norm(t).replace(/\s*\/\s*/g, '/').replace(/\s*-\s*/g, ' - ');
const statusContaAT = (s) => !['anulada', 'excluida', 'desanexada', 'rascunho', 'para assinar', 'para conferir', 'devolvida'].includes(chaveStAT(s));
const estatAT = (xs) => { const v = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!v.length) return { n: 0, media: null, mediana: null, max: null };
  return { n: v.length, media: Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10, mediana: v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2, max: v[v.length - 1] }; };
const diasEntreAT = (a, b) => { const x = new Date(a + 'T12:00'), y = new Date(b + 'T12:00'); return y < x ? -1 : diasUteis(x, y); };   // v1.07: dias úteis
// v1.23: Manual do Juiz Leigo (TJPR, eproc 9.19.5, 21/08/2026). O juiz leigo é usuário externo (perfil “Juiz Leigo JE”); usa
// três modelos de minuta (PARECER DO JUIZ LEIGO = projeto de sentença; DESPACHO/DECISÃO - JUIZ LEIGO; EMBARGOS DECLARAÇÃO -
// JUIZ LEIGO), que recebem duas assinaturas: primeiro a do juiz leigo, depois a do magistrado, que homologa. Com a assinatura do
// magistrado, a minuta fica “Anexada ao processo”, com os dois como assinantes efetivos, e a “Data do status” é a data da
// homologação (item 16). A não homologação é feita pela exclusão da minuta (item 13.2); a alteração do conteúdo pelo gabinete
// retira a assinatura do juiz leigo e devolve a minuta a “Rascunho” (itens 7 e 12.2).
// v1.24: depois de anexada, a minuta segue para o diário eletrônico (“Enviada/Disponibilizada no diário eletrônico”, “Publicada”): continua juntada
// v1.26: forma da dica sem nomes (palavras → A, dígitos → 9, quebra de linha → ⏎), para o diagnóstico
const mascaraDicaAT = (t) => String(t || '').replace(/[A-Za-zÀ-ÿ]+/g, 'A').replace(/\d/g, '9').replace(/\n/g, ' ⏎ ').replace(/[ \t]+/g, ' ').trim().slice(0, 90);
const juntadaAT = (s) => /anexad|diario|disponibiliz|publicad/.test(chaveStAT(s));
const catLeigoAT = (t) => { const k = norm(t || ''); return /parecer/.test(k) ? 'parecer' : /embarg/.test(k) ? 'embargos' : /despach|decis/.test(k) ? 'despDec' : 'outro'; };
const ROT_CAT_JL = { parecer: 'Parecer (projeto de sentença)', despDec: 'Despacho/decisão do juiz leigo', embargos: 'Embargos de declaração do juiz leigo', outro: 'Outro documento do juiz leigo' };
function novoJL(AT, ap) {
  return { ini: ap.ini, fim: ap.fim, tipos: ((AT.tipos || {}).leigo || []).filter(ehTipoLeigo), falhou: AT.leigoFalhou || 0, porLeigo: new Map(), porMag: new Map(),
    homologados: [], depoisDoPeriodo: [], pendentes: [], semMag: [], excluidas: [], rascunho: [], semLeigo: [], soCriador: [], outros: [], total: 0,
    colunaCriador: (AT.colunaCriador || []).length > 0 || (AT.colunas || []).some((h) => /criador|^usu[aá]rio$/i.test(h)), formas: {}, partes: {}, formasDica: {}, pelaDica: 0, peloCriador: 0,
    // v1.27: diagnóstico das minutas sem juiz leigo entre os assinantes — colunas da tela, criador, assinante indicado e quantas pessoas a dica lista
    colunasTela: AT.colunas || null, cr: {}, crSemLeigo: {}, formasCr: {}, formasInd: {}, blocosDicaSemLeigo: {}, indSemLeigo: {} };
}
function registrarLeigoAT(JL, e, ps, hoje, pessoa, daDica) {
  if (e.t && !ehTipoLeigo(e.t)) return;
  JL.total++;
  if (e.fa) { const k = e.fa + (e.ea ? ' ‖ ' + e.ea : ''); JL.formas[k] = (JL.formas[k] || 0) + 1; }   // forma da célula de assinantes (só letras/dígitos mascarados), para o diagnóstico
  JL.partes[String(e.na ?? (e.a || []).length)] = (JL.partes[String(e.na ?? (e.a || []).length)] || 0) + 1;
  if (e.dn) { const f = mascaraDicaAT(e.dn); JL.formasDica[f] = (JL.formasDica[f] || 0) + 1; }
  const cat = catLeigoAT(e.t), sk = chaveStAT(e.s), mags = ps.filter((x) => x.papel === 'magistrado');
  let leigos = ps.filter((x) => x.papel !== 'magistrado'), pelaDica = false;
  // v1.26: a célula mostra um só código, mas a dica (tooltip) traz os nomes dos assinantes: juiz leigo identificado pelo nome na dica
  if (!leigos.length && daDica && e.dn) { const nl = daDica(e.dn); if (nl.length) { leigos = nl.map((n) => ({ cod: 'nome:' + n, nome: n, papel: 'leigo', semNome: false })); pelaDica = true; JL.pelaDica++; } }
  // v1.24: criador da minuta (no juiz leigo, quem elabora o parecer — Manual, item 6.2), quando a coluna existe
  // v1.27: criador sem papel conhecido, mas com o nome de um juiz leigo do painel no texto da célula → juiz leigo
  const crTodos = (e.cr || []).map((c) => { const x = pessoa(c); if (!x.papel && daDica) { const nl = daDica(String(c) + ' ' + (x.semNome ? '' : x.nome)); if (nl.length) return { ...x, nome: nl[0], semNome: false, papel: 'leigo' }; } return x; });
  const criadores = crTodos.filter((x) => x.papel !== 'magistrado');
  const papelDe = (xs, semDado) => semDado ? 'sem dado' : !xs.length ? 'vazio' : xs.some((x) => x.papel === 'leigo') ? 'juiz leigo' : xs.some((x) => x.papel === 'magistrado') ? 'magistrado' : 'outro usuário';
  const kCr = e.fc === '(sem coluna)' ? 'sem coluna na tela' : papelDe(crTodos, e.fc == null);
  const conta = (o, k) => { o[k] = (o[k] || 0) + 1; };
  conta(JL.cr, kCr); if (e.fc) conta(JL.formasCr, e.fc); if (e.fi) conta(JL.formasInd, e.fi);
  const item = { p: e.p || '—', cat, t: e.t || '', st: e.s, ds: e.ds || null, dc: e.dc || null, sp: e.sp || '', pelaDica, ass: (pelaDica ? [...ps, ...leigos] : ps).map((x) => ({ nome: x.nome, papel: x.papel || 'não identificado', semNome: x.semNome })) };
  const quem = (x) => { let k = x.cod;
    // v1.26: o mesmo juiz leigo identificado pelo código numa minuta e pelo nome da dica em outra fica numa só linha
    if (!JL.porLeigo.has(k) && x.nome && !x.semNome) { const ja = [...JL.porLeigo.values()].find((y) => y.nome && !y.semNome && mesmoNome(y.nome, x.nome)); if (ja) k = ja.cod; }
    if (!JL.porLeigo.has(k)) JL.porLeigo.set(k, { cod: k, nome: x.nome, papel: x.papel, semNome: x.semNome, soCriador: 0, peloCriador: 0, homolog: { parecer: 0, despDec: 0, embargos: 0, outro: 0 }, homologTotal: 0, depois: 0, pend: 0, pendDias: [], semMag: 0, excluidas: 0, rascunho: 0, procs: new Set(), itens: [] }); return JL.porLeigo.get(k); };
  // v1.28 (critério informado pela CGJ): parecer/despacho/embargos do modelo do juiz leigo, juntado com a assinatura do magistrado,
  // em que o juiz leigo aparece só como criador (coluna “Usuário”) também é ato homologado do juiz leigo — contado com os demais,
  // e informado em separado (“dos quais, leigo só como criador”)
  let peloCriador = false;
  if (!leigos.length && juntadaAT(e.s) && statusContaAT(e.s) && mags.length) { const cl = criadores.filter((x) => x.papel === 'leigo'); if (cl.length) { leigos = cl; peloCriador = true; } }
  item.peloCriador = peloCriador;
  let destino;
  if (/exclu/.test(sk)) destino = 'excluidas';
  else if (sk === 'rascunho') destino = 'rascunho';
  else if (!statusContaAT(e.s)) destino = 'outros';
  else if (!leigos.length) destino = juntadaAT(e.s) && mags.length && criadores.length ? 'soCriador' : 'semLeigo';
  else if (juntadaAT(e.s) && mags.length) destino = e.ds && JL.fim && e.ds > JL.fim ? 'depoisDoPeriodo' : 'homologados';
  else if (juntadaAT(e.s)) destino = 'semMag';
  else if (!mags.length) destino = 'pendentes';
  else destino = 'outros';
  if (destino === 'pendentes') item.dias = e.ds ? diasEntreAT(e.ds, hoje) : null;
  item.destino = destino; JL[destino].push(item); if (peloCriador && destino === 'homologados') JL.peloCriador++;
  if (destino === 'semLeigo') { conta(JL.crSemLeigo, kCr); conta(JL.indSemLeigo, papelDe((e.i || []).map(pessoa), e.i == null));
    conta(JL.blocosDicaSemLeigo, e.dn ? String((String(e.dn).match(/\bdata\s*:\s*\d/gi) || []).length) + ' pessoa(s) na dica' : 'sem dica'); }
  // v1.28: criador não identificado como juiz leigo não vira linha do quadro dos leigos (só a lista “a conferir”)
  for (const x of leigos) { const L = quem(x); L.itens.push(item); if (e.p) L.procs.add(e.p);
    if (destino === 'homologados') { L.homolog[cat]++; L.homologTotal++; if (peloCriador) L.peloCriador++; } else if (destino === 'depoisDoPeriodo') L.depois++;
    else if (destino === 'pendentes') { L.pend++; if (item.dias != null && item.dias >= 0) L.pendDias.push(item.dias); }
    else if (destino === 'semMag') L.semMag++; else if (destino === 'excluidas') L.excluidas++; else if (destino === 'rascunho') L.rascunho++; }
  const homMag = juntadaAT(e.s) && statusContaAT(e.s) && mags.length && !(e.ds && JL.fim && e.ds > JL.fim) && !(e.ds && JL.ini && e.ds < JL.ini);
  if (homMag) for (const x of mags) { if (!JL.porMag.has(x.cod)) JL.porMag.set(x.cod, { nome: x.nome, total: 0, cat: { parecer: 0, despDec: 0, embargos: 0, outro: 0 } }); const h = JL.porMag.get(x.cod); h.total++; h.cat[cat]++; }
}
function fecharJL(JL) {
  JL.lista = [...JL.porLeigo.values()].map((x) => Object.assign(x, { nProcs: x.procs.size, P: estatAT(x.pendDias) })).sort((a, b) => b.homologTotal - a.homologTotal || b.pend - a.pend);
  JL.pendentes.sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1));
  JL.homologCat = ['parecer', 'despDec', 'embargos', 'outro'].reduce((o, c) => (o[c] = JL.homologados.filter((x) => x.cat === c).length, o), {});
  JL.P = estatAT(JL.pendentes.map((x) => x.dias));
  // situação do processo das minutas aguardando homologação (a assinatura do parecer pelo magistrado exige “MOVIMENTO - AGUARDA SENTENÇA”, item 11.2)
  JL.pendSitDif = JL.pendentes.filter((x) => x.cat === 'parecer' && x.sp && !/aguarda senten/.test(norm(x.sp)));
}
function calcAreaTrabalho(M) {
  const ap = M.PD && M.PD.ap, AT = ap && ap.areaTrabalho;
  if (!AT) return null;
  // código do usuário → nome e papel: linhas “CÓDIGO - NOME” do Relatório da Movimentação; senão, a dica da própria Área de Trabalho
  const porCod = {};
  for (const u of [...(ap.porUsuario || []), ...((ap.externos && ap.externos.porUsuario) || [])]) { const m = String(u.nomeTela || '').match(/^\s*([A-Za-z]{0,8}\d+)\s*-/); if (m && !porCod[m[1].toUpperCase()]) porCod[m[1].toUpperCase()] = u; }   // v1.28: também os usuários externos (juízes leigos)
  // v1.28: sigla da Lista de Usuários do eproc (tipo “JUIZ LEIGO JE”, “MAGISTRADO”) — identifica o criador da minuta pelo código
  for (const u of ((st.coleta && st.coleta.usuariosTipos && st.coleta.usuariosTipos.usuarios) || [])) { const k = String(u.sigla || '').trim().toUpperCase(); if (!k || porCod[k]) continue;
    const t = norm(u.tipo || '').toLowerCase(); porCod[k] = { nome: u.nome, papel: /leigo/.test(t) ? 'leigo' : /magistrad/.test(t) ? 'magistrado' : '' }; }
  const mags = (M.PS ? M.PS.mags : []).map((m) => m.nome), leigosN = (M.PS ? M.PS.leigos : []).map((m) => m.nome);
  const pessoa = (cod) => { const u = porCod[String(cod).toUpperCase()], nome = u ? u.nome : (AT.nomesDica || {})[cod] || '';
    const mag = (u && u.papel === 'magistrado') || (!!nome && mags.some((n) => mesmoNome(n, nome)));
    const leigo = !mag && ((u && u.papel === 'leigo') || (!!nome && leigosN.some((n) => mesmoNome(n, nome))));   // v1.20
    return { cod, nome: nome || `usuário ${cod}`, semNome: !nome, papel: mag ? 'magistrado' : leigo ? 'leigo' : u && u.papel ? u.papel : '' }; };
  // v1.20: minutas assinadas (status que conta) sem nenhum assinante magistrado — sentença, despacho/decisão e documentos de juiz leigo
  const SM = { leigo: [], outros: [], aConferir: [], pend: [], modeloComum: [], docsLeigo: 0, docsLeigoComMag: 0, tiposLeigo: ((AT.tipos || {}).leigo || []).filter(ehTipoLeigo), leigoFalhou: AT.leigoFalhou || 0 };
  // v1.26: nomes de juízes leigos que aparecem no texto da dica da célula “Assinante efetivo” (comparação sem acentos; todas as palavras do nome)
  const semAc = (t) => norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const contemNome = (txt, nome) => { const a = ' ' + semAc(txt).replace(/[^a-z0-9]+/g, ' ') + ' ', b = semAc(nome).replace(/[^a-z0-9]+/g, ' ').trim(); if (!b) return false;
    if (a.includes(' ' + b + ' ')) return true; const tk = b.split(' ').filter((x) => x.length > 2); return tk.length >= 2 && tk.every((x) => a.includes(' ' + x + ' ')); };
  const nomesLeigoDica = [...new Set([...leigosN, ...[...(ap.porUsuario || []), ...((ap.externos && ap.externos.porUsuario) || [])].filter((u) => u.papel === 'leigo').map((u) => u.nome)].filter(Boolean))];
  const daDicaAT = (dn) => { const v = nomesLeigoDica.filter((n) => contemNome(dn, n)); return v.filter((n, i) => !v.some((o, j) => j < i && mesmoNome(o, n))); };
  const JL = novoJL(AT, ap), hojeAT = (AT.em || new Date().toISOString()).slice(0, 10);   // v1.23
  const atosMagPorProc = new Map();   // processo → datas de assinatura de sentença/despacho/decisão com assinante magistrado
  for (const e of Object.values(AT.registro || {})) {
    if (!statusContaAT(e.s) || !(e.a || []).length || !['sentencas', 'despDec'].includes(e.c) || !e.p) continue;
    if (e.a.some((c) => pessoa(c).papel === 'magistrado')) { if (!atosMagPorProc.has(e.p)) atosMagPorProc.set(e.p, []); atosMagPorProc.get(e.p).push(e.ds || ''); }
  }
  const P = new Map(), fora = {}, semAss = { conta: 0, fora: 0 };
  let alvarasMag = 0, minutasContadas = 0, coassinadas = 0, tiposFora = new Set(AT.tiposNaoContados || []);
  // v0.89: a produtividade conta a Unidade inteira, como a Estatística de Minutas e o Relatório da Movimentação. O filtro de
  // competência excluía as minutas de processos fora dos ativos lidos — em geral já baixados, o que atinge sobretudo as sentenças.
  // Com filtro, só se informa quantas minutas são de processos ativos das competências escolhidas (não altera a contagem).
  const FC = st.coleta && st.coleta.filtroCompetencia; let foraComp = 0, foraOutra = 0, semComp = 0;
  const dentro = { sentencas: 0, despDec: 0 }, unidade = { sentencas: 0, despDec: 0 }, criadasAntes = { sentencas: 0, despDec: 0 }, semCriacao = { sentencas: 0, despDec: 0 };
  for (const e of Object.values(AT.registro || {})) {
    if (e.c === 'leigo' && e.t && !ehTipoLeigo(e.t)) continue;   // v1.22: coleta anterior — tipo sem “leigo” no nome (ex.: “PROJETO DE SÚMULA”) não é documento de juiz leigo
    const conta = statusContaAT(e.s), a = e.a || [];
    // v1.23: documentos do juiz leigo pelo Manual do Juiz Leigo (TJPR): a minuta recebe duas assinaturas — a do juiz leigo e a do
    // magistrado, que homologa. Homologado = assinantes efetivos juiz leigo e magistrado, documento anexado ao processo.
    if (e.c === 'leigo') registrarLeigoAT(JL, e, a.map(pessoa), hojeAT, pessoa, daDicaAT);
    if (conta && a.length && ['sentencas', 'despDec', 'leigo'].includes(e.c)) {
      const ps = a.map(pessoa);
      if (e.c === 'leigo') SM.docsLeigo++;
      if (ps.some((x) => x.papel === 'magistrado')) { if (e.c === 'leigo') SM.docsLeigoComMag++; }
      else {
        const dts = (e.p && atosMagPorProc.get(e.p)) || [];
        const item = { p: e.p || '—', cat: e.c, d: e.t || (e.c === 'sentencas' ? 'Sentença' : e.c === 'leigo' ? 'Documento de juiz leigo' : 'Despacho/decisão'), dt: e.ds ? brIso(e.ds) : null, st: e.s,
          ass: ps.map((x) => ({ nome: x.nome, papel: x.papel || 'não identificado', semNome: x.semNome })),
          // fato verificável, não conclusão: há minuta de sentença/despacho/decisão assinada por magistrado no mesmo processo, na mesma data ou depois
          atoPosteriorMag: dts.some((d) => d && (!e.ds || d >= e.ds)) };
        // v1.23: só o documento já juntado (anexado ao processo) sem magistrado é ato sem assinatura de magistrado. A minuta só
        // assinada (ainda não juntada) é etapa do fluxo: no juiz leigo, aguarda a homologação (Manual, itens 12 e 13).
        if (!juntadaAT(e.s)) { if (e.c !== 'leigo') SM.pend.push(item); }
        else if (ps.some((x) => x.papel === 'leigo')) SM.leigo.push(item); else if (ps.some((x) => x.semNome || !x.papel)) SM.aConferir.push(item); else SM.outros.push(item);
        // modelo comum (sentença, despacho/decisão) assinado por juiz leigo: o Manual manda usar os modelos próprios (item 6.1)
        if (e.c !== 'leigo' && ps.some((x) => x.papel === 'leigo')) SM.modeloComum.push(item);
      }
    }
    if (e.c === 'leigo') continue;   // documentos de juiz leigo não entram na produtividade
    if (!conta) fora[e.s] = (fora[e.s] || 0) + 1; else minutasContadas++;
    if (conta && unidade[e.c] != null) {
      unidade[e.c]++;
      if (!e.dc) semCriacao[e.c]++; else if (ap.ini && e.dc < ap.ini) criadasAntes[e.c]++;
      if (FC) { if (e.p && FC.set.has(e.p)) dentro[e.c]++; else { foraComp++; if (e.p && FC.mapa && FC.mapa[e.p]) foraOutra++; else semComp++; } }
    }
    if (!a.length) { if (conta) semAss.conta++; else semAss.fora++; continue; }
    if (a.length > 1 && conta) coassinadas++;
    const mes = (e.ms || []).slice().sort().slice(-1)[0] || '';
    const b = conta && STATUS_B_AT.includes(chaveStAT(e.s)) && e.dc && e.ds ? diasEntreAT(e.dc, e.ds) : null;
    for (const cod of a) {
      if (!P.has(cod)) P.set(cod, Object.assign(pessoa(cod), { sentencas: 0, despDec: 0, alvaras: 0, alvarasOutros: 0, aux: 0, tit: 0, fora: 0, procs: new Set(), itens: { sentencas: [], despDec: [] }, b: [] }));
      const x = P.get(cod);
      if (!conta) { x.fora++; continue; }
      // v1.00: alvará de levantamento (TPU: Despacho › Expedição de alvará de levantamento, 12548) só conta com assinante magistrado
      let cat = e.c;
      if (cat === 'alvaraLev') { if (x.papel !== 'magistrado') { x.alvarasOutros++; continue; } cat = 'despDec'; x.alvaras++; alvarasMag++; }
      x[cat]++; if (e.j === 'a') x.aux++; else if (e.j === 't') x.tit++;
      if (e.p) x.procs.add(e.p);
      x.itens[cat].push({ p: e.p || '—', d: e.t || (cat === 'sentencas' ? 'Sentença' : 'Despacho/decisão'), dt: e.ds ? deIso(e.ds) : null, st: e.s, mes });
      if (b != null && b >= 0) x.b.push(b);
    }
  }
  const lista = [...P.values()].map((x) => Object.assign(x, { total: x.sentencas + x.despDec, nProcs: x.procs.size, B: estatAT(x.b) })).sort((a, b) => b.total - a.total);
  fecharJL(JL);
  for (const x of lista) { const h = JL.porMag.get(x.cod); x.homolog = h ? h.total : 0; x.homologCat = h ? h.cat : {}; }   // v1.23: homologações
  // v1.24: magistrado só com homologações no período (sem minuta própria) também aparece
  for (const [cod, h] of JL.porMag) if (!lista.some((x) => x.cod === cod)) lista.push(Object.assign(pessoa(cod), { sentencas: 0, despDec: 0, alvaras: 0, alvarasOutros: 0, aux: 0, tit: 0, fora: 0, procs: new Set(), itens: { sentencas: [], despDec: [] }, b: [], total: 0, nProcs: 0, B: estatAT([]), homolog: h.total, homologCat: h.cat }));
  // movimentação (eventos) × minutas assinadas, por magistrado (mesmo nome)
  for (const x of lista) {
    const pm = (M.PD.porMag || []).find((y) => mesmoNome(y.nome, x.nome));
    x.mov = pm ? { sentencas: (pm.sentencas || 0) + (pm.homolog || 0) + (pm.homologOutro || 0), despDec: (pm.decisoes || 0) + (pm.despachos || 0) + (pm.indistintos || 0), embargos: pm.embargos || 0 } : null;
  }
  // indicador A: conclusos com minuta × situação de conclusão do Relatório Geral (coleta) × redistribuição
  const C = AT.conclusos || null, A = { ok: !!(C && C.ok), motivo: C ? C.motivo : 'não consultado', em: C ? C.em : null, processos: ((C && C.processos) || []).filter((x) => !FC || FC.set.has(x.p)).map((x) => ({ ...x, dias: uteisDeCorridos(x.dias) })) };   // v1.07: dias úteis
  if (A.processos.length) {
    A.dias = estatAT(A.processos.map((x) => x.dias));
    const porInd = new Map();
    for (const p of A.processos) { const ind = (p.indPend && p.indPend.length ? p.indPend : p.indTodos) || []; for (const cod of ind.length ? ind : ['']) { const k = cod || '(sem assinante indicado)'; if (!porInd.has(k)) porInd.set(k, { ...(cod ? pessoa(cod) : { nome: k, papel: '' }), ps: [] }); porInd.get(k).ps.push(p); } }
    A.porInd = [...porInd.values()].map((x) => ({ ...x, D: estatAT(x.ps.map((p) => p.dias)) })).sort((a, b) => b.ps.length - a.ps.length);
  }
  const S = M.S, sitConc = S && S.porProc ? [...S.porProc].filter(([, v]) => v.grupo === 'conclusao').map(([p]) => p) : [];
  const setA = new Set(A.processos.map((x) => x.p));
  A.cruz = sitConc.length && C && C.ok ? { sitConc: sitConc.length, comMinuta: sitConc.filter((p) => setA.has(p)), semMinuta: sitConc.filter((p) => !setA.has(p)), soNaArea: [...setA].filter((p) => !sitConc.includes(p)),
    herdadasComMinuta: ((M.TA && M.TA.concHerdadas) || []).filter((x) => setA.has(x.p)).map((x) => x.p) } : null;
  return { ok: AT.ok, motivo: AT.motivo, em: AT.em, ini: ap.ini, fim: ap.fim, lista, mags: lista.filter((x) => x.papel === 'magistrado'), outros: lista.filter((x) => x.papel !== 'magistrado' && (x.total || x.fora)),
    fora, semAss, minutasContadas, coassinadas, alvarasMag, alvarasOutros: lista.reduce((a, x) => a + (x.alvarasOutros || 0), 0), tiposAlvara: (AT.tipos || {}).alvaraLev || [], foraComp, foraOutra, semComp, dentro: FC ? dentro : null, unidade, criadasAntes, semCriacao, filtro: FC ? FC.grupos : null, tiposFora: [...tiposFora], tipos: AT.tipos || {}, periodo: AT.periodo || {}, meses: AT.meses || [], A, filtrosRestaurados: AT.filtrosRestaurados, semMag: SM, JL };
}
// v0.76: produtividade unificada dos magistrados. Fonte principal: Área de Trabalho de Minutas (minutas de sentença e de
// despacho/decisão assinadas no período, por assinante efetivo); os eventos do Relatório da Movimentação ficam só para conferência.
function produtividadeUnificada(M) {
  const AT = M.AT, PD = M.PD;
  if (!AT || !AT.ok || !AT.mags.length) return null;
  // v0.89: a contagem de minutas é da Unidade inteira, então os eventos (também da Unidade) entram na conferência mesmo com filtro
  const evs = ((PD && PD.porMag) || []).filter((x) => x.total), usados = new Set();
  const mov = (pm) => pm ? { sentencas: pm.sentencas || 0, homolog: (pm.homolog || 0) + (pm.homologOutro || 0), decisoes: pm.decisoes || 0, despachos: pm.despachos || 0, indistintos: pm.indistintos || 0, embargos: pm.embargos || 0, iEv: evs.indexOf(pm) } : null;
  const linhas = AT.mags.map((x, i) => { const pm = evs.find((y) => !usados.has(y) && mesmoNome(y.nome, x.nome)); if (pm) usados.add(pm);
    return { nome: x.nome, iAT: i, sentencas: x.sentencas, despDec: x.despDec, proprios: x.total, homolog: x.homolog || 0, total: x.total + (x.homolog || 0), procs: x.nProcs, homologCat: x.homologCat || {}, mov: mov(pm) }; });
  // magistrado com eventos de ato judicial no período e nenhuma minuta assinada na Área de Trabalho (ex.: ato sem minuta)
  for (const pm of evs) if (!usados.has(pm) && pm.papel === 'magistrado' && !pm.filtroIncerto) linhas.push({ nome: pm.nome, iAT: -1, sentencas: 0, despDec: 0, total: 0, procs: 0, semMinuta: true, mov: mov(pm) });
  const soma = (f) => linhas.reduce((a, x) => a + f(x), 0), sm = (k) => soma((x) => (x.mov ? x.mov[k] : 0));
  const tot = { sentencas: soma((x) => x.sentencas), despDec: soma((x) => x.despDec), proprios: soma((x) => x.proprios || 0), total: soma((x) => x.total), homolog: soma((x) => x.homolog || 0), procs: new Set(AT.mags.flatMap((x) => [...x.procs])).size };
  const movTot = linhas.some((x) => x.mov) ? { sentencas: sm('sentencas'), homolog: sm('homolog'), decisoes: sm('decisoes'), despachos: sm('despachos'), indistintos: sm('indistintos'), embargos: sm('embargos') } : null;
  const difPeriodo = Object.values(AT.periodo || {}).some((v) => v.ok === false || (v.total != null && v.total !== v.esperado));
  const mesesFalhos = (AT.meses || []).filter((m) => !m.ok).map((m) => m.mes);
  return { fonte: 'Área de Trabalho de Minutas', ini: AT.ini, fim: AT.fim, linhas, tot, movTot, filtro: AT.filtro, foraComp: AT.foraComp, foraOutra: AT.foraOutra, semComp: AT.semComp, dentro: AT.dentro, unidade: AT.unidade, criadasAntes: AT.criadasAntes, semCriacao: AT.semCriacao, completa: !difPeriodo && !mesesFalhos.length, mesesFalhos,
    itens: { sentencas: AT.mags.flatMap((x) => x.itens.sentencas), despDec: AT.mags.flatMap((x) => x.itens.despDec) } };
}
// v0.89: Área de Trabalho (minutas assinadas no período) × Estatística de Minutas (documentos criados no período e juntados),
// ambas da Unidade inteira. Os critérios de data e de pessoa das duas telas são diferentes; a função mostra os números lado a lado.
function conferenciaEstatistica(PU, MN) {
  if (!PU || !PU.unidade || !MN || !MN.totCat) return null;
  const tc = MN.totCat, est = { sentencas: tc['Sentença'] || 0, despDec: (tc['Despacho/Decisão'] || 0) + (tc['Despacho'] || 0) };
  const at = PU.unidade, dif = { sentencas: at.sentencas - est.sentencas, despDec: at.despDec - est.despDec };
  return { at, est, dif, iguais: !dif.sentencas && !dif.despDec, mags: { sentencas: PU.tot.sentencas, despDec: PU.tot.despDec },
    criadasAntes: PU.criadasAntes || null, semCriacao: PU.semCriacao || null, periodoEst: MN.periodo ? [MN.periodo.ini, MN.periodo.fim] : null };
}
function conferenciaEstatisticaHtml(PU, MN) {
  const C = conferenciaEstatistica(PU, MN);
  if (!C) return '';
  const par = (k, rot) => `${rot}: Área de Trabalho <b>${fmtN(C.at[k])}</b> × Estatística <b>${fmtN(C.est[k])}</b>${C.dif[k] ? ` (diferença de ${fmtN(Math.abs(C.dif[k]))})` : ' ✓'}`;
  const outros = C.mags.sentencas !== C.at.sentencas || C.mags.despDec !== C.at.despDec;
  const ca = C.criadasAntes, sc = C.semCriacao;
  return ` <b>Conferência com a Estatística de Minutas</b> (Unidade inteira${C.periodoEst ? `, ${esc(C.periodoEst[0])} a ${esc(C.periodoEst[1])}` : ''}): ${par('sentencas', 'sentenças')}; ${par('despDec', 'despachos/decisões')}.` +
    (outros ? ` Nos cartões, só os assinantes reconhecidos como magistrado (${fmtN(C.mags.sentencas)} sentença(s) e ${fmtN(C.mags.despDec)} despacho(s)/decisão(ões)); a conferência usa todos os assinantes.` : '') +
    (C.iguais ? '' : ` As duas telas não usam o mesmo critério: a Estatística de Minutas filtra pela <b>data de criação</b> da minuta e conta o documento juntado ao processo, atribuído a quem o criou; a Área de Trabalho filtra pela <b>data da assinatura</b> e atribui ao assinante efetivo.` +
      (ca && (ca.sentencas || ca.despDec) ? ` Das minutas contadas na Área de Trabalho, ${fmtN(ca.sentencas)} sentença(s) e ${fmtN(ca.despDec)} despacho(s)/decisão(ões) foram criadas antes do início do período: entram na Área de Trabalho e não na Estatística.` : '') +
      (sc && (sc.sentencas || sc.despDec) ? ` ${fmtN(sc.sentencas + sc.despDec)} minuta(s) sem data de criação na tela.` : '') +
      ` Minutas criadas no período e assinadas depois do fim do período entram só na Estatística; essa quantidade não é lida pela extensão.`);
}
// v1.20: atos assinados sem magistrado (sobretudo os assinados só por juiz leigo) — destaque
const ehTipoLeigo = (t) => /leigo/i.test(String(t || ''));   // v1.22
const ROT_CAT_SM = { sentencas: 'Sentença', despDec: 'Despacho/decisão', leigo: 'Documento de juiz leigo' };
function htmlSemAssinaturaMag(AT, lp) {
  const S = AT.semMag; if (!S) return '';
  const tab = (xs, k) => `<div class="sx"><table><thead><tr><th>Processo</th><th>Tipo</th><th>Documento</th><th>Assinatura</th><th>Status</th><th>Assinante(s)</th><th>Ato posterior de magistrado no processo (período)</th></tr></thead><tbody>${
    xs.slice(0, 300).map((x) => `<tr><td class="mono">${esc(x.p)}</td><td>${ROT_CAT_SM[x.cat] || ''}</td><td>${esc(x.d)}</td><td>${esc(x.dt || '—')}</td><td>${esc(x.st)}</td><td>${x.ass.map((a) => `${esc(a.nome)} <span class="tag">${esc(a.papel)}</span>`).join('<br>')}</td><td>${x.atoPosteriorMag ? 'sim' : '<b>não</b>'}</td></tr>`).join('')}</tbody></table></div>` +
    `<p class="nota">${lp(k, [...new Set(xs.map((x) => x.p).filter((p) => p !== '—'))], 'processos')}</p>`;
  let h = '';
  const ver = S.tiposLeigo.length ? `Tipos de documento de juiz leigo pesquisados: ${esc(S.tiposLeigo.join(', '))} (${fmtN(S.docsLeigo)} assinado(s) no período, ${fmtN(S.docsLeigoComMag)} com assinatura também de magistrado). A minuta do juiz leigo só assinada por ele, ainda não anexada, aguarda a homologação: está no quadro dos juízes leigos, não aqui.` : 'A tela não oferece tipo de documento próprio de juiz leigo; foram verificadas as minutas de sentença e de despacho/decisão.';
  if (S.leigo.length) {
    const c = (cat) => S.leigo.filter((x) => x.cat === cat).length, semPost = S.leigo.filter((x) => !x.atoPosteriorMag).length;
    h += `<div class="aviso"><b>Irregularidade: ${fmtN(S.leigo.length)} ato(s) anexado(s) ao processo com assinatura só de juiz leigo, sem assinatura de magistrado</b> — ${fmtN(c('sentencas'))} sentença(s), ${fmtN(c('despDec'))} despacho(s)/decisão(ões) e ${fmtN(c('leigo'))} documento(s) de juiz leigo; ${fmtN(semPost)} sem minuta de sentença/despacho/decisão assinada por magistrado no mesmo processo, na mesma data ou depois, dentro do período. Fonte: assinante efetivo na Área de Trabalho de Minutas. Conferir cada caso no eproc (assinaturas da minuta e eventual homologação por ato separado do magistrado).</div>` + tab(S.leigo, 'atSmLeigo');
  }
  if (S.outros.length) h += `<div class="aviso"><b>${fmtN(S.outros.length)} sentença(s)/despacho(s)/decisão(ões) anexado(s) ao processo sem assinatura de magistrado</b> (assinantes identificados com outro papel). Conferir no eproc.</div>` + tab(S.outros, 'atSmOutros');
  if ((S.modeloComum || []).length) h += `<p class="nota"><b>${fmtN(S.modeloComum.length)} minuta(s) de modelo comum (sentença ou despacho/decisão) assinada(s) por juiz leigo.</b> O Manual do Juiz Leigo (item 6.1) torna obrigatório o uso dos modelos próprios do leigo (PARECER DO JUIZ LEIGO, DESPACHO/DECISÃO - JUIZ LEIGO, EMBARGOS DECLARAÇÃO - JUIZ LEIGO).</p>` + tab(S.modeloComum, 'atSmModelo');
  if ((S.pend || []).length) h += `<p class="nota">${fmtN(S.pend.length)} minuta(s) de sentença ou despacho/decisão assinada(s), ainda não anexada(s) ao processo, sem assinatura de magistrado (status diferente de “Anexada ao processo”; não é ato juntado).</p>` + tab(S.pend, 'atSmPend');
  if (S.aConferir.length) h += `<p class="nota"><b>${fmtN(S.aConferir.length)} minuta(s) sem assinante reconhecido como magistrado</b>, com assinante sem nome ou sem papel identificado: pode ser magistrado não reconhecido. Conferir no eproc.</p>` + tab(S.aConferir, 'atSmConf');
  h += `<p class="nota"><b>Atos sem assinatura de magistrado:</b> ${S.leigo.length + S.outros.length + S.aConferir.length ? '' : 'nenhuma minuta de sentença, despacho/decisão ou de juiz leigo anexada ao processo no período sem assinante magistrado. '}${ver}${S.leigoFalhou ? ` <span class="tx-crit">A pesquisa dos documentos de juiz leigo não respondeu em ${fmtN(S.leigoFalhou)} mês(es).</span>` : ''}</p>`;
  return h;
}
function htmlAreaTrabalho(AT) {
  if (!AT) return '';
  st.listas = st.listas || {};
  const lp = (k, ps, rot) => { st.listas[k] = ps; return ps.length ? `<button type="button" class="btn btn-s btn-sec" data-copiar="${k}">${rot || fmtN(ps.length)} · copiar</button>` : '0'; };
  const conf = Object.entries(AT.periodo).map(([c, v]) => `${c === 'sentencas' ? 'sentenças' : c === 'alvaraLev' ? 'alvarás de levantamento' : c === 'leigo' ? 'documentos de juiz leigo' : 'despachos/decisões'}: tela ${v.total != null ? fmtN(v.total) : '—'} × lidas ${fmtN(v.esperado)}${v.total != null && v.total !== v.esperado ? ' <span class="tx-crit">(diferença)</span>' : ' ✓'}`).join(' · ');
  const falhas = AT.meses.filter((m) => !m.ok).map((m) => m.mes);
  const cel = (g, i, c, v) => v ? `<a href="#" class="lk-proc" data-prodat="${g}|${i}|${c}" title="Ver a lista de processos">${fmtN(v)}</a>` : '0';
  st.prodAT = { m: AT.mags, o: AT.outros };
  const linha = (g) => (x, i) => `<tr><td>${esc(x.nome)}${x.semNome ? ' <span class="tag">nome não identificado</span>' : ''}</td><td class="r"><b>${cel(g, i, 'sentencas', x.sentencas)}</b></td><td class="r">${cel(g, i, 'despDec', x.despDec)}</td><td class="r"><b>${fmtN(x.total)}</b></td><td class="r">${fmtN(x.nProcs)}</td>
    <td class="r">${x.aux || x.tit ? `${fmtN(x.tit)} / ${fmtN(x.aux)}` : '—'}</td><td class="r">${x.B.n ? `${fmtD(x.B.media)} · ${fmtD(x.B.mediana)}` : '—'}</td>
    <td class="r">${x.mov ? `${fmtN(x.mov.sentencas)} / ${fmtN(x.mov.despDec + x.mov.embargos)}` : '—'}</td><td class="r">${fmtN(x.fora)}</td></tr>`;
  const cab = `<thead><tr><th>Assinante efetivo</th><th class="r">Sentenças</th><th class="r">Despachos/decisões</th><th class="r">Total de minutas</th><th class="r">Processos</th><th class="r" title="Pela coluna “Juízo Processo”">Titular / Juízo Auxiliar</th><th class="r" title="Da criação da minuta à data do status (assinada ou anexada)">Criação → assinatura (média · mediana)</th><th class="r" title="Eventos do Relatório da Movimentação no mesmo período: julgamentos (inclui homologatórias) / decisões, despachos e embargos">Movimentação: sentenças / demais atos</th><th class="r" title="${ROT_STATUS_FORA_AT}">Não contadas (status)</th></tr></thead>`;
  const A = AT.A;
  let h = `<h3 class="sub" style="margin-top:18px">Área de Trabalho de Minutas — minutas assinadas no período (fonte principal da produtividade dos magistrados; detalhamento)</h3>
    <p class="nota">Fonte: Minutas › Área de Trabalho do eproc, consultada em ${AT.em ? new Date(AT.em).toLocaleString('pt-BR') : '—'} (somente pesquisa; ao final, a tela voltou aos filtros originais${AT.filtrosRestaurados === false ? ' — <b>não foi possível confirmar</b>' : ''}). Filtro do histórico “Assinar minuta” no período ${brIso(AT.ini)} a ${brIso(AT.fim)}, tipos de sentença (${esc((AT.tipos.sentencas || []).join(', ') || '—')}) e de despacho/decisão (${esc((AT.tipos.despDec || []).join(', ') || '—')}), todos os status e também as minutas bloqueadas. Cada minuta conta uma vez, no mês da sua última assinatura, para cada assinante efetivo (coassinadas: ${fmtN(AT.coassinadas)}). Não contam os status: ${ROT_STATUS_FORA_AT}.${AT.tiposFora.length ? ` Tipos fora da contagem: ${esc(AT.tiposFora.join(', '))}.` : ''} Conferência do período: ${conf || '—'}.${falhas.length ? ` <span class="tx-crit">Sem resposta em: ${esc(falhas.join(', '))}.</span>` : ''}</p>`;
  h += htmlSemAssinaturaMag(AT, lp);
  h += AT.mags.length ? `<div class="sx"><table>${cab}<tbody>${AT.mags.map(linha('m')).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum assinante reconhecido como magistrado nas minutas assinadas do período.</p>';
  h += `<p class="nota">Leitura: a <b>Área de Trabalho</b> conta minutas assinadas (data da assinatura, assinante efetivo); o <b>Relatório da Movimentação</b> conta eventos lançados (data do evento, usuário que lançou). Diferenças entre as duas colunas são esperadas quando uma minuta gera mais de um evento, quando o evento é lançado em outra data ou por outro usuário, ou em atos sem minuta. Diferença grande merece conferência no eproc — clique no número para ver a lista de processos.</p>`;
  if (AT.outros.length) h += `<details style="margin-top:8px"><summary>Outros assinantes efetivos (não reconhecidos como magistrado): ${fmtN(AT.outros.length)}</summary><div class="in"><p class="nota">Não somados à produtividade dos magistrados. Se for magistrado (ex.: substituto ou em colaboração), confira no eproc.</p><div class="sx"><table>${cab}<tbody>${AT.outros.map(linha('o')).join('')}</tbody></table></div></div></details>`;
  // v1.00: alvará de levantamento (TPU: Despacho › Expedição de alvará de levantamento, 12548)
  if (AT.tiposAlvara && AT.tiposAlvara.length) h += `<p class="nota"><b>Alvará de levantamento</b> (tipo(s) de documento: ${esc(AT.tiposAlvara.join(', '))}): na TPU do CNJ, “Expedição de alvará de levantamento” é movimento do grupo Magistrado (Despacho, código 12548). Por isso a minuta desse tipo assinada por magistrado entra em “Despachos/decisões”: ${fmtN(AT.alvarasMag || 0)} no período. Assinadas por outros usuários (não contadas): ${fmtN(AT.alvarasOutros || 0)}.</p>`;
  if (AT.semAss.conta || AT.semAss.fora) h += `<p class="nota">Minutas sem assinante efetivo na tela: ${fmtN(AT.semAss.conta)} com status que conta e ${fmtN(AT.semAss.fora)} com status que não conta.</p>`;
  h += '<div id="prodATLista" class="lista-procs" hidden></div>';
  // indicador A
  h += `<h3 class="sub" style="margin-top:14px">Processos conclusos com minuta (retrato do dia)</h3>`;
  if (!A.ok && !A.processos.length) h += `<p class="nota">Não obtido: ${esc(A.motivo || 'sem resposta')}.</p>`;
  else {
    h += `<p class="nota">Área de Trabalho filtrada pela situação do processo (CONCLUSÃO, MOVIMENTO-AGUARDA DESPACHO e MOVIMENTO-AGUARDA SENTENÇA, uma pesquisa por situação), em ${A.em ? new Date(A.em).toLocaleString('pt-BR') : '—'}: <b>${fmtN(A.processos.length)}</b> processo(s) com minuta de sentença ou despacho/decisão (qualquer status); dias na situação pela coluna “Nº Dias situação” do eproc — média ${fmtD(A.dias && A.dias.media)}, mediana ${fmtD(A.dias && A.dias.mediana)}, maior ${fmtD(A.dias && A.dias.max)}. ${lp('atConcl', A.processos.map((x) => x.p), 'Copiar números')}${A.ok ? '' : ` <span class="tx-crit">Atenção: ${esc(A.motivo || 'leitura incompleta')}.</span>`}</p>`;
    if (A.porInd && A.porInd.length) h += `<div class="sx"><table><thead><tr><th>Assinante indicado (minuta pendente)</th><th class="r">Processos</th><th class="r">Dias na situação: média</th><th class="r">Mediana</th><th class="r">Maior</th></tr></thead><tbody>${A.porInd.map((x, i) => `<tr><td>${esc(x.nome)}</td><td class="r">${lp('atInd' + i, x.ps.map((p) => p.p), fmtN(x.ps.length))}</td><td class="r"><b>${fmtD(x.D.media)}</b></td><td class="r">${fmtD(x.D.mediana)}</td><td class="r">${fmtD(x.D.max)}</td></tr>`).join('')}</tbody></table></div>`;
    const X = A.cruz;
    if (X) h += `<p class="nota"><b>Cruzamento com a situação lida na coleta</b> (Relatório Geral, ${fmtN(X.sitConc)} processo(s) com situação de conclusão): com minuta na Área de Trabalho ${lp('atCcom', X.comMinuta)} · <b>sem minuta</b> ${lp('atCsem', X.semMinuta)} · com minuta, mas sem situação de conclusão na coleta ${lp('atCso', X.soNaArea)} (a situação pode ter mudado entre a coleta e a apuração).${X.herdadasComMinuta.length ? ` Entre os processos com a última conclusão anterior à redistribuição, ${lp('atCherd', X.herdadasComMinuta)} já têm minuta.` : ''}</p>`;
  }
  return h;
}
function mostrarListaAT(g, i, campo) {
  const x = st.prodAT && st.prodAT[g] && st.prodAT[g][i], el = $('#prodATLista');
  if (!x || !el) return;
  const itens = campo === 'total' ? [...(x.itens.sentencas || []), ...(x.itens.despDec || [])] : x.itens[campo] || [];
  st.listas.prodATLista = [...new Set(itens.map((y) => y.p).filter((p) => p !== '—'))];
  el.hidden = false;
  el.innerHTML = `<div class="lp-cab"><b>${esc(x.nome)} — ${campo === 'sentencas' ? 'sentenças' : campo === 'total' ? 'sentenças, despachos e decisões' : 'despachos/decisões'} (Área de Trabalho)</b>: ${fmtN(itens.length)} minuta(s) em ${fmtN(st.listas.prodATLista.length)} processo(s)
    <button type="button" class="btn btn-s" data-copiar="prodATLista">Copiar números</button> <button type="button" class="btn btn-s btn-sec" data-prodat-fechar="1">Fechar</button></div>
    <div class="sx"><table><thead><tr><th>Processo</th><th>Tipo de documento</th><th>Status</th><th>Data do status</th></tr></thead><tbody>${itens.slice(0, 2000).map((y) => `<tr><td class="mono">${esc(y.p)}</td><td>${esc(y.d)}</td><td>${esc(y.st)}</td><td>${y.dt ? y.dt.toLocaleDateString('pt-BR') : '—'}</td></tr>`).join('')}</tbody></table></div>`;
  el.scrollIntoView({ block: 'nearest' });
}

/* ---------- v1.00: ato do magistrado lançado com movimento de serventuário (TPU do CNJ) ---------- */
// Fonte A (principal): Estatística de Minutas agrupada por Tipo de documento × Evento — documentos de sentença, despacho/decisão e
// embargos assinados/juntados e o movimento com que foram lançados. Fonte B (conferência): linhas da tabela-resumo do Relatório da
// Movimentação de cada usuário magistrado com movimento do grupo Serventuário (PD.servMag), com a lista de processos quando obtida.
const normEvServ = (t) => descEventoNorm(String(t || '').replace(/\s*(Refer\.|\().*$/, ''));
function atosComMovServentuario(min, PD) {
  const PE = min && min.porEvento;
  const R = { fonte: !min ? 'sem apuração' : !PE ? 'não consultada' : PE.ok ? 'ok' : 'falha', motivo: PE && !PE.ok ? (PE.erro || 'a tela não devolveu a tabela') : null,
    serv: [], nid: [], leigo: 0, mag: 0, semEvento: 0, totalJur: 0, servMag: (PD && PD.servMag) || [], periodo: min && min.periodo ? [min.periodo.ini, min.periodo.fim] : null };
  if (PE && PE.ok) for (const l of PE.linhas || []) {
    const cat = categoriaDocMinuta(l.tipo); if (!CAT_JUR_MIN.includes(cat)) continue;
    R.totalJur += l.qtd;
    const ev = String(l.evento || '').trim();
    if (!ev || /^(-|—|sem evento|nenhum|nao informado)$/i.test(norm(ev))) { R.semEvento += l.qtd; continue; }
    const c = classeMovimento(normEvServ(ev));
    if (c === 'mag') R.mag += l.qtd; else if (c === 'leigo') R.leigo += l.qtd;
    else R[c].push({ tipo: l.tipo, cat, evento: ev, qtd: l.qtd });
  }
  const porQ = (a, b) => b.qtd - a.qtd;
  R.serv.sort(porQ); R.nid.sort(porQ);
  R.nServ = R.serv.reduce((a, x) => a + x.qtd, 0); R.nNid = R.nid.reduce((a, x) => a + x.qtd, 0);
  // processos em que o mesmo evento (mesma descrição) foi lançado por usuário magistrado no período (fonte B)
  for (const x of R.serv) { const k = normEvServ(x.evento); const g = R.servMag.find((y) => normEvServ(y.desc) === k); x.procsMag = g ? g.procs : []; }
  R.procsServ = [...new Set(R.serv.flatMap((x) => x.procsMag))];
  return R;
}
function htmlAtosServ(R) {
  if (!R || (R.fonte === 'sem apuração' && !R.servMag.length)) return '';
  st.listas = st.listas || {};
  const cp = (k, ps) => { st.listas[k] = ps; return ps && ps.length ? `<button type="button" class="btn btn-s btn-sec" data-copiar="${k}">${fmtN(ps.length)} · copiar</button>` : '—'; };
  let h = `<h3 class="sub">Atos do magistrado lançados com movimento de serventuário (TPU do CNJ)</h3>`;
  h += `<p class="nota">Na Tabela Processual Unificada do CNJ (Resolução CNJ nº 46/2007; árvore consultada em 05/11/2026, versão de 12/09/2026), sentença (Julgamento), decisão e despacho são movimentos do grupo <b>Magistrado</b>; ato ordinatório, juntada, expedição de documento, intimação, remessa, conclusão, audiência, publicação etc. são do grupo <b>Serventuário</b>. Documento de sentença, despacho ou decisão lançado com movimento de serventuário não entra, neste painel, na contagem de atos do magistrado pelos eventos (Relatório da Movimentação). A Estatística de Minutas informa o tipo do documento e o evento, mas não quem assinou.</p>`;
  if (R.fonte === 'ok') {
    h += `<p class="nota"><b>Fonte:</b> Estatística de Minutas do eproc, agrupada por “Tipo Documento” e “Evento” (documentos assinados/juntados, criados de ${esc((R.periodo || [])[0] || '—')} a ${esc((R.periodo || [])[1] || '—')} — critério de data da própria tela). Documentos de sentença, despacho/decisão e embargos: <b>${fmtN(R.totalJur)}</b> — com movimento do grupo Magistrado ${fmtN(R.mag)} · <b>com movimento de serventuário ${fmtN(R.nServ)}</b> · com evento do juiz leigo ${fmtN(R.leigo)} · evento não identificado pelas regras do painel ${fmtN(R.nNid)} · sem evento ${fmtN(R.semEvento)}.</p>`;
    if (R.serv.length) h += `<div class="sx"><table><thead><tr><th>Tipo de documento</th><th>Evento lançado</th><th class="r">Documentos</th><th class="r" title="Processos em que o mesmo evento foi lançado por usuário magistrado no período (Relatório da Movimentação)">Processos (evento lançado por magistrado)</th></tr></thead><tbody>${R.serv.map((x, i) => `<tr><td>${esc(x.tipo)}</td><td class="ev">${esc(corta(x.evento, 90))}</td><td class="r"><b>${fmtN(x.qtd)}</b></td><td class="r">${cp('servEv' + i, x.procsMag)}</td></tr>`).join('')}</tbody></table></div>`;
    else h += `<p class="ok-box">Nenhum documento de sentença, despacho/decisão ou embargos lançado com movimento de serventuário no período.</p>`;
    if (R.nid.length) h += `<details><summary>Eventos não identificados pelas regras do painel (conferir): ${fmtN(R.nNid)} documento(s)</summary><div class="in"><div class="sx"><table><thead><tr><th>Tipo de documento</th><th>Evento</th><th class="r">Documentos</th></tr></thead><tbody>${R.nid.map((x) => `<tr><td>${esc(x.tipo)}</td><td class="ev">${esc(corta(x.evento, 90))}</td><td class="r">${fmtN(x.qtd)}</td></tr>`).join('')}</tbody></table></div></div></details>`;
  } else h += `<p class="nota">Estatística de Minutas por tipo de documento e evento: ${R.fonte === 'falha' ? `não obtida (${esc(R.motivo || 'sem resposta')})` : 'não consultada nesta apuração (anterior à versão 1.0); faça nova apuração'}.</p>`;
  if (R.servMag.length) h += `<details><summary>Eventos com movimento de serventuário lançados por usuário magistrado (Relatório da Movimentação): ${fmtN(R.servMag.reduce((a, x) => a + x.n, 0))} evento(s)</summary><div class="in"><p class="nota">Linhas do próprio magistrado na tabela-resumo do Relatório da Movimentação (ou eventos dos processos lidos). Esta fonte não distingue o evento lançado manualmente do lançado pelo sistema no momento da assinatura; confira caso a caso.</p><div class="sx"><table><thead><tr><th>Evento</th><th class="r">Eventos</th><th class="r">Processos</th></tr></thead><tbody>${R.servMag.map((x, i) => `<tr><td class="ev">${esc(corta(x.desc, 90))}</td><td class="r">${fmtN(x.n)}</td><td class="r">${cp('servMag' + i, x.procs)}${x.semLista ? ` <small>(lista não obtida para ${fmtN(x.semLista)})</small>` : ''}</td></tr>`).join('')}</tbody></table></div></div></details>`;
  return h;
}

/* ---------- v1.13: despachos × decisões pela TPU (o eproc usa um só tipo de documento, DESPACHO/DECISÃO, para os dois) ---------- */
// A) Unidade: Estatística de Minutas agrupada por Tipo de documento × Evento — cada documento de despacho/decisão com o movimento com
//    que foi lançado, classificado pela TPU (tpuDoEvento). A tela não informa quem assinou; o critério de data é o da criação da minuta.
const CATS_DESPDEC_MIN = ['Despacho/Decisão', 'Despacho'];
const ROT_DD = { despacho: 'Despacho', decisao: 'Decisão', despdec: 'Despacho ou decisão (a TPU não distingue)', sentenca: 'Julgamento (sentença)', embargos: 'Embargos de declaração', outro: 'Outro ato do magistrado (Voto/Cooperação)', leigo: 'Juiz leigo', serv: 'Movimento de serventuário', nid: 'Sem texto correspondente na TPU nem regra do painel', semEvento: 'Sem evento' };
function despDecPeloEvento(min) {
  const PE = min && min.porEvento;
  if (!PE || !PE.ok) return { ok: false, motivo: !min ? 'sem apuração' : !PE ? 'Estatística de Minutas por tipo de documento e evento não consultada (apuração anterior à versão 1.0)' : (PE.erro || 'a tela não devolveu a tabela') };
  const R = { ok: true, periodo: min.periodo ? [min.periodo.ini, min.periodo.fim] : null, total: 0, n: {}, linhas: [] };
  for (const l of PE.linhas || []) {
    if (!CATS_DESPDEC_MIN.includes(categoriaDocMinuta(l.tipo))) continue;
    R.total += l.qtd;
    const ev = String(l.evento || '').trim(), d = normEvServ(ev);
    let c;
    if (!ev || /^(-|—|sem evento|nenhum|nao informado)$/i.test(norm(ev))) c = 'semEvento';
    else { const t = tipoAtoAutor(d, true); c = t && ROT_DD[t] ? t : t === 'homolog' ? 'sentenca' : classeMovimento(d) === 'serv' ? 'serv' : 'nid'; }
    R.n[c] = (R.n[c] || 0) + l.qtd;
    R.linhas.push({ tipo: l.tipo, evento: ev, qtd: l.qtd, c, tpu: c === 'semEvento' ? null : tpuDoEvento(d) });
  }
  R.linhas.sort((a, b) => b.qtd - a.qtd);
  return R;
}
// B) Por magistrado: cada minuta de despacho/decisão assinada (Área de Trabalho) × eventos de despacho/decisão lançados pelo mesmo
//    magistrado no mesmo processo, no período (listas de processos do Relatório da Movimentação). Só quando as listas foram obtidas.
//    Processo com eventos de mais de um tipo, ou sem evento do magistrado, fica em coluna própria (não se escolhe).
function despDecPorMagistrado(PU, PD, AT) {
  if (!PU || !AT || !PD) return null;
  const evs = (PD.porMag || []).filter((x) => x.total);
  return PU.linhas.filter((x) => x.iAT >= 0 && x.despDec).map((x) => {
    const mins = ((AT.mags[x.iAT] || {}).itens || {}).despDec || [];
    const ev = x.mov && x.mov.iEv >= 0 ? evs[x.mov.iEv] : null;
    const r = { nome: x.nome, minutas: mins.length, comListas: !!(ev && ev.itens), comDatas: false, despacho: 0, decisao: 0, despdec: 0, misto: 0, semEvento: 0, semProcesso: 0, peloDia: 0, peloProcesso: 0,
      procs: { despacho: [], decisao: [], despdec: [], misto: [], semEvento: [] } };
    if (!r.comListas) return r;
    const CAMPOS = { despacho: 'despachos', decisao: 'decisoes', despdec: 'indistintos' };
    // processo → datas dos eventos de cada tipo (v1.14: coluna “Data do Evento” da lista); sem datas, só o processo
    const S = {}; for (const [k, c] of Object.entries(CAMPOS)) { S[k] = new Map(); for (const i of ev.itens[c] || []) { if (!S[k].has(i.p)) S[k].set(i.p, new Set()); if (i.ds) { r.comDatas = true; for (const d of i.ds) S[k].get(i.p).add(d); } } }
    for (const m of mins) {
      if (!m.p || m.p === '—') { r.semProcesso++; continue; }
      const dia = m.dt instanceof Date && !isNaN(m.dt) ? isoDia(m.dt) : null;
      // 1º evento do mesmo magistrado, no mesmo processo, no dia da assinatura da minuta
      let tipos = r.comDatas && dia ? Object.keys(S).filter((k) => S[k].has(m.p) && S[k].get(m.p).has(dia)) : [];
      if (tipos.length) r.peloDia++;
      // 2º sem evento no mesmo dia: qualquer evento do mesmo magistrado no mesmo processo, no período
      else { tipos = Object.keys(S).filter((k) => S[k].has(m.p)); if (tipos.length) r.peloProcesso++; }
      const c = tipos.length === 1 ? tipos[0] : tipos.length ? 'misto' : 'semEvento';
      r[c]++; r.procs[c].push(m.p);
    }
    for (const k of Object.keys(r.procs)) r.procs[k] = [...new Set(r.procs[k])];
    return r;
  });
}
function htmlDespDecTPU(R, PM) {
  if ((!R || !R.ok) && !(PM && PM.length)) return R && R.motivo && R.motivo !== 'sem apuração' ? `<h3 class="sub">Despachos e decisões pela TPU</h3><p class="nota">Divisão pelo evento lançado: ${esc(R.motivo)}. Faça nova apuração.</p>` : '';
  st.listas = st.listas || {};
  const cp = (k, ps) => { st.listas[k] = ps; return ps && ps.length ? ` <button type="button" class="btn btn-s btn-sec" data-copiar="${k}" title="Copiar os números dos ${fmtN(ps.length)} processo(s)">copiar</button>` : ''; };
  let h = `<h3 class="sub">Despachos e decisões: divisão pelo movimento da TPU</h3><p class="nota">O eproc usa um só tipo de documento (DESPACHO/DECISÃO) para os dois atos; a Tabela Processual Unificada do CNJ (Resolução CNJ nº 46/2007) os separa em grupos distintos do Magistrado — <b>Despacho</b> (ex.: 11010 Mero expediente; 15216 Determinação de Citação; 11020 Requisição de Informações) e <b>Decisão</b> (ex.: concessão ou não de liminar/tutela, deferimento, indeferimento, saneamento). A divisão abaixo usa o <b>movimento com que cada documento foi lançado</b>, comparando a descrição do evento com o texto padrão de cada movimento da TPU (critério em “Critérios de contagem”).</p>`;
  if (R && R.ok) {
    const n = R.n, q = (k) => fmtN(n[k] || 0);
    h += `<p class="nota"><b>Unidade inteira — Estatística de Minutas</b> (agrupamento “Tipo Documento” × “Evento”; documentos assinados/juntados, criados de ${esc((R.periodo || [])[0] || '—')} a ${esc((R.periodo || [])[1] || '—')}, critério de data da própria tela; a tela não informa quem assinou): ${fmtN(R.total)} documento(s) de despacho/decisão — <b>despachos ${q('despacho')}</b> · <b>decisões ${q('decisao')}</b>${n.despdec ? ` · despacho ou decisão (a TPU não distingue) ${q('despdec')}` : ''}${n.sentenca ? ` · lançados com movimento de julgamento ${q('sentenca')}` : ''}${n.embargos ? ` · embargos ${q('embargos')}` : ''}${n.serv ? ` · <b>com movimento de serventuário ${q('serv')}</b>` : ''}${n.leigo ? ` · juiz leigo ${q('leigo')}` : ''}${n.outro ? ` · outros ${q('outro')}` : ''}${n.nid ? ` · não identificados ${q('nid')}` : ''}${n.semEvento ? ` · sem evento ${q('semEvento')}` : ''}.</p>`;
    h += `<details><summary>Eventos dos documentos de despacho/decisão (${fmtN(R.linhas.length)} linha(s) da tela)</summary><div class="in"><div class="sx"><table><thead><tr><th>Tipo de documento</th><th>Evento lançado</th><th>Movimento da TPU</th><th>Conta como</th><th class="r">Documentos</th></tr></thead><tbody>${R.linhas.map((x) => `<tr><td>${esc(x.tipo)}</td><td class="ev">${esc(corta(x.evento, 90))}</td><td>${esc(x.c === 'semEvento' ? '—' : rotuloTPU(x.tpu))}</td><td>${esc(ROT_DD[x.c])}</td><td class="r">${fmtN(x.qtd)}</td></tr>`).join('')}</tbody></table></div></div></details>`;
  }
  if (PM && PM.length) {
    const algum = PM.some((x) => x.comListas);
    const semDatas = algum && PM.some((x) => x.comListas && !x.comDatas);
    h += `<p class="nota"><b>Por magistrado — minutas da Área de Trabalho × eventos do mesmo magistrado no mesmo processo.</b> Cada minuta de despacho/decisão assinada é ligada ao evento de despacho ou de decisão que o mesmo magistrado lançou no mesmo processo <b>no dia da assinatura</b> (coluna “Data do Evento” das listas do Relatório da Movimentação); sem evento nesse dia, a qualquer evento do mesmo magistrado no mesmo processo no período. Quando há eventos dos dois tipos, ou nenhum, a minuta fica em coluna própria — o painel não escolhe.${algum ? '' : ` <b>As listas de processos dos eventos ainda não foram obtidas para este período</b>; ${botaoListas()}`}${semDatas ? ` <b>As listas guardadas são anteriores à versão 1.14 e não têm a data de cada evento</b>: a ligação é só pelo processo, o que aumenta a coluna “Mais de um tipo”. ${botaoListas()}` : ''}</p>`;
    if (algum) h += `<div class="sx"><table><thead><tr><th>Magistrado(a)</th><th class="r" title="Minutas de despacho/decisão assinadas (Área de Trabalho)">Minutas</th><th class="r">Despacho</th><th class="r">Decisão</th><th class="r" title="Evento com texto que está nos grupos Decisão e Despacho da TPU">Desp. ou dec. (TPU)</th><th class="r" title="O processo tem eventos de mais de um tipo no período">Mais de um tipo</th><th class="r" title="Nenhum evento de despacho ou decisão do mesmo magistrado no processo, no período (ex.: evento de serventuário, de julgamento, ou lançado por outro usuário)">Sem evento</th><th class="r" title="Minutas ligadas pelo evento do dia da assinatura / só pelo processo">Pelo dia / pelo processo</th></tr></thead><tbody>${PM.map((x, i) => x.comListas ? `<tr><td>${esc(x.nome)}</td><td class="r">${fmtN(x.minutas)}</td><td class="r"><b>${fmtN(x.despacho)}</b>${cp('ddDesp' + i, x.procs.despacho)}</td><td class="r"><b>${fmtN(x.decisao)}</b>${cp('ddDec' + i, x.procs.decisao)}</td><td class="r">${fmtN(x.despdec)}${cp('ddInd' + i, x.procs.despdec)}</td><td class="r">${fmtN(x.misto)}${cp('ddMis' + i, x.procs.misto)}</td><td class="r">${fmtN(x.semEvento)}${cp('ddSem' + i, x.procs.semEvento)}${x.semProcesso ? ` <small>(+${fmtN(x.semProcesso)} sem número de processo)</small>` : ''}</td><td class="r">${x.comDatas ? `${fmtN(x.peloDia)} / ${fmtN(x.peloProcesso)}` : `— / ${fmtN(x.peloProcesso)}`}</td></tr>` : `<tr><td>${esc(x.nome)}</td><td class="r">${fmtN(x.minutas)}</td><td colspan="6" class="vazio">listas de processos dos eventos não obtidas para este magistrado</td></tr>`).join('')}</tbody></table></div>` +
      `<p class="nota">Leitura: “Despacho”/“Decisão” conta a minuta cujo evento correspondente (do mesmo dia; na falta, do mesmo processo no período) é só daquele tipo. É um cruzamento por processo e data: o eproc não liga a minuta ao evento nas telas lidas. Dois atos de tipos diferentes no mesmo processo e no mesmo dia ficam em “Mais de um tipo”.</p>`;
  }
  return h;
}
