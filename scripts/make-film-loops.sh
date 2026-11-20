#!/bin/bash
# Cuts uncanny ping-pong loops from public-domain Prelinger films.
# Usage: make_loops.sh <footage dir> <output dir>
set -euo pipefail
SRC="$1"
OUT="$2"
mkdir -p "$OUT"

# Off-world grade: teal shadows, warm-magenta highlights, lifted blacks, a little softness.
GRADE="curves=r='0/0.06 0.45/0.47 1/0.93':g='0/0.09 0.5/0.47 1/0.88':b='0/0.13 0.5/0.46 1/0.8',eq=saturation=0.85:contrast=0.95,gblur=sigma=1.2"
# Fill 16:9 at 854x480 from any source.
FRAME="scale=854:480:force_original_aspect_ratio=increase,crop=854:480,setsar=1"
# Left half + its mirror image: near-perfect symmetry.
MIRROR="crop=iw/2:ih:0:0,split[l][r];[r]hflip[rf];[l][rf]hstack"

make() {
  if [ -n "${ONLY:-}" ] && [ "$1" != "$ONLY" ]; then return; fi
  local name="$1" file="$2" start="$3" dur="$4" pre="$5" mirror="$6"
  local chain="trim=start=${start}:duration=${dur},setpts=PTS-STARTPTS"
  [ -n "$pre" ] && chain="${chain},${pre}"
  chain="${chain},${FRAME}"
  if [ "$mirror" = "yes" ]; then chain="${chain},${MIRROR}"; fi
  # Slow to ~65%, 24 fps, grade, then forward + reversed for a seamless back-and-forth loop.
  local graph="[0:v]${chain},setpts=PTS/0.65,fps=24,${GRADE},split[f][b];[b]reverse[rv];[f][rv]concat=n=2:v=1:a=0,format=yuv420p[v]"
  ffmpeg -v error -y -i "$SRC/$file" -filter_complex "$graph" -map "[v]" -an \
    -c:v libvpx-vp9 -b:v 0 -crf 42 -row-mt 1 -deadline good -cpu-used 2 "$OUT/$name.webm"
  ffmpeg -v error -y -i "$SRC/$file" -filter_complex "$graph" -map "[v]" -an \
    -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart "$OUT/$name.mp4"
  ffmpeg -v error -y -i "$OUT/$name.mp4" -frames:v 1 -q:v 4 "$OUT/$name.jpg"
  echo "$name: $(du -h "$OUT/$name.webm" | cut -f1) webm, $(du -h "$OUT/$name.mp4" | cut -f1) mp4"
}

# name            file                     start dur  pre-filter   mirror
make murmuration   rome.ogv                 9     9    "hflip"      yes
make shorebirds    flockswarming.mp4        46    9    ""           no
make water-lily    lily-timelapse.ogv       0     12   ""           no
make lily-pond     lilies-singapore.webm    0     10   ""           no
make record        record.webm              2     9    ""           no
make lamp-of-memory lamp-of-memory.mp4      86    9    ""           yes
make stardust      stardust.mp4             114   9    ""           yes
