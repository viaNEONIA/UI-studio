# 会議ノート — ChatGPT Work 引継ぎ指示

## 対象
- Repository: `viaNEONIA/UI-studio`
- Software: 会議ノート（旧名称 UI Studio）
- Baseline: v0.6
- Runtime: 静的HTML/CSS/JavaScript、PCブラウザ
- 目的: 図面への書込み・会議メモ・会議資料・UIラフの編集。PC内の単独HTMLで使用する。

## 最初の作業（優先順）
[開発評価・対応方針](DEVELOPMENT_POLICY.md)を正本とする。未収録文字、UI回帰対策、ソース分割、文書整合性、リリース管理を優先し、単独HTML配布・旧JSON互換を維持する。未評価項目は実機確認で分類する。

## 完了条件
- 変更はPull Requestで提出する。
- テストの実行コマンド・結果・未検証項目を明記する。
- UIのスクリーンショットはテストで取得した実画面を使い、生成イメージと混同しない。
- JSONの旧形式を壊さない。破壊的変更時は移行手順を添える。
- PC内で使う `dist/index.html` の単独動作と、CIの配布物 `kaigi-note-app` の生成を確認する。GitHub Pagesへの公開は不要。

## 注意
- 単体テストとChromium E2Eを両方実行する。自動テストのみで実機互換性を保証しない。
- ユーザーのUI設計JSONに個人情報が含まれる可能性がある。テストにはダミーデータを使う。
- 外部コンテンツのHTML埋め込みはXSS等のリスクを検討する。
