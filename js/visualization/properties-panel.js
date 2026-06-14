class PropertiesPanel {
  constructor(store) {
    this.store = store;
  }

  rowsFor(info = null) {
    const source = info || this.store.selection.object || this.store.scene || {};
    return Object.entries(source).filter(([, value]) => {
      return value !== undefined && value !== null && value !== '' && typeof value !== 'function';
    });
  }

  render(info = null) {
    const rows = this.rowsFor(info);
    if (!rows.length) return '<div class="subtle">未选中对象。</div>';
    return rows.map(([key, value]) => {
      const text = Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value);
      return `<div><strong>${window.escapeHtml(key)}:</strong> ${window.escapeHtml(text)}</div>`;
    }).join('');
  }
}

window.PropertiesPanel = PropertiesPanel;
