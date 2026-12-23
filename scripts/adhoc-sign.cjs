// Without an Apple Developer certificate electron-builder leaves the app with a
// broken signature, and macOS calls downloaded copies "damaged". A complete
// ad-hoc signature lets people open it from Privacy & Security instead.
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = async ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName !== 'darwin') return
  const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app])
}
