/**
 * Main application controller for BOP/TAVS workstation.
 * Handles module registration, routing, and global state.
 */

// Global Helpers
window.escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.setValue = (id, val) => { const el = document.getElementById(id); if (el) { el.value = val ?? ''; el.title = val ?? ''; } };
window.valueOf = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
window.pathJoin = (...parts) => parts.filter(Boolean).join('\\').replace(/[\\/]+/g, '\\');

window.AppState = {
  params: {},
  activeModule: null,
  
  getApi() {
    return window.pywebview ? window.pywebview.api : null;
  },

  statusBar(msg, state = 'idle') {
    const textEl = document.getElementById('status-text');
    const dotEl = document.getElementById('status-indicator');
    if (textEl) textEl.innerText = msg;
    if (dotEl) {
      dotEl.className = 'status-dot ' + state;
    }
  },

  async loadConfig() {
    const api = this.getApi();
    if (!api) return;
    try {
      const defaults = await api.get_defaults();
      this.params = { ...defaults };
      const cfg = await api.load_config();
      if (cfg && cfg.last_params) {
        Object.assign(this.params, cfg.last_params);
      }
      if (cfg && cfg.last_dump_path) this.params.dump_path = cfg.last_dump_path;
      if (cfg && cfg.last_out_dir) this.params.out_dir = cfg.last_out_dir;
      if (cfg && cfg.current_project_path) this.params.project_path = cfg.current_project_path;
      this.normalizePathAliases();
      
      if (cfg && cfg.theme) {
        document.body.setAttribute('data-theme', cfg.theme);
      }
    } catch (e) {
      console.error("Failed to load config", e);
    }
  },

  async saveConfig() {
    const api = this.getApi();
    if (!api) return;
    this.collectParams(); // Update params before saving
    this.normalizePathAliases();
    try {
      await api.save_config({
        last_dump_path: this.params.dump_path,
        last_out_dir: this.params.out_dir,
        current_project_path: this.params.project_path || '',
        last_params: this.params,
        theme: document.body.getAttribute('data-theme') || 'dark'
      });
    } catch (e) {
      console.error("Failed to save config", e);
    }
  },

  collectParams() {
    const fields = [
      ['data_dump', 'dump_path'],
      ['data_neighbor', 'neighbor_path'],
      ['data_out', 'out_dir'],
      ['data_project_dir', 'project_path', 'current_project_path'],
      ['bop_dump', 'bop_dump', 'dump_path'],
      ['bop_out', 'bop_out', 'out_dir'],
      ['bop_frame_mode', 'bop_frame_mode'],
      ['bop_frame_list', 'bop_frame_list'],
      ['bop_frame_source', 'bop_frame_source'],
      ['tavs_neighbor', 'tavs_neighbor', 'neighbor_path'],
      ['tavs_dump', 'tavs_dump', 'dump_path'],
      ['tavs_out', 'tavs_out'],
      ['tavs_dump_frame', 'tavs_dump_timestep'],
      ['tavs_frame_mode', 'tavs_frame_mode'],
      ['tavs_frame_source', 'tavs_frame_source'],
      ['tavs_frame_list', 'tavs_frame_list'],
      ['tavs_start_frame', 'tavs_start_frame'],
      ['tavs_end_frame', 'tavs_end_frame'],
      ['tavs_interval_frame', 'tavs_interval_frame'],
      ['interface_dump', 'interface_dump'],
      ['interface_neighbor', 'interface_neighbor'],
      ['interface_frame_source', 'interface_frame_source'],
      ['interface_frame_mode', 'interface_frame_mode'],
      ['interface_frame_list', 'interface_frame_list'],
      ['interface_start_frame', 'interface_start_frame'],
      ['interface_end_frame', 'interface_end_frame'],
      ['interface_interval_frame', 'interface_interval_frame'],
      ['interface_pair_preset', 'interface_pair_preset'],
      ['interface_out', 'interface_out'],
      ['interface_backend', 'interface_backend'],
      ['interface_pbc_threshold', 'interface_pbc_threshold'],
      ['interface_component_count', 'interface_component_count'],
      ['workflow_dump', 'workflow_dump'],
      ['workflow_neighbor', 'workflow_neighbor'],
      ['workflow_tavs_neighbor', 'workflow_tavs_neighbor'],
      ['workflow_interface_neighbor', 'workflow_interface_neighbor'],
      ['workflow_out', 'workflow_out'],
      ['workflow_bop_out', 'workflow_bop_out'],
      ['workflow_tavs_out', 'workflow_tavs_out'],
      ['workflow_interface_out', 'workflow_interface_out'],
      ['workflow_frame_source', 'workflow_frame_source'],
      ['workflow_frame_mode', 'workflow_frame_mode'],
      ['workflow_frame_list', 'workflow_frame_list'],
      ['workflow_start_frame', 'workflow_start_frame'],
      ['workflow_end_frame', 'workflow_end_frame'],
      ['workflow_interval_frame', 'workflow_interval_frame'],
      ['viz_out_dir', 'viz_dir', 'active_viz_dir'],
      ['viz_frame_select', 'viz_frame_timestep'],
      ['viz_cages_json', 'active_cages_json'],
      ['viz_radius', 'viz_radius'],
      ['viz_render_limit', 'viz_render_limit']
    ];

    fields.forEach(([id, ...keys]) => {
      const value = window.valueOf(id);
      if (!value) return;
      keys.forEach(key => { this.params[key] = value; });
    });
  },

  normalizePathAliases() {
    const p = this.params;
    if (!p.project_path && p.current_project_path) p.project_path = p.current_project_path;
    if (!p.current_project_path && p.project_path) p.current_project_path = p.project_path;
    if (!p.bop_dump && p.dump_path) p.bop_dump = p.dump_path;
    if (!p.dump_path && p.bop_dump) p.dump_path = p.bop_dump;
    if (!p.bop_out && p.out_dir) p.bop_out = p.out_dir;
    if (!p.out_dir && p.bop_out) p.out_dir = p.bop_out;
    if (!p.bop_frame_source && p.bop_folder_frame_source) {
      p.bop_frame_source = p.bop_folder_frame_source === 'filename_last' ? 'filename' : p.bop_folder_frame_source;
    }
    if (!p.tavs_dump && p.dump_path) p.tavs_dump = p.dump_path;
    if (!p.neighbor_path && p.tavs_neighbor) p.neighbor_path = p.tavs_neighbor;
    if (!p.tavs_neighbor && p.neighbor_path) p.tavs_neighbor = p.neighbor_path;
    if (!p.tavs_frame_source) p.tavs_frame_source = p.bop_frame_source || 'internal';
    if (!p.tavs_frame_mode) p.tavs_frame_mode = p.bop_frame_mode || (p.tavs_dump_timestep ? 'selected' : 'interval');
    if (!p.tavs_frame_list) p.tavs_frame_list = p.bop_frame_list || p.tavs_dump_timestep || '';
    if (p.tavs_start_frame === undefined || p.tavs_start_frame === null || p.tavs_start_frame === '') {
      p.tavs_start_frame = p.start_frame ?? 0;
    }
    if (p.tavs_end_frame === undefined || p.tavs_end_frame === null || p.tavs_end_frame === '') {
      p.tavs_end_frame = p.end_frame ?? 10000;
    }
    if (p.tavs_interval_frame === undefined || p.tavs_interval_frame === null || p.tavs_interval_frame === '') {
      p.tavs_interval_frame = p.interval_frame ?? 1000;
    }
    if (!p.interface_dump) p.interface_dump = p.tavs_dump || p.dump_path || p.bop_dump || '';
    if (!p.interface_neighbor) p.interface_neighbor = p.tavs_neighbor || p.neighbor_path || '';
    if (!p.interface_out) p.interface_out = p.tavs_out || p.out_dir || p.bop_out || '';
    if (!p.interface_frame_source || p.interface_frame_source === 'auto') p.interface_frame_source = 'internal';
    if (!p.interface_frame_mode) p.interface_frame_mode = p.bop_frame_mode || 'interval';
    if (!p.interface_frame_list) p.interface_frame_list = p.bop_frame_list || p.tavs_dump_timestep || p.viz_frame_timestep || '';
    if (p.interface_start_frame === undefined || p.interface_start_frame === null || p.interface_start_frame === '') {
      p.interface_start_frame = p.start_frame ?? 0;
    }
    if (p.interface_end_frame === undefined || p.interface_end_frame === null || p.interface_end_frame === '') {
      p.interface_end_frame = p.end_frame ?? 10000;
    }
    if (p.interface_interval_frame === undefined || p.interface_interval_frame === null || p.interface_interval_frame === '') {
      p.interface_interval_frame = p.interval_frame ?? 1000;
    }
    p.interface_mode = 'structure_pair';
    if (!p.interface_pair_preset) p.interface_pair_preset = 'fcc_hcp';
    if (!p.interface_component_count) p.interface_component_count = 1;
    if (!p.active_viz_dir && p.viz_dir) p.active_viz_dir = p.viz_dir;
    if (!p.viz_dir) p.viz_dir = p.active_viz_dir || p.tavs_out || p.out_dir || '';
  }
};

