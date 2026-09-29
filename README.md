# common-agent-cards — Adaptive Card 資産管理プロジェクト

汎用 3 エージェント（**ケイヒナビ**／**ジンケイナビ**／**ヘルプナビ**）で使う Adaptive Card を、
TypeScript で一元管理・検証・ビルドするプロジェクトです。
Copilot Studio へ貼り付けるカード JSON を、テンプレートとサンプルデータから生成します。

親リポジトリは [`copilot-studio-common-agents`](https://github.com/haroharo0812/copilot-studio-common-agents) です。

## フォルダー構成

```
cards-project/
├── cards/
│   ├── keihi/      経費（ケイヒナビ）のカード
│   ├── jinkei/     人件費（ジンケイナビ）のカード
│   └── helpdesk/   ヘルプデスク（ヘルプナビ）のカード
├── src/
│   ├── build.ts        テンプレートとサンプルデータを結合して検証・ビルドする
│   └── img2base64.ts   画像を Base64 に変換してカードへ埋め込む
└── dist/           ビルド結果（Copilot Studio へ貼り付ける JSON）
```

各エージェントのカードは同じ並びで揃えています。

| 接頭辞 | 役割 |
| --- | --- |
| `10_` | メニューカード |
| `20_` | 入力カード |
| `21_` | 結果カード（`${}` テンプレート。`.data.json` が表示確認用のサンプルデータ） |
| `30_` | 申請・登録フォーム |
| `31_` | 受付完了カード |
| `40_` | 一覧カード（`$data` による繰り返し） |

## 使い方

```
npm install
npm run build     カードをビルドして dist へ出力
npm run check     テンプレートとサンプルデータの整合を厳密に検証
npm run img       画像を Base64 に変換
```

`21_` と `31_` のカードは `${}` プレースホルダーを持つテンプレートです。
同名の `.data.json` を当てて表示を確認してから、Copilot Studio のノードへ貼り付けます。

---

Microsoft 365 Agents Toolkit（VS Code 拡張）の Adaptive Card Previewer と組み合わせて使うことを想定しています。
