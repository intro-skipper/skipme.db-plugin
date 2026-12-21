import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setImmediate } from "node:timers/promises";
import test from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";

const bundle = await readFile(
  new URL("../../SkipMe.Db.Plugin/Configuration/skipme-index.js", import.meta.url),
  "utf8",
);
const emptyCounts = { Series: {}, Movies: {} };
const libraries = [{ Id: "library", Name: "Sample library", CollectionType: "movies" }];
const movies = { Items: [{ Id: "movie", Name: "Sample movie" }], TotalRecordCount: 1 };

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function flush() {
  await setImmediate();
  await setImmediate();
}

function config(enabled = false) {
  return {
    EnableIntroSkipperIntegration: enabled,
    DisabledSeriesIds: [],
    DisabledSeasonIds: ["disabled-season"],
    DisabledMovieIds: [],
    EnabledSpecialsSeasonIds: ["enabled-specials"],
    UnrelatedSetting: "preserved",
  };
}

async function fixture(t, options = {}) {
  const dom = new JSDOM('<div id="skipme-root"></div>', {
    url: "https://fixture.invalid/",
    runScripts: "outside-only",
    virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const loads = [];
  const saves = [];
  dom.window.ApiClient = {
    serverAddress: () => "https://fixture.invalid",
    accessToken: () => "",
    getPluginConfiguration: () => {
      const request = deferred();
      loads.push(request);
      return request.promise;
    },
    updatePluginConfiguration: (_id, value) => {
      const request = deferred();
      saves.push({ ...request, config: structuredClone(value) });
      return request.promise;
    },
  };
  dom.window.fetch = async (input) => {
    const url = new URL(input);
    let data;
    switch (url.pathname) {
      case "/Users/Me":
        data = { Id: "user" };
        break;
      case "/Users/user/Views":
        data = { Items: options.libraries ?? [] };
        break;
      case "/Library/VirtualFolders":
        data = [];
        break;
      case "/Items":
        data = await (options.items?.() ?? movies);
        break;
      case "/SkipMeDb/Segments/Counts":
        data = await (options.syncedCounts?.() ?? emptyCounts);
        break;
      case "/SkipMeDb/Share/Counts":
        data = await (options.shareCounts?.() ?? emptyCounts);
        break;
      default:
        throw new Error(`Unexpected fixture request: ${url.pathname}`);
    }
    return { ok: true, json: async () => data };
  };
  dom.window.eval(bundle);
  await flush();
  const byId = (id) => dom.window.document.getElementById(`skipme-${id}`);
  return {
    loads,
    saves,
    byId,
    remount: async () => {
      byId("root").dispatchEvent(new dom.window.Event("viewshow"));
      await flush();
    },
    unmount: () => byId("root").dispatchEvent(new dom.window.Event("viewhide")),
    load: async (value = config()) => {
      loads.at(-1).resolve(value);
      await flush();
    },
    clickSave: async () => {
      byId("save-btn").click();
      await flush();
    },
  };
}

test("an older config result cannot enable the new page before its own load", async (t) => {
  const page = await fixture(t);
  await page.remount();
  page.loads[0].resolve(config(true));
  await flush();
  assert.equal(page.byId("save-btn").disabled, true);
  assert.equal(page.byId("intro-skipper-integration").disabled, true);
  assert.equal(page.byId("intro-skipper-integration").checked, false);
  assert.equal(page.byId("loading").style.display, "");
});

test("an older result cannot overwrite current settings or unsaved opt-in", async (t) => {
  const page = await fixture(t);
  await page.remount();
  await page.load();
  page.byId("intro-skipper-integration").checked = true;
  const oldConfig = config();
  oldConfig.DisabledSeasonIds = ["stale-season"];
  page.loads[0].resolve(oldConfig);
  await flush();
  assert.equal(page.byId("intro-skipper-integration").checked, true);
  await page.clickSave();
  await page.load();
  assert.equal(page.saves[0].config.EnableIntroSkipperIntegration, true);
  assert.deepEqual(page.saves[0].config.DisabledSeasonIds, ["disabled-season"]);
});

test("an older initialization failure cannot change the new page's loading UI", async (t) => {
  const page = await fixture(t);
  await page.remount();
  page.loads[0].reject(new Error("old load failed"));
  await flush();
  assert.equal(page.byId("error").style.display, "none");
  assert.equal(page.byId("loading").style.display, "");
  assert.equal(page.byId("save-btn").disabled, true);
});

test("unmount invalidates a pending initialization without needing a remount", async (t) => {
  const page = await fixture(t);
  page.unmount();
  await page.load(config(true));
  assert.equal(page.byId("intro-skipper-integration").checked, false);
  assert.equal(page.byId("save-btn").disabled, true);
});

test("an older library response cannot replace the current page's sections", async (t) => {
  const oldItems = deferred();
  let itemRequests = 0;
  const page = await fixture(t, {
    libraries,
    items: () => itemRequests++ === 0 ? oldItems.promise : movies,
  });
  await page.load();
  await page.remount();
  await page.load();
  assert.match(page.byId("library-sections").textContent, /Sample movie/);
  oldItems.resolve({ Items: [{ Id: "old", Name: "Stale movie" }], TotalRecordCount: 1 });
  await flush();
  assert.match(page.byId("library-sections").textContent, /Sample movie/);
  assert.doesNotMatch(page.byId("library-sections").textContent, /Stale movie/);
});

test("a save waiting for configuration cannot submit after remount", async (t) => {
  const page = await fixture(t);
  await page.load();
  page.byId("intro-skipper-integration").checked = true;
  await page.clickSave();
  const oldSaveLoad = page.loads.at(-1);
  await page.remount();
  await page.load();
  oldSaveLoad.resolve(config());
  await flush();
  assert.equal(page.saves.length, 0);
  assert.equal(page.byId("status").textContent, "");
});

for (const outcome of ["success", "failure"]) {
  test(`an older save ${outcome} cannot update the new page`, async (t) => {
    const page = await fixture(t);
    await page.load();
    await page.clickSave();
    await page.load();
    assert.equal(page.saves.length, 1);
    await page.remount();
    await page.load();
    await page.clickSave();
    assert.equal(page.byId("status").textContent, "Saving…");
    if (outcome === "success") page.saves[0].resolve();
    else page.saves[0].reject(new Error("old save failed"));
    await flush();
    assert.equal(page.byId("status").textContent, "Saving…");
    assert.equal(page.byId("save-btn").disabled, true);
    assert.equal(page.byId("intro-skipper-integration").disabled, true);
  });
}

for (const kind of ["syncedCounts", "shareCounts"]) {
  test(`an older ${kind} response cannot replace the current page's badges`, async (t) => {
    const oldCounts = deferred();
    let requests = 0;
    const page = await fixture(t, {
      libraries,
      [kind]: () => requests++ === 0 ? oldCounts.promise : { Series: {}, Movies: { movie: 7 } },
    });
    await page.load();
    await page.remount();
    await page.load();
    if (kind === "shareCounts") page.byId("tab-share").click();
    assert.match(page.byId("library-sections").textContent, /7/);
    oldCounts.resolve({ Series: {}, Movies: { movie: 99 } });
    await flush();
    assert.match(page.byId("library-sections").textContent, /7/);
    assert.doesNotMatch(page.byId("library-sections").textContent, /99/);
  });
}

test("the current page can opt in, save unrelated fields, and reload its choice", async (t) => {
  const page = await fixture(t);
  await page.load();
  assert.equal(page.byId("intro-skipper-integration").checked, false);
  page.byId("intro-skipper-integration").checked = true;
  await page.clickSave();
  await page.load();
  assert.deepEqual(page.saves[0].config, config(true));
  page.saves[0].resolve();
  await flush();
  assert.match(page.byId("status").textContent, /Restart Jellyfin/);
  assert.equal(page.byId("save-btn").disabled, false);
  assert.equal(page.byId("intro-skipper-integration").disabled, false);
  await page.remount();
  await page.load(page.saves[0].config);
  assert.equal(page.byId("intro-skipper-integration").checked, true);
  page.byId("tab-share").click();
  assert.equal(page.byId("integration").style.display, "none");
});
