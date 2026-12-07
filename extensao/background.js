// Abre (ou reaproveita) a aba do painel e guarda qual aba do eproc fez a coleta.
const PAINEL = chrome.runtime.getURL('painel.html');

function abrirPainel() {
  chrome.tabs.query({ url: PAINEL }, (tabs) => {
    if (tabs && tabs[0]) {
      chrome.tabs.update(tabs[0].id, { active: true });
      chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
      chrome.tabs.create({ url: PAINEL });
    }
  });
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.tipo === 'abrirPainel') {
    if (sender.tab) chrome.storage.local.set({ abaEproc: sender.tab.id });
    abrirPainel();
  }
  if (msg && msg.tipo === 'registrarAba' && sender.tab) {
    chrome.storage.local.set({ abaEproc: sender.tab.id });
  }
});

chrome.action.onClicked.addListener(abrirPainel);
