// electron-builder afterPack hook: ad-hoc sign the macOS app.
// We have no Apple Developer ID (internal tool), and an app with a broken
// signature will not launch on Apple Silicon, so sign it with "-" (ad-hoc).
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = async function adhocSign(context) {
  if (context.electronPlatformName !== 'darwin') return
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
}
