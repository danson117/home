/* Karson P.2 English MC. Original questions from confirmed present-simple / number-spelling skills.
   No DOM, timer, storage or game changes. Random injection supports repeatable testing. */
(function(root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KarsonEnglishMC = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  // [base, third-person singular, rule, [human sentence tails], [[it antecedent, tail]]].
  // Possessive-dependent phrases use {own}; subject-dependent possessive never provides an accidental clue.
  var VERBS = [
    ["read","reads","s",["a book after lunch","a story every night","English books at school"],[["The toy robot can read.","the words on the screen"]]],
    ["walk","walks","s",["to school on weekdays","to the park every evening","along the street after lunch"],[["The puppy is very active.","in the garden every morning"]]],
    ["like","likes","s",["sweet mangoes","the blue school bag","visiting the library"],[["The cat is small.","its new toy"]]],
    ["look after","looks after","s",["a little puppy","the plants at school","sick people at the hospital"],[["The mother cat has three kittens.","the kittens"]]],
    ["drive","drives","s",["a car to work","a van every morning","a bus in the town"],[["The robot is a driver.","a toy car along the road"]]],
    ["serve","serves","s",["food at the café","fruit at the school party","drinks to the customers"],[["The café has a robot.","food to the guests"]]],
    ["bring","brings","s",["lunch to school","books to the library","a bag to the picnic"],[["The dog is helpful.","the ball back every time"]]],
    ["help","helps","s",["at the hospital","the children in class","the old man cross the road"],[["The robot works in our home.","people with simple jobs"]]],
    ["put out","puts out","s",["small fires during training","fires with water","the candles after dinner"],[["The fire engine has a water hose.","small fires quickly"]]],
    ["feel","feels","s",["happy at school","hungry before lunch","tired after a long walk"],[["The dog has not eaten.","hungry before dinner"]]],
    ["give","gives","s",["food to the birds","books to the children","flowers to friends"],[["The tree is healthy.","us shade in summer"]]],
    ["cure","cures","s",["sick animals at the clinic","sick pets with good care","animals that need treatment"],[["The medicine is useful.","the illness"]]],
    ["travel","travels","s",["by MTR every day","to Hong Kong Island by ferry","by bus on Saturdays"],[["The train is fast.","between the two stations"]]],
    ["play","plays","vowel-y",["football in the park","with a toy bear","music after school"],[["The cat is playful.","with the little ball"]]],
    ["tidy","tidies","ies",["the desk before class","the room every Saturday","the bookshelf in the library"],[["The robot is helpful.","the room every morning"]]],
    ["study","studies","ies",["English after dinner","at the library on Mondays","maths before the test"],[["The robot is learning English.","new words every day"]]],
    ["fly","flies","ies",["a kite at the park","to another city every summer","a model plane on Sundays"],[["The bird has two wings.","over the trees"]]],
    ["carry","carries","ies",["two books to school","a bag to the market","lunch to the classroom"],[["The truck is large.","boxes to the shop"]]],
    ["wash","washes","es",["the dishes after dinner","the cups after lunch","the car every Sunday"],[["The washing machine is new.","clothes every day"]]],
    ["catch","catches","es",["a bus to school","the ball during the game","the train every morning"],[["The cat is fast.","little mice"]]],
    ["teach","teaches","es",["English at school","the children how to draw","music on Saturdays"],[["The robot is a tutor.","children to read"]]],
    ["go","goes","es",["to school by bus","to the library after school","to the park on Sundays"],[["The bus is nearly full.","to the town centre"]]],
    ["have","has","irregular",["a blue school bag","a busy day on Monday","an apple for lunch"],[["The dog is small.","a long tail"]]],
    ["do","does","irregular",["homework after school","the housework on Saturdays","morning exercises"],[["The robot is helpful.","the cleaning every morning"]]],
    ["be","is","be",["happy today","ready for school","quiet in the library"],[["The puppy is sleeping.","quiet now"]]]
  ];
  // The incorrect forms are intentionally plausible spelling confusions; no alternative valid spellings.
  var NUMBERS = [
    [11,"eleven","elevenn","elevan","elven"],
    [12,"twelve","twelv","twelwe","twellve"],
    [13,"thirteen","threeteen","thirtin","therteen"],
    [14,"fourteen","fourten","forteen","fourtean"],
    [15,"fifteen","fiveteen","fifeten","fiftean"],
    [16,"sixteen","sixtean","sixten","siksteen"],
    [17,"seventeen","seventen","seventean","seventeene"],
    [18,"eighteen","eightteen","eigten","eightean"],
    [19,"nineteen","ninteen","nineten","nintean"],
    [20,"twenty","twentee","twente","twanty"],
    [30,"thirty","threety","thirtee","thritey"],
    [40,"forty","fourty","fortee","fortie"],
    [50,"fifty","fivety","fiftee","fivtee"],
    [60,"sixty","sixtee","sixtie","siksty"],
    [70,"seventy","seventee","seventie","sevanty"],
    [80,"eighty","eightty","eigthty","eightie"],
    [90,"ninety","ninty","ninetee","ninetie"],
    [100,"one hundred","one hundered","one hundrad","one hundret"]
  ];
  var BASE = ["I","You","We","They"];
  var THIRD = ["He","She","It"];
  function rngOf(rng) { return typeof rng === "function" ? rng : Math.random; }
  function pick(arr,rng) { return arr[Math.floor(rng()*arr.length)]; }
  function shuffle(list,rng) {
    list=list.slice();
    for(var i=list.length-1;i>0;i--) {
      var j=Math.floor(rng()*(i+1)), t=list[i];list[i]=list[j];list[j]=t;
    }
    return list;
  }
  function choices(verb) {
    var b=verb[0], s=verb[1], rule=verb[2];
    if(rule==="be") return ["am","is","are","be"];
    if(b==="have") return ["have","has","haves","havees"];
    if(b==="do") return ["do","does","dos","doies"];
    var split=b.split(" "), head=split.shift(), tail=split.length?" "+split.join(" "):"";
    var wrong;
    if(rule==="ies") wrong=[head+"s"+tail,head+"es"+tail];
    else if(rule==="vowel-y") wrong=[head.slice(0,-1)+"ies"+tail,head+"es"+tail];
    else if(rule==="es") wrong=[head+"s"+tail,head+"ies"+tail];
    else wrong=[head+"es"+tail,head+"ies"+tail];
    return [b,s].concat(wrong);
  }
  function verbQuestion(rec,rng) {
    // Equal chance of third-person singular and base-form subject groups, rather than fixed question pairs.
    var subjects=rng()<0.5?BASE:(rec[4]&&rec[4].length?THIRD:THIRD.slice(0,2));
    var subject=pick(subjects,rng), prefix="", tail;
    if(subject==="It") {
      var it=pick(rec[4],rng);
      prefix=it[0]+" ";tail=it[1];
    } else tail=pick(rec[3],rng);
    var answer=rec[0]==="be"?(subject==="I"?"am":THIRD.includes(subject)?"is":"are"):THIRD.includes(subject)?rec[1]:rec[0];
    return {id:"verb:"+rec[0],kind:"verb",rule:rec[2],subject:subject,base:rec[0],
      question:prefix+subject+" ____ "+tail+". ("+rec[0]+")",answer:answer,
      options:shuffle(choices(rec),rng),
      explanation:subject+" "+answer+" "+tail+"."};
  }
  function numberQuestion(rec,rng) {
    var contexts=["Choose the correct spelling for ","Which word means ","Write this number in words: "];
    return {id:"number:"+rec[0],kind:"number",number:rec[0],question:pick(contexts,rng)+rec[0]+".",
      answer:rec[1],options:shuffle(rec.slice(1),rng),explanation:rec[0]+" = "+rec[1]};
  }
  var byId={};
  VERBS.forEach(function(v){byId["verb:"+v[0]]=v;});
  NUMBERS.forEach(function(n){byId["number:"+n[0]]=n;});
  function ids(mode) {
    return Object.keys(byId).filter(function(id){
      return mode==="verb"?id.startsWith("verb:"):mode==="number"?id.startsWith("number:"):true;
    });
  }
  function make(id,rng) {
    var rec=byId[id];if(!rec)throw new Error("Unknown English question "+id);
    rng=rngOf(rng);
    return id.startsWith("verb:")?verbQuestion(rec,rng):numberQuestion(rec,rng);
  }
  function round(mode,rng){
    rng=rngOf(rng);
    return shuffle(ids(mode),rng).map(function(id){return make(id,rng);});
  }
  return Object.freeze({ids:ids,make:make,round:round});
});
