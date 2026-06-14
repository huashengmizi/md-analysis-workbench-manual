/**
 * Lightweight Canvas Chart Components
 */

class CanvasChartBase {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext('2d');
    this._width = 1;
    this._height = 1;
    this._pixelRatio = 1;
    this._hasSized = false;
    this._resizeFrame = null;

    this.resizeObserver = new ResizeObserver(() => this.scheduleResize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    this.themeObserver = new MutationObserver(() => this.render());
    this.themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  getTheme() {
    const scope = this.canvas.closest('.analysis-workbench') || document.body;
    const styles = getComputedStyle(scope);
    const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
    const fontFamily = read('--sans', styles.fontFamily || 'system-ui, sans-serif');
    return {
      bg: read('--chart-bg', read('--panel-2', '#f8fafc')),
      grid: read('--chart-grid', read('--border', '#e2e8f0')),
      axis: read('--chart-axis', read('--muted', '#64748b')),
      text: read('--text', '#1e293b'),
      muted: read('--muted', '#64748b'),
      accent: read('--accent', '#2563eb'),
      fontFamily
    };
  }

  font(size, weight = 500) {
    return `${weight} ${size}px ${this.getTheme().fontFamily}`;
  }

  scheduleResize() {
    if (this._resizeFrame !== null) return;
    const raf = window.requestAnimationFrame
      ? window.requestAnimationFrame.bind(window)
      : ((cb) => window.setTimeout(cb, 16));
    this._resizeFrame = raf(() => {
      this._resizeFrame = null;
      this.resize();
    });
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    const changed = !this._hasSized ||
      this._width !== width ||
      this._height !== height ||
      this._pixelRatio !== dpr ||
      this.canvas.width !== pixelWidth ||
      this.canvas.height !== pixelHeight;

    if (!changed) return;

    this._width = width;
    this._height = height;
    this._pixelRatio = dpr;
    this._hasSized = true;
    this.canvas.width = pixelWidth;
    this.canvas.height = pixelHeight;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  clearCanvas(theme) {
    this.ctx.clearRect(0, 0, this._width, this._height);
    this.ctx.fillStyle = theme.bg;
    this.ctx.fillRect(0, 0, this._width, this._height);
  }

  compactNumber(value) {
    const n = Number(value) || 0;
    if (Math.abs(n) >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (Math.abs(n) >= 1000) return `${Math.round(n / 100) / 10}k`;
    return `${Math.round(n)}`;
  }

  withAlpha(color, alpha) {
    if (!color || !color.startsWith('#')) return color;
    const hex = color.slice(1);
    const normalized = hex.length === 3
      ? hex.split('').map(ch => ch + ch).join('')
      : hex.padEnd(6, '0').slice(0, 6);
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  drawEmpty(message = '等待分析数据') {
    const theme = this.getTheme();
    this.clearCanvas(theme);
    const ctx = this.ctx;
    ctx.fillStyle = theme.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = this.font(12, 600);
    ctx.fillText(message, 16, 16);
  }

  destroy() {
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this.themeObserver) this.themeObserver.disconnect();
    if (this._resizeFrame !== null) {
      const caf = window.cancelAnimationFrame
        ? window.cancelAnimationFrame.bind(window)
        : window.clearTimeout.bind(window);
      caf(this._resizeFrame);
      this._resizeFrame = null;
    }
  }
}

window.StackedAreaChart = class StackedAreaChart extends CanvasChartBase {
  constructor(canvasElement, options = {}) {
    super(canvasElement);
    this.options = {
      series: options.series || [],
      yLabel: options.yLabel || 'Count',
      xLabel: options.xLabel || 'Timestep',
      mode: options.mode || 'count',
      visiblePoints: options.visiblePoints || 80,
      visibleMode: options.visibleMode || '',
      ...options
    };
    this.data = [];
    this.resize();
  }

  addPoint(x, values) {
    this.data.push({ x, values });
    this.render();
  }

  clear() {
    this.data = [];
    this.render();
  }

  setVisibleMode(mode = 'all') {
    this.options.visibleMode = mode;
    this.render();
  }

  totalFor(point) {
    return this.options.series.reduce((sum, series) => {
      return sum + Number(point.values[series.key] || 0);
    }, 0);
  }

  valueFor(point, series) {
    const raw = Number(point.values[series.key] || 0);
    if (this.options.mode === 'percentage') {
      const total = this.totalFor(point);
      return total > 0 ? (raw / total) * 100 : 0;
    }
    return raw;
  }

  yLabel(value) {
    if (this.options.mode === 'percentage') return `${Math.round(value)}%`;
    return this.compactNumber(value);
  }

  visibleData() {
    const mode = this.options.visibleMode || '';
    if (mode === 'all') return this.data;
    if (mode === 'half' || mode === 'third') {
      const divisor = mode === 'half' ? 2 : 3;
      const count = Math.max(1, Math.ceil(this.data.length / divisor));
      return this.data.slice(this.data.length - count);
    }
    const limit = Number(this.options.visiblePoints) || 0;
    if (limit > 0 && this.data.length > limit) {
      return this.data.slice(this.data.length - limit);
    }
    return this.data;
  }

  render() {
    const theme = this.getTheme();
    const ctx = this.ctx;
    const w = this._width;
    const h = this._height;
    this.clearCanvas(theme);

    if (!this.data.length) {
      this.renderEmptyFrame(theme);
      return;
    }

    const visibleData = this.visibleData();
    const padding = { top: 46, right: 22, bottom: 34, left: 54 };
    const chartW = Math.max(1, w - padding.left - padding.right);
    const chartH = Math.max(1, h - padding.top - padding.bottom);
    let minX = visibleData[0].x;
    let maxX = visibleData[visibleData.length - 1].x;
    if (minX === maxX) maxX = minX + 1;

    let maxY = this.options.mode === 'percentage' ? 100 : 0;
    if (this.options.mode !== 'percentage') {
      for (const point of visibleData) {
        maxY = Math.max(maxY, this.totalFor(point));
      }
      if (maxY === 0) maxY = 1;
    }

    const mapX = x => padding.left + ((x - minX) / (maxX - minX)) * chartW;
    const mapY = y => padding.top + chartH - (y / maxY) * chartH;

    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.axis;
    ctx.font = this.font(10, 600);

    const ySteps = this.options.mode === 'percentage' ? 4 : 5;
    for (let i = 0; i <= ySteps; i++) {
      const val = (maxY / ySteps) * i;
      const y = mapY(val);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();
      ctx.fillText(this.yLabel(val), padding.left - 8, y);
    }

    ctx.strokeStyle = theme.axis;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, padding.top + chartH);
    ctx.lineTo(w - padding.right, padding.top + chartH);
    ctx.stroke();

    const xTickLimit = Math.max(3, Math.min(7, Math.floor(chartW / 110) + 1, visibleData.length));
    const tickIndexes = [];
    if (visibleData.length <= xTickLimit) {
      visibleData.forEach((_, index) => tickIndexes.push(index));
    } else {
      for (let i = 0; i < xTickLimit; i++) {
        const index = Math.round((i / (xTickLimit - 1)) * (visibleData.length - 1));
        if (!tickIndexes.includes(index)) tickIndexes.push(index);
      }
    }
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.muted;
    ctx.font = this.font(10, 600);
    tickIndexes.forEach((index, tickIndex) => {
      const point = visibleData[index];
      const x = mapX(point.x);
      ctx.strokeStyle = tickIndex === 0 || tickIndex === tickIndexes.length - 1 ? theme.axis : theme.grid;
      ctx.beginPath();
      ctx.moveTo(x, padding.top + chartH);
      ctx.lineTo(x, padding.top + chartH + 5);
      ctx.stroke();
      ctx.textAlign = tickIndex === 0 ? 'left' : tickIndex === tickIndexes.length - 1 ? 'right' : 'center';
      ctx.fillText(String(point.x), x, padding.top + chartH + 8);
    });

    for (const series of this.options.series) {
      ctx.strokeStyle = this.withAlpha(series.color, 0.96);
      ctx.lineWidth = 2.2;
      ctx.beginPath();

      for (let i = 0; i < visibleData.length; i++) {
        const point = visibleData[i];
        const value = this.valueFor(point, series);
        const px = mapX(point.x);
        const py = mapY(value);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      const lastPoint = visibleData[visibleData.length - 1];
      ctx.fillStyle = series.color;
      ctx.beginPath();
      ctx.arc(mapX(lastPoint.x), mapY(this.valueFor(lastPoint, series)), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const latest = visibleData[visibleData.length - 1];
    const latestTotal = this.totalFor(latest);
    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'alphabetic';
    ctx.font = this.font(11, 700);
    ctx.textAlign = 'left';
    ctx.fillText(`${this.options.xLabel}: ${latest.x}`, padding.left, 18);
    ctx.textAlign = 'right';
    const windowText = this.data.length > visibleData.length ? `最近 ${visibleData.length} 帧` : `Total: ${this.compactNumber(latestTotal)}`;
    ctx.fillText(windowText, w - padding.right, 18);

    let legendX = padding.left;
    let legendY = 32;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = this.font(10, 700);

    for (const series of this.options.series) {
      const latestValue = this.valueFor(latest, series);
      const suffix = this.options.mode === 'percentage'
        ? ` ${latestValue >= 10 ? latestValue.toFixed(0) : latestValue.toFixed(1)}%`
        : '';
      const label = `${series.label}${suffix}`;
      const itemW = 16 + ctx.measureText(label).width + 12;
      if (legendX + itemW > w - padding.right && legendX > padding.left) {
        legendX = padding.left;
        legendY += 14;
      }
      ctx.fillStyle = series.color;
      ctx.fillRect(legendX, legendY - 4, 8, 8);
      ctx.fillStyle = theme.text;
      ctx.fillText(label, legendX + 12, legendY);
      legendX += itemW;
    }
  }

  renderEmptyFrame(theme) {
    const ctx = this.ctx;
    const w = this._width;
    const h = this._height;
    const padding = { top: 46, right: 22, bottom: 34, left: 54 };
    const chartW = Math.max(1, w - padding.left - padding.right);
    const chartH = Math.max(1, h - padding.top - padding.bottom);
    const maxY = this.options.mode === 'percentage' ? 100 : 1;
    const mapY = y => padding.top + chartH - (y / maxY) * chartH;
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.axis;
    ctx.font = this.font(10, 600);
    const ySteps = this.options.mode === 'percentage' ? 4 : 5;
    for (let i = 0; i <= ySteps; i++) {
      const val = (maxY / ySteps) * i;
      const y = mapY(val);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();
      ctx.fillText(this.yLabel(val), padding.left - 8, y);
    }
    ctx.strokeStyle = theme.axis;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, padding.top + chartH);
    ctx.lineTo(padding.left + chartW, padding.top + chartH);
    ctx.stroke();
  }
};

window.BarChart = class BarChart extends CanvasChartBase {
  constructor(canvasElement, options = {}) {
    super(canvasElement);
    this.options = { ...options };
    this.labels = [];
    this.values = [];
    this.colors = [];
    this.resize();
  }

  setData(labels, values, colors) {
    this.labels = labels;
    this.values = values;
    this.colors = colors;
    this.render();
  }

  render() {
    const theme = this.getTheme();
    const ctx = this.ctx;
    const w = this._width;
    const h = this._height;
    this.clearCanvas(theme);

    if (!this.labels.length) {
      this.drawEmpty();
      return;
    }

    const padding = { top: 24, right: 22, bottom: 42, left: 54 };
    const chartW = Math.max(1, w - padding.left - padding.right);
    const chartH = Math.max(1, h - padding.top - padding.bottom);
    let maxY = 1;
    for (const value of this.values) {
      maxY = Math.max(maxY, Number(value) || 0);
    }

    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.axis;
    ctx.font = this.font(10, 600);

    for (let i = 0; i <= 4; i++) {
      const val = (maxY / 4) * i;
      const y = padding.top + chartH - (val / maxY) * chartH;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();
      ctx.fillText(this.compactNumber(val), padding.left - 8, y);
    }

    const barWidth = Math.min(chartW / this.labels.length * 0.64, 44);
    const spacing = (chartW - (barWidth * this.labels.length)) / (this.labels.length + 1);
    ctx.font = this.font(11, 700);

    for (let i = 0; i < this.labels.length; i++) {
      const val = Number(this.values[i]) || 0;
      const barH = (val / maxY) * chartH;
      const x = padding.left + spacing + i * (barWidth + spacing);
      const y = padding.top + chartH - barH;

      ctx.fillStyle = this.withAlpha(this.colors[i] || theme.accent, 0.86);
      ctx.fillRect(x, y, barWidth, barH);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = theme.muted;
      ctx.fillText(this.labels[i], x + barWidth / 2, padding.top + chartH + 8);

      ctx.textBaseline = 'bottom';
      ctx.fillStyle = theme.text;
      ctx.fillText(this.compactNumber(val), x + barWidth / 2, y - 4);
    }
  }
};
