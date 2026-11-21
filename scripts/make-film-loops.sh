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

# Darker, stranger grades for the later loops. Whites are capped at about 0.35-0.6 so even a lamp or white fog
# stays dim under the text; blacks are lifted a touch so they read as murky film, not empty black.
# Crimson: deep red, the green and blue channels pressed down.
CRIMSON="curves=r='0/0.05 0.5/0.36 1/0.6':g='0/0.02 0.5/0.12 1/0.27':b='0/0.03 0.5/0.11 1/0.25',eq=saturation=1.1,gblur=sigma=1.6"
# Sodium: the orange of an old street lamp.
SODIUM="curves=r='0/0.05 0.5/0.34 1/0.56':g='0/0.03 0.5/0.2 1/0.37':b='0/0.02 0.5/0.07 1/0.16',gblur=sigma=1.4"
# Sickly green-teal, day turned to a murky night.
SICKLY="curves=r='0/0.03 0.5/0.13 1/0.3':g='0/0.06 0.5/0.26 1/0.5':b='0/0.06 0.5/0.22 1/0.44',eq=saturation=0.7,gblur=sigma=1.4"

# Time effects, applied before the ping-pong so the loop point stays seamless.
# Double exposure: each frame laid over the one 8 frames (a third of a second) earlier.
GHOST="tmix=frames=9:weights='1 0 0 0 0 0 0 0 1'"
# Bright things leave slowly fading trails.
TRAIL="lagfun=decay=0.93"
# A dropped frame every 13: a barely-there stutter.
STUTTER="select='not(eq(mod(n,13),0))',setpts=N/24/TB"
# A slow push-in (about 10% over the cut); upscaled first so the zoom does not jitter.
PUSH="scale=1708:960,zoompan=z='1+0.0006*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=854x480:fps=24"

make() {
  if [ -n "${ONLY:-}" ] && [ "$1" != "$ONLY" ]; then return; fi
  local name="$1" file="$2" start="$3" dur="$4" pre="$5" mirror="$6"
  # Optional: speed (share of the original), grade, time effects after the 24 fps step.
  local speed="${7:-0.65}" grade="${8:-$GRADE}" post="${9:-}"
  local chain="trim=start=${start}:duration=${dur},setpts=PTS-STARTPTS"
  [ -n "$pre" ] && chain="${chain},${pre}"
  chain="${chain},${FRAME}"
  if [ "$mirror" = "yes" ]; then chain="${chain},${MIRROR}"; fi
  # Slow down (65% unless set), 24 fps, time effects, grade, then forward + reversed for a seamless back-and-forth loop.
  chain="${chain},setpts=PTS/${speed},fps=24"
  [ -n "$post" ] && chain="${chain},${post}"
  local graph="[0:v]${chain},${grade},split[f][b];[b]reverse[rv];[f][rv]concat=n=2:v=1:a=0,format=yuv420p[v]"
  ffmpeg -v error -y -i "$SRC/$file" -filter_complex "$graph" -map "[v]" -an \
    -c:v libvpx-vp9 -b:v 0 -crf 42 -row-mt 1 -deadline good -cpu-used 2 "$OUT/$name.webm"
  ffmpeg -v error -y -i "$SRC/$file" -filter_complex "$graph" -map "[v]" -an \
    -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart "$OUT/$name.mp4"
  ffmpeg -v error -y -i "$OUT/$name.mp4" -frames:v 1 -q:v 4 "$OUT/$name.jpg"
  echo "$name: $(du -h "$OUT/$name.webm" | cut -f1) webm, $(du -h "$OUT/$name.mp4" | cut -f1) mp4"
}

# Frost: cold grey, whites held at about 0.5 so a white lake stays dim under the text.
FROST="curves=r='0/0.04 0.5/0.22 1/0.46':g='0/0.05 0.5/0.24 1/0.49':b='0/0.07 0.5/0.28 1/0.56',eq=saturation=0.55,gblur=sigma=0.8"

# Mist: frost with the mid-tones lifted, for photos that are mostly mid-greys (frost would sink them to black).
MIST="curves=r='0/0.07 0.5/0.34 1/0.56':g='0/0.08 0.5/0.36 1/0.58':b='0/0.1 0.5/0.4 1/0.64',eq=saturation=0.6,gblur=sigma=0.8"

