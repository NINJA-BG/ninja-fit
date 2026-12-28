// HK50 / Colmi packets: 16 bytes, byte 15 = sum of bytes 0-14 mod 256.
export const SERVICE = "6e40fff0-b5a3-f393-e0a9-e50e24dcca9e";
export const RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
export const TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";

const sum = (b) => b.slice(0, 15).reduce((a, x) => a + x, 0) & 0xff;

export function packet(cmd, data = []) {
  const p = new Uint8Array(16);
  p[0] = cmd;
  p.set(data, 1);
  p[15] = sum(p);
  return p;
}

export const CMD = {
  battery: packet(0x03),
  stepsToday: packet(0x43, [0, 0x0f, 0, 0x5f, 1]),
  hrStart: packet(0x69, [1, 1]),
  hrStop: packet(0x6a, [1, 0, 0]),
};

export const stepsDay = (daysAgo) => packet(0x43, [daysAgo, 0x0f, 0, 0x5f, 1]);
export const TODAY = packet(0x48);

/** Stored heart rate of one day. The band wants local midnight written as if it were UTC. */
export function hrLogDay(date) {
  const t = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 1000;
  return packet(0x15, [t & 255, (t >> 8) & 255, (t >> 16) & 255, (t >> 24) & 255]);
}

const bcd = (b) => (b >> 4) * 10 + (b & 15);
const u24be = (b, i) => (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
const two = (n) => String(n).padStart(2, "0");
const u16 = (b, i) => b[i] | (b[i + 1] << 8);

/** Decode one notification. Returns null for damaged or unknown packets. */
export function decode(b) {
  if (b.length !== 16 || sum(b) !== b[15]) return null;
  if (b[0] & 0x80 && b[1] === 0xee) return { type: "unsupported", cmd: b[0] & 0x7f };
  if (b[0] === 0x15) return { type: "hrlog", part: b[1], bytes: b };
  if (b[0] === 0x48)
    return { type: "today", steps: u24be(b, 1), kcal: u24be(b, 7) / 1000, metres: u24be(b, 10), minutes: (b[13] << 8) | b[14] };
  if (b[0] === 0x03) return { type: "battery", percent: b[1], charging: b[2] !== 0 };
  if (b[0] === 0x69 && b[1] === 1)
    return { type: "hr", error: b[2], bpm: b[3], beatMs: u16(b, 6) };
  if (b[0] === 0x43) {
    if (b[1] === 0xff) return { type: "steps-none" };
    if (b[1] === 0xf0) return { type: "steps-head", caloriesTimesTen: b[3] === 1 };
    return {
      type: "steps-row",
      date: `20${two(bcd(b[1]))}-${two(bcd(b[2]))}-${two(bcd(b[3]))}`,
      hour: Math.floor(b[4] / 4),
      calories: u16(b, 7),
      steps: u16(b, 9),
      metres: u16(b, 11),
      last: b[5] === b[6] - 1,
    };
  }
  return null;
}

/** Collects step packets; add() returns the day's totals once complete. */
export class StepCollector {
  rows = [];
  scale = 1;
  add(m) {
    if (m.type === "steps-head") {
      this.rows = [];
      this.scale = m.caloriesTimesTen ? 10 : 1;
      return null;
    }
    if (m.type === "steps-row") this.rows.push(m);
    if (m.type !== "steps-none" && !m.last) return null;
    const hours = Array(24).fill(0), kcalHours = Array(24).fill(0);
    let steps = 0, metres = 0, calories = 0;
    for (const r of this.rows) {
      if (r.hour < 24) {
        hours[r.hour] += r.steps;
        kcalHours[r.hour] += (r.calories * this.scale) / 1000;
      }
      steps += r.steps;
      metres += r.metres;
      calories += r.calories * this.scale;
    }
    return { date: this.rows[0]?.date ?? null, steps, metres, kcal: calories / 1000, hours, kcalHours };
  }
}

/** Collects stored heart rate; add() returns [{ minute, bpm }] once complete. */
export class HrLogCollector {
  add({ part, bytes }) {
    if (part === 0xff) return [];
    if (part === 0) {
      this.count = bytes[2];
      this.step = bytes[3];
      this.points = [];
      return null;
    }
    if (!this.points) return null;
    const first = part === 1;
    const from = first ? 0 : 9 + (part - 2) * 13;
    bytes.slice(first ? 6 : 2, 15).forEach((bpm, i) => {
      const minute = (from + i) * this.step;
      if (bpm && minute < 1440) this.points.push({ minute, bpm });
    });
    return part === this.count - 1 ? this.points : null;
  }
}
