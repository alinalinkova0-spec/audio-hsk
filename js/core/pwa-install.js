import { safeStorage } from '../storage.js?v=13';

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  window.dispatchEvent(new Event('pwa-install-ready'));
});

export function getEffectiveDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const base = `${y}-${m}-${day}`;
  if (safeStorage.getItem('hsk_morning_reset') === '1' && now.getHours() < 6) {
    return `${base}_night`;
  }
  return base;
}

export function getNotifyGooseIcon() {
  const h = new Date().getHours();
  if (h >= 6 && h < 10) return './js/geese/goose_morning.jpg';
  if (h >= 12 && h < 14) return './js/geese/goose_lunch.jpg';
  if (h >= 10 && h < 21) return './js/geese/goose_bonsai.jpg';
  return './js/geese/goose_mood.jpg';
}

export function getInstallBoxHtml() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) return '';
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isRestricted = /YaBrowser|Telegram|VKClient|Instagram|FBAN|FBAV|OKApp/i.test(ua);

  const guideLines = `
    <div style="text-align:left;font-size:13px;line-height:1.45;color:var(--fg);margin-bottom:10px;display:flex;flex-direction:column;gap:6px;">
      <div><b>iPhone (только через Safari):</b> нажми «Поделиться» (квадрат со стрелкой вверх) → «На экран „Домой“».</div>
      <div><b>Android (только через Google Chrome):</b> нажми кнопку ниже или три точки (⋮) → «Установить приложение».</div>
      <div><b>Яндекс Браузер, Telegram или ВК:</b> скопируй ссылку и открой её в Safari или Chrome.</div>
    </div>`;

  if (isRestricted) {
    return `
      <div style="margin-top:8px;padding:12px;border-radius:12px;background:#FFF4E6;border:1px solid #F3D19E;">
        ${guideLines}
        <button class="ghost copy-app-link-btn" style="width:100%;font-size:13px;padding:9px 12px;border-color:#F3D19E;background:#fff;color:#8A4B08;font-weight:700;">Скопировать ссылку для Safari / Chrome</button>
      </div>`;
  }
  if (isIOS) {
    return `
      <div style="margin-top:8px;padding:12px;border-radius:12px;background:#EDF5F0;border:1px solid var(--jade);">
        ${guideLines}
      </div>`;
  }
  return `
    <div style="margin-top:8px;padding:12px;border-radius:12px;background:#EDF5F0;border:1px solid var(--jade);">
      ${guideLines}
      <button class="primary pwa-install-btn" style="width:100%;font-size:14px;padding:10px 14px;">Установить приложение</button>
    </div>`;
}

export function bindInstallActions(root) {
  root.querySelectorAll('.copy-app-link-btn').forEach(btn => {
    btn.onclick = () => {
      const url = location.href.split('#')[0].split('?')[0];
      let copied = false;
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, 99999);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) {}
      if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      btn.textContent = 'Ссылка скопирована! Вставь её в Chrome или Safari';
      if (!btn.nextElementSibling || !btn.nextElementSibling.classList.contains('raw-app-url')) {
        const box = document.createElement('div');
        box.className = 'raw-app-url';
        box.style.cssText = 'margin-top:8px;padding:8px 10px;border-radius:8px;background:#fff;border:1px solid #F3D19E;font-size:13px;font-weight:600;color:#8A4B08;word-break:break-all;user-select:all;text-align:center;';
        box.textContent = url;
        btn.after(box);
      }
    };
  });

  root.querySelectorAll('.pwa-install-btn').forEach(btn => {
    btn.onclick = async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        btn.textContent = '✅ Приложение установлено!';
      } else {
        btn.textContent = 'Нажми три точки (⋮) справа сверху → «Установить приложение»';
      }
    };
  });
}
