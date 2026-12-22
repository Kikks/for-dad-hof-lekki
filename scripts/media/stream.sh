#!/bin/bash
set -e
# Encode the committee's films (HLS, 720p) and the birthday song from imported_assets/.
# Bump the .vN suffix in this script and in src/media/final.ts when re-encoding.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IN="$ROOT/imported_assets"; OUT="$ROOT/public/media/stream"
enc() { # name src
  local d="$OUT/$1.v1"; rm -rf "$d"; mkdir -p "$d"
  ffmpeg -v error -y -err_detect ignore_err -i "$IN/$2" \
    -vf "scale=-2:720:flags=lanczos,fps=25,format=yuv420p" \
    -c:v libx264 -preset slow -profile:v high -crf 23 -maxrate 1800k -bufsize 3600k -g 50 -keyint_min 50 -sc_threshold 0 \
    -af "loudnorm=I=-16:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 112k -ac 2 \
    -f hls -hls_time 6 -hls_playlist_type vod -hls_segment_type fmp4 \
    -hls_fmp4_init_filename init.mp4 -hls_segment_filename "$d/s%03d.m4s" "$d/index.m3u8"
  ffmpeg -v error -y -ss "$3" -i "$IN/$2" -frames:v 1 -vf "scale=-2:720" -q:v 3 "$d/poster.jpg"
  echo "done $1 $(du -sh "$d" | cut -f1)"
}
enc kids "Kids_20261221_162617_0000.mp4" 3
enc testimonials "Testimonials_ .mp4" 20
enc film "Celebrating Our Father - 22nd Dec. 2026 V2.mp4" 60
# soundtrack
A="$ROOT/public/media/audio"
ffmpeg -v error -y -i "$IN/Birthday song for DAD.mp3" -map 0:a -af "loudnorm=I=-18:TP=-1.5" -ar 44100 -c:a aac -b:a 128k -movflags +faststart "$A/soundtrack.v1.m4a"
ffmpeg -v error -y -i "$IN/Birthday song for DAD.mp3" -map 0:a -af "loudnorm=I=-18:TP=-1.5" -ar 48000 -c:a libopus -b:a 96k "$A/soundtrack.v1.webm"
echo ALLDONE
