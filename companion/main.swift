import AppKit
import SwiftUI

let app=NSApplication.shared
app.setActivationPolicy(.accessory)
@MainActor func render<V:View>(_ v:V,_ size:CGSize,_ url:URL)throws {
    let panel=NSPanel(contentRect:NSRect(origin:.zero,size:size),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
    panel.backgroundColor = .clear;panel.isOpaque=false
    let view=NSHostingView(rootView:v.frame(width:size.width,height:size.height))
    view.sizingOptions=[];view.frame=NSRect(origin:.zero,size:size)
    panel.contentView=view
    view.layoutSubtreeIfNeeded()
    RunLoop.current.run(until:Date().addingTimeInterval(0.10))
    view.displayIfNeeded()
    guard let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds) else {throw FeedError.unavailable}
    view.cacheDisplay(in:view.bounds,to:rep)
    guard let data=rep.representation(using:.png,properties:[:]) else {throw FeedError.unavailable}
    try data.write(to:url)
}
@MainActor func check(_ directory:URL)throws {
    precondition(shortProject("04-01 Aurora")=="Aurora" && shortProject("01-01 Atlas")=="Atlas" && shortProject("3D")=="3D")
    var cases=0
    for f in [NSRect(x:0,y:50,width:1512,height:885),NSRect(x:-1920,y:0,width:1920,height:1080),NSRect(x:30,y:0,width:800,height:460)] {
        for x in [f.minX-5,f.midX-100,f.midX+75,f.maxX-40] {
            for y in [f.minY-50,f.midY,f.maxY-20]{
                var ball=NSRect(x:x,y:y,width:62,height:62)
                ball.origin=dock(ball,in:f)
                for small in [true,false] {
                    let rect=sheetFrame(ball,f,compact:small)
                    precondition(f.contains(ball) && f.contains(rect) && !rect.intersects(ball))
                    cases+=1
                }
            }
        }
    }
    var q:Obj=["eventId":"event","text":"Ready?"]
    var row:Obj=["status":"needs_you","question":q,"uid":"id","title":"Approval"]
    precondition(entry(row,now:100) != nil)
    q["answered"]=true;row["question"]=q;precondition(entry(row,now:100)==nil)
    q["answered"]=false;row["question"]=q;row["snoozedUntil"]=101;precondition(entry(row,now:100)==nil)
    let w:Obj=["agents":[["state":"working","orcaSessionId":"id"],["state":"working","orcaSessionId":"id"],["state":"done","orcaSessionId":"id2"]]]
    let j=try jobs(["worktrees":[w]])
    precondition(j.count==1)
    let members=[Member(name:"Studio · QA",avatar:"",id:"demo")]
    let root:Obj=["worktreeId":"root","repo":"01 Studio"]
    let group=parentGroup(["parentWorktreeId":"root"],[root],members)
    precondition(group==members[0].name)
    precondition(parentGroup(["parentWorktreeId":"root"],[root],members+members).isEmpty)
    var job=j[0]
    precondition(projectLinks([job],people:members,trusted:true).isEmpty)
    job.groupHint=group
    precondition(job.owner.isEmpty && projectLinks([job],people:members,trusted:true)[group]==true)
    precondition(projectLinks([job],people:members,trusted:false)[group]==false)
    job.owner=group
    precondition(projectLinks([job],people:members,trusted:true)[group]==true)
    precondition(projectLinks([job],people:members,trusted:false)[group]==false)
    print("Project grouping, ambiguity, static links and verified activity OK")
    let model=Model()
    model.s=try readFeed(Snapshot(),includeItems:true,includeDone:true);model.stamp=Date()
    print("Geometry",cases,"pending/answered/snoozed/dedupe OK")
    print("Live",model.s.live.count,"waiting",model.s.waiting.count,"faults",model.s.issues.count,"review",model.s.inbox.count,"done",model.s.done.count,"partial",model.s.partial)
    print("Review IDs",model.s.inbox.map{$0.project.split(separator:" ").first ?? ""})
    let ball=Orb(model:model)
    try render(ball,CGSize(width:62,height:62),directory.appendingPathComponent("orb.png"))
    for n in 0..<5 {
        model.compact=n==0;model.tab=max(0,n-1)
        let size=NSSize(width:n==0 ? 319:369,height:n==0 ? 243:474)
        try render(Deck(m:model),size,directory.appendingPathComponent("view\(n).png"))
    }
    model.s.jobs=[
        Entry(id:"mixed-live",project:"Mixed",name:"Working",state:"working",stamp:Date().timeIntervalSince1970*1000),
        Entry(id:"mixed-wait",project:"Mixed",name:"Waiting",state:"waiting",stamp:Date().timeIntervalSince1970*1000),
        Entry(id:"zero",project:"Zero",name:"Waiting only",state:"waiting",stamp:Date().timeIntervalSince1970*1000)]
    model.tab=0;model.compact=false
    try render(Deck(m:model),CGSize(width:369,height:474),directory.appendingPathComponent("mixed-zero.png"))
    let c=Controller(),p=c.panel(NSSize(width:62,height:62))
    precondition(p.styleMask.contains(.nonactivatingPanel) && p.isFloatingPanel && !p.hidesOnDeactivate && p.level == .floating)
    c.isolated=true;c.settings.hidden=false;c.settings.sync=true;c.settings.hover=true;c.settings.style = .leave;c.orb=p;c.sheet=c.panel(NSSize(width:369,height:474));c.inside=true
    c.entered(p)
    RunLoop.current.run(until:Date().addingTimeInterval(0.45))
    precondition(c.visible && c.model.compact)
    c.toggle()
    precondition(c.visible && !c.model.compact)
    c.model.pinned=true;c.inside=false;c.left()
    precondition(c.visible && c.pending==nil)
    c.model.pinned=false;c.left()
    RunLoop.current.run(until:Date().addingTimeInterval(0.95))
    precondition(!c.visible)
    print("Floating NSPanel and real feed verified; isolated hover, expand, pin, leave OK")
    let zero=Date()
    func spin(_ seconds:Double){RunLoop.current.run(until:Date().addingTimeInterval(seconds))}
    c.settings.style = .timed;c.settings.seconds=3;c.toggle()
    spin(2.75);precondition(c.visible)
    spin(0.42);precondition(!c.visible)
    print("3s: open at 2.75, closed at",Date().timeIntervalSince(zero))
    c.settings.seconds=1;c.toggle()
    spin(0.80);precondition(c.visible)
    spin(0.40);precondition(!c.visible)
    print("1s: visible at 0.80, closed at 1.20; custom 3s behavior retained")
    c.hit.down = .zero;c.beginPress();spin(0.45)
    precondition(c.held && c.visible && c.deadline==nil)
    c.hit.down=nil;c.finishPress(false);precondition(!c.visible)
    c.settings.style = .hold
    c.beginPress();c.finishPress(false);precondition(!c.visible)
    c.hit.down = .zero;c.beginPress();c.closePanel();spin(0.43);precondition(!c.visible)
    c.hit.down=nil
    c.settings.style = .stay;c.toggle()
    precondition(c.visible && c.model.pinned)
    c.reconcile(true)
    precondition(!c.visible && !c.allowed && !c.model.pinned)
    c.toggle();precondition(!c.visible)
    c.reconcile(false);precondition(c.allowed && !c.visible)
    c.settings.hidden=true;c.reconcile(true);c.reconcile(false);precondition(!c.allowed)
    c.settings.hidden=false;c.settings.sync=false;c.reconcile(true);precondition(c.allowed)
    precondition(!SidebarSignal.valid(1000,4500) && SidebarSignal.valid(1000,4499) && !SidebarSignal.valid(1001,1000))
    let suite="cc.aiopc.beta.orb-test-"+UUID().uuidString
    let prefs=UserDefaults(suiteName:suite)!
    precondition(Preferences(prefs).seconds==1)
    for value in [1,3,17,60] {
        prefs.set(value,forKey:"seconds")
        precondition(Preferences(prefs).seconds==value)
    }
    print("Fresh default 1s; persisted 1/3/17/60 retained")
    c.settings.seconds=17;c.settings.save(prefs)
    let roundtrip=Preferences(prefs)
    precondition(roundtrip.seconds==17 && roundtrip.style == .stay && !roundtrip.sync)
    prefs.removePersistentDomain(forName:suite)
    let menu=c.menu()
    precondition(menu.items.compactMap{$0.submenu}.map{$0.items.count}==[4,9])
    for tab in 0...3 {
        let request=OpenRequest(tab)
        precondition(request.confirmed(true,ack:request.id,page:tab,front:true))
        precondition(!request.confirmed(false,ack:request.id,page:tab,front:true))
        precondition(!request.confirmed(true,ack:"old",page:tab,front:true))
        precondition(!request.confirmed(true,ack:request.id,page:(tab+1)%4,front:true))
        precondition(!request.confirmed(true,ack:request.id,page:tab,front:false))
    }
    print("4 destinations: foreground + visible + matching ID + matching tab required, 16 negative checks passed")
    print("hold, release, hold-only, drag cancel, stay, sidebar suppression, manual hide, expiry, menu and saved choices verified")
}
MainActor.assumeIsolated {
let controller=Controller()
if CommandLine.arguments.count==3 && CommandLine.arguments[1]=="--check" {
    do { try check(URL(fileURLWithPath:CommandLine.arguments[2])) }
    catch { print("check failed",error);exit(1) }
} else {
    if let id=Bundle.main.bundleIdentifier,NSRunningApplication.runningApplications(withBundleIdentifier:id).contains(where:{$0.processIdentifier != ProcessInfo.processInfo.processIdentifier}) {exit(0)}
    app.delegate=controller
    withExtendedLifetime(controller) {app.run()}
}
}
