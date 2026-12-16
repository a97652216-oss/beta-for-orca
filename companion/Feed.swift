import Foundation

typealias Obj = [String:Any]
extension Dictionary where Key==String,Value==Any {
    func str(_ k:String)->String { (self[k] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines) }
    func ms(_ k:String)->Double { (self[k] as? NSNumber)?.doubleValue ?? 0 }
    func list(_ k:String)->[Obj]? { self[k] as? [Obj] }
}
func L(_ zh:String,_ en:String)->String {
    (Locale.preferredLanguages.first ?? "zh").hasPrefix("zh") ? zh : en
}
enum FeedError:Error { case unavailable }
let cli = "/Applications/Orca.app/Contents/Resources/bin/orca"
func call(_ args:[String]) throws -> Obj {
    let proc=Process(), out=Pipe()
    proc.executableURL=URL(fileURLWithPath:cli)
    proc.arguments=args+["--json"]
    proc.standardOutput=out; proc.standardError=FileHandle.nullDevice
    proc.standardInput=FileHandle.nullDevice
    proc.currentDirectoryURL=FileManager.default.homeDirectoryForCurrentUser
    try proc.run()
    let timeout=DispatchWorkItem { [weak proc] in if let p=proc,p.isRunning {p.terminate()} }
    DispatchQueue.global().asyncAfter(deadline:.now()+7,execute:timeout)
    let data=out.fileHandleForReading.readDataToEndOfFile()
    proc.waitUntilExit(); timeout.cancel()
    guard proc.terminationStatus==0, let json=try JSONSerialization.jsonObject(with:data) as? Obj,
          json["ok"] as? Bool==true,let value=json["result"] as? Obj else {throw FeedError.unavailable}
    return value
}
struct Entry:Identifiable {
    let id:String, project:String, name:String, state:String, stamp:Double
    var chat=false
    var repo="", space="", owner=""
    func age(_ now:Date)->String {
        let secs=Int(now.timeIntervalSince1970-stamp/1000)
        guard stamp>0,secs>=0 else {return "—"}
        if secs<60 {return L("\(secs) 秒","\(secs)s")}
        let m=secs/60
        if m>=1440{return L("\(m/1440) 天","\(m/1440)d")}
        return L("\(m) 分","\(m)m")
    }
    var problem:Bool {["error","blocked","failed"].contains(state)}
}
struct Member:Identifiable {
    let name:String,avatar:String,id:String
    var short:String{name.components(separatedBy:"·").first?.trimmingCharacters(in:.whitespaces) ?? name}
}
struct Snapshot {
    var jobs=[Entry](), inbox=[Entry](), done=[Entry]()
    var names=[String:String]()
    var people=[Member]()
    var lead=""
    var assignment=[String:Set<String>]()
    var partial=false
    var live:[Entry]{jobs.filter{$0.state=="working"}}
    var issues:[Entry]{jobs.filter{$0.problem}}
    var waiting:[Entry]{jobs.filter{!$0.problem && $0.state != "working"}}
}
func shortProject(_ text:String)->String {
    let trimmed=text.replacingOccurrences(of:"^\\s*[0-9]{1,3}(?:[-.][0-9]{1,3})+\\s+",with:"",options:.regularExpression)
    return trimmed.isEmpty ? text : trimmed
}
func jobs(_ raw:Obj,_ names:[String:String]=[:])throws->[Entry] {
    guard let spaces=raw.list("worktrees") else {throw FeedError.unavailable}
    var seen=Set<String>(), output=[Entry]()
    for w in spaces where w["isArchived"] as? Bool != true {
        for a in w.list("agents") ?? [] {
            let state=a.str("state")
            guard ["working","waiting","permission","blocked","error","failed"].contains(state) else {continue}
            let key=a.str("orcaSessionId").isEmpty ? w.str("worktreeId")+"|"+a.str("paneKey") : a.str("orcaSessionId")
            guard seen.insert(key).inserted else {continue}
            let chat=w.str("repo")=="Bots"
            let project=chat ? w.str("bot") : shortProject(w.str("repo").isEmpty ? w.str("displayName"):w.str("repo"))
            var title=[a.str("taskTitle"),a.str("conversationName"),w.str("displayName")].first{!$0.isEmpty} ?? a.str("agentType")
            if title==project && chat { title=L("会话","Chat")+" · "+a.str("agentType")+" · "+String(key.suffix(4)) }
            if w.str("repo")=="Bots",let label=names[key]{title=label}
            output.append(Entry(id:key,project:project,name:title,state:state,stamp:a.ms("stateStartedAt"),chat:chat,repo:w.str("repoId"),space:w.str("displayName"),owner:chat ? w.str("bot"):""))
        }
    }
    return output.sorted{a,b in
        let ca=a.chat, cb=b.chat
        return ca==cb ? a.stamp>b.stamp : !ca
    }
}
func answered(_ x:Obj)->Bool {
    ["answered","resolved","dismissed","cancelled","expired"].contains(x.str("status")) ||
    x["answered"] as? Bool==true || x["resolved"] as? Bool==true ||
    ["answeredAt","resolvedAt","dismissedAt"].contains{x.ms($0)>0}
}
func entry(_ i:Obj,now:Double)->Entry? {
    let status=i.str("status")
    if status=="needs_you" {
        guard i.ms("snoozedUntil")<=now,i.ms("closedAt")==0,let q=i["question"] as? Obj,
              !q.str("eventId").isEmpty,!answered(q),q.ms("expiresAt")==0 || q.ms("expiresAt")>now else{return nil}
        let asks=(q["ask"] as? Obj)?.list("questions") ?? []
        let decisions=asks.isEmpty ? q.list("decisions") ?? [] : asks
        if !decisions.isEmpty && decisions.allSatisfy(answered) {return nil}
        if decisions.isEmpty && !["?","？"].contains(String(q.str("text").suffix(1))) {return nil}
    } else if status != "done" || i.ms("closedAt")==0 {return nil}
    let owner=(i["owner"] as? Obj)?.str("name") ?? ""
    return Entry(id:i.str("uid"),project:"#\(Int(i.ms("number")))  "+owner,name:i.str("title"),state:status,stamp:i.ms(status=="done" ? "closedAt":"updatedAt"))
}
func readFeed(_ previous:Snapshot,includeItems:Bool,includeDone:Bool)throws->Snapshot {
    let r=try call(["worktree","ps","--limit","300"])
    var s=previous
    if includeItems {
        let roster=try call(["bot","list"])
        guard let bots=roster.list("bots") else { throw FeedError.unavailable }
        s.partial = !(roster.list("unreachable") ?? []).isEmpty
        var inbox=[Entry](), archive=[Entry]()
        let spaces=r.list("worktrees") ?? []
        s.names.removeAll();s.people=[];s.assignment=[:]
        for bot in bots {
            let name=bot.str("name")
            let home=spaces.first{$0.str("bot")==name && $0["botHome"] as? Bool==true}
            let avatar=home?.str("path") ?? ""
            let ok=avatar.hasPrefix(NSHomeDirectory()+"/.orca/bots/") && !avatar.contains("..")
            s.people.append(Member(name:name,avatar:ok ? avatar+"/avatar.png":"",id:bot.str("id")))
            if let work=try? call(["bot","work","list","--bot",bot.str("id")]) {
                for job in work.list("items") ?? [] where ["working","waiting","blocked","permission"].contains(job.str("state")) {
                    let workspace=job.str("workspace"), title=job.str("title")
                    if !workspace.isEmpty && !title.isEmpty {
                        s.assignment[workspace+"\n"+title,default:[]].insert(name)
                    }
                }
            }
            if spaces.contains(where:{$0.str("bot")==bot.str("name") && ($0.list("agents") ?? []).contains{["working","waiting","permission","blocked","error","failed"].contains($0.str("state"))}}), let rows=try? call(["bot","chats","--bot",bot.str("id")]).list("chats") {
                for row in rows where !row.str("title").isEmpty { s.names[row.str("id")]=row["home"] as? Bool==true ? L("主聊天","Home"):row.str("title") }
            }
            let base=["bot","item","list","--bot",bot.str("id"),"--status"]
            for status in (includeDone ? ["needs-you","done"] : ["needs-you"]) {
                guard let p=try? call(base+[status,"--limit",status=="done" ? "12":"100"]),
                      let rows=p.list("items"),p.str("botId")==bot.str("id") else {s.partial=true;continue}
                let results=rows.compactMap{entry($0,now:Date().timeIntervalSince1970*1000)}
                if status=="done"{archive+=results} else {
                    inbox+=results
                    if !p.str("nextCursor").isEmpty {s.partial=true}
                }
            }
        }
        if let data=try? Data(contentsOf:pluginStorage),let obj=(try? JSONSerialization.jsonObject(with:data)) as? Obj,let layout=obj["beta.layout.v1"] as? Obj {
            func identity(_ str:String)->String {
                guard let ids=try? JSONDecoder().decode([String].self,from:Data(str.utf8)),ids.count==2,ids[0].isEmpty else{return ""}
                return ids[1]
            }
            s.lead=identity(layout.str("lead"))
            let order=(layout["order"] as? [String] ?? []).map(identity)
            s.people.sort{(order.firstIndex(of:$0.id) ?? Int.max)<(order.firstIndex(of:$1.id) ?? Int.max)}
        } else {s.lead=""}
        s.inbox=inbox.sorted{$0.stamp>$1.stamp}
        if includeDone{s.done=Array(archive.sorted{$0.stamp>$1.stamp}.prefix(12))}
    }
    s.jobs=try jobs(r,s.names)
    for i in s.jobs.indices where !s.jobs[i].chat {
        let j=s.jobs[i]
        if let owners=s.assignment[j.space+"\n"+j.name],owners.count==1 {s.jobs[i].owner=owners.first!}
    }
    s.partial = s.partial || r["truncated"] as? Bool==true
    return s
}
