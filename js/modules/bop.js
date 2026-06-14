window.BopModule = {
  _chartInstance: null,
  _frameData: [],
  _chartRangeMode: 'all',

  parseFrameSelectionText(text) {
    const frames = new Set();
    let first = null;
    let last = null;
    let count = 0;
    String(text || '').split(/[\s,;]+/).forEach(token => {
      if (!token) return;
      const range = token.match(/^(-?\d+)(?:\.\.|:|-)(-?\d+)$/);
      if (range) {
        let a = parseInt(range[1], 10);
        let b = parseInt(range[2], 10);
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        first = first === null ? lo : Math.min(first, lo);
        last = last === null ? hi : Math.max(last, hi);
        count += hi - lo + 1;
        return;
      }
      if (/^-?\d+$/.test(token)) {
        const value = parseInt(token, 10);
        frames.add(value);
      }
    });
    frames.forEach(value => {
      first = first === null ? value : Math.min(first, value);
      last = last === null ? value : Math.max(last, value);
    });
    count += frames.size;
    return { first, last, count };
  },

  formatFrameSelection(frames = []) {
    const values = Array.from(new Set(frames.map(Number)))
      .filter(value => Number.isFinite(value))
      .sort((a, b) => a - b);
    const ranges = [];
    let start = null;
    let prev = null;
    values.forEach(value => {
      if (start === null) {
        start = value;
        prev = value;
        return;
      }
      if (value === prev + 1) {
        prev = value;
        return;
      }
      ranges.push(start === prev ? String(start) : `${start}-${prev}`);
      start = value;
      prev = value;
    });
    if (start !== null) ranges.push(start === prev ? String(start) : `${start}-${prev}`);
    return ranges.join(', ');
  },

  statsNameForParams(p) {
    const mode = p.bop_frame_mode || 'interval';
    const source = p.bop_frame_source || p.bop_folder_frame_source || 'internal';
    const prefix = source === 'filename' || source === 'filename_last' ? 'filename_' : '';
    if (mode === 'all') return `statistics_${prefix}all_frames`;
    if (mode === 'selected') {
      const parsed = this.parseFrameSelectionText(p.bop_frame_list || '');
      if (parsed.first === null) return `statistics_${prefix}selected_frames`;
      if (parsed.first === parsed.last && parsed.count === 1) return `statistics_${prefix}selected_${parsed.first}`;
      return `statistics_${prefix}selected_${parsed.first}_to_${parsed.last}_n_${parsed.count}`;
    }
    if (prefix) return `statistics_${prefix}${p.start_frame}_to_${p.end_frame}_itv_${p.interval_frame}`;
    return `statistics_${p.start_frame}_to_${p.end_frame}_itv_${p.interval_frame}`;
  },

  init() {
    this.bindEvents();
    
    if (window.StackedAreaChart) {
      const canvas = document.getElementById('bop_chart');
      const phaseColors = (window.VisualTheme && window.VisualTheme.phaseColors) || {};
      this._chartInstance = new window.StackedAreaChart(canvas, {
        yLabel: 'Ratio',
        xLabel: 'Timestep',
        mode: 'percentage',
        visibleMode: 'all',
        series: [
          { key: 'fcc', label: 'FCC', color: phaseColors.FCC },
          { key: 'bcc', label: 'BCC', color: phaseColors.BCC },
          { key: 'hcp', label: 'HCP', color: phaseColors.HCP },
          { key: 'ico', label: 'ICO', color: phaseColors.ICO },
          { key: 'oth', label: 'OTH', color: phaseColors.OTH },
          { key: 'liquid', label: 'Liquid', color: phaseColors.Liquid }
        ]
      });
    }
    this.bindChartRangeEvents();
    this.setChartRangeMode(window.AppState.params.bop_chart_range || 'all');

    // Expose global callbacks for pywebview
    window.addLog = (msg) => {
      const box = document.getElementById('bop_log');
      if (!box) return;
      if (box.innerText === '等待运行。') box.innerHTML = '';
      const text = String(msg || '');
      if (/error|exception|失败|错误|异常/i.test(text)) {
        box.classList.remove('is-ok');
        box.classList.add('is-error');
      } else if (/完成|success|finished/i.test(text)) {
        box.classList.remove('is-error');
        box.classList.add('is-ok');
      }
      box.innerHTML += `${window.escapeHtml(text)}\n`;
      box.scrollTop = box.scrollHeight;
    };

    window.updateProgress = (done, total) => {
      const pct = total > 0 ? Math.round(done * 100 / total) : 0;
      const fill = document.getElementById('bop_progress_fill');
      const text = document.getElementById('bop_progress_text');
      if (fill) fill.style.width = `${pct}%`;
      if (text) text.innerText = `${done} / ${total} 帧 (${pct}%)`;
    };

    window.updateFrameStats = (stats) => {
      this._frameData.push(stats);
      if (this._chartInstance) {
        this._chartInstance.addPoint(stats.timestep, {
          fcc: stats.fcc, bcc: stats.bcc, hcp: stats.hcp, 
          ico: stats.ico, oth: stats.oth, liquid: stats.liquid
        });
      }
      this.refreshResultCanvas();
      this.refreshLayerMapping();
    };

    window.onFinished = (success, cancelled, outputDir = '') => {
      window.AppState.statusBar(cancelled ? 'BOP 分析已取消' : success ? 'BOP 分析完成' : 'BOP 分析失败', 'idle');
      const finishedAt = new Date().toLocaleString('zh-CN', { hour12: false });
      if (success) {
        window.addLog('');
        window.addLog('============================================================');
        window.addLog(`BOP 分析完成。完成时间：${finishedAt}`);
        window.addLog('结果已写入输出目录，可点击“打开 3D 分析视图”或“TAVS”继续处理。');
        window.addLog('============================================================');
      } else if (cancelled) {
        window.addLog('');
        window.addLog('============================================================');
        window.addLog(`BOP 分析已取消。时间：${finishedAt}`);
        window.addLog('============================================================');
        const fill = document.getElementById('bop_progress_fill');
        const text = document.getElementById('bop_progress_text');
        if (fill) fill.style.width = '0%';
        if (text) text.innerText = '已取消，可重新开始';
      } else {
        window.addLog('');
        window.addLog('============================================================');
        window.addLog(`BOP 分析失败。时间：${finishedAt}`);
        window.addLog('请查看上方错误信息，并检查输入文件、帧范围和输出目录。');
        window.addLog('============================================================');
      }
      const out = outputDir || window.valueOf('bop_out');
      if (out) {
        window.setValue('bop_out', out);
        window.AppState.params.out_dir = out;
        window.AppState.params.bop_out = out;
      }
      const p = window.AppState.params;
      const statsName = this.statsNameForParams(p);
      
      const outHtml = `
        <div class="mb-2"><strong>状态：</strong>${cancelled ? '已取消' : success ? '<span class="log-ok">完成</span>' : '<span class="log-err">失败</span>'}</div>
        <div class="path-text">输出目录：${window.escapeHtml(out)}</div>
        <div class="path-text">统计文件：${window.escapeHtml(statsName)}</div>
        <div class="path-text">明细目录：detail/</div>
      `;
      document.getElementById('bop_outputs').innerHTML = outHtml;
      this.refreshLayerMapping();
      
      document.getElementById('btn_start_bop').disabled = false;

      // Update history status
      if (window.AppState._activeBopTask) {
        window.AppState._activeBopTask.status = cancelled ? '失败' : (success ? '完成' : '失败');
        if (out) window.AppState._activeBopTask.output = out;
        if (cancelled) window.AppState._activeBopTask.error = 'User cancelled';
        window.AppState.saveConfig();
        window.AppState._activeBopTask = null;
      }
    };
  },

  latestFrameStats() {
    return this._frameData.length ? this._frameData[this._frameData.length - 1] : {};
  },

  layerSpecs() {
    const phaseColors = window.VisualTheme?.phaseColors || {};
    const colors = window.VisualTheme?.colors || {};
    const stats = this.latestFrameStats();
    const total = ['fcc', 'bcc', 'hcp', 'ico', 'oth', 'liquid'].reduce((sum, key) => sum + Number(stats[key] || 0), 0);
    const layer = (id, label, key, color, description = '') => ({
      id,
      label,
      count: key ? Number(stats[key] || 0) : total,
      color,
      visible: true,
      opacity: key ? 1 : 0.35,
      status: total ? '就绪' : '待生成',
      description,
      action: 'focus-layer',
      actionLabel: '聚焦'
    });
    return [
      layer('bop.atoms', 'Raw / All Atoms', '', colors.rawAtoms, '原始原子背景'),
      layer('bop.structure.FCC', 'FCC', 'fcc', phaseColors.FCC, '面心立方结构'),
      layer('bop.structure.BCC', 'BCC', 'bcc', phaseColors.BCC, '体心立方结构'),
      layer('bop.structure.HCP', 'HCP', 'hcp', phaseColors.HCP, '密排六方结构'),
      layer('bop.structure.ICO', 'ICO', 'ico', phaseColors.ICO, '二十面体局部结构'),
      layer('bop.structure.Liquid', 'Liquid / Unknown', 'liquid', phaseColors.Liquid, '液体或未识别原子'),
      layer('bop.structure.OTH', 'Other', 'oth', phaseColors.OTH, '其他结构类别')
    ];
  },

  renderLayerMapping() {
    return window.UI.renderLayerMappingPanel({
      id: 'bop_layer_mapping',
      title: '3D 图层映射 (BOP)',
      subtitle: '结构类别',
      layers: this.layerSpecs(),
      actions: [
        { id: 'btn_bop_view_frame', label: '查看当前帧' },
        { id: 'btn_bop_send_layers', label: '发送结果到 3D 图层' },
        { id: 'btn_bop_open_viz_layers', label: '打开 3D 分析视图' }
      ]
    });
  },

  refreshLayerMapping() {
    const panel = document.getElementById('bop_layer_mapping');
    if (!panel || !window.UI?.renderLayerMappingPanel) return;
    panel.outerHTML = this.renderLayerMapping();
    this.bindLayerMappingEvents();
  },

  renderComputeEnvironment() {
    return window.UI.renderComputeStatusPanel({
      id: 'bop_compute_environment',
      module: 'BOP',
      backendKey: 'backend'
    });
  },

  sendToViz(options = {}) {
    const opts = typeof options === 'string' ? { layerId: options } : (options || {});
    const out = window.valueOf('bop_out');
    if (!out) {
      alert('请先生成或选择 BOP 输出目录。');
      return;
    }
    const p = window.AppState.params;
    const frame = this.latestFrameStats().timestep || window.valueOf('start_frame') || p.start_frame || '';
    p.out_dir = out;
    p.bop_out = out;
    p.active_viz_dir = out;
    p.viz_dir = out;
    p.viz_frame_timestep = String(frame || '');
    p.viz_color_scheme = 'struct';
    p.active_cages_json = '';
    p._auto_select_layer_id = opts.layerId || '';
    p._auto_isolate_layer = Boolean(opts.isolate);
    p._auto_focus_layer = Boolean(opts.focus || opts.isolate);
    window.AppState.saveConfig();
    window.switchModule('viz');
  },

  structureRows() {
    const stats = this.latestFrameStats();
    const phaseColors = window.VisualTheme?.phaseColors || {};
    const rows = [
      ['Raw', '总原子', ['fcc', 'bcc', 'hcp', 'ico', 'oth', 'liquid'], window.VisualTheme?.colors?.rawAtoms],
      ['FCC', '面心立方', ['fcc'], phaseColors.FCC],
      ['BCC', '体心立方', ['bcc'], phaseColors.BCC],
      ['HCP', '密排六方', ['hcp'], phaseColors.HCP],
      ['ICO', '二十面体', ['ico'], phaseColors.ICO],
      ['Liquid', 'Liquid / Unknown', ['liquid'], phaseColors.Liquid],
      ['Other', '其他结构', ['oth'], phaseColors.OTH]
    ];
    const total = rows[0][2].reduce((sum, key) => sum + Number(stats[key] || 0), 0);
    return rows.map(([key, label, fields, color]) => {
      const count = fields.reduce((sum, field) => sum + Number(stats[field] || 0), 0);
      return {
        key,
        label,
        count,
        ratio: total ? (100 * count / total) : 0,
        color,
        layerId: key === 'Raw' ? 'bop.atoms' : `bop.structure.${key === 'Other' ? 'OTH' : key}`
      };
    });
  },

  bopSummaryItems() {
    const stats = this.latestFrameStats();
    const rows = this.structureRows();
    const total = rows[0]?.count || 0;
    const crystal = ['fcc', 'bcc', 'hcp', 'ico'].reduce((sum, key) => sum + Number(stats[key] || 0), 0);
    const major = rows.slice(1).reduce((best, row) => row.count > best.count ? row : best, { label: '-', count: 0 });
    const frame = stats.timestep || window.valueOf('start_frame') || window.AppState.params.start_frame || '-';
    return [
      { label: '总原子', value: total || '-', hint: 'Raw atoms' },
      { label: '晶体原子', value: crystal || '-', hint: total ? `${((100 * crystal) / total).toFixed(1)}%` : '等待数据' },
      { label: '主要结构', value: major.count ? major.key : '-', hint: major.count ? major.label : '等待 BOP 结果' },
      { label: '当前帧', value: frame, hint: 'Timestep' }
    ];
  },

  renderBopStructureRows() {
    return this.structureRows().map(row => `
      <tr>
        <td><span class="interface-swatch" style="background:${window.escapeHtml(row.color || 'var(--muted)')}"></span>${window.escapeHtml(row.key)}</td>
        <td>${window.escapeHtml(row.label)}</td>
        <td class="num">
          <div class="bop-ratio-cell">
            <span>${window.escapeHtml(row.ratio ? `${row.ratio.toFixed(2)}%` : '-')}</span>
            <i style="width:${Math.max(0, Math.min(100, row.ratio || 0)).toFixed(2)}%; background:${window.escapeHtml(row.color || 'var(--muted)')}"></i>
          </div>
        </td>
        <td>
          <div class="class-action-row">
            <button class="btn btn-sm" type="button" onclick="window.BopModule.sendToViz({ layerId: '${window.escapeHtml(row.layerId)}', focus: true })">聚焦</button>
            <button class="btn btn-sm" type="button" onclick="window.BopModule.sendToViz({ layerId: '${window.escapeHtml(row.layerId)}', isolate: true })">隔离显示</button>
          </div>
        </td>
      </tr>
    `).join('');
  },

  refreshResultCanvas() {
    const summary = document.getElementById('bop_summary_strip');
    if (summary && window.AnalysisSummaryStrip) {
      summary.innerHTML = window.AnalysisSummaryStrip.renderItems(this.bopSummaryItems());
    }
    const tbody = document.getElementById('bop_structure_tbody');
    if (tbody) tbody.innerHTML = this.renderBopStructureRows();
  },

  bindChartRangeEvents() {
    document.querySelectorAll('[data-bop-chart-range]').forEach(button => {
      button.onclick = () => this.setChartRangeMode(button.dataset.bopChartRange || 'all');
    });
  },

  setChartRangeMode(mode = 'all') {
    this._chartRangeMode = ['all', 'half', 'third'].includes(mode) ? mode : 'all';
    window.AppState.params.bop_chart_range = this._chartRangeMode;
    document.querySelectorAll('[data-bop-chart-range]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.bopChartRange === this._chartRangeMode);
    });
    if (this._chartInstance?.setVisibleMode) {
      this._chartInstance.setVisibleMode(this._chartRangeMode);
    }
    window.AppState.saveConfig();
  },

  render() {
    const p = window.AppState.params;
    const parameterRail = {
      sections: [
        {
          title: '输入',
          subtitle: 'Dump / 输出',
          content: `
            <div class="form-row">
              <label>Dump 输入</label>
                <div class="input-row bop-path-row">
                <input id="bop_dump" value="${window.escapeHtml(p.bop_dump || p.dump_path || '')}" placeholder="选择或粘贴 dump 文件 / 文件夹路径">
                <button class="btn" id="btn_bop_dump">选择</button>
              </div>
              <div class="subtle sr-only" id="bop_input_hint"></div>
            </div>
            <div class="form-row">
              <label>输出目录</label>
              <div class="input-row input-row-actions analysis-output-row">
                <input id="bop_out" value="${window.escapeHtml(p.bop_out || p.out_dir || '')}">
                <button class="btn" id="btn_bop_out">浏览</button>
                <button class="btn" id="btn_bop_out_default">默认</button>
              </div>
            </div>
          `
        },
        {
          title: '帧选择',
          subtitle: '固定间隔 / 指定帧',
          content: `
            <select id="bop_frame_mode" class="sr-only">
              <option value="interval" ${(p.bop_frame_mode || 'interval') === 'interval' ? 'selected' : ''}>固定间隔</option>
              <option value="all" ${p.bop_frame_mode === 'all' ? 'selected' : ''}>全部扫描帧</option>
              <option value="selected" ${p.bop_frame_mode === 'selected' ? 'selected' : ''}>指定帧列表</option>
            </select>
            <select id="bop_frame_source" class="sr-only">
              <option value="internal" ${(p.bop_frame_source || p.bop_folder_frame_source || 'internal') === 'internal' ? 'selected' : ''}>dump timestep</option>
              <option value="filename" ${(p.bop_frame_source || p.bop_folder_frame_source) === 'filename' || p.bop_folder_frame_source === 'filename_last' ? 'selected' : ''}>文件名步数</option>
            </select>

            <div class="bop-frame-switch" role="group" aria-label="帧选择方式">
              <button class="bop-frame-option" type="button" data-bop-frame-choice="interval">
                <strong>固定间隔</strong>
                <span>起始 / 结束 / 间隔</span>
              </button>
              <button class="bop-frame-option" type="button" data-bop-frame-choice="selected">
                <strong>指定帧列表</strong>
                <span>扫描全部或手动范围</span>
              </button>
            </div>
            <div class="frame-source-switch" role="group" aria-label="帧来源">
              <span>帧来源</span>
              <button class="frame-source-option" type="button" data-bop-frame-source-choice="internal">文件中</button>
              <button class="frame-source-option" type="button" data-bop-frame-source-choice="filename">文件名</button>
            </div>

            <div id="bop_interval_fields" class="bop-frame-panel">
              <div class="grid-3 compact-grid">
                <div class="form-row"><label>起始帧</label><input id="start_frame" type="number" value="${p.start_frame || 0}"></div>
                <div class="form-row"><label>结束帧</label><input id="end_frame" type="number" value="${p.end_frame || 10000}"></div>
                <div class="form-row"><label>间隔帧</label><input id="interval_frame" type="number" value="${p.interval_frame || 1000}"></div>
              </div>
            </div>

            <div id="bop_selected_fields" class="bop-frame-panel">
              <div class="bop-frame-actions">
                <button class="btn" id="btn_bop_scan_frames" type="button">扫描帧号</button>
                <button class="btn" id="btn_bop_use_all_frames" type="button">选择全部帧</button>
              </div>
              <div class="form-row">
                <label>手动指定帧 / 范围</label>
                <div class="input-row">
                  <input id="bop_frame_list" value="${window.escapeHtml(p.bop_frame_list || '')}" placeholder="例如 0, 1300, 2800-3600">
                </div>
              </div>
            </div>
            <div class="frame-scan-result" id="bop_frame_scan_hint"></div>
          `
        },
        {
          title: '运行',
          subtitle: '后端 / 进度 / 输出',
          content: `
            <div class="bop-run-box">
              <div class="form-row">
                <label>计算后端</label>
                <select id="backend">
                  <option value="numba" ${p.backend === 'numba' ? 'selected' : ''}>Numba</option>
                  <option value="cpu" ${p.backend === 'cpu' ? 'selected' : ''}>CPU</option>
                  <option value="gpu" ${p.backend === 'gpu' ? 'selected' : ''}>GPU</option>
                </select>
              </div>
              <div>
                <div class="progress-bar">
                  <div class="progress-fill" id="bop_progress_fill"></div>
                </div>
                <div class="subtle mt-1" id="bop_progress_text">未开始</div>
              </div>
            </div>
            <div class="bop-run-actions">
              <button class="btn btn-primary" id="btn_start_bop" type="button">开始分析</button>
              <button class="btn btn-danger" id="btn_cancel_bop" type="button">取消</button>
            </div>
            <div id="bop_outputs" class="sr-only"></div>
            <div class="module-actions mt-2">
              <button class="btn btn-sm" id="btn_tavs">转到 TAVS</button>
              <button class="btn btn-sm" id="btn_interface">界面标定</button>
              <button class="btn btn-sm" id="btn_viz">3D 视图</button>
            </div>
          `
        },
        {
          title: '输出选项',
          subtitle: 'BOP / 输出',
          content: `
            <div class="bop-output-options">
              <label class="pill">
                <input id="output_neighbor_list" type="checkbox" ${p.output_neighbor_list ? 'checked' : ''}> 
                输出 neighbor List
              </label>
              <label class="pill">
                <input id="output_interface" type="checkbox" ${p.output_interface ? 'checked' : ''}> 
                输出固液界面分类 (L/S/LS/SL)
              </label>
            </div>
          `
        },
        {
          title: '运行参数',
          subtitle: '阈值 / BOP',
          content: `
            <details class="bop-runtime-details">
              <summary>运行参数</summary>
              <div class="bop-advanced-grid mt-2">
                <div class="form-row"><label>界面 PBC 阈值</label><input id="interface_pbc_threshold" type="number" step="0.5" value="${p.interface_pbc_threshold !== undefined ? p.interface_pbc_threshold : 10.0}"></div>
                <div class="form-row"><label>minfrenkel</label><input id="minfrenkel" type="number" value="${p.minfrenkel || 7}"></div>
                <div class="form-row"><label>cutoff_facearea</label><input id="cutoff_facearea_percent" type="number" step="0.001" value="${p.cutoff_facearea_percent || 0.025}"></div>
                <div class="form-row"><label>q4_HCP_FCC</label><input id="q4_hcp_fcc" type="number" step="0.01" value="${p.q4_hcp_fcc || 0.16}"></div>
                <div class="form-row"><label>ClusterCriteria</label><input id="cluster_criteria" type="number" value="${p.cluster_criteria || 0}"></div>
                <div class="form-row"><label>DLPOLY_TYPE</label><input id="dlpoly_type" type="number" value="${p.dlpoly_type || 2}"></div>
                <div class="form-row"><label>n_headline</label><input id="n_headline" type="number" value="${p.n_headline || 2}"></div>
              </div>
            </details>
          `
        }
      ]
    };

    return window.AnalysisWorkbench.render({
      className: 'bop-page',
      header: {
        title: 'BOP 结构识别',
        subtitle: 'Bond-orientational order analysis · 结构类别随帧演化',
        status: '中央画布显示趋势与当前帧统计'
      },
      parameterRail,
      resultCanvas: {
        summaryId: 'bop_summary_strip',
        summaryItems: this.bopSummaryItems(),
        visualization: {
          title: '',
          subtitle: '',
          content: `
              <div class="bop-chart-layout">
                <div class="bop-chart-heading">
                  <strong>结构占比趋势</strong>
                  <div class="bop-chart-toolbar" role="group" aria-label="结构占比趋势范围">
                  <button class="bop-chart-range-button is-active" type="button" data-bop-chart-range="all">全部</button>
                  <button class="bop-chart-range-button" type="button" data-bop-chart-range="half">近 1/2</button>
                  <button class="bop-chart-range-button" type="button" data-bop-chart-range="third">近 1/3</button>
                  </div>
                </div>
                <div class="bop-chart-panel">
                  <div class="chart-shell bop-chart-shell">
                    <canvas id="bop_chart"></canvas>
                  </div>
                </div>
              </div>
          `
        },
        table: {
          title: '当前帧结构统计',
          subtitle: 'Raw / FCC / BCC / HCP / ICO / Liquid',
          content: `
            <table class="data-table bop-structure-table">
              <thead>
                <tr><th>类别</th><th>说明</th><th>占比</th><th>操作</th></tr>
              </thead>
              <tbody id="bop_structure_tbody">${this.renderBopStructureRows()}</tbody>
            </table>
          `
        }
      },
      layerRail: {
        content: this.renderComputeEnvironment()
      },
      logDrawer: {
        title: 'BOP 运行日志',
        id: 'bop_log',
        content: '等待运行。'
      }
    });
  },

  bindEvents() {
    const api = window.AppState.getApi();
    this.bindLayerMappingEvents();
    if (window.UI?.bindComputeEnvironmentPanel) window.UI.bindComputeEnvironmentPanel();

    const inspectBopInput = async (path = window.valueOf('bop_dump')) => {
      if (!path) return null;
      const input = await window.InputManager.register('bop_dump', path, {
        expectedRole: 'dump',
        maxFrames: 5000,
        frameSource: window.valueOf('bop_frame_source') || 'internal'
      });
      const message = window.InputManager.statusLabel(input);
      const inputHint = document.getElementById('bop_input_hint');
      if (inputHint) inputHint.innerText = message;
      const frameHint = document.getElementById('bop_frame_scan_hint');
      if (frameHint && input?.metadata?.frame_count !== undefined) {
        frameHint.innerText = `已识别 ${input.metadata.frame_count} 帧；可选择固定间隔或指定帧列表。`;
      }
      window.AppState.statusBar(message, input.status === 'invalid' ? 'error' : input.status === 'warning' ? 'warn' : 'idle');
      window.AppState.saveConfig();
      return input;
    };
    
    document.getElementById('btn_bop_dump').onclick = async () => {
      await window.InputFilePicker.choose({
        role: 'bop_dump',
        inputId: 'bop_dump',
        dialog: 'select_dump_path',
        options: {
          expectedRole: 'dump',
          maxFrames: 5000,
          frameSource: window.valueOf('bop_frame_source') || 'internal'
        },
        statusTarget: 'bop_input_hint',
        onInspect: input => {
          const frameHint = document.getElementById('bop_frame_scan_hint');
          if (frameHint && input?.metadata?.frame_count !== undefined) {
            frameHint.innerText = `已识别 ${input.metadata.frame_count} 帧；可选择固定间隔或指定帧列表。`;
          }
        }
      });
    };

    document.getElementById('btn_bop_out').onclick = async () => {
      await window.InputFilePicker.choose({
        role: 'bop_output_dir',
        inputId: 'bop_out',
        dialog: 'select_output_dir',
        options: { expectedRole: 'output_dir' }
      });
    };

    const bopDefaultOut = document.getElementById('btn_bop_out_default');
    if (bopDefaultOut) {
      bopDefaultOut.onclick = async () => {
        const dump = window.valueOf('bop_dump');
        if (!dump) {
          alert('请先选择 Dump 文件');
          return;
        }
        const setOutput = path => {
          window.setValue('bop_out', path);
          window.AppState.params.bop_out = path;
          window.AppState.params.out_dir = path;
          window.AppState.saveConfig();
        };
        if (api?.prepare_output_dir) {
          const frame = window.valueOf('start_frame') || '';
          const label = frame ? `frame_${frame}` : '';
          const res = await api.prepare_output_dir('bop', '', dump, label);
          if (res && res.success && res.path) {
            setOutput(res.path);
            return;
          }
        }
        const parts = dump.split(/[\\/]/);
        const name = parts.pop() || 'dump';
        const dir = parts.join('/');
        const frame = window.valueOf('start_frame') || '';
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const framePart = frame ? `_frame_${frame}` : '';
        setOutput(`${dir}/bop_results/${name}${framePart}_${timestamp}`);
      };
    }

    const frameModeEl = document.getElementById('bop_frame_mode');
    const frameSourceEl = document.getElementById('bop_frame_source');
    const frameListEl = document.getElementById('bop_frame_list');
    const frameHintEl = document.getElementById('bop_frame_scan_hint');
    const intervalFields = document.getElementById('bop_interval_fields');
    const selectedFields = document.getElementById('bop_selected_fields');
    const frameChoiceButtons = Array.from(document.querySelectorAll('[data-bop-frame-choice]'));
    const frameSourceButtons = Array.from(document.querySelectorAll('[data-bop-frame-source-choice]'));

    const setFrameMode = (mode, { keepList = false } = {}) => {
      if (!frameModeEl) return;
      frameModeEl.value = mode;
      if (mode === 'all' && !keepList && frameListEl) frameListEl.value = '';
      syncFrameMode();
    };

    const syncFrameMode = () => {
      const mode = frameModeEl ? frameModeEl.value : 'interval';
      const selectedMode = mode === 'selected' || mode === 'all';
      if (intervalFields) intervalFields.hidden = selectedMode;
      if (selectedFields) selectedFields.hidden = !selectedMode;
      if (frameListEl) {
        frameListEl.disabled = mode === 'all';
        frameListEl.placeholder = mode === 'all'
          ? '已选择全部扫描帧'
          : '例如 0, 1300, 2800-3600';
      }
      frameChoiceButtons.forEach(button => {
        const active = button.dataset.bopFrameChoice === (selectedMode ? 'selected' : 'interval');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      frameSourceButtons.forEach(button => {
        const active = button.dataset.bopFrameSourceChoice === (frameSourceEl?.value || 'internal');
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      const sourceText = frameSourceEl?.value === 'filename' ? '文件名末尾步数' : 'dump 内 timestep';
      if (frameHintEl && mode === 'all') {
        frameHintEl.innerText = `已选择全部帧；编号来源：${sourceText}。`;
      } else if (frameHintEl && mode === 'selected') {
        frameHintEl.innerText = frameHintEl.innerText || '';
      } else if (frameHintEl) {
        frameHintEl.innerText = frameHintEl.innerText || '';
      }
    };
    frameChoiceButtons.forEach(button => {
      button.onclick = () => setFrameMode(button.dataset.bopFrameChoice === 'interval' ? 'interval' : 'selected', { keepList: true });
    });
    if (frameModeEl) frameModeEl.onchange = syncFrameMode;
    if (frameSourceEl) frameSourceEl.onchange = syncFrameMode;
    frameSourceButtons.forEach(button => {
      button.onclick = () => {
        if (frameSourceEl) frameSourceEl.value = button.dataset.bopFrameSourceChoice || 'internal';
        window.AppState.params.bop_frame_source = frameSourceEl?.value || 'internal';
        window.AppState.saveConfig();
        syncFrameMode();
      };
    });
    syncFrameMode();

    const scanFrames = async () => {
      const dump = window.valueOf('bop_dump');
      if (!dump) {
        if (frameHintEl) frameHintEl.innerText = '请先选择或粘贴 dump 文件 / 文件夹路径。';
        return null;
      }
      if (frameHintEl) frameHintEl.innerText = '正在扫描帧号...';
      let input = await window.InputManager.register('bop_dump', dump, {
        expectedRole: 'dump',
        maxFrames: 5000,
        frameSource: frameSourceEl?.value || 'internal'
      });
      let frames = (input.metadata && input.metadata.frames) || [];
      if ((!frames.length || input.status === 'invalid') && frameSourceEl) {
        const fallbackSource = frameSourceEl.value === 'filename' ? 'internal' : 'filename';
        const filenameInput = await window.InputManager.register('bop_dump', dump, {
          expectedRole: 'dump',
          maxFrames: 5000,
          frameSource: fallbackSource
        });
        const filenameFrames = (filenameInput.metadata && filenameInput.metadata.frames) || [];
        if (filenameFrames.length || input.status === 'invalid') {
          input = filenameInput;
          frames = filenameFrames;
          frameSourceEl.value = fallbackSource;
        }
      }
      if (input.status === 'invalid') {
        const reason = (input.errors || [])[0] || '扫描失败';
        if (frameHintEl) frameHintEl.innerText = `扫描失败：${reason}`;
        return input;
      }
      if (frames.length) {
        window.setValue('start_frame', frames[0]);
        window.setValue('end_frame', frames[frames.length - 1]);
      }
      const preview = frames.slice(0, 10).join(', ');
      const suffix = frames.length > 10 ? ' ...' : '';
      const sourceText = frameSourceEl?.value === 'filename' ? '文件名末尾步数' : 'dump 内 timestep';
      if (frameHintEl) frameHintEl.innerText = frames.length
        ? `已扫描到 ${frames.length} 帧（${sourceText}）：${preview}${suffix}`
        : `未扫描到明确帧号；可手动输入帧范围。`;
      syncFrameMode();
      return input;
    };

    document.getElementById('btn_bop_scan_frames').onclick = async () => {
      setFrameMode('selected', { keepList: true });
      await scanFrames();
    };

    document.getElementById('btn_bop_use_all_frames').onclick = async () => {
      setFrameMode('all');
      await scanFrames();
      syncFrameMode();
    };

    document.getElementById('btn_start_bop').onclick = async () => {
      // Collect params specifically from this view
      const p = window.AppState.params;
      p.dump_path = window.valueOf('bop_dump');
      p.bop_dump = p.dump_path;
      p.out_dir = window.valueOf('bop_out');
      p.bop_out = p.out_dir;
      p.start_frame = parseInt(window.valueOf('start_frame') || '0');
      p.end_frame = parseInt(window.valueOf('end_frame') || '0');
      p.interval_frame = parseInt(window.valueOf('interval_frame') || '0');
      p.bop_frame_mode = window.valueOf('bop_frame_mode') || 'interval';
      p.bop_frame_list = window.valueOf('bop_frame_list');
      p.bop_frame_source = window.valueOf('bop_frame_source') || 'internal';
      p.backend = window.valueOf('backend');
      p.output_neighbor_list = document.getElementById('output_neighbor_list').checked;
      p.output_interface = document.getElementById('output_interface').checked;
      p.interface_pbc_threshold = parseFloat(window.valueOf('interface_pbc_threshold') || '10.0');
      p.minfrenkel = parseInt(window.valueOf('minfrenkel') || '0');
      p.cutoff_facearea_percent = parseFloat(window.valueOf('cutoff_facearea_percent') || '0');
      p.q4_hcp_fcc = parseFloat(window.valueOf('q4_hcp_fcc') || '0');
      p.cluster_criteria = parseInt(window.valueOf('cluster_criteria') || '0');
      p.dlpoly_type = parseInt(window.valueOf('dlpoly_type') || '0');
      p.n_headline = parseInt(window.valueOf('n_headline') || '0');

      window.AppState.saveConfig();

      const bopLog = document.getElementById('bop_log');
      bopLog.innerText = '';
      bopLog.classList.remove('is-ok', 'is-error');
      document.getElementById('bop_outputs').innerHTML = '运行中...';
      document.getElementById('btn_start_bop').disabled = true;
      
      if (this._chartInstance) this._chartInstance.clear();
      this._frameData = [];
      this.refreshResultCanvas();
      window.AppState.statusBar('BOP 分析运行中...', 'running');

      const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
      const taskEntry = {
        module: 'BOP',
        input: p.dump_path,
        output: p.out_dir,
        status: '运行中',
        time: nowStr
      };
      if (!window.AppState.params.history) window.AppState.params.history = [];
      window.AppState.params.history.unshift(taskEntry);
      // store a reference to the active task so we can update it
      window.AppState._activeBopTask = taskEntry;
      window.AppState.saveConfig();

      const res = await api.start_analysis(p);
      if (!res.success) {
        window.addLog(`ERROR: ${res.message}`);
        document.getElementById('btn_start_bop').disabled = false;
        window.AppState.statusBar('BOP 启动失败', 'error');
        taskEntry.status = '失败';
        taskEntry.error = res.message;
        window.AppState.saveConfig();
      } else if (res.output_dir) {
        window.setValue('bop_out', res.output_dir);
        p.out_dir = res.output_dir;
        p.bop_out = res.output_dir;
        p.active_viz_dir = res.output_dir;
        p.viz_dir = res.output_dir;
        if (res.project_path) {
          p.project_path = res.project_path;
          p.current_project_path = res.project_path;
        }
        taskEntry.output = res.output_dir;
        window.AppState.saveConfig();
      }
    };

    document.getElementById('btn_cancel_bop').onclick = async () => {
      const res = await api.cancel_analysis();
      const text = document.getElementById('bop_progress_text');
      if (text && res.success) text.innerText = '正在取消，等待当前计算步骤停止...';
      window.AppState.statusBar(res.success ? 'BOP 正在取消...' : '取消失败', res.success ? 'warn' : 'error');
      window.addLog(res.message || (res.success ? '已请求取消。' : '取消失败。'));
    };

    document.getElementById('btn_viz').onclick = () => {
      this.sendToViz();
    };

    document.getElementById('btn_tavs').onclick = () => {
      const out = window.valueOf('bop_out');
      const start = window.valueOf('start_frame');
      const dump = window.valueOf('bop_dump');
      if (out) {
        const p = window.AppState.params;
        const neighbor = window.pathJoin(out, 'detail', `neighborList${start}.list`);
        p.neighbor_path = neighbor;
        p.tavs_neighbor = neighbor;
        p.dump_path = dump;
        p.bop_dump = dump;
        p.tavs_dump = dump;
        p.tavs_dump_timestep = start || '';
        p.out_dir = out;
        p.bop_out = out;
        p.tavs_out = out;
        p.active_viz_dir = out;
        p.viz_dir = out;
        p.viz_frame_timestep = start || '';
        window.AppState.saveConfig();
        window.switchModule('tavs');
      }
    };

    document.getElementById('btn_interface').onclick = () => {
      const out = window.valueOf('bop_out');
      const start = window.valueOf('start_frame');
      const dump = window.valueOf('bop_dump');
      const p = window.AppState.params;
      if (dump) {
        p.interface_dump = dump;
        p.dump_path = dump;
      }
      if (out) {
        p.interface_out = out;
        p.out_dir = out;
        p.active_viz_dir = out;
        p.viz_dir = out;
      }
      if (start) {
        p.interface_frame_list = start;
        p.interface_frame_mode = 'selected';
        p.interface_timestep = start;
      }
      window.AppState.saveConfig();
      window.switchModule('interface');
    };
  },

  bindLayerMappingEvents() {
    const viewFrame = document.getElementById('btn_bop_view_frame');
    if (viewFrame) viewFrame.onclick = () => this.sendToViz();
    const sendLayers = document.getElementById('btn_bop_send_layers');
    if (sendLayers) sendLayers.onclick = () => this.sendToViz();
    const openViz = document.getElementById('btn_bop_open_viz_layers');
    if (openViz) openViz.onclick = () => this.sendToViz();
    document.querySelectorAll('#bop_layer_mapping [data-layer-action]').forEach(button => {
      button.onclick = () => this.sendToViz(button.dataset.layerId || '');
    });
  },

  onShow() {
    requestAnimationFrame(() => {
      if (this._chartInstance && this._chartInstance.resize) {
        this._chartInstance.resize();
        this._chartInstance.render();
      }
      this.refreshResultCanvas();
      this.refreshLayerMapping();
    });
  },

  destroy() {
    if (this._chartInstance && this._chartInstance.destroy) {
      this._chartInstance.destroy();
    } else if (this._chartInstance && this._chartInstance.resizeObserver) {
      this._chartInstance.resizeObserver.disconnect();
    }
  }
};
