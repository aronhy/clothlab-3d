#!/bin/zsh
cd "$(dirname "$0")"
PORT=4177
(sleep 0.8 && open "http://127.0.0.1:${PORT}/") &
echo "ClothLab 3D running at http://127.0.0.1:${PORT}/ (按 Ctrl+C 退出)"
python3 -m http.server "$PORT" --bind 127.0.0.1
