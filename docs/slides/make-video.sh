#!/usr/bin/env bash
# Renders the 8 slides of index.html to PNG with headless Chrome and joins
# them into a silent MP4 (5 s per slide, 0.5 s crossfades).
# Usage: docs/slides/make-video.sh   (works from any directory)
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$DIR/out"
SLIDES=8
HOLD=5      # seconds each slide is on screen, crossfade included
FADE=0.5    # crossfade length in seconds
FPS=30
CHROME="${CHROME:-google-chrome-stable}"

command -v "$CHROME" >/dev/null || { echo "Missing: $CHROME" >&2; exit 1; }
command -v ffmpeg >/dev/null || { echo "Missing: ffmpeg" >&2; exit 1; }

mkdir -p "$OUT"
PROFILE="$OUT/.chrome-profile"   # keeps Chrome's scratch files inside out/
trap 'rm -rf "$PROFILE"' EXIT

for n in $(seq 1 "$SLIDES"); do
  png="$OUT/slide-$n.png"
  rm -f "$png"
  "$CHROME" --headless=new --no-sandbox --hide-scrollbars \
    --user-data-dir="$PROFILE" \
    --window-size=1920,1080 --virtual-time-budget=4000 \
    --screenshot="$png" "file://$DIR/index.html?print#$n" >/dev/null 2>&1
  [ -s "$png" ] || { echo "Screenshot failed for slide $n" >&2; exit 1; }
  echo "slide $n -> $png"
done

# Build the xfade chain: each transition starts (HOLD - FADE) after the previous one.
inputs=()
filter=""
for n in $(seq 1 "$SLIDES"); do
  inputs+=(-loop 1 -framerate "$FPS" -t "$HOLD" -i "$OUT/slide-$n.png")
  filter+="[$((n - 1)):v]scale=1920:1080,setsar=1,format=yuv420p[s$n];"
done
prev="s1"
for n in $(seq 2 "$SLIDES"); do
  offset=$(awk -v k="$((n - 1))" -v h="$HOLD" -v f="$FADE" 'BEGIN { printf "%.3f", k * (h - f) }')
  filter+="[$prev][s$n]xfade=transition=fade:duration=$FADE:offset=$offset[x$n];"
  prev="x$n"
done
filter="${filter%;}"

ffmpeg -y -loglevel error "${inputs[@]}" \
  -filter_complex "$filter" -map "[$prev]" \
  -c:v libx264 -pix_fmt yuv420p -r "$FPS" -an -movflags +faststart \
  "$OUT/tridi.mp4"

echo "video -> $OUT/tridi.mp4"
