# 強制アップデート（`feature/force-update`）

古いアプリを使えなくする（最低バージョン）と、新しい版を勧める（推奨バージョン）仕組み。
値は DB に置き、管理画面の「アプリの版」で iPhone・Android ごとに変える。

## 前の仕組みとの違い

前は、サーバーが全レスポンスに `X-Min-App-Version`（環境変数 `MIN_APP_VERSION`、既定 `0.0.0`）を付け、アプリが見ていた。

- プラットフォームを分けられない（iPhone だけ審査が遅れると困る）
- 変えるたびに Fly の設定を変えて再起動が要る
- ストアの URL がアプリに書き込まれている（App Store の id が仮）
- 推奨（閉じられるお知らせ）がない
- ログインの前（はじめの画面）は API を呼ばないので、確かめられない

まだストアに出ていない（ヘッダを見る版を持つ利用者はいない）ので、ヘッダと `MIN_APP_VERSION` はやめて、下の API に置きかえる。

## 決めたこと

| 場所 | 内容 |
|---|---|
| DB | `app_version_settings`（migration `20270101000010_add_app_version_settings`。表を足すだけ）。`platform`（`ios` / `android`、主キー）・`min_version`・`recommended_version`・`store_url`・`message`（どれも NULL 可）・`updated_at`・`updated_by_id`（変えた管理者。消えたら NULL） |
| 値がないとき | 行がない・列が NULL なら、何も求めない（今のアプリはそのまま使える） |
| 公開 API | `GET /api/app-version?platform=ios\|android`（ログイン不要）。`{ data: { platform, minVersion, recommendedVersion, storeUrl, message } }`。行がなければ全部 `null` |
| 管理 API | `GET /api/admin/app-version`（両方）、`PUT /api/admin/app-version/:platform`（管理者だけ。4つの値をまとめて書く。`null` で消す） |
| 入力の決まり | 版は `1.2.3` のような数字と点（1〜4つの区切り、先頭の0なし）。推奨は最低以上。ストアの URL は `https://` だけ（500文字まで）。文は200文字まで。空の文字は `null` |
| 比べ方 | `@komaneko/shared` の `compareVersions`（`1.10.0 > 1.9.0`、`1.0` と `1.0.0` は同じ）と `decideAppUpdate`（`required` / `recommended` / `none`）。どちらかの版が読めなければ `none`（止めない） |
| アプリ | 起動したとき・前面に戻ったとき（30秒に1回まで）に API を読む。ログインの前でも・ゲストでも同じ（認証を付けない） |
| 最低より古い | 閉じられない画面（Android の戻るでも閉じない）。駒猫の絵・「新しいバージョンにしてにゃ」・管理画面の文・「ストアをひらく」 |
| 推奨より古い | 閉じられるお知らせ（「あとで」）。端末の日付で1日1回まで（`@komaneko/appUpdate.recommendShownDate`） |
| 通信できない・エラー | 何も出さない（前に「最低より古い」と出ていても、読めなかったときは今の表示をそのままにする。読めて `none` になったら消す） |
| 待ち時間 | 5秒で打ち切る（画面は止めない。確かめは裏で行う） |
| ストアの URL がないとき | Android は `https://play.google.com/store/apps/details?id=com.komaneko.app` を使う。iPhone は「App Store で『駒猫』をさがしてね」と出し、ボタンを出さない |
| 飛ばす | Expo Go と開発中（`__DEV__`）は確かめない。`EXPO_PUBLIC_FORCE_UPDATE_CHECK=1` で確かめる（画面を見るとき） |
| 管理画面 | 「アプリの版」（`/app-version`）。iPhone・Android の2つのカード。保存の前に「前 → 後」のダイアログ。最低を上げるときは注意の文を赤で出す。本番につないでいるときは、さらに「本番」と打つ |

### アプリの版はどれを比べるか

ストアで直せるのはネイティブのビルド（バイナリ）なので、**ビルドに入った版**（`expo-application` の `nativeApplicationVersion`。iOS の `CFBundleShortVersionString`、Android の `versionName`）を比べる。
`Constants.expoConfig.version` は、EAS Update（OTA）を入れると「OTA を出したときの app.json」の値になり、ビルドの版とずれることがあるので使わない。
Expo Go（確かめるとき）は `nativeApplicationVersion` が Expo Go 自身の版になるので、`expoConfig.version` を使う。

