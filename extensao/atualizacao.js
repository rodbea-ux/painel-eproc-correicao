// Painel da Unidade - eproc - Correição · aviso de nova versão (só nesta versão).
// Lê, no GitHub, o arquivo público versao.json do repositório da extensão e compara com a versão instalada.
// É só uma leitura: nenhum dado do eproc ou do navegador é enviado. Sem internet ou com o repositório
// indisponível, nada aparece. A verificação é feita ao abrir o painel, no máximo a cada 6 horas.
(() => {
  const REPO = 'rodbea-ux/painel-eproc-correicao';   // dono/repositório no GitHub, preenchido ao gerar a versão Correição
  if (!/^[\w.-]+\/[\w.-]+$/.test(REPO)) return;
  const URL_VERSAO = `https://raw.githubusercontent.com/${REPO}/main/versao.json`;
  const URL_BAIXAR = `https://github.com/${REPO}/archive/refs/heads/main.zip`;
  const URL_GUIA = `https://github.com/${REPO}#como-atualizar`;
  const INTERVALO = 6 * 3600e3;
  const partes = (v) => String(v || '').split('.').map((n) => parseInt(n, 10) || 0);
  const maior = (a, b) => { const x = partes(a), y = partes(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const instalada = chrome.runtime.getManifest().version;
  function mostrar(info) {
    if (!info || !maior(info.versao, instalada) || document.getElementById('avisoAtualizacao')) return;
    const div = document.createElement('div');
    div.id = 'avisoAtualizacao'; div.className = 'aviso'; div.setAttribute('role', 'status');
    div.style.cssText = 'margin:10px auto;max-width:1400px';
    const nov = Array.isArray(info.novidades) && info.novidades.length ? `<ul style="margin:6px 0 6px 18px">${info.novidades.slice(0, 6).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
    div.innerHTML = `<b>Nova versão disponível: ${esc(info.versao)}</b> (instalada: ${esc(instalada)})${info.data ? ` · publicada em ${esc(info.data)}` : ''}.${nov}` +
      `<a class="btn btn-s" href="${URL_BAIXAR}" target="_blank" rel="noopener">Baixar a nova versão</a> <a class="btn btn-s btn-sec" href="${URL_GUIA}" target="_blank" rel="noopener">Como atualizar</a>`;
    const alvo = document.querySelector('main') || document.body;
    alvo.parentNode.insertBefore(div, alvo);
  }
  (async () => {
    try {
      const { atualizacao = {} } = await chrome.storage.local.get('atualizacao');
      if (atualizacao.em && Date.now() - atualizacao.em < INTERVALO) { mostrar(atualizacao.info); return; }
      const r = await fetch(URL_VERSAO, { cache: 'no-store', credentials: 'omit' });
      if (!r.ok) return;
      const info = await r.json();
      if (!info || typeof info.versao !== 'string') return;
      await chrome.storage.local.set({ atualizacao: { em: Date.now(), info: { versao: info.versao, data: info.data || '', novidades: (info.novidades || []).map(String).slice(0, 6) } } });
      mostrar(info);
    } catch (_) { /* sem internet ou repositório indisponível: segue sem aviso */ }
  })();
})();
