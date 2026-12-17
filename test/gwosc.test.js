const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const load = (file, context) =>
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);

function mirror(fetch, override) {
  let ui;
  const element = () => ({ children: [], style: {}, appendChild(child) { this.children.push(child); } });
  load("MMM-DeepSpaceSignals.js", {
    Module: { register(name, definition) { ui = definition; } },
    document: { createElement: element }
  });
  const context = {
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    require(name) {
      if (name === "node_helper") return { create: definition => definition };
      if (name === "node-fetch") return fetch;
      return {};
    }
  };
  load("node_helper.js", context);
  const helper = context.module.exports;
  ui.config = { sources: { gravitational: true }, apiUrls: {
    gravitational: override ?? ui.defaults.apiUrls.gravitational
  } };
  ui.updateDom = () => {};
  helper.sendSocketNotification = (name, data) => ui.socketNotificationReceived(name, data);
  ui.sendSocketNotification = (name, config) => {
    assert.equal(name, "CONFIG");
    helper.config = config;
  };
  ui.start();
  return { helper, ui };
}

const GW250207 = {
  name: "GW250207_115645", gps: 1422964623.3, version: 2, catalog: "GWTC-6.0",
  default_parameters: [
    { name: "far", best: 0.00001 },
    { name: "network_matched_filter_snr", best: 48.3 }
  ]
};
const response = (data) => ({ ok: true, text: async () => JSON.stringify(data) });

test("default v2 feed delivers GW250207 once with UTC and catalog SNR, including in the display", async () => {
  const calls = [];
  const { helper, ui } = mirror(async (url, options) => {
    calls.push(url);
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, "https://gwosc.org/api/v2/event-versions");
    assert.equal(parsed.searchParams.get("lastver"), "true");
    assert.equal(parsed.searchParams.get("include-default-parameters"), "true");
    assert.equal(parsed.searchParams.get("pagesize"), "20");
    assert.equal(options.timeout, 10000);
    return response({ next: "https://gwosc.org/api/v2/event-versions?page=2", results: [
      { ...GW250207, version: 1, default_parameters: [{ name: "network_matched_filter_snr", best: 68.91 }] },
      GW250207,
      { name: "GW150914", gps: 1126259462.4, version: 1, default_parameters: [{ name: "far", best: 0.03 }] },
      { name: "invalid", gps: "not GPS", version: 1 },
      null
    ] });
  });
  await helper.fetchAll();
  assert.equal(calls.length, 1);
  assert.equal(ui.events.length, 2);
  assert.equal(ui.events[0].time, "2025-02-07T11:56:45.300Z");
  assert.equal(ui.events[0].intensity, "SNR 48.3");
  assert.equal(ui.events[1].time, "2015-09-14T09:50:45.400Z");
  assert.equal(ui.events[1].intensity, "SNR unavailable");
  const row = ui.getDom().children[0].children[1].children[0];
  assert.equal(row.children[2].innerText, "SNR 48.3");
});

test("legacy override still handles dated custom events and GWOSC uppercase GPS", async () => {
  const url = "https://example.test/legacy";
  const { helper, ui } = mirror(async (called) => {
    assert.equal(called, url);
    return response({ events: {
      original: { date: "2025-01-02T03:04:05Z", significance: 0.98 },
      [GW250207.name]: { GPS: GW250207.gps, snr: 69 },
      broken: null
    } });
  }, url);
  await helper.fetchAll();
  assert.equal(ui.events.length, 2);
  assert.equal(ui.events[0].intensity, 0.98);
  assert.equal(ui.events[1].time, "2025-02-07T11:56:45.300Z");
});

for (const [label, fetch] of [
  ["HTTP 429", async () => ({ ok: false, status: 429 })],
  ["malformed JSON", async () => ({ ok: true, text: async () => "not JSON" })],
  ["unexpected JSON", async () => response({ unrelated: [] })]
]) {
  test(label + " leaves the GW table empty without breaking DATA delivery", async () => {
    const { helper, ui } = mirror(fetch);
    await helper.fetchAll();
    assert.equal(ui.dataLoaded, true);
    assert.equal(ui.events.length, 0);
  });
}

test("live GWOSC default and GW250207", { skip: !process.env.GWOSC_LIVE_TEST }, async () => {
  const fetchWithTimeout = (url, { timeout }) => fetch(url, { signal: AbortSignal.timeout(timeout) });
  const latest = mirror(fetchWithTimeout);
  await latest.helper.fetchAll();
  assert.ok(latest.ui.events.length > 0 && latest.ui.events.length <= 20);
  assert.ok(latest.ui.events.some(event => /^SNR [\d.]+$/.test(event.intensity)));
  const url = new URL("https://gwosc.org/api/v2/event-versions?name-contains=GW250207&lastver=true&include-default-parameters=true");
  const single = mirror(fetchWithTimeout, url.href);
  await single.helper.fetchAll();
  const matching = single.ui.events.filter(event => event.url.includes(GW250207.name));
  assert.equal(matching.length, 1);
  assert.equal(matching[0].time, "2025-02-07T11:56:45.300Z");
  assert.match(matching[0].intensity, /^SNR [\d.]+$/);
});
