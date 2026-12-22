import AppKit

let destination = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: true)
func render(_ pixels: Int) -> Data {
    let size = CGFloat(pixels)
    let image = NSImage(size: NSSize(width: size, height: size))
    image.lockFocus()
    let scale = size / 1024
    let transform = NSAffineTransform()
    transform.scale(by: scale)
    transform.concat()
    NSColor(calibratedRed: 0.035, green: 0.43, blue: 0.45, alpha: 1).setFill()
    NSBezierPath(roundedRect: NSRect(x: 55, y: 55, width: 914, height: 914), xRadius: 205, yRadius: 205).fill()
    NSColor.white.setStroke()
    for circle: (CGFloat, CGFloat, CGFloat, CGFloat) in [(512,512,300,20),(590,615,85,18),(400,415,58,18)] {
        let (x,y,r,w) = circle
        let path = NSBezierPath(ovalIn: NSRect(x: x-r, y: y-r, width: r*2, height: r*2))
        path.lineWidth = w
        path.stroke()
    }
    NSColor.white.setFill()
    NSBezierPath(ovalIn: NSRect(x: 395, y: 610, width: 42, height: 42)).fill()
    NSBezierPath(ovalIn: NSRect(x: 585, y: 370, width: 54, height: 54)).fill()
    image.unlockFocus()
    let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
    return bitmap.representation(using: .png, properties: [:])!
}
for base in [16,32,128,256,512] {
    try render(base).write(to: destination.appendingPathComponent("icon_\(base)x\(base).png"))
    try render(base*2).write(to: destination.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
