"use strict";
const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,".."),out=path.join(root,"qa-english");
const edge=["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe","C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(x=>fs.existsSync(x));
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".json":"application/json"};
const server=http.createServer((req,res)=>{let f=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname);if(!f.startsWith(root+path.sep)||!fs.statSync(f,{throwIfNoEntry:false})?.isFile())return res.writeHead(404).end();res.setHeader("Content-Type",mime[path.extname(f)]||"application/octet-stream");res.setHeader("Cache-Control","no-store");fs.createReadStream(f).pipe(res);});
const english="#karsonEnglishMask.show",china="#askMask.show",win="#winMask.show",KEY="karson-p2-english-mc-v1",PEND="karson-p2-english-pending-v1";
async function ready(p){await p.waitForFunction(()=>window.Trip&&window.World&&World.debug&&World.debug().spots?.length);await p.waitForTimeout(160);}
async function tapMonster(p){
  const spot=await p.evaluate(()=>World.debug().spots.find(x=>!x.outcome));
  assert.ok(spot,"No available monster");
  const box=await p.locator("#map").boundingBox();
  const dims=await p.locator("#map").evaluate(c=>({w:c.clientWidth,h:c.clientHeight}));
  await p.touchscreen.tap(box.x+spot.x*box.width/dims.w,box.y+spot.y*box.height/dims.h);
  await p.waitForFunction(()=>document.querySelector("#askMask.show,#karsonEnglishMask.show"),null,{timeout:20000});
  return spot.id;
}
async function progress(p,id){
 return p.evaluate(id=>({mark:Trip.marks[id],marks:Trip.marks.slice(),team:Trip.team.slice(),rare:Rare.info(),food:Care.food?Care.food():null,count:Trip.counts(),round:Trip.round,word:WORDS[id].word,outcome:Trip.outcome(id)}),id);
}
async function winChinese(p,id){
  await p.locator(china).waitFor({timeout:12000});
  assert.equal(await p.locator("#askWord").textContent(),await p.evaluate(id=>WORDS[id].word,id));
  assert.equal(await p.locator("#askClock").evaluate(e=>e.hidden),false);
  await p.locator("#okBtn").tap();await p.locator(win).waitFor({timeout:5000});
  assert.ok((await p.evaluate(id=>Trip.marks[id],id))>0);
  await p.locator("#goBtn").tap();await p.waitForTimeout(180);
}
async function run(browser,origin){
 const ctx=await browser.newContext({hasTouch:true,isMobile:true,serviceWorkers:"block",viewport:{width:1024,height:768},locale:"zh-HK"});
 const p=await ctx.newPage();let errors=[];p.on("pageerror",e=>errors.push(e.message));
 await ctx.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const url=origin+"/word-adventure/index.html?from=karson";
 await p.goto(url);await ready(p);
 const init=await p.evaluate(()=>({n:WORDS.length,marks:Trip.marks.length,words:WORDS.map(w=>w.word)}));
 assert.equal(init.n,399);assert.equal(init.marks,399);
 // Old-version fixture, same identifiers and independent preexisting rare collection.
 await p.evaluate(({words,KEY})=>{
   let marks=Array(399).fill(0);marks[0]=2;
   localStorage.setItem("xiaolong-v36",JSON.stringify({mode:"easy",level:0,wave:0,round:1,marks,words,team:[],batch:[],hold:false,missId:-1,missSlot:-1,missIds:[],missSkip:{},outcomes:{},freshMiss:[],gap:false,gapSeen:[]}));
   localStorage.setItem("xiaolong-v36-nolegacy","1");
   localStorage.setItem("v36-rare",JSON.stringify({owned:{166:{id:0,rank:2,word:words[0]}},seen:{},miss:0,starter:1}));
   localStorage.setItem(KEY,JSON.stringify({remaining:3,queue:["number:40","verb:tidy"],stats:{}}));
 },{words:init.words,KEY});
 await p.reload();await ready(p);
 assert.equal(await p.evaluate(()=>Trip.marks[0]),2);assert.deepEqual(await p.evaluate(()=>WORDS.map(w=>w.word)),init.words);
 assert.ok((await p.evaluate(()=>Rare.info())).count>=1);
 // Two normal encounters, then the third features English in the SAME map flow.
 for(let i=0;i<2;i++){let id=await tapMonster(p);assert.equal(await p.locator(english).count(),0);await winChinese(p,id)}
 let id=await tapMonster(p);await p.locator(english).waitFor();
 let prior=await progress(p,id);
 assert.equal(await p.locator(china).count(),0);
 assert.equal(await p.locator("#askClock").evaluate(e=>e.hidden),true);
 const question=await p.locator(".kem-question").textContent(), opts=await p.locator(".kem-choice").allTextContents();
 assert.equal(opts.length,4);assert.ok(question.includes("40"));
 await p.screenshot({path:path.join(out,"karson-english-number.jpg"),type:"jpeg",quality:90});
 await p.waitForTimeout(8500);
 assert.equal(await p.locator(english).count(),1);assert.equal(await p.locator(china).count(),0);
 assert.deepEqual(await progress(p,id),prior);
 // Refresh while English is still unanswered: same exact question and choices, no Chinese timer.
 await p.reload();await ready(p);await p.locator(english).waitFor();
 assert.equal(await p.locator(".kem-question").textContent(),question);assert.deepEqual(await p.locator(".kem-choice").allTextContents(),opts);
 const correct=await p.evaluate(PEND=>JSON.parse(sessionStorage.getItem(PEND)).question.answer,PEND);
 let correctIndex=await p.evaluate(({PEND,correct})=>JSON.parse(sessionStorage.getItem(PEND)).question.options.indexOf(correct),{PEND,correct});
 await p.locator(".kem-choice").nth(correctIndex).tap();
 assert.match(await p.locator(".kem-result").textContent(),/答啱/);
 assert.equal(await p.locator(".kem-choice:disabled").count(),4);
 let scored=await p.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)).stats["number:40"],KEY);
 assert.deepEqual(scored,{attempts:1,correct:1});assert.deepEqual(await progress(p,id),prior);
 // Refresh graded view and ensure no duplicate grading.
 await p.reload();await ready(p);await p.locator("#karsonEnglishNext").waitFor();
 assert.deepEqual(await p.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)).stats["number:40"],KEY),scored);
 await p.locator("#karsonEnglishNext").tap();await p.locator(china).waitFor();
 assert.equal(await p.locator("#askClock").evaluate(e=>e.hidden),false);
 assert.equal(await p.locator("#askClockNum").textContent(),"7");
 await winChinese(p,id);
 assert.equal(await p.evaluate(()=>Trip.marks[0]),2);
 // Force next eligible English slot only by fixture. Wrong/unknown waits for manual selection and never locks Chinese.
 await p.evaluate(KEY=>{let s=JSON.parse(localStorage.getItem(KEY));s.remaining=1;s.queue=["verb:tidy"];localStorage.setItem(KEY,JSON.stringify(s));},KEY);
 await p.reload();await ready(p);
 let next=await tapMonster(p);await p.locator(english).waitFor();assert.match(await p.locator(".kem-question").textContent(),/tidy/);
 let before=await progress(p,next);
 await p.setViewportSize({width:390,height:844});await p.screenshot({path:path.join(out,"karson-english-verb.jpg"),type:"jpeg",quality:90});
 await p.locator("#karsonEnglishSkip").tap();
 assert.match(await p.locator(".kem-result").textContent(),/答案係/);
 assert.deepEqual(await progress(p,next),before);
 assert.deepEqual(await p.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)).stats["verb:tidy"],KEY),{attempts:1,correct:0});
 await p.locator("#karsonEnglishNext").tap();await p.locator(china).waitFor();
 await p.locator("#noBtn").tap();await p.locator("#missMask.show").waitFor();
 assert.equal(await p.evaluate(next=>Trip.outcome(next),next),"miss");
 assert.equal(await p.evaluate(()=>WORDS.length),399);
 // Alpha source generated byte-identical to flip-only, and live staging entry never loads English.
 await p.goto(origin+"/alpha-humanities/index.html");await ready(p);
 assert.ok(await p.evaluate(()=>!window.KarsonEnglishMC&&!window.KarsonEnglishEncounter&&!document.getElementById("karsonEnglishMask")&&WORDS.length===163));
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log(JSON.stringify({pass:true,oldWords:399,oldMarkRetained:true,oldRareRetained:true,firstTwoChinese:true,thirdNumber:true,noTimer8500:true,reloadPending:true,reloadGraded:true,correctOnce:true,unknownDoesNotLock:true,chineseTimer7:true,chineseMiss:true,alphaNoEnglish:true,alphaQuestions:163,screenshots:2}));
}
(async()=>{fs.mkdirSync(out,{recursive:true});await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;try{browser=await chromium.launch({executablePath:edge,headless:true,args:["--disable-sync","--disable-background-networking"]});await run(browser,"http://127.0.0.1:"+server.address().port)}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
