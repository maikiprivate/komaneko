/**
 * アプリの版（強制アップデート）のページ
 *
 * iPhone・Android ごとに、最低バージョン（これより古いと使えない）・推奨バージョン（これより古いと
 * 1日1回お知らせ）・ストアの URL・表示する文を決める。空なら何も求めない。
 * 間違えると全員が使えなくなるので、保存の前に「前 → 後」と注意のダイアログを出す（本番はさらに「本番」と打つ）。
 * 詳細 docs/designs/force-update.md
 */

import {
  APP_PLATFORM_LABELS,
  APP_VERSION_MESSAGE_MAX_LENGTH,
  type AppPlatform,
} from '@komaneko/shared'
import { useCallback, useEffect, useState } from 'react'

import {
  type AppVersionSetting,
  getAppVersionSettings,
  updateAppVersionSetting,
} from '../api/appVersion'
import {
  type AppVersionFormValues,
  type AppVersionInput,
  changeLines,
  changeWarnings,
  formError,
  toFormValues,
  toInput,
} from '../lib/appVersion/form'
import { formatFeedbackDate, userLabel } from '../lib/feedback/format'
import { isProductionApi } from '../lib/safety/apiEnv'
import { formatApiError } from '../lib/safety/apiError'
import { confirmProduction } from '../lib/safety/confirmDanger'

const PLACEHOLDER_URL: Record<AppPlatform, string> = {
  ios: 'https://apps.apple.com/jp/app/id0000000000',
  android: 'https://play.google.com/store/apps/details?id=com.komaneko.app',
}

function savedInput(setting: AppVersionSetting): AppVersionInput {
  return {
    minVersion: setting.minVersion,
    recommendedVersion: setting.recommendedVersion,
    storeUrl: setting.storeUrl,
    message: setting.message,
  }
}

