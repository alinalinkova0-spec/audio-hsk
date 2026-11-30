import { safeStorage, getSavedEmail, getSavedName, setSavedName, logoutEmail, pushCloudState } from '../storage.js?v=13';

export function getAccountBoxHtml(activeCode) {
  return `
      <div class="box" style="padding:14px;margin-bottom:10px;text-align:left;">
        <h3 style="margin:0 0 6px;font-size:15px;text-align:center;text-transform:uppercase;letter-spacing:0.5px;font-weight:800;">🦆 Никнейм и Гусиный код</h3>
        <p style="margin:0 0 12px;color:var(--muted);font-size:13px;text-align:center;line-height:1.45;">
          Твой гусиный код закреплён за этим устройством — скопируй его и вставь на втором устройстве, чтобы объединить слова и уровень
        </p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div>
            <label for="settingsNameInput" style="display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:4px;">Никнейм (для тебя)</label>
            <div style="display:flex;gap:6px;">
              <input id="settingsNameInput" type="text" readonly placeholder="Введи никнейм" value="${getSavedName()}" style="flex:1;min-width:0;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--border);font-size:15px;background:#FAFBF9;color:var(--fg);">
              <button id="settingsEmailSaveBtn" type="button" class="ghost" title="Изменить никнейм" style="padding:0 13px;font-size:16px;font-weight:700;white-space:nowrap;">✏️</button>
            </div>
          </div>
          <div>
            <label for="settingsEmailInput" style="display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:4px;">🔒 Твой гусиный код (только копирование)</label>
            <div style="display:flex;gap:6px;">
              <input id="settingsEmailInput" type="text" readonly value="${activeCode}" style="flex:1;min-width:0;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1.5px solid var(--jade);font-size:15px;font-weight:800;letter-spacing:0.5px;background:#EDF5F0;color:var(--fg);text-transform:uppercase;cursor:default;">
              <button id="copyGooseCodeBtn" type="button" class="ghost" style="padding:0 12px;font-size:13px;font-weight:700;white-space:nowrap;">Скопировать</button>
            </div>
          </div>
          <button id="settingsLogoutBtn" type="button" class="ghost" style="width:100%;padding:9px 14px;font-size:13px;font-weight:700;color:#B42318;border-color:#F5C2C0;background:#FFF8F8;margin-top:4px;">Выйти из учётной записи</button>
        </div>
        <div id="settingsEmailStatus" style="font-size:13px;color:var(--jade);font-weight:600;margin-top:8px;text-align:center;">
          ${safeStorage.getItem('hsk_last_cloud_sync') ? `Синхронизировано в ${safeStorage.getItem('hsk_last_cloud_sync')} ✓` : ''}
        </div>
      </div>`;
}

export function bindAccountActions(app, getTodayMoodKey) {
  const copyCodeBtn = app.querySelector('#copyGooseCodeBtn');
  if (copyCodeBtn) {
    copyCodeBtn.onclick = async () => {
      const curCode = (app.querySelector('#settingsEmailInput')?.value || '').trim().toUpperCase();
      const st = app.querySelector('#settingsEmailStatus');
      try {
        await navigator.clipboard.writeText(curCode);
        if (st) st.textContent = `Код ${curCode} скопирован ✓`;
      } catch {
        if (st) st.textContent = `Выдели и скопируй код: ${curCode}`;
      }
    };
  }

  const sEmailSave = app.querySelector('#settingsEmailSaveBtn');
  const sNameInput = app.querySelector('#settingsNameInput');
  if (sEmailSave && sNameInput) {
    let isEditingName = false;
    const finishSaveName = async () => {
      const nameVal = (sNameInput.value || '').trim();
      if (nameVal) setSavedName(nameVal);
      isEditingName = false;
      sNameInput.readOnly = true;
      sNameInput.style.background = '#FAFBF9';
      sNameInput.style.borderColor = 'var(--border)';
      sEmailSave.textContent = '✏️';
      sEmailSave.title = 'Изменить никнейм';
      sEmailSave.style.background = '';
      sEmailSave.style.color = '';
      const st = app.querySelector('#settingsEmailStatus');
      if (st) st.textContent = 'Никнейм сохранён ✓';
      if (getSavedEmail()) {
        await pushCloudState().catch(() => {});
      }
    };
    sEmailSave.onclick = async () => {
      if (!isEditingName) {
        isEditingName = true;
        sNameInput.readOnly = false;
        sNameInput.style.background = '#fff';
        sNameInput.style.borderColor = 'var(--jade)';
        sNameInput.focus();
        sNameInput.select();
        sEmailSave.textContent = '✓';
        sEmailSave.title = 'Сохранить никнейм';
        sEmailSave.style.background = '#EDF5F0';
        sEmailSave.style.color = 'var(--jade)';
        return;
      }
      await finishSaveName();
    };
    sNameInput.onkeydown = async e => {
      if (e.key === 'Enter' && isEditingName) {
        e.preventDefault();
        await finishSaveName();
      }
    };
  }

  const logoutBtn = app.querySelector('#settingsLogoutBtn');
  if (logoutBtn) {
    let logoutArmTimer = null;
    logoutBtn.onclick = async () => {
      if (logoutBtn.dataset.armed !== '1') {
        logoutBtn.dataset.armed = '1';
        logoutBtn.style.background = '#FEE4E2';
        logoutBtn.style.borderColor = '#D92D20';
        logoutBtn.textContent = 'Точно выйти? Нажми ещё раз (код сохранён)';
        clearTimeout(logoutArmTimer);
        logoutArmTimer = setTimeout(() => {
          if (document.body.contains(logoutBtn)) {
            logoutBtn.dataset.armed = '0';
            logoutBtn.style.background = '#FFF8F8';
            logoutBtn.style.borderColor = '#F5C2C0';
            logoutBtn.textContent = 'Выйти из учётной записи';
          }
        }, 4000);
        return;
      }

      clearTimeout(logoutArmTimer);
      logoutBtn.disabled = true;
      logoutBtn.textContent = 'Сохраняем и выходим...';
      const code = getSavedEmail();
      if (code) {
        await Promise.race([
          pushCloudState(code).catch(() => {}),
          new Promise(r => setTimeout(r, 1200))
        ]);
      }
      await logoutEmail();
      const keysToClear = [
        'hsk_user_email', 'hsk_user_name', 'hsk_skip_email',
        'hsk_start_lvl', 'hsk_unlocked_lvl', 'hsk_lvl', 'hsk_les',
        'hsk_daily_plan_v1', 'hsk_settings_visited',
        'hsk_force_mood', getTodayMoodKey()
      ];
      keysToClear.forEach(k => {
        safeStorage.removeItem(k);
        try { localStorage.removeItem(k); } catch {}
        try { sessionStorage.removeItem(k); } catch {}
      });
      try {
        if (window.caches) await caches.delete('hsk_state_cache_v1');
      } catch {}
      location.hash = '#/';
      location.reload();
    };
  }
}
