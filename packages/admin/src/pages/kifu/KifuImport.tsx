/**
 * 参考棋譜を1局取り込む（貼り付け・ファイル。手元だけ）
 *
 * KIF・KI2・CSA・USI・JKF が読める。「読み取る」で中身を確かめてから保存する。出典は必ず書く。
 * KIF・KI2 のファイルは Shift_JIS が多いので、UTF-8 で読めなければ Shift_JIS で読み直す。
 */

import { type ChangeEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { type KifuPreview, createKifu, previewKifu } from '../../api/kifu'
import { castleLabel, resultLabel, styleLabel } from '../../lib/kifu/kifu'
import { formatApiError } from '../../lib/safety/apiError'
import { formatDateTime } from '../../lib/users/format'

/** ファイルを文字にする（UTF-8 で文字化けするなら Shift_JIS） */
async function readKifuFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const utf8 = new TextDecoder('utf-8').decode(buffer)
  if (!utf8.includes('�')) return utf8
  return new TextDecoder('shift_jis').decode(buffer)
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2 border-b border-slate-100 last:border-0 text-sm">
      <span className="w-24 flex-shrink-0 text-slate-500">{label}</span>
      <span className="text-slate-800">{children}</span>
    </div>
  )
}

export function KifuImport() {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [sourceNote, setSourceNote] = useState('')
  const [tags, setTags] = useState('')
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState<KifuPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setText(await readKifuFile(file))
    setPreview(null)
    if (!sourceNote) setSourceNote(file.name)
  }

  const onPreview = async () => {
    setBusy(true)
    setError(null)
    try {
      setPreview(await previewKifu(text))
    } catch (err) {
      setPreview(null)
      setError(formatApiError(err, '棋譜が読めません'))
    } finally {
      setBusy(false)
    }
  }

  const onSave = async () => {
    setBusy(true)
    setError(null)
    try {
      const kifu = await createKifu({
        text,
        sourceNote: sourceNote.trim(),
        tags: tags
          .split(/[,、\s]+/)
          .map((t) => t.trim())
          .filter(Boolean),
        note,
      })
      navigate(`/kifu/${kifu.id}`)
    } catch (err) {
      setError(formatApiError(err, '保存できませんでした'))
    } finally {
      setBusy(false)
    }
  }

  const c = preview?.classification

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <Link to="/kifu" className="text-sm text-slate-500 hover:underline">
        ← 参考棋譜
      </Link>
      <h1 className="mt-1 text-2xl font-bold text-slate-800">1局を取り込む</h1>
      <p className="mt-1 text-sm text-slate-500">
        KIF・KI2・CSA・USI の棋譜を貼るか、ファイルを選びます（1局ずつ）。Floodgate
        のまとめての取り込みはスクリプトで行います
      </p>

      <div className="mt-5 flex gap-5 items-start">
        <div className="flex-[1.2] bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">棋譜</span>
            <label className="text-sm text-sky-700 hover:underline cursor-pointer">
              ファイルを選ぶ（.kif .kifu .ki2 .csa）
              <input
                type="file"
                accept=".kif,.kifu,.ki2,.ki2u,.csa,.jkf,.txt"
                className="hidden"
                onChange={onFile}
              />
            </label>
          </div>
          <textarea
            aria-label="棋譜"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setPreview(null)
            }}
            placeholder={'手合割：平手\n先手：…\n後手：…\n   1 ７六歩(77)\n   2 ３四歩(33)\n…'}
            className="w-full h-72 font-mono text-xs border border-slate-200 rounded-lg p-3"
          />
          <label className="block">
            <span className="text-xs font-medium text-slate-500">出典（必ず書く）</span>
            <input
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
              placeholder="例: 自分の対局（Lishogi 2026-12-20）"
              className="mt-1 w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-500">タグ（、で区切る）</span>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="例: 棒銀、第7章"
              className="mt-1 w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-500">メモ</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
            />
          </label>
        </div>

        <div className="flex-1 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="text-sm font-medium text-slate-700 mb-2">
              読み取った結果（保存の前に確かめる）
            </div>
            {preview && c ? (
              <div>
                <Row label="形式">{preview.format.toUpperCase()}</Row>
                <Row label="対局者">
                  ▲{preview.senteName || '—'} 対 △{preview.goteName || '—'}
                </Row>
                <Row label="対局日時">{formatDateTime(preview.playedAt)}</Row>
                <Row label="手数・結果">
                  {preview.moveCount}手・{resultLabel(preview)}
                </Row>
                <Row label="ルール">
                  <span className="text-emerald-700">全部の手が指せる手でした</span>
                </Row>
                <Row label="戦型（自動）">
                  ▲{styleLabel(c.senteStyle)}・△{styleLabel(c.goteStyle)}
                </Row>
                <Row label="囲い（自動）">
                  ▲{castleLabel(c.senteCastle)}
                  {c.senteCastlePly !== null && `（${c.senteCastlePly}手目）`}・△
                  {castleLabel(c.goteCastle)}
                  {c.goteCastlePly !== null && `（${c.goteCastlePly}手目）`}
                </Row>
                <Row label="同じ棋譜">
                  {preview.duplicateId ? (
                    <Link
                      to={`/kifu/${preview.duplicateId}`}
                      className="text-red-600 hover:underline"
                    >
                      もうあります（開く）
                    </Link>
                  ) : (
                    'ありません'
                  )}
                </Row>
              </div>
            ) : (
              <p className="text-sm text-slate-400">「読み取る」を押すと、ここに出ます</p>
            )}
          </div>

          <div className="text-xs leading-relaxed text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            将棋ウォーズの棋譜やプロの公式戦の棋譜は、規約・ガイドラインで使い方が決められているので入れません。自分の対局などを入れてください
          </div>

          {error && <div className="text-sm text-red-600 whitespace-pre-wrap">{error}</div>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onPreview}
              disabled={busy || text.trim() === ''}
              className="px-4 py-2 text-sm text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            >
              読み取る
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={busy || !preview || !!preview.duplicateId || sourceNote.trim() === ''}
              className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark disabled:opacity-40"
            >
              保存する
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
