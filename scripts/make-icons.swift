// 用去背後的貼圖合成：App 圖示（方形滿版）、頭像徽章（圓形透明底）、縮小版 logo
// 用法：swift scripts/make-icons.swift <去背.png> <outDir> [頭部中心 x，預設 250] [背景色 hex，預設 2f2c2a]
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!
let logo = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let outDir = URL(fileURLWithPath: a[2])
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let LW = CGFloat(logo.width), LH = CGFloat(logo.height)
let hatCenterX: CGFloat = a.count > 3 ? CGFloat(Double(a[3])!) : 250   // 頭部中心在圖上的 x（左上原點）
let hex = a.count > 4 ? a[4] : "2f2c2a"
let rgb = Int(hex, radix: 16)!
let charcoal = CGColor(srgbRed: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
                       blue: CGFloat(rgb & 255) / 255, alpha: 1)

func save(_ ctx: CGContext, _ name: String) {
  let img = ctx.makeImage()!
  let dest = CGImageDestinationCreateWithURL(outDir.appendingPathComponent(name) as CFURL,
                                             UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, img, nil); CGImageDestinationFinalize(dest)
  print("wrote", name, img.width)
}

/// size: 輸出邊長；scale: 貼圖縮放；top: 貼圖頂端距畫布上緣；circle: 圓形裁切（外部透明）
func badge(size: Int, scale: CGFloat, top: CGFloat, circle: Bool, name: String) {
  let S = CGFloat(size)
  let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                      space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.interpolationQuality = .high
  let rect = CGRect(x: 0, y: 0, width: S, height: S)
  if circle { ctx.addEllipse(in: rect); ctx.clip() }
  ctx.setFillColor(charcoal); ctx.fill(rect)
  let w = LW * scale, h = LH * scale
  let x = S / 2 - hatCenterX * scale
  let yTop = top * S / 512            // top 以 512 為基準
  // CG 原點在左下：貼圖底邊 y = S - yTop - h
  ctx.draw(logo, in: CGRect(x: x, y: S - yTop - h, width: w, height: h))
  save(ctx, name)
}

func resized(width: Int, name: String) {
  let h = Int((CGFloat(width) / LW * LH).rounded())
  let ctx = CGContext(data: nil, width: width, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                      space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.interpolationQuality = .high
  ctx.draw(logo, in: CGRect(x: 0, y: 0, width: width, height: h))
  save(ctx, name)
}

let k = { (size: Int) in CGFloat(size) / 512 }
// App 圖示：一般版頭部較大；maskable 版縮小留安全區
for (size, name) in [(512, "icon-512.png"), (192, "icon-192.png"), (180, "apple-touch-icon.png")] {
  badge(size: size, scale: 0.86 * k(size), top: 34, circle: false, name: name)
}
badge(size: 512, scale: 0.70, top: 78, circle: false, name: "icon-maskable-512.png")
// 圓形頭像：頁首 logo 與 favicon
badge(size: 128, scale: 0.74 * k(128), top: 56, circle: true, name: "badge-128.png")
badge(size: 64, scale: 0.74 * k(64), top: 56, circle: true, name: "favicon-64.png")
// 網頁主視覺用的全身貼圖（2 倍解析度足夠）
resized(width: 440, name: "potatokit-440.png")
