// construct-placeholder: temporary content, replace before release
// Lift the main subject out of a photo, on this Mac, with Apple's Vision
// framework (the model behind "Lift subject" in Photos). macOS 14 or later.
//
//   swift <skill>/scripts/cutout.swift <plate.jpg> <cutout.png>          same frame as the plate
//   swift <skill>/scripts/cutout.swift <plate.jpg> <cutout.png> --crop   cropped to the subject
//
// By default the PNG keeps the plate's exact size, transparent around the
// subject, so it sits pixel for pixel on top of the plate: plate, then the
// headline, then this layer (pictures.md §5). --crop is for a subject used
// on its own (a product floating on a ground).
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments.filter { $0 != "--crop" }
let crop = CommandLine.arguments.contains("--crop")
guard args.count == 3 else { print("usage: swift cutout.swift <photo> <out.png> [--crop]"); exit(2) }
let input = URL(fileURLWithPath: args[1]), output = URL(fileURLWithPath: args[2])
guard let ci = CIImage(contentsOf: input, options: [.applyOrientationProperty: true]) else { print("cannot read \(input.path)"); exit(1) }
let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: ci)
do {
  try handler.perform([request])
  guard let result = request.results?.first, !result.allInstances.isEmpty else {
    print("No subject found. Vision lifts people, animals and objects; a landscape has none. Use a picture with one clear subject, generate the subject on a plain ground (image.mjs --transparent), or ask the user for a cut-out.")
    exit(1)
  }
  // Harden the soft edge Vision returns (it leaves a halo of background),
  // then cut the original with it.
  let maskBuffer = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
  let soft = CIImage(cvPixelBuffer: maskBuffer)
  let hard = soft.applyingFilter("CIColorMatrix", parameters: [
    "inputRVector": CIVector(x: 2.2, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: 2.2, z: 0, w: 0),
    "inputBVector": CIVector(x: 0, y: 0, z: 2.2, w: 0), "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 1),
    "inputBiasVector": CIVector(x: -0.75, y: -0.75, z: -0.75, w: 0)]).applyingFilter("CIColorClamp")
    .applyingGaussianBlur(sigma: 0.6).cropped(to: ci.extent)
  let cut = ci.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: CIImage.empty(), kCIInputMaskImageKey: hard])
  let ctx = CIContext()
  var extent = ci.extent
  var share = 0.0
  if let maskCG = ctx.createCGImage(hard, from: ci.extent, format: .L8, colorSpace: CGColorSpaceCreateDeviceGray()),
     let data = maskCG.dataProvider?.data, let ptr = CFDataGetBytePtr(data) {
    let mw = maskCG.width, mh = maskCG.height, row = maskCG.bytesPerRow
    var minX = mw, minY = mh, maxX = 0, maxY = 0, on = 0
    for y in 0..<mh { for x in 0..<mw where ptr[y * row + x] > 20 { on += 1; minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y) } }
    share = Double(on) / Double(max(1, mw * mh))
    if crop && maxX > minX && maxY > minY { extent = CGRect(x: CGFloat(minX), y: CGFloat(mh - 1 - maxY), width: CGFloat(maxX - minX + 1), height: CGFloat(maxY - minY + 1)) }
  }
  let masked = cut.cropped(to: extent)
  guard let cg = ctx.createCGImage(masked, from: extent),
        let dest = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil) else { print("cannot write \(output.path)"); exit(1) }
  CGImageDestinationAddImage(dest, cg, nil)
  CGImageDestinationFinalize(dest)
  print("\(output.path)  \(cg.width)x\(cg.height), \(result.allInstances.count) subject(s), \(Int(share * 100))% of the frame\(crop ? ", cropped" : ", same frame as the plate")")
  print("Check the edge at full size on a light and a dark ground: a halo or a bitten edge means another picture, not retouching.")
} catch { print("Vision failed: \(error)"); exit(1) }
