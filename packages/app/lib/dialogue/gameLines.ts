/**
 * 駒猫と対局: 駒猫のセリフ
 *
 * 局面から「いま何が起きたか」（場面）を決め、場面ごとのセリフから1つ選ぶ。
 * どちらも画面に依存しない純粋関数（乱数は引数で渡せる）。使うのは app/vs-cpu/play.tsx。
 *
 * - 吹き出しは2行なので、セリフは25文字まで（gameLines.test.ts で確かめる）
 * - 強さの段で口調を少し変える: はじめて・やさしいは教えるように、ほんきは少し得意げに
 * - 同じ場面で前と同じセリフは避ける（avoid）
 */

import { evaluate } from '../cpu/evaluate'
import type { AnyCpuLevelId } from '../cpu/serverLevels'
import { type GameRecord, opponentOf } from '../shogi/game'
import type { PieceType, Player } from '../shogi/types'

/** セリフの場面（cpu = 駒猫、player = あなた） */
export type GameScene =
  | 'start'
  | 'undo'
  | 'player_turn'
  | 'thinking'
  | 'long_thinking'
  | 'cpu_capture'
  | 'cpu_capture_big'
  | 'player_capture'
  | 'player_capture_big'
  | 'cpu_promote'
  | 'player_promote'
  | 'cpu_check'
  | 'player_check'
  | 'cpu_ahead'
  | 'cpu_behind'
  | 'player_win'
  | 'cpu_win'
  | 'player_resign'
  | 'draw'

/** 口調。gentle = はじめて・やさしい、proud = ほんき */
export type GameTone = 'gentle' | 'normal' | 'proud'

interface GameLineEntry {
  id: string
  /** {piece} は取った・取られた大駒の名前（飛車・角）に置きかわる */
  message: string
  /** この口調のときだけ使う（省略時はどの口調でも使う） */
  tones?: readonly GameTone[]
}

export interface GameLine {
  id: string
  message: string
}

const NOT_PROUD: readonly GameTone[] = ['gentle', 'normal']

