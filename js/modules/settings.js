window.SettingsModule = {
  init() {
    this.bindEvents();
    this.updateThemeButtons();
  },

  render() {
    const p = window.AppState.params;
    const defaultsStr = Object.keys(p).map(k => `${k}: ${p[k]}`).join('\n');
    const version = window.AppState.getApi() ? '加载中...' : '未知';

    return `
      <div class="settings-page">
        <header class="settings-header card">
          <div>
            <div class="subtle">全局偏好与运行环境</div>
            <h2>设置</h2>
          </div>
          <div class="settings-header-actions">
            <a class="btn settings-manual-link" href="https://huashengmizi.github.io/md-analysis-workbench-manual/manual.html" target="_blank" rel="noopener noreferrer" aria-label="打开项目手册">项目手册</a>
            <button class="btn" id="btn_reset_defaults" type="button">重新加载默认参数</button>
          </div>
        </header>

        <div class="settings-layout">
          <aside class="settings-left stack">
            <section class="card">
              <div class="card-title">
                <span>外观设置</span>
                <span class="subtle">界面显示</span>
              </div>
              <div class="form-row">
                <label>应用主题</label>
                <div class="pill-row">
                  <button class="pill" id="theme_light" type="button">亮色主题</button>
                  <button class="pill" id="theme_dark" type="button">暗色主题</button>
                </div>
              </div>
            </section>

            <section class="card settings-about-card">
              <div class="card-title">
                <span>关于</span>
                <span class="subtle">工作台信息</span>
              </div>
              <div class="settings-about-title">BOP / TAVS 材料缺陷分析工作台</div>
              <div class="settings-about-meta" id="app_version">Version: ${version}</div>
              <div class="settings-about-meta">Python · PyWebView · 3Dmol.js</div>
            </section>

            <details class="card settings-defaults-card">
              <summary>
                <span>默认参数信息</span>
                <small>当前内存状态</small>
              </summary>
              <div class="form-row mt-2">
                <label>参数快照</label>
                <textarea readonly class="settings-defaults-text">${defaultsStr}</textarea>
              </div>
            </details>
          </aside>

          <main class="settings-main stack">
            ${window.UI.renderComputeEnvironmentPanel({
              id: 'settings_compute_environment',
              module: '全局计算环境',
              backendKey: 'backend',
              showSettingsButton: false
            })}

            <section class="card settings-compute-detail">
              <div class="card-title">
                <span>计算设置</span>
                <span class="subtle">路径 / 内存 / 远程环境</span>
              </div>
              <div class="settings-grid">
                <div class="form-row">
                  <label>Python 路径</label>
                  <div class="input-row">
                    <input id="settings_python_path" data-settings-field="python_path" value="${window.escapeHtml(p.python_path || '')}" placeholder="自动使用当前 Python">
                    <button class="btn" id="btn_settings_python_browse" type="button">浏览</button>
                  </div>
                </div>
                <div class="form-row">
                  <label>Numba 缓存目录</label>
                  <div class="input-row">
                    <input id="settings_numba_cache_dir" data-settings-field="numba_cache_dir" value="${window.escapeHtml(p.numba_cache_dir || '')}" placeholder="默认缓存目录">
                    <button class="btn" id="btn_settings_numba_browse" type="button">浏览</button>
                  </div>
                </div>
                <div class="form-row">
                  <label>临时文件目录</label>
                  <div class="input-row">
                    <input id="settings_temp_dir" data-settings-field="temp_dir" value="${window.escapeHtml(p.temp_dir || '')}" placeholder="系统临时目录">
                    <button class="btn" id="btn_settings_temp_browse" type="button">浏览</button>
                  </div>
                </div>
                <div class="form-row">
                  <label>最大内存占用</label>
                  <input id="settings_max_memory_gb" data-settings-field="max_memory_gb" type="number" min="1" step="1" value="${window.escapeHtml(p.max_memory_gb || '')}" placeholder="自动">
                </div>
                <div class="form-row">
                  <label>远程服务器配置</label>
                  <input id="settings_remote_server" data-settings-field="remote_server" value="${window.escapeHtml(p.remote_server || '')}" placeholder="host:port / SSH alias">
                </div>
                <div class="form-row">
                  <label>CUDA 环境信息</label>
                  <input id="settings_cuda_info" data-settings-field="cuda_info" value="${window.escapeHtml(p.cuda_info || '')}" placeholder="未检测">
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-title">
                <span>外部工具</span>
                <span class="subtle">PyMOL 联动</span>
              </div>
              <div class="form-row">
                <label>PyMOL 可执行文件路径</label>
                <div class="input-row">
                  <input id="settings_pymol_path" data-settings-field="pymol_path" value="${window.escapeHtml(p.pymol_path || '')}" placeholder="选择 pymol.exe / PyMOL 启动脚本">
                  <button class="btn" id="btn_settings_pymol_browse" type="button">浏览</button>
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-title">
                <span>环境诊断与日志</span>
                <span class="subtle">记录环境检测输出</span>
              </div>
              <textarea id="settings_env_diagnostics" data-settings-field="env_diagnostics" class="settings-diagnostics" placeholder="记录环境诊断输出">${window.escapeHtml(p.env_diagnostics || '')}</textarea>
            </section>
          </main>
        </div>
      </div>
    `;
  },

  bindEvents() {
    if (window.UI?.bindComputeEnvironmentPanel) window.UI.bindComputeEnvironmentPanel();

    document.querySelectorAll('[data-settings-field]').forEach(field => {
      field.onchange = () => {
        const key = field.dataset.settingsField;
        window.AppState.params[key] = field.type === 'number' && field.value !== '' ? Number(field.value) : field.value;
        window.AppState.saveConfig();
      };
    });

    document.getElementById('theme_light').onclick = () => {
      document.body.setAttribute('data-theme', 'light');
      window.AppState.saveConfig();
      this.updateThemeButtons();
    };

    document.getElementById('theme_dark').onclick = () => {
      document.body.setAttribute('data-theme', 'dark');
      window.AppState.saveConfig();
      this.updateThemeButtons();
    };

    document.getElementById('btn_reset_defaults').onclick = async () => {
      const api = window.AppState.getApi();
      const defs = await api.get_defaults();
      Object.assign(window.AppState.params, defs);
      window.AppState.saveConfig();
      window.switchModule('settings');
      window.AppState.statusBar('参数已重置');
    };

    this.bindPathBrowse('btn_settings_python_browse', 'settings_python_path', 'python_path', 'file');
    this.bindPathBrowse('btn_settings_numba_browse', 'settings_numba_cache_dir', 'numba_cache_dir', 'dir');
    this.bindPathBrowse('btn_settings_temp_browse', 'settings_temp_dir', 'temp_dir', 'dir');

    const pymolBrowse = document.getElementById('btn_settings_pymol_browse');
    if (pymolBrowse) {
      pymolBrowse.onclick = async () => {
        const api = window.AppState.getApi();
        if (!api?.select_file) return;
        const path = await api.select_file();
        if (!path) return;
        window.setValue('settings_pymol_path', path);
        window.AppState.params.pymol_path = path;
        window.AppState.saveConfig();
      };
    }

    const api = window.AppState.getApi();
    if (api && api.get_version) {
      api.get_version().then(v => {
        const el = document.getElementById('app_version');
        if (el) el.innerText = `Version: ${v}`;
      });
    }
  },

  bindPathBrowse(buttonId, inputId, paramKey, type) {
    const button = document.getElementById(buttonId);
    if (!button) return;
    button.onclick = async () => {
      const api = window.AppState.getApi();
      if (!api) return;
      const picker = type === 'dir'
        ? (api.select_output_dir || api.select_project_dir)
        : api.select_file;
      if (!picker) return;
      const path = await picker.call(api);
      if (!path) return;
      window.setValue(inputId, path);
      window.AppState.params[paramKey] = path;
      window.AppState.saveConfig();
    };
  },

  updateThemeButtons() {
    const theme = document.body.getAttribute('data-theme') || 'dark';
    const lightBtn = document.getElementById('theme_light');
    const darkBtn = document.getElementById('theme_dark');

    if (lightBtn) lightBtn.className = `pill ${theme === 'light' ? 'active' : ''}`;
    if (darkBtn) darkBtn.className = `pill ${theme === 'dark' ? 'active' : ''}`;
  },

  destroy() {
    //
  }
};
