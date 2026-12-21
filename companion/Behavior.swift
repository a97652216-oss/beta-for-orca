import AppKit
let hostKey=Bundle.main.object(forInfoDictionaryKey:"BetaPluginKey") as? String=="local.regia-beta" ? "local.regia-beta" : "a97652216-oss.regia-beta"
let pluginStorage=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/orca/plugins-data").appendingPathComponent(hostKey).appendingPathComponent("storage.json")
enum Style:String,CaseIterable {
    case timed,leave,hold,stay
    var title:String {
        switch self {
        case .timed: return L("限时显示","Timed")
        case .leave: return L("移开收起","Close on exit")
        case .hold: return L("仅长按显示","Hold only")
        case .stay: return L("点击常驻","Keep open")
        }
    }
}
struct Preferences {
    var style:Style
    var seconds:Int
    var hover:Bool
    var hidden:Bool
    var sync:Bool
    var edgeTuck:Bool
    var glassAlpha:Double
    init(_ d:UserDefaults = .standard) {
        style=Style(rawValue:d.string(forKey:"mode") ?? "") ?? .timed
        seconds=min(60,max(1,d.object(forKey:"seconds") as? Int ?? 1))
        hover=d.object(forKey:"hover") as? Bool ?? true
        sync=d.object(forKey:"syncSidebar") as? Bool ?? true
        edgeTuck=d.object(forKey:"edgeTuck") as? Bool ?? true
        glassAlpha=d.object(forKey:"glassAlpha") as? Double ?? 0.08
        hidden=d.bool(forKey:"hidden")
    }
    func save(_ d:UserDefaults = .standard) {
        d.set(style.rawValue,forKey:"mode");d.set(seconds,forKey:"seconds")
        d.set(hover,forKey:"hover");d.set(hidden,forKey:"hidden");d.set(sync,forKey:"syncSidebar")
        d.set(edgeTuck,forKey:"edgeTuck");d.set(glassAlpha,forKey:"glassAlpha")
    }
}
final class SidebarSignal {
    private let support=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")
    private var marker:URL{support.appendingPathComponent("Beta Orb/enabled")}
    private var location:URL{pluginStorage}
    private var modified:Date?
    private var stamp:Double=0
    private(set) var ack=""
    private(set) var tab = -1
    private var target:URL {marker.deletingLastPathComponent().appendingPathComponent("open.json")}
    func request(_ r:OpenRequest)throws {
        let bytes=try JSONEncoder().encode(r)
        try bytes.write(to:target,options:.atomic)
    }
    func clear(_ id:String) {
        guard let bytes=try? Data(contentsOf:target),let r=try? JSONDecoder().decode(OpenRequest.self,from:bytes),r.id==id else{return}
        try? FileManager.default.removeItem(at:target)
    }
    func enable(_ on:Bool){
        if on {
            try? FileManager.default.createDirectory(at:marker.deletingLastPathComponent(),withIntermediateDirectories:true)
            try? Data("active".utf8).write(to:marker,options:.atomic)
        } else {
            try? FileManager.default.removeItem(at:marker)
        }
    }
    static func valid(_ stamp:Double,_ now:Double)->Bool{stamp>0 && now>=stamp && now-stamp<3500}
    func active()->Bool {
        let file=location
        if let date=try? file.resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate,
           date != modified,let bytes=try? Data(contentsOf:file),let obj=(try? JSONSerialization.jsonObject(with:bytes)) as? Obj {
            modified=date
            let value=obj["beta.sidebar.v1"] as? Obj
            ack=value?.str("ack") ?? ""
            tab=(value?["tab"] as? NSNumber)?.intValue ?? -1
            stamp=value?["visible"] as? Bool==true ? value?.ms("at") ?? 0 : 0
        }
        return Self.valid(stamp,Date().timeIntervalSince1970*1000)
    }
}
@MainActor extension Controller {
    var suppressed:Bool {settings.sync && sidebar}
    var allowed:Bool {!suppressed && !settings.hidden}
    func setupBehavior(){
        signal.enable(settings.sync)
        reconcile(signal.active(),force:true)
        let watcher=Timer(timeInterval:0.30,repeats:true){[weak self] _ in
            MainActor.assumeIsolated {
                guard let c=self,c.settings.sync || c.opening != nil else{return}
                let showing=c.signal.active()
                if c.opening != nil { c.checkRequest(showing) }
                else { c.reconcile(showing) }
            }
        }
        RunLoop.main.add(watcher,forMode:.common)
        visibilityTimer=watcher
    }
    func reconcile(_ value:Bool,force:Bool=false){
        guard value != sidebar || force else{return}
        sidebar=value
        if !allowed {
            hit.down=nil;hit.dragged=false
            closePanel()
            if !isolated {orb.orderOut(nil)}
        } else if !isolated && !orb.isVisible {
            snap();orb.orderFrontRegardless()
            if Date().timeIntervalSince(model.stamp ?? .distantPast)>20 {reload(true)}
        }
        if !isolated {item.menu=menu()}
    }
    func after(_ delay:Double,_ f:@escaping @MainActor (Controller)->Void)->Timer {
        let timer=Timer(timeInterval:delay,repeats:false){[weak self] _ in
            MainActor.assumeIsolated {if let c=self { f(c) }}
        }
        RunLoop.main.add(timer,forMode:.common)
        return timer
    }
    func beginPress(){
        cancel();stopTimers()
        guard allowed else{return}
        holdTimer=after(0.35){c in
            guard c.allowed,c.hit.down != nil,!c.hit.dragged else{return}
            c.held=true
            c.present(false)
        }
    }
    func finishPress(_ moved:Bool){
        holdTimer?.invalidate();holdTimer=nil
        if moved {held=false;snap(true);return}
        if held {held=false;closePanel();return}
        if settings.style != .hold {toggle()}
    }
    func stopTimers(){
        holdTimer?.invalidate();holdTimer=nil
        deadline?.invalidate();deadline=nil
    }
    func arm(){
        deadline?.invalidate();deadline=nil
        guard visible,opening==nil,!model.pinned,!held,!model.compact,settings.style == .timed else{return}
        deadline=after(Double(settings.seconds)){c in
            guard !c.model.pinned,!c.held else{return}
            c.closePanel()
        }
    }
    func pin(){
        model.pinned.toggle()
        cancel();arm()
        if !isolated {
            sheet.isMovableByWindowBackground = model.pinned
            if model.pinned {
                orb.orderOut(nil)
                position()
            } else if allowed {
                orb.orderFrontRegardless()
            }
            item.menu=menu()
        }
        if !model.pinned {left()}
    }
    @objc func setMode(_ entry:NSMenuItem){
        guard let mode=Style(rawValue:entry.representedObject as? String ?? "") else{return}
        settings.style=mode;saveChanges()
    }
    @objc func seconds(_ entry:NSMenuItem){
        settings.seconds=entry.tag;settings.style = .timed;saveChanges()
    }
    @objc func adjust(_ sender:NSSlider){
        settings.seconds=sender.integerValue;settings.style = .timed
        sender.superview?.subviews.compactMap{$0 as? NSTextField}.first?.stringValue="\(settings.seconds) s"
        settings.save()
        DispatchQueue.main.async { [weak self] in self?.item.menu=self?.menu() }
        if visible {closePanel()}
    }
    @objc func togglePreview(){settings.hover.toggle();saveChanges()}
    @objc func toggleEdgeTuck(){
        settings.edgeTuck.toggle();settings.save()
        if allowed {
            if settings.edgeTuck { scheduleTuck(1.2) } else { untuck(true) }
        }
        item.menu=menu()
    }
    @objc func setGlass(_ entry:NSMenuItem){
        if let v=entry.representedObject as? Double {
            settings.glassAlpha=v;settings.save()
            model.glassAlpha=v
            item.menu=menu()
        }
    }
    @objc func toggleSync(){
        settings.sync.toggle();signal.enable(settings.sync || opening != nil)
        saveChanges()
    }
    func saveChanges(){
        settings.save()
        closePanel()
        reconcile(settings.sync && signal.active(),force:true)
    }
    func choices(_ m:NSMenu){
        let language=L("显示方式","Display")
        let modeMenu=NSMenu(title:language)
        for style in Style.allCases {
            let entry=modeMenu.addItem(withTitle:style.title,action:#selector(setMode(_:)),keyEquivalent:"")
            entry.target=self;entry.representedObject=style.rawValue
            entry.state=settings.style==style ? .on:.off
        }
        let choice=m.addItem(withTitle:language+" · "+settings.style.title,action:nil,keyEquivalent:"")
        choice.submenu=modeMenu
        let durations=NSMenu(title:L("显示时长","Duration"))
        for seconds in [1,3,5,10,15,30,60] {
            let entry=durations.addItem(withTitle:L("\(seconds) 秒","\(seconds) s"),action:#selector(self.seconds(_:)),keyEquivalent:"")
            entry.tag=seconds;entry.target=self;entry.state=seconds==settings.seconds ? .on:.off
        }
        durations.addItem(.separator())
        let custom=NSMenuItem()
        let view=NSView(frame:NSRect(x:0,y:0,width:206,height:38))
        let slider=NSSlider(value:Double(settings.seconds),minValue:1,maxValue:60,target:self,action:#selector(adjust(_:)))
        slider.frame=NSRect(x:12,y:7,width:141,height:24)
        slider.isContinuous=true
        slider.setAccessibilityLabel(L("自定义显示秒数","Custom seconds"))
        let label=NSTextField(labelWithString:"\(settings.seconds) s")
        label.frame=NSRect(x:158,y:8,width:44,height:21)
        view.addSubview(label);view.addSubview(slider);custom.view=view;durations.addItem(custom)
        let duration=m.addItem(withTitle:L("显示时长 · \(settings.seconds) 秒","Duration · \(settings.seconds) s"),action:nil,keyEquivalent:"")
        duration.submenu=durations
        let preview=m.addItem(withTitle:L("悬停预览","Hover preview"),action:#selector(togglePreview),keyEquivalent:"")
        preview.target=self;preview.state=settings.hover ? .on:.off
        let tuck=m.addItem(withTitle:L("贴边隐藏（留小角）","Edge tuck (peek corner)"),action:#selector(toggleEdgeTuck),keyEquivalent:"")
        tuck.target=self;tuck.state=settings.edgeTuck ? .on:.off
        let glassMenu=NSMenu(title:L("毛玻璃透明度","Glass opacity"))
        for (title,val) in [(L("极透（默认）","Clear"),0.08),(L("适中","Balanced"),0.28),(L("深色","Deep"),0.56)] {
            let entry=glassMenu.addItem(withTitle:title,action:#selector(setGlass(_:)),keyEquivalent:"")
            entry.target=self;entry.representedObject=val
            entry.state=abs(settings.glassAlpha-val)<0.05 ? .on:.off
        }
        let glassItem=m.addItem(withTitle:L("毛玻璃透明度","Glass opacity"),action:nil,keyEquivalent:"")
        glassItem.submenu=glassMenu
        let sync=m.addItem(withTitle:L("打开 Beta Hub 侧栏时隐藏","Hide when Beta Hub sidebar opens"),action:#selector(toggleSync),keyEquivalent:"")
        sync.target=self;sync.state=settings.sync ? .on:.off
    }
}
