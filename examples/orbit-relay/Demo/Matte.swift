import AppKit
let canvas = NSImage(size:NSSize(width:1200,height:1200))
canvas.lockFocusFlipped(true)
func color(_ h:Int)->NSColor {NSColor(srgbRed:CGFloat(h>>16)/255,green:CGFloat(h>>8&255)/255,blue:CGFloat(h&255)/255,alpha:1)}
func rect(_ x:Int,_ y:Int,_ w:Int,_ h:Int,_ r:Int,_ c:Int) {
    let p=NSBezierPath(roundedRect:NSRect(x:x,y:y,width:w,height:h),xRadius:CGFloat(r),yRadius:CGFloat(r))
    color(c).setFill();p.fill()
}
func hole(_ x:Int,_ y:Int,_ w:Int,_ h:Int,_ r:Int) {
    NSGraphicsContext.saveGraphicsState()
    NSBezierPath(roundedRect:NSRect(x:x,y:y,width:w,height:h),xRadius:CGFloat(r),yRadius:CGFloat(r)).addClip()
    NSGraphicsContext.current!.cgContext.clear(CGRect(x:x,y:y,width:w,height:h))
    NSGraphicsContext.restoreGraphicsState()
}
func label(_ s:String,_ y:Int,_ size:CGFloat,_ c:Int,_ weight:NSFont.Weight,_ mono:Bool=false) {
    let f = mono ? NSFont.monospacedSystemFont(ofSize:size,weight:weight) : NSFont.systemFont(ofSize:size,weight:weight)
    let a = NSAttributedString(string:s,attributes:[.foregroundColor:color(c),.font:f,.kern:mono ? 1.5 : -size*0.04])
    a.draw(at:NSPoint(x:887-a.size().width/2,y:CGFloat(y)))
}
NSGradient(starting:color(0x192938),ending:color(0x080c13))!.draw(in:NSRect(x:0,y:0,width:1200,height:1200),angle:68)
for i in 0..<420 {
    let x=Int(1200*abs(sin(Double(i)*127.343)))
    let y=Int(1200*abs(sin(Double(i)*42.32)))
    rect(x,y,i%11==0 ? 2:1,i%11==0 ? 2:1,1,i%7==0 ? 0x627c92:0x364456)
}
rect(55,324,9,93,4,0x63717e);rect(55,430,9,93,4,0x63717e)
rect(571,367,9,132,4,0x53616e)
rect(58,52,520,1096,87,0x8a99a8);rect(61,55,514,1090,84,0x05060a)
hole(72,66,492,1068,74)
rect(1092,475,22,76,10,0x81909f)
for y in stride(from:485,to:545,by:4){rect(1098,y,15,2,1,0x39434d)}
rect(1090,640,12,104,6,0x667789)
rect(677,365,420,492,112,0x8795a5);rect(680,368,414,486,109,0x303c49);rect(684,372,406,478,105,0x030507)
hole(700,388,374,446,89)
label("Orbit Relay",144,77,0xf5f8ff,.semibold)
label("iPhone  ⇄  Apple Watch",245,32,0xa4c4dd,.medium)
let n=Int(CommandLine.arguments[1])!
if n>0 {
    let watch=n==1
    let col=watch ? 0x7bf1db:0x8ecbff
    label(watch ? "Watch → iPhone":"iPhone → Watch",954,40,col,.semibold)
} else {label("Two screens, one orbit",954,35,0xdbe6f2,.medium)}
label("BLOOD  ·  SIMULATOR DEMO",1040,21,0x94abbd,.medium,true)
canvas.unlockFocus()
let rep=NSBitmapImageRep(data:canvas.tiffRepresentation!)!
try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"/tmp/relay/matte\(n).png"))
