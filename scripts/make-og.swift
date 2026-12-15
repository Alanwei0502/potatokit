// 產生社群分享預覽圖（1200×630，LINE／Facebook／X 貼連結時顯示的縮圖）。
// 用法：swift scripts/make-og.swift <吉祥物去背.png> assets/og.jpg
import AppKit
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
let W = 1200, H = 630
func rgb(_ hex: UInt32, _ alpha: CGFloat = 1) -> NSColor {
  NSColor(srgbRed: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
          blue: CGFloat(hex & 0xff) / 255, alpha: alpha)
}
let bg = rgb(0xfdf3dc), dot = rgb(0xf3e2bf), ink = rgb(0x241c17), hat = rgb(0xf6c23e)
let muted = rgb(0x6f5d4e), white = rgb(0xffffff)

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8,
                           samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                           colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let ctx = NSGraphicsContext.current!.cgContext

// 米色底＋圓點（跟網站背景一樣）
bg.setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
dot.setFill()
for y in stride(from: 12, to: H, by: 24) { for x in stride(from: 12, to: W, by: 24) {
  NSBezierPath(ovalIn: NSRect(x: x - 2, y: y - 2, width: 4, height: 4)).fill()
} }

// 吉祥物：略為傾斜（-4°）＋實心偏移陰影，像貼上去的貼紙
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!
let mascot = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let mh: CGFloat = 520, mw = mh * CGFloat(mascot.width) / CGFloat(mascot.height)
ctx.saveGState()
ctx.translateBy(x: 90 + mw / 2, y: CGFloat(H) / 2)
ctx.rotate(by: 4 * .pi / 180)   // y 軸向上，所以正角度＝畫面上的逆時針（-4°）
ctx.setShadow(offset: CGSize(width: 9, height: -10), blur: 0, color: ink.withAlphaComponent(0.18).cgColor)
ctx.interpolationQuality = .high
ctx.draw(mascot, in: CGRect(x: -mw / 2, y: -mh / 2, width: mw, height: mh))
ctx.restoreGState()

func rounded(_ size: CGFloat, _ weight: NSFont.Weight) -> NSFont {
  let f = NSFont.systemFont(ofSize: size, weight: weight)
  return NSFont(descriptor: f.fontDescriptor.withDesign(.rounded) ?? f.fontDescriptor, size: size) ?? f
}
let tc = { (size: CGFloat) in NSFont(name: "PingFangTC-Semibold", size: size)! }
let left: CGFloat = 520

// 對話泡泡：懶得弄？交給馬鈴薯。
let bubbleText = NSAttributedString(string: "懶得弄？交給馬鈴薯。", attributes: [.font: tc(34), .foregroundColor: ink])
let bs = bubbleText.size()
let bubble = NSRect(x: left, y: 430, width: bs.width + 44, height: bs.height + 26)
ink.setFill(); NSBezierPath(roundedRect: bubble.offsetBy(dx: 5, dy: -5), xRadius: 22, yRadius: 22).fill()
white.setFill(); let bp = NSBezierPath(roundedRect: bubble, xRadius: 22, yRadius: 22); bp.fill()
ink.setStroke(); bp.lineWidth = 3.5; bp.stroke()
bubbleText.draw(at: NSPoint(x: bubble.minX + 22, y: bubble.minY + 13))

// 字標：Potato + 黃色描邊的 Kit
let big = rounded(124, .black)
let potato = NSAttributedString(string: "Potato", attributes: [.font: big, .foregroundColor: ink])
let kitStroke = NSAttributedString(string: "Kit", attributes: [.font: big, .foregroundColor: ink, .strokeColor: ink, .strokeWidth: 14])
let kitFill = NSAttributedString(string: "Kit", attributes: [.font: big, .foregroundColor: hat])
let wy: CGFloat = 270
potato.draw(at: NSPoint(x: left - 4, y: wy))
let kx = left - 4 + potato.size().width + 2
kitStroke.draw(at: NSPoint(x: kx, y: wy)); kitFill.draw(at: NSPoint(x: kx, y: wy))

NSAttributedString(string: "馬鈴薯工具箱", attributes: [.font: tc(54), .foregroundColor: ink]).draw(at: NSPoint(x: left, y: 196))
NSAttributedString(string: "電費試算・分帳・網路測速・圖片壓縮・QR Code", attributes: [.font: tc(28), .foregroundColor: muted])
  .draw(at: NSPoint(x: left, y: 130))
NSAttributedString(string: "免安裝・資料不上傳・離線也能用", attributes: [.font: tc(28), .foregroundColor: muted])
  .draw(at: NSPoint(x: left, y: 86))

NSGraphicsContext.restoreGraphicsState()

let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.jpeg.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dst, rep.cgImage!, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary)
CGImageDestinationFinalize(dst)
print("wrote \(a[2])")