function ConfirmDialog({
  platform,
  before,
  after,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  platform: AppPlatform
  before: AppVersionInput
  after: AppVersionInput
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => void
}) {
  const lines = changeLines(before, after)
  const warnings = changeWarnings(platform, before, after)
  const production = isProductionApi()
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <dialog
        open
        aria-modal="true"
        aria-labelledby="app-version-confirm-title"
        className="static m-0 p-0 border-0 bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 text-left"
      >
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 id="app-version-confirm-title" className="text-lg font-semibold text-slate-800">
            {APP_PLATFORM_LABELS[platform]}の版の決まりを変えますか？
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            保存すると、アプリを開いた人からすぐに効きます。
          </p>
          {production && (
            <p className="mt-1 text-sm font-semibold text-red-600">
              本番です。保存の前に「本番」と打って確かめます。
            </p>
          )}
        </div>
        <div className="p-6 space-y-4">
          <table className="w-full text-sm" data-testid="app-version-diff">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 font-medium">項目</th>
                <th className="py-1 font-medium">いま</th>
                <th className="py-1 font-medium">変えたあと</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.label} className="border-t border-slate-100 align-top">
                  <td className="py-1.5 pr-3 text-slate-600 whitespace-nowrap">{line.label}</td>
                  <td className="py-1.5 pr-3 text-slate-500 break-all">{line.before}</td>
                  <td className="py-1.5 font-medium text-slate-800 break-all">{line.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {warnings.length > 0 && (
            <ul className="space-y-1.5" data-testid="app-version-warnings">
              {warnings.map((warning, i) => (
                <li
                  key={warning}
                  className={`text-sm rounded-lg px-3 py-2 ${
                    i === 0 && warning.includes('使えなくなります')
                      ? 'bg-red-50 text-red-700 font-semibold border border-red-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {warning}
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p className="text-sm text-red-600 whitespace-pre-line" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            やめる
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? '保存しています…' : '変える'}
          </button>
        </div>
      </dialog>
    </div>
  )
}

function PlatformCard({
  setting,
  onSaved,
}: {
  setting: AppVersionSetting
  onSaved: (setting: AppVersionSetting) => void
}) {
  const platform = setting.platform
  const [form, setForm] = useState<AppVersionFormValues>(() => toFormValues(savedInput(setting)))
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  useEffect(() => {
    setForm(toFormValues(savedInput(setting)))
  }, [setting])

  const before = savedInput(setting)
  const after = toInput(form)
  const inputError = formError(after)
  const dirty = changeLines(before, after).length > 0

  const update = (key: keyof AppVersionFormValues) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }))
    setSavedMessage(null)
  }

  const save = async () => {
    if (!confirmProduction(`${APP_PLATFORM_LABELS[platform]}の版の決まりを変える`)) return
    setBusy(true)
    setSaveError(null)
    try {
      const saved = await updateAppVersionSetting(platform, after)
      onSaved(saved)
      setConfirming(false)
      setSavedMessage('保存しました')
    } catch (error) {
      setSaveError(formatApiError(error, '保存できませんでした'))
    } finally {
      setBusy(false)
    }
  }

  const field = (
    key: keyof AppVersionFormValues,
    label: string,
    help: string,
    placeholder: string,
    extraClass = '',
  ) => (
    <label className="block">
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <input
        type="text"
        value={form[key]}
        onChange={(e) => update(key)(e.target.value)}
        placeholder={placeholder}
        className={`mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/40 ${extraClass}`}
        data-testid={`${platform}-${key}`}
      />
      <span className="mt-1 block text-xs text-slate-500">{help}</span>
    </label>
  )

  return (
    <section
      className="bg-white rounded-xl border border-slate-200 shadow-sm"
      data-testid={`app-version-${platform}`}
    >
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-800">{APP_PLATFORM_LABELS[platform]}</h2>
        <span className="text-xs text-slate-500">
          {setting.updatedAt
            ? `最後に変えた日時 ${formatFeedbackDate(setting.updatedAt)}${setting.updatedBy ? `（${userLabel(setting.updatedBy)}）` : ''}`
            : 'まだ決めていません（何も求めません）'}
        </span>
      </div>
      <div className="p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {field(
            'minVersion',
            '最低バージョン',
            'これより古いと、閉じられない画面になり使えません。空なら止めません。',
            '例 1.0.0',
            'font-mono',
          )}
          {field(
            'recommendedVersion',
            '推奨バージョン',
            'これより古いと、1日1回お知らせ（閉じられる）。空なら出しません。',
            '例 1.1.0',
            'font-mono',
          )}
        </div>
        {field(
          'storeUrl',
          'ストアの URL',
          platform === 'android'
            ? '空なら Google Play の com.komaneko.app をひらきます。'
            : '空なら「App Store で『駒猫』をさがしてね」とだけ出ます。ストアに出したら入れてください。',
          PLACEHOLDER_URL[platform],
        )}
        <label className="block">
          <span className="block text-sm font-medium text-slate-700">表示する文（任意）</span>
          <textarea
            value={form.message}
            onChange={(e) => update('message')(e.target.value)}
            rows={2}
            placeholder="例 新しい詰将棋がふえたにゃ"
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/40"
            data-testid={`${platform}-message`}
          />
          <span className="mt-1 block text-xs text-slate-500">
            画面の説明の下に出ます。{APP_VERSION_MESSAGE_MAX_LENGTH}文字まで（いま{' '}
            {[...form.message.trim()].length}）
          </span>
        </label>
        {inputError && dirty && (
          <p className="text-sm text-red-600" role="alert">
            {inputError}
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          {savedMessage && <span className="text-sm text-emerald-700">{savedMessage}</span>}
          <button
            type="button"
            onClick={() => setForm(toFormValues(before))}
            disabled={!dirty}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            元に戻す
          </button>
          <button
            type="button"
            onClick={() => {
              setSaveError(null)
              setConfirming(true)
            }}
            disabled={!dirty || inputError !== null}
            className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark disabled:opacity-40"
            data-testid={`${platform}-save`}
          >
            保存する…
          </button>
        </div>
      </div>
      {confirming && (
        <ConfirmDialog
          platform={platform}
          before={before}
          after={after}
          busy={busy}
          error={saveError}
          onCancel={() => setConfirming(false)}
          onConfirm={save}
        />
      )}
    </section>
  )
}

export function AppVersion() {
  const [settings, setSettings] = useState<AppVersionSetting[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setSettings(await getAppVersionSettings())
    } catch (e) {
      setError(formatApiError(e, '読めませんでした'))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const onSaved = (saved: AppVersionSetting) =>
    setSettings((list) => list?.map((s) => (s.platform === saved.platform ? saved : s)) ?? null)

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800">アプリの版</h1>
        <p className="mt-1 text-sm text-slate-500">
          古いアプリを止める（最低）・新しい版を勧める（推奨）。アプリは起動したときと、前面に戻ったときに読みます。
          比べるのはストアで入れたアプリの版（app.json の version）です。
        </p>
        <p className="mt-1 text-sm text-slate-500">
          最低を上げるのは、新しい版がストアで公開されてから。間違えたら、空にするか下げれば、次にアプリを開いたときに消えます。
        </p>
      </div>
      {error && (
        <p className="mb-4 text-sm text-red-600 whitespace-pre-line" role="alert">
          {error}
        </p>
      )}
      {!settings && !error && <p className="text-sm text-slate-500">読み込み中…</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        {settings?.map((setting) => (
          <PlatformCard key={setting.platform} setting={setting} onSaved={onSaved} />
        ))}
      </div>
    </div>
  )
}