export const GAME_LINES: Record<GameScene, readonly GameLineEntry[]> = {
  start: [
    { id: 'start_1', message: 'よろしくにゃ！ 楽しく指すにゃ' },
    { id: 'start_2', message: 'よろしくおねがいしますにゃ！' },
    { id: 'start_3', message: 'さあ、対局のはじまりにゃ！' },
    { id: 'start_4', message: 'お手やわらかににゃ〜', tones: NOT_PROUD },
    { id: 'start_5', message: 'ゆっくり考えていいにゃ。よろしくにゃ', tones: ['gentle'] },
    { id: 'start_6', message: 'ほんきの駒猫に勝てるかにゃ？', tones: ['proud'] },
    { id: 'start_7', message: '今日は手かげんなしにゃ！', tones: ['proud'] },
  ],
  undo: [
    { id: 'undo_1', message: '待ったにゃ？ 今回だけにゃ〜' },
    { id: 'undo_2', message: 'もう一回考えてみるにゃ' },
    { id: 'undo_3', message: '待ったにゃ。ゆっくり考えるにゃ', tones: NOT_PROUD },
    { id: 'undo_4', message: '待ったにゃ？ ほんきでも今回だけにゃ', tones: ['proud'] },
  ],
  player_turn: [
    { id: 'turn_1', message: 'あなたの番にゃ' },
    { id: 'turn_2', message: '次はあなたの番にゃ' },
    { id: 'turn_3', message: 'さあ、どう指すにゃ？' },
    { id: 'turn_4', message: 'じっくり考えるにゃ' },
  ],
  thinking: [
    { id: 'thinking_1', message: 'うーん、考え中にゃ…' },
    { id: 'thinking_2', message: 'どこに指そうかにゃ…' },
    { id: 'thinking_3', message: 'ふむふむ…にゃ' },
    { id: 'thinking_4', message: 'なるほど、そうきたかにゃ' },
  ],
  long_thinking: [
    { id: 'long_1', message: 'むむむ…これはむずかしいにゃ…' },
    { id: 'long_2', message: 'じっくり読んでるにゃ… 待ってにゃ' },
    { id: 'long_3', message: 'うーん、うーん…にゃ' },
    { id: 'long_4', message: 'いい手だにゃ… 困ったにゃ', tones: NOT_PROUD },
    { id: 'long_5', message: 'ふふふ、読みきってみせるにゃ…', tones: ['proud'] },
  ],
  cpu_capture: [
    { id: 'cpu_cap_1', message: 'いただきにゃ！' },
    { id: 'cpu_cap_2', message: '駒をもらったにゃ〜' },
    { id: 'cpu_cap_3', message: 'この駒、もらっていくにゃ' },
    { id: 'cpu_cap_4', message: 'とられないように、よく見るにゃ', tones: ['gentle'] },
    { id: 'cpu_cap_5', message: 'ふふん、見えてたにゃ', tones: ['proud'] },
  ],
  cpu_capture_big: [
    { id: 'cpu_big_1', message: '{piece}をいただきにゃ！' },
    { id: 'cpu_big_2', message: '{piece}をとったにゃ！ これは大きいにゃ' },
    { id: 'cpu_big_3', message: 'うにゃー！ {piece}ゲットにゃ' },
    { id: 'cpu_big_4', message: '{piece}は大事な駒にゃ。守ってにゃ', tones: ['gentle'] },
    { id: 'cpu_big_5', message: '{piece}はもらったにゃ。ふふん', tones: ['proud'] },
  ],
  player_capture: [
    { id: 'player_cap_1', message: 'うにゃっ、とられたにゃ！' },
    { id: 'player_cap_2', message: 'あっ、駒をとられたにゃ〜' },
    { id: 'player_cap_3', message: 'やるにゃ… 油断したにゃ' },
    { id: 'player_cap_4', message: 'いい手にゃ！ とられちゃったにゃ' },
    { id: 'player_cap_5', message: 'じょうずにとれたにゃ！', tones: ['gentle'] },
  ],
  player_capture_big: [
    { id: 'player_big_1', message: 'にゃにゃっ！ {piece}がとられたにゃ！' },
    { id: 'player_big_2', message: '{piece}をとられたにゃ… くやしいにゃ' },
    { id: 'player_big_3', message: '大事な{piece}が〜！ やられたにゃ' },
    { id: 'player_big_4', message: 'すごいにゃ！ {piece}をとるなんて' },
    { id: 'player_big_5', message: '{piece}をとったにゃ！ 大きいにゃ〜', tones: ['gentle'] },
  ],
  cpu_promote: [
    { id: 'cpu_pro_1', message: '成ったにゃ！ 強くなったにゃ' },
    { id: 'cpu_pro_2', message: 'パワーアップにゃ！' },
    { id: 'cpu_pro_3', message: '成って強くなるにゃ〜' },
    { id: 'cpu_pro_4', message: '成ってパワーアップにゃ。ふふん', tones: ['proud'] },
  ],
  player_promote: [
    { id: 'player_pro_1', message: '成ったにゃ！？ 強くなったにゃ' },
    { id: 'player_pro_2', message: '成るのがじょうずにゃ！' },
    { id: 'player_pro_3', message: 'パワーアップされちゃったにゃ' },
    { id: 'player_pro_4', message: '成ると動ける場所がふえるにゃ', tones: ['gentle'] },
  ],
  cpu_check: [
    { id: 'cpu_check_1', message: '王手にゃ！ 玉を守るにゃ' },
    { id: 'cpu_check_2', message: '王手にゃ〜。にげられるかにゃ？' },
    { id: 'cpu_check_3', message: '王手にゃ！ 玉のまわりをよく見てにゃ' },
    { id: 'cpu_check_4', message: '王手にゃ！ 玉をにがしてにゃ', tones: ['gentle'] },
    { id: 'cpu_check_5', message: '王手にゃ。さあ、どうするにゃ？', tones: ['proud'] },
  ],
  player_check: [
    { id: 'player_check_1', message: '王手にゃ！？ にげるにゃ〜' },
    { id: 'player_check_2', message: 'うにゃっ、王手されたにゃ！' },
    { id: 'player_check_3', message: '王手されたにゃ… あぶないにゃ' },
    { id: 'player_check_4', message: 'いい王手にゃ！ どうしようにゃ' },
  ],
  cpu_ahead: [
    { id: 'ahead_1', message: '駒猫が少しリードしてるにゃ' },
    { id: 'ahead_2', message: 'いい感じにゃ〜。このまま行くにゃ' },
    { id: 'ahead_3', message: 'まだまだこれからにゃ。がんばってにゃ', tones: NOT_PROUD },
    { id: 'ahead_4', message: 'ふふふ、駒猫がリードにゃ', tones: ['proud'] },
  ],
  cpu_behind: [
    { id: 'behind_1', message: 'あなたがリードしてるにゃ！ すごいにゃ' },
    { id: 'behind_2', message: 'うーん、駒猫がピンチにゃ…' },
    { id: 'behind_3', message: 'まけないにゃ！ ここから巻き返すにゃ' },
    { id: 'behind_4', message: 'いい調子にゃ！ そのままいくにゃ', tones: ['gentle'] },
  ],
  player_win: [
    { id: 'player_win_1', message: 'まいりましたにゃ…！ つよいにゃ！' },
    { id: 'player_win_2', message: 'まけたにゃ〜。あなたの勝ちにゃ！' },
    { id: 'player_win_3', message: 'おみごとにゃ！ またやろうにゃ' },
    { id: 'player_win_4', message: 'ほんきの駒猫に勝つなんてすごいにゃ！', tones: ['proud'] },
  ],
  cpu_win: [
    { id: 'cpu_win_1', message: '駒猫の勝ちにゃ！ またやろうにゃ' },
    { id: 'cpu_win_2', message: 'ありがとうございましたにゃ。次はきっと勝てるにゃ！' },
    { id: 'cpu_win_3', message: '詰みにゃ！ いい勝負だったにゃ' },
    { id: 'cpu_win_4', message: 'おしかったにゃ！ もう一回どうにゃ？', tones: NOT_PROUD },
    { id: 'cpu_win_5', message: 'ほんきの駒猫はつよいにゃ。ふふん', tones: ['proud'] },
  ],
  player_resign: [
    { id: 'resign_1', message: 'ありがとうございましたにゃ' },
    { id: 'resign_2', message: 'また指そうにゃ。次は最後までにゃ' },
    { id: 'resign_3', message: 'おつかれさまにゃ。次は勝てるにゃ！' },
  ],
  draw: [
    { id: 'draw_1', message: '同じ形が4回で、千日手の引き分けにゃ' },
    { id: 'draw_2', message: '千日手で引き分けにゃ。いい勝負にゃ' },
    { id: 'draw_3', message: '引き分けにゃ！ 次は決着をつけるにゃ' },
  ],
}

