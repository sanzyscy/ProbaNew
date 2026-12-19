/* Lampa Inspector 0.1.0 | Lastimpact_ua | read-only, local diagnostics. */
(function inspector(root, testMode){
    'use strict';
    var VERSION='0.1.0', ID='lastimpact-lampa-inspector-menu', MAX=500;
    function safe(fn,fallback){try{var v=fn();return typeof v==='undefined'?fallback:v;}catch(e){return fallback;}}
    function own(obj,k){return !!obj&&Object.prototype.hasOwnProperty.call(obj,k);}
    function read(obj,k){return safe(function(){return obj[k];},null);}
    function list(v){if(typeof v==='string'){if(v.length>1000000)return null;v=safe(function(){return JSON.parse(v);},null);}if(Array.isArray(v))return v;if(v&&typeof v==='object'){var keys=['plugins','extensions','items','list'];for(var i=0;i<keys.length;i++)if(Array.isArray(read(v,keys[i])))return v[keys[i]];if(typeof v.url==='string')return [v];}return null;}
    function status(v){if(v===true||v===1||v==='1'||v==='true')return 'enabled';if(v===false||v===0||v==='0'||v==='false')return 'disabled';return 'unknown';}
    function urlInfo(value){
        if(typeof value!=='string'||!value||value.length>8192)return null;
        var cut=value.trim().split(/[?#]/)[0], redacted=cut!==value.trim(), m=cut.match(/^(https?:)?\/\/([^/]+)(\/.*)?$/i);
        if(!m){if(/^\.?\.?\/[a-z0-9_./-]+\.js$/i.test(cut))return {key:cut,shown:cut.slice(0,200),redacted:redacted};return null;}
        var host=m[2].toLowerCase(), path=m[3]||'/';
        if(!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host))return null;
        var scheme=(m[1]||'https:').toLowerCase(), key=host+path, base=path.split('/').pop()||'';
        var exact=(host==='raw.githubusercontent.com'&&/^\/sanzyscy\/(?:ProbaNew|Proba-dist_new|Livetv)\/(?:refs\/heads\/)?(?:main|master|[a-f0-9]{40})\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.js$/i.test(path));
        var publicGithub=(host==='raw.githubusercontent.com'&&/^\/[a-z0-9_.-]{1,39}\/[a-z0-9_.-]{1,100}\/(?:refs\/heads\/)?(?:main|master|[a-f0-9]{40})\/[a-z0-9_./-]{1,180}\.js$/i.test(path)&&!/token|secret|password|apikey|auth|credential/i.test(path));
        var shown=scheme+'//'+host;
        if(exact||publicGithub)shown+=path;
        else if(/^[a-z0-9_.-]{1,90}\.js$/i.test(base)&&!/(?:token|secret|password|apikey|credential|[a-f0-9]{24,})/i.test(base)){shown+='/…/'+base;redacted=true;}
        else {shown+='/…';redacted=true;}
        return {key:key,shown:shown,redacted:redacted,live:/livetv|live-tv|tvope|alieztv/i.test(path),diag:/livetv[^/]*(?:diag|diagnostic)|(?:diag|diagnostic)[^/]*livetv/i.test(path)};
    }
    function collect(){
        var L=read(root,'Lampa'), P=read(L,'Plugins'), S=read(L,'Storage'), d=read(root,'document');
        var rows=Object.create(null), order=[], sources={}, notes=[], inline=[], markerNames=['LiveTv','LiveTvCore','LiveTvTransport','LiveTvEngine','LiveTvTvopeHotfix','LiveTvIptvDiag','LiveTvIptvDiag1','LiveTvIptvDiag2','LiveTvIptvDiag3'], globals=[], menus={};
        function add(v,src,st){
            var u=urlInfo(v);if(!u)return false;
            if(!own(rows,u.key)){if(order.length>=MAX){sources[src].truncated=true;return false;}rows[u.key]={url:u.shown,redacted:!!u.redacted,livetv:!!u.live,diagnostic:!!u.diag,evidence:[]};order.push(u.key);}
            var r=rows[u.key],found=false;for(var i=0;i<r.evidence.length;i++)if(r.evidence[i].source===src&&r.evidence[i].status===st){found=true;break;}
            if(!found)r.evidence.push({source:src,status:st});if(u.redacted)r.redacted=true;return true;
        }
        function scan(src,value){
            var a=list(value);sources[src]={available:!!a,count:a?a.length:0,accepted:0,truncated:!!a&&a.length>MAX};
            if(!a)return;for(var i=0;i<Math.min(a.length,MAX);i++){var x=a[i],u=typeof x==='string'?x:read(x,'url')||read(x,'src')||read(x,'link'),st=typeof x==='string'?'unknown':status(own(x,'status')?x.status:own(x,'enabled')?x.enabled:read(x,'active'));if(add(u,src,st))sources[src].accepted++;}
        }
        ['plugins','account_plugins','extensions','plugins_list','extensions_list','plugin_list','extension_list'].forEach(function(k){
            if(k==='plugins'||k==='account_plugins'||safe(function(){return root.localStorage.getItem(k)!==null;},false)){
                scan('storage:'+k,safe(function(){return S&&typeof S.get==='function'?S.get(k,[]):null;},null));
                scan('localStorage:'+k,safe(function(){return root.localStorage.getItem(k);},null));
            }
        });
        ['get','loaded','awaits','errors'].forEach(function(k){scan('Lampa.Plugins.'+k,safe(function(){return P&&typeof P[k]==='function'?P[k]():null;},null));});
        var scripts=safe(function(){return d.scripts||d.querySelectorAll('script');},null);
        sources['DOM.script']={available:!!scripts,count:scripts?scripts.length:0,accepted:0,truncated:!!scripts&&scripts.length>MAX};
        if(scripts)for(var si=0;si<Math.min(scripts.length,MAX);si++){
            var el=scripts[si],src=safe(function(){return el.getAttribute('src');},null);
            if(src){if(add(src,'DOM.script','present'))sources['DOM.script'].accepted++;}
            else{
                var body=safe(function(){return String(el.textContent||el.text||'');},''), hits=[];
                if(body.length>3000000){notes.push('inline script '+si+' exceeds scan limit');body=body.slice(0,3000000);}
                if(/LastimpactLampaInspector/.test(body)&&/lastimpact-lampa-inspector-menu/.test(body))continue;
                markerNames.forEach(function(n){if(new RegExp('\\b'+n+'\\b').test(body))hits.push(n);});
                if(hits.length)inline.push({index:si,markers:hits,possibleCacheOrInjected:true});
            }
        }
        var perf=safe(function(){return root.performance.getEntriesByType('resource');},null);
        sources['performance.script']={available:!!perf,count:0,accepted:0,truncated:false};
        if(perf){for(var pi=0;pi<Math.min(perf.length,3000);pi++){var e=perf[pi],name=read(e,'name');if(read(e,'initiatorType')==='script'){sources['performance.script'].count++;if(add(name,'performance.script','observed'))sources['performance.script'].accepted++;}}if(perf.length>3000)sources['performance.script'].truncated=true;}
        var names=safe(function(){return Object.getOwnPropertyNames(root);},[]);
        names.forEach(function(n){if(/^LiveTv(?:IptvDiag\w*|Diag\w*|TvopeHotfix\w*)$/i.test(n)&&n.length<=60&&markerNames.indexOf(n)<0)markerNames.push(n);});
        markerNames.forEach(function(n){var obj=read(root,n);if(obj===null||typeof obj==='undefined')return;var v=read(obj,'version');globals.push({name:n,version:typeof v==='string'&&/^[0-9][a-z0-9._-]{0,49}$/i.test(v)?v:null,present:true});});
        ['.livetv-menu','.livetv-diag-menu','.livetv-diag1-menu','.livetv-diag2-menu','.livetv-diag3-menu'].forEach(function(c){menus[c]=safe(function(){return d.querySelectorAll(c).length;},null);});
        var entries=order.map(function(k){return rows[k];});
        entries.sort(function(a,b){return Number(b.livetv)-Number(a.livetv)||a.url.localeCompare(b.url);});
        var diagActive=globals.filter(function(g){return /diag/i.test(g.name);});
        if(diagActive.length>1)notes.push('Multiple diagnostic globals are present; their hooks may coexist.');
        if(diagActive.length&&entries.filter(function(r){return r.diagnostic&&r.evidence.some(function(e){return /^storage:plugins$|^localStorage:plugins$|^Lampa\.Plugins\.get$/.test(e.source);});}).length===0)notes.push('Diagnostic global present without a matching local registry URL; account cache, runtime list, injected/cached code or an indirect loader are possible.');
        notes.push('Registry entries are not proof of execution. Resource and DOM evidence are not proof of successful execution. Global presence is direct runtime evidence, but does not prove every hook is active.');
        notes.push('No requests made by inspector. Account data is cached only. Query strings/fragments are omitted; non-public-looking paths are abbreviated. Inline code and storage values are not exported.');
        return {inspector:VERSION,utc:new Date().toISOString(),sources:sources,activeLiveTVGlobals:globals,menuCounts:menus,inlineScriptMarkers:inline,liveTvCandidates:entries.filter(function(r){return r.livetv;}),otherScriptEntries:entries.filter(function(r){return !r.livetv;}),notes:notes};
    }
    function report(){return JSON.stringify(collect(),null,2);}
    function notify(s){safe(function(){root.Lampa.Noty.show(s);});}
    function exportReport(){
        var value=report(), done=false, L=root.Lampa;
        function success(){if(done)return;done=true;notify('Lampa Inspector: звіт скопійовано');}
        function download(){if(done)return;done=true;try{var d=root.document,a=d.createElement('a'),u=root.URL.createObjectURL(new root.Blob([value],{type:'application/json'}));a.href=u;a.download='Lampa_Inspector_0.1.0.json';d.body.appendChild(a);a.click();d.body.removeChild(a);root.setTimeout(function(){root.URL.revokeObjectURL(u);},30000);notify('Lampa Inspector: спроба зберегти JSON');}catch(e){notify('Lampa Inspector: не вдалося експортувати звіт');}}
        try{if(L&&L.Utils&&typeof L.Utils.copyTextToClipboard==='function'){L.Utils.copyTextToClipboard(value,success,download);return;}if(root.navigator&&root.navigator.clipboard&&root.navigator.clipboard.writeText){root.navigator.clipboard.writeText(value).then(success,download);return;}}catch(e){}download();
    }
    var observer=null,timer=null,tries=0;
    function installMenu(){
        var $=root.jQuery||root.$,d=root.document;if(!$||!d||!root.Lampa)return false;if(d.querySelector('.'+ID))return true;
        var target=$('.menu .menu__list').eq(0);if(!target.length)return false;
        var item=$('<li class="menu__item selector '+ID+'"><div class="menu__ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 6 6M7 10h6M10 7v6"/></svg></div><div class="menu__text">Lampa Inspector 0.1.0</div></li>');
        item.on('hover:enter',exportReport);target.append(item);return true;
    }
    function start(){if(!safe(installMenu,false))return false;if(!observer&&root.MutationObserver&&root.document.documentElement){observer=new root.MutationObserver(function(){if(!root.document.querySelector('.'+ID))safe(installMenu,false);});observer.observe(root.document.documentElement,{childList:true,subtree:true});}return true;}
    if(testMode)return {collect:collect,report:report,urlInfo:urlInfo,installMenu:installMenu,exportReport:exportReport};
    if(root.LastimpactLampaInspector)return;
    root.LastimpactLampaInspector={version:VERSION,report:report,exportReport:exportReport};
    if(!safe(start,false))timer=root.setInterval(function(){tries++;if(safe(start,false)||tries>=180){root.clearInterval(timer);timer=null;}},500);
})(window,false);
