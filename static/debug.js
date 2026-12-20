(() => {
  function show(message) {
    let box = document.getElementById('js-debug-error');
    if (!box) {
      box = document.createElement('pre');
      box.id = 'js-debug-error';
      document.body.appendChild(box);
    }
    box.textContent = 'ОШИБКА JAVASCRIPT:\n' + message;
  }

  window.addEventListener('error', event => {
    if (event.target !== window) {
      show('Не удалось загрузить: ' + (event.target.src || event.target.href || 'неизвестный ресурс'));
      return;
    }
    show(event.message + '\n' + event.filename + ':' + event.lineno + ':' + event.colno);
  }, true);

  window.addEventListener('unhandledrejection', event => {
    show(event.reason?.stack || String(event.reason));
  });
})();