`appVersionSource: remote` で EAS が数えるのはビルド番号（`buildNumber` / `versionCode`）だけで、`version`（1.0.0 など）は app.json のまま。**ストアに出すたびに app.json の `version` を上げる**（上げないと最低バージョンで古い版を区別できない）。

## EAS Update（OTA）との関係

いまは `expo-updates` を入れていない（OTA は使っていない）。入れるときは次のようにする。

- `runtimeVersion` は `{ "policy": "appVersion" }`（または `fingerprint`）にする。OTA は同じ runtimeVersion のビルドにしか届かないので、ネイティブが違う古いビルドに新しい JS が行って落ちることはない
- JS だけの直しは OTA で届けられるので、最低バージョンを上げなくてよい。最低バージョンを上げるのは、ネイティブの変更（SDK を上げた、ネイティブのライブラリを足した）や、古いビルドと API の約束が合わなくなったとき
- 比べるのはビルドの版（上のとおり）。OTA を当てても `nativeApplicationVersion` は変わらないので、OTA を当てた古いビルドも正しく「古い」とわかる
- OTA の JS が読めずに落ちるときは expo-updates が前の JS に戻す。強制アップデートの画面はアプリの JS にあるので、JS が動けば出る
- OTA でこの仕組みの文言・見た目を直すことはできる（API の形を変えるなら、古い JS のことも考える）

## 出し方（リリースのとき）

1. ストアに出して URL が決まったら、管理画面「アプリの版」でストアの URL を入れる（Android は入れなくても Play の URL になる）
2. ふだんは最低・推奨を空のままにする
3. 新しい版を勧めたいとき: ストアで新しい版が**両方とも**公開されてから、推奨をその版にする
4. 古い版を止めたいとき: 新しい版がストアで公開され、端末で入れられるのを確かめてから、最低を上げる（審査の前に上げると、その OS の人が全員使えなくなる）
5. 間違えて上げたら、管理画面で戻す（次に前面に戻したとき消える。閉じられない画面のままでも、アプリに戻れば確かめ直す）

## 気づいたこと

- SDK 58 の Expo Go（Android）は `Constants.executionEnvironment` が `storeClient` ではなく `bare` になっていた（2027-01-01、エミュレーター）。そのままだと Expo Go の版（58.0.7）と比べてしまうので、アプリの ID（`host.exp.exponent`）でも Expo Go かを見る（`isExpoGo`）。設定画面のビルド番号も同じ判定にした

## 確かめたこと（2027-01-01、手元の API と DB、Android のエミュレーター komaneko_pixel の Expo Go）

アプリの版は app.json の 1.0.0。`EXPO_PUBLIC_FORCE_UPDATE_CHECK=1` で確かめた。

| 画像 | 内容 |
|---|---|
| [01](images/force-update/01-admin-empty.png) | 管理画面「アプリの版」（まだ決めていない） |
| [02](images/force-update/02-admin-input-error.png) | 推奨が最低より低い（保存できない） |
| [03](images/force-update/03-admin-confirm.png) | 保存の前の確かめ（前 → 後と注意） |
| [04](images/force-update/04-admin-saved.png) | 保存したあと |
| [11](images/force-update/11-app-required.png) | 最低（1.1.0）より古い: 閉じられない画面（Android の戻るでも閉じない） |
| [12](images/force-update/12-app-recommended.png) | 推奨（1.2.0）より古い: 閉じられるお知らせ |
| [13](images/force-update/13-app-recommended-once-a-day.png) | 「あとで」のあと、前面に戻しても同じ日は出ない |
| [14](images/force-update/14-app-up-to-date-guest.png) | 新しい（最低・推奨とも 1.0.0）: 何も出ない。ゲストで入ったホーム |
| [15](images/force-update/15-app-offline.png) | 通信できない（最低を 9.0.0 にして、API につながらないようにした）: 止めずに使える |
