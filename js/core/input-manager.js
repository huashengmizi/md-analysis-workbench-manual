window.InputManager = {
  roleParamKeys: {
    dump: ['dump_path', 'bop_dump', 'tavs_dump', 'interface_dump'],
    bop_dump: ['dump_path', 'bop_dump'],
    tavs_dump: ['dump_path', 'tavs_dump'],
    interface_dump: ['interface_dump'],
    neighbor: ['neighbor_path', 'tavs_neighbor'],
    output_dir: ['out_dir'],
    bop_output_dir: ['out_dir', 'bop_out'],
    tavs_output_dir: ['tavs_out'],
    interface_output_dir: ['interface_out'],
    result_dir: ['viz_dir', 'active_viz_dir', 'out_dir'],
    tavs_cages_json: ['active_cages_json']
  },

  normalizeRole(role) {
    return String(role || 'file').trim() || 'file';
  },

  expectedRole(role) {
    const normalized = this.normalizeRole(role);
    if (normalized.endsWith('_output_dir')) return 'output_dir';
    if (normalized.endsWith('_dump')) return 'dump';
    if (normalized === 'bop_output_dir' || normalized === 'tavs_output_dir') return 'output_dir';
    if (normalized === 'interface_output_dir') return 'output_dir';
    return normalized;
  },

  ensureStore() {
    if (!window.AppState.params.inputs) {
      window.AppState.params.inputs = {};
    }
    return window.AppState.params.inputs;
  },

  setPathForRole(role, path) {
    const keys = this.roleParamKeys[this.normalizeRole(role)] || [];
    keys.forEach(key => {
      window.AppState.params[key] = path;
    });
  },

  statusLabel(input) {
    if (!input) return '未选择输入';
    const role = input.detected_role || 'unknown';
    const frames = input.metadata && input.metadata.frame_count !== undefined
      ? `，${input.metadata.frame_count} 帧`
      : '';
    if (input.status === 'invalid') {
      const reason = (input.errors || [])[0] || '输入无效';
      return `输入无效：${reason}`;
    }
    if (input.status === 'warning') {
      const warning = (input.warnings || [])[0] || '需要确认';
      return `已识别为 ${role}${frames}；${warning}`;
    }
    return `已识别为 ${role}${frames}`;
  },

  async inspect(role, path, options = {}) {
    const api = window.AppState.getApi();
    if (!api || !api.inspect_input_path) {
      return {
        path,
        expected_role: this.expectedRole(role),
        detected_role: 'unknown',
        detected_format: 'unknown',
        status: path ? 'warning' : 'invalid',
        errors: path ? [] : ['Path is empty.'],
        warnings: path ? ['Input inspection API is not available.'] : [],
        metadata: {}
      };
    }
    return api.inspect_input_path(
      path,
      options.expectedRole || this.expectedRole(role),
      options.maxFrames || 100,
      options.frameSource || 'internal'
    );
  },

  async register(role, path, options = {}) {
    const normalizedRole = this.normalizeRole(role);
    const input = await this.inspect(normalizedRole, path, options);
    const store = this.ensureStore();
    store[normalizedRole] = input;
    if (path) this.setPathForRole(normalizedRole, path);
    window.AppState.normalizePathAliases();
    return input;
  },

  current(role) {
    const store = this.ensureStore();
    return store[this.normalizeRole(role)] || null;
  }
};
