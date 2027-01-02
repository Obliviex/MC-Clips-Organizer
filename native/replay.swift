// Instant replay recorder. Runs as a helper next to the Electron app and keeps
// the last seconds of the game, already compressed, in memory.
//
// Made to stay out of the game's way: ScreenCaptureKit hands over frames that
// stay on the graphics chip, the media engine compresses them, and our own work
// runs at low priority. When the Mac is busy we lose a frame, not the game.
//
// Talks JSON lines. In: {"cmd":"start",...settings} {"cmd":"save"} {"cmd":"stats"}
// {"cmd":"quit"}. Out: {"event":"status"|"saved"|"failed"|"stats", ...}
import AppKit
import AVFoundation
import ScreenCaptureKit
import UniformTypeIdentifiers
import VideoToolbox

let work = DispatchQueue(label: "replay", qos: .utility)

func emit(_ event: String, _ fields: [String: Any] = [:]) {
  var o = fields
  o["event"] = event
  guard var d = try? JSONSerialization.data(withJSONObject: o) else { return }
  d.append(10)
  FileHandle.standardOutput.write(d)
}

func now() -> CMTime { CMClockGetTime(CMClockGetHostTimeClock()) }

struct Settings {
  var seconds = 30.0, height = 1080, fps = 60, mic = false, sound = true, target = "game", ask = true
  var folder = NSTemporaryDirectory()
  init(_ o: [String: Any] = [:]) {
    seconds = (o["seconds"] as? NSNumber)?.doubleValue ?? seconds
    height = (o["height"] as? NSNumber)?.intValue ?? height
    fps = (o["fps"] as? NSNumber)?.intValue ?? fps
    mic = o["mic"] as? Bool ?? mic
    sound = o["sound"] as? Bool ?? sound
    target = o["target"] as? String ?? target
    ask = o["ask"] as? Bool ?? ask
    folder = o["folder"] as? String ?? folder
  }
}

// MARK: - Rolling buffer

/// Compresses what it is given into one-second pieces and forgets the old ones.
final class Ring: NSObject, AVAssetWriterDelegate {
  struct Piece { let data: Data; let start: CMTime; let end: CMTime }
  let writer = AVAssetWriter(contentType: .mpeg4Movie)
  let inputs: [AVAssetWriterInput]
  let keep: Double
  private let lock = NSLock()
  private var header = Data()
  private var pieces: [Piece] = []

  init(inputs: [AVAssetWriterInput], start: CMTime, keep: Double) throws {
    self.inputs = inputs
    self.keep = keep
    super.init()
    writer.outputFileTypeProfile = .mpeg4AppleHLS
    writer.preferredOutputSegmentInterval = CMTime(value: 1, timescale: 1)
    writer.initialSegmentStartTime = start
    writer.delegate = self
    for i in inputs { i.expectsMediaDataInRealTime = true; writer.add(i) }
    guard writer.startWriting() else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
    writer.startSession(atSourceTime: start)
  }

  func assetWriter(_ w: AVAssetWriter, didOutputSegmentData data: Data, segmentType: AVAssetSegmentType, segmentReport: AVAssetSegmentReport?) {
    lock.lock(); defer { lock.unlock() }
    if segmentType == .initialization { header = data; return }
    guard let t = segmentReport?.trackReports.first(where: { $0.mediaType == .video }) ?? segmentReport?.trackReports.first else { return }
    pieces.append(Piece(data: data, start: t.earliestPresentationTimeStamp, end: t.earliestPresentationTimeStamp + t.duration))
    // a little spare, since the piece being recorded has to finish first
    let cutoff = t.earliestPresentationTimeStamp.seconds - keep - 4
    pieces.removeAll { $0.end.seconds < cutoff }
  }

  var end: CMTime { lock.lock(); defer { lock.unlock() }; return pieces.last?.end ?? .zero }
  var bytes: Int { lock.lock(); defer { lock.unlock() }; return pieces.reduce(0) { $0 + $1.data.count } }

