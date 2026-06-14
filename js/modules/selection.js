/**
 * Selection Manager for 3Dmol visualization.
 * Handles selection logic separately from UI.
 */
class SelectionState {
  /**
   * @param {Array} frameAtomData - Array of atom objects {id, type, q6, cluster...}
   */
  constructor(frameAtomData = []) {
    this.atoms = frameAtomData;
    this.selectedIds = new Set(); // Stores atom IDs (1-based from dump typically)
    this._allSelected = false;
    this._virtualCount = null;
    this.atomMap = null;
    this.selectedObject = null;
  }

  // --- Core Selection Commands ---

  resetVirtual() {
    this._virtualCount = null;
    return this;
  }

  selectAll() {
    this.resetVirtual();
    this._allSelected = true;
    this.selectedIds.clear();
    return this;
  }

  clear() {
    this.resetVirtual();
    this._allSelected = false;
    this.selectedIds.clear();
    this.selectedObject = null;
    return this;
  }

  selectObject(object = null, atomIds = []) {
    this.clear();
    this.selectedObject = object;
    if (Array.isArray(atomIds) && atomIds.length) {
      atomIds.forEach(id => this.selectedIds.add(id));
    } else if (object && Array.isArray(object.atomIds)) {
      object.atomIds.forEach(id => this.selectedIds.add(id));
    } else if (object && Array.isArray(object.atom_ids)) {
      object.atom_ids.forEach(id => this.selectedIds.add(id));
    }
    return this;
  }

  getSelectedObject() {
    return this.selectedObject;
  }

  setVirtualCount(count) {
    this._allSelected = false;
    this.selectedIds.clear();
    this._virtualCount = Math.max(0, Number(count) || 0);
    return this;
  }

  selectByStructure(types = []) {
    this.resetVirtual();
    this._allSelected = false;
    this.atoms.forEach(a => {
      if (types.includes(a.type)) this.selectedIds.add(a.id);
    });
    return this;
  }

  selectByCluster(clusterIds = []) {
    this.resetVirtual();
    this._allSelected = false;
    // Accepts array of numbers/strings or 'all'
    this.atoms.forEach(a => {
      if (clusterIds === 'all' && a.cluster && a.cluster !== '0' && a.cluster !== 0) {
        this.selectedIds.add(a.id);
      } else if (Array.isArray(clusterIds) && clusterIds.includes(String(a.cluster))) {
        this.selectedIds.add(a.id);
      }
    });
    return this;
  }

  selectByRange(field, min, max) {
    this.resetVirtual();
    this._allSelected = false;
    this.atoms.forEach(a => {
      const val = parseFloat(a[field]);
      if (!isNaN(val) && val >= min && val <= max) {
        this.selectedIds.add(a.id);
      }
    });
    return this;
  }

  // --- Set Operations ---

  invert(scope = 'frame') {
    this.resetVirtual();
    if (this._allSelected) {
      this._allSelected = false;
      this.selectedIds.clear();
      return this;
    }
    const current = new Set(this.selectedIds);
    this.selectedIds.clear();
    if (scope === 'frame') {
      this.atoms.forEach(a => {
        if (!current.has(a.id)) this.selectedIds.add(a.id);
      });
    }
    return this;
  }

  union(atomIds = []) {
    this.resetVirtual();
    if (this._allSelected) {
      atomIds.forEach(id => this.selectedIds.delete(id));
    } else {
      atomIds.forEach(id => this.selectedIds.add(id));
    }
    return this;
  }

  intersect(atomIds = []) {
    this.resetVirtual();
    const incoming = new Set(atomIds);
    if (this._allSelected) {
      this._allSelected = false;
      this.selectedIds = incoming;
      return this;
    }
    const newSelected = new Set();
    this.selectedIds.forEach(id => {
      if (incoming.has(id)) newSelected.add(id);
    });
    this.selectedIds = newSelected;
    return this;
  }

  subtract(atomIds = []) {
    this.resetVirtual();
    if (this._allSelected) {
      atomIds.forEach(id => this.selectedIds.add(id));
    } else {
      atomIds.forEach(id => this.selectedIds.delete(id));
    }
    return this;
  }

  // --- Queries ---

  getSelected() {
    if (this._allSelected) {
      const result = new Set();
      for (const atom of this.atoms) {
        if (!this.selectedIds.has(atom.id)) result.add(atom.id);
      }
      return result;
    }
    return this.selectedIds; // Set<id>
  }

  getCount() {
    if (this._virtualCount !== null) return this._virtualCount;
    if (this._allSelected) return Math.max(0, this.atoms.length - this.selectedIds.size);
    return this.selectedIds.size;
  }

  getTotalCount() {
    return this.atoms.length;
  }

  getSelectedAtoms() {
    const result = [];
    if (!this.atomMap) {
      this.atomMap = new Map();
      this.atoms.forEach(a => this.atomMap.set(a.id, a));
    }
    if (this._allSelected) {
      this.atoms.forEach(a => {
        if (!this.selectedIds.has(a.id)) result.push(a);
      });
    } else {
      this.selectedIds.forEach(id => {
        const a = this.atomMap.get(id);
        if (a) result.push(a);
      });
    }
    return result;
  }
}

// Export to window
window.SelectionState = SelectionState;
