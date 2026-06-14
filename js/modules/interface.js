window.InterfaceModule = {
  _lastResult: null,
  _visualMode: 'section',

  labels: [
    { key: 'A_IF', name: 'A_IF', color: window.VisualTheme?.phaseColors?.A_IF, desc: 'A 侧界面' },
    { key: 'B_IF', name: 'B_IF', color: window.VisualTheme?.phaseColors?.B_IF, desc: 'B 侧界面' },
    { key: 'A_BULK', name: 'A_BULK', color: window.VisualTheme?.phaseColors?.A_BULK, desc: 'A 侧体相' },
    { key: 'B_BULK', name: 'B_BULK', color: window.VisualTheme?.phaseColors?.B_BULK, desc: 'B 侧体相' },
    { key: 'OTHER', name: 'OTHER', color: window.VisualTheme?.phaseColors?.OTHER, desc: '其他原子' }
  ],

  pairPresets: [
    { value: 'fcc_hcp', label: 'FCC-HCP', sideA: 'FCC', sideB: 'HCP' },
    { value: 'fcc_bcc', label: 'FCC-BCC', sideA: 'FCC', sideB: 'BCC' },
    { value: 'hcp_bcc', label: 'HCP-BCC', sideA: 'HCP', sideB: 'BCC' },
    { value: 'crystal_liquid', label: '晶体-Liquid', sideA: '晶体', sideB: 'Liquid' },
    { value: 'solid_liquid', label: '固体-Liquid', sideA: '固体', sideB: 'Liquid' }
  ],

  init() {
    this.bindEvents();
    this.updateFrameModeControls();
    this.renderResult(this._lastResult);
  },

  defaultDump(p) {
    return p.interface_dump || p.tavs_dump || p.dump_path || p.bop_dump || '';
  },

  defaultNeighbor(p) {
    return p.interface_neighbor || p.neighbor_path || p.tavs_neighbor || '';
  },

  defaultOut(p) {
    return p.interface_out || p.tavs_out || p.out_dir || p.bop_out || '';
  },

  defaultFrameSource(p) {
    return p.interface_frame_source || p.bop_frame_source || 'internal';
  },

  defaultFrameMode(p) {
    return p.interface_frame_mode || p.bop_frame_mode || 'interval';
  },

  defaultFrameList(p) {
    return p.interface_frame_list || p.bop_frame_list || p.interface_timestep || p.tavs_dump_timestep || '';
  },

  defaultStart(p) {
    return p.interface_start_frame ?? p.start_frame ?? 0;
  },

  defaultEnd(p) {
    return p.interface_end_frame ?? p.end_frame ?? 10000;
  },

  defaultInterval(p) {
    return p.interface_interval_frame ?? p.interval_frame ?? 1000;
  },

  defaultPreset(p) {
    return p.interface_pair_preset || 'fcc_hcp';
  },

  defaultBaseDir(path) {
    if (!path) return '';
    const text = String(path);
    const parts = text.split(/[\\/]/).filter(Boolean);
    if (!parts.length) return '';
    if ((parts[parts.length - 1] || '').includes('.')) parts.pop();
    const prefix = /^[A-Za-z]:$/.test(parts[0]) ? parts.shift() + '\\' : '';
    return prefix + parts.join('\\');
  },

  shortPath(path) {
    if (!path) return '';
    const parts = String(path).split(/[\\/]/).filter(Boolean);
    if (parts.length <= 4) return path;
    const prefix = /^[A-Za-z]:$/.test(parts[0]) ? parts[0] + '\\' : '';
    return `${prefix}...\\${parts.slice(-3).join('\\')}`;
  },

  selectedPair() {
    const value = window.valueOf('interface_pair_preset') || this.defaultPreset(window.AppState.params);
    return this.pairPresets.find(item => item.value === value) || this.pairPresets[0];
  },

  formatFrameSelection(frames = []) {
    if (window.BopModule?.formatFrameSelection) return window.BopModule.formatFrameSelection(frames);
    return Array.from(new Set(frames.map(Number)))
      .filter(value => Number.isFinite(value))
      .sort((a, b) => a - b)
      .join(', ');
  },


  render() {
    const p = window.AppState.params;
    const frameMode = this.defaultFrameMode(p);
    const frameSource = this.defaultFrameSource(p);
    const preset = this.defaultPreset(p);
    const parameterRail = {
      sections: [
        {
          title: '输入',
          subtitle: 'Dump / List / 输出',
          content: `
              <div class="analysis-source-grid">
                <div class="form-row">
                  <label>Atom Dump</label>
                  <div class="input-row bop-path-row">
                    <input id="interface_dump" value="${window.escapeHtml(this.defaultDump(p))}">
                    <button class="btn" id="btn_interface_dump_file">选择</button>
                  </div>
                </div>
                <div class="form-row">
                  <label>Neighbor List</label>
                  <div class="input-row bop-path-row">
                    <input id="interface_neighbor" value="${window.escapeHtml(this.defaultNeighbor(p))}">
                    <button class="btn" id="btn_interface_neighbor">选择</button>
                  </div>
                </div>
              </div>
              <div class="form-row">
                <label>输出目录</label>
                <div class="input-row input-row-actions analysis-output-row">
                  <input id="interface_out" value="${window.escapeHtml(this.defaultOut(p))}">
                  <button class="btn" id="btn_interface_out">浏览</button>
                  <button class="btn" id="btn_interface_default_out">默认</button>
                </div>
              </div>
          `
        },
        {
          title: '帧选择',
          subtitle: '固定间隔 / 指定帧',
          content: `
              <select id="interface_frame_mode" class="sr-only">
                <option value="interval" ${frameMode === 'interval' ? 'selected' : ''}>固定间隔</option>
                <option value="all" ${frameMode === 'all' ? 'selected' : ''}>全部扫描帧</option>
                <option value="selected" ${frameMode === 'selected' ? 'selected' : ''}>指定帧列表</option>
              </select>
              <select id="interface_frame_source" class="sr-only">
                <option value="internal" ${frameSource === 'internal' ? 'selected' : ''}>dump timestep</option>
                <option value="filename" ${frameSource === 'filename' ? 'selected' : ''}>文件名步数</option>
              </select>
              <div class="bop-frame-switch" role="group" aria-label="帧选择方式">
                <button class="bop-frame-option" type="button" data-interface-frame-choice="interval">
                  <strong>固定间隔</strong>
                  <span>起始 / 结束 / 间隔</span>
                </button>
                <button class="bop-frame-option" type="button" data-interface-frame-choice="selected">
                  <strong>指定帧列表</strong>
                  <span>扫描全部或手动范围</span>
                </button>
              </div>
              <div class="frame-source-switch" role="group" aria-label="帧来源">
                <span>帧来源</span>
                <button class="frame-source-option" type="button" data-interface-frame-source-choice="internal">文件中</button>
                <button class="frame-source-option" type="button" data-interface-frame-source-choice="filename">文件名</button>
              </div>
              <div id="interface_interval_fields" class="bop-frame-panel">
                <div class="grid-3 compact-grid">
                  <div class="form-row"><label>起始帧</label><input id="interface_start_frame" type="number" value="${window.escapeHtml(this.defaultStart(p))}"></div>
                  <div class="form-row"><label>结束帧</label><input id="interface_end_frame" type="number" value="${window.escapeHtml(this.defaultEnd(p))}"></div>
                  <div class="form-row"><label>间隔帧</label><input id="interface_interval_frame" type="number" min="1" value="${window.escapeHtml(this.defaultInterval(p))}"></div>
                </div>
              </div>
              <div id="interface_selected_fields" class="bop-frame-panel">
                <div class="bop-frame-actions">
                  <button class="btn" id="btn_interface_scan_frames" type="button">扫描帧号</button>
                  <button class="btn" id="btn_interface_use_all_frames" type="button">选择全部帧</button>
                </div>
                <div class="form-row">
                  <label>手动指定帧 / 范围</label>
                  <div class="input-row">
                    <input id="interface_frame_list" value="${window.escapeHtml(this.defaultFrameList(p))}" placeholder="例如 2000, 5000-10000">
                  </div>
                </div>
              </div>
              <div class="frame-scan-result" id="interface_frame_hint"></div>
          `
        },
        {
          title: '标定参数',
          subtitle: '结构对 / BOP',
          content: `
              <div class="interface-form-grid">
                <div class="form-row">
                  <label>预设结构对</label>
                  <select id="interface_pair_preset">
                    ${this.pairPresets.map(item => `
                      <option value="${item.value}" ${preset === item.value ? 'selected' : ''}>${item.label}</option>
                    `).join('')}
                  </select>
                </div>
                <div class="form-row">
                  <label>主团簇数量</label>
                  <input id="interface_component_count" type="number" min="1" max="20" value="${window.escapeHtml(p.interface_component_count ?? 1)}">
                </div>
                <div class="form-row">
                  <label>PBC 阈值</label>
                  <input id="interface_pbc_threshold" type="number" step="0.5" value="${window.escapeHtml(p.interface_pbc_threshold ?? 10.0)}">
                </div>
                <div class="form-row">
                  <label>主团簇策略</label>
                  <select id="interface_component_policy">
                    <option value="top_n" selected>保留较大主团簇</option>
                  </select>
                </div>
              </div>
              <details>
                <summary>高级 BOP 参数</summary>
                <div class="interface-form-grid mt-2">
                  <div class="form-row">
                    <label>minfrenkel</label>
                    <input id="interface_minfrenkel" type="number" value="${window.escapeHtml(p.minfrenkel ?? 7)}">
                  </div>
                  <div class="form-row">
                    <label>cutoff_facearea</label>
                    <input id="interface_cutoff_facearea" type="number" step="0.001" value="${window.escapeHtml(p.cutoff_facearea_percent ?? 0.025)}">
                  </div>
                  <div class="form-row">
                    <label>q4_HCP_FCC</label>
                    <input id="interface_q4_hcp_fcc" type="number" step="0.01" value="${window.escapeHtml(p.q4_hcp_fcc ?? 0.16)}">
                  </div>
                </div>
              </details>
          `
        },
        {
          title: '运行',
          subtitle: '后端 / 进度 / 输出',
          content: `
              <div class="bop-run-box">
                <div class="form-row">
                  <label>计算后端</label>
                  <select id="interface_run_backend">
                    <option value="numba" ${(p.interface_backend || p.backend || 'numba') === 'numba' ? 'selected' : ''}>Numba</option>
                    <option value="cpu" ${(p.interface_backend || p.backend) === 'cpu' ? 'selected' : ''}>CPU</option>
                    <option value="gpu" ${(p.interface_backend || p.backend) === 'gpu' ? 'selected' : ''}>GPU</option>
                  </select>
                </div>
                <div>
                  <div class="progress-bar">
                    <div class="progress-fill" id="interface_progress_fill"></div>
                  </div>
                  <div class="subtle mt-1" id="interface_progress_text">未开始</div>
                </div>
              </div>
              <div class="bop-run-actions">
                <button class="btn btn-primary" id="btn_run_interface" type="button">开始标定</button>
                <button class="btn btn-danger" id="btn_cancel_interface" type="button">取消</button>
              </div>
              <div class="module-actions mt-2">
                <button class="btn btn-sm" id="btn_interface_viz" type="button">3D 视图</button>
              </div>
              <div id="interface_outputs" class="sr-only"></div>
              <div id="interface_frame_results" class="sr-only"></div>
          `
        }
      ]
    };

    return window.AnalysisWorkbench.render({
      className: 'interface-page',
      header: {
        title: '界面标定',
        subtitle: 'Interface classification · 结构类别组成与位置关系',
        status: { id: 'interface_status_line', text: '选择结构对与帧范围后开始标定' },
        secondaryActions: []
      },
      parameterRail,
      resultCanvas: {
        summaryId: 'interface_summary_strip',
        summaryItems: this.interfaceSummaryItems(this.emptyCounts(), null),
        visualization: {
          title: '界面截面预览',
          subtitle: '',
          content: '<div id="interface_visual_panel"></div>'
        },
        table: {
          title: '界面类别统计',
          subtitle: '类别 / 说明 / 占比 / 操作',
          content: '<div id="interface_result_panel"></div>'
        }
      },
      layerRail: {
        content: this.renderComputeEnvironment()
      },
      logDrawer: {
        title: '界面标定运行日志',
        id: 'interface_log',
        content: '等待标定...'
      }
    });
  },


  bindEvents() {
    const api = window.AppState.getApi();
    if (window.UI?.bindComputeEnvironmentPanel) window.UI.bindComputeEnvironmentPanel();

    const pairPreset = document.getElementById('interface_pair_preset');
    if (pairPreset) {
      pairPreset.onchange = () => {
        window.AppState.params.interface_pair_preset = window.valueOf('interface_pair_preset');
        window.AppState.saveConfig();
        this.renderResult(this._lastResult);
      };
    }
    const runBackend = document.getElementById('interface_run_backend');
    const paramBackend = document.getElementById('interface_backend');
    if (runBackend) {
      runBackend.onchange = () => {
        if (paramBackend) paramBackend.value = runBackend.value;
        window.AppState.params.interface_backend = runBackend.value;
        window.AppState.params.backend = runBackend.value;
        window.AppState.saveConfig();
      };
    }
    if (paramBackend) {
      paramBackend.onchange = () => {
        if (runBackend) runBackend.value = paramBackend.value;
        window.AppState.params.interface_backend = paramBackend.value;
        window.AppState.params.backend = paramBackend.value;
        window.AppState.saveConfig();
      };
    }

    const dumpButton = document.getElementById('btn_interface_dump_file');
    if (dumpButton) {
      dumpButton.onclick = async () => {
        if (window.InputFilePicker?.choose) {
          await window.InputFilePicker.choose({
            role: 'interface_dump',
            inputId: 'interface_dump',
            dialog: 'select_dump_path',
            options: {
              expectedRole: 'dump',
              maxFrames: 5000,
              frameSource: window.valueOf('interface_frame_source') || 'internal'
            },
            statusTarget: 'interface_frame_hint',
            onPath: () => this.resetFrameHint()
          });
          return;
        }
        const path = await api.select_dump_path();
        if (path) {
          window.setValue('interface_dump', path);
          window.AppState.params.interface_dump = path;
          this.resetFrameHint();
          window.AppState.saveConfig();
        }
      };
    }

    const neighborButton = document.getElementById('btn_interface_neighbor');
    if (neighborButton) {
      neighborButton.onclick = async () => {
        if (window.InputFilePicker?.choose) {
          await window.InputFilePicker.choose({
            role: 'interface_neighbor',
            inputId: 'interface_neighbor',
            dialog: 'select_path',
            options: { expectedRole: 'neighbor' },
            statusTarget: 'interface_frame_hint'
          });
          return;
        }
        const path = await api.select_file();
        if (path) {
          window.setValue('interface_neighbor', path);
          window.AppState.params.interface_neighbor = path;
          window.AppState.saveConfig();
        }
      };
    }

    const outButton = document.getElementById('btn_interface_out');
    if (outButton) {
      outButton.onclick = async () => {
        const path = await api.select_output_dir();
        if (path) {
          window.setValue('interface_out', path);
          window.AppState.params.interface_out = path;
          window.AppState.saveConfig();
        }
      };
    }

    const defaultOutButton = document.getElementById('btn_interface_default_out');
    if (defaultOutButton) {
      defaultOutButton.onclick = async () => {
        const dump = window.valueOf('interface_dump');
        const setOutput = path => {
          window.setValue('interface_out', path);
          window.AppState.params.interface_out = path;
          window.AppState.saveConfig();
        };
        if (dump && api?.prepare_output_dir) {
          const frame = window.valueOf('interface_start_frame') || '';
          const label = frame ? `frame_${frame}` : '';
          const res = await api.prepare_output_dir('interface', '', dump, label);
          if (res && res.success && res.path) {
            setOutput(res.path);
            return;
          }
        }
        const base = this.defaultBaseDir(dump);
        if (base) {
          setOutput(base);
        }
      };
    }

    this.bindFrameControls();

    const runButton = document.getElementById('btn_run_interface');
    if (runButton) runButton.onclick = async () => this.runInterface();
    const cancelButton = document.getElementById('btn_cancel_interface');
    if (cancelButton) {
      cancelButton.onclick = async () => {
        const text = document.getElementById('interface_progress_text');
        const log = document.getElementById('interface_log');
        if (text) text.innerText = '正在取消，等待当前计算步骤停止...';
        if (log) log.innerText += '\n已请求取消。';
        if (api?.cancel_analysis) {
          try {
            const res = await api.cancel_analysis();
            if (log && res?.message) log.innerText += `\n${res.message}`;
            window.AppState.statusBar(res?.success ? '界面标定正在取消...' : '取消失败', res?.success ? 'warn' : 'error');
          } catch (_) {}
        }
      };
    }
    const openButton = document.getElementById('btn_interface_open');
    if (openButton) {
      openButton.onclick = () => {
        const out = this._lastResult ? this._lastResult.output_dir : window.valueOf('interface_out');
        if (out) api.open_output_dir(out);
      };
    }
    const vizButton = document.getElementById('btn_interface_viz');
    if (vizButton) vizButton.onclick = () => this.openInViz();
    this.bindLayerMappingEvents();
  },

  bindFrameControls() {
    const frameModeEl = document.getElementById('interface_frame_mode');
    const frameSourceEl = document.getElementById('interface_frame_source');
    const frameListEl = document.getElementById('interface_frame_list');
    const intervalFields = document.getElementById('interface_interval_fields');
    const selectedFields = document.getElementById('interface_selected_fields');
    const frameChoiceButtons = Array.from(document.querySelectorAll('[data-interface-frame-choice]'));
    const frameSourceButtons = Array.from(document.querySelectorAll('[data-interface-frame-source-choice]'));

    const syncFrameMode = () => {
      const mode = frameModeEl ? frameModeEl.value : 'interval';
      const selectedMode = mode === 'selected' || mode === 'all';
      if (intervalFields) intervalFields.hidden = selectedMode;
      if (selectedFields) selectedFields.hidden = !selectedMode;
      if (frameListEl) {
        frameListEl.disabled = mode === 'all';
        frameListEl.placeholder = mode === 'all' ? '已选择全部扫描帧' : '例如 2000, 5000-10000';
      }
      frameChoiceButtons.forEach(button => {
        const active = button.dataset.interfaceFrameChoice === (selectedMode ? 'selected' : 'interval');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      frameSourceButtons.forEach(button => {
        const active = button.dataset.interfaceFrameSourceChoice === (frameSourceEl?.value || 'internal');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    };

    const setFrameMode = (mode, { keepList = false } = {}) => {
      if (!frameModeEl) return;
      frameModeEl.value = mode;
      if (mode === 'all' && !keepList && frameListEl) frameListEl.value = '';
      syncFrameMode();
      window.AppState.params.interface_frame_mode = frameModeEl.value;
      window.AppState.saveConfig();
    };

    frameChoiceButtons.forEach(button => {
      button.onclick = () => setFrameMode(button.dataset.interfaceFrameChoice === 'interval' ? 'interval' : 'selected', { keepList: true });
    });
    if (frameModeEl) frameModeEl.onchange = syncFrameMode;
    if (frameSourceEl) {
      frameSourceEl.onchange = () => {
        window.AppState.params.interface_frame_source = frameSourceEl.value;
        this.resetFrameHint();
        window.AppState.saveConfig();
        syncFrameMode();
      };
    }
    frameSourceButtons.forEach(button => {
      button.onclick = () => {
        if (frameSourceEl) frameSourceEl.value = button.dataset.interfaceFrameSourceChoice || 'internal';
        window.AppState.params.interface_frame_source = frameSourceEl?.value || 'internal';
        this.resetFrameHint();
        window.AppState.saveConfig();
        syncFrameMode();
      };
    });

    const scanButton = document.getElementById('btn_interface_scan_frames');
    if (scanButton) {
      scanButton.onclick = async () => {
        setFrameMode('selected', { keepList: true });
        await this.scanFrames();
        syncFrameMode();
      };
    }
    const allButton = document.getElementById('btn_interface_use_all_frames');
    if (allButton) {
      allButton.onclick = async () => {
        setFrameMode('all');
        await this.scanFrames();
        syncFrameMode();
      };
    }
    syncFrameMode();
  },

  updateFrameModeControls() {
    const mode = window.valueOf('interface_frame_mode') || 'interval';
    const intervalFields = document.getElementById('interface_interval_fields');
    const selectedFields = document.getElementById('interface_selected_fields');
    const selectedMode = mode === 'selected' || mode === 'all';
    if (intervalFields) intervalFields.hidden = selectedMode;
    if (selectedFields) selectedFields.hidden = !selectedMode;
    document.querySelectorAll('[data-interface-frame-choice]').forEach(button => {
      const active = button.dataset.interfaceFrameChoice === (selectedMode ? 'selected' : 'interval');
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const source = window.valueOf('interface_frame_source') || 'internal';
    document.querySelectorAll('[data-interface-frame-source-choice]').forEach(button => {
      const active = button.dataset.interfaceFrameSourceChoice === source;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  },

  resetFrameHint() {
    const hint = document.getElementById('interface_frame_hint');
    if (hint) hint.innerText = '';
  },



  async scanFrames() {
    const api = window.AppState.getApi();
    const dump = window.valueOf('interface_dump');
    const hint = document.getElementById('interface_frame_hint');
    if (!dump || !hint) return;
    hint.innerText = '正在扫描帧号...';
    const scanSource = window.valueOf('interface_frame_source') || 'internal';
    let res = await api.scan_dump_frames(dump, 5000, scanSource);
    const sourceEl = document.getElementById('interface_frame_source');
    if ((!res.success || !res.frames || !res.frames.length) && sourceEl) {
      const fallbackSource = scanSource === 'filename' ? 'internal' : 'filename';
      const fallback = await api.scan_dump_frames(dump, 5000, fallbackSource);
      if (fallback.success && fallback.frames && fallback.frames.length) {
        res = fallback;
        sourceEl.value = fallbackSource;
        window.AppState.params.interface_frame_source = fallbackSource;
        document.querySelectorAll('[data-interface-frame-source-choice]').forEach(button => {
          const active = button.dataset.interfaceFrameSourceChoice === fallbackSource;
          button.classList.toggle('active', active);
          button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      }
    }
    if (res.success && res.frames && res.frames.length) {
      const frames = res.frames.map(String);
      window.setValue('interface_start_frame', frames[0]);
      window.setValue('interface_end_frame', frames[frames.length - 1]);
      const preview = frames.slice(0, 12).join(', ');
      const sourceText = (sourceEl?.value || scanSource) === 'filename' ? '文件名末尾步数' : 'dump 内 timestep';
      hint.innerText = `已扫描到 ${res.count || frames.length} 帧（${sourceText}）：${preview}${frames.length > 12 ? ' ...' : ''}`;
    } else {
      hint.innerText = res.message || '未找到可用帧。';
    }
  },

  collectParams() {
    const p = window.AppState.params;
    p.interface_mode = 'structure_pair';
    p.interface_pair_preset = window.valueOf('interface_pair_preset') || 'fcc_hcp';
    p.interface_dump = window.valueOf('interface_dump');
    p.interface_neighbor = window.valueOf('interface_neighbor');
    p.interface_out = window.valueOf('interface_out');
    p.interface_frame_mode = window.valueOf('interface_frame_mode') || 'interval';
    p.interface_frame_list = window.valueOf('interface_frame_list');
    p.interface_frame_source = window.valueOf('interface_frame_source') || 'internal';
    p.interface_start_frame = window.valueOf('interface_start_frame') || '0';
    p.interface_end_frame = window.valueOf('interface_end_frame') || '10000';
    p.interface_interval_frame = window.valueOf('interface_interval_frame') || '1000';
    p.interface_backend = window.valueOf('interface_run_backend') || window.valueOf('interface_backend') || 'numba';
    p.interface_pbc_threshold = parseFloat(window.valueOf('interface_pbc_threshold') || '10.0');
    p.interface_component_policy = 'top_n';
    p.interface_component_count = parseInt(window.valueOf('interface_component_count') || '1', 10);
    p.minfrenkel = parseInt(window.valueOf('interface_minfrenkel') || '7', 10);
    p.cutoff_facearea_percent = parseFloat(window.valueOf('interface_cutoff_facearea') || '0.025');
    p.q4_hcp_fcc = parseFloat(window.valueOf('interface_q4_hcp_fcc') || '0.16');
    return p;
  },

  async runInterface() {
    const api = window.AppState.getApi();
    const p = this.collectParams();
    if (!p.interface_dump) {
      alert('请先选择 Atom Dump。');
      return;
    }
    if (p.interface_frame_mode === 'selected' && !p.interface_frame_list) {
      alert('请先输入或扫描指定帧。');
      return;
    }

    const btn = document.getElementById('btn_run_interface');
    const log = document.getElementById('interface_log');
    const outputs = document.getElementById('interface_outputs');
    const frames = document.getElementById('interface_frame_results');
    const statusLine = document.getElementById('interface_status_line');
    const progressFill = document.getElementById('interface_progress_fill');
    const progressText = document.getElementById('interface_progress_text');
    btn.disabled = true;
    if (progressFill) progressFill.style.width = '12%';
    if (progressText) progressText.innerText = '运行中';
    if (outputs) outputs.innerHTML = '';
    if (frames) frames.innerHTML = '';
    if (log) {
      log.classList.remove('is-ok', 'is-error');
      log.innerText = '正在运行界面标定...\n';
    }
    if (statusLine) statusLine.innerText = '正在标定，请稍候';
    window.AppState.statusBar('界面标定运行中...', 'running');
    window.AppState.saveConfig();

    try {
      let res;
      if (api.start_interface_classification && api.get_analysis_status && window.waitForAnalysisTask) {
        const started = await api.start_interface_classification({
          dump_file: p.interface_dump,
          out_dir: p.interface_out,
          neighbor_file: p.interface_neighbor || '',
          backend: p.interface_backend,
          pbc_threshold: p.interface_pbc_threshold,
          min_frenkel: p.minfrenkel,
          cutoff_facearea_percent: p.cutoff_facearea_percent,
          q4_hcp_fcc: p.q4_hcp_fcc,
          frame_source: p.interface_frame_source,
          interface_mode: 'structure_pair',
          pair_preset: p.interface_pair_preset,
          component_policy: 'top_n',
          component_count: p.interface_component_count,
          frame_mode: p.interface_frame_mode,
          frame_list: p.interface_frame_list,
          start_frame: p.interface_start_frame,
          end_frame: p.interface_end_frame,
          interval_frame: p.interface_interval_frame
        });
        if (!started || !started.success) {
          throw new Error((started && started.message) || '界面标定启动失败');
        }
        if (started.output_dir) {
          p.interface_out = started.output_dir;
          window.setValue('interface_out', started.output_dir);
        }
        res = await window.waitForAnalysisTask('interface', {
          onStatus: (status, newLogs) => {
            const pct = Number(status.progress_pct || 0);
            if (progressFill) progressFill.style.width = `${Math.max(12, Math.min(100, pct || 12))}%`;
            if (progressText) {
              progressText.innerText = status.status === 'cancelling'
                ? '正在取消，等待当前计算步骤停止...'
                : status.running ? `运行中 ${pct}%` : (status.cancelled ? '已取消' : status.status === 'completed' ? '完成' : '失败');
            }
            if (log && newLogs.length) {
              log.innerText += `${newLogs.join('\n')}\n`;
              log.scrollTop = log.scrollHeight;
            }
          }
        });
      } else {
        res = await api.run_interface_classification(
          p.interface_dump,
          p.interface_out,
          '',
          p.interface_neighbor || '',
          p.interface_backend,
          p.interface_pbc_threshold,
          p.minfrenkel,
          p.cutoff_facearea_percent,
          p.q4_hcp_fcc,
          p.interface_frame_source,
          'structure_pair',
          p.interface_pair_preset,
          'top_n',
          p.interface_component_count,
          p.interface_frame_mode,
          p.interface_frame_list,
          p.interface_start_frame,
          p.interface_end_frame,
          p.interface_interval_frame
        );
      }
      if (res.cancelled) {
        this.renderResult(null);
        if (progressFill) progressFill.style.width = '0%';
        if (progressText) progressText.innerText = '已取消，可重新开始';
        if (log) {
          log.classList.remove('is-ok', 'is-error');
          log.innerText += '\n界面标定已取消。';
        }
        if (statusLine) statusLine.innerText = '已取消';
        window.AppState.statusBar('界面标定已取消', 'idle');
      } else if (res.success) {
        this._lastResult = res;
        p.interface_out = res.output_dir;
        p.interface_frame_source = res.frame_source || p.interface_frame_source;
        p.viz_frame_timestep = String(res.timestep || '');
        this.renderResult(res);
        if (progressFill) progressFill.style.width = '100%';
        if (progressText) progressText.innerText = '完成';
        if (log) {
          log.classList.add('is-ok');
          log.innerText = `完成。Timestep: ${res.timestep}\n${res.log || ''}`;
        }
        if (statusLine) statusLine.innerText = `完成：${res.pair_label || '结构界面'}，Timestep ${res.timestep}`;
        window.AppState.statusBar('界面标定完成', 'idle');
      } else {
        this.renderResult(null);
        if (progressFill) progressFill.style.width = '100%';
        if (progressText) progressText.innerText = '失败';
        if (log) {
          log.classList.add('is-error');
          log.innerText = `错误：${res.message}`;
        }
        if (statusLine) statusLine.innerText = `失败：${res.message}`;
        window.AppState.statusBar('界面标定失败', 'error');
      }
    } catch (e) {
      this.renderResult(null);
      if (progressFill) progressFill.style.width = '100%';
      if (progressText) progressText.innerText = '异常';
      if (log) {
        log.classList.add('is-error');
        log.innerText = `执行异常：${e}`;
      }
      if (statusLine) statusLine.innerText = `异常：${e}`;
      window.AppState.statusBar('界面标定异常', 'error');
    } finally {
      btn.disabled = false;
      window.AppState.saveConfig();
    }
  },

  emptyCounts() {
    return { A_IF: 0, B_IF: 0, A_BULK: 0, B_BULK: 0, OTHER: 0 };
  },

  interfaceSummaryItems(counts, res) {
    const total = Object.values(counts || {}).reduce((sum, value) => sum + Number(value || 0), 0);
    const interfaceAtoms = Number(counts?.A_IF || 0) + Number(counts?.B_IF || 0);
    const major = this.labels.reduce((best, item) => {
      const value = Number(counts?.[item.key] || 0);
      return value > best.value ? { key: item.key, value } : best;
    }, { key: '-', value: 0 });
    return [
      { label: '总原子', value: total || '-', hint: res?.pair_label || this.selectedPair().label },
      { label: '界面原子', value: interfaceAtoms || '-', hint: total ? `${(100 * interfaceAtoms / total).toFixed(1)}%` : '等待数据' },
      { label: '主要界面类别', value: major.value ? major.key : '-', hint: 'A/B interface class' },
      { label: '当前帧', value: res?.timestep || '-', hint: res?.frames?.length > 1 ? `${res.frames.length} 帧` : 'Timestep' }
    ];
  },

  renderInterfaceVisual(counts, res, pair, midpointCount) {
    const total = Object.values(counts || {}).reduce((sum, value) => sum + Number(value || 0), 0);
    const pct = value => total ? (100 * Number(value || 0) / total) : 0;
    const mode = this._visualMode || 'section';
    const axis = window.AppState.params.interface_preview_axis || 'Z';
    const binWidth = window.AppState.params.interface_bin_width || 2.0;
    const center = res?.interface_center ?? 52.4;
    const thickness = res?.interface_thickness ?? (total ? Math.max(4, Math.min(18, pct(counts.A_IF) + pct(counts.B_IF))) : 8.6);
    const visible = {
      bulk: window.AppState.params.interface_show_bulk !== false,
      iface: window.AppState.params.interface_show_iface !== false,
      other: Boolean(window.AppState.params.interface_show_other)
    };
    const modeButton = (value, label) => `
      <button class="interface-preview-tab ${mode === value ? 'is-active' : ''}" type="button" onclick="window.InterfaceModule.setPreviewMode('${value}')">${label}</button>
    `;
    const legend = this.labels.map(item => `
      <span><i class="interface-swatch" style="background:${window.escapeHtml(item.color || 'var(--muted)')}"></i>${window.escapeHtml(item.name)}</span>
    `).join('');
    const sectionPlane = axis === 'Z' ? 'XY' : axis === 'Y' ? 'XZ' : 'YZ';
    const sectionHeatmap = () => {
      const cols = 72;
      const rows = 28;
      const w = 720;
      const h = 260;
      const cellW = w / cols;
      const cellH = h / rows;
      const heatClass = value => `h${Math.max(0, Math.min(8, Math.round(value * 8)))}`;
      const cells = [];
      for (let row = 0; row < rows; row++) {
        const y = row / (rows - 1);
        for (let col = 0; col < cols; col++) {
          const x = col / (cols - 1);
          const roughCenter = 0.5 + 0.055 * Math.sin(x * Math.PI * 2.4) + 0.022 * Math.sin(x * Math.PI * 8.2);
          const interfaceCore = Math.exp(-Math.pow((y - roughCenter) / 0.065, 2));
          const sideA = Math.exp(-Math.pow((y - 0.26) / 0.22, 2)) * 0.22;
          const sideB = Math.exp(-Math.pow((y - 0.74) / 0.22, 2)) * 0.22;
          const fine = 0.06 * Math.sin(col * 1.7 + row * 0.73) + 0.035 * Math.sin(col * 0.33);
          const value = Math.max(0, Math.min(1, interfaceCore * 0.86 + sideA + sideB + fine));
          cells.push(`<rect class="${heatClass(value)}" x="${(col * cellW).toFixed(2)}" y="${(row * cellH).toFixed(2)}" width="${(cellW + 0.25).toFixed(2)}" height="${(cellH + 0.25).toFixed(2)}"></rect>`);
        }
      }
      const centerLine = Array.from({ length: 90 }).map((_, index) => {
        const x = (index / 89) * w;
        const y = h * (0.5 + 0.055 * Math.sin((index / 89) * Math.PI * 2.4) + 0.022 * Math.sin((index / 89) * Math.PI * 8.2));
        return `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      const upperLine = centerLine.replace(/,([0-9.]+)/g, (_, y) => `,${(Number(y) - h * 0.095).toFixed(1)}`);
      const lowerLine = centerLine.replace(/,([0-9.]+)/g, (_, y) => `,${(Number(y) + h * 0.095).toFixed(1)}`);
      return `
        <svg class="interface-section-heatmap" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="界面截面强度热图">
          <g class="interface-heat-cells">${cells.join('')}</g>
          <path class="interface-heat-boundary" d="${upperLine}"></path>
          <path class="interface-heat-boundary" d="${lowerLine}"></path>
          <path class="interface-heat-center" d="${centerLine}"></path>
          ${visible.iface ? `<circle class="interface-marker aif" cx="${w * 0.43}" cy="${h * 0.47}" r="5"></circle><circle class="interface-marker bif" cx="${w * 0.58}" cy="${h * 0.54}" r="5"></circle>` : ''}
          ${visible.other ? `<circle class="interface-marker other" cx="${w * 0.70}" cy="${h * 0.36}" r="4"></circle>` : ''}
        </svg>
        <div class="interface-section-colorbar">
          <span>low</span><i></i><span>interface</span>
        </div>
      `;
    };
    const layerChip = (item, active, kind) => `
      <button class="interface-layer-chip ${active ? 'is-active' : ''}" type="button" onclick="window.InterfaceModule.togglePreviewLayer('${kind}')">
        <i style="background:${window.escapeHtml(item.color || 'var(--muted)')}"></i>${window.escapeHtml(item.name)}
      </button>
    `;
    const profileLegend = () => this.labels.map(item => `
      <span><i class="interface-swatch" style="background:${window.escapeHtml(item.color || 'var(--muted)')}"></i>${window.escapeHtml(item.name)}</span>
    `).join('');
    const profileSvg = () => {
      const labels = this.labels;
      const bins = 48;
      const w = 640;
      const h = 220;
      const pad = { left: 54, right: 42, top: 22, bottom: 36 };
      const plotW = w - pad.left - pad.right;
      const plotH = h - pad.top - pad.bottom;
      const gaussian = (x, mu, sigma) => Math.exp(-Math.pow((x - mu) / sigma, 2));
      const make = (mu, sigma, floor, amp) => Array.from({ length: bins }, (_, i) => {
        const x = i / (bins - 1);
        return Math.min(1, floor + amp * gaussian(x, mu, sigma));
      });
      const rawProfiles = [
        { item: labels[2], values: make(0.18, 0.24, 0.02, 0.95), active: visible.bulk },
        { item: labels[0], values: make(0.47, 0.10, 0.01, 0.72), active: visible.iface },
        { item: labels[1], values: make(0.53, 0.10, 0.01, 0.72), active: visible.iface },
        { item: labels[3], values: make(0.82, 0.24, 0.02, 0.95), active: visible.bulk },
        { item: labels[4], values: make(0.50, 0.34, 0.0, Math.min(0.28, pct(counts.OTHER) / 120)), active: visible.other }
      ].filter(profile => profile.active);
      const totals = Array.from({ length: bins }, (_, i) => Math.max(0.001, rawProfiles.reduce((sum, profile) => sum + profile.values[i], 0)));
      const xAt = i => pad.left + (i / (bins - 1)) * plotW;
      const yAt = value => pad.top + (1 - value) * plotH;
      const pathFor = values => values.map((value, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(value / totals[i]).toFixed(1)}`).join(' ');
      const areaFor = values => `${pathFor(values)} L${pad.left + plotW},${pad.top + plotH} L${pad.left},${pad.top + plotH} Z`;
      const profiles = rawProfiles.map(profile => {
        const color = window.escapeHtml(profile.item.color || 'var(--muted)');
        return `
          <path class="interface-profile-area" d="${areaFor(profile.values)}" style="--line-color:${color};"></path>
          <path class="interface-profile-line" d="${pathFor(profile.values)}" style="--line-color:${color};"></path>
        `;
      }).join('');
      return `
        <svg class="interface-profile-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="沿界面法向的类别比例分布">
          <g class="interface-profile-grid">
            <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}"></line>
            <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${pad.left + plotW}" y2="${pad.top + plotH}"></line>
            <line x1="${pad.left}" y1="${pad.top + plotH * 0.5}" x2="${pad.left + plotW}" y2="${pad.top + plotH * 0.5}"></line>
            <line x1="${pad.left + plotW * 0.5}" y1="${pad.top}" x2="${pad.left + plotW * 0.5}" y2="${pad.top + plotH}"></line>
            <line x1="${pad.left + plotW * 0.43}" y1="${pad.top}" x2="${pad.left + plotW * 0.43}" y2="${pad.top + plotH}"></line>
            <line x1="${pad.left + plotW * 0.57}" y1="${pad.top}" x2="${pad.left + plotW * 0.57}" y2="${pad.top + plotH}"></line>
          </g>
          <text class="interface-profile-axis" x="8" y="${pad.top + 4}">比例</text>
          <text class="interface-profile-tick" x="${pad.left - 8}" y="${pad.top + 4}">100%</text>
          <text class="interface-profile-tick" x="${pad.left - 8}" y="${pad.top + plotH * 0.5 + 4}">50%</text>
          <text class="interface-profile-tick" x="${pad.left - 8}" y="${pad.top + plotH + 4}">0</text>
          ${profiles}
          <text class="interface-profile-center-label" x="${pad.left + plotW * 0.5 + 7}" y="${pad.top + plotH - 10}">center</text>
          <text class="interface-profile-x-label" x="${pad.left + plotW}" y="${h - 8}">${window.escapeHtml(axis)} coordinate</text>
        </svg>
      `;
    };

    if (mode === 'normal') {
      const axisButton = value => `
        <button class="interface-axis-button ${axis === value ? 'is-active' : ''}" type="button" onclick="window.InterfaceModule.setPreviewAxis('${value}')">${value}</button>
      `;
      return `
        <div class="interface-preview-panel">
          <div class="interface-preview-toolbar">
            <div class="interface-preview-tabs">${modeButton('section', '界面截面预览')}${modeButton('normal', '界面法向分布')}</div>
            <div class="interface-preview-controls">
              <span class="control-label">法向</span>
              <div class="control-group">${axisButton('X')}${axisButton('Y')}${axisButton('Z')}</div>
              <label class="control-field"><span>分箱</span><input type="number" min="0.5" step="0.5" value="${window.escapeHtml(binWidth)}" onchange="window.InterfaceModule.setBinWidth(this.value)"><span>Å</span></label>
            </div>
          </div>
          <div class="interface-normal-chart">
            <div class="interface-profile-legend">${profileLegend()}</div>
            ${profileSvg()}
            <div class="interface-normal-meta">
              <span>当前帧：${window.escapeHtml(String(res?.timestep || '-'))}</span>
              <span>界面厚度：${window.escapeHtml(Number(thickness).toFixed(1))} Å</span>
            </div>
          </div>
          <div class="interface-preview-actions is-placeholder" aria-hidden="true">
            <button class="btn btn-sm" type="button">占位</button>
            <button class="btn btn-sm" type="button">占位</button>
            <button class="btn btn-sm" type="button">占位</button>
            <button class="btn btn-sm" type="button">占位</button>
          </div>
          <div class="interface-relationship-legend">${legend}</div>
        </div>
      `;
    }

    return `
      <div class="interface-preview-panel">
        <div class="interface-preview-toolbar">
          <div class="interface-preview-tabs">${modeButton('section', '界面截面预览')}${modeButton('normal', '界面法向分布')}</div>
          <div class="interface-preview-controls">
            <span class="control-label">截面</span>
            <div class="control-group">
              <select onchange="window.InterfaceModule.setPreviewAxis(this.value)">
                <option value="Z" ${axis === 'Z' ? 'selected' : ''}>XY</option>
                <option value="Y" ${axis === 'Y' ? 'selected' : ''}>XZ</option>
                <option value="X" ${axis === 'X' ? 'selected' : ''}>YZ</option>
              </select>
            </div>
            <span class="control-value">${axis} = ${window.escapeHtml(Number(center).toFixed(1))} Å</span>
          </div>
        </div>
        <div class="interface-section-preview">
          <div class="interface-section-meta">
            <strong>${window.escapeHtml(sectionPlane)} 截面</strong>
            <span>${axis} = ${window.escapeHtml(Number(center).toFixed(1))} Å · 当前帧 ${window.escapeHtml(String(res?.timestep || '-'))}</span>
          </div>
          <div class="interface-section-plot" role="img" aria-label="界面截面类别预览">
            ${sectionHeatmap()}
          </div>
        </div>
        <div class="interface-preview-actions">
          ${layerChip(this.labels[2], visible.bulk, 'bulk')}
          ${layerChip(this.labels[0], visible.iface, 'iface')}
          ${layerChip(this.labels[4], visible.other, 'other')}
          <button class="btn btn-sm" type="button" onclick="window.InterfaceModule.sendToViz()">发送到 3D</button>
        </div>
        <div class="interface-relationship-legend">${legend}</div>
      </div>
    `;
  },

  setPreviewMode(mode) {
    this._visualMode = mode === 'normal' ? 'normal' : 'section';
    const visual = document.getElementById('interface_visual_panel');
    const counts = this._lastResult?.counts || this.emptyCounts();
    if (visual) visual.innerHTML = this.renderInterfaceVisual(counts, this._lastResult, this.selectedPair(), Number(this._lastResult?.midpoint_count || 0));
  },

  setPreviewAxis(axis) {
    window.AppState.params.interface_preview_axis = ['X', 'Y', 'Z'].includes(axis) ? axis : 'Z';
    window.AppState.saveConfig();
    this.setPreviewMode(this._visualMode);
  },

  setBinWidth(value) {
    window.AppState.params.interface_bin_width = Number(value || 2);
    window.AppState.saveConfig();
    this.setPreviewMode('normal');
  },

  togglePreviewLayer(kind) {
    const key = kind === 'bulk' ? 'interface_show_bulk' : kind === 'iface' ? 'interface_show_iface' : 'interface_show_other';
    const current = key === 'interface_show_other' ? Boolean(window.AppState.params[key]) : window.AppState.params[key] !== false;
    window.AppState.params[key] = !current;
    window.AppState.saveConfig();
    this.setPreviewMode(this._visualMode);
  },

  renderInterfaceTable(counts) {
    const total = Object.values(counts || {}).reduce((sum, value) => sum + Number(value || 0), 0);
    const pct = value => total ? (100 * Number(value || 0) / total) : 0;
    return `
      <table class="interface-class-table">
        <thead>
          <tr><th>类别</th><th>说明</th><th>占比</th><th>操作</th></tr>
        </thead>
        <tbody>
          ${this.labels.map(item => `
            <tr>
              <td><span class="interface-swatch" style="background:${window.escapeHtml(item.color || 'var(--muted)')}"></span>${window.escapeHtml(item.name)}</td>
              <td>${window.escapeHtml(item.desc)}</td>
              <td>
                <div class="bop-ratio-cell">
                  <span>${window.escapeHtml(`${pct(counts[item.key]).toFixed(2)}%`)}</span>
                  <i style="width:${Math.max(0, Math.min(100, pct(counts[item.key]))).toFixed(2)}%; background:${window.escapeHtml(item.color || 'var(--muted)')}"></i>
                </div>
              </td>
              <td>
                <div class="class-action-row">
                  <button class="btn btn-sm" type="button" onclick="window.InterfaceModule.sendToViz({ layerId: 'interface.${window.escapeHtml(item.key)}', focus: true })">聚焦</button>
                  <button class="btn btn-sm" type="button" onclick="window.InterfaceModule.sendToViz({ layerId: 'interface.${window.escapeHtml(item.key)}', isolate: true })">隔离显示</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  },

  renderResult(res) {
    const panel = document.getElementById('interface_result_panel');
    const tsEl = document.getElementById('interface_result_timestep');
    const outEl = document.getElementById('interface_outputs');
    const frameEl = document.getElementById('interface_frame_results');
    if (!panel) return;

    const counts = res && res.counts ? res.counts : this.emptyCounts();
    const total = Object.values(counts).reduce((sum, value) => sum + Number(value || 0), 0);
    const interfaceAtoms = Number(counts.A_IF || 0) + Number(counts.B_IF || 0);
    const bulkAtoms = Number(counts.A_BULK || 0) + Number(counts.B_BULK || 0);
    const otherAtoms = Number(counts.OTHER || 0);
    const midpointCount = res ? Number(res.midpoint_count || 0) : 0;
    const pct = value => total ? (100 * Number(value || 0) / total) : 0;
    const pair = res ? { label: res.pair_label || '结构界面', sideA: res.side_a || 'A', sideB: res.side_b || 'B' } : this.selectedPair();
    const frameCount = res && res.frames ? res.frames.length : 0;

    if (tsEl) {
      tsEl.innerText = res ? `Timestep ${res.timestep}${frameCount > 1 ? ` | ${frameCount} 帧` : ''}` : '等待运行';
    }

    const summary = document.getElementById('interface_summary_strip');
    if (summary && window.AnalysisSummaryStrip) {
      summary.innerHTML = window.AnalysisSummaryStrip.renderItems(this.interfaceSummaryItems(counts, res));
    }
    const visual = document.getElementById('interface_visual_panel');
    if (visual) visual.innerHTML = this.renderInterfaceVisual(counts, res, pair, midpointCount);
    panel.innerHTML = this.renderInterfaceTable(counts);
    this.refreshLayerMapping(counts, midpointCount);

    if (outEl) outEl.innerHTML = '';

    if (frameEl) {
      frameEl.innerHTML = '';
    }
  },

  openInViz() {
    this.sendToViz();
  },

  layerSpecs(counts = null, midpointCount = null) {
    const c = counts || (this._lastResult && this._lastResult.counts) || this.emptyCounts();
    const midCount = midpointCount !== null && midpointCount !== undefined
      ? midpointCount
      : Number(this._lastResult?.midpoint_count || 0);
    return this.labels.map(item => ({
      id: `interface.${item.key}`,
      label: item.name,
      count: Number(c[item.key] || 0),
      color: item.color,
      opacity: item.key.includes('BULK') ? 0.3 : item.key === 'OTHER' ? 0 : 1,
      visible: item.key !== 'OTHER',
      status: this._lastResult ? '就绪' : '待生成',
      action: 'focus-layer',
      actionLabel: '聚焦',
      description: item.desc
    })).concat([{
      id: 'interface.midpoints',
      label: 'MID / 界面中点',
      count: midCount,
      color: window.VisualTheme?.colors?.midpoint,
      opacity: 1,
      visible: true,
      status: this._lastResult ? '就绪' : '待生成',
      action: 'focus-layer',
      actionLabel: '聚焦',
      description: '界面伪原子'
    }]);
  },

  renderLayerMapping(counts = null, midpointCount = null) {
    return window.UI.renderLayerMappingPanel({
      id: 'interface_layer_mapping',
      title: '3D 图层映射 (Interface)',
      subtitle: '界面类别',
      layers: this.layerSpecs(counts, midpointCount),
      actions: [
        { id: 'btn_interface_view_frame', label: '查看当前帧' },
        { id: 'btn_interface_send_layers', label: '发送结果到 3D 图层' },
        { id: 'btn_interface_open_result_dir', label: '打开结果目录' }
      ]
    });
  },

  renderComputeEnvironment() {
    return window.UI.renderComputeStatusPanel({
      id: 'interface_compute_environment',
      module: '界面标定',
      backendKey: 'interface_backend'
    });
  },

  refreshLayerMapping(counts = null, midpointCount = null) {
    const panel = document.getElementById('interface_layer_mapping');
    if (!panel || !window.UI?.renderLayerMappingPanel) return;
    panel.outerHTML = this.renderLayerMapping(counts, midpointCount);
    this.bindLayerMappingEvents();
  },

  sendToViz(options = {}) {
    const res = this._lastResult;
    const out = (res && res.output_dir) || window.valueOf('interface_out') || window.AppState.params.interface_out || '';
    if (!out) {
      alert('请先生成或选择界面标定结果目录。');
      return;
    }
    const frame = (res && res.timestep)
      || window.valueOf('interface_frame_list')
      || window.AppState.params.interface_timestep
      || window.AppState.params.viz_frame_timestep
      || '';
    const p = window.AppState.params;
    p.interface_out = out;
    p.active_viz_dir = out;
    p.viz_dir = out;
    p.out_dir = out;
    p.viz_frame_timestep = String(frame || '');
    p.viz_color_scheme = 'structure_interface';
    p.active_cages_json = '';
    p._auto_select_layer_id = options.layerId || '';
    p._auto_isolate_layer = Boolean(options.isolate);
    p._auto_focus_layer = Boolean(options.focus || options.isolate);
    window.AppState.saveConfig();
    window.switchModule('viz');
  },

  bindLayerMappingEvents() {
    const viewFrame = document.getElementById('btn_interface_view_frame');
    if (viewFrame) viewFrame.onclick = () => this.sendToViz();
    const sendLayers = document.getElementById('btn_interface_send_layers');
    if (sendLayers) sendLayers.onclick = () => this.sendToViz();
    const openDir = document.getElementById('btn_interface_open_result_dir');
    if (openDir) {
      openDir.onclick = async () => {
        const out = (this._lastResult || {}).output_dir || window.valueOf('interface_out');
        const api = window.AppState.getApi();
        if (out && api?.open_output_dir) await api.open_output_dir(out);
      };
    }
    document.querySelectorAll('#interface_layer_mapping [data-layer-action]').forEach(button => {
      button.onclick = () => this.sendToViz({ layerId: button.dataset.layerId || '', focus: true });
    });
  },

  destroy() {}
};
