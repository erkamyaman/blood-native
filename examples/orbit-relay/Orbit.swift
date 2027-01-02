import SwiftUI
import AVFoundation
import ImageIO

let names = ["Mercury","Venus","Earth","Blood","Mars","Jupiter","Saturn","Uranus","Neptune"]
let maps = ["mercury","venus_atmosphere","earth_daymap","blood","mars","jupiter","saturn","uranus","neptune"]
let types = ["Cratered rock","Cloud world","Ocean world","Fictional world","Red desert","Gas giant","Ringed giant","Ice giant","Ice giant"]
let facts = ["A solar day lasts two Mercury years.","Venus spins backwards beneath thick clouds.","Oceans cover most of the surface.","Rivers of molten rock glow on the night side.","Mars has two moons, Phobos and Deimos.","The Great Red Spot is a giant storm.","The rings are made mostly of water ice.","Uranus spins almost on its side.","Fast winds race through blue clouds."]

func pixels(_ file: String, _ w: Int = 1024, _ h: Int = 512) -> [UInt8] {
    let url = Bundle.main.url(forResource: file, withExtension: file.hasSuffix("alpha") ? "png" : "jpg")!
    let img = CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(url as CFURL,nil)!,0,nil)!
    var bytes = [UInt8](repeating:0,count:w*h*4)
    bytes.withUnsafeMutableBytes { b in
        let c = CGContext(data:b.baseAddress,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:1)!
        c.draw(img,in:CGRect(x:0,y:0,width:w,height:h))
    }
    return bytes
}

final class Globe {
    let n = phoneScreen ? 624 : 248
    var uv = [UInt32]()
    var texture = [UInt8]()
    var base = [UInt8]()
    var planet = -1
    func prepare(_ id: Int) {
        planet = id
        if id == 3 {
            let url = Bundle.main.url(forResource:"blood",withExtension:"rgba")!
            texture = Array(try! Data(contentsOf:url))
        } else {
            texture = pixels(maps[id])
        }
        if id == 2 {
            let clouds = pixels("earth_clouds")
            for i in stride(from:0,to:texture.count,by:4) {
                for j in 0..<3 {
                    let a = Int(texture[i+j])
                    texture[i+j] = UInt8(a+(255-a)*Int(clouds[i])/285)
                }
            }
        }
        let saturn = id == 6
        let ring = saturn ? pixels("saturn_ring_alpha",1024,1) : []
        uv = Array(repeating:0,count:n*n*4)
        base = Array(repeating:0,count:n*n*4)
        let radius = Double(n)*(saturn ? 0.213 : 0.485)
        for row in 0..<n {
            for col in 0..<n {
                let p = (row*n+col)*4
                let x = (Double(col)+0.5-Double(n)/2)/radius
                let y = (Double(row)+0.5-Double(n)/2)/radius
                let d = x*x+y*y
                if saturn {
                    let r = hypot(x,y/0.34)
                    if r > 1.13 && r < 2.31 && (d>1 || y>0) {
                        let a = min(1023,Int((2.31-r)*867))*4
                        let shade = x>0 && y<0 && y > -0.32 ? 0.28 : 1.0
                        for j in 0..<3 { base[p+j] = UInt8(Double(ring[a+j])*shade) }
                        base[p+3] = ring[a+3]
                    }
                }
                if d>1 {
                    if id == 3 && d < 1.06 {
                        let halo = 125 * exp(-64*(d-1)) * max(0,0.22-0.58*x-0.42*y)
                        base[p] = UInt8(halo)
                        base[p+1] = UInt8(halo*0.55)
                        base[p+2] = UInt8(halo*0.38)
                        base[p+3] = UInt8(halo)
                    }
                    continue
                }
                let z = sqrt(1-d)
                let lat = saturn ? y*0.94-z*0.34 : y
                let lon = atan2(x,saturn ? z*0.94+y*0.34 : z)
                let v = min(511,max(0,Int(512*(0.5+asin(lat)/Double.pi))))
                let u = Int(1024*(0.5+lon/(2*Double.pi)))
                uv[p] = UInt32(v*1024+u)
                let dot = max(0,-0.63*x-0.43*y+0.64*z)
                if id == 3 {
                    uv[p+3] = 1
                    uv[p+2] = UInt32(166*pow(1-z,2.1)*sqrt(dot))
                    uv[p+1] = UInt32(7+259*pow(dot,0.63))
                } else {
                    uv[p+1] = UInt32(18+276*sqrt(dot))
                }
                if id == 2 || id>6 { uv[p+2] = UInt32(184*pow(1-z,3)*sqrt(dot)) }
            }
        }
    }
    func frame(_ id: Int, _ tick: Int32) -> CGImage {
        if planet != id { prepare(id) }
        var bytes = base
        let count = bytes.count
        let offset = UInt32(atlas_spin(Int32(id),tick))
        _ = atlas_render(texture,texture.count,uv,uv.count,&bytes,count,offset)
        return CGImage(width:n,height:n,bitsPerComponent:8,bitsPerPixel:32,bytesPerRow:n*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGBitmapInfo(rawValue:1),provider:CGDataProvider(data:Data(bytes) as CFData)!,decode:nil,shouldInterpolate:true,intent:.defaultIntent)!
    }
}
