class ResultTree {
  constructor(store) {
    this.store = store;
  }

  groupLayers() {
    const groups = {
      'Raw Atoms': [],
      'BOP Results': [],
      'TAVS Results': [],
      'Interface Results': [],
      'Shell Results': [],
      'Selection': []
    };
    this.store.layers.forEach(layer => {
      const moduleName = String(layer.sourceModule || '').toLowerCase();
      if (/\.atoms$/.test(layer.id)) groups['Raw Atoms'].push(layer);
      else if (moduleName === 'bop') groups['BOP Results'].push(layer);
      else if (moduleName === 'tavs') groups['TAVS Results'].push(layer);
      else if (moduleName === 'interface') groups['Interface Results'].push(layer);
      else if (moduleName === 'shell') groups['Shell Results'].push(layer);
      else groups.Selection.push(layer);
    });
    return groups;
  }
}

window.ResultTree = ResultTree;