/** 強さの段 → 口調 */
export function toneForLevel(levelId: AnyCpuLevelId): GameTone {
  if (levelId === 'hajimete' || levelId === 'yasashii') return 'gentle'
  if (levelId === 'honki' || levelId === 'oyo' || levelId === 'jokyu' || levelId === 'shodan')
    return 'proud'
  return 'normal'
}

/**
 * 場面のセリフを1つ選ぶ。口調に合うものから、avoid にない（前に出した）ものを等確率で選ぶ
 */
export function pickGameLine(
  scene: GameScene,
  options: {
    tone?: GameTone
    /** 避けるセリフの id（同じ場面で前に出したもの）。全部避けると候補がなくなるときは無視する */
    avoid?: readonly (string | undefined)[]
    /** 大駒の名前（{piece} に入る） */
    piece?: string
    rng?: () => number
  } = {},
): GameLine {
  const { tone = 'normal', avoid = [], piece = '駒', rng = Math.random } = options
  const forTone = GAME_LINES[scene].filter((e) => !e.tones || e.tones.includes(tone))
  const fresh = forTone.filter((e) => !avoid.includes(e.id))
  const candidates = fresh.length > 0 ? fresh : forTone
  const index = Math.min(Math.floor(rng() * candidates.length), candidates.length - 1)
  const entry = candidates[index]
  return { id: entry.id, message: entry.message.replace('{piece}', piece) }
}

