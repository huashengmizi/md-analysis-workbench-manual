window.UI = {
  sectionTitle(title, subtitle = '') {
    return `
      <div class="module-section">
        <div class="module-section-title">${window.escapeHtml(title)}</div>
        ${subtitle ? `<div class="module-section-subtitle">${window.escapeHtml(subtitle)}</div>` : ''}
      </div>
    `;
  },

  actions(items = []) {
    return `
      <div class="module-actions">
        ${items.map(item => `
          <button class="btn ${window.escapeHtml(item.className || '')}" id="${window.escapeHtml(item.id || '')}" type="button">
            ${window.escapeHtml(item.label || '')}
          </button>
        `).join('')}
      </div>
    `;
  },

  emptyState(text) {
    return `<div class="subtle text-center" style="padding:20px;">${window.escapeHtml(text)}</div>`;
  },

  renderLayerMappingPanel({
    id = 'layer_mapping',
    title = '3D 图层映射',
    subtitle = '',
    layers = [],
    actions = [],
    emptyText = '运行完成后显示可发送到 3D 的图层。'
  } = {}) {
    const rows = layers.length ? layers.map(layer => {
      const color = layer.color || window.VisualTheme?.colors?.layerFallback || 'var(--muted)';
      const count = layer.count === undefined || layer.count === null ? '-' : layer.count;
      const visible = layer.visible === false ? '隐藏' : '显示';
      const opacity = layer.opacity === undefined || layer.opacity === null ? '-' : Number(layer.opacity).toFixed(2);
      const status = layer.status || (Number(layer.count || 0) > 0 ? '就绪' : '待生成');
      const meta = layer.description || `${visible} · 透明度 ${opacity}`;
      const visibilityClass = layer.visible === false ? ' muted' : '';
      const action = layer.action ? `
        <button class="btn btn-sm" type="button" data-layer-action="${window.escapeHtml(layer.action)}" data-layer-id="${window.escapeHtml(layer.id || '')}">
          ${window.escapeHtml(layer.actionLabel || '聚焦')}
        </button>
      ` : '';
      return `
        <div class="layer-map-row" data-layer-id="${window.escapeHtml(layer.id || '')}">
          <span class="layer-map-swatch" style="background:${window.escapeHtml(color)}"></span>
          <div class="layer-map-main">
            <strong>${window.escapeHtml(layer.label || layer.name || layer.id || 'Layer')}</strong>
            <small>${window.escapeHtml(meta)}</small>
          </div>
          <span class="layer-map-count">${window.escapeHtml(String(count))}</span>
          <span class="layer-map-status${visibilityClass}" title="${window.escapeHtml(`${visible} · 透明度 ${opacity}`)}">${window.escapeHtml(status)}</span>
          ${action}
        </div>
      `;
    }).join('') : `<div class="layer-map-empty">${window.escapeHtml(emptyText)}</div>`;

    return `
      <div class="card layer-map-card" id="${window.escapeHtml(id)}">
        <div class="card-title">
          <span>${window.escapeHtml(title)}</span>
          ${subtitle ? `<span class="subtle">${window.escapeHtml(subtitle)}</span>` : ''}
        </div>
        <div class="layer-map-list">${rows}</div>
        ${actions.length ? `
          <div class="layer-map-actions">
            ${actions.map(action => `
              <button class="btn ${window.escapeHtml(action.className || '')}" id="${window.escapeHtml(action.id || '')}" type="button">
                ${window.escapeHtml(action.label || '')}
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  },

  renderComputeEnvironmentPanel({
    id = 'compute_environment',
    module = '分析任务',
    backendKey = 'backend',
    compact = false,
    showSettingsButton = true
  } = {}) {
    const p = window.AppState?.params || {};
    const cpuThreads = p.compute_cpu_threads || p.cpu_threads || (navigator.hardwareConcurrency || 4);
    const execution = p.compute_execution_location || p.execution_location || 'local';
    const backend = p[backendKey] || p.backend || 'numba';
    const memoryPolicy = p.compute_memory_policy || p.memory_policy || 'auto';
    const hasGpu = Boolean(p.gpu_available || p.cuda_available || p.compute_gpu_available || backend === 'gpu');
    const isRemote = execution === 'remote' || Boolean(p.remote_enabled || p.remote_server);
    const cpuUsage = p.runtime_cpu_usage || p.compute_cpu_usage || '待检测';
    const memoryUsage = p.runtime_memory_usage || p.compute_memory_usage || '待检测';
    const gpuUsage = p.runtime_gpu_usage || p.compute_gpu_usage || '待检测';
    const remoteLatency = p.remote_latency || p.compute_remote_latency || '未连接';
    const selected = (value, current) => String(value) === String(current) ? 'selected' : '';
    const row = (label, control) => `
      <label class="compute-env-row">
        <span>${window.escapeHtml(label)}</span>
        ${control}
      </label>
    `;
    const status = (label, value, tone = '', field = '') => `
      <div class="compute-env-status ${window.escapeHtml(tone)}">
        <span>${window.escapeHtml(label)}</span>
        <strong ${field ? `data-compute-status-field="${window.escapeHtml(field)}"` : ''}>${window.escapeHtml(String(value || '-'))}</strong>
      </div>
    `;

    return `
      <div class="card compute-env-card ${compact ? 'is-compact' : ''}" id="${window.escapeHtml(id)}" data-compute-env>
        <div class="card-title">
          <span>计算环境设置</span>
          <span class="subtle">${window.escapeHtml(module)}</span>
        </div>
        <div class="compute-env-section">
          <div class="compute-env-section-title">高频设置</div>
          ${row('执行位置', `
            <select data-compute-field="compute_execution_location">
              <option value="local" ${selected('local', execution)}>本机</option>
              <option value="remote" ${selected('remote', execution)}>远程服务器</option>
            </select>
          `)}
          ${row('计算后端', `
            <select data-compute-field="${window.escapeHtml(backendKey)}" data-compute-backend>
              <option value="numba" ${selected('numba', backend)}>Numba</option>
              <option value="cpu" ${selected('cpu', backend)}>CPU</option>
              <option value="gpu" ${selected('gpu', backend)}>GPU / CUDA</option>
            </select>
          `)}
          ${row('CPU 线程数', `<input type="number" min="1" step="1" value="${window.escapeHtml(cpuThreads)}" data-compute-field="compute_cpu_threads">`)}
          ${row('内存策略', `
            <select data-compute-field="compute_memory_policy">
              <option value="auto" ${selected('auto', memoryPolicy)}>自动</option>
              <option value="conservative" ${selected('conservative', memoryPolicy)}>保守</option>
              <option value="performance" ${selected('performance', memoryPolicy)}>性能优先</option>
            </select>
          `)}
        </div>
        <div class="compute-env-section">
          <div class="compute-env-section-title">即时状态</div>
          <div class="compute-env-status-grid">
            ${status('CPU 使用率', cpuUsage, '', 'runtime_cpu_usage')}
            ${status('内存占用', memoryUsage, '', 'runtime_memory_usage')}
            ${hasGpu ? status('GPU 占用', gpuUsage, '', 'runtime_gpu_usage') : ''}
            ${isRemote ? status('远程延迟', remoteLatency, '', 'remote_latency') : ''}
          </div>
        </div>
        ${showSettingsButton ? '<button class="btn btn-sm compute-env-settings" type="button" data-compute-settings>计算设置 →</button>' : ''}
      </div>
    `;
  },

  renderComputeStatusPanel({
    id = 'compute_status',
    module = '分析任务',
    backendKey = 'backend',
    compact = false
  } = {}) {
    const p = window.AppState?.params || {};
    const execution = p.compute_execution_location || p.execution_location || 'local';
    const backend = p[backendKey] || p.backend || 'numba';
    const hasGpu = Boolean(p.gpu_available || p.cuda_available || p.compute_gpu_available || backend === 'gpu');
    const isRemote = execution === 'remote' || Boolean(p.remote_enabled || p.remote_server);
    const status = (label, value, tone = '', field = '') => `
      <div class="compute-env-status ${window.escapeHtml(tone)}">
        <span>${window.escapeHtml(label)}</span>
        <strong ${field ? `data-compute-status-field="${window.escapeHtml(field)}"` : ''}>${window.escapeHtml(String(value || '-'))}</strong>
      </div>
    `;
    return `
      <div class="card compute-env-card compute-status-card ${compact ? 'is-compact' : ''}" id="${window.escapeHtml(id)}">
        <div class="card-title">
          <span>计算状态</span>
          <span class="subtle">${window.escapeHtml(module)}</span>
        </div>
        <div class="compute-env-status-grid is-status-only">
          ${status('执行位置', execution === 'remote' ? '远程服务器' : '本机')}
          ${status('计算后端', String(backend).toUpperCase())}
          ${status('CPU 使用率', p.runtime_cpu_usage || p.compute_cpu_usage || '待检测', '', 'runtime_cpu_usage')}
          ${status('内存占用', p.runtime_memory_usage || p.compute_memory_usage || '待检测', '', 'runtime_memory_usage')}
          ${hasGpu ? status('GPU 占用', p.runtime_gpu_usage || p.compute_gpu_usage || '待检测', '', 'runtime_gpu_usage') : ''}
          ${isRemote ? status('远程延迟', p.remote_latency || p.compute_remote_latency || '未连接', '', 'remote_latency') : ''}
        </div>
      </div>
    `;
  },

  bindComputeEnvironmentPanel(root = document) {
    root.querySelectorAll('[data-compute-env]').forEach(panel => {
      panel.querySelectorAll('[data-compute-field]').forEach(field => {
        field.onchange = () => {
          const key = field.dataset.computeField;
          const value = field.type === 'number' ? Number(field.value || 0) : field.value;
          window.AppState.params[key] = value;
          if (field.dataset.computeBackend !== undefined) {
            window.AppState.params.backend = value;
            const localBackend = document.getElementById('backend') ||
              document.getElementById('tavs_backend') ||
              document.getElementById('interface_backend');
            if (localBackend && localBackend.value !== value) localBackend.value = value;
          }
          window.AppState.saveConfig();
        };
      });
      const settings = panel.querySelector('[data-compute-settings]');
      if (settings) {
        settings.onclick = () => {
          if (window.switchModule) window.switchModule('settings');
        };
      }
    });
    this.refreshComputeStatusPanels(root);
  },

  async refreshComputeStatusPanels(root = document) {
    const api = window.AppState?.getApi?.();
    if (!api?.get_compute_status) return;
    try {
      const status = await api.get_compute_status();
      if (!status || !status.success) return;
      Object.assign(window.AppState.params, status);

      root.querySelectorAll('[data-compute-status-field]').forEach(el => {
        const field = el.dataset.computeStatusField;
        const value = status[field] ?? window.AppState.params[field];
        if (value !== undefined && value !== null && value !== '') {
          el.innerText = String(value);
        }
      });

      if (status.compute_gpu_available && status.runtime_gpu_usage) {
        root.querySelectorAll('.compute-env-status-grid').forEach(grid => {
          if (grid.querySelector('[data-compute-status-field="runtime_gpu_usage"]')) return;
          const item = document.createElement('div');
          item.className = 'compute-env-status';
          item.innerHTML = `<span>GPU 占用</span><strong data-compute-status-field="runtime_gpu_usage">${window.escapeHtml(String(status.runtime_gpu_usage))}</strong>`;
          grid.appendChild(item);
        });
      }

      const diagnostics = document.getElementById('settings_env_diagnostics');
      if (diagnostics && status.env_diagnostics && !diagnostics.value.trim()) {
        diagnostics.value = status.env_diagnostics;
        window.AppState.params.env_diagnostics = status.env_diagnostics;
      }

      const cuda = document.getElementById('settings_cuda_info');
      if (cuda && status.cuda_info && !cuda.value.trim()) {
        cuda.value = status.cuda_info;
        window.AppState.params.cuda_info = status.cuda_info;
      }
    } catch (err) {
      console.warn('Failed to refresh compute status', err);
    }
  }
};

window.AnalysisHeader = {
  render({
    title = '',
    subtitle = '',
    status = '',
    primaryAction = null,
    secondaryActions = []
  } = {}) {
    const actionButton = action => `
      <button class="btn ${window.escapeHtml(action.className || '')}" id="${window.escapeHtml(action.id || '')}" type="button">
        ${window.escapeHtml(action.label || '')}
      </button>
    `;
    return `
      <header class="analysis-header">
        <div class="analysis-header-copy">
          <div class="analysis-header-title">${window.escapeHtml(title)}</div>
          ${subtitle ? `<div class="analysis-header-subtitle">${window.escapeHtml(subtitle)}</div>` : ''}
        </div>
        ${status ? `<div class="analysis-header-status" id="${window.escapeHtml(status.id || '')}">${window.escapeHtml(status.text || status)}</div>` : ''}
        <div class="analysis-header-actions">
          ${secondaryActions.map(actionButton).join('')}
          ${primaryAction ? actionButton({ ...primaryAction, className: `btn-primary ${primaryAction.className || ''}` }) : ''}
        </div>
      </header>
    `;
  }
};

window.AnalysisParameterRail = {
  render({ sections = [], content = '' } = {}) {
    const sectionHtml = sections.map(section => `
      <section class="analysis-rail-section">
        <div class="analysis-rail-section-title">
          <span>${window.escapeHtml(section.title || '')}</span>
          ${section.subtitle ? `<small>${window.escapeHtml(section.subtitle)}</small>` : ''}
        </div>
        <div class="analysis-rail-section-body">${section.content || ''}</div>
      </section>
    `).join('');
    return `<aside class="analysis-parameter-rail">${sectionHtml || content}</aside>`;
  }
};

window.AnalysisSummaryStrip = {
  render({ id = '', items = [] } = {}) {
    return `
      <div class="analysis-summary-strip" ${id ? `id="${window.escapeHtml(id)}"` : ''}>
        ${this.renderItems(items)}
      </div>
    `;
  },

  renderItems(items = []) {
    return items.map(item => `
      <div class="analysis-summary-item">
        <span>${window.escapeHtml(item.label || '')}</span>
        <strong title="${window.escapeHtml(String(item.value ?? '-'))}">${window.escapeHtml(String(item.value ?? '-'))}</strong>
        ${item.hint ? `<small>${window.escapeHtml(item.hint)}</small>` : ''}
      </div>
    `).join('');
  }
};

window.AnalysisMainVisualization = {
  render({ title = '', subtitle = '', content = '' } = {}) {
    return `
      <section class="analysis-main-visualization">
        <div class="analysis-canvas-section-title">
          <span>${window.escapeHtml(title)}</span>
          ${subtitle ? `<small>${window.escapeHtml(subtitle)}</small>` : ''}
        </div>
        <div class="analysis-visualization-body">${content}</div>
      </section>
    `;
  }
};

window.AnalysisResultTable = {
  render({ title = '', subtitle = '', content = '' } = {}) {
    return `
      <section class="analysis-result-table">
        <div class="analysis-canvas-section-title">
          <span>${window.escapeHtml(title)}</span>
          ${subtitle ? `<small>${window.escapeHtml(subtitle)}</small>` : ''}
        </div>
        <div class="analysis-table-body">${content}</div>
      </section>
    `;
  }
};

window.AnalysisResultCanvas = {
  render({
    summaryId = '',
    summaryItems = [],
    visualization = {},
    table = {}
  } = {}) {
    return `
      <main class="analysis-result-canvas">
        ${window.AnalysisSummaryStrip.render({ id: summaryId, items: summaryItems })}
        ${window.AnalysisMainVisualization.render(visualization)}
        ${window.AnalysisResultTable.render(table)}
      </main>
    `;
  }
};

window.AnalysisLayerRail = {
  render({ content = '', logDrawer = null } = {}) {
    return `
      <aside class="analysis-layer-rail">
        <div class="analysis-layer-rail-content">${content}</div>
        ${logDrawer ? window.AnalysisLogDrawer.render(logDrawer) : ''}
      </aside>
    `;
  }
};

window.AnalysisLogDrawer = {
  render({ title = '运行日志', id = '', content = '' } = {}) {
    return `
      <section class="analysis-log-drawer">
        <div class="analysis-log-header">
          <span>${window.escapeHtml(title)}</span>
          <small>实时输出</small>
        </div>
        <div class="analysis-log-drawer-body">
          <div class="log-panel analysis-log-panel" ${id ? `id="${window.escapeHtml(id)}"` : ''}>${content || '等待运行。'}</div>
        </div>
      </section>
    `;
  }
};

window.AnalysisWorkbench = {
  render({
    className = '',
    header = {},
    parameterRail = {},
    resultCanvas = {},
    layerRail = {},
    logDrawer = {}
  } = {}) {
    return `
      <div class="analysis-workbench ${window.escapeHtml(className)}">
        ${window.AnalysisHeader.render(header)}
        <div class="analysis-workbench-body">
          ${window.AnalysisParameterRail.render(parameterRail)}
          ${window.AnalysisResultCanvas.render(resultCanvas)}
          ${window.AnalysisLayerRail.render({ ...layerRail, logDrawer })}
        </div>
      </div>
    `;
  }
};
