import Foundation
import ImageIO
import Vision

struct VisionOcrInput: Decodable, Sendable {
    let image: String
    let crops: [VisionOcrBounds]
}

struct VisionOcrBounds: Decodable, Sendable {
    let x: Double
    let y: Double
    let width: Double
    let height: Double

    var isValid: Bool {
        [x, y, width, height].allSatisfy(\.isFinite)
            && x >= 0 && y >= 0 && width > 0 && height > 0
            && x + width <= 1.000_001 && y + height <= 1.000_001
    }
}

private enum VisionOcrError: LocalizedError {
    case invalidImage
    case invalidRegions
    case unsupportedLanguage

    var errorDescription: String? {
        switch self {
        case .invalidImage: "macOS OCR에서 이미지를 읽지 못했습니다."
        case .invalidRegions: "macOS OCR에 전달한 텍스트 영역이 올바르지 않습니다."
        case .unsupportedLanguage: "이 Mac의 Vision에서 선택한 원문 언어를 지원하지 않습니다. 옵션 → OCR에서 다른 언어를 선택해주세요."
        }
    }
}

private func decodeVisionImage(_ encodedImage: String) throws -> CGImage {
    guard encodedImage.utf8.count <= 16 * 1024 * 1024,
          let data = Data(base64Encoded: encodedImage),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let width = properties[kCGImagePropertyPixelWidth] as? Int,
          let height = properties[kCGImagePropertyPixelHeight] as? Int,
          width > 0, height > 0, width <= 16_384, height <= 16_384,
          width * height <= 32_000_000,
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw VisionOcrError.invalidImage
    }

    return image
}

private func makeVisionRequest(sourceLanguage: String?) throws -> RecognizeTextRequest {
    var request = RecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.minimumTextHeightFraction = 0
    let supported = request.supportedRecognitionLanguages
    let languages = ["en-US", "ja-JP", "zh-Hans", "zh-Hant", "ko-KR"].filter {
        supported.contains(Locale.Language(identifier: $0))
    }
    if let sourceLanguage {
        let identifier = switch sourceLanguage {
        case "en": "en-US"
        case "ja": "ja-JP"
        case "ko": "ko-KR"
        default: sourceLanguage
        }
        guard languages.contains(identifier) else { throw VisionOcrError.unsupportedLanguage }
        request.automaticallyDetectsLanguage = false
        request.recognitionLanguages = [Locale.Language(identifier: identifier)]
    } else {
        request.automaticallyDetectsLanguage = true
        request.recognitionLanguages = languages.map { Locale.Language(identifier: $0) }
    }

    return request
}

func recognizeVisionText(
    _ input: VisionOcrInput,
    sourceLanguage: String?,
    onProgress: (Int, Int) throws -> Void
) async throws -> [String] {
    guard input.crops.count <= 40, input.crops.allSatisfy(\.isValid) else {
        throw VisionOcrError.invalidRegions
    }
    let image = try decodeVisionImage(input.image)
    let width = image.width
    let height = image.height
    let request = try makeVisionRequest(sourceLanguage: sourceLanguage)
    let imageBounds = CGRect(x: 0, y: 0, width: width, height: height)
    var texts: [String] = []
    for (index, bounds) in input.crops.enumerated() {
        try onProgress(index, input.crops.count)
        // 브라우저에서 회전을 반영한 이미지의 왼쪽 위가 좌표 원점입니다.
        let rectangle = CGRect(
            x: bounds.x * Double(width), y: bounds.y * Double(height),
            width: bounds.width * Double(width), height: bounds.height * Double(height)
        ).integral.intersection(imageBounds)
        guard !rectangle.isEmpty, let crop = image.cropping(to: rectangle) else {
            throw VisionOcrError.invalidRegions
        }
        let observations = try await request.perform(on: crop, orientation: .up)
        texts.append(observations.map(\.transcript).joined(separator: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines))
    }
    try onProgress(input.crops.count, input.crops.count)
    return texts
}

struct VisionOcrLine: Sendable {
    let text: String
    let confidence: Float
    let bounds: CGRect
    let rotation: Double
}

func recognizeVisionLines(_ encodedImage: String, sourceLanguage: String?) async throws -> [VisionOcrLine] {
    let image = try decodeVisionImage(encodedImage)
    let request = try makeVisionRequest(sourceLanguage: sourceLanguage)
    let observations = try await request.perform(on: image, orientation: .up)
    let unit = CGRect(x: 0, y: 0, width: 1, height: 1)
    let imageWidth = Double(image.width), imageHeight = Double(image.height)
    return observations.compactMap { observation in
        let text = observation.transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        let box = observation.boundingBox.cgRect.intersection(unit)
        guard !box.isEmpty, !text.isEmpty else { return nil }
        // 기울어진 줄은 수평 boundingBox가 이웃 줄까지 덮으므로 실제 변 길이를 픽셀로 구합니다.
        let top = observation.topLeft, right = observation.topRight, bottom = observation.bottomLeft
        let dx = (right.x - top.x) * imageWidth, dy = (top.y - right.y) * imageHeight
        let width = hypot(dx, dy) / imageWidth
        let height = hypot((bottom.x - top.x) * imageWidth, (bottom.y - top.y) * imageHeight) / imageHeight
        guard width > 0, height > 0 else { return nil }
        let bounds = CGRect(x: box.midX - width / 2, y: 1 - box.midY - height / 2, width: width, height: height)
        return VisionOcrLine(text: text, confidence: observation.confidence, bounds: bounds, rotation: atan2(dy, dx) * 180 / .pi)
    }
}
