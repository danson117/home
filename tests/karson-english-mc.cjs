"use strict";
const assert=require("node:assert/strict");
const E=require("../word-adventure/english-mc.js");
function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296}
const subjects=["I","You","We","They","He","She","It"], third=new Set(["He","She","It"]);
const expectedNumbers={11:"eleven",12:"twelve",13:"thirteen",14:"fourteen",15:"fifteen",16:"sixteen",17:"seventeen",18:"eighteen",19:"nineteen",20:"twenty",30:"thirty",40:"forty",50:"fifty",60:"sixty",70:"seventy",80:"eighty",90:"ninety",100:"one hundred"};
const expectedVerbs={"read":"reads","walk":"walks","like":"likes","look after":"looks after","drive":"drives","serve":"serves","bring":"brings","help":"helps","put out":"puts out","feel":"feels","give":"gives","cure":"cures","travel":"travels","play":"plays","tidy":"tidies","study":"studies","fly":"flies","carry":"carries","wash":"washes","catch":"catches","teach":"teaches","go":"goes","have":"has","do":"does","be":"is"};
assert.deepEqual(E.ids("number").map(s=>Number(s.split(":")[1])),Object.keys(expectedNumbers).map(Number));
assert.deepEqual(E.ids("verb").map(s=>s.slice(5)),Object.keys(expectedVerbs));
let count=0;
for(const id of E.ids()){
  const sub=new Set(),positions=new Set(),prompts=new Set(),correct=new Set();
  for(let n=1;n<=1024;n++){
    const rng=random(n*301+99);
    const q=E.make(id,rng);
    assert.equal(q.id,id);
    assert.equal(q.options.length,4);assert.equal(new Set(q.options).size,4);
    assert.equal(q.options.filter(w=>w===q.answer).length,1);
    positions.add(q.options.indexOf(q.answer));prompts.add(q.question);correct.add(q.answer);
    if(q.kind==="verb") {
      sub.add(q.subject);
      assert.ok(subjects.includes(q.subject));assert.match(q.question,/ ____ /);
      const want=q.base==="be"?(q.subject==="I"?"am":third.has(q.subject)?"is":"are"):third.has(q.subject)?expectedVerbs[q.base]:q.base;
      assert.equal(q.answer,want);
      assert.match(q.explanation,/\.$/);
      assert.ok(q.explanation.startsWith(q.subject+" "+q.answer+" "));
    } else {
      assert.equal(q.answer,expectedNumbers[q.number]);
      assert.equal(q.options.filter(x=>Object.values(expectedNumbers).includes(x)).length,1);
      assert.ok(q.question.includes(String(q.number)));
    }
    count++;
  }
  assert.equal(positions.size,4,id+" answer slots");
  assert.ok(prompts.size>=3,id+" contexts");
  if(id.startsWith("verb:")){assert.equal(sub.size,7,id+" all subjects");assert.ok(correct.size>1,id+" answer changes by subject")}
}
for(const mode of ["verb","number","all"]){
  const a=E.round(mode,random(847)), b=E.round(mode,random(847)), c=E.round(mode,random(848));
  assert.deepEqual(a,b); assert.notDeepEqual(a,c);assert.equal(new Set(a.map(x=>x.id)).size,E.ids(mode).length);
}
console.log(JSON.stringify({pass:true,cases:count,verbIds:E.ids("verb").length,numberIds:E.ids("number").length,allSubjects:7,answerPositions:4}));
