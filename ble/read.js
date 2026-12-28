// Reads battery, 7 days of steps and stored heart rate from an HK50 band over Web Bluetooth (read-only).
import { Band } from "./band.js";

const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const code = (c) => new Error(c);
let band = null;

/** A band this browser already has permission for, where Chrome supports asking. */
export async function known(bluetooth = navigator.bluetooth) {
  try { return (await bluetooth.getDevices()).find((d) => d.name?.startsWith("HK50")) ?? null; }
  catch { return null; }
}

// Chrome can refuse to connect to a remembered device until it has heard from it.
async function seen(device) {
  if (!device.watchAdvertisements) return;
  const stop = new AbortController();
  await new Promise((done) => {
    const t = setTimeout(done, 15000);
    device.addEventListener("advertisementreceived", () => { clearTimeout(t); done(); }, { once: true });
    device.watchAdvertisements({ signal: stop.signal }).catch(() => { clearTimeout(t); done(); });
  });
  stop.abort();
}

/** With no device, Chrome shows its chooser, so call it from a click. Returns { device, text }. */
export async function read(device, bluetooth = navigator.bluetooth) {
  band ??= new Band(bluetooth);
  try {
    if (!device) await band.choose();
    else {
      if (band.device !== device) {
        band.device = device;
        device.addEventListener("gattserverdisconnected", () => band.onDrop());
        await seen(device);
      }
      band.wanted = true;
      await band.open();
    }
  } catch (e) {
    band.wanted = false;
    throw code(e.name === "NotFoundError" && !device ? "cancelled" : "not-found");
  }
  try {
    const battery = await band.readBattery(), now = await band.readToday(), days = {};
    for (let n = 0; n < 7; n++) {
      const t = new Date(), date = new Date(t.getFullYear(), t.getMonth(), t.getDate() - n);
      try {
        const s = await band.readSteps(n);
        if (s.date && s.date !== keyOf(date)) continue;
        const hr = await band.readHrLog(date);
        if (s.steps || hr.length) days[keyOf(date)] = { steps: s.steps, metres: s.metres, kcal: s.kcal, hours: s.hours, minutes: n ? null : now.minutes, hr };
      } catch (e) { if (!band.device.gatt.connected) throw e; }
    }
    return { device: band.device, text: JSON.stringify({ app: "HK50", v: 1, at: Date.now(), battery: battery.percent, goal: null, days }) };
  } finally {
    // Let go of the band so that its own app on the phone can connect.
    await band.disconnect();
  }
}
