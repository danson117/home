/* Alpha P5 人文科題庫。而家只有試玩題；正式題庫之後另開，唔共用 demo 進度。 */
(function (root) {
  "use strict";

  root.AlphaDeck = {
    id: "demo",
    trial: true,
    label: "試玩"
  };

  root.AlphaQuestions = [
    {
      id: "demo-1",
      topic: "青春期",
      title: "青春期",
      parts: ["青春期是由", "長大至", "的必經階段。"],
      answers: ["兒童", "成人"]
    }
  ];
})(typeof window !== "undefined" ? window : this);
