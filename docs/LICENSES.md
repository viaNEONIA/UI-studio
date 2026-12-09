# 第三者ライセンス

会議ノート本体のライセンスは未設定です。本書は第三者資産の整理であり、本体の利用許諾を変更するものではありません。

## 主な依存資産

| 資産 | ライセンス（package-lock.jsonの宣言） |
| --- | --- |
| PDF.js | Apache-2.0 |
| pdf-lib / fontkit | MIT |
| html2canvas / PptxGenJS / Ajv | MIT |
| JSZip | MIT または GPL-3.0以降（MITを選択） |
| DOMPurify | MPL-2.0 または Apache-2.0（Apache-2.0を選択） |
| Kaigi Note Sans JP | SIL OFL 1.1（改変フォント） |

依存宣言には未使用のライブラリも含まれます。実際の同梱一覧・正確なバージョン・原文はビルド済み THIRD_PARTY_NOTICES.txt を参照してください。

## 配布管理

ビルドはesbuildのmetafileから、PDF workerと本体バンドルに実際に出力されたパッケージを特定します。ネストされた依存関係もpackage-lock.jsonのパスで区別します。ライセンス情報または原文がない場合はビルドを失敗させ、個別に確認します。別途同梱されるPDF.jsの標準フォント・CMap・WASMの通知文書と改変日本語フォントの原文も収集します。

原文は配布ZIP内の THIRD_PARTY_NOTICES.txt と単独HTMLの非実行テンプレート（thirdPartyNotices）に収録します。単独HTMLのソースからも確認できます。第三者の著作権表示は削除しません。

この仕組みは収集漏れ防止であり、すべてのライセンス義務の法的適合を保証するものではありません。依存更新時には新規ライセンス、NOTICE、資産の追加をレビューします。本体の利用条件と正式配布の可否は別途判断します。
