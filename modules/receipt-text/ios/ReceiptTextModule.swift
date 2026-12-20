import ExpoModulesCore
import ImageIO
import UIKit
import Vision

// Reads the printed text on a receipt photo on the phone itself (Apple's Vision, the reader behind
// Live Text): every piece of text with the four corners of its box. Nothing leaves the device here.
//
// The app turns those boxes into the receipt's rows (src/utils/receiptLayout.ts) and sends the rows
// along with the photo, so which amount belongs to which line is measured from the print rather than
// judged by eye — and the photo's tilt is known exactly instead of guessed. tools/scan-eval/ocr.swift
// is the same reader for the Mac, which is how this was measured before it was built.
public class ReceiptTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptText")

    // `uri` is a file:// path to a JPEG or PNG. Resolves { width, height, pieces: [{ text, tl, tr, bl, br }] },
    // corners in pixels from the top-left of the upright photo.
    AsyncFunction("readText") { (uri: String) -> [String: Any] in
      let path = URL(string: uri)?.path ?? uri.replacingOccurrences(of: "file://", with: "")
      guard let image = UIImage(contentsOfFile: path), let cg = image.cgImage else {
        throw Exception(name: "ERR_RECEIPT_TEXT_IMAGE", description: "The photo could not be opened")
      }
      let orientation = ReceiptTextModule.orientation(of: image.imageOrientation)
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      // Receipts are dish names, codes and amounts: "correcting" them to dictionary words changes what was printed.
      request.usesLanguageCorrection = false
      try VNImageRequestHandler(cgImage: cg, orientation: orientation, options: [:]).perform([request])

      // The size of the photo as it's seen upright (the pixel buffer may be stored on its side).
      let sideways = [.left, .right, .leftMirrored, .rightMirrored].contains(orientation)
      let w = Double(sideways ? cg.height : cg.width)
      let h = Double(sideways ? cg.width : cg.height)
      // Vision's points run 0…1 from the bottom-left; flipped here to pixels from the top-left.
      func px(_ p: CGPoint) -> [Double] { [Double(p.x) * w, (1 - Double(p.y)) * h] }
      var pieces: [[String: Any]] = []
      for observation in request.results ?? [] {
        guard let top = observation.topCandidates(1).first else { continue }
        pieces.append([
          "text": top.string,
          "tl": px(observation.topLeft), "tr": px(observation.topRight),
          "bl": px(observation.bottomLeft), "br": px(observation.bottomRight),
        ])
      }
      return ["width": w, "height": h, "pieces": pieces]
    }
  }

  private static func orientation(of o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}
