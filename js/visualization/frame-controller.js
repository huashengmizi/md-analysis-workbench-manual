class FrameController {
  constructor(store) {
    this.store = store;
    this.frames = [];
    this.playTimer = null;
  }

  setFrames(frames = []) {
    this.frames = Array.isArray(frames) ? frames : [];
    return this.frames;
  }

  currentIndex() {
    const timestep = this.store.currentFrame.timestep;
    const index = this.frames.findIndex(frame => String(frame.timestep ?? frame) === String(timestep));
    return index >= 0 ? index : 0;
  }

  next() {
    if (!this.frames.length) return null;
    const nextIndex = Math.min(this.frames.length - 1, this.currentIndex() + 1);
    return this.frames[nextIndex];
  }

  previous() {
    if (!this.frames.length) return null;
    const prevIndex = Math.max(0, this.currentIndex() - 1);
    return this.frames[prevIndex];
  }
}

window.FrameController = FrameController;
