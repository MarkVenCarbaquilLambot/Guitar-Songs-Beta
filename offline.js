'use strict';
(async () => {
  const label = document.getElementById('offline-status');
  try {
    if (!('serviceWorker' in navigator)) throw new Error('Offline caching unavailable.');
    const registration = await navigator.serviceWorker.register('./sw.js');
    const installing = registration.installing;
    if (installing) {
      await new Promise((resolve, reject) => {
        const check = () => {
          if (installing.state === 'activated' || installing.state === 'installed') resolve();
          if (installing.state === 'redundant') reject(new Error('Offline download failed.'));
        };
        installing.addEventListener('statechange', check);
        check();
      });
    }
    await navigator.serviceWorker.ready;
    if (await catalogReady) {
      label.textContent = '';
      label.hidden = true;
    }
  } catch {
    label.textContent = 'Offline copy unavailable. Check storage and reload while online.';
  }
})();
