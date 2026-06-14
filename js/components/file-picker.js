window.InputFilePicker = {
  _pathMenu: null,
  _pathMenuResolver: null,

  closePathMenu(value = '') {
    if (this._pathMenu?.remove) this._pathMenu.remove();
    this._pathMenu = null;
    if (this._pathMenuResolver) {
      const resolve = this._pathMenuResolver;
      this._pathMenuResolver = null;
      resolve(value);
    }
  },

  choosePathDialog(trigger, fileDialog = 'select_file', dirDialog = 'select_dump_dir') {
    if (this._pathMenu) {
      this.closePathMenu('');
      return Promise.resolve('');
    }

    this.closePathMenu('');
    return new Promise(resolve => {
      this._pathMenuResolver = resolve;
      const menu = document.createElement('div');
      menu.className = 'path-picker-menu';
      menu.innerHTML = `
        <button type="button" data-dialog="${window.escapeHtml(fileDialog)}">选择文件</button>
        <button type="button" data-dialog="${window.escapeHtml(dirDialog)}">选择文件夹</button>
      `;
      document.body.appendChild(menu);
      this._pathMenu = menu;

      const rect = trigger?.getBoundingClientRect?.() || { left: 16, bottom: 16, width: 96 };
      const width = 142;
      const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.right - width));
      const top = Math.min(window.innerHeight - 96, Math.max(8, rect.bottom + 6));
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;

      const cleanup = value => {
        document.removeEventListener('pointerdown', onOutside, true);
        document.removeEventListener('keydown', onKey, true);
        this.closePathMenu(value);
      };
      const onOutside = event => {
        if (!menu.contains(event.target) && event.target !== trigger) cleanup('');
      };
      const onKey = event => {
        if (event.key === 'Escape') cleanup('');
      };

      menu.querySelectorAll('button').forEach(button => {
        button.onclick = () => cleanup(button.dataset.dialog || '');
      });
      setTimeout(() => {
        document.addEventListener('pointerdown', onOutside, true);
        document.addEventListener('keydown', onKey, true);
      }, 0);
    });
  },

  async choose({
    role,
    inputId,
    dialog = 'select_file',
    options = {},
    onPath = null,
    onInspect = null,
    statusTarget = null
  }) {
    const api = window.AppState.getApi();
    if (!api) return null;

    const resolvedDialog = dialog === 'select_dump_path'
      ? await this.choosePathDialog(document.activeElement, 'select_dump_file', 'select_dump_dir')
      : dialog === 'select_path'
        ? await this.choosePathDialog(document.activeElement, 'select_file', 'select_dump_dir')
      : dialog;
    if (!resolvedDialog || !api[resolvedDialog]) return null;

    const initialPath = inputId ? window.valueOf(inputId) : '';
    const path = resolvedDialog === 'select_dump_file' || resolvedDialog === 'select_dump_dir'
      ? await api[resolvedDialog](initialPath)
      : await api[resolvedDialog]();
    if (!path) return null;

    if (inputId) window.setValue(inputId, path);
    if (typeof onPath === 'function') onPath(path);

    const input = await window.InputManager.register(role, path, options);
    const message = window.InputManager.statusLabel(input);
    const state = input.status === 'invalid' ? 'error' : input.status === 'warning' ? 'warn' : 'idle';
    window.AppState.statusBar(message, state);

    if (statusTarget) {
      const el = document.getElementById(statusTarget);
      if (el) el.innerText = message;
    }
    if (typeof onInspect === 'function') onInspect(input);
    window.AppState.saveConfig();
    return input;
  },

  async inspectExisting({
    role,
    inputId,
    options = {},
    statusTarget = null,
    onInspect = null
  }) {
    const path = inputId ? window.valueOf(inputId) : '';
    if (!path) return null;
    const input = await window.InputManager.register(role, path, options);
    const message = window.InputManager.statusLabel(input);
    const state = input.status === 'invalid' ? 'error' : input.status === 'warning' ? 'warn' : 'idle';
    window.AppState.statusBar(message, state);
    if (statusTarget) {
      const el = document.getElementById(statusTarget);
      if (el) el.innerText = message;
    }
    if (typeof onInspect === 'function') onInspect(input);
    return input;
  }
};
