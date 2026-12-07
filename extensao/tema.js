/* Seletor de tema visual do painel (v0.37; na v0.39 ficam só Lerno e Monera). Só aparência: troca a folha de estilo, não toca nos dados.
   A escolha fica em chrome.storage.local ('tema'). Para comparar novos modelos, basta acrescentar uma entrada em TEMAS. */
const TEMAS = [
  { id: 'lerno', nome: 'Lerno (branco)', css: 'tema-lerno.css' },
  { id: 'monera', nome: 'Monera (escuro)', css: 'tema-monera.css' }
];
const TEMA_PADRAO = 'lerno';   // v0.39: só Lerno (padrão) e Monera; escolhas antigas (Original, CoreDrill) voltam ao padrão
const linksTema = Object.fromEntries(TEMAS.filter((t) => t.css).map((t) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = t.css; l.dataset.tema = t.id; l.media = t.id === TEMA_PADRAO ? 'all' : 'not all';   // media (e não disabled): troca confiável no Chrome
  document.head.appendChild(l); return [t.id, l];
}));
function aplicarTema(id) {
  if (!TEMAS.some((t) => t.id === id)) id = TEMA_PADRAO;
  for (const [k, l] of Object.entries(linksTema)) l.media = k === id ? 'all' : 'not all';
  document.documentElement.dataset.temaVisual = id;
  const sel = document.getElementById('tema'); if (sel) sel.value = id;
  return id;
}
aplicarTema(TEMA_PADRAO);
chrome.storage.local.get('tema').then(({ tema }) => aplicarTema(tema || TEMA_PADRAO));
document.addEventListener('DOMContentLoaded', () => {
  const sel = document.getElementById('tema'); if (!sel) return;
  sel.innerHTML = TEMAS.map((t) => `<option value="${t.id}">${t.nome}</option>`).join('');
  sel.value = document.documentElement.dataset.temaVisual || TEMA_PADRAO;
  sel.addEventListener('change', () => { const id = aplicarTema(sel.value); chrome.storage.local.set({ tema: id }); });
});
