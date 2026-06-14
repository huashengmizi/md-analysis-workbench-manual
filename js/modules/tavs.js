window.TavsModule = {
  _lastResult: null,
  _chartInstance: null,
  _sortedCages: [],
  _lastSpectrum: null,
  _spectrumResizeObserver: null,
  _spectrumResizeRaf: null,

  TAVS_INFO: [
    { type: 'SVA', label: '小空位聚集体', color: window.VisualTheme?.phaseColors?.TAVS_SVA },
    { type: 'QVA', label: '准空位笼', color: window.VisualTheme?.phaseColors?.TAVS_QVA },
    { type: 'MVA', label: '单空位笼', color: window.VisualTheme?.phaseColors?.TAVS_MVA },
    { type: 'DVA', label: '双空位笼', color: window.VisualTheme?.phaseColors?.TAVS_DVA },
    { type: 'TrVA', label: '三空位笼', color: window.VisualTheme?.phaseColors?.TAVS_TrVA },
    { type: 'TeVA', label: '四空位笼', color: window.VisualTheme?.phaseColors?.TAVS_TeVA },
    { type: 'AVA', label: '关联空位聚集体', color: window.VisualTheme?.phaseColors?.TAVS_AVA },
    { type: 'JVA', label: '接合空位聚集体', color: window.VisualTheme?.phaseColors?.TAVS_JVA },
    { type: 'VCA', label: '复杂空位聚集体', color: window.VisualTheme?.phaseColors?.TAVS_VCA },
    { type: 'DL', label: '位错环', color: window.VisualTheme?.phaseColors?.TAVS_DL },
    { type: 'GB', label: '晶界', color: window.VisualTheme?.phaseColors?.TAVS_GB }
  ],

  init() {
    this.bindEvents();
    this.renderStats({ counts: {}, volume_spectrum: null });
    this.bindSpectrumResize();
    if (window.BarChart) {
      const canvas = document.getElementById('tavs_chart');
      this._chartInstance = canvas ? new window.BarChart(canvas) : null;
    }
  },

  tavsSummaryItems(res = {}) {
    const counts = res.counts || {};
    return [
      { label: 'BVA 原子', value: this.formatMetric(res.bva_count || counts.BVA || 0, 0), hint: 'Surface / BVA' },
      { label: '总空位', value: this.formatMetric(res.cage_count || 0, 0), hint: 'Vacancy cages' },
      { label: '净空位', value: this.formatMetric(counts.NTV || 0, 0), hint: 'Net vacancy' },
      { label: 'Cage 数量', value: this.formatMetric((res.cages || []).length || res.cage_count || 0, 0), hint: '当前结果' }
    ];
  },

  defaultFrameMode(p) {
    return p.tavs_frame_mode || p.bop_frame_mode || (p.tavs_dump_timestep ? 'selected' : 'interval');
  },

  defaultFrameSource(p) {
    return p.tavs_frame_source || p.bop_frame_source || 'internal';
  },

  defaultFrameList(p) {
    return p.tavs_frame_list || p.tavs_dump_timestep || p.bop_frame_list || '';
  },

  defaultStart(p) {
    return p.tavs_start_frame ?? p.start_frame ?? 0;
  },

  defaultEnd(p) {
    return p.tavs_end_frame ?? p.end_frame ?? 10000;
  },

  defaultInterval(p) {
    return p.tavs_interval_frame ?? p.interval_frame ?? 1000;
  },

  formatFrameSelection(frames = []) {
    if (window.BopModule?.formatFrameSelection) return window.BopModule.formatFrameSelection(frames);
    return Array.from(new Set(frames.map(Number)))
      .filter(value => Number.isFinite(value))
      .sort((a, b) => a - b)
      .join(', ');
  },

  firstFrameFromSelection(text) {
    const token = String(text || '').split(/[\s,;]+/).find(item => /^-?\d+(?:\.\.|:|-)?-?\d*$/.test(item));
    if (!token) return '';
    const match = token.match(/^-?\d+/);
    return match ? match[0] : '';
  },

  render() {
    const p = window.AppState.params;
    const frameMode = this.defaultFrameMode(p);
    const frameSource = this.defaultFrameSource(p);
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
                  <input id="tavs_dump" value="${window.escapeHtml(p.tavs_dump || p.dump_path || '')}">
                  <button class="btn" id="btn_tavs_dump">选择</button>
                </div>
              </div>
              <div class="form-row">
                <label>Neighbor List</label>
                <div class="input-row bop-path-row">
                  <input id="tavs_neighbor" value="${window.escapeHtml(p.tavs_neighbor || p.neighbor_path || '')}">
                  <button class="btn" id="btn_tavs_neighbor">选择</button>
                </div>
              </div>
            </div>
            <div class="form-row">
              <label>输出目录</label>
              <div class="input-row input-row-actions analysis-output-row">
                <input id="tavs_out" value="${window.escapeHtml(p.tavs_out || p.out_dir || p.bop_out || '')}">
                <button class="btn" id="btn_tavs_out">浏览</button>
                <button class="btn" id="btn_tavs_out_default">默认</button>
              </div>
            </div>
            <div class="frame-scan-result tavs-frame-hint" id="tavs_frame_hint"></div>
          `
        },
        {
          title: '帧选择',
          subtitle: '固定间隔 / 指定帧',
          content: `
            <select id="tavs_frame_mode" class="sr-only">
              <option value="interval" ${frameMode === 'interval' ? 'selected' : ''}>固定间隔</option>
              <option value="all" ${frameMode === 'all' ? 'selected' : ''}>全部扫描帧</option>
              <option value="selected" ${frameMode === 'selected' ? 'selected' : ''}>指定帧列表</option>
            </select>
            <select id="tavs_frame_source" class="sr-only">
              <option value="internal" ${frameSource === 'internal' ? 'selected' : ''}>dump timestep</option>
              <option value="filename" ${frameSource === 'filename' ? 'selected' : ''}>文件名帧号</option>
            </select>
            <input id="tavs_dump_frame" class="sr-only" value="${window.escapeHtml(p.tavs_dump_timestep || this.firstFrameFromSelection(this.defaultFrameList(p)) || '')}">

            <div class="bop-frame-switch" role="group" aria-label="帧选择方式">
              <button class="bop-frame-option" type="button" data-tavs-frame-choice="interval">
                <strong>固定间隔</strong>
                <span>起始 / 结束 / 间隔</span>
              </button>
              <button class="bop-frame-option" type="button" data-tavs-frame-choice="selected">
                <strong>指定帧列表</strong>
                <span>扫描全部或手动范围</span>
              </button>
            </div>
            <div class="frame-source-switch" role="group" aria-label="帧来源">
              <span>帧来源</span>
              <button class="frame-source-option" type="button" data-tavs-frame-source-choice="internal">文件中</button>
              <button class="frame-source-option" type="button" data-tavs-frame-source-choice="filename">文件名</button>
            </div>

            <div id="tavs_interval_fields" class="bop-frame-panel">
              <div class="grid-3 compact-grid">
                <div class="form-row"><label>起始帧</label><input id="tavs_start_frame" type="number" value="${window.escapeHtml(this.defaultStart(p))}"></div>
                <div class="form-row"><label>结束帧</label><input id="tavs_end_frame" type="number" value="${window.escapeHtml(this.defaultEnd(p))}"></div>
                <div class="form-row"><label>间隔帧</label><input id="tavs_interval_frame" type="number" min="1" value="${window.escapeHtml(this.defaultInterval(p))}"></div>
              </div>
            </div>

            <div id="tavs_selected_fields" class="bop-frame-panel">
              <div class="bop-frame-actions">
                <button class="btn" id="btn_tavs_scan_frames" type="button">扫描帧号</button>
                <button class="btn" id="btn_tavs_use_all_frames" type="button">选择全部帧</button>
              </div>
              <div class="form-row">
                <label>手动指定帧 / 范围</label>
                <div class="input-row">
                  <input id="tavs_frame_list" value="${window.escapeHtml(this.defaultFrameList(p))}" placeholder="例如 0, 1300, 2800-3600">
                </div>
              </div>
            </div>
          `
        },
        {
          title: '运行参数',
          subtitle: 'Vacancy detection',
          content: `
            <div class="grid-2">
              <div class="form-row">
                <label>检测阈值 T</label>
                <input id="tavs_threshold" type="number" step="0.01" value="${p.tavs_threshold || 1.03}">
              </div>
              <div class="form-row">
                <label>体积列索引</label>
                <input id="tavs_vol_col" type="number" value="${p.tavs_volume_column || 13}">
              </div>
            </div>
            <div class="form-row">
              <label>单空位体积 Vv</label>
              <input id="tavs_vv" placeholder="自动根据晶格常数估算" value="${window.escapeHtml(p.tavs_vv || '')}">
            </div>
          `
        },
        {
          title: '运行',
          subtitle: '后端 / 进度 / 输出',
          content: `
            <div class="bop-run-box">
              <div class="form-row">
                <label>计算后端</label>
                <select id="tavs_backend">
                  <option value="numba" ${(p.backend || 'numba') === 'numba' ? 'selected' : ''}>Numba</option>
                  <option value="cpu" ${p.backend === 'cpu' ? 'selected' : ''}>CPU</option>
                  <option value="gpu" ${p.backend === 'gpu' ? 'selected' : ''}>GPU</option>
                </select>
              </div>
              <div>
                <div class="progress-bar">
                  <div class="progress-fill" id="tavs_progress_fill"></div>
                </div>
                <div class="subtle mt-1" id="tavs_progress_text">未开始</div>
              </div>
            </div>
            <div class="bop-run-actions">
              <button class="btn btn-primary" id="btn_run_tavs" type="button">开始分析</button>
              <button class="btn btn-danger" id="btn_cancel_tavs" type="button">取消</button>
            </div>
            <div class="module-actions mt-2">
              <button class="btn btn-sm" id="btn_tavs_viz" type="button">3D 视图</button>
            </div>
          `
        }
      ]
    };

    return window.AnalysisWorkbench.render({
      className: 'tavs-page',
      header: {
        title: 'TAVS 空位分析',
        subtitle: 'Voronoi vacancy analysis · 归一化体积谱与空位笼',
        status: '中央画布显示体积谱与 Vacancy Cages',
        secondaryActions: []
      },
      parameterRail,
      resultCanvas: {
        summaryId: 'tavs_summary_strip',
        summaryItems: this.tavsSummaryItems(this._lastResult || {}),
        visualization: {
          title: '归一化体积谱',
          subtitle: 'V / Vref',
          content: `
            <div class="tavs-spectrum-panel">
              <div class="tavs-spectrum-canvas-wrap">
                <canvas id="tavs_volume_spectrum"></canvas>
              </div>
            </div>
          `
        },
        table: {
          title: '空位类别统计',
          subtitle: '类别 / 说明 / 占比 / 操作',
          content: `
            <div class="tavs-cage-table-wrap">
              <table class="data-table tavs-cage-table analysis-stat-table">
                <thead>
                  <tr>
                    <th>类别</th>
                    <th>说明</th>
                    <th>占比</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody id="tavs_type_tbody">${this.renderTavsTypeRows(this._lastResult || {})}</tbody>
              </table>
            </div>
          `
        }
      },
      layerRail: {
        content: this.renderComputeEnvironment()
      },
      logDrawer: {
        title: 'TAVS 运行日志',
        id: 'tavs_log',
        content: '等待分析...'
      }
    });
  },

  bindEvents() {
    const api = window.AppState.getApi();
    if (window.UI?.bindComputeEnvironmentPanel) window.UI.bindComputeEnvironmentPanel();

    const backendSelect = document.getElementById('tavs_backend');
    if (backendSelect) {
      backendSelect.onchange = () => {
        window.AppState.params.backend = backendSelect.value;
        window.AppState.saveConfig();
      };
    }
    
    document.getElementById('btn_tavs_neighbor').onclick = async () => {
      await window.InputFilePicker.choose({
        role: 'neighbor',
        inputId: 'tavs_neighbor',
        dialog: 'select_path',
        options: { expectedRole: 'neighbor' },
        statusTarget: 'tavs_frame_hint'
      });
    };
    
    document.getElementById('btn_tavs_dump').onclick = async () => {
      await window.InputFilePicker.choose({
        role: 'tavs_dump',
        inputId: 'tavs_dump',
        dialog: 'select_dump_path',
        options: {
          expectedRole: 'dump',
          maxFrames: 5000,
          frameSource: window.valueOf('tavs_frame_source') || 'internal'
        },
        statusTarget: 'tavs_frame_hint',
        onPath: () => this.resetFrameSelect()
      });
    };

    this.bindFrameControls();

    document.getElementById('btn_tavs_out').onclick = async () => {
      await window.InputFilePicker.choose({
        role: 'tavs_output_dir',
        inputId: 'tavs_out',
        dialog: 'select_output_dir',
        options: { expectedRole: 'output_dir' }
      });
    };

    document.getElementById('btn_tavs_out_default').onclick = async () => {
      const dump = window.valueOf('tavs_dump');
      const frame = this.effectiveRunFrame();
      if (dump) {
        const setOutput = path => {
          window.setValue('tavs_out', path);
          window.AppState.params.tavs_out = path;
          window.AppState.saveConfig();
        };
        if (api?.prepare_output_dir) {
          const label = frame ? `frame_${frame}` : '';
          const res = await api.prepare_output_dir('tavs', '', dump, label);
          if (res && res.success && res.path) {
            setOutput(res.path);
            return;
          }
        }
        const parts = dump.split(/[\\/]/);
        const name = parts.pop();
        const dir = parts.join('/');
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const framePart = frame ? `_frame_${frame}` : '';
        setOutput(`${dir}/tavs_results/${name}${framePart}_${timestamp}`);
      } else {
        alert("请先选择 Atom Dump 文件");
      }
    };


    document.getElementById('btn_run_tavs').onclick = async () => {
      const neighbor = window.valueOf('tavs_neighbor');
      const dump = window.valueOf('tavs_dump');
      const dumpFrame = this.effectiveRunFrame();
      let outDir = window.valueOf('tavs_out');
      const threshold = parseFloat(window.valueOf('tavs_threshold') || '1.03');
      const volCol = parseInt(window.valueOf('tavs_vol_col') || '13');
      const vvStr = window.valueOf('tavs_vv');
      const vv = vvStr ? parseFloat(vvStr) : null;
      
      if (!neighbor || !dump) {
        alert("必须提供 Neighbor 和 Dump 文件");
        return;
      }

      window.AppState.params.tavs_neighbor = neighbor;
      window.AppState.params.tavs_dump = dump;
      window.AppState.params.tavs_dump_timestep = dumpFrame;
      window.AppState.params.tavs_frame_mode = window.valueOf('tavs_frame_mode') || 'interval';
      window.AppState.params.tavs_frame_source = window.valueOf('tavs_frame_source') || 'internal';
      window.AppState.params.tavs_frame_list = window.valueOf('tavs_frame_list');
      window.AppState.params.tavs_start_frame = window.valueOf('tavs_start_frame') || '0';
      window.AppState.params.tavs_end_frame = window.valueOf('tavs_end_frame') || '10000';
      window.AppState.params.tavs_interval_frame = window.valueOf('tavs_interval_frame') || '1000';
      window.AppState.params.tavs_out = outDir;
      window.AppState.params.tavs_threshold = threshold;
      window.AppState.params.tavs_volume_column = volCol;
      window.AppState.params.tavs_vv = vvStr;
      
      const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
      const taskEntry = {
        module: 'TAVS',
        input: dump,
        output: outDir || '自动生成',
        status: '运行中',
        time: nowStr,
        cages_json: null
      };
      if (!window.AppState.params.history) window.AppState.params.history = [];
      window.AppState.params.history.unshift(taskEntry);
      window.AppState.saveConfig();

      const btn = document.getElementById('btn_run_tavs');
      const log = document.getElementById('tavs_log');
      const progressFill = document.getElementById('tavs_progress_fill');
      const progressText = document.getElementById('tavs_progress_text');
      btn.disabled = true;
      if (progressFill) progressFill.style.width = '12%';
      if (progressText) progressText.innerText = '运行中';
      log.classList.remove('is-ok', 'is-error');
      log.innerText = '正在运行 TAVS 空位分析，请稍候...\n';
      window.AppState.statusBar('TAVS 分析运行中...', 'running');
      
      try {
        let res;
        if (api.start_tavs_analysis && api.get_analysis_status && window.waitForAnalysisTask) {
          const started = await api.start_tavs_analysis({
            neighbor_file: neighbor,
            dump_file: dump,
            threshold,
            vol_col: volCol,
            single_vac_vol: vvStr || "",
            out_dir: outDir || "",
            dump_timestep: dumpFrame || "",
            frame_mode: window.valueOf('tavs_frame_mode') || 'interval',
            frame_source: window.valueOf('tavs_frame_source') || 'internal',
            frame_list: window.valueOf('tavs_frame_list') || '',
            start_frame: window.valueOf('tavs_start_frame') || '0',
            end_frame: window.valueOf('tavs_end_frame') || '10000',
            interval_frame: window.valueOf('tavs_interval_frame') || '1000'
          });
          if (!started || !started.success) {
            throw new Error((started && started.message) || 'TAVS 启动失败');
          }
          if (started.output_dir) {
            outDir = started.output_dir;
            window.setValue('tavs_out', outDir);
            window.AppState.params.tavs_out = outDir;
            taskEntry.output = outDir;
          }
          res = await window.waitForAnalysisTask('tavs', {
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
          res = await api.run_tavs(neighbor, dump, threshold, volCol, vvStr || "", outDir || "", dumpFrame || "");
        }
        if (res.cancelled) {
          log.classList.remove('is-error', 'is-ok');
          log.innerText += `\n分析已取消。\n`;
          if (progressFill) progressFill.style.width = '0%';
          if (progressText) progressText.innerText = '已取消，可重新开始';
          window.AppState.statusBar('TAVS 分析已取消', 'idle');
          taskEntry.status = '失败';
          taskEntry.error = 'User cancelled';
        } else if (res.success) {
          log.classList.add('is-ok');
          log.innerText += `分析完成。\n输出目录: ${res.output_dir}\n`;
          if (progressFill) progressFill.style.width = '100%';
          if (progressText) progressText.innerText = '完成';
          if (res.warnings && res.warnings.length) {
            log.innerText += `警告:\n${res.warnings.join('\n')}\n`;
          }
          window.AppState.statusBar('TAVS 分析完成', 'idle');
          this._lastResult = res;
          window.AppState.params.tavs_out = res.output_dir;
          window.AppState.params.active_viz_dir = res.output_dir;
          window.AppState.params.viz_dir = res.output_dir;
          window.AppState.params.viz_frame_timestep = String(res.timestep || dumpFrame || '');
          window.AppState.params.active_cages_json = res.cages_json || '';
          this.renderStats(res);
          this.renderCages(res);
          
          taskEntry.status = '完成';
          taskEntry.output = res.output_dir;
          taskEntry.cages_json = res.cages_json;
        } else {
          log.classList.add('is-error');
          log.innerText += `\n错误: ${res.message}`;
          if (progressFill) progressFill.style.width = '100%';
          if (progressText) progressText.innerText = '失败';
          window.AppState.statusBar('TAVS 分析失败', 'error');
          taskEntry.status = '失败';
          taskEntry.error = res.message;
        }
      } catch (e) {
        log.classList.add('is-error');
        log.innerText += `\n执行异常: ${e}`;
        if (progressFill) progressFill.style.width = '100%';
        if (progressText) progressText.innerText = '异常';
        window.AppState.statusBar('TAVS 分析异常', 'error');
        taskEntry.status = '失败';
        taskEntry.error = e.toString();
      } finally {
        btn.disabled = false;
        window.AppState.saveConfig();
      }
    };

    document.getElementById('btn_tavs_viz').onclick = () => {
      this.sendToViz();
    };

    document.getElementById('btn_cancel_tavs').onclick = async () => {
      const progressFill = document.getElementById('tavs_progress_fill');
      const progressText = document.getElementById('tavs_progress_text');
      const log = document.getElementById('tavs_log');
      if (progressText) progressText.innerText = '正在取消，等待当前计算步骤停止...';
      if (log) log.innerText += '\n已请求取消。';
      const api = window.AppState.getApi();
      if (api?.cancel_analysis) {
        try {
          const res = await api.cancel_analysis();
          if (log && res?.message) log.innerText += `\n${res.message}`;
          window.AppState.statusBar(res?.success ? 'TAVS 正在取消...' : '取消失败', res?.success ? 'warn' : 'error');
        } catch (_) {}
      }
    };

    this.bindLayerMappingEvents();
  },


  resetFrameSelect() {
    const frameList = document.getElementById('tavs_frame_list');
    const hiddenFrame = document.getElementById('tavs_dump_frame');
    const hint = document.getElementById('tavs_frame_hint');
    if (frameList) frameList.value = '';
    if (hiddenFrame) hiddenFrame.value = '';
    if (hint) hint.innerText = '';
  },

  bindFrameControls() {
    const frameModeEl = document.getElementById('tavs_frame_mode');
    const frameSourceEl = document.getElementById('tavs_frame_source');
    const frameListEl = document.getElementById('tavs_frame_list');
    const hiddenFrameEl = document.getElementById('tavs_dump_frame');
    const intervalFields = document.getElementById('tavs_interval_fields');
    const selectedFields = document.getElementById('tavs_selected_fields');
    const frameChoiceButtons = Array.from(document.querySelectorAll('[data-tavs-frame-choice]'));
    const frameSourceButtons = Array.from(document.querySelectorAll('[data-tavs-frame-source-choice]'));

    const syncFrameMode = () => {
      const mode = frameModeEl ? frameModeEl.value : 'interval';
      const selectedMode = mode === 'selected' || mode === 'all';
      if (intervalFields) intervalFields.hidden = selectedMode;
      if (selectedFields) selectedFields.hidden = !selectedMode;
      if (frameListEl) {
        frameListEl.disabled = mode === 'all';
        frameListEl.placeholder = mode === 'all' ? '已选择全部扫描帧' : '例如 0, 1300, 2800-3600';
      }
      if (hiddenFrameEl) hiddenFrameEl.value = this.effectiveRunFrame();
      frameChoiceButtons.forEach(button => {
        const active = button.dataset.tavsFrameChoice === (selectedMode ? 'selected' : 'interval');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      frameSourceButtons.forEach(button => {
        const active = button.dataset.tavsFrameSourceChoice === (frameSourceEl?.value || 'internal');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    };

    const setFrameMode = (mode, { keepList = false } = {}) => {
      if (!frameModeEl) return;
      frameModeEl.value = mode;
      if (mode === 'all' && !keepList && frameListEl) frameListEl.value = '';
      syncFrameMode();
    };

    frameChoiceButtons.forEach(button => {
      button.onclick = () => setFrameMode(button.dataset.tavsFrameChoice === 'interval' ? 'interval' : 'selected', { keepList: true });
    });
    if (frameModeEl) frameModeEl.onchange = syncFrameMode;
    if (frameSourceEl) frameSourceEl.onchange = syncFrameMode;
    if (frameListEl) frameListEl.oninput = syncFrameMode;
    frameSourceButtons.forEach(button => {
      button.onclick = () => {
        if (frameSourceEl) frameSourceEl.value = button.dataset.tavsFrameSourceChoice || 'internal';
        window.AppState.params.tavs_frame_source = frameSourceEl?.value || 'internal';
        window.AppState.saveConfig();
        syncFrameMode();
      };
    });

    const scanButton = document.getElementById('btn_tavs_scan_frames');
    if (scanButton) {
      scanButton.onclick = async () => {
        setFrameMode('selected', { keepList: true });
        await this.scanDumpFrames();
        syncFrameMode();
      };
    }
    const allButton = document.getElementById('btn_tavs_use_all_frames');
    if (allButton) {
      allButton.onclick = async () => {
        setFrameMode('all');
        await this.scanDumpFrames();
        syncFrameMode();
      };
    }
    syncFrameMode();
  },

  effectiveRunFrame() {
    const mode = window.valueOf('tavs_frame_mode') || 'interval';
    if (mode === 'selected') return this.firstFrameFromSelection(window.valueOf('tavs_frame_list'));
    if (mode === 'interval') return window.valueOf('tavs_start_frame') || '';
    return '';
  },

  async scanDumpFrames() {
    const dump = window.valueOf('tavs_dump');
    const frameList = document.getElementById('tavs_frame_list');
    const hiddenFrame = document.getElementById('tavs_dump_frame');
    const frameMode = document.getElementById('tavs_frame_mode');
    const frameSource = document.getElementById('tavs_frame_source');
    const hint = document.getElementById('tavs_frame_hint');
    if (!dump) return;
    if (hint) hint.innerText = '正在扫描 dump 帧...';
    let input = await window.InputManager.register('tavs_dump', dump, {
      expectedRole: 'dump',
      maxFrames: 5000,
      frameSource: frameSource?.value || 'internal'
    });
    let frames = (input.metadata && input.metadata.frames) || [];
    if ((!frames.length || input.status === 'invalid') && frameSource) {
      const fallbackSource = frameSource.value === 'filename' ? 'internal' : 'filename';
      const filenameInput = await window.InputManager.register('tavs_dump', dump, {
        expectedRole: 'dump',
        maxFrames: 5000,
        frameSource: fallbackSource
      });
      const filenameFrames = (filenameInput.metadata && filenameInput.metadata.frames) || [];
      if (filenameFrames.length || input.status === 'invalid') {
        input = filenameInput;
        frames = filenameFrames;
        frameSource.value = fallbackSource;
      }
    }
    if (input.status !== 'invalid' && frames.length) {
      window.setValue('tavs_start_frame', frames[0]);
      window.setValue('tavs_end_frame', frames[frames.length - 1]);
      if (hiddenFrame) hiddenFrame.value = this.effectiveRunFrame();
      const preview = frames.slice(0, 10).join(', ');
      const sourceText = frameSource?.value === 'filename' ? '文件名末尾步数' : 'dump 内 timestep';
      if (hint) hint.innerText = `已扫描到 ${frames.length} 帧（${sourceText}）：${preview}${frames.length > 10 ? ' ...' : ''}`;
    } else if (hint) {
      hint.innerText = (input.errors || input.warnings || [])[0] || '未找到可用帧。';
    }
    if (frameSourceButtons.length) {
      frameSourceButtons.forEach(button => {
        const active = button.dataset.tavsFrameSourceChoice === (frameSource?.value || 'internal');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
  },

  renderStats(res) {
    const metricsEl = document.getElementById('tavs_metrics_container');
    const typesEl = document.getElementById('tavs_types_container');
    
    if (metricsEl) {
      metricsEl.innerHTML = `
        <div class="stat-grid">
          <div class="stat-card">
            <div class="stat-label">BVA 原子数</div>
            <div class="stat-value tavs-accent-stat">${res.bva_count || 0}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">总空位笼数</div>
            <div class="stat-value tavs-accent-stat">${res.cage_count || 0}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">净空位总数</div>
            <div class="stat-value tavs-accent-stat">${res.counts && res.counts.NTV !== undefined ? res.counts.NTV : 0}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">参考体积 Vref</div>
            <div class="stat-value">${(res.vref || 0).toFixed(3)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">单空位体积 Vv</div>
            <div class="stat-value">${(res.est_vv || res.vv || 0).toFixed(3)}</div>
          </div>
        </div>
      `;
    }
    
    if (typesEl && res.counts) {
      let html = '<div class="tavs-type-grid">';
      window.TavsModule.TAVS_INFO.forEach(info => {
        const count = res.counts[info.type] || 0;
        html += `
          <div class="tavs-type-badge">
            <div class="struct-swatch" style="background:${info.color}"></div>
            <div class="tavs-type-label">
              ${info.type} <span class="subtle">${info.label}</span>
            </div>
            <div style="font-weight:bold;">${count}</div>
          </div>
        `;
      });
      html += '</div>';
      typesEl.innerHTML = html;
    }

    if (this._chartInstance && res.counts) {
      const labels = [];
      const values = [];
      const colors = [];
      
      window.TavsModule.TAVS_INFO.forEach(info => {
        if (res.counts[info.type] !== undefined) {
          labels.push(info.type);
          values.push(res.counts[info.type]);
          colors.push(info.color);
        }
      });
      this._chartInstance.setData(labels, values, colors);
    }
  },

  formatMetric(value, digits = 3) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '-';
    return Number.isInteger(n) ? String(n) : n.toFixed(digits);
  },

  renderStats(res) {
    const summaryEl = document.getElementById('tavs_summary_strip');
    if (summaryEl && window.AnalysisSummaryStrip) {
      summaryEl.innerHTML = window.AnalysisSummaryStrip.renderItems(this.tavsSummaryItems(res));
    }

    const totalVacancies = res.counts && res.counts.NTV !== undefined ? res.counts.NTV : 0;
    const spectrum = res.volume_spectrum || null;
    this._lastSpectrum = spectrum;
    const title = document.querySelector('.tavs-page .analysis-main-visualization .analysis-canvas-section-title small');
    if (title) title.innerText = spectrum && spectrum.sample_count ? `${spectrum.sample_count} 样本` : '';
    const totalVacancyText = document.getElementById('tavs_total_vacancy_hint');
    if (totalVacancyText) totalVacancyText.innerText = this.formatMetric(totalVacancies, 0);
    const tbody = document.getElementById('tavs_type_tbody');
    if (tbody) tbody.innerHTML = this.renderTavsTypeRows(res);

    requestAnimationFrame(() => this.drawVolumeSpectrum(spectrum));
    this.refreshLayerMapping();
  },

  bindSpectrumResize() {
    if (this._spectrumResizeObserver) {
      this._spectrumResizeObserver.disconnect();
      this._spectrumResizeObserver = null;
    }
    const canvas = document.getElementById('tavs_volume_spectrum');
    const target = canvas?.parentElement;
    if (!target || !window.ResizeObserver) return;
    this._spectrumResizeObserver = new ResizeObserver(() => {
      if (this._spectrumResizeRaf) cancelAnimationFrame(this._spectrumResizeRaf);
      this._spectrumResizeRaf = requestAnimationFrame(() => {
        this._spectrumResizeRaf = null;
        this.drawVolumeSpectrum(this._lastSpectrum);
      });
    });
    this._spectrumResizeObserver.observe(target);
  },

  tavsTypeRows(res = {}) {
    const counts = res.counts || {};
    const total = window.TavsModule.TAVS_INFO.reduce((sum, info) => sum + Number(counts[info.type] || 0), 0);
    return window.TavsModule.TAVS_INFO.map(info => {
      const count = Number(counts[info.type] || 0);
      return {
        key: info.type,
        label: info.label,
        color: info.color,
        count,
        ratio: total ? (100 * count / total) : 0,
        layerId: `tavs.cages.${info.type}`
      };
    });
  },

  renderTavsTypeRows(res = {}) {
    return this.tavsTypeRows(res).map(row => `
      <tr>
        <td><span class="interface-swatch" style="background:${window.escapeHtml(row.color || 'var(--muted)')}"></span>${window.escapeHtml(row.key)}</td>
        <td>${window.escapeHtml(row.label || '')}</td>
        <td class="num">
          <div class="bop-ratio-cell">
            <span>${window.escapeHtml(row.ratio ? `${row.ratio.toFixed(2)}%` : '-')}</span>
            <i style="width:${Math.max(0, Math.min(100, row.ratio || 0)).toFixed(2)}%; background:${window.escapeHtml(row.color || 'var(--muted)')}"></i>
          </div>
        </td>
        <td>
          <div class="class-action-row">
            <button class="btn btn-sm" type="button" onclick="window.TavsModule.sendToViz({ layerId: '${window.escapeHtml(row.layerId)}', cageType: '${window.escapeHtml(row.key)}', focus: true })">聚焦</button>
            <button class="btn btn-sm" type="button" onclick="window.TavsModule.sendToViz({ layerId: '${window.escapeHtml(row.layerId)}', cageType: '${window.escapeHtml(row.key)}', isolate: true })">隔离显示</button>
          </div>
        </td>
      </tr>
    `).join('');
  },

  drawVolumeSpectrum(spectrum) {
    const canvas = document.getElementById('tavs_volume_spectrum');
    if (!canvas) return;
    const parent = canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: 1, height: 1 };
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(parent || document.body);
    const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
    const themeColors = window.VisualTheme.colors;
    const bg = read('--chart-bg', read('--panel-2', themeColors.chartFallbackBg));
    const grid = read('--chart-grid', read('--border', themeColors.chartFallbackGrid));
    const axis = read('--chart-axis', read('--muted', themeColors.chartFallbackAxis));
    const text = read('--text', themeColors.chartFallbackText);
    const accent = read('--accent', window.VisualTheme.phaseColors.FCC);
    const font = read('--sans', 'system-ui, sans-serif');
    const thresholdColor = window.VisualTheme?.phaseColors?.TAVS_DVA || window.VisualTheme?.phaseColors?.TAVS_MVA || accent;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const counts = spectrum && Array.isArray(spectrum.counts) ? spectrum.counts.map(Number) : [];
    const edges = spectrum && Array.isArray(spectrum.edges) ? spectrum.edges.map(Number) : [];
    const finiteCounts = counts.filter(Number.isFinite).map(value => Math.max(0, value));
    const maxCount = Math.max(0, ...finiteCounts);
    const hasData = counts.length && edges.length === counts.length + 1 && maxCount > 0;
    const pad = hasData
      ? { top: 32, right: 30, bottom: 46, left: 58 }
      : { top: 28, right: 24, bottom: 34, left: 42 };
    const chartW = Math.max(1, width - pad.left - pad.right);
    const chartH = Math.max(1, height - pad.top - pad.bottom);
    const baseline = pad.top + chartH;
    const drawGrid = (xMin, xMax, yMax) => {
      ctx.lineWidth = 1;
      ctx.font = hasData ? `600 11px ${font}` : `600 10px ${font}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillStyle = axis;
      for (let i = 0; i <= 4; i++) {
        const value = (yMax * i) / 4;
        const y = baseline - (value / Math.max(1, yMax)) * chartH;
        ctx.strokeStyle = i === 0 ? this.hexToRgba(axis, 0.55) : this.hexToRgba(grid, hasData ? 0.62 : 0.42);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();
        ctx.fillStyle = this.hexToRgba(axis, hasData ? 0.9 : 0.62);
        ctx.fillText(String(Math.round(value)), pad.left - 8, y);
      }
      const xTicks = hasData ? Math.max(4, Math.min(7, Math.floor(chartW / 220) + 3)) : 4;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i < xTicks; i++) {
        const ratio = xTicks === 1 ? 0 : i / (xTicks - 1);
        const value = xMin + (xMax - xMin) * ratio;
        const x = pad.left + ratio * chartW;
        ctx.strokeStyle = this.hexToRgba(grid, hasData ? 0.52 : 0.34);
        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x, baseline);
        ctx.stroke();
        ctx.fillStyle = this.hexToRgba(axis, hasData ? 0.9 : 0.62);
        ctx.fillText(value.toFixed(3), x, baseline + 9);
      }
      ctx.strokeStyle = this.hexToRgba(axis, hasData ? 0.85 : 0.55);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pad.left, pad.top);
      ctx.lineTo(pad.left, baseline);
      ctx.lineTo(width - pad.right, baseline);
      ctx.stroke();
    };

    if (!hasData) {
      const xMin = 0.82;
      const xMax = 1.18;
      drawGrid(xMin, xMax, 100);
      ctx.fillStyle = this.hexToRgba(axis, 0.72);
      ctx.font = `700 13px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('暂无体积谱数据', pad.left + chartW / 2, pad.top + chartH / 2 - 7);
      ctx.fillStyle = this.hexToRgba(axis, 0.58);
      ctx.font = `600 10px ${font}`;
      ctx.fillText('运行 TAVS 后显示 V / Vref 分布', pad.left + chartW / 2, pad.top + chartH / 2 + 13);
      ctx.font = `700 10px ${font}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = this.hexToRgba(axis, 0.66);
      ctx.fillText('原子数 / bin', pad.left, pad.top - 6);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('V / Vref', width - pad.right, baseline + 24);
      return;
    }

    const smooth = counts.map((_, index) => {
      let weighted = 0;
      let totalWeight = 0;
      for (let offset = -4; offset <= 4; offset++) {
        const sourceIndex = index + offset;
        if (sourceIndex < 0 || sourceIndex >= counts.length) continue;
        const weight = 5 - Math.abs(offset);
        weighted += Math.max(0, counts[sourceIndex]) * weight;
        totalWeight += weight;
      }
      return totalWeight ? weighted / totalWeight : 0;
    });
    const smoothMax = Math.max(1, ...smooth);
    const yMax = Math.max(1, Math.ceil(Math.max(maxCount, smoothMax) * 1.12));
    const points = smooth.map((value, index) => ({
      xValue: (edges[index] + edges[index + 1]) / 2,
      value
    }));
    const peak = points.reduce((best, point) => point.value > best.value ? point : best, points[0]);
    const xMin = edges[0];
    const xMax = edges[edges.length - 1];
    const mapX = value => pad.left + ((value - xMin) / Math.max(1e-9, xMax - xMin)) * chartW;
    const mapY = value => baseline - (value / yMax) * chartH;

    drawGrid(xMin, xMax, yMax);

    const threshold = Number(window.valueOf('tavs_threshold') || window.AppState?.params?.tavs_threshold || 1.03);
    if (Number.isFinite(threshold) && threshold > xMin && threshold < xMax) {
      const thresholdX = mapX(threshold);
      const shade = ctx.createLinearGradient(thresholdX, 0, width - pad.right, 0);
      shade.addColorStop(0, 'rgba(244, 63, 94, 0.07)');
      shade.addColorStop(1, 'rgba(244, 63, 94, 0.015)');
      ctx.fillStyle = shade;
      ctx.fillRect(thresholdX, pad.top, width - pad.right - thresholdX, chartH);
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.58)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(thresholdX, pad.top);
      ctx.lineTo(thresholdX, baseline);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = thresholdColor;
      ctx.font = `800 11px ${font}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`T ${threshold.toFixed(2)}`, Math.min(width - pad.right - 42, thresholdX + 7), pad.top + 18);
    }

    const barColor = this.hexToRgba(accent, 0.18);
    const barStroke = this.hexToRgba(accent, 0.34);
    const minBarW = Math.max(1, chartW / Math.max(1, counts.length) - 1);
    counts.forEach((count, index) => {
      const x0 = mapX(edges[index]);
      const x1 = mapX(edges[index + 1]);
      const barW = Math.max(minBarW, x1 - x0 - 1);
      const y = mapY(Math.max(0, count));
      ctx.fillStyle = barColor;
      ctx.fillRect(x0 + 0.5, y, barW, baseline - y);
      if (counts.length <= 90) {
        ctx.strokeStyle = barStroke;
        ctx.beginPath();
        ctx.moveTo(x0 + 0.5, y);
        ctx.lineTo(x0 + 0.5 + barW, y);
        ctx.stroke();
      }
    });

    const buildSmoothPath = () => {
      ctx.beginPath();
      points.forEach((point, index) => {
        const x = mapX(point.xValue);
        const y = mapY(point.value);
        if (index === 0) {
          ctx.moveTo(x, y);
          return;
        }
        const prev = points[index - 1];
        const cx = (mapX(prev.xValue) + x) / 2;
        const cy = (mapY(prev.value) + y) / 2;
        ctx.quadraticCurveTo(mapX(prev.xValue), mapY(prev.value), cx, cy);
      });
      const last = points[points.length - 1];
      ctx.lineTo(mapX(last.xValue), mapY(last.value));
    };

    const fillGradient = ctx.createLinearGradient(0, pad.top, 0, baseline);
    fillGradient.addColorStop(0, this.hexToRgba(accent, 0.18));
    fillGradient.addColorStop(1, this.hexToRgba(accent, 0.015));
    ctx.save();
    buildSmoothPath();
    ctx.lineTo(mapX(points[points.length - 1].xValue), baseline);
    ctx.lineTo(mapX(points[0].xValue), baseline);
    ctx.closePath();
    ctx.fillStyle = fillGradient;
    ctx.fill();
    ctx.restore();

    ctx.save();
    buildSmoothPath();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    const peakX = mapX(peak.xValue);
    const peakY = mapY(peak.value);
    ctx.strokeStyle = this.hexToRgba(accent, 0.46);
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(peakX, pad.top);
    ctx.lineTo(peakX, baseline);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(peakX, peakY, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = text;
    ctx.font = `800 12px ${font}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText('原子数 / bin', pad.left, pad.top - 10);
    ctx.textAlign = 'right';
    ctx.fillText(`主峰 ${peak.xValue.toFixed(4)} · 峰高 ${Math.round(peak.value)}`, width - pad.right, pad.top - 10);

    ctx.fillStyle = axis;
    ctx.font = `700 11px ${font}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText('V / Vref', width - pad.right, baseline + 30);

    const sampleCount = Number(spectrum.sample_count || 0);
    if (sampleCount) {
      ctx.textAlign = 'left';
      ctx.fillText(`${sampleCount.toLocaleString('zh-CN')} atoms`, pad.left, baseline + 30);
    }
  },

  hexToRgba(color, alpha) {
    if (!color || !color.startsWith('#')) return color;
    const hex = color.slice(1).padEnd(6, '0').slice(0, 6);
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  },

  renderCages(res) {
    const tbody = document.getElementById('tavs_cage_tbody');
    const badge = document.getElementById('tavs_cage_count');
    if (!res.cages || res.cages.length === 0) {
      if (badge) badge.innerText = '0';
      if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center subtle" style="padding:24px;">暂无 Cage 数据</td></tr>';
      return;
    }
    if (badge) badge.innerText = res.cages.length;
    
    const sortedCages = [...res.cages].sort((a, b) => {
      if (b.vacancy_count !== a.vacancy_count) return (b.vacancy_count || 0) - (a.vacancy_count || 0);
      return (b.size || 0) - (a.size || 0);
    });

    let html = '';
    sortedCages.forEach((c, idx) => {
      const typeInfo = window.TavsModule.TAVS_INFO.find(t => t.type === c.type) || { color: window.VisualTheme?.colors?.unknown || 'var(--muted)', label: '' };
      const center = Array.isArray(c.center)
        ? c.center.map(value => Number(value).toFixed(3)).join(', ')
        : '-';
      const cageId = c.id ?? c.cage_id ?? idx + 1;
      html += `
        <tr>
          <td>#${window.escapeHtml(String(cageId).padStart(4, '0'))}</td>
          <td>
            <div style="display:flex; align-items:center; gap:6px;">
              <div class="struct-swatch" style="background:${typeInfo.color}"></div>
              <span title="${window.escapeHtml(typeInfo.label || '')}">${window.escapeHtml(c.type || '-')}</span>
            </div>
          </td>
          <td>${c.size || 0}</td>
          <td>${c.vacancy_count || 0}</td>
          <td class="tavs-cage-center" title="${window.escapeHtml(center)}">${window.escapeHtml(center)}</td>
          <td>
            <button class="btn btn-sm" onclick="window.TavsModule.viewCageInViz(${idx})">在 3D 中查看</button>
          </td>
        </tr>
      `;
    });
    if (tbody) tbody.innerHTML = html;
    
    this._sortedCages = sortedCages;
    this.refreshLayerMapping();
  },

  viewCageInViz(idx) {
    if (!this._sortedCages || !this._sortedCages[idx]) return;
    const cage = this._sortedCages[idx];
    this.sendToViz({ cageId: cage.id ?? cage.cage_id ?? '', cageType: cage.type || '' });
  },

  layerSpecs() {
    const result = this._lastResult || {};
    const counts = result.counts || {};
    const cages = Array.isArray(result.cages) ? result.cages : [];
    const cageTypeCounts = {};
    cages.forEach(cage => {
      const type = cage.type || '';
      if (type) cageTypeCounts[type] = (cageTypeCounts[type] || 0) + 1;
    });
    const ready = Boolean(result.success || cages.length || Object.keys(counts).length);
    const colors = window.VisualTheme?.colors || {};
    const phaseColors = window.VisualTheme?.phaseColors || {};
    const baseLayers = [
      {
        id: 'tavs.atoms',
        label: 'Surface / BVA Atoms',
        count: Number(result.bva_count || counts.BVA || 0),
        color: colors.surface,
        opacity: 1,
        status: ready ? '就绪' : '待生成',
        description: '体积异常原子集合'
      },
      {
        id: 'tavs.matrix',
        label: 'Normal Atoms',
        count: Math.max(0, Number(result.atom_count || 0) - Number(result.bva_count || 0)),
        color: phaseColors.Matrix,
        opacity: 0.22,
        status: ready ? '就绪' : '待生成',
        description: '背景原子，默认弱显示'
      },
      {
        id: 'tavs.vacancy_related',
        label: 'Vacancy-related Atoms',
        count: Number(result.bva_count || 0),
        color: colors.vacancy,
        opacity: 1,
        status: ready ? '就绪' : '待生成',
        description: '参与空位笼识别的原子'
      }
    ];
    const cageLayers = (window.VisualTheme?.cageFilters || [])
      .filter(item => item.type !== 'Matrix')
      .map(item => ({
        id: `tavs.cages.${item.type}`,
        label: item.label,
        count: cageTypeCounts[item.type] || 0,
        color: item.color,
        opacity: 1,
        status: cageTypeCounts[item.type] ? '就绪' : '待生成',
        action: 'cage-type',
        actionLabel: '定位',
        description: `净空位数 ${counts[item.type] || 0}`
      }));
    return baseLayers.concat(cageLayers);
  },

  renderLayerMapping() {
    return window.UI.renderLayerMappingPanel({
      id: 'tavs_layer_mapping',
      title: '3D 图层映射 (TAVS)',
      subtitle: '空位与 Cage',
      layers: this.layerSpecs(),
      actions: [
        { id: 'btn_tavs_view_frame', label: '查看当前帧' },
        { id: 'btn_tavs_send_layers', label: '发送结果到 3D 图层' },
        { id: 'btn_tavs_open_result_dir', label: '打开结果目录' }
      ]
    });
  },

  renderComputeEnvironment() {
    return window.UI.renderComputeStatusPanel({
      id: 'tavs_compute_environment',
      module: 'TAVS',
      backendKey: 'backend'
    });
  },

  refreshLayerMapping() {
    const panel = document.getElementById('tavs_layer_mapping');
    if (!panel || !window.UI?.renderLayerMappingPanel) return;
    panel.outerHTML = this.renderLayerMapping();
    this.bindLayerMappingEvents();
  },

  sendToViz(options = {}) {
    const p = window.AppState.params;
    const result = this._lastResult || {};
    const out = result.output_dir || window.valueOf('tavs_out') || p.tavs_out || '';
    if (!out) {
      alert('请先运行 TAVS，或选择 TAVS 输出目录。');
      return;
    }
    
    p.tavs_out = out;
    p.active_viz_dir = out;
    p.viz_dir = out;
    p.viz_frame_timestep = String(result.timestep || window.valueOf('tavs_dump_frame') || p.tavs_dump_timestep || '');
    p.active_cages_json = result.cages_json || p.active_cages_json || window.pathJoin(out, 'tavs_cages.json');
    p.viz_color_scheme = 'cluster';
    p._auto_select_cage_id = options.cageId || '';
    p._auto_select_cage_type = options.cageType || '';
    p._auto_select_layer_id = options.layerId || '';
    p._auto_isolate_layer = Boolean(options.isolate);
    p._auto_focus_layer = Boolean(options.focus || options.isolate);
    
    window.AppState.saveConfig();
    window.switchModule('viz');
  },

  bindLayerMappingEvents() {
    const viewFrame = document.getElementById('btn_tavs_view_frame');
    if (viewFrame) viewFrame.onclick = () => this.sendToViz();
    const sendLayers = document.getElementById('btn_tavs_send_layers');
    if (sendLayers) sendLayers.onclick = () => this.sendToViz();
    const openDir = document.getElementById('btn_tavs_open_result_dir');
    if (openDir) {
      openDir.onclick = async () => {
        const out = (this._lastResult || {}).output_dir || window.valueOf('tavs_out');
        const api = window.AppState.getApi();
        if (out && api?.open_output_dir) await api.open_output_dir(out);
      };
    }
    document.querySelectorAll('#tavs_layer_mapping [data-layer-action]').forEach(button => {
      button.onclick = () => {
        const layerId = button.dataset.layerId || '';
        const match = layerId.match(/^tavs\.cages\.(.+)$/);
        this.sendToViz({ layerId, cageType: match ? match[1] : '' });
      };
    });
  },

  onShow() {
    requestAnimationFrame(() => {
      if (this._chartInstance && this._chartInstance.resize) {
        this._chartInstance.resize();
        this._chartInstance.render();
      }
      this.drawVolumeSpectrum(this._lastSpectrum);
      this.refreshLayerMapping();
    });
  },

  destroy() {
    if (this._chartInstance && this._chartInstance.destroy) {
      this._chartInstance.destroy();
    } else if (this._chartInstance && this._chartInstance.resizeObserver) {
      this._chartInstance.resizeObserver.disconnect();
    }
    if (this._spectrumResizeRaf) {
      cancelAnimationFrame(this._spectrumResizeRaf);
      this._spectrumResizeRaf = null;
    }
    if (this._spectrumResizeObserver) {
      this._spectrumResizeObserver.disconnect();
      this._spectrumResizeObserver = null;
    }
  }
};
