import SwiftUI
import AppKit

extension Snapshot {
    var projects:[[Entry]] {
        let rows=jobs.filter{!$0.chat && !$0.project.isEmpty}
        return Dictionary(grouping:rows){$0.repo.isEmpty ? $0.project:$0.repo}.values.map{ group in
            group.sorted{a,b in
                if (a.state=="working") != (b.state=="working"){return a.state=="working"}
                return a.stamp<b.stamp
            }
        }.sorted{a,b in a[0].project<b[0].project}
    }
}
private let portraitCache=NSCache<NSString,NSImage>()
private func portrait(_ path:String)->NSImage? {
    if path.isEmpty{return nil}
    if let image=portraitCache.object(forKey:path as NSString){return image}
    guard let photo=NSImage(contentsOfFile:path) else{return nil}
    portraitCache.setObject(photo,forKey:path as NSString)
    return photo
}
struct TeamMap:View {
    @ObservedObject var m:Model
    @Environment(\.accessibilityReduceMotion) var reduced
    @State private var selected=""
    var leader:Member? {m.s.people.first{$0.id==m.s.lead}}
    var team:[Member] {
        m.s.people.filter{$0.id != leader?.id}
    }
    var groups:[[Entry]] {m.s.projects}
    var current:Entry? {groups.flatMap{$0}.first{$0.id==selected} ?? groups.first?.first}
    func center(_ i:Int,_ n:Int,_ width:CGFloat)->CGFloat {12+(width-24)*(CGFloat(i)+0.5)/CGFloat(max(n,1))}
    func color(_ tasks:[Entry])->Color {
        if m.offline{return subtle}
        if tasks.contains(where:{$0.problem}) {return faultColor}
        if tasks.contains(where:{$0.state=="working"}) {return ice}
        return tasks.isEmpty ? subtle:amber
    }
    func card(_ tint:Color,light:Bool=false)->some View {
        RoundedRectangle(cornerRadius:10).fill(surface)
            .overlay(RoundedRectangle(cornerRadius:10).fill(tint.opacity(light ? 0.16:0.06)))
            .overlay(RoundedRectangle(cornerRadius:10).stroke(tint.opacity(light ? 0.95:0.44),lineWidth:light ? 1.4:0.8))
            .shadow(color:tint.opacity(light ? 0.29:0),radius:5)
    }
    func face(_ path:String,_ size:CGFloat)->some View {
        Group {
            if let photo=portrait(path){Image(nsImage:photo).resizable().scaledToFill()}
            else {Image(systemName:"person.fill").foregroundStyle(ice)}
        }.frame(width:size,height:size).clipShape(RoundedRectangle(cornerRadius:6))
        .overlay(RoundedRectangle(cornerRadius:6).stroke(.white.opacity(0.38)))
    }
    func person(_ p:Member,lead:Bool)->some View {
        let tasks=m.s.jobs.filter{$0.owner==p.name}
        let busy=tasks.filter{$0.state=="working"}.count
        let review=m.s.inbox.contains{$0.project.hasSuffix(p.name)}
        let label=busy>0 ? L("运行 \(busy)","\(busy) live") : review ? L("待批","Review"):tasks.isEmpty ? L("待命","Idle"):L("等待","Waiting")
        let tint=busy==0 && review ? amber:color(tasks)
        return HStack(spacing:lead ? 8:4){
            face(p.avatar,lead ? 30:23)
            VStack(alignment:.leading,spacing:2) {
                Text(lead ? p.name:p.short).font(.system(size:lead ? 12:11,weight:.semibold))
                Text((lead ? L("统筹 · ","Lead · "):"")+label).font(.system(size:10)).foregroundStyle(tint)
            }.lineLimit(1).minimumScaleFactor(0.78)
        }.padding(.horizontal,3).frame(maxWidth:.infinity,maxHeight:.infinity)
        .background(card(tint,light:busy>0)).help(p.name+" · "+label)
    }
    func wires(_ width:CGFloat)->some View {
        let peers=team,lead=leader,jobs=groups
        return TimelineView(.animation(minimumInterval:1/12,paused:reduced || m.offline || m.s.live.isEmpty)){timeline in
            Canvas { ctx,size in
                let x=width/2
                let offset=CGFloat(timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy:1)*24)
                let hub=CGPoint(x:x,y:87)
                for radius in [42.0,66.0,90.0] {
                    let ring=Path(ellipseIn:CGRect(x:hub.x-radius,y:hub.y-radius,width:radius*2,height:radius*2))
                    ctx.stroke(ring,with:.color(ice.opacity(0.115)),style:StrokeStyle(lineWidth:0.7,dash:[2,4]))
                }
                func line(_ points:[CGPoint],_ active:Bool){
                    var p=Path();p.addLines(points)
                    let live=active && !m.offline
                    ctx.stroke(p,with:.color(live ? ice.opacity(0.65):subtle.opacity(0.4)),lineWidth:live ? 1.3:0.8)
                    if live {
                        ctx.stroke(p,with:.color(.white.opacity(0.95)),style:StrokeStyle(lineWidth:1.8,lineCap:.round,dash:[4,20],dashPhase:reduced ? 0:-offset))
                    }
                }
                line([CGPoint(x:x,y:42),CGPoint(x:x,y:62)],false)
                for i in peers.indices{
                    let end=center(i,peers.count,width)
                    line([CGPoint(x:x,y:111),CGPoint(x:x,y:123),CGPoint(x:end,y:123),CGPoint(x:end,y:136)],false)
                }
                for (i,list) in jobs.enumerated(){
                    let end=center(i,jobs.count,width)
                    for name in Set(list.map(\.owner)) where !name.isEmpty {
                        let live=list.contains{$0.owner==name && $0.state=="working"}
                        let base:CGPoint
                        var pts=[CGPoint]()
                        if name==lead?.name {
                            base=CGPoint(x:6,y:86)
                            pts=[CGPoint(x:x-66,y:86)]
                        } else if let j=peers.firstIndex(where:{$0.name==name}){
                            base=CGPoint(x:center(j,peers.count,width),y:186)
                        } else {continue}
                        let y=195+CGFloat(i%4)*3
                        line(pts+[base,CGPoint(x:base.x,y:y),CGPoint(x:end,y:y),CGPoint(x:end,y:216)],live)
                    }
                }
            }
        }
    }
    var body:some View {
        GeometryReader { proxy in
            let width=proxy.size.width
            let photos=Bundle.main.path(forResource:"boss",ofType:"jpg") ?? ""
            ZStack(alignment:.topLeading) {
                wires(width).frame(width:width,height:272)
                HStack(spacing:6){face(photos,26);Text("Boss").font(.system(size:13,weight:.semibold))}
                    .frame(width:98,height:38).background(card(ice)).position(x:width/2,y:23)
                if let l=leader {
                    person(l,lead:true).frame(width:143,height:49).position(x:width/2,y:86)
                } else {Text(L("未指定统筹","No lead")).position(x:width/2,y:86)}
                ForEach(Array(team.enumerated()),id:\.element.id){i,p in
                    person(p,lead:false).frame(width:min(99,(width-24)/CGFloat(team.count)-5),height:50)
                        .position(x:center(i,team.count,width),y:161)
                }
                if groups.isEmpty {
                    Text(L("暂无活跃项目","No active projects")).foregroundStyle(subtle).position(x:width/2,y:241)
                }
                ForEach(Array(groups.enumerated()),id:\.element.first!.id){ i,list in
                    let e=list[0]
                    let tint=color(list)
                    Button {
                        let next=((list.firstIndex(where:{$0.id==current?.id}) ?? -1)+1)%list.count
                        selected=list[next].id
                    } label:{
                        VStack(spacing:4){
                            Text(shortProject(e.project)).font(.system(size:12,weight:.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                            Text((list.count>1 ? "×\(list.count) · ":"")+e.age(m.offline ? m.stamp ?? Date():Date())).foregroundStyle(tint).monospacedDigit().font(.system(size:11)).lineLimit(1)
                        }.padding(.horizontal,2).frame(width:min(111,(width-24)/CGFloat(groups.count)-5),height:48)
                            .background(card(tint,light:list.contains{$0.id==current?.id}))
                    }.buttonStyle(.plain).help(list.map(\.name).joined(separator:"\n")).position(x:center(i,groups.count,width),y:240)
                }
                if let e=current {
                    VStack(alignment:.leading,spacing:4){
                        Text((e.owner.isEmpty ? L("归属未核实","Owner unknown"):e.owner)+"  ·  "+e.project+"  ·  "+e.age(m.offline ? m.stamp ?? Date():Date())).font(.system(size:11)).foregroundStyle(color([e])).lineLimit(1)
                        Text(e.name).font(.system(size:12,weight:.medium)).lineLimit(2)
                    }.frame(width:width-30,alignment:.leading).position(x:width/2,y:293).help(e.name)
                }
            }.frame(width:width,height:315)
        }.frame(height:315)
    }
}
