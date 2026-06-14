window.WorkflowModule = {
  _pollTimer: null,

  defaultSteps() {
    const steps = window.AppState.params.workflow_steps;
    const selected = Array.isArray(steps) ? steps : ['bop', 'tavs'];
    return ['bop', 'tavs', 'interface'].filter(step => selected.includes(step));
  },

  hasStep(step) {
    return this.defaultSteps().includes(step);
  },

  workflowState() {
    return window.AppState.params.workflow_status || {
      running: false,
      status: 'idle',
      progress_pct: 0,
      eta_seconds: 0,
      workflow_steps: this.defaultSteps().map(step => this.stepState(step)),
      workflow_outputs: {},
      logs: []
    };
  },

  stepState(step, status = 'pending') {
    const labels = {
      bop: 'BOP 结构识别',
      tavs: 'TAVS 空位分析',
      interface: '界面标定'
    };
    return { id: step, label: labels[step] || step, status, progress: 0 };
  },

  statusText(state) {
    if (!state) return '未开始';
    if (state.running) return '运行中';
    if (state.status === 'completed') return '已完成';
    if (state.status === 'failed') return '失败';
    if (state.status === 'cancelled') return '已取消';
    return '未开始';
  },

  stepLabel(status) {
    if (status === 'running') return '运行中';
    if (status === 'completed') return '完成';
    if (status === 'failed') return '失败';
    if (status === 'cancelled') return '取消';
    return '等待';
  },

  formatEta(seconds) {
    const value = Number(seconds || 0);
    if (!Number.isFinite(value) || value <= 0) return '计算中';
    if (value < 60) return `${Math.round(value)} 秒`;
    return `${Math.floor(value / 60)} 分 ${Math.round(value % 60)} 秒`;
  },

  render() {
    const p = window.AppState.params;
    const state = this.workflowState();
    const hasBop = this.hasStep('bop');
    const hasTavs = this.hasStep('tavs');
    const hasInterface = this.hasStep('interface');
    const tavsUsesBop = this.useBopList('tavs', hasBop);
    const interfaceUsesBop = this.useBopList('interface', hasBop);
    const frameMode = p.workflow_frame_mode || p.bop_frame_mode || 'interval';
    const frameSource = p.workflow_frame_source || p.bop_frame_source || 'internal';

    return `
      <div class="workflow-page">
        <section class="workflow-control card">
          <div class="card-title">
            <span>输入与执行</span>
            <span class="subtle">${this.defaultSteps().map(step => this.stepState(step).label).join(' / ')}</span>
          </div>

          <div class="workflow-section">
            <h3>执行分析</h3>
            <div class="workflow-select-grid">
              ${this.renderStepToggle('bop', '运行 BOP', '生成结构分类与 Neighbor List', hasBop)}
              ${this.renderStepToggle('tavs', '运行 TAVS', '空位分析与体积分布', hasTavs)}
              ${this.renderStepToggle('interface', '运行界面标定', '界面分类与位置标定', hasInterface)}
            </div>
          </div>

          <div class="workflow-section">
            <h3>输入目录</h3>
            <div class="form-row">
              <label>Atom Dump</label>
              <div class="input-row bop-path-row">
                <input id="workflow_dump" value="${window.escapeHtml(p.workflow_dump || p.dump_path || p.bop_dump || '')}" placeholder="选择 dump 文件或文件夹">
                <button class="btn" id="btn_workflow_dump" type="button">选择</button>
              </div>
            </div>
            ${this.renderListInput('tavs', 'TAVS Neighbor List', p.workflow_tavs_neighbor || p.tavs_neighbor || p.neighbor_path || '', hasTavs, hasBop)}
            ${this.renderListInput('interface', '界面标定 Neighbor List', p.workflow_interface_neighbor || p.interface_neighbor || p.neighbor_path || '', hasInterface, hasBop)}
          </div>

          <div class="workflow-section">
            <h3>输出目录</h3>
            ${this.renderOutputRow('bop', 'BOP 输出目录', p.workflow_bop_out || p.bop_out || '', hasBop)}
            ${this.renderOutputRow('tavs', 'TAVS 输出目录', p.workflow_tavs_out || p.tavs_out || '', hasTavs)}
            ${this.renderOutputRow('interface', '界面标定输出目录', p.workflow_interface_out || p.interface_out || '', hasInterface)}
          </div>
          ${this.renderRunPanel(p, state)}

        </section>

        <section class="workflow-params card">
          <div class="card-title">
            <span>阶段参数</span>
            <span class="subtle">BOP / TAVS / 界面标定</span>
          </div>
          ${this.renderFrameSelector(p, frameMode, frameSource)}
          ${this.renderBopParams(p, hasBop)}
          ${this.renderTavsParams(p, tavsUsesBop, hasTavs)}
          ${this.renderInterfaceParams(p, interfaceUsesBop, hasInterface)}
        </section>

        <aside class="workflow-runtime">
          ${window.UI.renderComputeStatusPanel({
            id: 'workflow_compute_environment',
            module: '快速工作流',
            backendKey: 'backend',
            compact: true
          })}
          <section class="card workflow-runtime-card">
            <div class="card-title">
              <span>运行日志</span>
              <span class="subtle" id="workflow_eta">ETA ${window.escapeHtml(this.formatEta(state.eta_seconds))}</span>
            </div>
            <div class="workflow-step-list" id="workflow_step_list">
              ${this.renderStepList(state.workflow_steps)}
            </div>
            <div class="workflow-output-box">
              <strong>输出目录</strong>
              <div class="path-text" id="workflow_output_text">${window.escapeHtml(this.outputSummary(state, p))}</div>
            </div>
            <div class="workflow-log" id="workflow_log">${window.escapeHtml((state.logs || []).slice(-1)[0] || state.message || '等待执行')}</div>
          </section>
        </aside>
      </div>
    `;
  },

  renderOutputRow(step, label, value, enabled) {
    return `
      <div class="form-row workflow-output-row ${enabled ? '' : 'is-disabled'}">
        <label>${window.escapeHtml(label)}</label>
        <div class="input-row input-row-actions analysis-output-row">
          <input id="workflow_${window.escapeHtml(step)}_out" value="${window.escapeHtml(value || '')}" placeholder="${enabled ? '留空则自动生成' : '未选择该阶段'}" ${enabled ? '' : 'disabled'}>
          <button class="btn" id="btn_workflow_${window.escapeHtml(step)}_out" type="button" ${enabled ? '' : 'disabled'}>浏览</button>
          <button class="btn" id="btn_workflow_${window.escapeHtml(step)}_out_default" type="button" ${enabled ? '' : 'disabled'}>默认</button>
        </div>
      </div>
    `;
  },

  useBopList(step, hasBop) {
    if (!hasBop) return false;
    const key = step === 'interface' ? 'workflow_interface_use_bop_list' : 'workflow_tavs_use_bop_list';
    return window.AppState.params[key] !== false;
  },

  renderListInput(step, label, value, enabled, hasBop) {
    const useBop = this.useBopList(step, hasBop);
    const inputId = step === 'interface' ? 'workflow_interface_neighbor' : 'workflow_tavs_neighbor';
    const checkboxId = step === 'interface' ? 'workflow_interface_use_bop_list' : 'workflow_tavs_use_bop_list';
    const disabled = !enabled || useBop;
    return `
      <div class="form-row workflow-list-row ${enabled ? '' : 'is-disabled'}">
        <div class="workflow-list-label">
          <label>${window.escapeHtml(label)}</label>
          <label class="workflow-list-check">
            <input id="${checkboxId}" type="checkbox" ${useBop ? 'checked' : ''} ${enabled && hasBop ? '' : 'disabled'}>
            使用 BOP 输出 List
          </label>
        </div>
        <div class="input-row bop-path-row">
          <input id="${inputId}" value="${window.escapeHtml(value || '')}" placeholder="${useBop ? '使用 BOP 输出的 detail/neighborList*.list' : '选择 list 文件或目录'}" ${disabled ? 'disabled' : ''}>
          <button class="btn" id="btn_${inputId}" type="button" ${disabled ? 'disabled' : ''}>选择</button>
        </div>
      </div>
    `;
  },

  renderStepToggle(step, title, subtitle, active) {
    return `
      <button class="workflow-step-toggle ${active ? 'active' : ''}" type="button" data-workflow-step-toggle="${window.escapeHtml(step)}" aria-pressed="${active ? 'true' : 'false'}">
        <span class="workflow-step-toggle-body">
          <strong>${window.escapeHtml(title)}</strong>
          <small>${window.escapeHtml(subtitle)}</small>
        </span>
        <span class="workflow-step-toggle-state">${active ? '已选' : '未选'}</span>
      </button>
    `;
  },

  renderRunPanel(p, state) {
    return `
      <div class="workflow-run-panel">
        <div class="workflow-param-head">
          <strong>运行</strong>
          <span>后端 / 总进度 / 执行控制</span>
        </div>
        <div class="bop-run-box">
          <div class="form-row">
            <label>计算后端</label>
            <select id="workflow_backend">
              <option value="numba" ${(p.backend || 'numba') === 'numba' ? 'selected' : ''}>Numba</option>
              <option value="cpu" ${p.backend === 'cpu' ? 'selected' : ''}>CPU</option>
              <option value="gpu" ${p.backend === 'gpu' ? 'selected' : ''}>GPU</option>
            </select>
          </div>
          <div>
            <div class="progress-bar">
              <div class="progress-fill" id="workflow_progress_fill" style="width:${Math.max(0, Math.min(100, Number(state.progress_pct || 0)))}%"></div>
            </div>
            <div class="subtle mt-1" id="workflow_progress_text">${window.escapeHtml(this.statusText(state))}</div>
          </div>
        </div>
        <div class="bop-run-actions">
          <button class="btn btn-primary" id="btn_workflow_start" type="button" ${state.running ? 'disabled' : ''}>开始执行</button>
          <button class="btn btn-danger" id="btn_workflow_cancel" type="button" ${state.running ? '' : 'disabled'}>取消</button>
        </div>
      </div>
    `;
  },

  renderSkippedParam(label) {
    return `
      <div class="workflow-param-block is-skipped">
        <div class="workflow-param-head"><strong>${window.escapeHtml(label)}</strong><span>未纳入本次工作流</span></div>
      </div>
    `;
  },

  outputSummary(state, p) {
    const outputs = state?.workflow_outputs || {};
    return outputs.interface_output_dir ||
      outputs.tavs_output_dir ||
      outputs.bop_output_dir ||
      outputs.workflow_output_dir ||
      state?.output_dir ||
      p.workflow_interface_out ||
      p.workflow_tavs_out ||
      p.workflow_bop_out ||
      '运行完成后显示';
  },

  renderFrameSelector(p, frameMode, frameSource) {
    return `
      <div class="workflow-frame-block">
        <div class="workflow-param-head">
          <strong>帧选择</strong>
          <span>固定间隔 / 指定帧 / 帧来源</span>
        </div>
        <select id="workflow_frame_mode" class="sr-only">
          <option value="interval" ${frameMode === 'interval' ? 'selected' : ''}>固定间隔</option>
          <option value="all" ${frameMode === 'all' ? 'selected' : ''}>全部扫描帧</option>
          <option value="selected" ${frameMode === 'selected' ? 'selected' : ''}>指定帧列表</option>
        </select>
        <select id="workflow_frame_source" class="sr-only">
          <option value="internal" ${frameSource === 'internal' ? 'selected' : ''}>dump timestep</option>
          <option value="filename" ${frameSource === 'filename' ? 'selected' : ''}>文件名帧号</option>
        </select>
        <div class="bop-frame-switch" role="group" aria-label="帧选择方式">
          <button class="bop-frame-option" type="button" data-workflow-frame-choice="interval">
            <strong>固定间隔</strong>
            <span>起始 / 结束 / 间隔</span>
          </button>
          <button class="bop-frame-option" type="button" data-workflow-frame-choice="selected">
            <strong>指定帧列表</strong>
            <span>扫描全部或手动范围</span>
          </button>
        </div>
        <div class="frame-source-switch" role="group" aria-label="帧来源">
          <span>帧来源</span>
          <button class="frame-source-option" type="button" data-workflow-frame-source-choice="internal">文件中</button>
          <button class="frame-source-option" type="button" data-workflow-frame-source-choice="filename">文件名</button>
        </div>
        <div id="workflow_interval_fields" class="bop-frame-panel">
          <div class="grid-3 compact-grid">
            <div class="form-row"><label>起始帧</label><input id="workflow_start_frame" type="number" value="${window.escapeHtml(p.workflow_start_frame ?? p.start_frame ?? 0)}"></div>
            <div class="form-row"><label>结束帧</label><input id="workflow_end_frame" type="number" value="${window.escapeHtml(p.workflow_end_frame ?? p.end_frame ?? 10000)}"></div>
            <div class="form-row"><label>间隔帧</label><input id="workflow_interval_frame" type="number" min="1" value="${window.escapeHtml(p.workflow_interval_frame ?? p.interval_frame ?? 1000)}"></div>
          </div>
        </div>
        <div id="workflow_selected_fields" class="bop-frame-panel">
          <div class="bop-frame-actions">
            <button class="btn" id="btn_workflow_scan_frames" type="button">扫描帧号</button>
            <button class="btn" id="btn_workflow_use_all_frames" type="button">选择全部帧</button>
          </div>
          <div class="form-row">
            <label>手动指定帧 / 范围</label>
            <input id="workflow_frame_list" value="${window.escapeHtml(p.workflow_frame_list || p.bop_frame_list || '')}" placeholder="例如 0, 1300, 2800-3600">
          </div>
        </div>
        <div class="frame-scan-result" id="workflow_frame_hint"></div>
      </div>
    `;
  },

  renderBopParams(p, enabled = true) {
    const disabled = enabled ? '' : 'disabled';
    return `
      <div class="workflow-param-block ${enabled ? '' : 'is-disabled'}">
        <div class="workflow-param-head"><strong>BOP</strong><span>${enabled ? 'Neighbor List 固定输出' : '未纳入本次工作流'}</span></div>
        <div class="grid-3 compact-grid">
          <div class="form-row"><label>minfrenkel</label><input id="workflow_minfrenkel" type="number" value="${window.escapeHtml(p.minfrenkel ?? 7)}" ${disabled}></div>
          <div class="form-row"><label>cutoff_facearea</label><input id="workflow_cutoff_facearea" type="number" step="0.001" value="${window.escapeHtml(p.cutoff_facearea_percent ?? 0.025)}" ${disabled}></div>
          <div class="form-row"><label>q4_HCP_FCC</label><input id="workflow_q4_hcp_fcc" type="number" step="0.01" value="${window.escapeHtml(p.q4_hcp_fcc ?? 0.16)}" ${disabled}></div>
        </div>
      </div>
    `;
  },

  renderTavsParams(p, usesBop, enabled = true) {
    const disabled = enabled ? '' : 'disabled';
    return `
      <div class="workflow-param-block ${enabled ? '' : 'is-disabled'}">
        <div class="workflow-param-head"><strong>TAVS</strong><span>${enabled ? (usesBop ? '默认使用 BOP 输出 List' : '使用左侧选择的 List') : '未纳入本次工作流'}</span></div>
        <div class="workflow-dependency-note">${enabled && usesBop ? '默认锁定 BOP 输出的 detail/neighborList*.list，可在左侧取消勾选后手动选择。' : 'Neighbor List 在左侧输入目录中选择。'}</div>
        <div class="grid-3 compact-grid">
          <div class="form-row"><label>检测阈值 T</label><input id="workflow_tavs_threshold" type="number" step="0.01" value="${window.escapeHtml(p.tavs_threshold || 1.03)}" ${disabled}></div>
          <div class="form-row"><label>体积列索引</label><input id="workflow_tavs_vol_col" type="number" value="${window.escapeHtml(p.tavs_volume_column || 13)}" ${disabled}></div>
          <div class="form-row"><label>单空位体积 Vv</label><input id="workflow_tavs_vv" value="${window.escapeHtml(p.tavs_vv || '')}" placeholder="自动估算" ${disabled}></div>
        </div>
      </div>
    `;
  },

  renderInterfaceParams(p, usesBop, enabled = true) {
    const disabled = enabled ? '' : 'disabled';
    return `
      <div class="workflow-param-block ${enabled ? '' : 'is-disabled'}">
        <div class="workflow-param-head"><strong>界面标定</strong><span>${enabled ? (usesBop ? '默认使用 BOP 输出 List' : '使用左侧选择的 List') : '未纳入本次工作流'}</span></div>
        <div class="workflow-dependency-note">${enabled && usesBop ? '默认复用 BOP 输出的 Neighbor List，可在左侧取消勾选后手动选择。' : 'Neighbor List 在左侧输入目录中选择。'}</div>
        <div class="grid-3 compact-grid">
          <div class="form-row">
            <label>预设结构对</label>
            <select id="workflow_interface_pair_preset" ${disabled}>
              <option value="fcc_hcp" ${(p.interface_pair_preset || 'fcc_hcp') === 'fcc_hcp' ? 'selected' : ''}>FCC-HCP</option>
              <option value="fcc_bcc" ${p.interface_pair_preset === 'fcc_bcc' ? 'selected' : ''}>FCC-BCC</option>
              <option value="hcp_bcc" ${p.interface_pair_preset === 'hcp_bcc' ? 'selected' : ''}>HCP-BCC</option>
              <option value="crystal_liquid" ${p.interface_pair_preset === 'crystal_liquid' ? 'selected' : ''}>晶体-Liquid</option>
              <option value="solid_liquid" ${p.interface_pair_preset === 'solid_liquid' ? 'selected' : ''}>固体-Liquid</option>
            </select>
          </div>
          <div class="form-row"><label>主团簇数量</label><input id="workflow_interface_component_count" type="number" min="1" value="${window.escapeHtml(p.interface_component_count ?? 1)}" ${disabled}></div>
          <div class="form-row"><label>PBC 阈值</label><input id="workflow_interface_pbc_threshold" type="number" step="0.5" value="${window.escapeHtml(p.interface_pbc_threshold ?? 10.0)}" ${disabled}></div>
        </div>
      </div>
    `;
  },

  renderStepList(steps = []) {
    const rows = (steps.length ? steps : this.defaultSteps().map(step => this.stepState(step))).map(step => `
      <div class="workflow-step-row ${window.escapeHtml(step.status || 'pending')}">
        <span>${window.escapeHtml(step.label || step.id)}</span>
        <strong>${window.escapeHtml(this.stepLabel(step.status))}</strong>
      </div>
    `);
    return rows.join('');
  },

  init() {
    this.bindEvents();
    this.updateFrameModeControls();
    if (this.workflowState().running) this.startPolling();
  },

  onShow() {
    if (!this.workflowState().running) {
      this.renderIntoCurrentView();
      return;
    }
    if (window.UI?.refreshComputeStatusPanels) window.UI.refreshComputeStatusPanels();
    this.updateWorkflowPanel(this.workflowState());
    if (this.workflowState().running) this.startPolling();
  },

  onHide() {
    if (!this.workflowState().running) this.stopPolling();
  },

  bindEvents() {
    const api = window.AppState.getApi();
    if (window.UI?.bindComputeEnvironmentPanel) window.UI.bindComputeEnvironmentPanel();
    this.bindStepToggles();
    const dumpBtn = document.getElementById('btn_workflow_dump');
    if (dumpBtn) {
      dumpBtn.onclick = async () => {
        await window.InputFilePicker.choose({
          role: 'workflow_dump',
          inputId: 'workflow_dump',
          dialog: 'select_dump_path',
          options: { expectedRole: 'dump', maxFrames: 5000, frameSource: window.valueOf('workflow_frame_source') || 'internal' },
          statusTarget: 'workflow_frame_hint',
          onPath: () => this.resetFrameHint()
        });
      };
    }
    const outBtn = document.getElementById('btn_workflow_out');
    if (outBtn) {
      outBtn.onclick = async () => {
        if (!api?.select_output_dir) return;
        const path = await api.select_output_dir();
        if (path) {
          window.setValue('workflow_out', path);
          window.AppState.params.workflow_out = path;
          window.AppState.saveConfig();
        }
      };
    }
    const defaultOutBtn = document.getElementById('btn_workflow_out_default');
    if (defaultOutBtn) {
      defaultOutBtn.onclick = async () => {
        const dump = window.valueOf('workflow_dump');
        if (!dump) {
          alert('请先选择 Atom Dump。');
          return;
        }
        if (api?.prepare_output_dir) {
          const res = await api.prepare_output_dir('workflow', '', dump, 'quick');
          if (res?.success && res.path) {
            window.setValue('workflow_out', res.path);
            window.AppState.params.workflow_out = res.path;
            window.AppState.saveConfig();
          }
        }
      };
    }
    ['bop', 'tavs', 'interface'].forEach(step => this.bindOutputControls(step));
    this.bindListControls('tavs');
    this.bindListControls('interface');
    const startBtn = document.getElementById('btn_workflow_start');
    if (startBtn) startBtn.onclick = () => this.startWorkflow();
    const cancelBtn = document.getElementById('btn_workflow_cancel');
    if (cancelBtn) cancelBtn.onclick = () => this.cancelWorkflow();
    this.bindFrameControls();
  },

  bindListControls(step) {
    const inputId = step === 'interface' ? 'workflow_interface_neighbor' : 'workflow_tavs_neighbor';
    const checkboxId = step === 'interface' ? 'workflow_interface_use_bop_list' : 'workflow_tavs_use_bop_list';
    const button = document.getElementById(`btn_${inputId}`);
    if (button) button.onclick = () => this.chooseNeighbor(inputId);
    const checkbox = document.getElementById(checkboxId);
    if (checkbox) {
      checkbox.onchange = () => {
        window.AppState.params[checkboxId] = Boolean(checkbox.checked);
        window.AppState.saveConfig();
        this.renderIntoCurrentView();
      };
    }
  },

  bindStepToggles() {
    document.querySelectorAll('[data-workflow-step-toggle]').forEach(button => {
      button.onclick = () => {
        if (this.workflowState().running) return;
        const clicked = button.dataset.workflowStepToggle;
        const selected = new Set(this.defaultSteps());
        if (selected.has(clicked)) {
          selected.delete(clicked);
          if (clicked === 'bop') {
            window.AppState.params.workflow_tavs_use_bop_list = false;
            window.AppState.params.workflow_interface_use_bop_list = false;
          }
          if (clicked === 'tavs') window.AppState.params.workflow_tavs_use_bop_list = false;
          if (clicked === 'interface') window.AppState.params.workflow_interface_use_bop_list = false;
        } else {
          selected.add(clicked);
          if (clicked === 'bop') {
            if (selected.has('tavs')) window.AppState.params.workflow_tavs_use_bop_list = true;
            if (selected.has('interface')) window.AppState.params.workflow_interface_use_bop_list = true;
          }
          if (clicked === 'tavs') window.AppState.params.workflow_tavs_use_bop_list = true;
          if (clicked === 'interface') window.AppState.params.workflow_interface_use_bop_list = true;
        }
        window.AppState.params.workflow_steps = ['bop', 'tavs', 'interface'].filter(step => selected.has(step));
        window.AppState.saveConfig();
        this.renderIntoCurrentView();
      };
    });
  },

  renderIntoCurrentView() {
    const target = document.getElementById('view-workflow');
    if (!target) return;
    target.innerHTML = this.render();
    this.bindEvents();
    this.updateWorkflowPanel(this.workflowState());
  },

  bindOutputControls(step) {
    const api = window.AppState.getApi();
    const inputId = `workflow_${step}_out`;
    const browse = document.getElementById(`btn_workflow_${step}_out`);
    const defaults = document.getElementById(`btn_workflow_${step}_out_default`);
    if (browse) {
      browse.onclick = async () => {
        if (!api?.select_output_dir) return;
        const path = await api.select_output_dir();
        if (!path) return;
        window.setValue(inputId, path);
        window.AppState.params[inputId] = path;
        window.AppState.saveConfig();
      };
    }
    if (defaults) {
      defaults.onclick = async () => {
        const dump = window.valueOf('workflow_dump');
        if (!dump) {
          alert('请先选择 Atom Dump。');
          return;
        }
        if (!api?.prepare_output_dir) return;
        const res = await api.prepare_output_dir(step === 'interface' ? 'interface' : step, '', dump, step === 'bop' ? '' : 'workflow');
        if (res?.success && res.path) {
          window.setValue(inputId, res.path);
          window.AppState.params[inputId] = res.path;
          window.AppState.saveConfig();
        }
      };
    }
  },

  async chooseNeighbor(inputId) {
    await window.InputFilePicker.choose({
      role: inputId,
      inputId,
      dialog: 'select_path',
      options: { expectedRole: 'neighbor' },
      statusTarget: 'workflow_frame_hint'
    });
  },

  bindFrameControls() {
    const frameModeEl = document.getElementById('workflow_frame_mode');
    const frameSourceEl = document.getElementById('workflow_frame_source');
    const frameListEl = document.getElementById('workflow_frame_list');
    const frameChoiceButtons = Array.from(document.querySelectorAll('[data-workflow-frame-choice]'));
    const frameSourceButtons = Array.from(document.querySelectorAll('[data-workflow-frame-source-choice]'));

    const sync = () => {
      const mode = frameModeEl?.value || 'interval';
      const selectedMode = mode === 'selected' || mode === 'all';
      const intervalFields = document.getElementById('workflow_interval_fields');
      const selectedFields = document.getElementById('workflow_selected_fields');
      if (intervalFields) intervalFields.hidden = selectedMode;
      if (selectedFields) selectedFields.hidden = !selectedMode;
      if (frameListEl) {
        frameListEl.disabled = mode === 'all';
        frameListEl.placeholder = mode === 'all' ? '已选择全部扫描帧' : '例如 0, 1300, 2800-3600';
      }
      frameChoiceButtons.forEach(button => {
        const active = button.dataset.workflowFrameChoice === (selectedMode ? 'selected' : 'interval');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      frameSourceButtons.forEach(button => {
        const active = button.dataset.workflowFrameSourceChoice === (frameSourceEl?.value || 'internal');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    };

    const setMode = (mode, { keepList = false } = {}) => {
      if (!frameModeEl) return;
      frameModeEl.value = mode;
      if (mode === 'all' && !keepList && frameListEl) frameListEl.value = '';
      window.AppState.params.workflow_frame_mode = mode;
      window.AppState.saveConfig();
      sync();
    };
    frameChoiceButtons.forEach(button => {
      button.onclick = () => setMode(button.dataset.workflowFrameChoice === 'interval' ? 'interval' : 'selected', { keepList: true });
    });
    frameSourceButtons.forEach(button => {
      button.onclick = () => {
        if (frameSourceEl) frameSourceEl.value = button.dataset.workflowFrameSourceChoice || 'internal';
        window.AppState.params.workflow_frame_source = frameSourceEl?.value || 'internal';
        this.resetFrameHint();
        window.AppState.saveConfig();
        sync();
      };
    });
    const scanButton = document.getElementById('btn_workflow_scan_frames');
    if (scanButton) scanButton.onclick = async () => { setMode('selected', { keepList: true }); await this.scanFrames(); sync(); };
    const allButton = document.getElementById('btn_workflow_use_all_frames');
    if (allButton) allButton.onclick = async () => { setMode('all'); await this.scanFrames(); sync(); };
    sync();
  },

  updateFrameModeControls() {
    const buttons = document.querySelectorAll('[data-workflow-frame-choice], [data-workflow-frame-source-choice]');
    if (buttons.length) this.bindFrameControls();
  },

  resetFrameHint() {
    const hint = document.getElementById('workflow_frame_hint');
    if (hint) hint.innerText = '';
  },

  async scanFrames() {
    const api = window.AppState.getApi();
    const dump = window.valueOf('workflow_dump');
    const hint = document.getElementById('workflow_frame_hint');
    if (!dump || !hint || !api?.scan_dump_frames) return;
    hint.innerText = '正在扫描帧号...';
    const source = window.valueOf('workflow_frame_source') || 'internal';
    const res = await api.scan_dump_frames(dump, 5000, source);
    if (res?.success && res.frames?.length) {
      const frames = res.frames.map(String);
      window.setValue('workflow_start_frame', frames[0]);
      window.setValue('workflow_end_frame', frames[frames.length - 1]);
      window.setValue('workflow_frame_list', frames.join(', '));
      hint.innerText = `已扫描到 ${res.count || frames.length} 帧：${frames.slice(0, 12).join(', ')}${frames.length > 12 ? ' ...' : ''}`;
    } else {
      hint.innerText = res?.message || '未找到可用帧。';
    }
  },

  collectParams() {
    const p = window.AppState.params;
    const steps = this.defaultSteps();
    p.workflow_dump = window.valueOf('workflow_dump');
    p.workflow_out = window.valueOf('workflow_out');
    p.workflow_bop_out = window.valueOf('workflow_bop_out');
    p.workflow_tavs_out = window.valueOf('workflow_tavs_out');
    p.workflow_interface_out = window.valueOf('workflow_interface_out');
    p.workflow_tavs_neighbor = window.valueOf('workflow_tavs_neighbor');
    p.workflow_interface_neighbor = window.valueOf('workflow_interface_neighbor');
    p.workflow_tavs_use_bop_list = Boolean(document.getElementById('workflow_tavs_use_bop_list')?.checked);
    p.workflow_interface_use_bop_list = Boolean(document.getElementById('workflow_interface_use_bop_list')?.checked);
    p.workflow_frame_mode = window.valueOf('workflow_frame_mode') || 'interval';
    p.workflow_frame_source = window.valueOf('workflow_frame_source') || 'internal';
    p.workflow_frame_list = window.valueOf('workflow_frame_list');
    p.workflow_start_frame = window.valueOf('workflow_start_frame') || '0';
    p.workflow_end_frame = window.valueOf('workflow_end_frame') || '10000';
    p.workflow_interval_frame = window.valueOf('workflow_interval_frame') || '1000';
    p.backend = window.valueOf('workflow_backend') || p.backend || 'numba';
    p.tavs_threshold = window.valueOf('workflow_tavs_threshold') || p.tavs_threshold || 1.03;
    p.tavs_volume_column = window.valueOf('workflow_tavs_vol_col') || p.tavs_volume_column || 13;
    p.tavs_vv = window.valueOf('workflow_tavs_vv') || p.tavs_vv || '';
    p.interface_pair_preset = window.valueOf('workflow_interface_pair_preset') || p.interface_pair_preset || 'fcc_hcp';
    p.interface_component_count = window.valueOf('workflow_interface_component_count') || p.interface_component_count || 1;
    p.interface_pbc_threshold = window.valueOf('workflow_interface_pbc_threshold') || p.interface_pbc_threshold || 10.0;
    p.minfrenkel = window.valueOf('workflow_minfrenkel') || p.minfrenkel || 7;
    p.cutoff_facearea_percent = window.valueOf('workflow_cutoff_facearea') || p.cutoff_facearea_percent || 0.025;
    p.q4_hcp_fcc = window.valueOf('workflow_q4_hcp_fcc') || p.q4_hcp_fcc || 0.16;
    p.workflow_steps = steps;
    return p;
  },

  async startWorkflow() {
    const api = window.AppState.getApi();
    if (!api?.start_workflow) return;
    const p = this.collectParams();
    const steps = this.defaultSteps();
    if (!steps.length) {
      alert('请至少选择一个分析步骤。');
      return;
    }
    if (!p.workflow_dump) {
      alert('请先选择 Atom Dump。');
      return;
    }
    const tavsUsesBopList = steps.includes('bop') && p.workflow_tavs_use_bop_list !== false;
    const interfaceUsesBopList = steps.includes('bop') && p.workflow_interface_use_bop_list !== false;
    if (steps.includes('tavs') && !tavsUsesBopList && !p.workflow_tavs_neighbor) {
      alert('只运行 TAVS 时必须选择 Neighbor List。');
      return;
    }
    if (steps.includes('interface') && !interfaceUsesBopList && !p.workflow_interface_neighbor) {
      alert('只运行界面标定时必须选择 Neighbor List。');
      return;
    }
    const payload = {
      steps,
      dump_file: p.workflow_dump,
      tavs_neighbor_file: p.workflow_tavs_neighbor || '',
      interface_neighbor_file: p.workflow_interface_neighbor || '',
      tavs_use_bop_list: tavsUsesBopList,
      interface_use_bop_list: interfaceUsesBopList,
      out_dir: p.workflow_out || '',
      bop_out_dir: p.workflow_bop_out || '',
      tavs_out_dir: p.workflow_tavs_out || '',
      interface_out_dir: p.workflow_interface_out || '',
      project_path: p.project_path || p.current_project_path || '',
      backend: p.backend || 'numba',
      frame_source: p.workflow_frame_source,
      frame_mode: p.workflow_frame_mode,
      frame_list: p.workflow_frame_list,
      start_frame: p.workflow_start_frame,
      end_frame: p.workflow_end_frame,
      interval_frame: p.workflow_interval_frame,
      tavs_threshold: p.tavs_threshold,
      tavs_volume_column: p.tavs_volume_column,
      tavs_vv: p.tavs_vv,
      interface_pair_preset: p.interface_pair_preset,
      interface_pbc_threshold: p.interface_pbc_threshold,
      interface_component_count: p.interface_component_count,
      minfrenkel: p.minfrenkel,
      cutoff_facearea_percent: p.cutoff_facearea_percent,
      q4_hcp_fcc: p.q4_hcp_fcc,
      cluster_criteria: p.cluster_criteria || 0,
      dlpoly_type: p.dlpoly_type || 2,
      n_headline: p.n_headline || 2
    };
    window.AppState.params.workflow_status = {
      running: true,
      status: 'queued',
      progress_pct: 0,
      eta_seconds: 0,
      workflow_steps: steps.map(step => this.stepState(step)),
      workflow_outputs: {},
      logs: ['工作流已提交。']
    };
    this.updateWorkflowPanel(window.AppState.params.workflow_status);
    window.AppState.saveConfig();
    const res = await api.start_workflow(payload);
    if (!res?.success) {
      window.AppState.params.workflow_status = {
        running: false,
        status: 'failed',
        progress_pct: 100,
        message: res?.message || '工作流启动失败',
        logs: [res?.message || '工作流启动失败']
      };
      this.updateWorkflowPanel(window.AppState.params.workflow_status);
      window.AppState.statusBar('快速工作流启动失败', 'error');
      return;
    }
    if (res.output_dir) {
      p.workflow_out = res.output_dir;
      window.setValue('workflow_out', res.output_dir);
    }
    window.AppState.statusBar('快速工作流运行中...', 'running');
    this.startPolling();
  },

  startPolling() {
    this.stopPolling();
    this.pollWorkflow();
    this._pollTimer = setInterval(() => this.pollWorkflow(), 800);
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  async pollWorkflow() {
    const api = window.AppState.getApi();
    if (!api?.get_analysis_status) return;
    const status = await api.get_analysis_status();
    const previous = window.AppState.params.workflow_status || {};
    if (status.kind !== 'workflow' && !previous.running) return;
    const next = Object.assign({}, previous, status, {
      workflow_steps: status.workflow_steps || previous.workflow_steps || [],
      workflow_outputs: status.workflow_outputs || previous.workflow_outputs || {},
      logs: status.logs || previous.logs || []
    });
    window.AppState.params.workflow_status = next;
    this.updateWorkflowPanel(next);
    if (!next.running) {
      this.stopPolling();
      window.AppState.saveConfig();
      if (next.status === 'completed') window.AppState.statusBar('快速工作流完成', 'idle');
      else if (next.status === 'failed') window.AppState.statusBar('快速工作流失败', 'error');
      else if (next.status === 'cancelled') window.AppState.statusBar('快速工作流已取消', 'idle');
    }
  },

  updateWorkflowPanel(state) {
    const pct = Math.max(0, Math.min(100, Number(state?.progress_pct || 0)));
    const fill = document.getElementById('workflow_progress_fill');
    if (fill) fill.style.width = `${pct}%`;
    const text = document.getElementById('workflow_progress_text');
    if (text) text.innerText = this.statusText(state);
    const eta = document.getElementById('workflow_eta');
    if (eta) eta.innerText = `ETA ${this.formatEta(state?.eta_seconds)}`;
    const steps = document.getElementById('workflow_step_list');
    if (steps) steps.innerHTML = this.renderStepList(state?.workflow_steps || []);
    const log = document.getElementById('workflow_log');
    if (log) log.innerText = (state?.logs || []).slice(-1)[0] || state?.message || '等待执行';
    const out = state?.workflow_outputs?.workflow_output_dir || state?.output_dir || window.AppState.params.workflow_out || '';
    const outEl = document.getElementById('workflow_output_text');
    if (outEl) outEl.innerText = out || '运行完成后显示';
    const startBtn = document.getElementById('btn_workflow_start');
    const cancelBtn = document.getElementById('btn_workflow_cancel');
    if (startBtn) startBtn.disabled = Boolean(state?.running);
    if (cancelBtn) cancelBtn.disabled = !state?.running;
  },

  async cancelWorkflow() {
    const api = window.AppState.getApi();
    if (api?.cancel_analysis) {
      const res = await api.cancel_analysis();
      window.AppState.statusBar(res?.success ? '快速工作流正在取消...' : '取消失败', res?.success ? 'warn' : 'error');
    }
  },

  async scanResults() {
    const api = window.AppState.getApi();
    if (api?.scan_result_manifests) {
      const project = window.AppState.params.project_path || window.AppState.params.current_project_path || '';
      const res = await api.scan_result_manifests(project);
      if (res?.success) {
        window.AppState.params.result_manifests = res.results || res.manifests || [];
        window.AppState.saveConfig();
        window.AppState.statusBar('结果清单已刷新', 'idle');
      }
    }
  },

  openInViz() {
    const state = this.workflowState();
    const outputs = state.workflow_outputs || {};
    const p = window.AppState.params;
    p.active_viz_dir = outputs.interface_output_dir || outputs.tavs_output_dir || outputs.bop_output_dir || outputs.workflow_output_dir || p.workflow_out || '';
    p.viz_dir = p.active_viz_dir;
    if (outputs.cages_json) {
      p.active_cages_json = outputs.cages_json;
      p.viz_color_scheme = 'cluster';
    }
    window.AppState.saveConfig();
    window.switchModule('viz');
  }
};
