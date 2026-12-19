// Makes the copy of a photo that gets sent to be read: turned upright the way the phone meant it
// (the app's own resize does the same), no longer than <maxEdge> on its long side, saved as a JPEG.
// Usage: prep <in> <out> <maxEdge> <quality 0-1>
import Foundation
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
guard a.count == 5, let maxEdge = Int(a[3]), let quality = Double(a[4]),
      let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil) else {
  FileHandle.standardError.write("usage: prep <in> <out> <maxEdge> <quality>\n".data(using: .utf8)!); exit(1)
}
let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] ?? [:]
let longest = max(props[kCGImagePropertyPixelWidth] as? Int ?? maxEdge, props[kCGImagePropertyPixelHeight] as? Int ?? maxEdge)
let opts: [CFString: Any] = [
  kCGImageSourceCreateThumbnailFromImageAlways: true,
  kCGImageSourceCreateThumbnailWithTransform: true,
  kCGImageSourceThumbnailMaxPixelSize: min(maxEdge, longest),
]
guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary),
      let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { exit(2) }
CGImageDestinationAddImage(dst, img, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
guard CGImageDestinationFinalize(dst) else { exit(3) }
print("\(img.width) \(img.height)")
