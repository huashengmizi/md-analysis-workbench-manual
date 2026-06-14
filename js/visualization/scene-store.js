class SceneStore {
  constructor() {
    this.scene = null;
    this.manifests = [];
    this.layers = new Map();
    this.objects = new Map();
    this.frameBindings = [];
    this.currentFrame = { frameIndex: 0, timestep: null };
    this.selection = { type: 'Selection', objectId: '', atomIds: [] };
    this.displayMode = 'context';
  }

  setManifests(manifests = []) {
    this.manifests = Array.isArray(manifests) ? manifests : [];
    this.layers.clear();
    this.objects.clear();
    this.frameBindings = [];
    this.manifests.forEach(manifest => this.addManifest(manifest));
    return this;
  }

  addManifest(manifest = {}) {
    const moduleName = manifest.module || '';
    const layers = manifest.scene_layers || manifest.layers || [];
    layers.forEach(layer => {
      const id = layer.id || `${moduleName}.layer.${this.layers.size}`;
      this.layers.set(id, {
        id,
        name: layer.name || id,
        sourceModule: layer.sourceModule || moduleName,
        type: layer.type || layer.object_type || 'AtomGroup',
        color: layer.color || window.VisualTheme.colors.layerFallback,
        opacity: Number(layer.opacity ?? 1),
        visible: layer.visible !== false,
        selectable: layer.selectable !== false,
        count: Number(layer.count ?? layer.statistics?.count ?? 0),
        filter: layer.filter || layer.metadata?.filter || {},
        metadata: layer.metadata || {},
        statistics: layer.statistics || {},
        raw: layer
      });
    });

    (manifest.visual_objects || []).forEach(object => {
      if (!object || !object.id) return;
      this.objects.set(object.id, {
        ...object,
        sourceModule: object.sourceModule || moduleName,
        atomIds: Array.isArray(object.atomIds) ? object.atomIds : []
      });
    });

    (manifest.frame_bindings || []).forEach(binding => {
      this.frameBindings.push({ ...binding, sourceModule: moduleName });
    });
    if (!this.scene && manifest.scene) this.scene = manifest.scene;
    return this;
  }

  setFrame(frameIndex, timestep) {
    this.currentFrame = {
      frameIndex: Number(frameIndex || 0),
      timestep: timestep === undefined ? null : timestep
    };
    return this.currentFrame;
  }

  setLayerState(layerId, patch = {}) {
    const layer = this.layers.get(layerId);
    if (!layer) return null;
    Object.assign(layer, patch);
    return layer;
  }

  selectObject(objectOrId, atomIds = []) {
    const object = typeof objectOrId === 'string' ? this.objects.get(objectOrId) : objectOrId;
    if (!object) {
      this.selection = { type: 'Selection', objectId: '', atomIds: [] };
      return this.selection;
    }
    this.selection = {
      type: object.type || 'Selection',
      objectId: object.id || '',
      atomIds: Array.isArray(object.atomIds) ? object.atomIds : atomIds,
      object
    };
    return this.selection;
  }

  activeLayers() {
    const timestep = this.currentFrame.timestep;
    return Array.from(this.layers.values()).filter(layer => {
      if (!layer.visible) return false;
      const layerTs = layer.timestep ?? layer.raw?.timestep;
      return layerTs === undefined || layerTs === null || timestep === null || String(layerTs) === String(timestep);
    });
  }
}

window.SceneStore = SceneStore;
