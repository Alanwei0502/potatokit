// 裁掉透明 PNG 四周的空白，並把完全透明像素的顏色清乾淨。
// 用法：swift scripts/trim.swift <in.png> <out.png>
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!
let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let W = img.width, H = img.height
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
var px = [UInt8](repeating: 0, count: W * H * 4)
let ctx = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))

var minX = W, minY = H, maxX = 0, maxY = 0, zero = 0, partial = 0
for y in 0..<H { for x in 0..<W {
  let i = (y * W + x) * 4
  let al = px[i + 3]
  if al < 8 { px[i] = 0; px[i+1] = 0; px[i+2] = 0; px[i+3] = 0; zero += 1; continue }
  if al < 250 { partial += 1 }
  minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
} }
print("size \(W)x\(H)  transparent \(zero * 100 / (W * H))%  semi \(partial)")
let pad = 6
let crop = CGRect(x: max(0, minX - pad), y: max(0, minY - pad),
                  width: min(W, maxX + pad + 1) - max(0, minX - pad),
                  height: min(H, maxY + pad + 1) - max(0, minY - pad))
print("bbox", crop)
let out = ctx.makeImage()!.cropping(to: crop)!
let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, out, nil); CGImageDestinationFinalize(dest)
print("wrote", out.width, "x", out.height)