  /// Writes the pieces that overlap the given time to a file.
  func write(from: CMTime, to: CMTime, at url: URL) throws -> CMTime? {
    lock.lock()
    let wanted = pieces.filter { $0.end > from && $0.start < to }
    var data = header
    lock.unlock()
    guard let first = wanted.first else { return nil }
    for p in wanted { data.append(p.data) }
    try data.write(to: url)
    return first.start
  }

  func stop() {
    // The delegate can't be taken away while writing: that throws, and ends the recorder.
    if writer.status == .writing { writer.cancelWriting() }
  }
}

// MARK: - Recording

final class Recorder: NSObject, SCStreamOutput, SCStreamDelegate {
  let settings: Settings
  var onEnd: ((Error?) -> Void)?
  private(set) var size = CGSize.zero
  private var stream: SCStream?
  private var video: AVAssetWriterInput!
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor!
  private var audio: AVAssetWriterInput!
  private var micInput: AVAssetWriterInput?
  private var main: Ring?
  private var mic: Ring?
  private var last: (buffer: CVPixelBuffer, time: CMTime)?
  private var tick: DispatchSourceTimer?
  private(set) var frames = 0, dropped = 0
  private var ended = false

  init(_ s: Settings) { settings = s }

  func start(_ filter: SCContentFilter) async throws {
    let scale = CGFloat(filter.pointPixelScale)
    let full = CGSize(width: filter.contentRect.width * scale, height: filter.contentRect.height * scale)
    // never enlarge; the encoder wants even sizes
    let shrink = min(1, CGFloat(settings.height) / full.height)
    size = CGSize(width: (full.width * shrink / 2).rounded(.down) * 2, height: (full.height * shrink / 2).rounded(.down) * 2)

    let c = SCStreamConfiguration()
    c.width = Int(size.width)
    c.height = Int(size.height)
    c.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(settings.fps))
    c.pixelFormat = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange // what the encoder takes, so nothing is converted
    c.colorSpaceName = CGColorSpace.itur_709
    c.colorMatrix = CGDisplayStream.yCbCrMatrix_ITU_R_709_2
    c.queueDepth = settings.fps > 60 ? 8 : 6
    c.showsCursor = settings.target == "screen"
    c.capturesAudio = true
    c.sampleRate = 48000
    c.channelCount = 2
    c.excludesCurrentProcessAudio = true
    if #available(macOS 14.0, *) { c.ignoreShadowsSingleWindow = true }
    if #available(macOS 15.0, *), settings.mic { c.captureMicrophone = true }

