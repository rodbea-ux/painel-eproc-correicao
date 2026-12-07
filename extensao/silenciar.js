// v0.50: roda no início de cada página do eproc (antes dos scripts da própria página), inclusive dentro de quadros.
// Só age no quadro oculto de consulta do painel (iframe marcado com data-painel-quadro): os avisos (alert) da tela ficam
// guardados num atributo da página, em vez de abrir uma janela que trava a aba; confirmações são respondidas com "Cancelar".
// Nas páginas abertas pelo usuário nada muda.
(function () {
  try {
    let w = window, nosso = false;
    while (w && w !== w.top) { const fe = w.frameElement; if (fe && fe.getAttribute('data-painel-quadro') === '1') { nosso = true; break; } w = w.parent; }
    if (!nosso) return;
  } catch (_) { return; }
  window.alert = function (m) {
    try { const e = document.documentElement, a = e.getAttribute('data-painel-alertas') || ''; e.setAttribute('data-painel-alertas', (a + ' | ' + String(m)).slice(-400)); } catch (_) { /* segue */ }
  };
  window.confirm = function () { return false; };
  window.prompt = function () { return null; };
  window.print = function () {};
  window.open = function () { return null; };
  // v0.83: campos de data com calendário (datetimepicker/jQuery) do formulário de consulta aberto no quadro. O coletor (que não
  // enxerga o jQuery da página) deixa o pedido num atributo e dispara o evento; aqui a data é passada à função do próprio calendário.
  // Só altera o formulário na tela do quadro; nada é enviado.
  document.addEventListener('painel-datas', function () {
    var r = [], e = document.documentElement;
    try {
      var p = JSON.parse(e.getAttribute('data-painel-datas-pedido') || '[]'), $ = window.jQuery;
      p.forEach(function (x) {
        var el = document.getElementsByName(x[0])[0];
        if (!el) { r.push(x[0] + ':ausente'); return; }
        if (!$) { r.push(x[0] + ':sem-jquery'); }
        else {
          var grupo = $(el).closest('.date, .input-group'), feito = false;
          [grupo.length ? grupo : null, $(el)].forEach(function (alvo) {
            if (feito || !alvo || typeof alvo.datetimepicker !== 'function') return;
            try { alvo.datetimepicker('date', x[1]); feito = true; r.push(x[0] + ':calendario' + (alvo === grupo ? '' : '-campo')); } catch (_) { /* tenta o próximo */ }
          });
          if (!feito) r.push(x[0] + (typeof $.fn.datetimepicker === 'function' ? ':erro' : ':sem-calendario'));
        }
        if (el.value !== x[1]) { el.value = x[1]; r.push(x[0] + ':valor-direto'); }
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    } catch (_) { r.push('falha'); }
    e.setAttribute('data-painel-datas', r.join(','));
  });
})();
