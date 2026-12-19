// Apple's on-device text reader (the same Vision framework an iPhone has), run on the Mac so its
// output can be measured before it goes into a build. Prints every piece of text it finds with the
// four corners of its box, as JSON. Usage: ocr <image>
import Foundation
import Vision
import AppKit

guard CommandLine.arguments.count > 1,
      let image = NSImage(contentsOfFile: CommandLine.arguments[1]),
      let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  FileHandle.standardError.write("usage: ocr <image>\n".data(using: .utf8)!)
  exit(1)
}

let started = Date()
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])

let w = Double(cg.width), h = Double(cg.height)
// Vision's points are 0…1 from the bottom-left; flipped here to pixels from the top-left.
func px(_ p: CGPoint) -> [Double] { [Double(p.x) * w, (1 - Double(p.y)) * h] }
var pieces: [[String: Any]] = []
for o in request.results ?? [] {
  guard let top = o.topCandidates(1).first else { continue }
  pieces.append([
    "text": top.string, "confidence": Double(top.confidence),
    "tl": px(o.topLeft), "tr": px(o.topRight), "bl": px(o.bottomLeft), "br": px(o.bottomRight),
  ])
}
let out: [String: Any] = ["width": w, "height": h, "ms": Int(Date().timeIntervalSince(started) * 1000), "pieces": pieces]
print(String(data: try JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
