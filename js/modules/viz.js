window.VizModule = {
  _viewer: null,
  _currentFrame: null, // { timestep, natoms, atoms[], ... }
  _selection: null, // SelectionState instance
  _fitViewOnNextRender: true,
  _lastView: null,
  _sliceActive: false,
  _activeSliceLabel: '',
  _renderSeq: 0,
  _viewerHasContent: false,
  _renderFilterCriteria: null,
  _lastPhaseCounts: null,
  _selectedCageIndex: null,
  _tavsPhaseOverrides: null,
  _resultManifests: [],
  _activeResultManifest: null,
  _layerVisibility: {},
  _sceneStore: null,
  _layerManager: null,
  _resultTree: null,
  _propertiesPanel: null,
  _frameController: null,
  _sceneRenderer: null,
  _activeLayerId: '',
  _activeObjectInfo: null,
  _allStructureTypes: ['FCC', 'BCC', 'HCP', 'ICO', 'OTH', 'Liquid'],
  _activeStructureTypes: ['FCC', 'BCC', 'HCP', 'ICO', 'OTH', 'Liquid'],

  // Config mapping from original Python
  _structColors: Object.assign({}, window.VisualTheme?.phaseColors || {}),

  _cageFilterDefs: (window.VisualTheme?.cageFilters || []).map(item => Object.assign({}, item)),
  
  _elementColors: {
    '1': window.VisualTheme.toHexNumber(window.VisualTheme.colors.rawAtoms),
    '2': window.VisualTheme.toHexNumber(window.VisualTheme.colors.vacancy)
  },

  _phaseDisplayLabels: {
    'LS': '界面液体',
    'SL': '界面固体',
    'L': '体相液体',
    'S': '体相固体',
    'A_IF': 'A 侧界面',
    'B_IF': 'B 侧界面',
    'A_BULK': 'A 侧体相',
    'B_BULK': 'B 侧体相',
    'OTHER': '其他原子',
    'MID': '界面中点',
    'TAVS_SVA': 'SVA (小空位聚集)',
    'TAVS_QVA': 'QVA (准空位笼)',
    'TAVS_MVA': 'MVA (单空位笼)',
    'TAVS_DVA': 'DVA (双空位笼)',
    'TAVS_TrVA': 'TrVA (三空位笼)',
    'TAVS_TeVA': 'TeVA (四空位笼)',
    'TAVS_AVA': 'AVA (关联空位聚集体)',
    'TAVS_JVA': 'JVA (接合空位聚集体)',
    'TAVS_VCA': 'VCA (复杂空位聚集体)',
    'TAVS_DL': 'DL (疑似位错)',
    'TAVS_GB': 'GB (晶界缺陷)'
  },

  init() {
    this.initAnalysisViewer();
    this.bindEvents();
    this.initViewer();
    this.restoreView();
  },

  initAnalysisViewer() {
    if (window.VisualTheme) {
      this._structColors = Object.assign({}, window.VisualTheme.phaseColors || this._structColors);
      this._cageFilterDefs = (window.VisualTheme.cageFilters || this._cageFilterDefs).map(item => Object.assign({}, item));
    }
    if (window.SceneStore) {
      this._sceneStore = this._sceneStore || new window.SceneStore();
      this._layerManager = this._layerManager || new window.LayerManager(this._sceneStore);
      this._resultTree = this._resultTree || new window.ResultTree(this._sceneStore);
      this._propertiesPanel = this._propertiesPanel || new window.PropertiesPanel(this._sceneStore);
      this._frameController = this._frameController || new window.FrameController(this._sceneStore);
      this._sceneRenderer = this._sceneRenderer || new window.SceneRenderer(this._sceneStore);
    }
  },

  dirname(path) {
    if (!path) return '';
    const normalized = String(path);
    const idx = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'));
    return idx > 0 ? normalized.slice(0, idx) : '';
  },

  resolveVizDir(p = window.AppState.params) {
    const cagesDir = this.dirname(p.active_cages_json || '');
    const isTavsViz = (p.viz_color_scheme || '') === 'cluster' || /tavs_cages\.json$/i.test(p.active_cages_json || '');
    if ((p.viz_color_scheme || '') === 'interface' || (p.viz_color_scheme || '') === 'structure_interface') {
      return p.interface_out || p.active_viz_dir || p.viz_dir || p.out_dir || p.bop_out || '';
    }
    if (isTavsViz) {
      return cagesDir || p.tavs_out || p.active_viz_dir || p.viz_dir || p.out_dir || p.bop_out || '';
    }
    return p.active_viz_dir || p.viz_dir || p.out_dir || p.bop_out || p.tavs_out || cagesDir || '';
  },

  render() {
    const renderLimit = Number(window.AppState.params.viz_render_limit || 40000);
    const p = window.AppState.params;
    const resolvedVizDir = this.resolveVizDir(p);
    if (resolvedVizDir) {
      p.active_viz_dir = resolvedVizDir;
      p.viz_dir = resolvedVizDir;
    }
    return `
      <style>
        .viz-settings-card {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .viz-control-section {
          border-top: 1px solid var(--border);
          padding-top: 12px;
        }
        .viz-section-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
          color: var(--muted);
          font-size: 12px;
          font-weight: 700;
        }
        .viz-cages-list {
          max-height: 200px;
          overflow-y: auto;
        }
        .viz-cage-type-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin-bottom: 8px;
        }
        .viz-cage-group {
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 8px;
          background: var(--panel-2);
        }
        .viz-cage-group-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          color: var(--muted);
          font-weight: 800;
          margin-bottom: 8px;
          line-height: 1.2;
        }
        .viz-cage-group-title strong {
          color: var(--text);
          font-size: 14px;
        }
        .viz-cage-group-items {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 6px;
        }
        .viz-cage-item {
          width: 100%;
          justify-content: center;
          text-align: center;
          min-width: 0;
          padding: 6px 4px;
          border-left-width: 3px !important;
          font-size: 12px;
          white-space: nowrap;
        }
        .viz-cage-item.active {
          background: rgba(37, 99, 235, 0.14);
          border-color: var(--accent);
          color: var(--accent);
          font-weight: 800;
          box-shadow: inset 0 0 0 1px var(--accent);
        }
        @media (max-width: 1180px) {
          .viz-cage-group-items {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .viz-structure-mode[hidden] {
          display: none !important;
        }
        .viz-display-toggle {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 8px 10px;
          border: 1px solid var(--border);
          border-radius: 8px;
          background: var(--panel-2);
          color: var(--muted);
          font-weight: 700;
        }
        .viz-display-toggle input {
          width: 18px;
          height: 18px;
        }
        .viz-result-tree {
          display: flex;
          flex-direction: column;
          gap: 8px;
          max-height: 260px;
          overflow-y: auto;
        }
        .viz-result-item {
          border: 1px solid var(--border);
          border-radius: 8px;
          background: var(--panel-2);
          padding: 8px;
        }
        .viz-result-header,
        .viz-layer-row {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr) auto 34px 64px auto;
          align-items: center;
          gap: 8px;
        }
        .viz-result-header button,
        .viz-layer-row button {
          min-width: 0;
          text-align: left;
          justify-content: flex-start;
        }
        .viz-result-children {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-top: 8px;
          padding-left: 12px;
          border-left: 1px solid var(--border);
        }
        .viz-layer-swatch {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          border: 1px solid rgba(255,255,255,0.3);
        }
        .viz-layer-row.active button {
          color: var(--accent);
          font-weight: 800;
        }
        .viz-layer-color {
          width: 28px;
          height: 28px;
          padding: 2px;
        }
        .viz-layer-opacity {
          min-width: 54px;
        }
      </style>
      <div class="analysis-viewer-layout viz-page">
        <aside class="analysis-left">
          
          <div class="card">
            <div class="card-title">数据源</div>
            <div class="form-row">
              <label>分析结果目录</label>
              <div class="input-row input-row-actions">
                <input id="viz_out_dir" value="${window.escapeHtml(resolvedVizDir)}" title="${window.escapeHtml(resolvedVizDir)}">
                <button class="btn" id="btn_viz_browse">浏览</button>
                <button class="btn" id="btn_viz_scan">扫描</button>
              </div>
            </div>
            <div class="form-row mt-2">
              <label>帧选择 (Timestep)</label>
              <select id="viz_frame_select">
                ${p.viz_frame_timestep ? `<option value="${window.escapeHtml(p.viz_frame_timestep)}" selected>Timestep ${window.escapeHtml(p.viz_frame_timestep)}</option>` : '<option value="">暂无数据</option>'}
              </select>
            </div>
            <button class="btn w-full mt-2" id="btn_viz_load">查看当前帧</button>
            <div class="form-row mt-2">
              <label>空位笼 JSON</label>
              <div class="input-row input-row-actions">
                <input id="viz_cages_json" value="${window.escapeHtml(p.active_cages_json || '')}">
                <button class="btn" id="btn_viz_cages_browse">浏览</button>
                <button class="btn" id="btn_viz_cages_load">加载</button>
              </div>
            </div>
          </div>
          
          <div class="card">
            <div class="card-title">
              <span>结果树 / 图层</span>
              <button class="btn btn-sm" id="btn_viz_results_scan">扫描</button>
            </div>
            <div id="viz_result_tree" class="viz-result-tree subtle">
              ${this.renderResultTree()}
            </div>
            <div id="viz_object_info" class="subtle mt-2">
              ${this.renderObjectInfo()}
            </div>
          </div>

        </aside>

        <section class="analysis-center">
          <div class="viewer-frame">
            ${this.renderViewerToolbar()}
            <div class="viewer-container" id="glcontainer">
              <div class="viewer-overlay" id="viz_overlay">就绪</div>
              <div class="viewer-legend" id="viz_legend"></div>
            </div>
          </div>
        </section>

        <aside class="analysis-right">
          <div class="card">
            <div class="card-title">属性面板</div>
            <div id="viz_object_info_side" class="subtle">
              ${this.renderObjectInfo()}
            </div>
          </div>

          <div class="card viz-settings-card">
            <div class="card-title">显示设置</div>
            <div class="form-row">
              <label>显示模式</label>
              <select id="viz_display_mode">
                <option value="context" ${(p.viz_display_mode || 'context') === 'context' ? 'selected' : ''}>上下文显示：重点对象 + 半透明背景</option>
                <option value="normal" ${(p.viz_display_mode || 'context') === 'normal' ? 'selected' : ''}>正常显示</option>
                <option value="isolate" ${(p.viz_display_mode || 'context') === 'isolate' ? 'selected' : ''}>隔离显示：仅当前对象</option>
              </select>
            </div>
            <div class="form-row">
              <label>着色方案</label>
              <select id="viz_color_scheme">
                <option value="struct" ${(p.viz_color_scheme || '') === 'struct' ? 'selected' : ''}>按结构类型 (FCC/BCC...)</option>
                <option value="cluster" ${(p.viz_color_scheme || '') === 'cluster' ? 'selected' : ''}>按 Cage 分类 (MVA/AVA/JVA)</option>
                <option value="interface" ${(p.viz_color_scheme || '') === 'interface' ? 'selected' : ''}>按固液界面 (L/S/LS/SL)</option>
                <option value="structure_interface" ${(p.viz_color_scheme || '') === 'structure_interface' ? 'selected' : ''}>按结构界面 (A/B)</option>
                <option value="q6" ${(p.viz_color_scheme || '') === 'q6' ? 'selected' : ''}>按 Q6 值 (渐变)</option>
                <option value="element" ${(p.viz_color_scheme || '') === 'element' ? 'selected' : ''}>按元素类型</option>
              </select>
            </div>
            <div class="viz-control-section">
              <div class="viz-section-title">
                <span>选择操作</span>
                <span class="badge" id="viz_sel_count">0/0</span>
              </div>
              <div class="grid-2">
                <button class="btn btn-sm" id="btn_sel_all">全选</button>
                <button class="btn btn-sm" id="btn_sel_clear">清空</button>
              </div>
            </div>

            <details class="viz-control-section" id="viz_structure_section">
              <summary id="viz_filter_summary">结构类型</summary>
              <div class="viz-structure-mode" data-viz-scheme="struct">
                <div class="struct-filter-grid" id="viz_struct_filters">
                  ${this.renderStructureFilters(null, 'struct')}
                </div>
              </div>
              <div class="viz-structure-mode" data-viz-scheme="cluster" hidden>
                <div class="struct-filter-grid mb-2" id="viz_cage_phase_filters">
                  ${this.renderStructureFilters(null, 'cluster')}
                </div>
                <div id="cage_type_list" class="viz-cage-type-list"></div>
                <div id="cages_list" class="subtle viz-cages-list">
                  未加载 TAVS 数据...
                </div>
              </div>
            </details>

            <details id="viz_slice_details">
              <summary>空间切片</summary>
              <div class="slice-range-summary" id="viz_xyz_range">加载帧后显示 X/Y/Z 范围</div>
              <div class="form-row">
                <label>切片方向</label>
                <select id="viz_slice_axis">
                  <option value="x">X 方向</option>
                  <option value="y">Y 方向</option>
                  <option value="z">Z 方向</option>
                </select>
              </div>
              <div class="form-row">
                <label>坐标范围</label>
                <div class="grid-2" style="margin-bottom: 4px;">
                  <input type="number" id="viz_slice_min" step="0.1" placeholder="Min">
                  <input type="number" id="viz_slice_max" step="0.1" placeholder="Max">
                </div>
              </div>
              <div class="dual-slider-container" id="viz_slice_slider">
                <div class="dual-slider-track"></div>
                <div class="dual-slider-fill" id="viz_slice_fill"></div>
                <input type="hidden" id="viz_slice_slider_min" min="0" max="100" value="0">
                <input type="hidden" id="viz_slice_slider_max" min="0" max="100" value="100">
                <button type="button" class="dual-slider-handle" id="viz_slice_handle_min" aria-label="切片下限"></button>
                <button type="button" class="dual-slider-handle" id="viz_slice_handle_max" aria-label="切片上限"></button>
              </div>
              <div class="grid-2">
                <button class="btn btn-sm" id="btn_apply_slice">应用切片</button>
                <button class="btn btn-sm" id="btn_clear_slice">清除切片</button>
              </div>
            </details>

            <details>
              <summary>渲染参数</summary>
              <label class="viz-display-toggle">
                <span>显示 3D Box</span>
                <input type="checkbox" id="viz_show_box" ${p.viz_show_box === false ? '' : 'checked'}>
              </label>
              <div class="form-row">
                <label>元素映射</label>
                <input id="viz_element_map" value="1:Fe" placeholder="1:Fe,2:Cu">
              </div>
              <div class="form-row">
                <label>原子半径</label>
                <input type="range" id="viz_radius" min="0.08" max="1.6" step="0.04" value="${window.escapeHtml(p.viz_radius || '0.52')}">
              </div>
              <div class="form-row">
                <label>渲染规模</label>
                <select id="viz_render_limit">
                  <option value="40000" ${renderLimit === 40000 ? 'selected' : ''}>流畅</option>
                  <option value="80000" ${renderLimit === 80000 ? 'selected' : ''}>平衡</option>
                  <option value="150000" ${renderLimit === 150000 ? 'selected' : ''}>高细节</option>
                  <option value="0" ${renderLimit === 0 ? 'selected' : ''}>全量</option>
                </select>
              </div>
            </details>
            <button class="btn btn-primary w-full mt-3" id="btn_viz_apply">更新当前视图</button>
          </div>

        </aside>

        ${this.renderFrameTimeline(p)}
      </div>
    `;
  },

  renderViewerToolbar() {
    const p = window.AppState.params;
    const mode = p.viz_display_mode || 'context';
    return `
      <div class="viewer-toolbar">
        <div class="viewer-toolbar-group">
          <button class="btn btn-sm" id="btn_viz_reset_view" title="重置视图">重置视图</button>
          <button class="btn btn-sm" data-view-preset="xy" title="XY 视图">XY</button>
          <button class="btn btn-sm" data-view-preset="xz" title="XZ 视图">XZ</button>
          <button class="btn btn-sm" data-view-preset="yz" title="YZ 视图">YZ</button>
        </div>
        <div class="viewer-toolbar-group">
          <button class="btn btn-sm" data-view-preset="100">[100]</button>
          <button class="btn btn-sm" data-view-preset="110">[110]</button>
          <button class="btn btn-sm" data-view-preset="111">[111]</button>
        </div>
        <div class="viewer-toolbar-group">
          <button class="btn btn-sm ${mode === 'normal' ? 'active' : ''}" data-display-mode="normal">Normal</button>
          <button class="btn btn-sm ${mode === 'context' ? 'active' : ''}" data-display-mode="context">Context</button>
          <button class="btn btn-sm ${mode === 'isolate' ? 'active' : ''}" data-display-mode="isolate">Isolate</button>
        </div>
        <div class="viewer-toolbar-group">
          <button class="btn btn-sm ${this._sliceActive ? 'active' : ''}" id="btn_viz_toolbar_slice">Slice</button>
          <button class="btn btn-sm" id="btn_viz_focus_selected">聚焦选中</button>
          <button class="btn btn-sm" id="btn_viz_export_screenshot">导出截图</button>
        </div>
      </div>
    `;
  },

  renderFrameTimeline(p) {
    const speed = Number(p.viz_playback_speed || 1);
    return `
      <footer class="analysis-timeline analysis-bottom">
        <button class="btn btn-sm" id="btn_viz_prev_frame">上一帧</button>
        <button class="btn btn-sm btn-primary" id="btn_viz_play">播放</button>
        <button class="btn btn-sm" id="btn_viz_next_frame">下一帧</button>
        <div class="timeline-slider-wrap">
          <input id="viz_timeline_slider" type="range" min="0" max="0" value="0" step="1">
          <div class="timeline-ticks">
            <span id="viz_timeline_start">-</span>
            <span id="viz_timeline_end">-</span>
          </div>
        </div>
        <select id="viz_playback_speed" title="播放速度">
          <option value="0.5" ${speed === 0.5 ? 'selected' : ''}>0.5x</option>
          <option value="1" ${speed === 1 ? 'selected' : ''}>1.0x</option>
          <option value="2" ${speed === 2 ? 'selected' : ''}>2.0x</option>
          <option value="4" ${speed === 4 ? 'selected' : ''}>4.0x</option>
        </select>
        <div class="timeline-readout">
          <span>Frame</span>
          <strong id="viz_frame_status">Frame: ${window.escapeHtml(p.viz_frame_timestep || '')}</strong>
        </div>
        <div class="timeline-readout">
          <span>Timestep</span>
          <strong id="viz_scene_status">${window.escapeHtml(p.viz_frame_timestep || '-')}</strong>
        </div>
      </footer>
    `;
  },

  initViewer() {
    const container = document.getElementById('glcontainer');
    if (!container || typeof $3Dmol === 'undefined') return;
    
    // Clear old viewer if it exists
    container.innerHTML = '<div class="viewer-overlay" id="viz_overlay">就绪</div><div class="viewer-legend" id="viz_legend"></div>';
    
    const config = { backgroundColor: window.VisualTheme.colors.viewerBackground };
    this._viewer = $3Dmol.createViewer(container, config);
    this._viewerHasContent = false;
  },

  renderStructureFilters(phaseCounts = null, scheme = null) {
    const activeScheme = scheme || window.valueOf('viz_color_scheme') || 'struct';
    const basePhases = ['FCC', 'BCC', 'HCP', 'ICO', 'OTH', 'Liquid'];
    const interfacePhases = ['LS', 'SL', 'L', 'S', 'MID'];
    const structureInterfacePhases = ['A_IF', 'B_IF', 'A_BULK', 'B_BULK', 'OTHER', 'MID'];
    const counts = phaseCounts || this._lastPhaseCounts || null;
    let phases;

    if (activeScheme === 'cluster') {
      const cageCounts = this.getCageTypeCounts();
      phases = this._cageFilterDefs.map(def => def.phase);
      this._activeStructureTypes = phases;
      this._allStructureTypes = this._activeStructureTypes.slice();
      return this._cageFilterDefs.map(def => {
        const count = def.phase === 'Matrix'
          ? this.countOtherAtoms(counts)
          : Number(cageCounts[def.type] || 0);
        const isChecked = def.phase !== 'Matrix';
        return `<label><input type="checkbox" class="cb-struct" value="${window.escapeHtml(def.phase)}" ${isChecked ? 'checked' : ''}><span class="struct-swatch" style="background:${def.color}"></span> ${window.escapeHtml(def.label)} (${count})</label>`;
      }).join('');
    } else if (activeScheme === 'interface') {
      phases = interfacePhases.filter(phase => !counts || counts[phase] !== undefined);
      if (!phases.length) phases = interfacePhases;
    } else if (activeScheme === 'structure_interface') {
      phases = structureInterfacePhases.filter(phase => !counts || counts[phase] !== undefined);
      if (!phases.length) phases = structureInterfacePhases;
    } else {
      phases = basePhases.filter(phase => !counts || counts[phase] !== undefined);
      if (!phases.length) phases = basePhases;
    }

    this._activeStructureTypes = phases;
    this._allStructureTypes = this._activeStructureTypes.slice();

    return this._activeStructureTypes.map(phase => {
      const color = this._structColors[phase] || window.VisualTheme.colors.layerFallback;
      const count = counts && counts[phase] !== undefined ? ` (${counts[phase]})` : '';
      const dispLabel = this.phaseDisplayLabel(phase);
      const checked = activeScheme === 'structure_interface' && phase === 'OTHER' ? '' : 'checked';
      return `<label><input type="checkbox" class="cb-struct" value="${window.escapeHtml(phase)}" ${checked}><span class="struct-swatch" style="background:${color}"></span> ${window.escapeHtml(dispLabel)}${count}</label>`;
    }).join('');
  },

  phaseDisplayLabel(phase) {
    return this._phaseDisplayLabels[phase] || phase;
  },

  renderResultTree() {
    const manifests = this._resultManifests || [];
    if (!manifests.length) {
      return '<div>未加载结果清单。可扫描当前项目或当前结果目录。</div>';
    }
    return manifests.map((manifest, resultIndex) => {
      const active = this._activeResultManifest && this._activeResultManifest.result_id === manifest.result_id;
      const layers = Array.isArray(manifest.layers) ? manifest.layers : [];
      const layerRows = layers
        .filter(layer => layer && layer.id && !(layer.object_type === 'atom_set' && layer.id === `${manifest.module}.atoms`))
        .map(layer => this.renderLayerRow(layer, resultIndex))
        .join('');
      const frameText = this.defaultFrameForManifest(manifest);
      return `
        <div class="viz-result-item">
          <div class="viz-result-header">
            <span class="status-dot ${active ? 'running' : 'idle'}"></span>
            <button class="btn btn-sm" type="button" onclick="window.VizModule.activateResult(${resultIndex})">${window.escapeHtml(manifest.label || manifest.module || 'Result')}</button>
            <span class="badge">${window.escapeHtml(String(frameText || ''))}</span>
          </div>
          <div class="viz-result-children">${layerRows || '<div>暂无图层</div>'}</div>
        </div>
      `;
    }).join('');
  },

  renderLayerRow(layer, resultIndex) {
    const layerId = layer.id || '';
    const visible = this._layerVisibility[layerId] !== false;
    const sceneLayer = this._sceneStore && this._sceneStore.layers ? this._sceneStore.layers.get(layerId) : null;
    const color = (sceneLayer && sceneLayer.color) || layer.color || window.VisualTheme.colors.layerFallback;
    const opacity = Number((sceneLayer && sceneLayer.opacity) ?? layer.opacity ?? 1);
    const count = Number(layer.count || 0);
    const active = this._activeLayerId === layerId ? ' active' : '';
    return `
      <div class="viz-layer-row${active}" data-layer-id="${window.escapeHtml(layerId)}">
        <input type="checkbox" class="viz-layer-visible" data-layer-id="${window.escapeHtml(layerId)}" ${visible ? 'checked' : ''}>
        <button class="btn btn-sm" type="button" onclick="window.VizModule.focusLayer('${window.escapeHtml(layerId)}', ${resultIndex})">
          <span class="viz-layer-swatch" style="background:${window.escapeHtml(color)}"></span>
          ${window.escapeHtml(layer.name || layerId)}
        </button>
        <span class="badge">${count}</span>
        <input type="color" class="viz-layer-color" data-layer-id="${window.escapeHtml(layerId)}" value="${window.escapeHtml(color)}" title="图层颜色">
        <input type="range" class="viz-layer-opacity" data-layer-id="${window.escapeHtml(layerId)}" min="0.05" max="1" step="0.05" value="${opacity}" title="图层透明度">
        <button class="btn btn-sm viz-layer-isolate" type="button" data-layer-id="${window.escapeHtml(layerId)}">隔离显示</button>
      </div>
    `;
  },

  renderObjectInfo() {
    const info = this._activeObjectInfo;
    if (!info) return '未选中结果对象。';
    const rows = Object.entries(info).filter(([, value]) => value !== undefined && value !== null && value !== '');
    return rows.map(([key, value]) => {
      const text = Array.isArray(value) ? value.join(', ') : String(value);
      return `<div><strong>${window.escapeHtml(key)}:</strong> ${window.escapeHtml(text)}</div>`;
    }).join('');
  },

  refreshResultTree() {
    const tree = document.getElementById('viz_result_tree');
    if (tree) tree.innerHTML = this.renderResultTree();
    const info = document.getElementById('viz_object_info');
    if (info) info.innerHTML = this.renderObjectInfo();
    const sideInfo = document.getElementById('viz_object_info_side');
    if (sideInfo) sideInfo.innerHTML = this.renderObjectInfo();
    document.querySelectorAll('.viz-layer-visible').forEach(cb => {
      cb.onchange = () => {
        const layerId = cb.dataset.layerId || '';
        this._layerVisibility[layerId] = cb.checked;
        if (this._layerManager) this._layerManager.toggle(layerId, cb.checked);
        this.applyManifestLayerVisibility();
      };
    });
    document.querySelectorAll('.viz-layer-color').forEach(input => {
      input.onchange = () => {
        const layerId = input.dataset.layerId || '';
        if (this._layerManager) this._layerManager.setColor(layerId, input.value);
        this.renderCurrent();
      };
    });
    document.querySelectorAll('.viz-layer-opacity').forEach(input => {
      input.oninput = () => {
        const layerId = input.dataset.layerId || '';
        if (this._layerManager) this._layerManager.setOpacity(layerId, input.value);
        this.renderCurrent();
      };
    });
    document.querySelectorAll('.viz-layer-isolate').forEach(button => {
      button.onclick = () => {
        const layerId = button.dataset.layerId || '';
        if (this._layerManager) this._layerManager.isolate(layerId);
        this._activeLayerId = layerId;
        this.refreshResultTree();
        this.focusLayer(layerId);
      };
    });
  },

  defaultFrameForManifest(manifest) {
    const frame = manifest && manifest.visualization ? manifest.visualization.default_frame : '';
    if (frame !== undefined && frame !== null && frame !== '') return frame;
    const frames = manifest && Array.isArray(manifest.frames) ? manifest.frames : [];
    return frames.length ? frames[frames.length - 1].timestep : '';
  },

  resultSchemeForManifest(manifest) {
    const module = String((manifest && manifest.module) || '').toLowerCase();
    if (module === 'tavs') return 'cluster';
    if (module === 'interface') {
      const layers = Array.isArray(manifest.layers) ? manifest.layers : [];
      return layers.some(layer => String(layer.id || '').includes('A_IF')) ? 'structure_interface' : 'interface';
    }
    return 'struct';
  },

  phaseForLayer(layer, manifest) {
    const module = String((manifest && manifest.module) || '').toLowerCase();
    const filter = layer && layer.filter ? layer.filter : {};
    let value = filter.field === 'phase' ? String(filter.value || '') : '';
    if (!value && layer && layer.id) {
      const id = String(layer.id);
      if (id.startsWith('bop.structure.')) value = id.replace('bop.structure.', '');
      else if (id.startsWith('interface.')) value = id.replace('interface.', '');
      else if (id === 'interface.midpoints') value = 'MID';
      else if (id === 'tavs.matrix') value = 'Matrix';
      else if (id.startsWith('tavs.cages.')) value = id.replace('tavs.cages.', '');
    }
    if (module === 'tavs' && value && value !== 'Matrix' && !value.startsWith('TAVS_')) {
      return `TAVS_${value}`;
    }
    return value;
  },

  layerById(layerId, manifest = null) {
    const source = manifest || this._activeResultManifest;
    const layers = source && Array.isArray(source.layers) ? source.layers : [];
    return layers.find(layer => layer.id === layerId) || null;
  },

  setSchemeForManifest(manifest) {
    const scheme = this.resultSchemeForManifest(manifest);
    window.setValue('viz_color_scheme', scheme);
    window.AppState.params.viz_color_scheme = scheme;
    this.updateStructureMode();
    return scheme;
  },

  async scanResultManifests() {
    const api = window.AppState.getApi();
    if (!api) return;
    const projectPath = window.AppState.params.project_path || window.AppState.params.current_project_path || '';
    const out = window.valueOf('viz_out_dir');
    let manifests = [];
    try {
      if (api.scan_result_manifests && projectPath) {
        const res = await api.scan_result_manifests(projectPath);
        if (res.success) manifests = res.results || [];
      }
      if (!manifests.length && api.load_result_manifest && out) {
        const res = await api.load_result_manifest(out);
        if (res.success && res.manifest) manifests = [res.manifest];
      }
    } catch (e) {
      window.AppState.statusBar(`结果清单扫描失败: ${e}`, 'error');
      return;
    }
    this._resultManifests = manifests;
    if (this._sceneStore) {
      this._sceneStore.setManifests(manifests);
      if (this._frameController) {
        const frames = manifests.flatMap(manifest => manifest.frames || []);
        this._frameController.setFrames(frames);
      }
    }
    this._activeResultManifest = manifests[0] || null;
    if (this._layerManager && this._activeResultManifest) {
      this._layerManager.syncFromManifest(this._activeResultManifest);
    }
    this._layerVisibility = {};
    (this._activeResultManifest && this._activeResultManifest.layers || []).forEach(layer => {
      this._layerVisibility[layer.id] = layer.visible !== false;
    });
    this._activeLayerId = '';
    this._activeObjectInfo = this._activeResultManifest ? {
      module: this._activeResultManifest.module,
      result: this._activeResultManifest.label,
      output_dir: this._activeResultManifest.output_dir
    } : null;
    this.refreshResultTree();
    if (this._activeResultManifest) {
      await this.activateResult(0, { loadFrame: false });
      window.AppState.statusBar(`已加载 ${manifests.length} 个结果清单`, 'idle');
    } else {
      window.AppState.statusBar('未找到 result_manifest.json', 'warn');
    }
  },

  async loadResultManifestForOutput(outDir) {
    const api = window.AppState.getApi();
    if (!api || !api.load_result_manifest || !outDir) return;
    try {
      const res = await api.load_result_manifest(outDir);
      if (!res.success || !res.manifest) return;
      const manifest = res.manifest;
      const existing = (this._resultManifests || []).find(item => item.result_id === manifest.result_id);
      if (!existing) {
        this._resultManifests = [manifest, ...(this._resultManifests || [])];
      }
      if (this._sceneStore) {
      this._sceneStore.setManifests(this._resultManifests);
      if (this._frameController) {
        this._frameController.setFrames(this._resultManifests.flatMap(item => item.frames || []));
      }
    }
    this._activeResultManifest = manifest;
    if (this._layerManager) this._layerManager.syncFromManifest(manifest);
    this._layerVisibility = {};
      (manifest.layers || []).forEach(layer => {
        this._layerVisibility[layer.id] = layer.visible !== false;
      });
      this._activeObjectInfo = {
        module: manifest.module,
        result: manifest.label,
        output_dir: manifest.output_dir,
        frame: this.defaultFrameForManifest(manifest)
      };
      this.refreshResultTree();
    } catch (e) {
      console.warn('Failed to load result manifest for output directory:', e);
    }
  },

  async activateResult(index, options = {}) {
    const manifest = (this._resultManifests || [])[index];
    if (!manifest) return;
    this._activeResultManifest = manifest;
    if (this._sceneStore) {
      this._sceneStore.addManifest(manifest);
    }
    if (this._layerManager) this._layerManager.syncFromManifest(manifest);
    this._activeLayerId = '';
    this._layerVisibility = {};
    (manifest.layers || []).forEach(layer => {
      this._layerVisibility[layer.id] = layer.visible !== false;
    });
    this._activeObjectInfo = {
      module: manifest.module,
      result: manifest.label,
      output_dir: manifest.output_dir,
      frame: this.defaultFrameForManifest(manifest)
    };
    if (manifest.output_dir) {
      window.setValue('viz_out_dir', manifest.output_dir);
      window.AppState.params.active_viz_dir = manifest.output_dir;
      window.AppState.params.viz_dir = manifest.output_dir;
    }
    const frame = this.defaultFrameForManifest(manifest);
    if (frame !== '' && frame !== undefined && frame !== null) {
      window.AppState.params.viz_frame_timestep = String(frame);
      const sel = document.getElementById('viz_frame_select');
      if (sel && !Array.from(sel.options).some(opt => opt.value === String(frame))) {
        sel.options.add(new Option(`Timestep ${frame}`, String(frame)));
      }
      window.setValue('viz_frame_select', String(frame));
      this.updateTimelineFromSelect();
    }
    this.setSchemeForManifest(manifest);
    this.refreshResultTree();
    window.AppState.saveConfig();
    if (options.loadFrame !== false && manifest.output_dir && frame !== '') {
      const loadBtn = document.getElementById('btn_viz_load');
      if (loadBtn) loadBtn.click();
    }
  },

  async focusLayer(layerId, resultIndex = null) {
    if (Number.isFinite(Number(resultIndex))) {
      const manifest = this._resultManifests[Number(resultIndex)];
      if (manifest && (!this._activeResultManifest || manifest.result_id !== this._activeResultManifest.result_id)) {
        this._activeResultManifest = manifest;
      }
    }
    const manifest = this._activeResultManifest;
    const layer = this.layerById(layerId, manifest);
    if (!layer) return;
    this._activeLayerId = layerId;
    (manifest.layers || []).forEach(item => {
      this._layerVisibility[item.id] = item.id === layerId || item.id === `${manifest.module}.atoms`;
    });
    const phase = this.phaseForLayer(layer, manifest);
    this._activeObjectInfo = {
      module: manifest.module,
      layer: layer.name || layer.id,
      count: layer.count,
      type: layer.object_type,
      phase: phase,
      source: layer.source
    };
    if (this._sceneStore) {
      this._sceneStore.selectObject({
        id: layer.id,
        type: layer.object_type || 'Layer',
        name: layer.name || layer.id,
        sourceModule: manifest.module,
        atomIds: [],
        color: layer.color,
        opacity: layer.opacity,
        statistics: { count: layer.count }
      });
    }
    this.setSchemeForManifest(manifest);
    this.refreshResultTree();
    if (String(layer.object_type || '') === 'cage_set') {
      await this.ensureCagesForManifest(manifest);
      if (phase && phase.startsWith('TAVS_')) {
        this.selectCagesByType(phase.replace('TAVS_', ''));
        return;
      }
    }
    const targetOut = manifest.output_dir || '';
    const targetFrame = this.defaultFrameForManifest(manifest);
    const frameMismatch = !this._currentFrame
      || (targetOut && this._currentFrame.out_dir !== targetOut)
      || (targetFrame !== '' && String(this._currentFrame.timestep) !== String(targetFrame));
    if (frameMismatch) {
      if (targetOut) window.setValue('viz_out_dir', targetOut);
      if (targetFrame !== '' && targetFrame !== undefined && targetFrame !== null) {
        const sel = document.getElementById('viz_frame_select');
        if (sel && !Array.from(sel.options).some(opt => opt.value === String(targetFrame))) {
          sel.options.add(new Option(`Timestep ${targetFrame}`, String(targetFrame)));
        }
        window.setValue('viz_frame_select', String(targetFrame));
      }
      const loadBtn = document.getElementById('btn_viz_load');
      if (loadBtn) loadBtn.click();
      return;
    }
    this.applyManifestLayerVisibility();
  },

  cageJsonPathFromManifest(manifest) {
    if (!manifest) return '';
    const files = manifest.files || {};
    const item = files.cages_json || files.tavs_cages_json || null;
    if (item && item.path) return item.path;
    const out = manifest.output_dir || '';
    return out ? window.pathJoin(out, 'tavs_cages.json') : '';
  },

  async ensureCagesForManifest(manifest) {
    if (!manifest || manifest.module !== 'tavs') return false;
    if (Array.isArray(this._cages) && this._cages.length) return true;
    const path = this.cageJsonPathFromManifest(manifest);
    if (!path) return false;
    await this.loadCagesJson(path);
    return Array.isArray(this._cages) && this._cages.length > 0;
  },

  applyManifestLayerVisibility() {
    if (!this._activeResultManifest || !this._currentFrame || !this._selection) return;
    this.setSchemeForManifest(this._activeResultManifest);
    const layers = this._activeResultManifest.layers || [];
    const phases = [];
    let allAtomsVisible = false;
    layers.forEach(layer => {
      if (this._layerVisibility[layer.id] === false) return;
      if (String(layer.object_type || '') === 'atom_set' && String(layer.id || '').endsWith('.atoms')) {
        allAtomsVisible = true;
        return;
      }
      const phase = this.phaseForLayer(layer, this._activeResultManifest);
      if (phase) phases.push(phase);
    });

    const visiblePhases = new Set(phases);
    const checkboxes = this.visibleStructureCheckboxes();
    if (allAtomsVisible && !visiblePhases.size) {
      this.setVisibleStructureChecks(true);
    } else {
      checkboxes.forEach(cb => {
        cb.checked = visiblePhases.has(cb.value);
      });
    }
    this._selectedCageIndex = null;
    this.refreshCageButtonState();
    this.applyActiveFilters();
  },

  refreshStructureFilters(phaseCounts) {
    this._lastPhaseCounts = phaseCounts || null;
    const structContainer = document.getElementById('viz_struct_filters');
    if (structContainer) {
      const scheme = window.valueOf('viz_color_scheme') || 'struct';
      const filterScheme = scheme === 'interface' || scheme === 'structure_interface' ? scheme : 'struct';
      structContainer.innerHTML = this.renderStructureFilters(phaseCounts, filterScheme);
    }
    const cageContainer = document.getElementById('viz_cage_phase_filters');
    if (cageContainer) {
      const scheme = window.valueOf('viz_color_scheme') || 'struct';
      cageContainer.innerHTML = this.renderStructureFilters(phaseCounts, 'cluster');
    }
    document.querySelectorAll('.cb-struct').forEach(cb => {
      cb.onchange = () => {
        this._selectedCageIndex = null;
        this.refreshCageButtonState();
        this.applyActiveFilters();
      };
    });
    this.updateStructureMode();
  },

  updateStructureMode() {
    const scheme = window.valueOf('viz_color_scheme') || 'struct';
    const summary = document.getElementById('viz_filter_summary');
    if (summary) {
      if (scheme === 'structure_interface') summary.innerText = '界面类别';
      else if (scheme === 'interface') summary.innerText = '固液类别';
      else if (scheme === 'cluster') summary.innerText = 'Cage 分类';
      else summary.innerText = '结构类型';
    }
    const cageContainer = document.getElementById('viz_cage_phase_filters');
    if (cageContainer) {
      cageContainer.innerHTML = this.renderStructureFilters(this._lastPhaseCounts, 'cluster');
      cageContainer.querySelectorAll('.cb-struct').forEach(cb => {
        cb.onchange = () => {
          this._selectedCageIndex = null;
          this.refreshCageButtonState();
          this.applyActiveFilters();
        };
      });
    }
    document.querySelectorAll('.viz-structure-mode').forEach(el => {
      const mode = el.dataset.vizScheme;
      const show = scheme === 'cluster' ? mode === 'cluster' : mode === 'struct';
      el.hidden = !show;
    });
    const activeMode = document.querySelector('.viz-structure-mode:not([hidden])');
    if (activeMode) {
      this._activeStructureTypes = Array.from(activeMode.querySelectorAll('.cb-struct')).map(cb => cb.value);
      this._allStructureTypes = this._activeStructureTypes.slice();
    }
  },

  visibleStructureCheckboxes() {
    return Array.from(document.querySelectorAll('.cb-struct'))
      .filter(cb => !cb.closest('.viz-structure-mode[hidden]'));
  },

  setVisibleStructureChecks(checked) {
    const scheme = window.valueOf('viz_color_scheme') || 'struct';
    this.visibleStructureCheckboxes().forEach(cb => {
      if (checked && cb.value === 'Matrix' && scheme === 'cluster') {
        cb.checked = false;
      } else {
        cb.checked = checked;
      }
    });
  },

  getCageTypeCounts() {
    const counts = {};
    (this._cages || []).forEach(cage => {
      counts[cage.type] = (counts[cage.type] || 0) + 1;
    });
    return counts;
  },

  syncFramePhasesFromCages() {
    if (!this._currentFrame || !Array.isArray(this._currentFrame.atoms) || !Array.isArray(this._cages)) return;
    const phaseByAtom = {};
    const clusterByAtom = {};
    this._cages.forEach(cage => {
      const type = String(cage.type || '').trim();
      if (!type || !Array.isArray(cage.atom_ids)) return;
      const phase = `TAVS_${type}`;
      cage.atom_ids.forEach(atomId => {
        const id = Number(atomId);
        if (!Number.isFinite(id)) return;
        phaseByAtom[id] = phase;
        clusterByAtom[id] = Number(cage.id || cage.cage_id || 0);
      });
    });
    this._tavsPhaseOverrides = phaseByAtom;
    this._currentFrame.atoms.forEach(atom => {
      const id = Number(atom.id);
      const phase = phaseByAtom[id] || 'Matrix';
      atom.phase = phase;
      atom.type = phase;
      atom.cluster = phaseByAtom[id] ? (clusterByAtom[id] || atom.cluster || 0) : 0;
    });
    const phaseCounts = {};
    this._currentFrame.atoms.forEach(atom => {
      phaseCounts[atom.phase] = (phaseCounts[atom.phase] || 0) + 1;
    });
    this._lastPhaseCounts = phaseCounts;
  },

  refreshCageButtonState() {
    document.querySelectorAll('.viz-cage-item').forEach(button => {
      const onclick = button.getAttribute('onclick') || '';
      const match = onclick.match(/highlightCage\((\d+)\)/);
      const index = match ? Number(match[1]) : NaN;
      button.classList.toggle('active', Number.isFinite(index) && index === this._selectedCageIndex);
    });
  },

  countOtherAtoms(counts = null) {
    const source = counts || this._lastPhaseCounts || {};
    return Object.entries(source).reduce((total, [phase, value]) => {
      return phase.startsWith('TAVS_') ? total : total + Number(value || 0);
    }, 0);
  },

  cageFilterColorForType(type) {
    const phase = type === 'Matrix' ? 'Matrix' : `TAVS_${type}`;
    const def = this._cageFilterDefs.find(item => item.phase === phase);
    return def ? def.color : window.VisualTheme.colors.layerFallback;
  },

  syncStructureChecksForCageType(type) {
    const wanted = `TAVS_${type}`;
    this.visibleStructureCheckboxes().forEach(cb => {
      cb.checked = cb.value === wanted;
    });
  },

  visibleCageTypesFromLayers() {
    const manifest = this._activeResultManifest;
    if (!manifest || manifest.module !== 'tavs') return null;
    const types = new Set();
    (manifest.layers || []).forEach(layer => {
      if (this._layerVisibility[layer.id] === false) return;
      if (String(layer.object_type || '') !== 'cage_set') return;
      const phase = this.phaseForLayer(layer, manifest);
      if (phase && phase.startsWith('TAVS_')) {
        types.add(phase.replace('TAVS_', ''));
      }
    });
    return types.size ? types : null;
  },

  visibleCageTypesFromChecks() {
    const types = new Set();
    this.visibleStructureCheckboxes().forEach(cb => {
      if (!cb.checked) return;
      const value = String(cb.value || '');
      if (value.startsWith('TAVS_')) {
        types.add(value.replace('TAVS_', ''));
      }
    });
    return types.size ? types : null;
  },

  syncStructureChecksForClusterIds(ids) {
    if (!this._currentFrame) return;
    const selectedIds = new Set((Array.isArray(ids) ? ids : [ids]).map(String));
    const phases = new Set();
    this._currentFrame.atoms.forEach(atom => {
      if (selectedIds.has(String(atom.cluster))) phases.add(atom.type);
    });
    this.visibleStructureCheckboxes().forEach(cb => {
      cb.checked = phases.has(cb.value);
    });
  },

  bindEvents() {
    const api = window.AppState.getApi();

    const scanResultsBtn = document.getElementById('btn_viz_results_scan');
    if (scanResultsBtn) scanResultsBtn.onclick = () => this.scanResultManifests();

    document.getElementById('btn_viz_browse').onclick = async () => {
      const input = await window.InputFilePicker.choose({
        role: 'result_dir',
        inputId: 'viz_out_dir',
        dialog: 'select_output_dir',
        options: { expectedRole: 'result_dir', maxFrames: 5000 }
      });
      if (input && input.status !== 'invalid') {
        document.getElementById('btn_viz_scan').click();
      }
    };
    
    document.getElementById('btn_viz_scan').onclick = async () => {
      const out = window.valueOf('viz_out_dir');
      if (!out) return;
      await window.InputManager.register('result_dir', out, {
        expectedRole: 'result_dir',
        maxFrames: 5000
      });
      
      const res = await api.scan_viz_frames(out);
      const sel = document.getElementById('viz_frame_select');
      const previousValue = sel.value || window.AppState.params.viz_frame_timestep || (this._currentFrame ? String(this._currentFrame.timestep) : '');
      sel.innerHTML = '';
      if (res.success && res.frames.length > 0) {
        res.frames.forEach(f => {
          sel.options.add(new Option(`Timestep ${f}`, f));
        });
        if (previousValue && Array.from(sel.options).some(opt => opt.value === previousValue)) {
          sel.value = previousValue;
        }
        window.AppState.params.viz_frame_timestep = sel.value;
        this.updateTimelineFromSelect();
        window.AppState.saveConfig();
        window.AppState.statusBar(`找到 ${res.frames.length} 个数据帧`);
      } else {
        sel.options.add(new Option('(无可用数据帧)', ''));
        this.updateTimelineFromSelect();
        window.AppState.statusBar('未找到可用数据帧', 'warn');
      }
    };

    document.getElementById('btn_viz_load').onclick = async () => {
      const out = window.valueOf('viz_out_dir');
      const ts = window.valueOf('viz_frame_select');
      if (!out || !ts) return;
      window.AppState.params.active_viz_dir = out;
      window.AppState.params.viz_dir = out;
      window.AppState.params.out_dir = out;
      window.AppState.params.viz_frame_timestep = ts;
      window.AppState.saveConfig();
      
      this.setStatus('加载中...');
      window.AppState.statusBar('正在加载数据帧...', 'running');
      
      try {
        const res = await api.load_viz_frame(out, ts, window.valueOf('viz_color_scheme') || '');
        if (res.success) {
          // Reconstruct atom array
          const atoms = [];
          for (let i=0; i<res.natoms; i++) {
            atoms.push({
              id: res.ids[i],
              type: res.phases[i],
              phase: res.phases[i],
              elementType: res.types ? res.types[i] : 1,
              cluster: res.clusters[i],
              q6: res.q6s[i],
              x: res.xs ? res.xs[i] : 0,
              y: res.ys ? res.ys[i] : 0,
              z: res.zs ? res.zs[i] : 0,
              // Coordinates will be generated in backend for 3Dmol, we just need metadata here
            });
          }
          this._currentFrame = {
            timestep: ts,
            natoms: res.natoms,
            box: res.box,
            atoms: atoms,
            out_dir: out,
            isTavs: Boolean(res.is_tavs),
            isInterface: Boolean(res.is_interface),
            isStructureInterface: Boolean(res.is_structure_interface),
            cageCount: res.cage_count || 0
          };
          if (this._sceneStore) {
            this._sceneStore.setFrame(0, ts);
          }
          this._selection = new window.SelectionState(atoms);
          this._selection.selectAll();
          this._renderFilterCriteria = null;
          this._tavsPhaseOverrides = null;
          this._fitViewOnNextRender = true;
          this._sliceActive = false;
          this._activeSliceLabel = '';
          window.setValue('viz_slice_min', '');
          window.setValue('viz_slice_max', '');

          if (res.is_structure_interface) {
            window.setValue('viz_color_scheme', 'structure_interface');
            window.AppState.params.viz_color_scheme = 'structure_interface';
          } else if (res.is_interface) {
            window.setValue('viz_color_scheme', 'interface');
            window.AppState.params.viz_color_scheme = 'interface';
          } else if (res.is_tavs) {
            window.setValue('viz_color_scheme', 'cluster');
            window.AppState.params.viz_color_scheme = 'cluster';
          }
          
          this.updateSelectionUI();
          this.refreshStructureFilters(res.phase_counts || null);
          if (api.load_scene_snapshot) {
            try {
              const snapshot = await api.load_scene_snapshot(out, ts, window.valueOf('viz_color_scheme') || '');
              if (snapshot && snapshot.success && this._sceneStore) {
                if (snapshot.manifest && snapshot.manifest.result_id) {
                  this._sceneStore.setManifests([snapshot.manifest, ...(this._resultManifests || []).filter(item => item.result_id !== snapshot.manifest.result_id)]);
                }
                this._sceneStore.setFrame(snapshot.frameIndex || 0, snapshot.timestep);
              }
            } catch (sceneError) {
              console.warn('Failed to load scene snapshot:', sceneError);
            }
          }
          await this.loadResultManifestForOutput(out);
          this.updateCoordinateRangeUI();
          if (res.is_structure_interface) {
            window.setValue('viz_color_scheme', 'structure_interface');
            window.AppState.params.viz_color_scheme = 'structure_interface';
            window.AppState.params.active_cages_json = '';
            window.setValue('viz_cages_json', '');
            this.updateStructureMode();
            this.applyInterfaceDefaultVisibility('structure_interface');
            this.setStatus(`Timestep ${ts} | ${res.natoms} 原子 | 结构界面标定`);
          } else if (res.is_interface) {
            window.setValue('viz_color_scheme', 'interface');
            window.AppState.params.viz_color_scheme = 'interface';
            window.AppState.params.active_cages_json = '';
            window.setValue('viz_cages_json', '');
            this.updateStructureMode();
            this.applyInterfaceDefaultVisibility('interface');
            this.setStatus(`Timestep ${ts} | ${res.natoms} 原子 | 固液界面分类`);
          } else if (res.is_tavs) {
            window.setValue('viz_color_scheme', 'cluster');
            window.AppState.params.viz_color_scheme = 'cluster';
            if (Array.isArray(this._cages) && this._cages.length) {
              this.syncFramePhasesFromCages();
              this.refreshStructureFilters(this._lastPhaseCounts || res.phase_counts || null);
            }
            this.updateStructureMode();
            this.setVisibleStructureChecks(true);
            this.setStatus(`Timestep ${ts} | ${res.natoms} 原子 | ${res.cage_count || 0} Cage`);
            
            // Auto detect cages JSON if we switched to a new frame
            if (this._lastLoadedTs !== ts || this._lastLoadedOut !== out) {
              try {
                const guessedJson = await api.find_tavs_json(out, String(ts));
                if (guessedJson) {
                  window.AppState.params.active_cages_json = guessedJson;
                  window.setValue('viz_cages_json', guessedJson);
                } else {
                  window.AppState.params.active_cages_json = '';
                  window.setValue('viz_cages_json', '');
                }
              } catch (e) {
                console.error("Failed to auto-find TAVS JSON via backend API:", e);
              }
            }
          } else {
            if (this._lastLoadedTs !== ts || this._lastLoadedOut !== out) {
              window.AppState.params.active_cages_json = '';
              window.setValue('viz_cages_json', '');
            }
            this.setStatus(`Timestep ${ts} | ${res.natoms} 原子`);
          }
          this._lastLoadedTs = ts;
          this._lastLoadedOut = out;
          this.updateTimelineFromSelect();
          
          window.AppState.statusBar(`加载完成: ${res.natoms} 原子`, 'idle');
          // Generate initial 3D rendering
          if (this._activeLayerId) {
            this.applyManifestLayerVisibility();
          } else {
            this.render3D(out, ts);
          }

          // Check for active cages JSON
          if (window.AppState.params.active_cages_json) {
            await this.loadCagesJson(window.AppState.params.active_cages_json);
          }
          this.applyAutoSelectionHints();

        } else {
          this.setStatus('加载失败');
        }
      } catch (e) {
        this.setStatus('错误: ' + e);
      }
    };

    document.getElementById('btn_viz_cages_browse').onclick = async () => {
      await window.InputFilePicker.choose({
        role: 'tavs_cages_json',
        inputId: 'viz_cages_json',
        dialog: 'select_file',
        options: { expectedRole: 'tavs_cages_json' }
      });
    };

    document.getElementById('btn_viz_cages_load').onclick = async () => {
      const path = window.valueOf('viz_cages_json');
      if (!path) return;
      await window.InputManager.register('tavs_cages_json', path, {
        expectedRole: 'tavs_cages_json'
      });
      window.AppState.saveConfig();
      await this.loadCagesJson(path);
    };

    const showAllCagesBtn = document.getElementById('btn_show_all_cages');
    if (showAllCagesBtn) showAllCagesBtn.onclick = () => this.showAllCages();
    const showMatrixBtn = document.getElementById('btn_show_matrix');
    if (showMatrixBtn) showMatrixBtn.onclick = () => this.showMatrix();

    // Selection Controls
    document.getElementById('btn_sel_all').onclick = () => {
      this._selectedCageIndex = null;
      this._renderFilterCriteria = null;
      this.setVisibleStructureChecks(true);
      if(this._selection) this._selection.selectAll();
      this.updateSelectionUI();
      this.renderCurrent();
    };
    document.getElementById('btn_sel_clear').onclick = () => {
      this._selectedCageIndex = null;
      this._renderFilterCriteria = null;
      this.setVisibleStructureChecks(false);
      if(this._selection) this._selection.clear();
      this.updateSelectionUI();
      this.renderCurrent();
    };
    
    document.querySelectorAll('.cb-struct').forEach(cb => {
      cb.onchange = () => {
        this._selectedCageIndex = null;
        this.refreshCageButtonState();
        this.applyActiveFilters();
      };
    });

    /*
     * Structure checkboxes are immediate filters. Keep this legacy button hook
     * absent from the UI so older cached pages do not break if they still have it.
     */
    const structButton = document.getElementById('btn_sel_struct');
    if (structButton) structButton.onclick = () => this.applyActiveFilters();

    document.getElementById('btn_apply_slice').onclick = () => this.applySliceSelection();
    document.getElementById('btn_clear_slice').onclick = () => {
      window.setValue('viz_slice_min', '');
      window.setValue('viz_slice_max', '');
      this._sliceActive = false;
      this._activeSliceLabel = '';
      this.applyActiveFilters();
      this.updateCoordinateRangeUI();
    };
    document.getElementById('viz_slice_axis').onchange = () => {
      window.setValue('viz_slice_min', '');
      window.setValue('viz_slice_max', '');
      this.updateCoordinateRangeUI(); // Reset slider bounds for new axis
      this.applySliceSelection();
    };
    
    // Sync text inputs to apply slice
    document.getElementById('viz_slice_min').onchange = () => {
      this.syncSlidersFromInputs();
      this.applySliceSelection();
    };
    document.getElementById('viz_slice_max').onchange = () => {
      this.syncSlidersFromInputs();
      this.applySliceSelection();
    };

    // Sync sliders to inputs (on drag) and apply (on release)
    const updateSliderFill = () => {
      const sMin = document.getElementById('viz_slice_slider_min');
      const sMax = document.getElementById('viz_slice_slider_max');
      const fill = document.getElementById('viz_slice_fill');
      const hMin = document.getElementById('viz_slice_handle_min');
      const hMax = document.getElementById('viz_slice_handle_max');
      if(sMin && sMax && fill) {
        let minVal = parseFloat(sMin.value);
        let maxVal = parseFloat(sMax.value);
        if(minVal > maxVal) { let t = minVal; minVal = maxVal; maxVal = t; }
        const range = parseFloat(sMin.max) - parseFloat(sMin.min);
        if(range > 0) {
          const left = ((minVal - parseFloat(sMin.min)) / range) * 100;
          const width = ((maxVal - minVal) / range) * 100;
          fill.style.left = left + '%';
          fill.style.width = width + '%';
          if (hMin) hMin.style.left = left + '%';
          if (hMax) hMax.style.left = (left + width) + '%';
        }
      }
    };

    const sliderValueFromPointer = (event) => {
      const slider = document.getElementById('viz_slice_slider');
      const sMin = document.getElementById('viz_slice_slider_min');
      if (!slider || !sMin) return null;
      const rect = slider.getBoundingClientRect();
      if (!rect.width) return null;
      const min = parseFloat(sMin.min);
      const max = parseFloat(sMin.max);
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      return min + (max - min) * ratio;
    };

    const commitSliderValue = (which, rawValue, shouldRender = false) => {
      const sMin = document.getElementById('viz_slice_slider_min');
      const sMax = document.getElementById('viz_slice_slider_max');
      if (!sMin || !sMax) return;
      const minBound = parseFloat(sMin.min);
      const maxBound = parseFloat(sMin.max);
      let value = Math.min(maxBound, Math.max(minBound, rawValue));
      const otherMin = parseFloat(sMin.value);
      const otherMax = parseFloat(sMax.value);
      if (which === 'min') {
        value = Math.min(value, otherMax);
        sMin.value = value.toFixed(3);
      } else {
        value = Math.max(value, otherMin);
        sMax.value = value.toFixed(3);
      }
      window.setValue('viz_slice_min', sMin.value);
      window.setValue('viz_slice_max', sMax.value);
      updateSliderFill();
      if (shouldRender) this.applySliceSelection();
    };

    const bindSliderHandle = (id, which) => {
      const handle = document.getElementById(id);
      if (!handle) return;
      handle.onpointerdown = (event) => {
        event.preventDefault();
        handle.setPointerCapture?.(event.pointerId);
        const onMove = (moveEvent) => {
          const value = sliderValueFromPointer(moveEvent);
          if (value !== null) commitSliderValue(which, value, false);
        };
        const onUp = (upEvent) => {
          const value = sliderValueFromPointer(upEvent);
          if (value !== null) commitSliderValue(which, value, true);
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          handle.releasePointerCapture?.(event.pointerId);
        };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        const value = sliderValueFromPointer(event);
        if (value !== null) commitSliderValue(which, value, false);
      };
    };

    bindSliderHandle('viz_slice_handle_min', 'min');
    bindSliderHandle('viz_slice_handle_max', 'max');

    const slider = document.getElementById('viz_slice_slider');
    if (slider) {
      slider.onclick = (event) => {
        if (event.target && event.target.classList.contains('dual-slider-handle')) return;
        const value = sliderValueFromPointer(event);
        if (value === null) return;
        const sMin = document.getElementById('viz_slice_slider_min');
        const sMax = document.getElementById('viz_slice_slider_max');
        const minVal = parseFloat(sMin.value);
        const maxVal = parseFloat(sMax.value);
        const closer = Math.abs(value - minVal) <= Math.abs(value - maxVal) ? 'min' : 'max';
        commitSliderValue(closer, value, true);
      };
    }
    
    // Mount fill updater to instance
    this.updateSliderFill = updateSliderFill;

    const clusterButton = document.getElementById('btn_sel_cluster');
    if (clusterButton) {
      clusterButton.onclick = () => {
        if (!this._selection) return;
        this._renderFilterCriteria = null;
        const idStr = window.valueOf('viz_cluster_id');
        const ids = idStr.split(',').map(s => s.trim()).filter(s => s);
        this._selection.clear().selectByCluster(ids);
        this.syncStructureChecksForClusterIds(ids);
        this.updateSelectionUI();
        this.renderCurrent();
      };
    }

    document.getElementById('btn_viz_apply').onclick = () => {
      this.renderCurrent();
    };

    document.getElementById('viz_color_scheme').onchange = () => {
      window.AppState.params.viz_color_scheme = window.valueOf('viz_color_scheme');
      window.AppState.saveConfig();
      this.updateStructureMode();
      this.renderCurrent();
    };
    const displayMode = document.getElementById('viz_display_mode');
    if (displayMode) {
      displayMode.onchange = () => {
        this.setDisplayMode(displayMode.value);
      };
      if (this._sceneStore) this._sceneStore.displayMode = displayMode.value || 'context';
    }
    document.getElementById('viz_radius').onchange = () => this.renderCurrent();
    document.getElementById('viz_element_map').onchange = () => this.renderCurrent();
    const showBox = document.getElementById('viz_show_box');
    if (showBox) {
      showBox.onchange = () => {
        window.AppState.params.viz_show_box = showBox.checked;
        window.AppState.saveConfig();
        this.renderCurrent();
      };
    }
    const renderLimit = document.getElementById('viz_render_limit');
    if (renderLimit) {
      renderLimit.onchange = () => {
        window.AppState.params.viz_render_limit = parseInt(renderLimit.value || '40000', 10);
        window.AppState.saveConfig();
        this.renderCurrent();
      };
    }

    const prevFrame = document.getElementById('btn_viz_prev_frame');
    if (prevFrame) {
      prevFrame.onclick = () => this.goRelativeFrame(-1);
    }
    const nextFrame = document.getElementById('btn_viz_next_frame');
    if (nextFrame) {
      nextFrame.onclick = () => this.goRelativeFrame(1);
    }
    const playFrame = document.getElementById('btn_viz_play');
    if (playFrame) {
      playFrame.onclick = () => this.toggleFramePlayback();
    }
    const speed = document.getElementById('viz_playback_speed');
    if (speed) {
      speed.onchange = () => {
        window.AppState.params.viz_playback_speed = Number(speed.value || 1);
        window.AppState.saveConfig();
        if (this._framePlaybackTimer) {
          this.toggleFramePlayback();
          this.toggleFramePlayback();
        }
      };
    }
    const timeline = document.getElementById('viz_timeline_slider');
    if (timeline) {
      timeline.oninput = () => this.previewTimelineIndex(Number(timeline.value || 0));
      timeline.onchange = () => this.loadTimelineIndex(Number(timeline.value || 0));
    }
    const resetView = document.getElementById('btn_viz_reset_view');
    if (resetView) resetView.onclick = () => this.resetView();
    document.querySelectorAll('[data-view-preset]').forEach(button => {
      button.onclick = () => this.applyViewPreset(button.dataset.viewPreset || '');
    });
    document.querySelectorAll('[data-display-mode]').forEach(button => {
      button.onclick = () => this.setDisplayMode(button.dataset.displayMode || 'context');
    });
    const toolbarSlice = document.getElementById('btn_viz_toolbar_slice');
    if (toolbarSlice) toolbarSlice.onclick = () => this.toggleSlicePanel();
    const focusSelected = document.getElementById('btn_viz_focus_selected');
    if (focusSelected) focusSelected.onclick = () => this.focusSelected();
    const exportShot = document.getElementById('btn_viz_export_screenshot');
    if (exportShot) exportShot.onclick = () => this.exportScreenshot();

    // Try auto-scan if out_dir is populated
    if (window.valueOf('viz_out_dir')) {
      document.getElementById('btn_viz_scan').click();
    }
    this.updateStructureMode();
    this.updateTimelineFromSelect();
  },

  applyAutoSelectionHints() {
    const p = window.AppState.params || {};
    const layerId = p._auto_select_layer_id || '';
    const cageType = p._auto_select_cage_type || '';
    const cageId = p._auto_select_cage_id || '';

    if (layerId) {
      const targetManifest = (this._resultManifests || []).find(manifest =>
        (manifest.layers || []).some(layer => layer.id === layerId)
      );
      if (targetManifest && (!this._activeResultManifest || this._activeResultManifest.result_id !== targetManifest.result_id)) {
        this._activeResultManifest = targetManifest;
        this._layerVisibility = {};
        (targetManifest.layers || []).forEach(layer => {
          this._layerVisibility[layer.id] = layer.visible !== false;
        });
      }
    }

    if (layerId && this._activeResultManifest) {
      this._activeLayerId = layerId;
      if (p._auto_isolate_layer) {
        (this._activeResultManifest.layers || []).forEach(layer => {
          this._layerVisibility[layer.id] = layer.id === layerId || String(layer.id || '').endsWith('.atoms');
        });
        if (this._layerManager) this._layerManager.isolate(layerId);
      } else if (p._auto_focus_layer) {
        (this._activeResultManifest.layers || []).forEach(layer => {
          this._layerVisibility[layer.id] = layer.visible !== false;
        });
      }
      const layer = this.layerById(layerId, this._activeResultManifest);
      if (layer && this._sceneStore) {
        this._sceneStore.selectObject({
          id: layer.id,
          type: layer.object_type || 'Layer',
          name: layer.name || layer.id,
          sourceModule: this._activeResultManifest.module,
          color: layer.color,
          opacity: layer.opacity,
          statistics: { count: layer.count }
        });
        this._activeObjectInfo = {
          layer: layer.name || layer.id,
          count: layer.count,
          type: layer.object_type,
          source: layer.source
        };
      }
      this.setSchemeForManifest(this._activeResultManifest);
      this.refreshResultTree();
      this.applyManifestLayerVisibility();
    }

    if (cageType && Array.isArray(this._cages) && this._cages.length) {
      this.selectCagesByType(cageType);
    }
    if (cageId && Array.isArray(this._cages) && this._cages.length) {
      const index = this._cages.findIndex(cage => String(cage.id ?? cage.cage_id) === String(cageId));
      if (index >= 0) this.highlightCage(index);
    }

    p._auto_select_layer_id = '';
    p._auto_select_cage_type = '';
    p._auto_select_cage_id = '';
    p._auto_focus_layer = false;
    p._auto_isolate_layer = false;
    window.AppState.saveConfig();
  },

  goRelativeFrame(delta) {
    const sel = document.getElementById('viz_frame_select');
    if (!sel || !sel.options.length) return;
    const currentIndex = Math.max(0, sel.selectedIndex);
    const nextIndex = Math.max(0, Math.min(sel.options.length - 1, currentIndex + delta));
    this.loadTimelineIndex(nextIndex);
  },

  toggleFramePlayback() {
    const btn = document.getElementById('btn_viz_play');
    if (!this._framePlaybackTimer) {
      if (btn) btn.innerText = '暂停';
      const speed = Number(window.valueOf('viz_playback_speed') || window.AppState.params.viz_playback_speed || 1);
      const interval = Math.max(120, Math.round(900 / Math.max(0.25, speed)));
      this._framePlaybackTimer = window.setInterval(() => {
        const sel = document.getElementById('viz_frame_select');
        if (!sel || sel.selectedIndex >= sel.options.length - 1) {
          this.toggleFramePlayback();
          return;
        }
        this.goRelativeFrame(1);
      }, interval);
    } else {
      window.clearInterval(this._framePlaybackTimer);
      this._framePlaybackTimer = null;
      if (btn) btn.innerText = '播放';
    }
  },

  stopFramePlayback() {
    if (this._framePlaybackTimer) {
      window.clearInterval(this._framePlaybackTimer);
      this._framePlaybackTimer = null;
    }
    const btn = document.getElementById('btn_viz_play');
    if (btn) btn.innerText = '播放';
  },

  previewTimelineIndex(index) {
    const sel = document.getElementById('viz_frame_select');
    if (!sel || !sel.options.length) return;
    const safeIndex = Math.max(0, Math.min(sel.options.length - 1, Number(index) || 0));
    const value = sel.options[safeIndex]?.value || '';
    const frameStatus = document.getElementById('viz_frame_status');
    const sceneStatus = document.getElementById('viz_scene_status');
    if (frameStatus) frameStatus.innerText = `Frame: ${safeIndex + 1} / ${sel.options.length}`;
    if (sceneStatus) sceneStatus.innerText = value || '-';
  },

  loadTimelineIndex(index) {
    const sel = document.getElementById('viz_frame_select');
    if (!sel || !sel.options.length) return;
    const safeIndex = Math.max(0, Math.min(sel.options.length - 1, Number(index) || 0));
    if (safeIndex >= sel.options.length - 1) this.stopFramePlayback();
    sel.selectedIndex = safeIndex;
    window.AppState.params.viz_frame_timestep = sel.value;
    this.updateTimelineFromSelect();
    const loadBtn = document.getElementById('btn_viz_load');
    if (loadBtn) loadBtn.click();
  },

  updateTimelineFromSelect() {
    const sel = document.getElementById('viz_frame_select');
    const slider = document.getElementById('viz_timeline_slider');
    if (!sel || !slider) return;
    const count = sel.options.length;
    const index = Math.max(0, sel.selectedIndex);
    slider.max = String(Math.max(0, count - 1));
    slider.value = String(index);
    const first = count ? sel.options[0].value : '-';
    const last = count ? sel.options[count - 1].value : '-';
    const start = document.getElementById('viz_timeline_start');
    const end = document.getElementById('viz_timeline_end');
    if (start) start.innerText = first || '-';
    if (end) end.innerText = last || '-';
    this.previewTimelineIndex(index);
  },

  setDisplayMode(mode) {
    window.AppState.params.viz_display_mode = mode;
    const select = document.getElementById('viz_display_mode');
    if (select) select.value = mode;
    if (this._sceneStore) this._sceneStore.displayMode = mode;
    document.querySelectorAll('[data-display-mode]').forEach(button => {
      button.classList.toggle('active', button.dataset.displayMode === mode);
    });
    window.AppState.saveConfig();
    this.renderCurrent();
  },

  resetView() {
    this._fitViewOnNextRender = true;
    if (this._viewer?.zoomTo) {
      this._viewer.zoomTo();
      this._viewer.render();
      this.captureView();
    } else {
      this.renderCurrent();
    }
  },

  applyViewPreset(preset) {
    if (!this._viewer) return;
    this._fitViewOnNextRender = true;
    if (this._viewer.zoomTo) this._viewer.zoomTo();
    const rotations = {
      xy: [],
      xz: [{ angle: 90, axis: 'x' }],
      yz: [{ angle: 90, axis: 'y' }],
      100: [],
      110: [{ angle: 45, axis: 'z' }],
      111: [{ angle: 45, axis: 'z' }, { angle: 35.264, axis: 'x' }]
    };
    (rotations[preset] || []).forEach(step => {
      if (this._viewer.rotate) this._viewer.rotate(step.angle, step.axis);
    });
    if (this._viewer.render) this._viewer.render();
    this.captureView();
    this.setStatus(`视角预设: ${preset}`);
    this._fitViewOnNextRender = false;
  },

  toggleSlicePanel() {
    const details = document.getElementById('viz_slice_details');
    if (details) details.open = !details.open;
    const button = document.getElementById('btn_viz_toolbar_slice');
    if (button) button.classList.toggle('active', Boolean(details && details.open));
  },

  focusSelected() {
    if (this._viewer?.zoomTo) {
      this._viewer.zoomTo();
      this._viewer.render();
      this.captureView();
    }
  },

  async exportScreenshot() {
    if (!this._viewer) return;
    let dataUrl = '';
    try {
      if (this._viewer.pngURI) {
        dataUrl = this._viewer.pngURI();
      }
    } catch (err) {
      console.warn('3Dmol screenshot API failed, falling back to canvas', err);
    }
    if (!dataUrl) {
      const canvas = document.querySelector('#glcontainer canvas');
      try {
        if (canvas?.toDataURL) dataUrl = canvas.toDataURL('image/png');
      } catch (err) {
        console.warn('Canvas screenshot fallback failed', err);
      }
    }
    if (!dataUrl) {
      this.setStatus('当前 3D 视图不支持截图导出');
      return;
    }
    const ts = this._currentFrame?.timestep || window.valueOf('viz_frame_select') || 'frame';
    const filename = `md_analysis_view_${ts}.png`;
    const api = window.AppState.getApi();
    const outDir = this._currentFrame?.out_dir || window.valueOf('viz_out_dir') || window.AppState.params.active_viz_dir || '';
    if (api?.save_image_export) {
      try {
        const saved = await api.save_image_export(dataUrl, outDir, filename);
        if (saved && saved.success) {
          this.setStatus(`截图已保存: ${saved.path}`);
          return;
        }
      } catch (err) {
        console.warn('Backend screenshot export failed, falling back to browser download', err);
      }
    }
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
    this.setStatus('截图已导出');
  },

  setStatus(msg) {
    const el = document.getElementById('viz_overlay');
    if (el) el.innerText = msg;
  },

  getRenderLimit() {
    const el = document.getElementById('viz_render_limit');
    const raw = el ? el.value : window.AppState.params.viz_render_limit;
    const limit = parseInt(raw || '40000', 10);
    return Number.isFinite(limit) && limit >= 0 ? limit : 40000;
  },

  is3DBoxVisible() {
    const el = document.getElementById('viz_show_box');
    if (el) return el.checked;
    return window.AppState.params.viz_show_box !== false;
  },

  getAtomBounds() {
    if (!this._currentFrame || !this._currentFrame.atoms.length) return null;
    const bounds = {
      x: { min: Infinity, max: -Infinity },
      y: { min: Infinity, max: -Infinity },
      z: { min: Infinity, max: -Infinity }
    };
    for (const atom of this._currentFrame.atoms) {
      for (const axis of ['x', 'y', 'z']) {
        const value = Number(atom[axis]);
        if (!Number.isFinite(value)) continue;
        if (value < bounds[axis].min) bounds[axis].min = value;
        if (value > bounds[axis].max) bounds[axis].max = value;
      }
    }
    for (const axis of ['x', 'y', 'z']) {
      if (!Number.isFinite(bounds[axis].min) || !Number.isFinite(bounds[axis].max)) return null;
    }
    return bounds;
  },

  get3DBoxBounds() {
    const atomBounds = this.getAtomBounds();
    const box = this._currentFrame && Array.isArray(this._currentFrame.box) ? this._currentFrame.box.map(Number) : [];
    if (box.length >= 6 && box.every(Number.isFinite)) {
      return {
        x: { min: Math.min(box[0], box[1]), max: Math.max(box[0], box[1]) },
        y: { min: Math.min(box[2], box[3]), max: Math.max(box[2], box[3]) },
        z: { min: Math.min(box[4], box[5]), max: Math.max(box[4], box[5]) }
      };
    }
    if (box.length >= 3 && box.slice(0, 3).every(v => Number.isFinite(v) && v > 0)) {
      const axes = ['x', 'y', 'z'];
      const bounds = {};
      axes.forEach((axis, idx) => {
        const length = box[idx];
        const atoms = atomBounds ? atomBounds[axis] : null;
        if (atoms && (atoms.min < -1e-6 || atoms.max > length + 1e-6) && atoms.max <= atoms.min + length + 1e-3) {
          bounds[axis] = { min: atoms.min, max: atoms.min + length };
        } else {
          bounds[axis] = { min: 0, max: length };
        }
      });
      return bounds;
    }
    return atomBounds;
  },

  draw3DBox() {
    if (!this._viewer || !this.is3DBoxVisible()) return false;
    const bounds = this.get3DBoxBounds();
    if (!bounds) return false;
    const { x, y, z } = bounds;
    const corners = [
      { x: x.min, y: y.min, z: z.min },
      { x: x.max, y: y.min, z: z.min },
      { x: x.max, y: y.max, z: z.min },
      { x: x.min, y: y.max, z: z.min },
      { x: x.min, y: y.min, z: z.max },
      { x: x.max, y: y.min, z: z.max },
      { x: x.max, y: y.max, z: z.max },
      { x: x.min, y: y.max, z: z.max }
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    edges.forEach(([from, to]) => {
      this._viewer.addLine({
        start: corners[from],
        end: corners[to],
        color: window.VisualTheme.colors.viewerBoxLine,
        linewidth: 2
      });
    });
    return true;
  },

  atomPositionMap() {
    const map = new Map();
    if (!this._currentFrame || !Array.isArray(this._currentFrame.atoms)) return map;
    this._currentFrame.atoms.forEach(atom => {
      const x = Number(atom.x);
      const y = Number(atom.y);
      const z = Number(atom.z);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        map.set(Number(atom.id), { x, y, z });
      }
    });
    return map;
  },

  cageCenter(cage, atomPositions) {
    if (Array.isArray(cage.center) && cage.center.length >= 3) {
      const center = {
        x: Number(cage.center[0]),
        y: Number(cage.center[1]),
        z: Number(cage.center[2])
      };
      if (Number.isFinite(center.x) && Number.isFinite(center.y) && Number.isFinite(center.z)) {
        return center;
      }
    }
    const ids = Array.isArray(cage.atom_ids) ? cage.atom_ids : [];
    const points = ids.map(id => atomPositions.get(Number(id))).filter(Boolean);
    if (!points.length) return null;
    const sum = points.reduce((acc, point) => ({
      x: acc.x + point.x,
      y: acc.y + point.y,
      z: acc.z + point.z
    }), { x: 0, y: 0, z: 0 });
    return {
      x: sum.x / points.length,
      y: sum.y / points.length,
      z: sum.z / points.length
    };
  },

  drawCageOverlays() {
    if (!this._viewer || !Array.isArray(this._cages) || !this._cages.length || !this._currentFrame) return 0;
    const scheme = window.valueOf('viz_color_scheme') || '';
    const shouldDraw = scheme === 'cluster' || (this._activeResultManifest && this._activeResultManifest.module === 'tavs');
    if (!shouldDraw) return 0;

    const activeTypes = this.visibleCageTypesFromLayers() || this.visibleCageTypesFromChecks();
    const atomPositions = this.atomPositionMap();
    const selectedIndex = Number.isFinite(this._selectedCageIndex) ? this._selectedCageIndex : null;
    let drawn = 0;

    this._cages.forEach((cage, index) => {
      const type = String(cage.type || '');
      if (selectedIndex !== null && index !== selectedIndex) return;
      if (selectedIndex === null && activeTypes && !activeTypes.has(type)) return;

      const center = this.cageCenter(cage, atomPositions);
      if (!center) return;
      const selected = index === selectedIndex;
      const color = this.cageFilterColorForType(type);
      const atomIds = Array.isArray(cage.atom_ids) ? cage.atom_ids : [];

      this._viewer.addSphere({
        center,
        radius: selected ? 1.25 : 0.62,
        color,
        alpha: selected ? 0.96 : 0.74
      });

      atomIds.slice(0, selected ? 96 : 36).forEach(atomId => {
        const point = atomPositions.get(Number(atomId));
        if (!point) return;
        this._viewer.addLine({
          start: center,
          end: point,
          color,
          linewidth: selected ? 3 : 1,
          alpha: selected ? 0.86 : 0.34
        });
      });
      drawn += 1;
    });
    return drawn;
  },

  captureView() {
    if (this._viewer && this._viewer.getView) {
      this._lastView = this._viewer.getView();
    }
    return this._lastView;
  },

  updateSelectionUI() {
    if (!this._selection) return;
    const c = this._selection.getCount();
    const t = this._selection.getTotalCount();
    document.getElementById('viz_sel_count').innerText = `${c} / ${t}`;
  },

  updateCoordinateRangeUI() {
    const el = document.getElementById('viz_xyz_range');
    if (!el) return;
    if (!this._currentFrame || !this._currentFrame.atoms.length) {
      el.innerText = '加载帧后显示 X/Y/Z 范围';
      return;
    }

    const axes = ['x', 'y', 'z'];
    const bounds = {
      x: { min: Infinity, max: -Infinity, count: 0 },
      y: { min: Infinity, max: -Infinity, count: 0 },
      z: { min: Infinity, max: -Infinity, count: 0 }
    };
    for (const atom of this._currentFrame.atoms) {
      for (const axis of axes) {
        const value = Number(atom[axis]);
        if (!Number.isFinite(value)) continue;
        const axisBounds = bounds[axis];
        if (value < axisBounds.min) axisBounds.min = value;
        if (value > axisBounds.max) axisBounds.max = value;
        axisBounds.count++;
      }
    }
    const parts = axes.map(axis => {
      const axisBounds = bounds[axis];
      if (!axisBounds.count) {
        bounds[axis] = { min: 0, max: 100, count: 0 };
        return `${axis.toUpperCase()}: --`;
      }
      return `${axis.toUpperCase()}: ${axisBounds.min.toFixed(3)} ~ ${axisBounds.max.toFixed(3)}`;
    });
    for (const axis of axes) {
      if (!bounds[axis].count) {
        bounds[axis] = { min: 0, max: 100, count: 0 };
      }
    }
    el.innerText = parts.join('  |  ');
    
    // Configure slider for current axis
    const axis = window.valueOf('viz_slice_axis') || 'x';
    const sMin = document.getElementById('viz_slice_slider_min');
    const sMax = document.getElementById('viz_slice_slider_max');
    if (sMin && sMax && bounds[axis]) {
      const { min, max } = bounds[axis];
      sMin.min = min; sMin.max = max;
      sMax.min = min; sMax.max = max;
      
      // Only set value if text inputs are empty (to not override user selection on re-render)
      if(!window.valueOf('viz_slice_min')) { sMin.value = min; window.setValue('viz_slice_min', min.toFixed(3)); }
      else { sMin.value = window.valueOf('viz_slice_min'); }
      
      if(!window.valueOf('viz_slice_max')) { sMax.value = max; window.setValue('viz_slice_max', max.toFixed(3)); }
      else { sMax.value = window.valueOf('viz_slice_max'); }
      
      if(this.updateSliderFill) this.updateSliderFill();
    }
  },

  syncSlidersFromInputs() {
    const minVal = parseFloat(window.valueOf('viz_slice_min'));
    const maxVal = parseFloat(window.valueOf('viz_slice_max'));
    const sMin = document.getElementById('viz_slice_slider_min');
    const sMax = document.getElementById('viz_slice_slider_max');
    if (!sMin || !sMax) return;
    if (!isNaN(minVal)) sMin.value = minVal;
    if (!isNaN(maxVal)) sMax.value = maxVal;
    if (!isNaN(minVal) && !isNaN(maxVal) && minVal > maxVal) {
      sMin.value = maxVal;
      sMax.value = minVal;
      window.setValue('viz_slice_min', sMin.value);
      window.setValue('viz_slice_max', sMax.value);
    }
    if(this.updateSliderFill) this.updateSliderFill();
  },

  restoreView() {
    if (!this._currentFrame || !this._selection) return;

    const out = this._currentFrame.out_dir || window.AppState.params.active_viz_dir || window.AppState.params.out_dir || window.valueOf('viz_out_dir');
    window.setValue('viz_out_dir', out);
    window.AppState.params.active_viz_dir = out;
    window.AppState.params.viz_dir = out;
    const sel = document.getElementById('viz_frame_select');
    if (sel) {
      const ts = String(this._currentFrame.timestep);
      if (!Array.from(sel.options).some(opt => opt.value === ts)) {
        sel.options.add(new Option(`Timestep ${ts}`, ts));
      }
      sel.value = ts;
    }

    this.updateSelectionUI();
    this.updateCoordinateRangeUI();
    this._fitViewOnNextRender = !this._lastView;
    this.render3D(window.valueOf('viz_out_dir'), String(this._currentFrame.timestep));

  },


  async loadCagesJson(path) {
    const api = window.AppState.getApi();
    const res = await api.read_json_file(path);
    const container = document.getElementById('cages_list');
    const typeContainer = document.getElementById('cage_type_list');
    if (res.success && res.data && res.data.cages) {
      const jsonTs = res.data.timestep;
      const frameTs = this._currentFrame ? this._currentFrame.timestep : null;
      // Lenient check: if jsonTs is 0, we bypass the strict check because LAMMPS dump slices often have TIMESTEP 0 internally.
      const isMismatch = frameTs !== null && jsonTs !== undefined && Number(jsonTs) !== Number(frameTs) && Number(jsonTs) !== 0;

      if (isMismatch) {
        console.warn(`TAVS JSON timestep (${jsonTs}) does not match current frame (${frameTs}). Rejecting.`);
        res.success = false;
        res.data = null;
      }
    }

    if (res.success && res.data && res.data.cages) {
      this._cages = res.data.cages;
      this._selectedCageIndex = null;
      window.setValue('viz_cages_json', path);
      window.AppState.params.active_cages_json = path;
      
      const counts = {};
      this._cages.forEach(c => {
         counts[c.type] = (counts[c.type] || 0) + 1;
      });
      
      if (this._currentFrame) {
        this.syncFramePhasesFromCages();
      }
      this.refreshStructureFilters(this._lastPhaseCounts);

      const order = ['SVA', 'QVA', 'MVA', 'DVA', 'TrVA', 'TeVA', 'AVA', 'JVA', 'VCA', 'DL', 'GB'];
      let typeHtml = '';
      order.forEach(t => {
        const cages = this._cages
          .map((cage, index) => ({ cage, index }))
          .filter(item => String(item.cage.type) === t)
          .sort((a, b) => {
            const av = Number(a.cage.vacancy_count || 0);
            const bv = Number(b.cage.vacancy_count || 0);
            if (bv !== av) return bv - av;
            return Number(b.cage.size || 0) - Number(a.cage.size || 0);
          });
        if (!cages.length) return;
        const color = this.cageFilterColorForType(t);
        typeHtml += `
          <div class="viz-cage-group">
            <div class="viz-cage-group-title">
              <strong><span class="struct-swatch" style="background:${color}"></span> ${window.escapeHtml(t)}</strong>
              <span>${cages.length} Cage</span>
            </div>
            <div class="viz-cage-group-items">
              ${cages.map(({ cage, index }) => {
                const label = `Cage ${cage.id} (${cage.size || 0})`;
                const activeClass = index === this._selectedCageIndex ? ' active' : '';
                return `<button class="btn btn-sm cage-item viz-cage-item${activeClass}" title="${window.escapeHtml(label)}" style="border-left:4px solid ${color};" onclick="window.VizModule.highlightCage(${index})">${window.escapeHtml(label)}</button>`;
              }).join('')}
            </div>
          </div>
        `;
      });
      if (typeContainer) typeContainer.innerHTML = typeHtml || '<span class="subtle">鏃?MVA / AVA / JVA Cage</span>';

      if (container) container.innerHTML = '';
      if (this._currentFrame) {
        this.setVisibleStructureChecks(true);
        this.applyActiveFilters();
      }
      window.AppState.statusBar(`已加载 ${this._cages.length} 个 Cage`, 'idle');
    } else {
      if (typeContainer) typeContainer.innerHTML = '';
      if (container) container.innerHTML = '未找到对应的 TAVS Cage JSON';
      window.setValue('viz_cages_json', '');
      window.AppState.params.active_cages_json = '';
      this._cages = null;
    }
  },

  selectCagesByType(type) {
    if (!this._selection || !this._cages) return;
    this._selectedCageIndex = null;
    const atomIds = [];
    this._cages.forEach(cage => {
      if (String(cage.type) === String(type) && Array.isArray(cage.atom_ids)) {
        atomIds.push(...cage.atom_ids);
      }
    });
    this.captureView();
    this._renderFilterCriteria = null;
    this._selection.clear().union(atomIds);
    this.updateSelectionUI();
    window.setValue('viz_color_scheme', 'cluster');
    window.AppState.params.viz_color_scheme = 'cluster';
    this.updateStructureMode();
    this.syncStructureChecksForCageType(type);
    this._activeObjectInfo = {
      module: 'tavs',
      layer: `Vacancy Cage ${type}`,
      type: 'cage_set',
      cage_type: type,
      selected_atom_count: atomIds.length
    };
    if (this._sceneStore) {
      this._sceneStore.selectObject({
        id: `tavs.cages.${type}`,
        type: 'VacancyCage',
        name: `Vacancy Cage ${type}`,
        sourceModule: 'tavs',
        atomIds
      });
    }
    this.refreshResultTree();
    this.renderCurrent();
  },

  showAllCages(render = true) {
    if (!this._selection) return;
    this._selectedCageIndex = null;
    this.captureView();
    this._renderFilterCriteria = null;
    this._selection.clear().selectByCluster('all');
    this.updateSelectionUI();
    window.setValue('viz_color_scheme', 'cluster');
    window.AppState.params.viz_color_scheme = 'cluster';
    this.updateStructureMode();
    this.setVisibleStructureChecks(true);
    if (render) this.renderCurrent();
  },

  showMatrix() {
    if (!this._selection || !this._currentFrame) return;
    this._selectedCageIndex = null;
    const matrixIds = this._currentFrame.atoms
      .filter(atom => atom.cluster === 0 || atom.cluster === '0')
      .map(atom => atom.id);
    this.captureView();
    this._renderFilterCriteria = null;
    this._selection.clear().union(matrixIds);
    this.updateSelectionUI();
    window.setValue('viz_color_scheme', 'cluster');
    window.AppState.params.viz_color_scheme = 'cluster';
    this.updateStructureMode();
    this.visibleStructureCheckboxes().forEach(cb => {
      cb.checked = cb.value === 'Matrix';
    });
    this.renderCurrent();
  },

  highlightCage(index) {
    if (!this._cages || !this._cages[index]) return;
    const cage = this._cages[index];
    if (this._selection) {
      this.captureView();
      window.setValue('viz_color_scheme', 'cluster');
      window.AppState.params.viz_color_scheme = 'cluster';
      this.updateStructureMode();

      if (this._selectedCageIndex === index) {
        this._selectedCageIndex = null;
        this.applyActiveFilters();
        this.refreshCageButtonState();
        return;
      }

      this._selectedCageIndex = index;
      this._renderFilterCriteria = null;
      this._selection.clear();
      this._selection.union(cage.atom_ids);
      this.updateSelectionUI();
      this.syncStructureChecksForCageType(cage.type);
      this._activeObjectInfo = {
        module: 'tavs',
        object: `Cage ${cage.id}`,
        type: cage.type,
        atom_count: Array.isArray(cage.atom_ids) ? cage.atom_ids.length : 0,
        vacancy_count: cage.vacancy_count || 0,
        center: Array.isArray(cage.center) ? cage.center.map(value => Number(value).toFixed(4)).join(', ') : '',
        atom_ids: Array.isArray(cage.atom_ids) ? cage.atom_ids.slice(0, 64).join(', ') : ''
      };
      if (this._sceneStore) {
        this._sceneStore.selectObject({
          id: `tavs.cage.${cage.id}`,
          type: 'VacancyCage',
          name: `Cage ${cage.id}`,
          sourceModule: 'tavs',
          atomIds: Array.isArray(cage.atom_ids) ? cage.atom_ids : [],
          metadata: { center: cage.center, cage_type: cage.type },
          statistics: { vacancy_count: cage.vacancy_count || 0, size: cage.size || 0 }
        });
      }
      this.refreshResultTree();
      this.refreshCageButtonState();
      this.renderCurrent();
    }
  },

  handle3DAtomClick(atom) {
    if (!this._currentFrame || !Array.isArray(this._currentFrame.atoms) || !atom) return;
    const clicked = { x: Number(atom.x), y: Number(atom.y), z: Number(atom.z) };
    if (!Number.isFinite(clicked.x) || !Number.isFinite(clicked.y) || !Number.isFinite(clicked.z)) return;
    let best = null;
    let bestDistance = Infinity;
    this._currentFrame.atoms.forEach(candidate => {
      const dx = Number(candidate.x) - clicked.x;
      const dy = Number(candidate.y) - clicked.y;
      const dz = Number(candidate.z) - clicked.z;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate;
      }
    });
    if (!best) return;
    this._selection.clear().union([best.id]);
    this.updateSelectionUI();
    this._activeObjectInfo = {
      object: `Atom ${best.id}`,
      type: best.type,
      atom_id: best.id,
      position: `${Number(best.x).toFixed(4)}, ${Number(best.y).toFixed(4)}, ${Number(best.z).toFixed(4)}`,
      q6: best.q6,
      cluster: best.cluster,
      frame: this._currentFrame.timestep,
      sourceModule: this._activeResultManifest ? this._activeResultManifest.module : ''
    };
    if (this._sceneStore) {
      this._sceneStore.selectObject({
        id: `atom.${best.id}`,
        type: 'Atom',
        name: `Atom ${best.id}`,
        sourceModule: this._activeResultManifest ? this._activeResultManifest.module : '',
        atomIds: [best.id],
        metadata: { x: best.x, y: best.y, z: best.z, phase: best.type, cluster: best.cluster },
        statistics: { q6: best.q6 }
      });
    }
    this.refreshResultTree();
    this.renderCurrent();
  },

  renderCurrent() {
    this.captureView();
    return this.render3D(window.valueOf('viz_out_dir'), window.valueOf('viz_frame_select'));
  },

  applyStructureSelection() {
    if (!this._selection) return;
    this.applyActiveFilters();
  },

  getSelectedStructureTypes() {
    return Array.from(document.querySelectorAll('.cb-struct'))
      .filter(cb => cb.checked && !cb.closest('.viz-structure-mode[hidden]'))
      .map(cb => cb.value);
  },

  getSelectedRenderPhases(types) {
    const scheme = window.valueOf('viz_color_scheme') || 'struct';
    if (scheme !== 'cluster' || !types.includes('Matrix')) return types;
    const phases = new Set(types.filter(type => type !== 'Matrix'));
    const core = new Set(['TAVS_MVA', 'TAVS_AVA', 'TAVS_JVA']);
    const source = this._currentFrame && this._currentFrame.atoms
      ? this._currentFrame.atoms.map(atom => atom.type)
      : Object.keys(this._lastPhaseCounts || {});
    source.forEach(phase => {
      if (!core.has(phase)) phases.add(phase);
    });
    return Array.from(phases);
  },

  getSliceCriteria() {
    const axis = window.valueOf('viz_slice_axis') || 'x';
    const minRaw = window.valueOf('viz_slice_min');
    const maxRaw = window.valueOf('viz_slice_max');
    let min = parseFloat(minRaw);
    let max = parseFloat(maxRaw);

    if (!minRaw && !maxRaw) {
      return null;
    }
    if (isNaN(min)) min = -Infinity;
    if (isNaN(max)) max = Infinity;
    if (min > max) {
      const tmp = min;
      min = max;
      max = tmp;
    }
    const labelMin = Number.isFinite(min) ? min.toFixed(3) : '-∞';
    const labelMax = Number.isFinite(max) ? max.toFixed(3) : '+∞';
    return { axis, min, max, label: `${axis.toUpperCase()}: ${labelMin} ~ ${labelMax}` };
  },

  applyActiveFilters() {
    if (!this._selection || !this._currentFrame) return;
    const types = this.getSelectedStructureTypes();
    const renderPhases = this.getSelectedRenderPhases(types);
    const renderPhaseSet = new Set(renderPhases);
    const slice = this.getSliceCriteria();
    this._sliceActive = Boolean(slice);
    this._activeSliceLabel = slice ? slice.label : '';
    const allTypesSelected = this._allStructureTypes.every(type => types.includes(type));

    if (allTypesSelected && !slice) {
      this._renderFilterCriteria = null;
      this._selection.selectAll();
      this.updateSelectionUI();
      this.renderCurrent();
      return;
    }

    let selectedCount = 0;
    for (const atom of this._currentFrame.atoms) {
      if (!renderPhaseSet.has(atom.type)) continue;
      if (slice) {
        const value = Number(atom[slice.axis]);
        if (!Number.isFinite(value) || value < slice.min || value > slice.max) continue;
      }
      selectedCount++;
    }

    this._renderFilterCriteria = {
      phases: renderPhases,
      slice: slice ? { axis: slice.axis, min: slice.min, max: slice.max } : null
    };
    this._selection.setVirtualCount(selectedCount);
    this.updateSelectionUI();
    this.renderCurrent();
  },

  applyInterfaceDefaultVisibility(scheme) {
    if (!this._selection || !this._currentFrame) return;
    const defaultSets = {
      interface: new Set(['LS', 'SL', 'L', 'S', 'MID']),
      structure_interface: new Set(['A_IF', 'B_IF', 'A_BULK', 'B_BULK', 'MID'])
    };
    const defaults = defaultSets[scheme];
    if (!defaults) return;

    this.visibleStructureCheckboxes().forEach(cb => {
      cb.checked = defaults.has(cb.value);
    });

    const types = this.getSelectedStructureTypes();
    const renderPhaseSet = new Set(types);
    let selectedCount = 0;
    for (const atom of this._currentFrame.atoms) {
      if (renderPhaseSet.has(atom.type)) selectedCount++;
    }

    this._renderFilterCriteria = { phases: types, slice: null };
    this._selection.setVirtualCount(selectedCount);
    this.updateSelectionUI();
  },

  applySliceSelection() {
    if (!this._selection || !this._currentFrame) return;
    this.applyActiveFilters();
  },

  updateLegend(groups = [], scheme = 'struct') {
    const legend = document.getElementById('viz_legend');
    if (!legend) return;
    if (!groups.length) {
      legend.innerHTML = '';
      return;
    }

    const labels = {
      struct: '结构',
      cluster: 'Cage 分类',
      interface: '固液界面',
      structure_interface: '结构界面',
      q6: 'Q6',
      element: '元素'
    };
    const shown = groups.slice(0, 18);
    const extra = groups.length - shown.length;
    legend.innerHTML = `
      <div class="viewer-legend-title">${labels[scheme] || '图例'}</div>
      ${shown.map(g => `
        <div class="viewer-legend-item">
          <span class="viewer-legend-swatch" style="background:#${Number(g.color || 0xFFFFFF).toString(16).padStart(6, '0')}"></span>
          <span>${window.escapeHtml(this.phaseDisplayLabel(g.label || g.key))} (${g.count || 0})</span>
        </div>
      `).join('')}
      ${extra > 0 ? `<div class="viewer-legend-more">另有 ${extra} 组</div>` : ''}
    `;
  },

  layerStyleForPhase(phase) {
    if (!this._activeResultManifest || !this._sceneStore) return null;
    const layers = this._activeResultManifest.layers || [];
    const matched = layers.find(layer => this.phaseForLayer(layer, this._activeResultManifest) === phase);
    if (!matched) return null;
    return this._sceneStore.layers.get(matched.id) || null;
  },

  groupVisualStyle(group, scheme, baseRadius) {
    const label = String(group.label || group.key || '').replace(/^struct:/, '');
    const layerStyle = this.layerStyleForPhase(label);
    const layerColor = layerStyle && layerStyle.color ? parseInt(String(layerStyle.color).replace('#', ''), 16) : null;
    const color = Number.isFinite(layerColor) ? layerColor : Number(group.color || 0xFFFFFF);
    const style = {
      radius: baseRadius,
      color,
      quality: 'medium',
      specularColor: 0x172033,
      shininess: 34
    };
    if (layerStyle && Number.isFinite(Number(layerStyle.opacity))) {
      style.opacity = Number(layerStyle.opacity);
    }
    const displayMode = (this._sceneStore && this._sceneStore.displayMode) || window.valueOf('viz_display_mode') || 'context';
    const activeLayer = this.layerById(this._activeLayerId || '', this._activeResultManifest);
    const activePhase = activeLayer ? this.phaseForLayer(activeLayer, this._activeResultManifest) : '';
    if (activePhase && label !== activePhase) {
      if (displayMode === 'context') style.opacity = Math.min(Number(style.opacity ?? 1), 0.18);
      if (displayMode === 'isolate') style.opacity = Math.min(Number(style.opacity ?? 1), 0.035);
    }
    if (activePhase && label === activePhase) {
      style.radius = baseRadius * 1.22;
      style.opacity = 1.0;
    }
    if (scheme === 'structure_interface') {
      if (label === 'A_IF' || label === 'B_IF') {
        style.radius = baseRadius * 1.16;
        style.opacity = 1.0;
      } else if (label === 'MID') {
        style.radius = Math.max(baseRadius * 0.48, 0.18);
        style.opacity = 1.0;
      } else if (label === 'A_BULK' || label === 'B_BULK') {
        style.radius = baseRadius * 0.52;
        style.opacity = 0.26;
      } else if (label === 'OTHER') {
        style.radius = baseRadius * 0.36;
        style.opacity = 0.10;
      }
    } else if (scheme === 'interface') {
      if (label === 'LS' || label === 'SL') {
        style.radius = baseRadius * 1.16;
        style.opacity = 1.0;
      } else if (label === 'MID') {
        style.radius = Math.max(baseRadius * 0.48, 0.18);
        style.opacity = 1.0;
      } else if (label === 'L' || label === 'S') {
        style.radius = baseRadius * 0.52;
        style.opacity = 0.26;
      }
    }
    return style;
  },

  async render3D(out_dir, timestep) {
    if (!this._viewer) {
      this.initViewer();
    }
    if (!this._viewer) {
      this.setStatus('3Dmol 未加载，无法创建 3D 视图');
      return;
    }
    if (!this._selection || !out_dir || !timestep) return;
    const api = window.AppState.getApi();
    const renderSeq = ++this._renderSeq;
    
    this.setStatus('生成 3D 模型...');
    const selectedCount = this._selection.getCount();
    const filterCriteria = this._renderFilterCriteria;
    const allSelected = !filterCriteria && Boolean(this._currentFrame && selectedCount === this._currentFrame.atoms.length);
    const selectedIds = (!allSelected && !filterCriteria) ? Array.from(this._selection.getSelected()) : null;
    
    if (selectedCount === 0) {
      this._viewer.clear();
      const hasBox = this.draw3DBox();
      this._viewer.render();
      this._viewerHasContent = hasBox;
      this.updateLegend([]);
      this.setStatus(hasBox ? '0 原子显示 | 3D Box' : '0 原子显示');
      this._fitViewOnNextRender = false;
      return;
    }

    try {
      const shouldFitView = this._fitViewOnNextRender;
      const currentView = this._viewer.getView ? this._viewer.getView() : null;
      const previousView = !shouldFitView
        ? (this._viewerHasContent ? (currentView || this._lastView) : (this._lastView || currentView))
        : null;
      // In this redesigned flow, the backend will generate XYZ just for the requested IDs
      const criteria = {
        timestep: timestep,
        out_dir: out_dir,
        color_by: window.valueOf('viz_color_scheme') || 'struct',
        max_atoms: this.getRenderLimit()
      };
      if ((criteria.color_by === 'cluster') && this._tavsPhaseOverrides) {
        criteria.phase_overrides = this._tavsPhaseOverrides;
      }
      if (filterCriteria) {
        criteria.phases = filterCriteria.phases || [];
        if (filterCriteria.slice) criteria.slice = filterCriteria.slice;
      } else if (allSelected) {
        criteria.all_atoms = true;
      } else {
        criteria.atom_ids = selectedIds;
      }
      
      const res = await api.generate_viz_xyz_by_criteria(criteria, window.valueOf('viz_element_map') || "1:Fe");
      if (renderSeq !== this._renderSeq) return;
      const groups = res.groups || Object.entries(res.xyz_by_phase || {}).map(([phase, xyz]) => ({
        key: phase,
        label: phase,
        color: this._structColors[phase] || 0xFFFFFF,
        count: Number((xyz || '').split('\n', 1)[0]) || 0,
        xyz: xyz
      }));

      if (res.success && groups.length > 0) {
        this._viewer.clear();
        
        const scheme = window.valueOf('viz_color_scheme');
        const r = parseFloat(window.valueOf('viz_radius') || '0.52');

        for (const group of groups) {
          const model = this._viewer.addModel(group.xyz, "xyz");
          const sphere = this.groupVisualStyle(group, scheme, r);
          model.setStyle({}, { sphere });
          if (model.setClickable) {
            model.setClickable({}, true, atom => this.handle3DAtomClick(atom));
          }
        }
        if (shouldFitView || !previousView || !this._viewer.setView) {
          this._viewer.zoomTo();
        } else {
          this._viewer.setView(previousView);
        }
        this.draw3DBox();
        const cageOverlayCount = this.drawCageOverlays();
        this._viewer.render();
        this._viewerHasContent = true;
        this.captureView();
        this._fitViewOnNextRender = false;
        this.updateLegend(groups, scheme);
        const sliceText = this._activeSliceLabel ? ` | 切片 ${this._activeSliceLabel}` : '';
        const cageText = cageOverlayCount ? ` | ${cageOverlayCount} Cage 3D 标记` : '';
        this.setStatus(`显示: ${selectedCount} 原子 | ${groups.length} 组${cageText}${sliceText}`);
      } else {
        this.updateLegend([]);
        this.setStatus(res.message || '渲染失败');
      }
    } catch (e) {
      this.setStatus('渲染错误: ' + e);
    }
  },

  onShow() {
    requestAnimationFrame(() => {
      if (this._viewer) {
        if (this._viewer.resize) this._viewer.resize();
        if (this._viewer.render) this._viewer.render();
      }
    });
  },

  onHide() {
    this.stopFramePlayback();
  },

  destroy() {
    this.stopFramePlayback();
    if (this._viewer) {
      if (this._viewer.getView) {
        this._lastView = this._viewer.getView();
      }
      this._viewer.clear();
      this._viewer = null;
      this._viewerHasContent = false;
    }
  }
};