# A still photograph made into a loop: a 16:9 band cut from it, a slow push-in towards a point (fx, fy in the
# 1708x960 working frame), drifting grain and a faint breathing of the light, then forward + reversed like the rest.
# move: "push" (default) creeps in towards (fx, fy); "drift" slides sideways across the frame at a fixed 1.2x, for
# photos that are already all motion. post: optional time effects (e.g. "$GHOST"), as for the video loops.
make_still() {
  if [ -n "${ONLY:-}" ] && [ "$1" != "$ONLY" ]; then return; fi
  local name="$1" file="$2" crop="$3" fx="$4" fy="$5" dur="$6" grade="$7" move="${8:-push}" post="${9:-}"
  local chain="${crop},scale=1708:960,setsar=1"
  if [ "$move" = "drift" ]; then
    chain="${chain},zoompan=z='1.2':x='(iw-iw/zoom)*on/($dur*24)':y='${fy}-ih/zoom/2':d=1:s=854x480:fps=24"
  else
    chain="${chain},zoompan=z='min(1+0.0007*on,1.15)':x='${fx}-iw/zoom/2':y='${fy}-ih/zoom/2':d=1:s=854x480:fps=24"
  fi
  chain="${chain},noise=alls=14:allf=t+u,eq=eval=frame:brightness='0.025*sin(2*PI*t/3.5)'"
  [ -n "$post" ] && chain="${chain},${post}"
  local graph="[0:v]${chain},${grade},split[f][b];[b]reverse[rv];[f][rv]concat=n=2:v=1:a=0,format=yuv420p[v]"
  ffmpeg -v error -y -loop 1 -framerate 24 -t "$dur" -i "$SRC/$file" -filter_complex "$graph" -map "[v]" -an \
    -c:v libvpx-vp9 -b:v 0 -crf 42 -row-mt 1 -deadline good -cpu-used 2 "$OUT/$name.webm"
  ffmpeg -v error -y -loop 1 -framerate 24 -t "$dur" -i "$SRC/$file" -filter_complex "$graph" -map "[v]" -an \
    -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart "$OUT/$name.mp4"
  ffmpeg -v error -y -i "$OUT/$name.mp4" -frames:v 1 -q:v 4 "$OUT/$name.jpg"
  echo "$name: $(du -h "$OUT/$name.webm" | cut -f1) webm, $(du -h "$OUT/$name.mp4" | cut -f1) mp4"
}

# name            file                     start dur  pre-filter   mirror
make murmuration   rotterdam.webm           0     8    "crop=960:540:160:40" yes
make shorebirds    flockswarming.mp4        46    9    ""           no
make water-lily    lily-timelapse.ogv       0     12   ""           no
make lily-pond     lilies-singapore.webm    0     10   ""           no
make record        record.webm              2     9    ""           no
make lamp-of-memory lamp-of-memory.mp4      86    9    ""           yes
make stardust      stardust.mp4             114   9    ""           yes

# Later loops: slower (40-55%), darker grades, ghosts, trails and stutters.
# name         file                     start dur  pre-filter                    mirror speed grade      time effects
make gramophone gramophone.webm         62    6    "crop=440:248:380:200"         no     0.5  "$SODIUM"  "$GHOST,$STUTTER"
make needle     player.webm             3     5    "hflip"                        yes    0.45 "$CRIMSON" "$GHOST"
make candle     candle.webm             10    5    ""                             yes    0.45 "$CRIMSON" "$TRAIL,$PUSH"
make fog-lake   fog.webm                1     6    ""                             no     0.5  "$SICKLY"  "$GHOST,$PUSH"
make moths      moths.webm              2     6    "crop=1080:608:0:0"            no     0.55 "$SODIUM"  "$TRAIL"
make frost-wood conifer.webm            4     6    ""                             yes    0.5  "$SICKLY"  "$GHOST,$STUTTER"

# From a still photograph (the site author's own).
# name   file       crop (16:9 band)        push towards  dur  grade
make_still swan  swan.jpg   "crop=1500:844:0:1150"  810 590       8    "$FROST"
make_still blur  flock.jpg  "crop=2000:1125:0:100"  854 480       9    "$MIST"   drift "$GHOST"
