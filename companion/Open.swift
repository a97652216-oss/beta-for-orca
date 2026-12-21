import AppKit
struct OpenRequest:Codable {
    let id:String
    let tab:Int
    let at:Int64
    init(_ page:Int){
        id=UUID().uuidString.lowercased()
        tab=page
        at=Int64(Date().timeIntervalSince1970*1000)
    }
    func confirmed(_ visible:Bool,ack:String,page:Int,front:Bool)->Bool {
        visible && id==ack && tab==page && front
    }
}
@MainActor enum OrcaWindow {
    static let id="com.stablyai.orca"
    static var onTop:Bool {
        guard let app=NSWorkspace.shared.frontmostApplication,app.bundleIdentifier==id,!app.isHidden else{return false}
        let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] ?? []
        return windows.contains { w in
            guard (w["kCGWindowOwnerPID"] as? Int32)==app.processIdentifier,
                  w["kCGWindowLayer"] as? Int == 0,
                  (w["kCGWindowAlpha"] as? Double ?? 0)>0.1,
                  let rect=w["kCGWindowBounds"] as? [String:Any] else{return false}
            return (rect["Width"] as? Double ?? 0)>240 && (rect["Height"] as? Double ?? 0)>170
        }
    }
    // Only the explicit Open button may request foreground. Never run from a poll.
    static func raiseForClick() {
        guard !onTop,let target=NSRunningApplication.runningApplications(withBundleIdentifier:id).first else{return}
        if target.isHidden {target.unhide()}
        NSApp.yieldActivation(to:target)
        _=target.activate(from:.current,options:[.activateAllWindows])
    }
    static func reopenForClick(){
        guard !onTop else{return}
        let p=Process()
        p.executableURL=URL(fileURLWithPath:"/usr/bin/open")
        p.arguments=["-b",id]
        p.standardOutput=FileHandle.nullDevice;p.standardError=FileHandle.nullDevice
        try? p.run()
    }
}
@MainActor extension Controller {
    // Triggered only by a user click. The CLI changes the sidebar but never raises the app.
    @objc func openPlugin() {
        guard opening==nil else{return}
        let r=OpenRequest(model.tab)
        opening=r;attempts=0;busyCommand=false
        cancel();stopTimers()
        model.warning=L("正在打开…","Opening…")
        signal.enable(true)
        // Hand the window to Orca in the original click event, before asynchronous calls.
        OrcaWindow.raiseForClick()
        let config=NSWorkspace.OpenConfiguration()
        config.activates=true
        config.createsNewApplicationInstance=false
        NSWorkspace.shared.openApplication(at:URL(fileURLWithPath:"/Applications/Orca.app"),configuration:config){[weak self] app,error in
            DispatchQueue.main.async {
                guard let c=self,c.opening?.id==r.id else{return}
                guard error==nil,app?.bundleIdentifier=="com.stablyai.orca" else {
                    c.endRequest(r,L("无法打开 Orca","Cannot launch Orca"));return
                }
                c.sendRequest(r)
                DispatchQueue.main.asyncAfter(deadline:.now()+0.48){
                    guard c.opening?.id==r.id,!OrcaWindow.onTop else{return}
                    OrcaWindow.reopenForClick()
                }
            }
        }
    }
    func sendRequest(_ r:OpenRequest){
        guard opening?.id==r.id,!busyCommand else{return}
        busyCommand=true;attempts+=1
        do {try signal.request(r)} catch {endRequest(r,L("无法写入请求","Request failed"));return}
        DispatchQueue.global(qos:.userInitiated).async {
            let accepted=(try? call(["plugin","open",hostKey,"--panel","beta"])) != nil
            DispatchQueue.main.async {
                guard self.opening?.id==r.id else{return}
                self.busyCommand=false
                if !accepted && self.attempts<4 {
                    DispatchQueue.main.asyncAfter(deadline:.now()+1.0){self.sendRequest(r)}
                } else if !accepted {
                    self.endRequest(r,L("请检查插件和工作区","Check plugin & workspace"))
                }
            }
        }
    }
    func checkRequest(_ showing:Bool){
        guard let r=opening else{return}
        let front=OrcaWindow.onTop
        let age=Date().timeIntervalSince1970-Double(r.at)/1000
        if r.confirmed(showing,ack:signal.ack,page:signal.tab,front:front){
            endRequest(r,nil)
        } else if age>11 || age < -1 {
            endRequest(r,front ? L("未收到页面回执","No page confirmation"):L("Orca 未到前台","Orca is in background"))
        }
    }
    func endRequest(_ r:OpenRequest,_ failure:String?){
        guard opening?.id==r.id else{return}
        opening=nil;busyCommand=false
        signal.clear(r.id)
        if !settings.sync {signal.enable(false)}
        if let failure {
            if !visible && allowed {present(false)}
            model.warning=failure
            if visible {model.pinned=true}
            item.button?.toolTip=failure
        } else {
            closePanel()
            reconcile(true,force:true)
        }
    }

