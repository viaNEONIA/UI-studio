# 第三者ライセンス

会議ノート本体のライセンスは未設定です。本書は第三者資産の整理であり、本体の利用許諾を変更するものではありません。

## 主な依存資産

| 資産 | ライセンス（package-lock.jsonの宣言） |
| --- | --- |
| PDF.js | Apache-2.0 |
| pdf-lib / fontkit | MIT |
| html2canvas | MIT |
| JSZip | MIT または GPL-3.0以降（MITを選択） |
| Kaigi Note Sans JP | SIL OFL 1.1（改変フォント） |

Ajvは廃止済みのAI指示JSON生成用だったため依存から削除しました。PPTX出力の廃止によりPptxGenJSも削除しました。jsPDFは試験用PDFの生成に限って使用する開発依存です。DOMPurifyはjsPDFの間接的な開発用オプション依存として残りますが、製品バンドルには含まれません。実際の同梱一覧・正確なバージョン・原文はビルド済み THIRD_PARTY_NOTICES.txt を参照してください。

## 配布管理

ビルドはesbuildのmetafileから、PDF workerと本体バンドルに実際に出力されたパッケージを特定します。ネストされた依存関係もpackage-lock.jsonのパスで区別します。ライセンス情報または原文がない場合は原則としてビルドを失敗させ、個別に確認します。別途同梱されるPDF.jsの標準フォント・CMap・WASMの通知文書と改変日本語フォントの原文も収集します。

原文は配布ZIP内の THIRD_PARTY_NOTICES.txt と単独HTMLの非実行テンプレート（thirdPartyNotices）に収録します。単独HTMLのソースからも確認できます。第三者の著作権表示は削除しません。

この仕組みは収集漏れ防止であり、すべてのライセンス義務の法的適合を保証するものではありません。依存更新時には新規ライセンス、NOTICE、資産の追加をレビューします。本体の利用条件と正式配布の可否は別途判断します。


## fontkit 1.1.1 の例外

npm 配布物の package.json と README は MIT を宣言していますが、独立した LICENSE ファイルを収録していません。元プロジェクト [foliojs/fontkit の MIT 原文](https://github.com/foliojs/fontkit/blob/9cfc8a21db0aa7199744e527db87aa82dd24756d/LICENSE) をそのまま保管し、配布済み ESM の著作権・ライセンスコメントと合わせて収録します。これは元プロジェクトの原文であり、フォーク版固有のライセンスファイルを確認できたという意味ではありません。例外はバージョン・MIT 宣言・ESM の SHA-256 が一致する場合に限ります。更新時には再調査が必要です。既にバンドルされた間接依存の完全な一覧は esbuild だけでは確定できないため、正式配布前の手動確認事項とします。
