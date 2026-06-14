class LayerManager {
  constructor(store) {
    this.store = store;
  }

  syncFromManifest(manifest) {
    if (!manifest) return;
    const layers = manifest.scene_layers || manifest.layers || [];
    layers.forEach(layer => {
      const id = layer.id || '';
      if (!id) return;
      this.store.setLayerState(id, {
        color: layer.color || window.VisualTheme.colors.layerFallback,
        opacity: Number(layer.opacity ?? 1),
        visible: layer.visible !== false
      });
    });
  }

  toggle(layerId, visible) {
    return this.store.setLayerState(layerId, { visible: Boolean(visible) });
  }

  setColor(layerId, color) {
    return this.store.setLayerState(layerId, { color });
  }

  setOpacity(layerId, opacity) {
    return this.store.setLayerState(layerId, { opacity: Number(opacity) });
  }

  isolate(layerId) {
    this.store.layers.forEach((layer, id) => {
      layer.visible = id === layerId || /\.atoms$/.test(id);
      if (id === layerId) layer.opacity = 1;
      else if (/\.atoms$/.test(id)) layer.opacity = 0.18;
    });
  }
}

window.LayerManager = LayerManager;
