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
func projectLinks(_ list:[Entry],people:[Member],trusted:Bool)->[String:Bool] {
    var ends=[String:Bool]()
    for job in list {
        let name=job.owner.isEmpty ? job.groupHint:job.owner
        guard !name.isEmpty && people.filter({$0.name==name}).count==1 else{continue}
        let active=trusted && job.state=="working"
        ends[name]=(ends[name] ?? false) || active
    }
    return ends
}
private func bossAvatarImage() -> NSImage? {
    let cacheKey = "__boss_synced_portrait__" as NSString
    if let cached = portraitCache.object(forKey: cacheKey) { return cached }
    // 1. Read Boss's synced portrait directly from Orca plugin storage (beta.portrait.v1)
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    let storagePaths = [
        home + "/Library/Application Support/orca/plugins-data/a97652216-oss.regia-beta/storage.json",
        home + "/Library/Application Support/orca/plugins-data/local.regia-beta/storage.json"
    ]
    for path in storagePaths {
        if let data = try? Data(contentsOf: URL(fileURLWithPath: path)),
           let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let uri = obj["beta.portrait.v1"] as? String,
           let comma = uri.firstIndex(of: ","),
           uri.hasPrefix("data:image/"),
           let imgData = Data(base64Encoded: String(uri[uri.index(after: comma)...])),
           let photo = NSImage(data: imgData) {
            portraitCache.setObject(photo, forKey: cacheKey)
            return photo
        }
    }
    // 2. Fallback to bundled boss.jpg if present
    if let bundled = Bundle.main.path(forResource: "boss", ofType: "jpg"),
       let photo = portrait(bundled) {
        portraitCache.setObject(photo, forKey: cacheKey)
        return photo
    }
    return nil
}
struct TeamMap:View {
    @ObservedObject var m:Model
    @Environment(\.accessibilityReduceMotion) var reduced
    @State private var selected=""
    var leader:Member? {m.s.people.first{$0.id==m.s.lead} ?? m.s.people.first}
    var team:[Member] {
        m.s.people.filter{$0.id != leader?.id}
    }
    var groups:[[Entry]] {m.s.projects}
    var current:Entry? {groups.flatMap{$0}.first{$0.id==selected} ?? groups.first?.first}
    func center(_ i:Int,_ n:Int,_ width:CGFloat)->CGFloat {12+(width-24)*(CGFloat(i)+0.5)/CGFloat(max(n,1))}
    func color(_ tasks:[Entry])->Color {
        if m.offline{return subtle}
        if tasks.contains(where:{$0.problem}) {return faultColor}
        if tasks.contains(where:{$0.state=="working"}) {return workingGold}
        return tasks.isEmpty ? subtle:decisionColor
    }
    func card(_ tint:Color,light:Bool=false)->some View {
        RoundedRectangle(cornerRadius:9).fill(surface.opacity(0.68))
            .overlay(RoundedRectangle(cornerRadius:9).stroke(tint.opacity(light ? 1:0.55),lineWidth:light ? 1.6:0.8))
    }
    func face(_ path:String,_ size:CGFloat)->some View {
        Group {
            if let photo=portrait(path){Image(nsImage:photo).resizable().scaledToFill()}
            else {Image(systemName:"person.fill").foregroundStyle(ice)}
        }.frame(width:size,height:size).clipShape(RoundedRectangle(cornerRadius:6))
        .overlay(RoundedRectangle(cornerRadius:6).stroke(.white.opacity(0.38)))
    }
    func bossFace(_ size:CGFloat)->some View {
        Group {
            if let photo=bossAvatarImage(){Image(nsImage:photo).resizable().scaledToFill()}
            else {Image(systemName:"person.fill").foregroundStyle(ice)}
        }.frame(width:size,height:size).clipShape(RoundedRectangle(cornerRadius:6))
        .overlay(RoundedRectangle(cornerRadius:6).stroke(.white.opacity(0.38)))
    }
    func person(_ p:Member,lead:Bool)->some View {
        let tasks=m.s.jobs.filter{$0.owner==p.name || ($0.owner.isEmpty && $0.groupHint==p.name)}
        let busy=tasks.filter{$0.state=="working"}.count
        let review=m.s.inbox.contains{$0.project.hasSuffix(p.name)}
        let grouped=busy>0 && !tasks.contains{$0.state=="working" && !$0.owner.isEmpty}
        let label=grouped ? L("项目运行","Project live") : busy>0 ? L("运行 \(busy)","\(busy) live") : review ? L("待批","Review"):tasks.isEmpty ? L("待命","Idle"):L("等待","Waiting")
        let tint=busy==0 && review ? decisionColor:color(tasks)
        return Button {
            m.openBot(p)
        } label: {
            Group {
                if lead {
                    HStack(spacing:8){
                        face(p.avatar,34)
                        VStack(alignment:.leading,spacing:2) {
                            Text(p.name).font(.system(size:12,weight:.semibold))
                            Text(L("统筹 · ","Lead · ")+label).font(.system(size:10)).foregroundStyle(tint == workingGold ? ice:tint)
                        }.lineLimit(1).minimumScaleFactor(0.78)
                    }.padding(.horizontal,6)
                } else {
                    VStack(spacing:4){
                        ZStack(alignment:.topTrailing){
                            face(p.avatar,34)
                            if busy>0 || review || tasks.contains(where:{$0.problem}) {
                                Circle().fill(tint).frame(width:7,height:7)
                                    .overlay(Circle().stroke(surface,lineWidth:1))
                                    .offset(x:2,y:-2)
                            }
                        }
                        Text(p.short)
                            .font(.system(size:10,weight:.medium))
                            .lineLimit(1)
                            .minimumScaleFactor(0.68)
                    }.padding(.horizontal,2).padding(.vertical,4)
                }
            }.frame(maxWidth:.infinity,maxHeight:.infinity)
            .background(card(tint,light:busy>0))
            .overlay(alignment:.topTrailing){if lead && busy>0 && review {Circle().fill(decisionColor).frame(width:7,height:7).padding(4)}}
            .contentShape(RoundedRectangle(cornerRadius:10))
        }.buttonStyle(.plain)
        .help(p.name+" · "+label+" · "+L("点击跳转到 Orca 聊天","Click to open chat in Orca"))
    }
    func wires(_ width:CGFloat)->some View {
        let peers=team,lead=leader,jobs=groups
        let edges=jobs.map{projectLinks($0,people:m.s.people,trusted:!m.offline && !m.s.partial)}
        let activeNames=Set(m.s.live.map{$0.owner.isEmpty ? $0.groupHint:$0.owner}.filter{!$0.isEmpty})
        let active = !m.s.partial && !m.offline && !activeNames.isEmpty
        let order=peers.indices.sorted(by:{!activeNames.contains(peers[$0].name) && activeNames.contains(peers[$1].name)})
        return TimelineView(.animation(minimumInterval:1/24,paused:reduced || !active)){timeline in
            Canvas { ctx,size in
                let x=width/2
                let offset=CGFloat(timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy:1)*112)
                let hub=CGPoint(x:x,y:74)
                for radius in [36.0,56.0,76.0] {
                    let ring=Path(ellipseIn:CGRect(x:hub.x-radius,y:hub.y-radius,width:radius*2,height:radius*2))
                    ctx.stroke(ring,with:.color(ice.opacity(0.14)),style:StrokeStyle(lineWidth:0.7,dash:[2,4]))
                }
                func line(_ points:[CGPoint],_ active:Bool,_ pending:Bool=false){
                    var p=Path();p.addLines(points)
                    let live=active && !m.offline
                    ctx.stroke(p,with:.color(live ? workingGold:subtle.opacity(0.75)),style:StrokeStyle(lineWidth:live ? 2:1.2,dash:pending ? [2,4]:[]))
                    if live && !reduced {
                        ctx.drawLayer { layer in
                            layer.stroke(p,with:.color(.white.opacity(0.94)),style:StrokeStyle(lineWidth:2.4,lineCap:.round,dash:[2,4,9,41],dashPhase:-offset))
                            layer.stroke(p,with:.color(.white),style:StrokeStyle(lineWidth:3.4,lineCap:.round,dash:[1,55],dashPhase:-offset-14))
                        }
                    }
                }
                line([CGPoint(x:x,y:36),CGPoint(x:x,y:52)],active)
                for i in order{
                    let end=center(i,peers.count,width)
                    line([CGPoint(x:x,y:96),CGPoint(x:x,y:106),CGPoint(x:end,y:106),CGPoint(x:end,y:116)],active && activeNames.contains(peers[i].name))
                }
                for i in jobs.indices {
                    let end=center(i,jobs.count,width)
                    if edges[i].isEmpty {
                        let lane=width-5
                        line([CGPoint(x:x+40,y:74),CGPoint(x:lane,y:74),CGPoint(x:lane,y:186),CGPoint(x:end,y:186),CGPoint(x:end,y:192)],false,true)
                    }
                    for (name,live) in edges[i] {
                        let base:CGPoint
                        var pts=[CGPoint]()
                        if name==lead?.name {
                            base=CGPoint(x:6,y:74)
                            pts=[CGPoint(x:x-64,y:74)]
                        } else if let j=peers.firstIndex(where:{$0.name==name}){
                            base=CGPoint(x:center(j,peers.count,width),y:172)
                        } else {continue}
                        let y=178+CGFloat(i%4)*3
                        line(pts+[base,CGPoint(x:base.x,y:y),CGPoint(x:end,y:y),CGPoint(x:end,y:192)],live)
                    }
                }
            }
        }
    }
    var body:some View {
        let mapH:CGFloat = groups.isEmpty ? 202 : 262
        GeometryReader { proxy in
            let width=proxy.size.width
            ZStack(alignment:.topLeading) {
                wires(width).frame(width:width,height:mapH)
                HStack(spacing:5){bossFace(24);Text("Boss").font(.system(size:12,weight:.semibold))}
                    .frame(width:92,height:34).background(card(ice)).position(x:width/2,y:19)
                if let l=leader {
                    person(l,lead:true).frame(width:146,height:44).position(x:width/2,y:74)
                } else {Text(L("未指定统筹","No lead")).position(x:width/2,y:74)}
                ForEach(Array(team.enumerated()),id:\.element.id){i,p in
                    person(p,lead:false).frame(width:min(99,(width-16)/CGFloat(team.count)-3),height:58)
                        .position(x:center(i,team.count,width),y:145)
                }
                if groups.isEmpty {
                    Text(L("暂无活跃项目","No active projects")).font(.system(size:11)).foregroundStyle(.white.opacity(0.72)).position(x:width/2,y:192)
                }
                ForEach(Array(groups.enumerated()),id:\.element.first!.id){ i,list in
                    let e=list[0]
                    let tint=color(list)
                    let busy=list.filter{$0.state=="working"}.count
                    Button {
                        let next=((list.firstIndex(where:{$0.id==current?.id}) ?? -1)+1)%list.count
                        selected=list[next].id
                    } label:{
                        VStack(spacing:3){
                            Text(shortProject(e.project)).font(.system(size:11,weight:.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                            Text((busy>0 ? "×\(busy) · ":"")+(e.state=="stale" ? L("待同步","Sync pending"):e.age(m.offline ? m.stamp ?? Date():Date()))).foregroundStyle(tint == workingGold ? ice:tint).monospacedDigit().font(.system(size:10)).lineLimit(1)
                        }.padding(.horizontal,2).frame(width:min(111,(width-20)/CGFloat(groups.count)-4),height:42)
                            .background(card(tint,light:list.contains{$0.state=="working"} || list.contains{$0.id==current?.id}))
                    }.buttonStyle(.plain).help(list.map(\.name).joined(separator:"\n")).position(x:center(i,groups.count,width),y:213)
                }
                if let e=current {
                    VStack(alignment:.leading,spacing:2){
                        let hint=e.groupHint.isEmpty ? L("派工待同步","Assignment pending") : L("分组 · ","Group · ")+e.groupHint
                        Text((e.owner.isEmpty ? hint:e.owner)+"  ·  "+e.project+"  ·  "+e.age(m.offline ? m.stamp ?? Date():Date())).font(.system(size:10)).foregroundStyle(color([e])).lineLimit(1)
                        Text(e.name).font(.system(size:11,weight:.medium)).lineLimit(1)
                    }.frame(width:width-20,alignment:.leading).position(x:width/2,y:250).help(e.name)
                }
            }.frame(width:width,height:mapH)
        }.frame(height:mapH)
    }
}