    // Precise V2 bot navigation: opens the bot's active chat or unique Home chat
    // via `orca bot chats open <chatId> --bot <botId> --focus`, never falling back to workspace open.
    func openBot(_ member:Member) {
        let botId=member.id.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !botId.isEmpty else {
            model.warning=L("无效的 Bot 标识","Invalid bot id")
            return
        }
        cancel();stopTimers()
        model.warning=L("正在打开 \(member.short)…","Opening \(member.short)…")
        OrcaWindow.raiseForClick()
        let config=NSWorkspace.OpenConfiguration()
        config.activates=true
        config.createsNewApplicationInstance=false
        let activeSessionIds=Set(model.s.jobs.filter{$0.chat && $0.owner==member.name && $0.state=="working"}.map(\.id))
        NSWorkspace.shared.openApplication(at:URL(fileURLWithPath:"/Applications/Orca.app"),configuration:config){[weak self] app,error in
            DispatchQueue.main.async {
                guard let c=self else{return}
                guard error==nil,app?.bundleIdentifier=="com.stablyai.orca" else {
                    c.model.warning=L("无法打开 Orca","Cannot launch Orca")
                    return
                }
                DispatchQueue.global(qos:.userInitiated).async {
                    let result:String? = {
                        guard let listed=try? call(["bot","chats","--bot",botId]),
                              let chats=listed.list("chats") else {
                            return L("无法读取 \(member.short) 的聊天列表","Cannot read chats for \(member.short)")
                        }
                        let openChats=chats.filter{($0["closed"] as? Bool) != true && !$0.str("id").isEmpty}
                        // Priority 1: active working chat session for this bot
                        let activeMatches=openChats.filter{activeSessionIds.contains($0.str("id"))}
                        let targetId:String?
                        if activeMatches.count==1 {
                            targetId=activeMatches[0].str("id")
                        } else {
                            // Priority 2: unique Home chat (matching V2 mainChatDi protocol)
                            let homes=openChats.filter{($0["home"] as? Bool)==true}
                            targetId=homes.count==1 ? homes[0].str("id") : nil
                        }
                        guard let chatId=targetId else {
                            return L("未找到 \(member.short) 唯一可打开的主聊天","No unique Home chat for \(member.short)")
                        }
                        guard let opened=try? call(["bot","chats","open",chatId,"--bot",botId,"--focus"]),
                              opened.str("chatId")==chatId,
                              opened["focused"] as? Bool==true else {
                            return L("未能切到 \(member.short) 的聊天","Could not focus \(member.short)'s chat")
                        }
                        return nil
                    }()
                    DispatchQueue.main.async {
                        if let failure=result {
                            c.model.warning=failure
                            if c.visible {c.model.pinned=true}
                            c.item.button?.toolTip=failure
                        } else {
                            c.model.warning=""
                            c.closePanel()
                            c.reconcile(true,force:true)
                        }
                    }
                }
            }
        }
    }
}