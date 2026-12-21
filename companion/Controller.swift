import AppKit
import SwiftUI

func dock(_ rect:NSRect, in frame:NSRect)->NSPoint {
    let space=frame.insetBy(dx:5,dy:5)
    return NSPoint(x:rect.midX < frame.midX ? space.minX : space.maxX-rect.width,
                   y:min(max(space.minY,rect.minY),space.maxY-rect.height))
}
func sheetFrame(_ ball:NSRect,_ frame:NSRect,compact:Bool)->NSRect {
    let w=min(compact ? 280.0 : 308.0,frame.width-84),h=min(compact ? 196.0 : 352.0,frame.height-22)
    let x=ball.midX < frame.midX ? ball.maxX+7:ball.minX-7-w
    return NSRect(x:min(frame.maxX-w-5,max(x,frame.minX+5)),y:min(frame.maxY-h-10,max(frame.minY+10,ball.midY-h/2)),width:w,height:h)
}
final class Hit:NSView {
    weak var owner:Controller?
    var down:NSPoint?, start=NSPoint.zero, dragged=false
    override func acceptsFirstMouse(for event:NSEvent?)->Bool{true}
    override func mouseDown(with event:NSEvent) {
        down=NSEvent.mouseLocation; start=window!.frame.origin; dragged=false
        owner?.beginPress()
    }
    override func mouseDragged(with event:NSEvent){
        guard let pt=down else{return}
        let pos=NSEvent.mouseLocation,dx=pos.x-pt.x,dy=pos.y-pt.y
        guard dragged || hypot(dx,dy)>3 else{return}
        if !dragged {owner?.closePanel()}
        dragged=true
        window?.setFrameOrigin(NSPoint(x:start.x+dx,y:start.y+dy))
    }
    override func mouseUp(with event:NSEvent){
        guard down != nil else{return}
        down=nil
        owner?.finishPress(dragged)
        dragged=false
    }
    override func rightMouseDown(with event:NSEvent) {
        if let c=owner {NSMenu.popUpContextMenu(c.menu(),with:event,for:self)}
    }
    override func accessibilityPerformPress()->Bool{owner?.toggle();return true}
}
final class HoverPanel:NSPanel {
    weak var handler:Controller?
    override func sendEvent(_ event:NSEvent) {
        if self === handler?.sheet && [.leftMouseDown,.scrollWheel].contains(event.type) {handler?.arm()}
        super.sendEvent(event)
    }
    override func mouseEntered(with event:NSEvent) {handler?.entered(self)}
    override func mouseExited(with event:NSEvent) {handler?.left()}
}
@MainActor final class Controller:NSObject,NSApplicationDelegate {
    let model=Model()
    var orb:HoverPanel!,sheet:HoverPanel!,item:NSStatusItem!
    let hit=Hit()
    var pending:Timer?, poll:Timer?, holdTimer:Timer?, deadline:Timer?, visibilityTimer:Timer?, tuckTimer:Timer?
    var settings=Preferences()
    var tucked=false
    let signal=SidebarSignal()
    var opening:OpenRequest?,attempts=0,busyCommand=false
    var held=false, sidebar=false
    var tick=0,requestFull=false,archiveLoaded=false
    var isolated=false, simulated=false, inside=false
    var visible:Bool { isolated ? simulated:sheet.isVisible }
    var hover:Bool { isolated ? inside:orb.frame.contains(NSEvent.mouseLocation) }
    var lastItems=Date.distantPast
    func panel(_ size:NSSize)->HoverPanel {
        let p=HoverPanel(contentRect:NSRect(origin:.zero,size:size),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        p.isFloatingPanel=true;p.level = .floating;p.backgroundColor = .clear;p.isOpaque=false;p.hasShadow=false
        p.hidesOnDeactivate=false;p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
        p.isReleasedWhenClosed=false;p.handler=self;p.acceptsMouseMovedEvents=true
        return p
    }
    func track(_ p:HoverPanel) {
        p.contentView?.addTrackingArea(NSTrackingArea(rect:.zero,options:[.activeAlways,.mouseEnteredAndExited,.inVisibleRect],owner:p,userInfo:nil))
    }
    func applicationDidFinishLaunching(_ notification:Notification) {
        guard let first=NSScreen.main else {NSApp.terminate(nil);return}
        model.pin={ [weak self] in self?.pin() }
        model.close={ [weak self] in self?.closePanel() }
        model.goto={ [weak self] i in self?.select(i) }
        model.refresh={ [weak self] in self?.reload(true) }
        model.openBeta={ [weak self] in self?.openPlugin() }
        model.openBot={ [weak self] member in self?.openBot(member) }
        orb=panel(NSSize(width:62,height:62));orb.title="Beta Orb"
        sheet=panel(NSSize(width:308,height:352));sheet.title="Beta Hub"
        let parent=NSView(frame:orb.contentView!.bounds)
        let content=NSHostingView(rootView:Orb(model:model));content.frame=parent.bounds
        parent.addSubview(content);hit.frame=parent.bounds;hit.owner=self;parent.addSubview(hit)
        hit.setAccessibilityElement(true);hit.setAccessibilityRole(.button);hit.setAccessibilityLabel("Beta Hub")
        orb.contentView=parent
        let glass=NSVisualEffectView(frame:sheet.contentView!.bounds)
        glass.material = .popover
        glass.blendingMode = .behindWindow
        glass.state = .active
        glass.isEmphasized = false
        glass.wantsLayer = true
        glass.layer?.cornerRadius = 20
        glass.layer?.cornerCurve = .continuous
        glass.layer?.masksToBounds = true
        glass.layer?.borderWidth = 1
        glass.layer?.borderColor = NSColor(white:1.0,alpha:0.38).cgColor
        glass.autoresizingMask = [.width,.height]
        model.glassAlpha = settings.glassAlpha
        let body=NSHostingView(rootView:Deck(m:model));body.sizingOptions=[]
        body.frame=glass.bounds;body.autoresizingMask=[.width,.height]
        glass.addSubview(body)
        sheet.contentView=glass
        track(orb);track(sheet)
        let f=first.visibleFrame
        var pos=NSPoint(x:f.maxX-67,y:f.midY-31)
        if let stored=UserDefaults.standard.string(forKey:"dock"){
            let saved=NSPointFromString(stored)
            if NSScreen.screens.contains(where:{$0.visibleFrame.contains(NSPoint(x:saved.x+31,y:saved.y+31))}) {pos=saved}
        }
        orb.setFrameOrigin(pos);snap()
        item=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        item.button?.title="β";item.button?.font=NSFont.systemFont(ofSize:16,weight:.semibold)
        setupBehavior()
        NotificationCenter.default.addObserver(self,selector:#selector(screenChange),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(sheetMoved),name:NSWindow.didMoveNotification,object:sheet)
        if allowed && !model.busy {reload(true)}
        poll=Timer.scheduledTimer(withTimeInterval:12,repeats:true){[weak self] _ in
            DispatchQueue.main.async {
                guard let c=self,c.allowed else{return}
                c.tick+=1
                if c.sheet.isVisible || c.tick%2==0 { c.reload(false) }
            }
        }
    }
    @objc func screenChange(){
        snap()
        if sheet.isVisible {position()}
    }
    func snap(_ animated:Bool = false){
        let f=(orb.screen ?? NSScreen.main)?.visibleFrame
        guard let f else{return}
        tucked=false
        model.orbTucked=false
        let origin=dock(orb.frame,in:f)
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.22
                ctx.timingFunction = CAMediaTimingFunction(name:.easeOut)
                orb.animator().setFrameOrigin(origin)
            }
        } else {
            orb.setFrameOrigin(origin)
        }
        UserDefaults.standard.set(NSStringFromPoint(origin),forKey:"dock")
        if settings.edgeTuck && !visible && !hover { scheduleTuck(1.6) }
    }
    func scheduleTuck(_ delay:Double = 1.6){
        tuckTimer?.invalidate();tuckTimer=nil
        guard settings.edgeTuck,!isolated else{return}
        tuckTimer=Timer.scheduledTimer(withTimeInterval:delay,repeats:false){[weak self] _ in
            DispatchQueue.main.async {
                guard let c=self,c.settings.edgeTuck,!c.visible,!c.hover,c.hit.down==nil,!c.model.pinned else{return}
                c.applyTuck(true)
            }
        }
    }
    func untuck(_ animated:Bool = true){
        tuckTimer?.invalidate();tuckTimer=nil
        guard tucked else{return}
        tucked=false
        model.orbTucked=false
        let f=(orb.screen ?? NSScreen.main)?.visibleFrame
        guard let f else{return}
        let origin=dock(orb.frame,in:f)
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.20
                ctx.timingFunction = CAMediaTimingFunction(name:.easeOut)
                orb.animator().setFrameOrigin(origin)
            }
        } else {
            orb.setFrameOrigin(origin)
        }
    }
    func applyTuck(_ animated:Bool = true){
        let f=(orb.screen ?? NSScreen.main)?.visibleFrame
        guard let f else{return}
        let base=dock(orb.frame,in:f)
        let peek:CGFloat = 18
        let isLeft = orb.frame.midX < f.midX
        let tuckedX = isLeft ? (f.minX - orb.frame.width + peek) : (f.maxX - peek)
        tucked=true
        model.orbTucked=true
        let target=NSPoint(x:tuckedX,y:base.y)
        if animated {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.26
                ctx.timingFunction = CAMediaTimingFunction(name:.easeInEaseOut)
                orb.animator().setFrameOrigin(target)
            }
        } else {
            orb.setFrameOrigin(target)
        }
    }
    @objc func sheetMoved(){
        if model.pinned && sheet.isVisible {
            UserDefaults.standard.set(NSStringFromPoint(sheet.frame.origin),forKey:"pinnedOrigin")
        }
    }
    func position(){
        guard let screen=orb.screen ?? NSScreen.main else{return}
        var target=sheetFrame(orb.frame,screen.visibleFrame,compact:model.compact)
        if model.pinned && !model.compact,let stored=UserDefaults.standard.string(forKey:"pinnedOrigin"){
            let saved=NSPointFromString(stored)
            if NSScreen.screens.contains(where:{$0.visibleFrame.contains(NSPoint(x:saved.x+80,y:saved.y+80))}) {
                target.origin=saved
            }
        }
        sheet.setFrame(target,display:true)
    }
    func cancel(){pending?.invalidate();pending=nil}
    func entered(_ p:HoverPanel) {
        cancel()
        if p === orb {
            model.orbHovered = true
            untuck(true)
        }
        guard p === orb,allowed,settings.hover,settings.style != .hold,!held,!visible,hit.down==nil else{return}
        pending=Timer.scheduledTimer(withTimeInterval:0.32,repeats:false){[weak self] _ in
            DispatchQueue.main.async {
                guard let c=self,(c.isolated || c.orb.isVisible),c.hover,c.hit.down==nil,!c.visible else{return}
                c.present(true)
            }
        }
    }
    func left(){
        cancel()
        if !hover {
            model.orbHovered = false
            if settings.edgeTuck && !visible && !model.pinned { scheduleTuck(1.4) }
        }
        guard visible,opening==nil,!model.pinned,!held,hit.down==nil,model.compact || settings.style == .leave || settings.style == .stay else{return}
        pending=Timer.scheduledTimer(withTimeInterval:0.8,repeats:false){[weak self] _ in
            DispatchQueue.main.async {
                guard let c=self,!c.model.pinned,(c.isolated || !c.sheet.frame.contains(NSEvent.mouseLocation)),!c.hover else{return}
                c.closePanel()
            }
        }
    }
    func present(_ compact:Bool){
        cancel()
        guard allowed else{return}
        if !isolated && !orb.isVisible {orb.orderFrontRegardless()}
        model.pinned = !compact && !held && settings.style == .stay
        model.compact=compact;model.warning=""
        model.gesture=settings.style == .timed ? L("单击显示 \(settings.seconds) 秒 · 长按查看","Click \(settings.seconds)s · Hold to view"):L("单击展开 · 长按查看","Click or hold")
        if compact {model.tab=0}
        position();if isolated{simulated=true;arm();return};sheet.orderFrontRegardless();arm()
        if Date().timeIntervalSince(model.stamp ?? .distantPast)>6 {reload(true)}
        item.menu=menu()
    }
    @objc func toggle(){
        guard !suppressed else{return}
        if settings.hidden {settings.hidden=false;settings.save()}
        if visible && !model.compact {closePanel()} else {present(false)}
    }
    func closePanel(){
        cancel();stopTimers();held=false;model.pinned=false
        if isolated{simulated=false;return}
        sheet.isMovableByWindowBackground=false
        sheet.orderOut(nil)
        if allowed && !orb.isVisible {
            orb.orderFrontRegardless()
            untuck(false)
            if settings.edgeTuck { scheduleTuck(1.5) }
        }
        item.menu=menu()
    }
    func select(_ n:Int){
        model.tab=n
        if n==3 && !archiveLoaded || n==2 && Date().timeIntervalSince(lastItems)>10 {reload(true)}
    }
    func reload(_ force:Bool) {
        if model.busy {if force{requestFull=true};return}
        model.busy=true
        let prev=model.s,done=model.tab==3
        let all=force || Date().timeIntervalSince(lastItems)>40
        DispatchQueue.global(qos:.utility).async{
            let data=try? readFeed(prev,includeItems:all,includeDone:done)
            DispatchQueue.main.async {
                self.model.busy=false
                if let data {
                    self.model.s=data;self.model.stamp=Date()
                    if all {self.lastItems=Date(); self.archiveLoaded=done}
                }
                self.model.offline=data==nil
                self.item.button?.toolTip=self.model.hint
                self.hit.setAccessibilityLabel("Beta Hub · "+self.model.hint)
                if self.requestFull {self.requestFull=false;self.reload(true)}
            }
        }
    }
    @objc func hideOrb(){
        settings.hidden.toggle();settings.save();reconcile(sidebar,force:true)
    }
    @objc func update(){reload(true)}
    func applicationWillTerminate(_ notification:Notification){if let request=opening{signal.clear(request.id)};signal.enable(false)}
    @objc func exitApp(){NSApp.terminate(nil)}
    func menu()->NSMenu {
        let m=NSMenu()
        func add(_ t:String,_ a:Selector,_ key:String=""){
            let entry=m.addItem(withTitle:t,action:a,keyEquivalent:key);entry.target=self
        }
        if suppressed {
            m.addItem(withTitle:L("Beta Hub 侧栏已打开","Beta Hub sidebar is open"),action:nil,keyEquivalent:"")
        } else {
            add(sheet.isVisible && !model.compact ? L("收起面板","Close panel"):L("展开面板","Open panel"),#selector(toggle))
        }
        add(settings.hidden ? L("显示悬浮球","Show orb"):L("隐藏悬浮球","Hide orb"),#selector(hideOrb))
        m.addItem(.separator())
        choices(m)
        m.addItem(.separator())
        add(L("在 Orca 中打开 Beta Hub","Show Beta Hub in Orca"),#selector(openPlugin))
        add(L("刷新状态","Refresh"),#selector(update),"r")
        m.addItem(.separator())
        add(L("退出 Beta Hub 悬浮球","Quit Beta Orb"),#selector(exitApp),"q")
        return m
    }
}
