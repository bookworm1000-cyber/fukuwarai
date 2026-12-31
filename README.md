# 福笑い

[ブラウザであそぶ](https://bookworm1000-cyber.github.io/fukuwarai/)

左上の「撮ってあそぶ」でカメラを開き、「撮る」→「これで遊ぶ」と進みます。3秒タイマーを使って撮影することもできます。右上の写真アイコンからはアルバムの写真を選べます。見本のままでも遊べます。

- 顔を拡大して輪郭を再検出し、写真ごとに切り抜きます。白いふちを確認し、「切り抜きを調整」で各パーツの位置・幅・高さを直せます。
- パーツの下の色は左右の頬からあごの輪郭のすぐ内側で自動的に決めます。「肌色を調整」で仕上がりを確認し、「写真から色を選ぶ」で自分の写真をタップして変更できます。「輪郭から自動」で元に戻せます。
- 自分の写真では元の位置からスタート。「全部外す」で6つのパーツをトレイに戻せます。
- 顔の上にパーツをドラッグ。パーツを選んでから置きたい場所をタップしても遊べます。
- 顔の上のパーツをタップすると15度ずつ回転します。パーツをトレイに戻せます。
- 目に斜線のボタンで目隠しに切り替えます。置いたパーツは「できあがり」まで隠れます。
- 完成画面では元の写真との比較、PNG保存、対応端末での共有ができます。
- キーボードでは Tab でパーツを選び、Enter で配置・回転、矢印キーで移動できます。

## 写真とカメラ

撮影と画像処理はブラウザ内で行います。写真や顔の位置はサーバーに送らず、ブラウザの永続ストレージにも保存しません。自分の写真を使う際は Google の配信元から顔検出モデルを取得します。画像の保存や共有は利用者の操作で行います。カメラは HTTPS または localhost で、利用を許可した場合のみ動作します。顔の向きや照明、眼鏡、前髪などにより切り抜きにずれが生じます。

## ローカルでの起動

ビルド不要です。このディレクトリで `python -m http.server 8000 --bind 127.0.0.1` を実行し、http://localhost:8000/ を開きます。公開は GitHub Pages の main ブランチ直下です。

## 素材とライブラリ

- 顔の位置推定は [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) を利用しています。[Tasks Vision 0.10.35](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.35) の JS と WebAssembly のライセンスは [Apache 2.0](assets/Apache-2.0.txt) です。モデルは [Google の配信版](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) を使用します。
- 題字は [Yuji Syuku](https://fonts.google.com/specimen/Yuji+Syuku) のサブセットです。[SIL Open Font License 1.1](assets/OFL.txt)
- 見本の顔は画像生成による架空の人物です。
