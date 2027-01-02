/* Karson-only, untimed English challenge on dedicated EN map encounters.
   Independent progress; no write/read to Trip, Care, Prize, Rare or Chinese save keys. */
(function(root){
  "use strict";
  var KEY="karson-p2-english-mc-v1",PENDING="karson-p2-english-pending-v1";
  var active=null,mask=null,memory=null;
  function random(){
    try {var a=new Uint32Array(1);root.crypto.getRandomValues(a);return a[0]/4294967296;} catch(e){return Math.random();}
  }
  function getStorage(which){try{return root[which]||null;}catch(e){return null;}}
  function read(which,key){try{var s=getStorage(which);return s?JSON.parse(s.getItem(key)||"null"):null;}catch(e){return null;}}
  function write(which,key,value){try{var s=getStorage(which);if(s){if(value===null)s.removeItem(key);else s.setItem(key,JSON.stringify(value));return true;}}catch(e){}return false;}
  function validIds(){return root.KarsonEnglishMC.ids("all");}
  function newDeck(){
    // Shuffle identifiers without building/discarding questions or touching the game's random sequence.
    var a=validIds().slice();
    for(var i=a.length-1;i>0;i--){var j=Math.floor(random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}
    return a;
  }
  function getState(){
    if (memory) return memory;
    var old=read("localStorage",KEY), ids=validIds(), seen={}, queue=[], stats={};
    if(old&&typeof old==="object"){
      if(Array.isArray(old.queue)) old.queue.forEach(function(id){if(ids.includes(id)&&!seen[id]){seen[id]=true;queue.push(id);}});
      if(old.stats&&typeof old.stats==="object") ids.forEach(function(id){
        var row=old.stats[id];
        if(row&&Number.isInteger(row.attempts)&&row.attempts>=0&&Number.isInteger(row.correct)&&row.correct>=0&&row.correct<=row.attempts)
          stats[id]={attempts:row.attempts,correct:row.correct};
      });
    }
    // Keep the 4.7 deck and results, retire its countdown and Chinese-linked prompt.
    var maps=Object.create(null);
    if(old&&old.maps&&typeof old.maps==="object"){
      Object.keys(old.maps).forEach(function(k){
        var row=old.maps[k];
        if(!row||!/^\d+\|\d+\|\d+\|[\d.]+$/.test(k))return;
        maps[k]={};
        ["en:0","en:1","en:2"].forEach(function(id){
          if(row[id]==="win"||row[id]==="miss")maps[k][id]=row[id];
        });
      });
    }
    memory={queue:queue.length?queue:newDeck(),stats:stats,maps:maps,pending:old&&old.pending||null};
    return memory;
  }
  function saveState(){write("localStorage",KEY,getState());}
  function outcome(key,id){
    var row=getState().maps[key];
    return row&&row[id]||"";
  }
  function validQuestion(q){
    return q&&validIds().includes(q.id)&&typeof q.question==="string"&&q.question.length<250&&
      typeof q.answer==="string"&&q.answer.length<100&&typeof q.explanation==="string"&&q.explanation.length<250&&
      Array.isArray(q.options)&&q.options.length===4&&q.options.every(function(o){return typeof o==="string"&&o.length<100;})&&
      new Set(q.options).size===4&&q.options.includes(q.answer);
  }
  function validPending(p,validate){
    return p&&/^en:[012]$/.test(p.encounter)&&typeof p.signature==="string"&&validQuestion(p.question)&&
      (p.choice===null||p.choice==="skip"||p.question.options.includes(p.choice))&&validate(p.encounter,p.signature);
  }
  function button(label,cls,handler){
    var b=document.createElement("button");b.type="button";b.className=cls;b.textContent=label;b.onclick=handler;return b;
  }
  function ensure(){
    if(mask)return mask;
    var style=document.createElement("style");style.id="karsonEnglishStyle";
    style.textContent="#karsonEnglishMask{z-index:4050}#karsonEnglishMask .sheet{width:min(95vw,620px);max-height:95dvh;overflow:auto;padding:clamp(12px,3vw,24px)}"+
      "#karsonEnglishMask h2{margin-bottom:3px;font-size:clamp(20px,5vw,29px)}.kem-sub{font-size:14px;color:#496075;line-height:1.4;margin:2px 0 9px}"+
      ".kem-question{font-family:Arial,'Segoe UI',sans-serif;font-size:clamp(22px,4.9vw,30px);line-height:1.34;color:#17324a;font-weight:750;margin:12px 0;text-align:left;overflow-wrap:anywhere}"+
      ".kem-choices{display:grid;grid-template-columns:1fr 1fr;gap:8px}.kem-choice{min-height:50px;border:2px solid #b7cde0;background:#fff;color:#16435f;border-radius:13px;padding:8px 11px;text-align:left;font:700 clamp(17px,4.6vw,23px)/1.22 Arial,sans-serif;cursor:pointer;overflow-wrap:anywhere}"+
      ".kem-choice:focus-visible,.kem-action:focus-visible{outline:3px solid #008aa7;outline-offset:2px}.kem-choice.correct{background:#d9f3e4;border-color:#16824a;color:#0c6438}.kem-choice.wrong{background:#ffe2e1;border-color:#b12d2d;color:#991b1b}"+
      ".kem-result{min-height:22px;font-size:clamp(14px,3.5vw,18px);line-height:1.45;margin:10px 0;color:#264f6c}.kem-actions{display:flex;gap:8px;justify-content:center}.kem-action{flex:1;min-height:48px;border:0;border-radius:12px;background:#e2eef2;color:#173f54;font:800 18px 'Segoe UI','Microsoft JhengHei',sans-serif;cursor:pointer}.kem-next{background:#1678a3;color:#fff}"+
      "@media(max-width:360px){.kem-choices{grid-template-columns:1fr}}";
    document.head.appendChild(style);
    mask=document.createElement("div");mask.className="mask";mask.id="karsonEnglishMask";mask.setAttribute("role","dialog");
    mask.setAttribute("aria-modal","true");mask.setAttribute("aria-labelledby","karsonEnglishTitle");
    document.body.appendChild(mask);return mask;
  }
  function grade(choice){
    if(!active||active.p.choice!==null)return;
    var p=active.p,q=p.question,s=getState(),row=s.stats[q.id]||{attempts:0,correct:0};
    p.choice=choice;
    row.attempts++;if(choice===q.answer)row.correct++;s.stats[q.id]=row;
    var pos=s.queue.indexOf(q.id);if(pos>=0)s.queue.splice(pos,1);
    if(!s.queue.length)s.queue=newDeck();
    // One storage write includes the grade, completed spot and feedback for reload.
    if(!s.maps[p.signature])s.maps[p.signature]={};
    s.maps[p.signature][p.encounter]=choice===q.answer?"win":"miss";
    saveState();render();
  }
  function close(){
    if(!active||active.p.choice===null)return;
    var complete=active.complete;
    active=null;getState().pending=null;saveState();if(mask){mask.classList.remove("show");mask.innerHTML="";}
    complete();
  }
  function render(){
    var p=active.p,q=p.question,answered=p.choice!==null;
    var el=ensure();el.innerHTML="";
    var card=document.createElement("div");card.className="sheet";
    var h=document.createElement("h2");h.id="karsonEnglishTitle";h.textContent=q.kind==="number"?"英文 · 數字拼字":"英文 · 現在式";
    var total=0,right=0,stats=getState().stats;
    Object.keys(stats).forEach(function(id){total+=stats[id].attempts;right+=stats[id].correct;});
    var sub=document.createElement("p");sub.className="kem-sub";sub.textContent="EN 英文怪獸 · 無限時 · 累計答啱 "+right+" / "+total+" 題";
    var prompt=document.createElement("p");prompt.className="kem-question";prompt.textContent=q.question;prompt.lang="en";
    var grid=document.createElement("div");grid.className="kem-choices";
    q.options.forEach(function(choice,i){
      var b=button("ABCD"[i]+". "+choice,"kem-choice",function(){grade(choice);});
      b.lang="en";b.setAttribute("data-kem-choice",String(i));
      if(answered){b.disabled=true;if(choice===q.answer)b.classList.add("correct");else if(choice===p.choice)b.classList.add("wrong");}
      grid.appendChild(b);
    });
    var result=document.createElement("p");result.className="kem-result";result.setAttribute("role","status");result.setAttribute("aria-live","polite");
    result.textContent=answered?(p.choice===q.answer?"✓ 答啱喇！ ":"答案係：")+q.explanation:"揀 A、B、C 或 D。唔識都可以睇答案。";
    var actions=document.createElement("div");actions.className="kem-actions";
    if(answered){
      var next=button("返回地圖","kem-action kem-next",close);next.id="karsonEnglishNext";actions.appendChild(next);
    }else{
      var skip=button("未識", "kem-action",function(){grade("skip");});skip.id="karsonEnglishSkip";actions.appendChild(skip);
    }
    [h,sub,prompt,grid,result,actions].forEach(function(node){card.appendChild(node);});
    el.appendChild(card);el.classList.add("show");
    if(answered)actions.firstElementChild.focus();else grid.firstElementChild.focus();
  }
  function open(p,start,complete){
    active={p:p,complete:complete};
    start();render();return true;
  }
  function begin(encounter,signature,start,complete){
    if(active||!root.KarsonEnglishMC)return false;
    var s=getState();
    if(!/^en:[012]$/.test(encounter)||outcome(signature,encounter))return false;
    var q=root.KarsonEnglishMC.make(s.queue[0],random);
    var p={encounter:encounter,signature:signature,question:q,choice:null};
    s.pending=p;saveState();return open(p,start,complete);
  }
  function restore(validate,start,complete){
    if(active||!root.KarsonEnglishMC)return false;
    write("sessionStorage",PENDING,null);
    var s=getState(),p=s.pending;
    if(!p)return false;
    if(!validPending(p,validate)||outcome(p.signature,p.encounter)!==
       (p.choice===null?"":p.choice===p.question.answer?"win":"miss")){
      s.pending=null;saveState();return false;
    }
    return open(p,start,complete);
  }
  // Choose open spaces after the normal map has been built. Only append nodes:
  // never add English IDs to the Chinese batch, path edges or card slots.
  function layout(g,key,w,h,size,signs,count){
    var occupied=[],spots=[],used=new Set(g.batch),margin=Math.ceil(size*.56)+4;
    function reserve(n,r){occupied.push({x:n.x,y:n.y,r:r});}
    // Keep the bottom corner clear of the version label and the top centre clear of the hint.
    reserve({x:w-25,y:h-17},32);
    if(w>=480&&h>=380){
      for(var offset=-120;offset<=120;offset+=60)reserve({x:w/2+offset,y:26},28);
    }
    reserve(g.nodes[g.spawn],size*.56);
    reserve(g.nodes[g.prev],32);reserve(g.nodes[g.next],32);
    signs.forEach(function(n){reserve({x:n.x,y:n.y-12},53);});
    g.spots.forEach(function(i){reserve(g.nodes[i],size*.54);});
    for(var i=0;i<3;i++){
      var best=-Infinity,space=0,x=0,y=0;
      for(var a=0;a<=28;a++)for(var b=0;b<=28;b++){
        var px=margin+(w-2*margin)*a/28,py=margin+(h-2*margin-6)*b/28,d=Infinity;
        for(var j=0;j<occupied.length;j++){
          var n=occupied[j],dx=n.x-px,dy=n.y-py;
          d=Math.min(d,Math.sqrt(dx*dx+dy*dy)-n.r);
        }
        // Avoid hugging the edges when the map has plenty of room.
        var score=Math.min(d,size*1.4)+Math.min(16,px-margin,w-margin-px,py-margin,h-margin-py-6)*.5;
        if(score>best){best=score;space=d;x=px;y=py;}
      }
      var pet=((g.batch[0]|0)+137+i*83)%count;
      while(used.has(pet))pet=(pet+1)%count;
      used.add(pet);
      var spot={id:"en:"+i,node:g.nodes.length,english:true,pet:pet,x:x,y:y,size:Math.min(size,Math.max(40,2*space-8))};
      reserve(spot,spot.size*.55);
      g.nodes.push({x:x,y:y});
      spots.push(spot);
    }
    g.englishSpots=spots;g.englishKey=key;
  }
  function badge(ctx,e){
    var y=e.y+e.size*.43;
    ctx.save();
    ctx.beginPath();ctx.arc(e.x+9,y,10,-Math.PI/2,Math.PI/2);
    ctx.arc(e.x-9,y,10,Math.PI/2,Math.PI*1.5);ctx.closePath();
    ctx.fillStyle="#103456";ctx.fill();ctx.lineWidth=2;ctx.strokeStyle="#80f7ff";ctx.stroke();
    ctx.fillStyle="white";ctx.font="bold 14px Arial,sans-serif";ctx.textAlign="center";
    ctx.textBaseline="middle";ctx.fillText("EN",e.x,y+1);ctx.restore();
  }
  root.KarsonEnglishEncounter=Object.freeze({layout:layout,badge:badge,outcome:outcome,begin:begin,restore:restore,isOpen:function(){return !!active;}});
})(window);