/** 大駒（取った・取られたときに特別なセリフにする駒）の名前。大駒でなければ null */
export function bigPieceName(type: PieceType): string | null {
  if (type === 'hi' || type === 'ryu') return '飛車'
  if (type === 'kaku' || type === 'uma') return '角'
  return null
}

/**
 * 優勢・劣勢の段階（駒猫から見て 1 = 優勢、-1 = 劣勢、0 = 互角）
 *
 * 評価は「歩 = 100」。行ったり来たりしないよう、入るときと抜けるときの境を変える。
 * 取ってすぐ取り返される途中で言わないよう、入る境は金1枚の得（約1260）より上にする。
 */
export const ADVANTAGE_ENTER = 1500
export const ADVANTAGE_EXIT = 800

export type AdvantageBand = -1 | 0 | 1

export function advantageBand(score: number, previous: AdvantageBand): AdvantageBand {
  if (previous !== 0 && score * previous >= ADVANTAGE_EXIT) return previous
  if (score >= ADVANTAGE_ENTER) return 1
  if (score <= -ADVANTAGE_ENTER) return -1
  return 0
}

export interface GameMoment {
  scene: GameScene
  /** 大駒を取った・取られた場面の駒の名前 */
  piece?: string
  /** 言い終えた優勢・劣勢の段階（次の呼び出しに渡す） */
  announcedBand: AdvantageBand
}

/**
 * 最後の手（または終局）から、駒猫が話す場面を決める
 *
 * 優先順: 終局 > 王手 > 大駒を取った > 成った > 駒を取った > 優勢・劣勢になった > ふつうの手
 * ふつうの手のあとは、あなたが指したなら「考え中」、駒猫が指したなら「あなたの番」。
 * 優勢・劣勢は、まだ言っていない段階に入ったときだけ言う（announcedBand で覚えておく）。
 * 開始局面・待ったは呼び出し側で扱う（ここは1手以上進んだ局面だけ）。
 */
export function gameMoment(
  game: GameRecord,
  playerSide: Player,
  announcedBand: AdvantageBand,
): GameMoment {
  const cpuSide = opponentOf(playerSide)
  const { result } = game
  if (result) {
    let scene: GameScene
    if (result.winner === null) scene = 'draw'
    else if (result.winner === playerSide) scene = 'player_win'
    else scene = result.reason === 'resign' ? 'player_resign' : 'cpu_win'
    return { scene, announcedBand }
  }

  const last = game.moves.length - 1
  if (last < 0) return { scene: 'start', announcedBand }
  const move = game.moves[last]
  const before = game.states[last]
  const after = game.states[last + 1]
  const byPlayer = before.turn === playerSide

  const band = advantageBand(evaluate(after, cpuSide), announcedBand)
  // 互角にもどったら、次にまた優勢・劣勢になったとき言えるようにする
  const keepBand: AdvantageBand = band === 0 ? 0 : announcedBand

  if (game.checks[last]) {
    return { scene: byPlayer ? 'player_check' : 'cpu_check', announcedBand: keepBand }
  }

  const captured = move.type === 'move' ? before.board[move.to.row][move.to.col] : null
  const big = captured ? bigPieceName(captured.type) : null
  if (big) {
    return {
      scene: byPlayer ? 'player_capture_big' : 'cpu_capture_big',
      piece: big,
      announcedBand: keepBand,
    }
  }
  if (move.type === 'move' && move.promote) {
    return { scene: byPlayer ? 'player_promote' : 'cpu_promote', announcedBand: keepBand }
  }
  if (captured) {
    return { scene: byPlayer ? 'player_capture' : 'cpu_capture', announcedBand: keepBand }
  }
  if (band !== 0 && band !== announcedBand) {
    return { scene: band === 1 ? 'cpu_ahead' : 'cpu_behind', announcedBand: band }
  }
  return { scene: byPlayer ? 'thinking' : 'player_turn', announcedBand: keepBand }
}
