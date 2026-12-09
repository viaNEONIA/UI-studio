# 実装済み対策の検証記録

更新日：2026年12月9日（日本時間）

## PR #42

- 範囲指定スタンプ・背景透過・不透明度・登録前プレビューを実装。
- 未収録文字は通常／注釈編集用PDFで「〓」に置換し、警告と一覧TXTを出力。元のノートは保持。
- 承認済みラフのボタン配置、中央の表示切替、パネルアイコンの開閉連動と説明領域を実装。
- FreeTextCalloutの線色をDAの非ストローク色（rg）に、文字色をRC／DSに保存して分離。従来は文字色をrg、線色をRGに書き足していたため、外部ソフトの再描画時に線色が変わり得た。背景色Cと初期表示APは維持。

技術根拠：実装元の[FreeText仕様説明](https://www.embedpdf.com/docs/engine/annotations/free-text#how-its-stored)。PDF注釈のDA・RC・DS・Cを分離して保存する形式を参照。独立したMuPDFの再編集・再保存でも線色を指定するDAが赤のまま保持されることを確認。

## 利用者実機評価（2026年12月8日）

03 回転出力、04 Acrobat引き出し線色、05 Acrobat文字方向、07 コメント作成者、08 複数図形・スタンプ回転、17 HTML取り込み、22 PDFレイヤー保持（現行仕様に対する評価）は実機OK。対象版・環境・試験条件の詳細は未提供。

## 残る検証

06 日本語フォント互換性（編集・保存・再表示・印刷）は未評価。23 未収録文字の記号対策は実装済み、実機評価は未実施。その他未評価項目09〜16、18、29は[開発評価・対応方針](DEVELOPMENT_POLICY.md)に従う。Acrobat関連の過去経緯は[Issue #41](https://github.com/viaNEONIA/UI-studio/issues/41)参照。

## 自動検証

PR #54の[CI](https://github.com/viaNEONIA/UI-studio/actions/runs/48073922811)は成功。実機報告と自動検証を区別する。

PR #71の[CI](https://github.com/viaNEONIA/UI-studio/actions/runs/48260378443)は成功。実機試験の手順と正式版判定は[RELEASE_VALIDATION.md](RELEASE_VALIDATION.md)を参照。
