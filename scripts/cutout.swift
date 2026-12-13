// 去背：從邊緣 flood fill 深色背景，遇到貼紙白邊停止；保留最大前景區塊；邊緣做柔化。
// 用法：swift scripts/cutout.swift <貼圖.jpg> <outDir>   → 輸出 logo-full.png
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
let inURL = URL(fileURLWithPath: args[1])
let outDir = URL(fileURLWithPath: args[2])

guard let src = CGImageSourceCreateWithURL(inURL as CFURL, nil),
      let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fatalError("cannot read") }
let W = img.width, H = img.height
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
var px = [UInt8](repeating: 0, count: W * H * 4)
let ctx = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))

@inline(__always) func lum(_ i: Int) -> Double {
  0.299 * Double(px[i*4]) + 0.587 * Double(px[i*4+1]) + 0.114 * Double(px[i*4+2])
}

// 1. 背景 flood fill
let passT = 200.0
var bg = [Bool](repeating: false, count: W * H)
var stack = [Int]()
for x in 0..<W { stack.append(x); stack.append((H-1)*W + x) }
for y in 0..<H { stack.append(y*W); stack.append(y*W + W-1) }
while let i = stack.popLast() {
  if bg[i] || lum(i) >= passT { continue }
  bg[i] = true
  let x = i % W, y = i / W
  if x > 0 { stack.append(i-1) }; if x < W-1 { stack.append(i+1) }
  if y > 0 { stack.append(i-W) }; if y < H-1 { stack.append(i+W) }
}

// 2. 只保留最大前景區塊（去掉浮水印等小島）
var label = [Int32](repeating: -1, count: W * H)
var sizes = [Int]()
for s in 0..<(W*H) where !bg[s] && label[s] < 0 {
  let id = Int32(sizes.count); var n = 0
  stack = [s]; label[s] = id
  while let i = stack.popLast() {
    n += 1
    let x = i % W, y = i / W
    for j in [x > 0 ? i-1 : -1, x < W-1 ? i+1 : -1, y > 0 ? i-W : -1, y < H-1 ? i+W : -1] where j >= 0 {
      if !bg[j] && label[j] < 0 { label[j] = id; stack.append(j) }
    }
  }
  sizes.append(n)
}
let keep = Int32(sizes.indices.max(by: { sizes[$0] < sizes[$1] })!)
print("components:", sizes.count, "largest:", sizes[Int(keep)])

// 3. 產生 alpha：前景 255；緊鄰前景 2px 內的背景依亮度柔化成白色半透明
var out = [UInt8](repeating: 0, count: W * H * 4)
var minX = W, minY = H, maxX = 0, maxY = 0
func nearFG(_ x: Int, _ y: Int) -> Bool {
  for dy in -2...2 { for dx in -2...2 {
    let nx = x+dx, ny = y+dy
    if nx >= 0 && ny >= 0 && nx < W && ny < H && label[ny*W+nx] == keep { return true }
  } }
  return false
}
for y in 0..<H { for x in 0..<W {
  let i = y*W + x
  var a = 0.0
  if label[i] == keep {
    a = 1
    out[i*4] = px[i*4]; out[i*4+1] = px[i*4+1]; out[i*4+2] = px[i*4+2]
  } else if bg[i] && nearFG(x, y) {
    a = max(0, min(1, (lum(i) - 70) / 170))
    out[i*4] = 255; out[i*4+1] = 255; out[i*4+2] = 255
  }
  if a > 0 {
    // premultiplied
    for c in 0..<3 { out[i*4+c] = UInt8(Double(out[i*4+c]) * a) }
    out[i*4+3] = UInt8(a * 255)
    minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
  }
} }

func save(_ image: CGImage, _ name: String) {
  let url = outDir.appendingPathComponent(name)
  let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, image, nil)
  CGImageDestinationFinalize(dest)
  print("wrote", name, image.width, "x", image.height)
}

let octx = CGContext(data: &out, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                     space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
let full = octx.makeImage()!
let pad = 4
// CGImage 的 cropping 座標原點在左上
let crop = CGRect(x: max(0, minX-pad), y: max(0, minY-pad),
                  width: min(W, maxX+pad+1) - max(0, minX-pad), height: min(H, maxY+pad+1) - max(0, minY-pad))
let logo = full.cropping(to: crop)!
save(logo, "logo-full.png")
print("bbox", crop)
