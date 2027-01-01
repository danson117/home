"use strict";
// Node + Playwright, disposable browser profile. Only static files, no live sync.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const live = process.argv.includes("--live");
const base = live ? "https://danson117-github-io.vercel.app" : "http://127.0.0.1:8080";
const root = path.resolve(__dirname, "..");
const assets = ["/Alpha_Learn.html", "/alpha-heart/client.js", "/alpha-heart/setup.js", "/family/hx-shared-sync.js"];
const saved = "我原本嘅課文。\n堤壩\n一絲不苟\n留低空行。\n\n完成。";
const customKey = "alpha-dictate-text";
const oldBatch = "alpha-dictate-passage-batch";
const seed = { [customKey]: saved, [oldBatch]: "earlier-batch", "alpha-hum-v36": "untouched",
  "alpha-dictate-box-h": "181", "alpha-dictate-box-mode": "user", "alpha-dictate-box-sig": saved,
  "learn-dictate-times": "1" };
const out = path.join(require("node:os").tmpdir(), "alpha-dictate-" + (live ? "live" : "local"));
fs.mkdirSync(out, { recursive: true });

async function run(browser, initial, full) {
  const ctx = await browser.newContext({ hasTouch:true, isMobile:true, serviceWorkers:"block",
    viewport: full ? {width:768,height:1024} : {width:390,height:844}, locale:"zh-HK" });
  try {
    await ctx.route("**/*", route => {
      const u = new URL(route.request().url());
      if (u.origin !== base || !assets.includes(u.pathname) || route.request().method() !== "GET") return route.abort();
      return live ? route.continue() : route.fulfill({path:path.join(root,u.pathname)});
    });
    await ctx.addInitScript(initial => {
      if (window.top !== window) return;
      if (!sessionStorage.getItem("seeded")) {
        Object.entries(initial).forEach(([k,v])=>localStorage.setItem(k,v));
        sessionStorage.setItem("seeded","yes");
      }
      window.calls = [];
      window.speechSynthesis.getVoices = () => [];
      window.speechSynthesis.speak = u => {
        if (!(u instanceof SpeechSynthesisUtterance)) throw Error("Expected browser utterance");
        window.calls.push([u.text, u.lang]);
        u.onstart?.();
        u.onend?.();
      };
    }, initial);
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror",e=>errors.push(String(e)));
    p.setDefaultTimeout(6000);
    await p.goto(base+"/Alpha_Learn.html",{waitUntil:"domcontentloaded",timeout:30000});
    async function ready() {
      await p.locator(".menu-item.active").first().waitFor({state:"attached"});
      if (!await p.locator("#dictate.open").count()) {
        await p.locator("#menu-toggle").tap();
        await p.locator('button[data-page="dictate"]').tap();
      }
      await p.locator("#dictate.open").waitFor();
      assert.equal(await p.locator("#version-badge").textContent(),"Ver.5.27");
    }
    await ready();
    const spans = p.locator("#dictate-article .dictate-span");
    const words = await spans.allTextContents();
    assert.equal(words.length,107);
    assert.equal(new Set(words).size,107);
    const list = words.join("\n");
    assert.equal(crypto.createHash("sha256").update(list).digest("hex"),"0addde53de1bb1f7c2a240bac71a7895b602edf5999ce05ab365c3fda1e71df2");
    assert.equal(await p.locator("#dictate-source").inputValue(),list);
    assert.equal(await p.locator("#dictate-article").innerText(),list);
    assert.equal(await p.locator("#dictate-split").isVisible(),false);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.screenshot({path:path.join(out,full?"tablet.png":"phone.png")});
    async function speak(id,i) {
      const n=await p.evaluate(()=>window.calls.length);
      await p.locator("#dictate-"+id).tap();
      await p.waitForFunction(n=>window.calls.length>n,n);
      assert.deepEqual(await p.evaluate(()=>window.calls.at(-1)),[words[i],"zh-HK"]);
      assert.equal(await p.locator("#dictate-chunk").textContent(),words[i]);
      assert.equal(await p.locator(".dictate-span.is-current").textContent(),words[i]);
      assert.equal(await p.locator("#dictate-progress").textContent(),"第 "+(i+1)+" / 107 詞");
    }
    if(full){
      await speak("start",0);
      for(let i=1;i<107;i++) await speak("next",i);
      assert.deepEqual(await p.evaluate(()=>window.calls.map(c=>c[0])),words);
      await speak("prev",105);
      await speak("next",106);
      await speak("again",106);
      await p.screenshot({path:path.join(out,"last.png")});
      await p.locator("#dictate-hide").tap();
      assert.equal(await p.locator("#dictate-chunk").textContent(),"👂 聽住讀");
      await p.locator("#dictate-hide").tap();
      await spans.nth(104).tap();
      await p.waitForFunction(()=>window.calls.length===111);
      assert.equal(await p.locator("#dictate-chunk").textContent(),words[104]);
      assert.equal(await p.evaluate(()=>window.calls.at(-1)[0]),words[104]);
      console.log("107 individual zh-HK utterances and highlights, previous, next, repeat OK");
    }
    await p.reload({waitUntil:"domcontentloaded",timeout:30000});
    await ready();
    assert.deepEqual(await spans.allTextContents(),words);
    const read = k=>p.evaluate(k=>localStorage.getItem(k),k);
    for(const [k,v] of Object.entries(initial)) assert.equal(await read(k),v,k);
    await p.selectOption("#dictate-passage","custom");
    if(initial[customKey] !== undefined) assert.equal(await p.locator("#dictate-source").inputValue(),initial[customKey]);
    else assert.ok((await p.locator("#dictate-source").inputValue()).startsWith("學而不思則罔"));
    assert.equal(await read(customKey),initial[customKey] ?? null);
    assert.equal(await read(oldBatch),initial[oldBatch] ?? null);
    if(full) {
      await p.locator("#dictate-article").evaluate(el=>{
        const data=new DataTransfer();
        data.setData("text/plain","新貼課文。\n繼續讀默。");
        el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
      });
      await p.reload({waitUntil:"domcontentloaded",timeout:30000});
      await ready();
      assert.equal(await p.locator("#dictate-source").inputValue(),"新貼課文。\n繼續讀默。");
      await p.selectOption("#dictate-passage","p5-7-12");
      assert.deepEqual(await spans.allTextContents(),words);
      assert.equal(await read(customKey),"新貼課文。\n繼續讀默。");
    }
    assert.deepEqual(errors,[]);
    console.log("PASS",full?"old text and edits":initial[oldBatch]?"current batch":"fresh",base);
  } finally {await ctx.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true});
  try {
    await run(browser,{},false);
    await run(browser,{[oldBatch]:"20261109-analects",[customKey]:"自訂文章。"},false);
    await run(browser,seed,true);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
