const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const load = (file, context) =>
  vm.runInNewContext(fs.readFileSync(path.join(root, file), "utf8"), context);

const freshFeed = "https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=1";
const article = "https://science.nasa.gov/image-article/apod-example/";
const image = "https://assets.science.nasa.gov/example.jpg";
const basic = {
  date: "2026-12-03", title: "The Dragon’s Egg", media_type: "image",
  url: article, permalink: article, hdurl: image, post_id: 123,
  explanation: "A view of the nebula."
};

function frontend() {
  let module;
  function element(tagName) {
    return { tagName, children: [], style: {}, appendChild(child) { this.children.push(child); } };
  }
  load("MMM-DeepSpaceSignals.js", {
    Module: { register(name, definition) { module = definition; } },
    document: { createElement: element },
    window: { setTimeout() {} }
  });
  return module;
}

async function mirror(payload, options = {}) {
  const ui = frontend();
  const context = {
    module: { exports: {} },
    URL,
    console: { log() {}, error() {} },
    require(name) {
      if (name === "node_helper") return { create: definition => definition };
      if (name === "node-fetch") {
        return async (url, fetchOptions) => {
          assert.equal(url, options.url || freshFeed);
          assert.equal(fetchOptions.timeout, 10000);
          return {
            ok: !options.status,
            status: options.status,
            text: async () => options.raw ?? JSON.stringify(payload)
          };
        };
      }
      return {};
    }
  };
  load("node_helper.js", context);
  const helper = context.module.exports;
  helper.config = {
    sources: { apod: true, ...(options.sources || {}) },
    apiUrls: { apod: options.url || ui.defaults.apiUrls.apod }
  };
  ui.updateDom = () => {};
  helper.sendSocketNotification = (name, data) => ui.socketNotificationReceived(name, data);
  await helper.fetchAll();
  const dom = ui.getDom();
  const apod = dom.children.find(child => child.className === "dss-apod");
  return { ui, apod, img: apod?.children[0] };
}

test("default APOD Basic list renders the latest image, title and caption", async () => {
  const { img, apod } = await mirror([{ ...basic, date: "2026-12-01", hdurl: "https://example.com/older.jpg" }, basic]);
  assert.equal(img.src, image);
  assert.equal(img.alt, basic.title);
  assert.equal(apod.children[1].children[0].innerText, basic.explanation);
});

test("APOD Basic single-date override renders hdurl rather than the article", async () => {
  const { img } = await mirror(basic, { url: "https://science.nasa.gov/wp-json/wp/v2/apod-basic/261203" });
  assert.equal(img.src, image);
});

test("legacy override can still return a single object with a direct image URL", async () => {
  const { img } = await mirror(
    { date: basic.date, title: basic.title, url: image, media_type: "image" },
    { url: "https://example.com/custom-apod" }
  );
  assert.equal(img.src, image);
});

test("an image entry without hdurl does not render the article or an empty img element", async () => {
  assert.equal((await mirror({ ...basic, hdurl: null })).apod, undefined);
  assert.equal((await mirror({ ...basic, hdurl: "javascript:alert(1)" })).apod, undefined);
  const ui = frontend();
  ui.dataLoaded = true;
  ui.events = [];
  ui.apod = { media_type: "image", url: "" };
  assert.equal(ui.getDom().children.some(child => child.className === "dss-apod"), false);
});

test("a latest video does not fall back to yesterday’s image", async () => {
  const { apod } = await mirror([basic, { ...basic, date: "2026-12-04", media_type: "video" }]);
  assert.equal(apod, undefined);
});

test("empty, malformed, and unsuccessful APOD responses leave the module usable", async () => {
  for (const [payload, options] of [[[], {}], [null, { raw: "{not json" }], [null, { status: 503 }]]) {
    const { ui, apod } = await mirror(payload, options);
    assert.equal(ui.dataLoaded, true);
    assert.equal(apod, undefined);
  }
});

test("APOD can still be disabled", async () => {
  assert.equal((await mirror(basic, { sources: { apod: false } })).apod, undefined);
});

test("current NASA list and December 1 single-date responses render an image", {
  skip: process.env.APOD_LIVE_TEST !== "1"
}, async () => {
  const singleUrl = "https://science.nasa.gov/wp-json/wp/v2/apod-basic/261201";
  for (const url of [freshFeed, singleUrl]) {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    assert.equal(res.status, 200);
    const payload = await res.json();
    const row = Array.isArray(payload) ? payload[0] : payload;
    const { img } = await mirror(payload, { url });
    if (row.media_type === "image" && row.hdurl) {
      assert.equal(img.src, row.hdurl);
      const photo = await fetch(img.src, { method: "HEAD", signal: AbortSignal.timeout(10000) });
      assert.equal(photo.status, 200);
      assert.match(photo.headers.get("content-type"), /^image\//);
    } else {
      assert.equal(url, freshFeed, "December 1 should always be an image");
      assert.equal(img, undefined);
    }
  }
});
