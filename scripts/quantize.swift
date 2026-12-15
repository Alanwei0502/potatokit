// 把「不透明」的 PNG 壓成 256 色調色盤 PNG（像 pngquant，但不用另外安裝）。
// 中位切割挑出 256 色 → k-means 微調 → Floyd–Steinberg 抖色，漸層看起來仍然平滑。
// 用法：swift scripts/quantize.swift <in.png> <out.png>
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!
let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let W = img.width, H = img.height, N = W * H
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
var px = [UInt8](repeating: 0, count: N * 4)
CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: srgb,
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  .draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))
for i in 0..<N where px[i * 4 + 3] != 255 { fatalError("\(a[1]) 有透明像素，這支程式只處理不透明的圖") }

// ---- 中位切割：反覆把「範圍最大」的色塊從中位數切開，直到 256 塊 ----
var boxes: [[Int]] = [Array(0..<N)]
func range(_ box: [Int], _ c: Int) -> Int {
  var lo = 255, hi = 0
  for i in box { let v = Int(px[i * 4 + c]); lo = min(lo, v); hi = max(hi, v) }
  return hi - lo
}
while boxes.count < 256 {
  var best = -1, bestC = 0, bestR = 0
  for (bi, b) in boxes.enumerated() where b.count > 1 {
    for c in 0..<3 { let r = range(b, c) * (c == 1 ? 2 : 1); if r > bestR { bestR = r; best = bi; bestC = c } }
  }
  if best < 0 { break }
  let sorted = boxes[best].sorted { px[$0 * 4 + bestC] < px[$1 * 4 + bestC] }
  let mid = sorted.count / 2
  boxes[best] = Array(sorted[..<mid]); boxes.append(Array(sorted[mid...]))
}
var pal: [[Double]] = boxes.map { b in
  var s = [0.0, 0.0, 0.0]; for i in b { for c in 0..<3 { s[c] += Double(px[i * 4 + c]) } }
  return s.map { $0 / Double(b.count) }
}

func nearest(_ r: Double, _ g: Double, _ b: Double) -> Int {
  var best = 0, bd = Double.infinity
  for (k, p) in pal.enumerated() {
    let dr = r - p[0], dg = g - p[1], db = b - p[2]
    let d = dr * dr * 2 + dg * dg * 4 + db * db * 3   // 人眼對綠色最敏感
    if d < bd { bd = d; best = k }
  }
  return best
}

// ---- k-means 微調 5 輪 ----
for _ in 0..<5 {
  var sum = [[Double]](repeating: [0, 0, 0], count: pal.count), cnt = [Int](repeating: 0, count: pal.count)
  for i in 0..<N {
    let r = Double(px[i * 4]), g = Double(px[i * 4 + 1]), b = Double(px[i * 4 + 2])
    let k = nearest(r, g, b); sum[k][0] += r; sum[k][1] += g; sum[k][2] += b; cnt[k] += 1
  }
  for k in 0..<pal.count where cnt[k] > 0 { pal[k] = sum[k].map { $0 / Double(cnt[k]) } }
}
let palette = pal.map { $0.map { UInt8(max(0, min(255, $0.rounded()))) } }

// ---- Floyd–Steinberg 抖色（強度 0.75，避免平塗區出現雜點）----
var err = [Double](repeating: 0, count: N * 3)
var idx = [UInt8](repeating: 0, count: N)
for y in 0..<H { for x in 0..<W {
  let i = y * W + x
  let v = (0..<3).map { max(0, min(255, Double(px[i * 4 + $0]) + err[i * 3 + $0])) }
  let k = nearest(v[0], v[1], v[2]); idx[i] = UInt8(k)
  for c in 0..<3 {
    let e = (v[c] - Double(palette[k][c])) * 0.75
    func add(_ dx: Int, _ dy: Int, _ f: Double) {
      let nx = x + dx, ny = y + dy
      if nx >= 0 && nx < W && ny < H { err[(ny * W + nx) * 3 + c] += e * f }
    }
    add(1, 0, 7 / 16); add(-1, 1, 3 / 16); add(0, 1, 5 / 16); add(1, 1, 1 / 16)
  }
} }

// ---- 寫成調色盤 PNG ----
var table = palette.flatMap { $0 }
let indexed = CGColorSpace(indexedBaseSpace: srgb, last: palette.count - 1, colorTable: &table)!
let provider = CGDataProvider(data: Data(idx) as CFData)!
let out = CGImage(width: W, height: H, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: W, space: indexed,
                  bitmapInfo: CGBitmapInfo(rawValue: 0), provider: provider, decode: nil,
                  shouldInterpolate: false, intent: .defaultIntent)!
let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dst, out, nil)
CGImageDestinationFinalize(dst)
let before = try! FileManager.default.attributesOfItem(atPath: a[1])[.size] as! Int
let after = try! FileManager.default.attributesOfItem(atPath: a[2])[.size] as! Int
print("\(a[1].split(separator: "/").last!): \(before / 1024)KB → \(after / 1024)KB")
