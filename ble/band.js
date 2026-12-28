import { SERVICE, RX, TX, CMD, TODAY, decode, StepCollector, HrLogCollector, stepsDay, hrLogDay } from "./protocol.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Events: state {state}, battery, steps, hr, hr-stopped {reason} */
export class Band extends EventTarget {
  constructor(bluetooth) {
    super();
    this.bluetooth = bluetooth;
    this.waiters = new Set();
    this.queue = Promise.resolve();
    this.measuring = false;
    this.wanted = false;
  }
  emit(type, detail = {}) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  async choose() {
    const device = await this.bluetooth.requestDevice({
      filters: [{ namePrefix: "HK50" }],
      optionalServices: [SERVICE],
    });
    if (device !== this.device) {
      this.device = device;
      device.addEventListener("gattserverdisconnected", () => this.onDrop());
    }
    this.wanted = true;
    this.emit("state", { state: "connecting" });
    try { await this.open(); }
    catch (e) { this.wanted = false; device.gatt.disconnect(); this.emit("state", { state: "idle" }); throw e; }
  }

  async open() {
    const server = await this.device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    this.rx = await service.getCharacteristic(RX);
    const tx = await service.getCharacteristic(TX);
    if (tx !== this.tx) {
      this.tx = tx;
      tx.addEventListener("characteristicvaluechanged", (e) => {
        const v = e.target.value;
        const m = decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
        if (m) this.onMessage(m);
      });
    }
    await tx.startNotifications();
    this.emit("state", { state: "connected", name: this.device.name });
  }

  async onDrop() {
    if (this.measuring) this.endMeasure("dropped");
    if (!this.wanted || this.retrying) return;
    this.retrying = true;
    this.emit("state", { state: "reconnecting" });
    for (let i = 0; i < 3 && this.wanted; i++) {
      await wait(1000 * (i + 1));
      if (!this.wanted) break;
      try { await this.open(); this.retrying = false; return; } catch { /* try again */ }
    }
    this.retrying = false;
    const lost = this.wanted;
    this.wanted = false;
    this.emit("state", { state: lost ? "lost" : "idle" });
  }

  // Bluetooth allows one operation at a time, so writes go through a queue.
  send(p) {
    const job = this.queue.then(() => this.rx.writeValueWithoutResponse(p));
    this.queue = job.catch(() => {});
    return job;
  }

  onMessage(m) {
    for (const w of [...this.waiters]) w(m);
    if (m.type !== "hr" || !this.measuring) return;
    this.lastHr = Date.now();
    if (m.error) {
      this.send(CMD.hrStop).catch(() => {});
      return this.endMeasure("no-contact");
    }
    this.emit("hr", m);
  }

  request(p, take, ms = 6000) {
    return new Promise((resolve, reject) => {
      const done = (fn, v) => { clearTimeout(timer); this.waiters.delete(w); fn(v); };
      const w = (m) => {
        if (m.type === "unsupported" && m.cmd === p[0]) return done(reject, new Error("unsupported"));
        const r = take(m); if (r) done(resolve, r);
      };
      const timer = setTimeout(() => done(reject, new Error("timeout")), ms);
      this.waiters.add(w);
      this.send(p).catch((e) => done(reject, e));
    });
  }

  async refresh() {
    this.emit("battery", await this.request(CMD.battery, (m) => m.type === "battery" && m));
    const c = new StepCollector();
    this.emit("steps", await this.request(CMD.stepsToday, (m) => m.type.startsWith("steps") && c.add(m)));
  }

  readBattery() { return this.request(CMD.battery, (m) => m.type === "battery" && m); }
  readToday() { return this.request(TODAY, (m) => m.type === "today" && m); }
  readSteps(daysAgo) {
    const c = new StepCollector();
    return this.request(stepsDay(daysAgo), (m) => m.type.startsWith("steps") && c.add(m));
  }
  readHrLog(date) {
    const c = new HrLogCollector();
    return this.request(hrLogDay(date), (m) => m.type === "hrlog" && c.add(m));
  }

  async startHr() {
    this.measuring = true;
    this.lastHr = Date.now();
    try { await this.send(CMD.hrStart); }
    catch (e) { this.endMeasure("dropped"); throw e; }
    // The band may end a session by itself: ask again once, then give up.
    let asked = false;
    clearInterval(this.watch);
    this.watch = setInterval(() => {
      const quiet = Date.now() - this.lastHr;
      if (quiet < 5000) asked = false;
      else if (!asked) { asked = true; this.send(CMD.hrStart).catch(() => {}); }
      else if (quiet > 12000) this.stopHr("silent");
    }, 1000);
  }

  async stopHr(reason = "user") {
    if (!this.measuring) return;
    this.endMeasure(reason);
    await this.send(CMD.hrStop).catch(() => {});
  }

  endMeasure(reason) {
    this.measuring = false;
    clearInterval(this.watch);
    this.emit("hr-stopped", { reason });
  }

  async disconnect() {
    this.wanted = false;
    await this.stopHr();
    this.device?.gatt.disconnect();
    this.emit("state", { state: "idle" });
  }
}
