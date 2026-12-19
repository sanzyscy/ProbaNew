/* LiveTV IPTV Diagnostics 0.15.2-diag.3 | Lastimpact_ua
 * Read-only observations of existing LiveTV calls. No new network requests,
 * no replacement resolver, no raw HTML, stream URLs, query strings or cookies
 * in the exported report. Remove the diagnostic extension and restart to undo.
 */
(function(root){
    'use strict';
    if(root.LiveTvIptvDiag3)return;
    var VERSION='0.15.2-diag.3', MAX=8, records=[], links=[], detail=null,
        state={core:false,transport:false,engine:false,menu:false},
        installedCore=null, installedTransport=null, installedEngine=null,
        seq=0, timer=null, ticks=0, menuObserver=null;

    function safely(fn){try{return fn();}catch(ignore){return undefined;}}
    function iso(){return new Date().toISOString();}
    function host(v,base){if(typeof v!=='string'||!v.trim())return null;return safely(function(){var u=new root.URL(v,base);return /^https?:$/.test(u.protocol)?u.hostname.toLowerCase():null;})||null;}
    function provider(v){v=String(v||'');return /^[a-z0-9_-]{1,40}$/i.test(v)?v:'unknown';}
    function status(v){var n=Number(v);return n>=100&&n<=599&&n%1===0?n:null;}
    function errorInfo(e){
        var code=String(e&&(e.code||e.message)||'');
        var allowed=/^(PROVIDER_UNSUPPORTED|PROVIDER_FORMAT_CHANGED|MANIFEST_INVALID|NETWORK|TIMEOUT|CANCELLED|BAD_URL|UNTRUSTED_URL|NATIVE_HEADERS_UNAVAILABLE|NATIVE_RESPONSE_TOO_LARGE|NATIVE_BINARY_UNAVAILABLE|HLS_PLAYBACK_FAILED|DASH_PLAYBACK_FAILED|DASH_ENGINE_UNAVAILABLE|DASH_HTTPS_REQUIRED|SITE_PLAYER_REQUIRED|NO_EVENTS|REDIRECT)$/;
        return {code:allowed.test(code)?code:'OTHER_ERROR',http:status(e&&(e.status||e.statusCode))};
    }
    function contentType(headers){
        if(!headers||typeof headers!=='object')return null;
        var v='';Object.keys(headers).some(function(k){if(k.toLowerCase()!=='content-type')return false;v=String(headers[k]);return true;});
        var m=v.match(/^\s*([a-z0-9.+-]+\/[a-z0-9.+-]+)/i);return m?m[1].toLowerCase():null;
    }
    // Approximate markup inventory, never executes or loads the document.
    // Static inventory only: attribute names from a fixed list and aggregate flags.
    function markupShape(s,iframeTags){
        var known=['src','data-src','srcdoc','id','name','class','style','sandbox','allow','allowfullscreen','loading','width','height','title','data-url','data-lazy-src','data-original','frameborder','referrerpolicy'],counts=Object.create(null),other=0,emptySrc=0,blankSrc=0;
        iframeTags.forEach(function(tag){
            var rest=tag.replace(/^<iframe\b/i,''),re=/\s+([^\s=<>"'\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,m;
            while((m=re.exec(rest))){
                var name=m[1].toLowerCase(),value=m[2]!==undefined?m[2]:m[3]!==undefined?m[3]:m[4]||'';
                if(known.indexOf(name)<0){other++;continue;}
                counts[name]=(counts[name]||0)+1;
                if(name==='src'){if(!value.trim())emptySrc++;else if(/^about:blank$/i.test(value.trim()))blankSrc++;}
            }
        });
        var scripts=s.match(/<script\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/script\s*>/gi)||[],external=0,inline=0,flags={mentionsIframe:false,srcAssignment:false,setAttributeSrc:false,createsIframe:false,documentWrite:false};
        scripts.forEach(function(script){
            var open=script.match(/^<script\b(?:"[^"]*"|'[^']*'|[^'">])*>/i);if(!open)return;
            if(/\ssrc\s*=/i.test(open[0]))external++;
            var body=script.slice(open[0].length).replace(/<\/script\s*>$/i,'');if(!body.trim())return;inline++;
            flags.mentionsIframe=flags.mentionsIframe||/\biframe\b/i.test(body);
            flags.srcAssignment=flags.srcAssignment||/(?:\.\s*src|\[\s*['"]src['"]\s*\])\s*=(?!=)/i.test(body);
            flags.setAttributeSrc=flags.setAttributeSrc||/\bsetAttribute\s*\(\s*['"]src['"]/i.test(body);
            flags.createsIframe=flags.createsIframe||/\bcreateElement\s*\(\s*['"]iframe['"]/i.test(body);
            flags.documentWrite=flags.documentWrite||/\bdocument\s*\.\s*write(?:ln)?\s*\(/i.test(body);
        });
        return {iframeAttributeCounts:counts,otherIframeAttributes:other,emptySrc:emptySrc,aboutBlankSrc:blankSrc,externalScriptTags:external,inlineScriptTags:inline,inlineScriptHints:flags};
    }
    function summarize(meta,requested){
        var body=typeof meta==='string'?meta:meta&&meta.body;
        var s=typeof body==='string'?body.slice(0,1000000):'';
        var base=meta&&meta.url||requested, iframeTags=s.match(/<iframe\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)||[];
        var frames=[], withSrc=0, withDataSrc=0;
        iframeTags.forEach(function(tag){
            ['src','data-src'].forEach(function(key){
                var m=tag.match(new RegExp('\\s'+key+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));
                if(!m)return;
                if(key==='src')withSrc++;else withDataSrc++;
                var h=host(m[1]||m[2]||m[3]||'',base);
                if(h&&frames.indexOf(h)<0&&frames.length<12)frames.push(h);
            });
        });
        var hls=/^\s*#EXTM3U(?:\s|$)/.test(s);
        return {
            requestHost:host(requested),responseHost:host(base),
            http:status(meta&&(meta.status||meta.statusCode)),
            contentType:contentType(meta&&meta.headers),
            bodyChars:typeof body==='string'?body.length:null,
            inspectedChars:s.length, iframeCount:iframeTags.length,
            iframeSrc:withSrc, iframeDataSrc:withDataSrc, frameHosts:frames,
            markupShape:markupShape(s,iframeTags),
            markers:{p2pPlayer:/\b__p2pPlayer\b/.test(s),plInit:/\bpl\s*\.\s*init\s*\(/.test(s),
                videoTag:/<video\b/i.test(s),scriptTags:(s.match(/<script\b/gi)||[]).length,
                m3u8Mention:/\.m3u8\b/i.test(s),hlsManifest:hls,
                hlsVariants:hls?(s.match(/^#EXT-X-STREAM-INF:/gm)||[]).length:null,
                challengeHint:/(?:cf-chl-|just a moment|verify you are human|captcha)/i.test(s)}
        };
    }
    function step(record,stage,options,invoke){
        var t=Date.now(), slot={stage:stage,requestHost:host(options&&options.url),state:'PENDING'};
        safely(function(){record.steps.push(slot);});
        var result;
        try{result=invoke();}catch(e){safely(function(){slot.state='ERROR';slot.error=errorInfo(e);slot.ms=Date.now()-t;});throw e;}
        return Promise.resolve(result).then(function(meta){
            safely(function(){slot.state='RESPONSE';slot.ms=Date.now()-t;slot.response=summarize(meta,options&&options.url);});
            return meta;
        },function(e){safely(function(){slot.state='ERROR';slot.error=errorInfo(e);slot.ms=Date.now()-t;});throw e;});
    }
    function trim(){
        if(records.length>MAX)records.splice(0,records.length-MAX);
        var now=Date.now();links=links.filter(function(l){return now-l.time<180000&&records.indexOf(l.record)>=0;});
    }
    function wrapCore(c){
        if(!c||typeof c.resolve!=='function')return false;
        if(installedCore===c)return true;
        var orig=c.resolve;
        c.resolve=function(request,source){
            // YouTube and AceStream are outside the IPTV diagnostic scope.
            if(!source||source.type==='youtube'||source.type==='acestream'||typeof request!=='function')return orig.apply(this,arguments);
            var record={id:++seq,utc:iso(),provider:provider(source.type),result:'PENDING',steps:[],playback:null};
            records.push(record);trim();
            var n=0, self=this, args=Array.prototype.slice.call(arguments), result;
            args[0]=function(options){
                var originalThis=this, originalArgs=arguments, index=++n;
                return step(record,index===1?'EXPORT':index===2?'PROVIDER':'RESOLVE_REQUEST_'+index,options,function(){return request.apply(originalThis,originalArgs);});
            };
            try{result=orig.apply(self,args);}catch(e){record.result='FAILED';record.error=errorInfo(e);throw e;}
            return Promise.resolve(result).then(function(stream){
                safely(function(){record.result='RESOLVED';record.kind=provider(stream&&stream.kind);record.mediaHost=host(stream&&stream.url);record.protected=!!(stream&&stream.protected);
                    if(stream&&stream.kind==='hls'&&typeof stream.url==='string')links.push({record:record,stream:stream,url:stream.url,time:Date.now(),manifestSeen:false});trim();});
                return stream;
            },function(e){safely(function(){record.result='FAILED';record.error=errorInfo(e);});throw e;});
        };
        if(typeof c.detail==='function'){
            var oldDetail=c.detail;
            c.detail=function(){
                var result=oldDetail.apply(this,arguments);
                safely(function(){var counts=Object.create(null);var sources=result&&result.sources||[];sources.forEach(function(s){var p=provider(s.type);counts[p]=(counts[p]||0)+1;});detail={utc:iso(),total:sources.length,providers:counts};});
                return result;
            };
        }
        installedCore=c;return true;
    }
    function wrapTransport(t){
        if(!t||typeof t.lampaTransport!=='function')return false;
        if(installedTransport===t)return true;
        var orig=t.lampaTransport;
        t.lampaTransport=function(){
            var obj=orig.apply(this,arguments);
            if(!obj||typeof obj.request!=='function')return obj;
            var old=obj.request;
            obj.request=function(options){
                trim();var link=null;
                for(var i=links.length-1;i>=0;i--){if(!links[i].manifestSeen&&options&&options.url===links[i].url){link=links[i];break;}}
                if(!link)return old.apply(this,arguments);
                link.manifestSeen=true;
                var self=this,args=arguments;
                return step(link.record,'MANIFEST',options,function(){return old.apply(self,args);}).then(function(meta){
                    safely(function(){var body=typeof meta==='string'?meta:meta&&meta.body;link.record.manifest=typeof body==='string'&&/^\s*#EXTM3U/.test(body)?'HLS_HEADER_PRESENT':'HLS_HEADER_MISSING';});return meta;
                },function(e){link.record.manifest='REQUEST_FAILED';throw e;});
            };
            return obj;
        };
        installedTransport=t;return true;
    }
    function wrapEngine(e){
        if(!e||typeof e.prepare!=='function')return false;
        if(installedEngine===e)return true;
        var orig=e.prepare;
        e.prepare=function(L,T,env,stream,mode,onError){
            trim();var link=null;
            for(var i=links.length-1;i>=0;i--){if(links[i].stream===stream){link=links[i];break;}}
            if(!link)return orig.apply(this,arguments);
            var record=link.record,args=Array.prototype.slice.call(arguments);
            record.playback={mode:provider(mode),state:'PREPARE_CALLED'};
            if(typeof onError==='function')args[5]=function(err){safely(function(){record.playback.state='ERROR_CALLBACK';record.playback.error=errorInfo(err);});return onError.apply(this,arguments);};
            try{var result=orig.apply(this,args);if(record.playback.state==='PREPARE_CALLED')record.playback.state='PREPARE_RETURNED';return result;}catch(err){safely(function(){record.playback.state='PREPARE_FAILED';record.playback.error=errorInfo(err);});throw err;}
        };
        installedEngine=e;return true;
    }
    function report(){
        var L=root.Lampa, hotfix=root.LiveTvTvopeHotfix;
        return JSON.stringify({diagnostic:VERSION,utc:iso(),liveTvVersion:safely(function(){var v=String(root.LiveTv&&root.LiveTv.version||'');return /^[0-9.]{1,30}$/.test(v)?v:'unknown';}),
            hotfix:safely(function(){var v=String(hotfix&&hotfix.version||'');return /^[a-z0-9.-]{1,50}$/i.test(v)?v:null;}),
            hotfixActive:!!safely(function(){return hotfix&&hotfix.isActive();}),
            hooks:state,platform:safely(function(){return L&&L.Platform&&L.Platform.is('android')?'android':'other';}),
            lastDetail:detail,attempts:records},null,2);
    }
    function notify(msg){safely(function(){root.Lampa.Noty.show(msg);});}
    function exportReport(){
        var value=report(), L=root.Lampa;
        function download(){try{var blob=new root.Blob([value],{type:'application/json'}),u=root.URL.createObjectURL(blob),a=root.document.createElement('a');a.href=u;a.download='LiveTV_IPTV_DIAG_0152_diag3.json';root.document.body.appendChild(a);a.click();a.remove();root.setTimeout(function(){root.URL.revokeObjectURL(u);},30000);notify('LiveTV DIAG: спроба зберегти файл');}catch(e){notify('LiveTV DIAG: експорт недоступний');}}
        function copyFailed(){download();}
        try{if(L.Utils&&typeof L.Utils.copyTextToClipboard==='function'){L.Utils.copyTextToClipboard(value,function(){notify('LiveTV DIAG: звіт скопійовано');},copyFailed);return;}
            if(root.navigator&&root.navigator.clipboard&&root.navigator.clipboard.writeText){root.navigator.clipboard.writeText(value).then(function(){notify('LiveTV DIAG: звіт скопійовано');},copyFailed);return;}
        }catch(ignore){}download();
    }
    function installMenu(){
        var $=root.jQuery||root.$, d=root.document;
        if(!$||!d||!root.Lampa)return false;
        if(d.querySelector('.livetv-diag3-menu'))return true;
        var target=$('.menu .menu__list').eq(0);if(!target.length)return false;
        var item=$('<li class="menu__item selector livetv-diag3-menu"><div class="menu__ico"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M5 3h14v18H5zM8 7v2h8V7zM8 11v2h8v-2zM8 15v2h5v-2z" fill-rule="evenodd"/></svg></div><div class="menu__text">LiveTV DIAG · звіт</div></li>');
        item.on('hover:enter',exportReport);target.append(item);return true;
    }
    function attach(){
        state.menu=!!safely(installMenu);
        // Wait for the actual core and the appended 0.15.0 hotfix, if present.
        if(!root.LiveTv||!root.LiveTvCore)return false;
        var hotfix=root.LiveTvTvopeHotfix;
        if(hotfix&&typeof hotfix.isActive==='function'&&!hotfix.isActive())return false;
        state.core=!!safely(function(){return wrapCore(root.LiveTvCore);});
        state.transport=!!safely(function(){return wrapTransport(root.LiveTvTransport);});
        state.engine=!!safely(function(){return wrapEngine(root.LiveTvEngine);});
        return state.core&&state.transport&&state.engine&&state.menu;
    }
    root.LiveTvIptvDiag3={version:VERSION,report:report,exportReport:exportReport,clear:function(){records=[];links=[];detail=null;},status:function(){return JSON.parse(JSON.stringify(state));}};
    function watchMenu(){if(menuObserver||!root.MutationObserver||!root.document||!root.document.documentElement)return;menuObserver=new root.MutationObserver(function(){if(!root.document.querySelector('.livetv-diag3-menu'))state.menu=!!safely(installMenu);});menuObserver.observe(root.document.documentElement,{childList:true,subtree:true});}
    if(attach())safely(watchMenu);
    else timer=root.setInterval(function(){ticks++;if(attach()||ticks>=180){root.clearInterval(timer);timer=null;safely(watchMenu);}},500);
})(window);
