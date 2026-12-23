#!/bin/bash
# Builds the small ffmpeg and ffprobe that ship inside the app, into vendor/ffmpeg.
# Only what the app uses is included, and nothing GPL, so the result is LGPL 2.1+.
# Usage: scripts/build-ffmpeg.sh [path to an already downloaded source archive]
set -euo pipefail
VERSION=8.1.4
SHA256=8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac
cd "$(dirname "$0")/.."
OUT="$PWD/vendor/ffmpeg"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

ARCHIVE="${1:-$WORK/ffmpeg-$VERSION.tar.xz}"
[ -f "$ARCHIVE" ] || curl -sSfL -o "$ARCHIVE" "https://ffmpeg.org/releases/ffmpeg-$VERSION.tar.xz"
echo "$SHA256  $ARCHIVE" | shasum -a 256 -c -
tar -xf "$ARCHIVE" -C "$WORK"
cd "$WORK/ffmpeg-$VERSION"

FLAGS=(
  --cc=clang --arch=arm64 --extra-cflags=-mmacosx-version-min=11.0 --extra-ldflags=-mmacosx-version-min=11.0
  --disable-autodetect --disable-everything --disable-network --disable-doc --disable-debug --disable-ffplay --disable-avdevice
  --enable-small --enable-zlib --enable-protocol=file,pipe
  --enable-demuxer=mov,matroska,avi,mpegts,mpegps,flv,live_flv,asf,mp3,aac,flac,ogg,wav,w64,aiff
  --enable-muxer=mp4,image2,mjpeg
  --enable-encoder=mjpeg,aac
  --enable-decoder=h264,hevc,vp8,vp9,mpeg4,mpeg1video,mpeg2video,msmpeg4v1,msmpeg4v2,msmpeg4v3,wmv1,wmv2,wmv3,vc1,h263,flv,vp6,vp6a,vp6f,mjpeg,prores,dnxhd,ffv1,huffyuv,ffvhuff,utvideo,rawvideo,png,flashsv,flashsv2,cinepak
  --enable-decoder=aac,aac_latm,mp3,mp3float,ac3,eac3,opus,vorbis,flac,alac,wmav1,wmav2,wmapro,pcm_s8,pcm_u8,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be,pcm_alaw,pcm_mulaw,adpcm_ms,adpcm_ima_wav,adpcm_ima_qt
  --enable-parsers --enable-bsfs
  --enable-filter=scale,format,null,trim,setpts,aresample,aformat,anull,atrim,asetpts
)
./configure "${FLAGS[@]}" > configure.log || { tail -20 configure.log ffbuild/config.log; exit 1; }
grep -q '^License: LGPL version 2.1 or later' configure.log
make -j"${JOBS:-4}" ffmpeg ffprobe > make.log 2>&1 || { tail -30 make.log; exit 1; }

mkdir -p "$OUT"
for b in ffmpeg ffprobe; do
  strip -x "$b" 2>/dev/null || true
  codesign --force --sign - "$b"
  cp "$b" "$OUT/$b"
done
{
  echo "This folder contains ffmpeg and ffprobe $VERSION, from the FFmpeg project (https://ffmpeg.org)."
  echo "They are separate programs, unmodified, and licensed under the LGPL version 2.1 or later (below)."
  echo "Source: https://ffmpeg.org/releases/ffmpeg-$VERSION.tar.xz"
  echo "A copy of the source is also attached to the app's releases:"
  echo "https://github.com/mcclipsorganizer/mcclipsorganizer.github.io/releases"
  echo; echo "Built with: ./configure ${FLAGS[*]}"; echo; cat COPYING.LGPLv2.1
} > "$OUT/LICENSE.txt"
ls -l "$OUT"
