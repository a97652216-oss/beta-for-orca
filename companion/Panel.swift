import SwiftUI
import AppKit
let ice=Color(red:0.40,green:0.77,blue:1.0), amber=Color(red:1,green:0.76,blue:0.35)
let workingGold=Color(red:1,green:0.815,blue:0.443), decisionColor=Color(red:1,green:0.57,blue:0.35)
let faultColor=Color(red:1,green:0.40,blue:0.44), subtle=Color(red:0.69,green:0.76,blue:0.85)
let surface=Color(red:0.032,green:0.055,blue:0.091)
let labels=[L("总览","Overview"),L("在做","Work"),L("待批","Review"),L("已完","Done")]
struct VisualEffect:NSViewRepresentable {
    var material:NSVisualEffectView.Material = .hudWindow
    var blending:NSVisualEffectView.BlendingMode = .behindWindow
    func makeNSView(context:Context)->NSVisualEffectView {
        let v=NSVisualEffectView()
        v.material=material
        v.blendingMode=blending
        v.state = .active
        v.isEmphasized=true
        return v
    }
    func updateNSView(_ v:NSVisualEffectView,context:Context){
        v.material=material
        v.blendingMode=blending
        v.state = .active
    }
}
final class Model:ObservableObject {
    @Published var s=Snapshot()
    @Published var stamp:Date?=nil
    @Published var offline=false
    @Published var busy=false
    @Published var tab=0
    @Published var compact=true
    @Published var pinned=false
    @Published var orbHovered=false
    @Published var orbTucked=false
    @Published var warning=""
    @Published var gesture=L("点击展开","Click to open")
    var pin:()->Void = {}
    var close:()->Void = {}
    var goto:(Int)->Void={_ in}
    var refresh:()->Void={}
    var openBeta:()->Void={}
    var openBot:(Member)->Void={_ in}
    var accent:Color {offline ? subtle : (!s.issues.isEmpty ? faultColor : (!s.live.isEmpty ? ice : (!s.inbox.isEmpty ? amber : subtle)))}
    var hint:String {
        if offline{return L("Orca 未连接 · 上次数据","Offline · Last snapshot")}
        if stamp==nil{return L("读取中…","Connecting…")}
        if s.partial{return L("部分数据不可用","Partial data")}
        return L("\(s.live.count) 运行 · \(s.inbox.count) 待批","\(s.live.count) live · \(s.inbox.count) to review")
    }
}
struct Orb:View {
    @ObservedObject var model:Model
    @Environment(\.accessibilityReduceMotion) var reduce
    @State private var pulse=false
    var animated:Bool {!reduce && !model.offline && (!model.s.live.isEmpty || !model.s.issues.isEmpty)}
    var activeOpacity:Double {
        if model.orbHovered || !model.s.issues.isEmpty || model.pinned { return 0.98 }
        return model.orbTucked ? 0.34 : 0.62
    }
    var body:some View {
        let color=model.accent
        let rim=LinearGradient(colors:[.white.opacity(0.68),color.opacity(0.45),.white.opacity(0.18)],startPoint:.topLeading,endPoint:.bottomTrailing)
        ZStack {
            Circle()
                .fill(.clear)
                .background(VisualEffect(material:.hudWindow,blending:.behindWindow).clipShape(Circle()))
                .overlay(Circle().fill(Color.white.opacity(model.orbHovered ? 0.18 : 0.11)))
                .overlay(Circle().stroke(rim,lineWidth:1.15))
                .frame(width:44,height:44)
                .shadow(color:.black.opacity(0.28),radius:animated && pulse ? 6 : 3,y:1)
            Circle()
                .fill(RadialGradient(colors:[.white.opacity(model.orbHovered ? 0.92 : 0.78),color.opacity(0.22)],center:.center,startRadius:0,endRadius:12))
                .frame(width:24,height:24)
                .overlay(Circle().stroke(.white.opacity(0.45),lineWidth:0.8))
            Text(model.offline ? "–" : "β")
                .font(.system(size:14,weight:.bold,design:.rounded))
                .foregroundStyle(Color(red:0.06,green:0.10,blue:0.18))
            if !model.offline && !model.s.live.isEmpty {badge(model.s.live.count,ice).offset(x:-18,y:18)}
            if !model.offline && !model.s.inbox.isEmpty {badge(model.s.inbox.count,amber).offset(x:18,y:-18)}
            if !model.offline && !model.s.issues.isEmpty {Circle().fill(faultColor).frame(width:8,height:8).offset(x:-18,y:-18)}
        }.frame(width:62,height:62)
        .opacity(activeOpacity)
        .scaleEffect(model.orbHovered ? 1.06 : 1.0)
        .animation(reduce ? nil : .spring(response:0.26,dampingFraction:0.78),value:model.orbHovered)
        .onAppear{withAnimation(.easeInOut(duration:1.35).repeatForever(autoreverses:true)){pulse=true}}
        .accessibilityElement(children:.ignore).accessibilityLabel("Beta Hub · "+model.hint)
    }
    func badge(_ n:Int,_ color:Color)->some View {
        Text(n>99 ? "99+" : "\(n)").font(.system(size:10,weight:.bold,design:.rounded)).monospacedDigit()
            .foregroundStyle(surface).padding(.horizontal,4).frame(minWidth:17,minHeight:17)
            .background(Capsule().fill(color)).overlay(Capsule().stroke(surface,lineWidth:1))
    }
}
struct Deck:View {
    @ObservedObject var m:Model
    var projectCount:Int {m.s.projects.count}
    var entries:[Entry] {
        switch m.tab {
        case 0: return (m.s.issues + m.s.live + m.s.waiting).filter{!$0.chat}
        case 1:return m.s.live+m.s.issues+m.s.waiting
        case 2:return m.s.inbox
        default:return m.s.done
        }
    }
    var body: some View {
        VStack(spacing:10) {
            HStack(spacing:9) {
                Text("β").font(.system(size:18,weight:.semibold,design:.rounded)).frame(width:26,height:26)
                    .background(LinearGradient(colors:[ice,.blue],startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:8))
                Text("Beta Hub").font(.system(size:16,weight:.semibold))
                Spacer()
                if m.compact {
                    Text(m.gesture).foregroundStyle(subtle)
                } else {
                    action("arrow.clockwise",L("刷新","Refresh"),m.refresh)
                    action(m.pinned ? "pin.fill":"pin",m.pinned ? L("取消固定","Unpin"):L("固定","Pin")){m.pin()}
                    action("xmark",L("收起","Close"),m.close)
                }
            }.frame(height:28)
            if !m.compact {
                HStack(spacing:2) {
                    ForEach(0..<4,id:\.self){ i in
                        Button(action:{m.goto(i)}) {
                            Text(labels[i]).fontWeight(.medium).frame(maxWidth:.infinity).frame(height:25).clipShape(Capsule())
                                .foregroundStyle(m.tab==i ? .white:subtle)
                                .background(m.tab==i ? ice.opacity(0.21):.clear,in:Capsule())
                                .overlay(Capsule().stroke(m.tab==i ? ice.opacity(0.6):.clear))
                                .contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }.padding(3).background(.white.opacity(0.05),in:Capsule())
            }
            if m.offline || m.stamp==nil || m.s.partial {
                Text(m.hint).foregroundStyle(amber).frame(maxWidth:.infinity,alignment:.leading)
            }
            if m.stamp != nil {
                HStack(spacing:7) {
                    if m.tab==0 { indicator(ice,L("项目","Projects"),projectCount) } else { indicator(ice,L("运行","Live"),m.s.live.count) }
                    indicator(amber,L("待批","Review"),m.s.inbox.count)
                    indicator(faultColor,L("异常","Error"),m.s.issues.count)
                }.opacity(m.offline ? 0.55 : 1)
            }
            if m.tab==3 && !m.compact {Text(L("最近完成的 12 条事项","Last 12 completed items")).foregroundStyle(subtle).frame(maxWidth:.infinity,alignment:.leading)}
            if !m.compact && m.tab==0 && !m.s.people.isEmpty {
                TeamMap(m:m)
            } else if entries.isEmpty {
                Spacer(minLength:0)
                Text(m.busy ? L("正在读取…","Loading…") : m.offline ? L("请先启动 Orca","Open Orca to connect") : [L("暂无项目活动，会话见「在做」","No active projects · See Work for chats"),L("暂无运行中的进程","No active processes"),L("没有待确认事项","Nothing to review"),L("暂无完成记录","No history yet")][m.tab])
                    .foregroundStyle(subtle)
                Spacer(minLength:0)
            } else if m.compact {
                ForEach(Array(entries.prefix(2))){entry in row(entry)}
                Spacer(minLength:0)
            } else {
                ScrollView {
                    VStack(spacing:8) {ForEach(entries){entry in row(entry)}}.padding(.vertical,1)
                }.id(m.tab)
            }
            if !m.compact {
                HStack {
                    if !m.warning.isEmpty {Text(m.warning).foregroundStyle(amber)}
                    else if let when=m.stamp {Text(when,style:.time).foregroundStyle(subtle).monospacedDigit()}
                    Spacer()
                    Button(action:m.openBeta){Label(L("打开 Orca","Open Orca"),systemImage:"arrow.up.forward.square")}.buttonStyle(.plain).foregroundStyle(ice)
                }
            }
        }.font(.system(size:12)).padding(12).frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.top)
        .foregroundStyle(.white)
        .background(
            ZStack {
                VisualEffect(material:.hudWindow,blending:.behindWindow)
                RoundedRectangle(cornerRadius:20,style:.continuous).fill(surface.opacity(0.46))
            }.clipShape(RoundedRectangle(cornerRadius:20,style:.continuous))
        )
        .overlay(
            RoundedRectangle(cornerRadius:20,style:.continuous)
                .strokeBorder(LinearGradient(colors:[.white.opacity(0.36),ice.opacity(0.30),.white.opacity(0.12)],startPoint:.topLeading,endPoint:.bottomTrailing),lineWidth:1)
        )
        .padding(2).environment(\.colorScheme,.dark)
    }
    func indicator(_ color:Color,_ title:String,_ n:Int)->some View {
        HStack(spacing:4) {
            Circle().fill(color).frame(width:6,height:6)
            Text("\(n)").monospacedDigit().fontWeight(.semibold).foregroundStyle(color)
            Text(title).foregroundStyle(subtle)
        }.lineLimit(1).frame(maxWidth:.infinity).frame(height:24).background(color.opacity(0.08),in:Capsule())
    }
    func action(_ name:String,_ label:String,_ f:@escaping ()->Void)->some View {
        Button(action:f){Image(systemName:name).frame(width:23,height:23).contentShape(Rectangle())}.buttonStyle(.plain).help(label).accessibilityLabel(label)
    }
    func row(_ e:Entry)->some View {
        let color:Color=e.problem ? faultColor : (e.state=="working" ? workingGold:e.state=="done" ? subtle:decisionColor)
        let status=["stale":L("待同步","Sync pending"),"working":L("运行","Live"),"done":L("已完","Done"),"needs_you":L("待批","Review"),"permission":L("等授权","Permission"),"waiting":L("等待","Waiting")][e.state] ?? L("异常","Error")
        return VStack(alignment:.leading,spacing:4) {
            HStack(spacing:4){
                Text(e.project).foregroundStyle(e.state=="working" ? ice:color).lineLimit(1).truncationMode(.middle).fontWeight(.semibold)
                Spacer(minLength:3)
                Text(status+" · "+e.age(m.offline ? m.stamp ?? Date():Date())+(e.state=="done" ? L("前"," ago"):"")).monospacedDigit().font(.system(size:11)).foregroundStyle(subtle).fixedSize()
            }
            Text(e.name).font(.system(size:13,weight:.medium)).lineLimit(m.compact ? 1:3).fixedSize(horizontal:false,vertical:true)
        }.padding(.horizontal,10).padding(.vertical,8).frame(maxWidth:.infinity,alignment:.leading)
        .background(surface,in:RoundedRectangle(cornerRadius:9))
        .overlay(RoundedRectangle(cornerRadius:9).stroke(color.opacity(e.state=="working" ? 0.95:0.4),lineWidth:e.state=="working" ? 1.35:1))
        .help(e.project+" · "+e.name)
    }
}
