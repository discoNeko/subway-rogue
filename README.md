# 地下鉄ローグライク (subway-rogue)

地上に戻れなくなった地下鉄の駅を、下へ下へ。深くなるほどおかしくなる駅で本物の下り口を探し、B10F の始発電車に乗る 3D ローグライク(試作)。

**遊ぶ:** https://disconeko.github.io/subway-rogue/

- 遊び方と操作: [notes/README.md](notes/README.md)
- 設計ドキュメント: [docs/design.md](docs/design.md)

## 動かし方

ビルドは不要です。ES モジュールを使うため、`file://` ではなく http サーバー経由で開いてください。

```bash
python3 -m http.server 8000
```

`index.html` がモジュール版です。three.js は CDN(unpkg)から読み込みます。

### 1 ファイル版

```bash
python3 tools/build_single.py
```

モジュール群を 1 つの HTML(`subway-rogue.html`)にまとめます。
