window.DataModule = {
  _refreshing: false,

  init() {
    if (!window.AppState.params.history) {
      window.AppState.params.history = [];
    }
    if (!Array.isArray(window.AppState.params.result_manifests)) {
      window.AppState.params.result_manifests = [];
    }
    this.bindEvents();
    this.refreshProjectState({ silent: true });
  },

  render() {
    const p = window.AppState.params;
    const history = p.history || [];
    const projectPath = p.project_path || p.current_project_path || '';
    const project = p.project_summary || null;
    const manifests = Array.isArray(p.result_manifests) ? p.result_manifests : [];
    const currentFrame = this.currentFrameLabel(p);
    const frameTotal = this.frameTotalLabel(manifests);

    return `
      <div class="dashboard-page">
        <section class="dashboard-main">
          <div class="card dashboard-project-card">
            <div class="dashboard-project-icon">项</div>
            <div class="dashboard-project-body">
              <div class="subtle">当前项目</div>
              <div class="dashboard-project-name">${window.escapeHtml(project?.name || this.basename(projectPath) || '未打开项目')}</div>
              <div class="path-text">${window.escapeHtml(projectPath || '选择或创建 project 目录')}</div>
            </div>
            <div class="dashboard-frame-box">
              <div class="subtle">当前工作帧</div>
              <div class="dashboard-frame-value">${window.escapeHtml(currentFrame)} <span>${window.escapeHtml(frameTotal)}</span></div>
              <div class="progress-bar mt-2">
                <div class="progress-fill" style="width:${this.frameProgressPercent(currentFrame, frameTotal)}%"></div>
              </div>
            </div>
            <div class="dashboard-project-actions">
              <div class="input-row">
                <input id="data_project_dir" value="${window.escapeHtml(projectPath)}" placeholder="选择或创建 project 目录">
                <button class="btn" id="btn_project_browse">浏览</button>
              </div>
              <div class="button-row">
                <button class="btn btn-primary" id="btn_project_open">打开项目</button>
                <button class="btn" id="btn_project_create">创建/修复项目结构</button>
                <button class="btn" id="btn_project_refresh">刷新状态</button>
              </div>
            </div>
          </div>

          <div class="dashboard-status-grid">
            ${this.renderDataStatus(project, p)}
            ${this.renderAnalysisStatus(history, manifests)}
            ${this.renderResultAssets(manifests)}
            ${this.renderResourceCard(project, history, manifests)}
          </div>

          <div class="card dashboard-history-card">
            <div class="card-title">
              <span>最近任务运行</span>
              <button class="btn btn-sm" id="btn_clear_history">清空记录</button>
            </div>
            <div class="dashboard-table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>任务类型</th>
                    <th>输入文件 / 参数</th>
                    <th>输出目录</th>
                    <th>状态</th>
                    <th>时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>${this.renderHistoryRows(history)}</tbody>
              </table>
            </div>
          </div>
        </section>

        <aside class="dashboard-workflow">
          ${window.UI.renderComputeStatusPanel({
            id: 'dashboard_compute_environment',
            module: '项目总览',
            backendKey: 'backend',
            compact: true
          })}
          <div class="card">
            <div class="card-title">
              <span>快速工作流</span>
              <span class="subtle">选择要串行执行的分析</span>
            </div>
            ${this.renderWorkflowChoice('bop', 1, '运行 BOP', '结构识别并强制生成 Neighbor List')}
            ${this.renderWorkflowChoice('tavs', 2, '运行 TAVS', '自动接入 BOP 生成的 List')}
            ${this.renderWorkflowChoice('interface', 3, '运行界面标定', '复用同一 Dump 与帧选择')}
            <button class="btn btn-primary w-full mt-2" id="btn_configure_workflow">配置工作流</button>
          </div>
        </aside>
      </div>
    `;
  },

  bindEvents() {
    if (window.UI?.bindComputeEnvironmentPanel) window.UI.bindComputeEnvironmentPanel();

    const clearBtn = document.getElementById('btn_clear_history');
    if (clearBtn) {
      clearBtn.onclick = () => {
        if (confirm('确定清空所有任务记录吗？')) {
          window.AppState.params.history = [];
          window.AppState.saveConfig();
          this.renderIntoCurrentView();
        }
      };
    }

    const browseBtn = document.getElementById('btn_project_browse');
    if (browseBtn) {
      browseBtn.onclick = async () => {
        const api = window.AppState.getApi();
        if (!api || !api.select_project_dir) return;
        const path = await api.select_project_dir();
        if (!path) return;
        window.setValue('data_project_dir', path);
        window.AppState.params.project_path = path;
        window.AppState.params.current_project_path = path;
        window.AppState.saveConfig();
      };
    }

    const createBtn = document.getElementById('btn_project_create');
    if (createBtn) {
      createBtn.onclick = async () => {
        const path = window.valueOf('data_project_dir');
        if (!path) {
          alert('请先选择项目目录。');
          return;
        }
        const api = window.AppState.getApi();
        if (!api || !api.create_project) return;
        const res = await api.create_project(path, this.basename(path) || 'MD Analysis Project');
        await this.applyProjectResponse(res);
      };
    }

    const openBtn = document.getElementById('btn_project_open');
    if (openBtn) {
      openBtn.onclick = async () => {
        const path = window.valueOf('data_project_dir');
        if (!path) {
          alert('请先选择项目目录。');
          return;
        }
        const api = window.AppState.getApi();
        if (!api || !api.open_project) return;
        const res = await api.open_project(path);
        await this.applyProjectResponse(res);
      };
    }

    const refreshBtn = document.getElementById('btn_project_refresh');
    if (refreshBtn) {
      refreshBtn.onclick = () => this.refreshProjectState({ silent: false });
    }

    const scanBtn = document.getElementById('btn_dashboard_scan_results');
    if (scanBtn) {
      scanBtn.onclick = () => this.refreshProjectState({ silent: false });
    }

    this.bindWorkflowChoices();

    document.querySelectorAll('[data-dashboard-nav]').forEach(button => {
      button.onclick = () => window.switchModule(button.dataset.dashboardNav);
    });
  },

  bindWorkflowChoices() {
    const selected = new Set(this.workflowSelections());
    const sync = () => {
      document.querySelectorAll('[data-workflow-choice]').forEach(button => {
        const active = selected.has(button.dataset.workflowChoice);
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
        const state = button.querySelector('.workflow-choice-check');
        if (state) state.textContent = active ? '已选' : '未选';
      });
    };
    document.querySelectorAll('[data-workflow-choice]').forEach(button => {
      button.onclick = () => {
        const id = button.dataset.workflowChoice;
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        window.AppState.params.workflow_steps = ['bop', 'tavs', 'interface'].filter(step => selected.has(step));
        window.AppState.saveConfig();
        sync();
      };
    });
    const configure = document.getElementById('btn_configure_workflow');
    if (configure) {
      configure.onclick = () => {
        if (!selected.size) {
          alert('请至少选择一个分析步骤。');
          return;
        }
        window.AppState.params.workflow_steps = ['bop', 'tavs', 'interface'].filter(step => selected.has(step));
        window.AppState.saveConfig();
        window.switchModule('workflow');
      };
    }
    sync();
  },

  async refreshProjectState({ silent = false } = {}) {
    if (this._refreshing) return;
    const api = window.AppState.getApi();
    if (!api) return;
    this._refreshing = true;
    try {
      if (!silent) window.AppState.statusBar('正在刷新项目状态...', 'running');

      const projectPath = window.valueOf('data_project_dir') ||
        window.AppState.params.project_path ||
        window.AppState.params.current_project_path ||
        '';

      let project = null;
      if (projectPath && api.open_project) {
        const opened = await api.open_project(projectPath);
        if (opened && opened.success) project = opened.project;
      } else if (api.get_current_project) {
        const current = await api.get_current_project();
        if (current && current.success) project = current.project;
      }

      if (project) {
        window.AppState.params.project_path = project.path;
        window.AppState.params.current_project_path = project.path;
        window.AppState.params.project_name = project.name;
        window.AppState.params.project_summary = project;
      }

      if ((project || projectPath) && api.scan_result_manifests) {
        const scanned = await api.scan_result_manifests(project?.path || projectPath);
        if (scanned && scanned.success) {
          window.AppState.params.result_manifests = scanned.results || [];
        }
      }

      window.AppState.saveConfig();
      this.renderIntoCurrentView();
      if (!silent) window.AppState.statusBar('项目状态已刷新', 'idle');
    } catch (e) {
      if (!silent) window.AppState.statusBar(`项目状态刷新失败: ${e}`, 'error');
    } finally {
      this._refreshing = false;
    }
  },

  renderIntoCurrentView() {
    const target = document.getElementById('view-data');
    if (!target) return;
    target.innerHTML = this.render();
    this.bindEvents();
  },

  onShow() {
    this.renderIntoCurrentView();
  },

  renderDataStatus(project, params) {
    const dump = params.dump_path || params.bop_dump || params.tavs_dump || params.interface_dump || '';
    const neighbor = params.neighbor_path || params.tavs_neighbor || '';
    const inputCount = Number(project?.input_count || 0);
    const frame = this.currentFrameLabel(params);
    return `
      <div class="card dashboard-status-card">
        <div class="card-title"><span>数据状态</span><span class="status-dot ${dump || neighbor || inputCount ? 'running' : 'idle'}"></span></div>
        ${this.renderStatusLine('原子 Dump 文件', dump ? '已选择' : '未选择', dump)}
        ${this.renderStatusLine('邻居列表', neighbor ? '已选择' : '未选择', neighbor)}
        ${this.renderStatusLine('项目输入', `${inputCount} 项`, project?.path || '')}
        ${this.renderStatusLine('当前工作帧', frame, '')}
      </div>
    `;
  },

  renderAnalysisStatus(history, manifests) {
    return `
      <div class="card dashboard-status-card">
        <div class="card-title"><span>分析状态</span><span class="status-dot running"></span></div>
        ${this.renderAnalysisLine('BOP 结构识别', this.moduleState('BOP', history, manifests, 'bop'))}
        ${this.renderAnalysisLine('TAVS 空位分析', this.moduleState('TAVS', history, manifests, 'tavs'))}
        ${this.renderAnalysisLine('界面标定', this.moduleState('界面标定', history, manifests, 'interface'))}
        ${this.renderAnalysisLine('3D 分析场景', manifests.length ? '就绪' : '待加载')}
      </div>
    `;
  },

  renderResultAssets(manifests) {
    return `
      <div class="card dashboard-status-card">
        <div class="card-title"><span>结果资产</span><button class="btn btn-sm" data-dashboard-nav="viz">打开</button></div>
        ${this.renderAssetLine('BOP 结果', this.latestManifest(manifests, 'bop'))}
        ${this.renderAssetLine('TAVS 结果', this.latestManifest(manifests, 'tavs'))}
        ${this.renderAssetLine('界面标定结果', this.latestManifest(manifests, 'interface'))}
        ${this.renderAssetLine('3D 场景文件', manifests.length ? { label: `${manifests.length} 个清单` } : null)}
      </div>
    `;
  },

  renderResourceCard(project, history, manifests) {
    const taskCount = history.length;
    const resultCount = Number(project?.result_count || manifests.length || 0);
    const layerCount = manifests.reduce((sum, item) => sum + Number((item.layers || []).length || 0), 0);
    return `
      <div class="card dashboard-status-card">
        <div class="card-title"><span>工作区资源</span><span class="subtle">本地</span></div>
        ${this.renderStatusLine('结果清单', `${manifests.length} 个`, '')}
        ${this.renderStatusLine('结果记录', `${resultCount} 项`, '')}
        ${this.renderStatusLine('图层数量', `${layerCount} 层`, '')}
        ${this.renderStatusLine('任务记录', `${taskCount} 条`, '')}
      </div>
    `;
  },

  workflowSelections() {
    const steps = window.AppState.params.workflow_steps;
    const selected = Array.isArray(steps) ? steps : ['bop', 'tavs'];
    return ['bop', 'tavs', 'interface'].filter(step => selected.includes(step));
  },

  renderWorkflowChoice(id, index, title, subtitle) {
    const active = this.workflowSelections().includes(id);
    return `
      <button class="dashboard-workflow-step workflow-choice ${active ? 'active' : ''}" type="button" data-workflow-choice="${window.escapeHtml(id)}" aria-pressed="${active ? 'true' : 'false'}">
        <span class="dashboard-workflow-index">${index}</span>
        <span class="workflow-choice-main">
          <strong>${window.escapeHtml(title)}</strong>
          <small>${window.escapeHtml(subtitle)}</small>
        </span>
        <span class="workflow-choice-check">${active ? '已选' : '未选'}</span>
      </button>
    `;
  },

  renderWorkflowStep(index, title, subtitle, moduleId, tone) {
    return `
      <button class="dashboard-workflow-step ${window.escapeHtml(tone)}" type="button" data-dashboard-nav="${window.escapeHtml(moduleId)}">
        <span class="dashboard-workflow-index">${index}</span>
        <span>
          <strong>${window.escapeHtml(title)}</strong>
          <small>${window.escapeHtml(subtitle)}</small>
        </span>
        <span class="dashboard-workflow-arrow">›</span>
      </button>
    `;
  },

  renderStatusLine(label, value, title = '') {
    return `
      <div class="dashboard-status-line" title="${window.escapeHtml(title || '')}">
        <span>${window.escapeHtml(label)}</span>
        <strong>${window.escapeHtml(value || '-')}</strong>
      </div>
    `;
  },

  renderAnalysisLine(label, state) {
    const tone = state === '完成' || state === '就绪' ? 'ok' : state === '运行中' ? 'running' : state === '失败' ? 'error' : 'idle';
    return `
      <div class="dashboard-status-line">
        <span>${window.escapeHtml(label)}</span>
        <strong class="dashboard-state ${tone}">${window.escapeHtml(state)}</strong>
      </div>
    `;
  },

  renderAssetLine(label, manifest) {
    const text = manifest ? (manifest.label || manifest.output_dir || '最新') : '待生成';
    return `
      <div class="dashboard-status-line">
        <span>${window.escapeHtml(label)}</span>
        <strong title="${window.escapeHtml(text)}">${window.escapeHtml(manifest ? '最新' : '待生成')}</strong>
      </div>
    `;
  },

  renderHistoryRows(history) {
    if (!history.length) {
      return '<tr><td colspan="6" class="dashboard-empty-row">暂无运行记录。可先运行 BOP、TAVS 或界面标定。</td></tr>';
    }

    return history.slice(0, 8).map((h, i) => {
      const statusClass = h.status === '完成' ? 'ok' : h.status === '失败' ? 'error' : 'running';
      return `
        <tr>
          <td>${window.escapeHtml(h.module || '')}</td>
          <td title="${window.escapeHtml(h.input || '')}">${window.escapeHtml(this.basename(h.input) || h.input || '-')}</td>
          <td title="${window.escapeHtml(h.output || '')}">${window.escapeHtml(this.shortPath(h.output || '-'))}</td>
          <td><span class="dashboard-state ${statusClass}">${window.escapeHtml(h.status || '-')}</span></td>
          <td>${window.escapeHtml(h.time || '')}</td>
          <td>
            <div class="button-row">
              <button class="btn btn-sm" onclick="window.DataModule.openDir('${window.escapeHtml(h.output || '')}')">打开目录</button>
              <button class="btn btn-sm" onclick="window.DataModule.rerun(${i})">重新运行</button>
              ${h.module === 'TAVS' && h.status === '完成' && h.cages_json ? `<button class="btn btn-sm btn-primary" onclick="window.DataModule.viewCages(${i})">查看空位笼</button>` : ''}
              ${h.status === '失败' ? `<button class="btn btn-sm btn-danger" onclick="alert('${window.escapeHtml(h.error || '')}')">查看错误</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },

  moduleState(historyName, history, manifests, manifestModule) {
    const running = history.find(item => item.module === historyName && item.status === '运行中');
    if (running) return '运行中';
    const failed = history.find(item => item.module === historyName && item.status === '失败');
    const done = history.find(item => item.module === historyName && item.status === '完成');
    if (done || this.latestManifest(manifests, manifestModule)) return '完成';
    if (failed) return '失败';
    return '待运行';
  },

  latestManifest(manifests, moduleName) {
    const matches = manifests.filter(item => String(item.module || '').toLowerCase() === moduleName);
    return matches[matches.length - 1] || null;
  },

  currentFrameLabel(params) {
    const raw = params.viz_frame_timestep || params.tavs_dump_timestep || params.interface_frame_list || params.bop_frame_list || '';
    if (!raw) return '-';
    return String(raw).split(/[,\s]+/).filter(Boolean)[0] || '-';
  },

  frameTotalLabel(manifests) {
    const counts = manifests.map(item => Number((item.frames || []).length || item.frame_count || 0)).filter(Boolean);
    const total = counts.length ? Math.max(...counts) : 0;
    return total ? `/ ${total} 帧` : '';
  },

  frameProgressPercent(currentFrame, frameTotal) {
    const current = Number(String(currentFrame).replace(/[^\d.-]/g, ''));
    const total = Number(String(frameTotal).replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) return 0;
    return Math.max(0, Math.min(100, (current / total) * 100));
  },

  async applyProjectResponse(res) {
    if (!res || !res.success) {
      alert(res && res.message ? res.message : '项目操作失败。');
      return;
    }
    const project = res.project;
    if (!project) return;
    window.AppState.params.project_path = project.path;
    window.AppState.params.current_project_path = project.path;
    window.AppState.params.project_name = project.name;
    window.AppState.params.project_summary = project;
    window.setValue('data_project_dir', project.path);
    await this.refreshProjectState({ silent: false });
  },

  basename(path) {
    if (!path) return '';
    return String(path).split(/[\\/]/).pop();
  },

  shortPath(path) {
    const text = String(path || '');
    if (text.length <= 42) return text;
    return `...${text.slice(-39)}`;
  },

  async openDir(dir) {
    if (!dir || dir === '自动生成' || dir === '-') return;
    const api = window.AppState.getApi();
    if (api && api.open_output_dir) await api.open_output_dir(dir);
  },

  rerun(index) {
    const h = window.AppState.params.history[index];
    if (!h) return;
    if (h.module === 'BOP') {
      window.AppState.params.bop_dump = h.input;
      window.AppState.params.dump_path = h.input;
      window.AppState.params.bop_out = h.output;
      window.AppState.params.out_dir = h.output;
      window.switchModule('bop');
    } else if (h.module === 'TAVS') {
      window.AppState.params.tavs_dump = h.input;
      window.AppState.params.tavs_out = h.output;
      window.AppState.params.active_viz_dir = h.output;
      window.AppState.params.viz_dir = h.output;
      if (h.cages_json) window.AppState.params.active_cages_json = h.cages_json;
      window.switchModule('tavs');
    } else if (h.module === '界面标定') {
      window.AppState.params.interface_dump = h.input;
      window.AppState.params.interface_out = h.output;
      window.switchModule('interface');
    }
  },

  viewCages(index) {
    const h = window.AppState.params.history[index];
    if (h && h.cages_json) {
      window.AppState.params.active_cages_json = h.cages_json;
      window.AppState.params.active_viz_dir = h.output;
      window.AppState.params.viz_dir = h.output;
      window.AppState.params.out_dir = h.output;
      window.AppState.params.tavs_out = h.output;
      window.AppState.params.viz_color_scheme = 'cluster';
      window.switchModule('viz');
    }
  },

  destroy() {}
};