    // Above 1440p or 60 fps, HEVC: half the memory, and H.264 can't go that far.
    let hevc = size.height > 1440 || settings.fps > 60
    let pixels = Double(size.width * size.height) * Double(min(settings.fps, 60)) * (Double(max(settings.fps, 60)) / 60).squareRoot()
    video = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: hevc ? AVVideoCodecType.hevc : .h264,
      AVVideoWidthKey: c.width, AVVideoHeightKey: c.height,
      AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
      ],
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: Int(pixels * (hevc ? 0.08 : 0.13)), // about 16 Mbit/s for 1080p60, 40 for 4K60
        AVVideoProfileLevelKey: hevc ? kVTProfileLevel_HEVC_Main_AutoLevel as String : AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalDurationKey: 1,
        AVVideoExpectedSourceFrameRateKey: settings.fps,
        AVVideoAllowFrameReorderingKey: false
      ]
    ])
    adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: nil)
    audio = AVAssetWriterInput(mediaType: .audio, outputSettings: Self.aac(channels: 2))

    let s = SCStream(filter: filter, configuration: c, delegate: self)
    try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: work)
    try s.addStreamOutput(self, type: .audio, sampleHandlerQueue: work)
    if #available(macOS 15.0, *), settings.mic {
      micInput = AVAssetWriterInput(mediaType: .audio, outputSettings: Self.aac(channels: 1))
      try s.addStreamOutput(self, type: .microphone, sampleHandlerQueue: work)
    }
    stream = s
    try await s.startCapture()

    // No new frames arrive while the picture stands still; repeat the last one
    // so the recording keeps moving.
    let t = DispatchSource.makeTimerSource(queue: work)
    t.schedule(deadline: .now() + 0.25, repeating: 0.25)
    t.setEventHandler { [weak self] in
      guard let self, let last = self.last else { return }
      let at = now()
      if (at - last.time).seconds > 0.25 { self.add(last.buffer, at) }
    }
    t.resume()
    tick = t
  }

  static func aac(channels: Int) -> [String: Any] {
    [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: channels, AVEncoderBitRateKey: 96000 * channels]
  }

  private func add(_ buffer: CVPixelBuffer, _ time: CMTime) {
    if let last, time <= last.time { return }
    do {
      if main == nil {
        main = try Ring(inputs: [video, audio], start: time, keep: settings.seconds)
        if let micInput { mic = try Ring(inputs: [micInput], start: time, keep: settings.seconds) }
      }
    } catch { return end(error) }
    if main!.writer.status == .failed { return end(main!.writer.error) }
    last = (buffer, time)
    if video.isReadyForMoreMediaData, adaptor.append(buffer, withPresentationTime: time) { frames += 1 } else { dropped += 1 }
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard !ended, sb.isValid else { return }
    if type == .screen {
      guard let info = (CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
            let raw = info[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete,
            let buffer = sb.imageBuffer else { return }
      return add(buffer, sb.presentationTimeStamp)
    }
    guard let ring = type == .audio ? main : mic, let input = ring.inputs.last,
          sb.presentationTimeStamp >= ring.writer.sessionStart, input.isReadyForMoreMediaData else { return }
    input.append(sb)
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) { work.async { self.end(error) } }

  private func end(_ error: Error?) {
    guard !ended else { return }
    stop()
    onEnd?(error)
  }

  func stop() {
    ended = true
    tick?.cancel()
    stream?.stopCapture { _ in }
    stream = nil
    last = nil
    main?.stop(); mic?.stop()
  }

  var bytes: Int { (main?.bytes ?? 0) + (mic?.bytes ?? 0) }

  func save(to out: URL) async throws {
    let to = now()
    guard let main else { throw Problem("Nothing has been recorded yet") }
    // The moment of the key press is still being recorded; give it time to land.
    for _ in 0..<40 where main.end < to || (mic != nil && mic!.end < to) { try await Task.sleep(nanoseconds: 100_000_000) }
    let from = to - CMTime(seconds: settings.seconds, preferredTimescale: 600)
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("replay-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: dir) }

    let mainFile = dir.appendingPathComponent("main.mp4"), micFile = dir.appendingPathComponent("mic.mp4")
    guard let zero = try main.write(from: from, to: to, at: mainFile) else { throw Problem("Nothing has been recorded yet") }
    var sources = [(mainFile, zero)]
    if let mic, let s = try mic.write(from: zero, to: to, at: micFile) { sources.append((micFile, s)) }
    try await join(sources, zero: zero, to: out)
  }
}

extension AVAssetWriter { var sessionStart: CMTime { initialSegmentStartTime } }

struct Problem: LocalizedError {
  let errorDescription: String?
  init(_ s: String) { errorDescription = s }
}

/// Makes a normal mp4 out of the pieces. The picture is copied as it is; only the
/// sound is redone, to mix the game and the microphone.
func join(_ sources: [(URL, CMTime)], zero: CMTime, to out: URL) async throws {
  let comp = AVMutableComposition()
  var picture: AVMutableCompositionTrack?
  var sounds: [AVMutableCompositionTrack] = []
  var hint: CMFormatDescription?
  for (url, start) in sources {
    let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    let tracks = try await asset.load(.tracks)
    // both tracks of a file share one timeline, so they get the same shift
    var ranges: [(AVAssetTrack, CMTimeRange)] = []
    for t in tracks { ranges.append((t, try await t.load(.timeRange))) }
    guard let base = (ranges.first { $0.0.mediaType == .video } ?? ranges.first)?.1.start else { continue }
    for (t, r) in ranges where r.duration > .zero {
      guard let ct = comp.addMutableTrack(withMediaType: t.mediaType, preferredTrackID: kCMPersistentTrackID_Invalid) else { continue }
      var range = r
      var at = r.start - base + (start - zero)
      if at < .zero { range = CMTimeRange(start: r.start - at, end: r.end); at = .zero }
      try ct.insertTimeRange(range, of: t, at: at)
      if t.mediaType == .video { picture = ct; hint = try await t.load(.formatDescriptions).first } else { sounds.append(ct) }
    }
  }
  guard let picture else { throw Problem("The recording had no picture") }

  let reader = try AVAssetReader(asset: comp)
  reader.timeRange = CMTimeRange(start: .zero, duration: picture.timeRange.end)
  let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
  writer.shouldOptimizeForNetworkUse = true
  var pairs: [(AVAssetReaderOutput, AVAssetWriterInput)] = []
  pairs.append((AVAssetReaderTrackOutput(track: picture, outputSettings: nil), AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: hint)))
  if !sounds.isEmpty {
    pairs.append((AVAssetReaderAudioMixOutput(audioTracks: sounds, audioSettings: nil), AVAssetWriterInput(mediaType: .audio, outputSettings: Recorder.aac(channels: 2))))
  }
  for (o, i) in pairs { reader.add(o); writer.add(i) }
  guard reader.startReading() else { throw reader.error ?? Problem("Couldn't read the recording") }
  guard writer.startWriting() else { throw writer.error ?? Problem("Couldn't write the clip") }
  writer.startSession(atSourceTime: .zero)
  let group = DispatchGroup()
  for (n, (o, i)) in pairs.enumerated() {
    group.enter()
    var done = false
    i.requestMediaDataWhenReady(on: DispatchQueue(label: "join\(n)", qos: .utility)) {
      while !done && i.isReadyForMoreMediaData {
        if let sb = o.copyNextSampleBuffer(), i.append(sb) { continue }
        done = true
        i.markAsFinished()
        group.leave()
      }
    }
  }
  await withCheckedContinuation { c in group.notify(queue: work) { c.resume() } }
  if reader.status == .failed { writer.cancelWriting(); throw reader.error ?? Problem("Couldn't read the recording") }
  await writer.finishWriting()
  if writer.status != .completed { throw writer.error ?? Problem("Couldn't write the clip") }
}

// MARK: - Finding the game

/// What the game is started with. Every launcher has to pass these on, so clients
/// we've never heard of are found too.
let gameArguments = ["--accesstoken", "--gamedir", "--assetsdir", "--assetindex"]
/// Starters that hide those arguments, or use their own.
let gameStarters = ["net.minecraft.client", "net.minecraft.launchwrapper", "net.fabricmc.loader", "org.quiltmc.loader",
                    "cpw.mods.bootstraplauncher", "com.modrinth.theseus.minecraftlaunch", "com.moonsworth.lunar",
                    "org.prismlauncher.entrypoint", "org.multimc.entrypoint", "org.polymc.entrypoint"]
/// For a Java program that shows neither: its window title or folder gives it away.
let gameNames = ["minecraft", "lunar", "modrinth", "curseforge", "badlion", "feather", "labymod", "prism", "multimc",
                 "polymc", "atlauncher", "gdlauncher", "technic", "ftb", "hmcl", "salwyrr", "essential"]

/// The program behind a process and the arguments it was started with.
func commandLine(_ pid: pid_t) -> (path: String, arguments: [String])? {
  var mib = [CTL_KERN, KERN_PROCARGS2, pid], size = 0
  guard sysctl(&mib, 3, nil, &size, nil, 0) == 0, size > 4 else { return nil }
  var raw = [UInt8](repeating: 0, count: size)
  guard sysctl(&mib, 3, &raw, &size, nil, 0) == 0, size > 4 else { return nil }
  // a count, the path, some zeros, then the arguments; the environment after them isn't read
  let count = Int(raw.withUnsafeBytes { $0.loadUnaligned(as: Int32.self) })
  let text = raw[4..<size]
  guard count >= 0, let end = text.firstIndex(of: 0), let first = text[end...].firstIndex(where: { $0 != 0 }) else { return nil }
  let arguments = text[first...].split(separator: 0, maxSplits: count, omittingEmptySubsequences: false).prefix(count)
  return (String(decoding: text[..<end], as: UTF8.self), arguments.map { String(decoding: $0, as: UTF8.self) })
}

/// Is this Minecraft, whichever launcher, client or modpack it came from?
func isGame(path: String, arguments: [String], title: String) -> Bool {
  let program = (path as NSString).lastPathComponent.lowercased()
  if program.hasPrefix("mcpelauncher-client") { return true } // Bedrock
  let args = arguments.dropFirst().map { $0.lowercased() }
  if args.filter({ a in gameArguments.contains { a == $0 || a.hasPrefix($0 + "=") } }).count >= 2 { return true }
  guard program.hasPrefix("java") || program.hasPrefix("zulu") else { return false }
  if args.contains(where: { a in gameStarters.contains { a.hasPrefix($0) } }) { return true }
  // Some launchers are Java programs themselves, and so is the server.
  let title = title.lowercased()
  if title.contains("launcher") || title == "minecraft server" { return false }
  let place = title + " " + path.lowercased()
  return gameNames.contains { place.contains($0) }
}

/// Any window level: a full-screen game sits above the normal ones.
func isGame(_ w: SCWindow) -> Bool {
  guard let app = w.owningApplication, w.frame.width >= 400, w.frame.height >= 300,
        let c = commandLine(app.processID) else { return false }
  return isGame(path: c.path, arguments: c.arguments, title: w.title ?? "")
}

// MARK: - Control

final class Control {
  private var settings = Settings()
  private var recorder: Recorder?
  private var window: (id: CGWindowID, size: CGSize)?
  private var loop: Task<Void, Never>?
  private var saving = false
  private var state = ""

  private func status(_ s: String, _ extra: [String: Any] = [:]) {
    if s != state { state = s; emit("status", ["state": s].merging(extra) { $1 }) }
  }

  @MainActor func handle(_ o: [String: Any]) {
    switch o["cmd"] as? String {
    case "start": start(Settings(o))
    case "save": save()
    case "stats":
      emit("stats", ["frames": recorder?.frames ?? 0, "dropped": recorder?.dropped ?? 0, "bytes": recorder?.bytes ?? 0,
                     "width": recorder?.size.width ?? 0, "height": recorder?.size.height ?? 0])
    case "quit": exit(0)
    default: break
    }
  }

  @MainActor private func start(_ s: Settings) {
    settings = s
    loop?.cancel()
    drop()
    state = ""
    guard CGPreflightScreenCaptureAccess() else {
      if s.ask { CGRequestScreenCaptureAccess() } // shows the system's own question, once
      return status("permission")
    }
    loop = Task { @MainActor in
      while !Task.isCancelled {
        await self.look()
        try? await Task.sleep(nanoseconds: 3_000_000_000)
      }
    }
  }

  @MainActor private func drop() {
    recorder?.onEnd = nil
    recorder?.stop()
    recorder = nil
    window = nil
  }

  /// Start when the game opens, and again when its window changes size.
  @MainActor private func look() async {
    if saving { return }
    if let window, recorder != nil {
      // cheap check of the one window we record
      let info = (CGWindowListCopyWindowInfo(.optionIncludingWindow, window.id) as? [[String: Any]])?.first
      guard let b = info?[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) else {
        drop(); return status("waiting")
      }
      if r.size == window.size { return }
      drop()
    } else if recorder != nil { return }

    do {
      let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: settings.target == "screen")
      if Task.isCancelled { return }
      let filter: SCContentFilter
      if settings.target == "screen" {
        guard let d = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? content.displays.first else { return }
        filter = SCContentFilter(display: d, excludingApplications: content.applications.filter { $0.processID == getpid() }, exceptingWindows: [])
      } else {
        guard let w = content.windows.filter(isGame).max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else { return status("waiting") }
        filter = SCContentFilter(desktopIndependentWindow: w)
        window = (w.windowID, w.frame.size)
      }
      let r = Recorder(settings)
      r.onEnd = { [weak self, weak r] error in
        Task { @MainActor in
          guard let self, self.recorder === r else { return }
          self.recorder = nil
          self.window = nil
          self.status("waiting")
        }
      }
      recorder = r
      try await r.start(filter)
      if recorder === r { status("recording") }
    } catch {
      drop()
      status("error", ["message": error.localizedDescription])
    }
  }

  @MainActor private func save() {
    guard !saving else { return }
    guard let recorder else { return emit("failed", ["message": "Minecraft isn't being recorded right now"]) }
    saving = true
    let s = settings
    if s.sound { NSSound(named: "Tink")?.play() }
    Task { @MainActor in
      defer { saving = false }
      do {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd HH.mm.ss"
        try FileManager.default.createDirectory(atPath: s.folder, withIntermediateDirectories: true)
        let url = URL(fileURLWithPath: s.folder).appendingPathComponent("Replay \(f.string(from: Date())).mp4")
        try? FileManager.default.removeItem(at: url)
        try await recorder.save(to: url)
        emit("saved", ["path": url.path])
        Banner.show("Clip saved", "Last \(s.seconds < 60 ? "\(Int(s.seconds)) seconds" : s.seconds == 60 ? "minute" : "\(Int(s.seconds / 60)) minutes")")
        if s.sound { NSSound(named: "Glass")?.play() }
      } catch {
        emit("failed", ["message": error.localizedDescription])
        Banner.show("Clip not saved", error.localizedDescription)
      }
    }
  }
}

