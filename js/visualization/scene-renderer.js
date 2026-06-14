class SceneRenderer {
  constructor(store) {
    this.store = store;
  }

  displayStyleForLayer(layer, baseRadius = 0.8) {
    const mode = this.store.displayMode || 'context';
    const selected = this.store.selection && this.store.selection.objectId === layer.id;
    let opacity = Number(layer.opacity ?? 1);
    let radius = baseRadius;
    if (mode === 'context' && selected) radius *= 1.25;
    if (mode === 'context' && !selected && this.store.selection.objectId) opacity = Math.min(opacity, 0.28);
    if (mode === 'isolate' && !selected && this.store.selection.objectId) opacity = 0.04;
    return { color: layer.color || window.VisualTheme.colors.layerFallback, opacity, radius };
  }
}

window.SceneRenderer = SceneRenderer;
