// ストアの縦型画像の中身（順番どおり）。
// screen は screens/ の中のファイル（アプリの本物の画面を撮ったもの）。
// title の {…} はオレンジで強調する。\n で改行。size は見出しの文字の大きさ（既定 104）。
export const slides = [
  {
    file: '01-home.png',
    screen: 'home.png',
    title: '{駒猫}と、\n将棋をはじめよう',
    sub: 'ゲーム感覚で、毎日すこしずつ',
  },
  {
    file: '02-lesson.png',
    screen: 'lesson-move.png',
    title: 'ゲーム感覚の{レッスン}で、\n駒の動きから',
    size: 92,
    sub: '駒をタップすると、動けるマスがわかる',
    character: 'peek',
  },
  {
    file: '03-explanation.png',
    screen: 'lesson-explain.png',
    title: 'まちがえても、\n{解説}でわかる',
    sub: 'どうしてそうなるのか、駒猫が教えてくれる',
  },
  {
    file: '04-slides.png',
    screen: 'lesson-point.png',
    title: '{座学}で、\nルールや考え方も',
    sub: '大事なところを、1枚ずつまとめて',
  },
  {
    file: '05-tsumeshogi.png',
    screen: 'tsumeshogi.png',
    title: '{詰将棋}で、\n読む力をきたえる',
    sub: '手数ごとに、やさしい問題から',
    character: 'peek',
  },
  {
    file: '06-cpu.png',
    screen: 'cpu-select.png',
    title: '駒猫と{対局}。\n強さを選べる',
    sub: '「はじめて」から「ほんき」まで7段階',
  },
  {
    file: '07-streak.png',
    screen: 'streak.png',
    title: '{毎日}、\nつづけられる',
    sub: '学ぶと、連続記録がのびていく',
  },
]
