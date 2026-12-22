#!/bin/bash
set -e
# Encode the committee's films (HLS, 720p) and the birthday song from imported_assets/ (the corrected
# documentary is in "updated assets/").
# Bump a film's .vN below and in src/media/final.ts when re-encoding it.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IN="$ROOT/imported_assets"; NEW="$ROOT/updated assets"; OUT="$ROOT/public/media/stream"
enc() { # name.vN src poster-second
  local d="$OUT/$1"; rm -rf "$d"; mkdir -p "$d"
  ffmpeg -v error -y -err_detect ignore_err -i "$2" \
    -vf "scale=-2:720:flags=lanczos,fps=25,format=yuv420p" \
    -c:v libx264 -preset slow -profile:v high -crf 23 -maxrate 1800k -bufsize 3600k -g 50 -keyint_min 50 -sc_threshold 0 \
    -af "loudnorm=I=-16:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 112k -ac 2 \
    -f hls -hls_time 6 -hls_playlist_type vod -hls_segment_type fmp4 \
    -hls_fmp4_init_filename init.mp4 -hls_segment_filename "$d/s%03d.m4s" "$d/index.m3u8"
  ffmpeg -v error -y -ss "$3" -i "$2" -frames:v 1 -vf "scale=-2:720" -q:v 3 "$d/poster.jpg"
  echo "done $1 $(du -sh "$d" | cut -f1)"
}
# The lighter versions of a film, for slow connections: 480p and 360p, cut at the same moments as the
# 720p so the player can change between them mid-film. H.264 at crf 28 is the "Low" preset (and 480p the
# smallest size) of our video-compressor app; the caps hold them to what a weak signal can carry.
lite() { # name.vN src
  local d="$OUT/$1"; rm -rf "$d/480p" "$d/360p"; mkdir -p "$d/480p" "$d/360p"
  ffmpeg -v error -y -err_detect ignore_err -i "$2" -filter_complex \
    "[0:v]fps=25,format=yuv420p,split[a][b];[a]scale=-2:480:flags=lanczos[v480];[b]scale=-2:360:flags=lanczos[v360];[0:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,asplit[a480][a360]" \
    -map "[v480]" -map "[a480]" -map "[v360]" -map "[a360]" \
    -c:v libx264 -preset slow -profile:v high -crf 28 -g 50 -keyint_min 50 -sc_threshold 0 \
    -maxrate:v:0 650k -bufsize:v:0 1300k -maxrate:v:1 300k -bufsize:v:1 600k \
    -c:a aac -ac 2 -b:a:0 96k -b:a:1 56k \
    -var_stream_map "v:0,a:0,name:480p v:1,a:1,name:360p" \
    -f hls -hls_time 6 -hls_playlist_type vod -hls_segment_type fmp4 \
    -hls_fmp4_init_filename init.mp4 -hls_segment_filename "$d/%v/s%03d.m4s" "$d/%v/index.m3u8"
  master "$1"
}
# master.m3u8 lists the three versions with their measured peak and average rates (bits per second).
master() { # name.vN
  local d="$OUT/$1" m="$OUT/$1/master.m3u8" v
  printf '#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-INDEPENDENT-SEGMENTS\n' > "$m"
  for v in "480p/ 854x480" "360p/ 640x360" " 1280x720"; do
    local sub="${v%% *}" res="${v##* }"
    local rate; rate=$(cd "$d/$sub" && awk -F'[:,]' '/^#EXTINF/{t=$2;next} /^s[0-9]+\.m4s/{c="stat -f %z " $0; c|getline z; close(c); b+=z; T+=t; if(t>2&&z*8/t>p)p=z*8/t} END{printf "BANDWIDTH=%d,AVERAGE-BANDWIDTH=%d",p,b*8/T}' index.m3u8)
    printf '#EXT-X-STREAM-INF:%s,RESOLUTION=%s,FRAME-RATE=25,CODECS="avc1.%s,mp4a.40.2"\n%sindex.m3u8\n' "$rate" "$res" "$(codec "$d/$sub"init*.mp4)" "$sub" >> "$m"
  done
  echo "done $1 $(du -sh "$d" | cut -f1)"
}
codec() { xxd -p "$1" | tr -d '\n' | sed -E 's/.*6176634301([0-9a-f]{6}).*/\1/'; }

KIDS="$IN/Kids_20261221_162617_0000.mp4"; TESTIMONIALS="$IN/Testimonials_ .mp4"; FILM="$NEW/Celebrating Our Father - 22nd Dec. 2026 V3.mp4"
# `stream.sh lite` makes only the lighter versions, the three films at once; `stream.sh master` only the lists;
# `stream.sh film` makes only the documentary, in every version.
if [ "$1" = lite ]; then
  lite kids.v1 "$KIDS" & lite testimonials.v1 "$TESTIMONIALS" & lite film.v2 "$FILM" & wait; exit
fi
if [ "$1" = master ]; then master kids.v1; master testimonials.v1; master film.v2; exit; fi
if [ "$1" = film ]; then enc film.v2 "$FILM" 60; lite film.v2 "$FILM"; exit; fi
enc kids.v1 "$KIDS" 3
enc testimonials.v1 "$TESTIMONIALS" 20
enc film.v2 "$FILM" 60
lite kids.v1 "$KIDS"; lite testimonials.v1 "$TESTIMONIALS"; lite film.v2 "$FILM"
# soundtrack
A="$ROOT/public/media/audio"
ffmpeg -v error -y -i "$IN/Birthday song for DAD.mp3" -map 0:a -af "loudnorm=I=-18:TP=-1.5" -ar 44100 -c:a aac -b:a 128k -movflags +faststart "$A/soundtrack.v1.m4a"
ffmpeg -v error -y -i "$IN/Birthday song for DAD.mp3" -map 0:a -af "loudnorm=I=-18:TP=-1.5" -ar 48000 -c:a libopus -b:a 96k "$A/soundtrack.v1.webm"
echo ALLDONE
