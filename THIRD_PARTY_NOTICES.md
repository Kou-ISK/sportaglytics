# Third-party software and model notices

SporTagLytics application code is MIT licensed; third-party components retain their own licenses. This inventory describes the distribution inputs, not a claim that every model or dataset is MIT licensed.

| Component                                     | Distribution / license records                                                                                                                                                                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renderer and preload JavaScript               | `licenses/renderer.json` and `licenses/preload.json`, generated from the modules actually bundled. Each entry preserves package version, declared license and upstream LICENSE/COPYING/NOTICE text. These are license inventories, not a complete platform SBOM. |
| Electron / Chromium and embedded dependencies | Electron's `LICENSE` and `LICENSES.chromium.html` in the Electron distribution; upstream source: https://github.com/electron/electron. Version is pinned in `package.json`.                                                                                      |
| MediaPipe Tasks Vision and EfficientDet-Lite2 | `build/pitch-vision/licenses/` inside `app.asar`; Apache-2.0. Provenance and fixed model hash: `resources/pitch-vision/NOTICE.md` in source.                                                                                                                     |
| FFmpeg / ffprobe                              | `media-tools/licenses/ffmpeg-COPYING.LGPLv2.1` and `media-tools/build.json` beside the app archive. Built without `--enable-gpl` or `--enable-nonfree`; separate executables invoked by the app.                                                                 |
| FreeType / HarfBuzz                           | `media-tools/licenses/`: FreeType's FTL text and copyright attribution, license-choice explanation, and HarfBuzz COPYING. Source archives are included with the media sources.                                                                                   |
| zlib (Windows)                     | `media-tools/licenses/`; upstream zlib notice.                                                                                                                                                                                                            |
| GCC runtimes / MinGW-w64 / winpthreads (Windows media tools) | `media-tools/licenses/toolchain/`: installed package notices, including GCC `COPYING3` and `COPYING.RUNTIME`. `manifest.json` records package versions and notice SHA-256 values and matches `media-tools/build.json`. Preserve the runtime exception together with the GCC license. |
| llama.cpp                                     | macOS: `llama/darwin/LICENSE`; Windows: `llama/win32/licenses/`; MIT. GGUF weights are not bundled.                                                                                                                                                              |
| Noto Sans CJK JP (Windows)                    | `fonts/OFL.txt`; SIL Open Font License 1.1.                                                                                                                                                                                                                      |
| External event detection packs / user GGUF    | Separate artifacts with separate provenance and licensing. See `docs/model-distribution.md`; the application license does not grant rights to these weights or training data.                                                                                    |

Paths above are relative to the application's resources directory, except where noted. On macOS open the app bundle's `Contents/Resources`; on Windows use the installation's `resources` directory. `LICENSE` and this notice are also copied there. Electron's framework notices have platform-specific locations outside `app.asar`.

The macOS llama.cpp b7849 runtime also includes nlohmann JSON (MIT), cpp-httplib
(MIT), and BoringSSL (Apache-2.0 with the additional conditions in its full
license). Their texts are available in `llama/darwin/licenses/` and are embedded
in the runtime's `--license` output. Pinned source and text hashes are recorded in
`resources/third-party/llama-b7849/README.md` in the source repository. Windows
uses a different build with HTTP/OpenSSL disabled and retains its JSON notice
under `llama/win32/licenses/`.

## FFmpeg corresponding source

This software uses FFmpeg under LGPL-2.1-or-later. The media build also uses FreeType (FTL) and HarfBuzz; Windows additionally uses zlib; H.264 encoding uses the OS-provided Media Foundation software encoder (`h264_mf`), with no OpenH264 binary bundled. Windows N requires Media Feature Pack. FreeType is copyright its respective authors as recorded in the included `freetype-FTL.TXT`. macOS system libraries remain OS-provided.

Download `media-tools-sources-<version>-macos.tar.gz` for the Mac DMGs or `media-tools-sources-<version>-windows.tar.gz` for the Windows installer at https://github.com/Kou-ISK/sportaglytics/releases. Earlier combined-platform releases use `media-tools-sources-<version>.tar.gz`. Select the archive attached to the same release as your installer. It contains checksum-verified upstream source archives, the build scripts (including the Windows UTF-8 manifest modification where applicable), source hashes, and the pre-signing build manifests for the distributed targets. It contains no models, match footage, or local dataset files. Verify its digest with the release's `SHA256SUMS.txt`. See `docs/third-party-distribution.md` for reproduction and audit limits.

The original v0.17.3 assets predate this source-bundle workflow. On 2026-10-12, corresponding media source/FreeType FTL supplements and dedicated checksums were added to that release after comparison with its pinned recipes and distributed build manifests. Original installers, checksums and tags were retained. Supplement links and verification limits are recorded in `docs/provenance-review.md` in the source repository. This supplement does not establish completeness of every historical JavaScript/native notice or legal sufficiency of past distributions.

## Chromium keyboard code mappings

The Mac virtual-key and DOM code pairs in `macKeyboardCodes.ts` use the [Chromium 150.0.7871.250 table](https://github.com/chromium/chromium/blob/150.0.7871.250/ui/events/keycodes/dom/dom_code_data.inc). Copyright 2013 The Chromium Authors.

Copyright 2015 The Chromium Authors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * Neither the name of Google LLC nor the names of its
contributors may be used to endorse or promote products derived from
this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