/// The note in the corner, also over a full-screen game. It never takes focus,
/// and it isn't in the clip, because only the game's own window is recorded.
@MainActor enum Banner {
  private static var panel: NSPanel?
  static func show(_ title: String, _ sub: String) {
    panel?.close()
    guard let screen = NSScreen.main else { return }
    let size = NSSize(width: 230, height: 62), f = screen.visibleFrame
    let p = NSPanel(contentRect: NSRect(x: f.maxX - size.width - 20, y: f.maxY - size.height - 20, width: size.width, height: size.height),
                    styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    p.level = .statusBar
    p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    p.isOpaque = false
    p.backgroundColor = .clear
    p.ignoresMouseEvents = true
    p.isReleasedWhenClosed = false
    let box = NSView(frame: NSRect(origin: .zero, size: size))
    box.wantsLayer = true
    box.layer?.backgroundColor = NSColor(white: 0.09, alpha: 0.94).cgColor
    box.layer?.cornerRadius = 14
    for (text, y, font, color) in [(title, 31.0, NSFont.boldSystemFont(ofSize: 14), NSColor.white),
                                   (sub, 12.0, NSFont.systemFont(ofSize: 12), NSColor(white: 0.72, alpha: 1))] {
      let l = NSTextField(labelWithString: text)
      l.font = font
      l.textColor = color
      l.lineBreakMode = .byTruncatingTail
      l.frame = NSRect(x: 16, y: y, width: size.width - 32, height: 19)
      box.addSubview(l)
    }
    p.contentView = box
    p.orderFrontRegardless()
    panel = p
    DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { p.close(); if panel === p { panel = nil } }
  }
}

setvbuf(stdout, nil, _IONBF, 0)
signal(SIGPIPE, SIG_DFL)
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let control = Control()
Thread.detachNewThread {
  while let line = readLine() {
    guard let o = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
    DispatchQueue.main.async { MainActor.assumeIsolated { control.handle(o) } }
  }
  exit(0) // the app is gone
}
app.run()