window.waitForAnalysisTask = async (kind, handlers = {}) => {
  const api = window.AppState.getApi();
  const intervalMs = handlers.intervalMs || 500;
  let lastLogCount = 0;
  if (!api || !api.get_analysis_status) {
    return { success: false, message: 'Analysis status API is not available.' };
  }
  for (;;) {
    const status = await api.get_analysis_status();
    const logs = Array.isArray(status.logs) ? status.logs : [];
    const newLogs = logs.slice(lastLogCount);
    lastLogCount = logs.length;
    if (typeof handlers.onStatus === 'function') {
      handlers.onStatus(status, newLogs);
    }
    const statusKind = String(status.kind || '');
    const matchesKind = !kind || !statusKind || statusKind === kind;
    if (!status.running && matchesKind) {
      return status.result || {
        success: status.status === 'completed',
        cancelled: Boolean(status.cancelled),
        message: status.message || '',
        output_dir: status.output_dir || ''
      };
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
};

const NAV_ICONS = {
  data: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="1.5" y="1.5" width="5" height="5" rx="1"/><rect x="9.5" y="1.5" width="5" height="5" rx="1"/><rect x="1.5" y="9.5" width="5" height="5" rx="1"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/></svg>`,
  bop: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M8 1.5L13.5 4.75V11.25L8 14.5L2.5 11.25V4.75Z"/><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none"/></svg>`,
  tavs: `<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><circle cx="2.5" cy="2.5" r="1.4"/><circle cx="8" cy="2.5" r="1.4"/><circle cx="13.5" cy="2.5" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="13.5" cy="8" r="1.4"/><circle cx="2.5" cy="13.5" r="1.4"/><circle cx="8" cy="13.5" r="1.4"/><circle cx="13.5" cy="13.5" r="1.4"/><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 1.5"/></svg>`,
  interface: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M1 5.5L8 2.5L15 5.5L8 8.5Z"/><path d="M1 10.5L8 13.5L15 10.5"/><line x1="8" y1="8.5" x2="8" y2="13.5" stroke-width="1"/></svg>`,
  workflow: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3.5h3.5M3 8h5M3 12.5h3.5"/><path d="M10 3.5h3M10 8h3M10 12.5h3"/><path d="M8 3.5h.01M8 8h.01M8 12.5h.01"/></svg>`,
  viz: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M8 1L14.5 4.75V11.25L8 15L1.5 11.25V4.75Z"/><path d="M8 1V15" stroke-opacity="0.45" stroke-width="1"/><path d="M1.5 4.75L8 8.5L14.5 4.75" stroke-opacity="0.45" stroke-width="1"/></svg>`,
  settings: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="2.25"/><path d="M8 1.5V3.5M8 12.5V14.5M1.5 8H3.5M12.5 8H14.5M3.4 3.4L4.8 4.8M11.2 11.2L12.6 12.6M12.6 3.4L11.2 4.8M4.8 11.2L3.4 12.6"/></svg>`,
};

const moduleRegistry = [
  { id: 'data', name: '项目总览', icon: NAV_ICONS.data, module: window.DataModule },
  { id: 'bop', name: 'BOP 结构识别', icon: NAV_ICONS.bop, module: window.BopModule },
  { id: 'tavs', name: 'TAVS 空位分析', icon: NAV_ICONS.tavs, module: window.TavsModule },
  { id: 'interface', name: '界面标定', icon: NAV_ICONS.interface, module: window.InterfaceModule },
  { id: 'workflow', name: '快速工作流', icon: NAV_ICONS.workflow, module: window.WorkflowModule },
  { id: 'viz', name: '3D 分析视图', icon: NAV_ICONS.viz, module: window.VizModule },
  { id: 'settings', name: '设置', icon: NAV_ICONS.settings, module: window.SettingsModule },
];

const NAV_LABELS = {
  data: '项目总览',
  bop: 'BOP 结构识别',
  tavs: 'TAVS 空位分析',
  interface: '界面标定',
  workflow: '快速工作流',
  viz: '3D 分析视图',
  settings: '设置',
};

function initSidebar() {
  const sidebar = document.getElementById('sidebar');
  const mobileNav = document.getElementById('mobile-nav');
  sidebar.innerHTML = '';
  if (mobileNav) mobileNav.innerHTML = '';
  
  moduleRegistry.forEach(m => {
    const navName = NAV_LABELS[m.id] || m.name;
    const item = document.createElement('button');
    item.className = 'nav-item';
    item.id = `nav-${m.id}`;
    item.type = 'button';
    item.setAttribute('aria-label', navName);
    item.innerHTML = `
      <span class="nav-icon">${m.icon}</span>
      <span class="nav-label">${navName}</span>
    `;
    item.onclick = () => switchModule(m.id);
    sidebar.appendChild(item);

    if (mobileNav) {
      const mobileItem = document.createElement('button');
      mobileItem.className = 'mobile-nav-item';
      mobileItem.id = `mobile-nav-${m.id}`;
      mobileItem.type = 'button';
      mobileItem.dataset.moduleId = m.id;
      mobileItem.innerHTML = `
        <span class="mobile-nav-icon">${m.icon}</span>
        <span>${navName}</span>
      `;
      mobileItem.onclick = () => switchModule(m.id);
      mobileNav.appendChild(mobileItem);
    }
  });
}

async function switchModule(id) {
  if (AppState.activeModule === id) return;
  
  // Hide current module. Views are cached so running analyses keep their
  // logs, progress, charts, and transient result DOM when the user navigates.
  if (AppState.activeModule) {
    const currentReg = moduleRegistry.find(m => m.id === AppState.activeModule);
    if (currentReg && currentReg.module && currentReg.module.onHide) {
      currentReg.module.onHide();
    }
    const currentView = document.getElementById(`view-${AppState.activeModule}`);
    if (currentView) currentView.classList.remove('active');
    const currentNav = document.getElementById(`nav-${AppState.activeModule}`);
    if (currentNav) {
      currentNav.classList.remove('active');
      currentNav.removeAttribute('aria-current');
    }
    const currentMobileNav = document.getElementById(`mobile-nav-${AppState.activeModule}`);
    if (currentMobileNav) {
      currentMobileNav.classList.remove('active');
      currentMobileNav.removeAttribute('aria-current');
    }
  }

  AppState.activeModule = id;
  document.body.dataset.activeModule = id;
  
  // Update nav
  const newNav = document.getElementById(`nav-${id}`);
  if (newNav) {
    newNav.classList.add('active');
    newNav.setAttribute('aria-current', 'page');
  }
  const newMobileNav = document.getElementById(`mobile-nav-${id}`);
  if (newMobileNav) {
    newMobileNav.classList.add('active');
    newMobileNav.setAttribute('aria-current', 'page');
    newMobileNav.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  // Render new module
  const targetReg = moduleRegistry.find(m => m.id === id);
  const mainContent = document.getElementById('main-content');
  
  if (targetReg && targetReg.module) {
    let view = document.getElementById(`view-${id}`);
    const isFirstRender = !view;
    if (!view && targetReg.module.render) {
      view = document.createElement('div');
      view.className = 'module-view';
      view.id = `view-${id}`;
      view.innerHTML = targetReg.module.render();
      mainContent.appendChild(view);
    }
    if (view) view.classList.add('active');
    if (isFirstRender && targetReg.module.init) {
      // Need a slight delay for DOM to be ready if render() just returned string
      setTimeout(() => {
        targetReg.module.init();
        if (targetReg.module.onShow) targetReg.module.onShow();
      }, 0);
    } else if (!isFirstRender && targetReg.module.onShow) {
      setTimeout(() => targetReg.module.onShow(), 0);
    }
  } else {
    mainContent.innerHTML = `<div class="card">Module ${id} not found or not implemented yet.</div>`;
  }
}

function createPreviewApi() {
  const emptyResult = { success: false, message: '浏览器预览模式未连接后端。' };
  return {
    async get_defaults() { return {}; },
    async get_compute_status() { return { success: true, runtime_cpu_usage: '预览', runtime_memory_usage: '预览' }; },
    async load_config() { return {}; },
    async save_config() { return { success: true }; },
    async select_dump_path() { return ''; },
    async select_dump_file() { return ''; },
    async select_dump_dir() { return ''; },
    async select_output_dir() { return ''; },
    async select_project_dir() { return ''; },
    async select_file() { return ''; },
    async create_project() { return emptyResult; },
    async open_project() { return emptyResult; },
    async get_current_project() { return emptyResult; },
    async prepare_output_dir() { return emptyResult; },
    async inspect_input_path(path, expectedRole = '') {
      return {
        path,
        expected_role: expectedRole,
        detected_role: 'unknown',
        detected_format: 'unknown',
        status: path ? 'warning' : 'invalid',
        errors: path ? [] : ['Path is empty.'],
        warnings: path ? ['Preview mode is not connected to the backend.'] : [],
        metadata: {}
      };
    },
    async register_input_file() { return emptyResult; },
    async inspect_input_files() { return emptyResult; },
    async start_analysis() { return emptyResult; },
    async start_tavs_analysis() { return emptyResult; },
    async start_interface_classification() { return emptyResult; },
    async start_workflow() { return emptyResult; },
    async get_analysis_status() {
      return {
        success: true,
        running: false,
        kind: '',
        status: 'idle',
        progress_done: 0,
        progress_total: 0,
        progress_pct: 0,
        logs: [],
        result: null
      };
    },
    async cancel_analysis() { return { success: true, message: '预览模式无运行任务。' }; },
    async run_tavs() { return emptyResult; },
    async run_interface_classification() { return emptyResult; },
    async open_output_dir() { return { success: false }; },
    async save_image_export() { return emptyResult; },
    async read_json_file() { return emptyResult; },
    async scan_frames() { return { success: true, frames: [] }; },
    async scan_dump_frames() { return { success: true, frames: [], count: 0 }; },
    async get_project_summary() { return { success: true, projects: [], history: [] }; },
    async scan_result_manifests() { return { success: true, manifests: [] }; },
    async load_result_manifest() { return emptyResult; },
    async scan_viz_frames() { return { success: true, frames: [] }; },
    async list_viz_frames() { return { success: true, frames: [] }; },
    async load_viz_frame() { return { success: false, message: '预览模式未加载帧数据。' }; },
    async load_scene_snapshot() { return { success: false }; },
    async load_tavs_cages() { return { success: false, cages: [] }; },
    async generate_viz_xyz_by_criteria() { return { success: false, groups: [] }; },
    async find_tavs_json() { return ''; },
  };
}

// Ensure API is ready before initializing. A local browser preview gets a
// minimal no-op API so layout QA can run without the PyWebView bridge.
function waitForApi(callback, attempts = 0) {
  if (window.pywebview && window.pywebview.api) {
    callback();
  } else if (attempts >= 20) {
    window.pywebview = window.pywebview || {};
    window.pywebview.api = createPreviewApi();
    document.body.dataset.previewApi = 'true';
    callback();
  } else {
    setTimeout(() => waitForApi(callback, attempts + 1), 100);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  waitForApi(async () => {
    initSidebar();
    await AppState.loadConfig();
    switchModule('data'); // Default module
  });
});
