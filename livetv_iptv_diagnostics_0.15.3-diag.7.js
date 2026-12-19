/* LiveTV IPTV Diagnostics 0.15.3-diag.7 | Lastimpact_ua
 * Read-only observations of existing LiveTV calls. No new network requests,
 * no replacement resolver, no raw HTML, stream URLs, query strings or cookies
 * in the exported report. Native callbacks are observed on new LiveTV transport instances only.
 * Remove the diagnostic extension and restart to undo.
 */
(function(root){
    'use strict';
    if(root.LiveTvIptvDiag7)return;
    var VERSION='0.15.3-diag.7', MAX=32, droppedAttempts=0, records=[], links=[], detail=null,
        state={core:false,transport:false,engine:false,menu:false},
        installedCore=null, installedTransport=null, installedEngine=null,
        seq=0, timer=null, ticks=0, menuObserver=null, activeStep=null, snapshot=null,
        nativeObs={factoryCalls:0,instancesHooked:0,unavailable:0,scopedCalls:0,errorCallbacks:0};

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

    var history=[], schedule=Object.create(null), scheduleOrder=[], seqDetail=0;
    function olderPresent(){return !!(root.LiveTvIptvDiag||root.LiveTvIptvDiag1||root.LiveTvIptvDiag2||root.LiveTvIptvDiag3||root.LiveTvIptvDiag4||root.LiveTvIptvDiag5||root.LiveTvIptvDiag6);}
    function array(v){return Array.prototype.slice.call(v||[]);}
    function attr(n,k){return n&&n.getAttribute?n.getAttribute(k)||'':'';}
    function select(n,s){return n&&n.querySelector?n.querySelector(s):null;}
    function all(n,s){return n&&n.querySelectorAll?array(n.querySelectorAll(s)):[];}
    function safeType(v){return /^(alieztv|tvope|youtube|acestream|other)$/i.test(String(v||''))?String(v).toLowerCase():'unknown';}
    function inert(input){
        if(typeof input!=='string'||input.length>2000000)return null;
        var t=root.document.createElement('template');
        if(!t.content)return null;
        t.innerHTML=input;
        return t.content;
    }
    function countBy(a,k){var o=Object.create(null);a.forEach(function(v){var x=v[k];o[x]=(o[x]||0)+1;});return o;}
    function tokenTime(s){var m=String(s||'').match(/(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);return m?('0'+m[1]).slice(-2)+':'+m[2]:null;}
    function isoStamp(v){return typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=8640000000000000?new Date(v).toISOString():null;}
    function localStamp(v){if(!isoStamp(v))return null;var d=new Date(v);return {date:d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2),time:('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2),offsetMinutes:-d.getTimezoneOffset()};}
    function eventKey(c,base){return safely(function(){return c.eventId(String(base||''));})||'';}

    // Static classification only. Never follow or export an alternative URL.
    function linkShape(raw,base){
        var x=typeof raw==='string'?raw.trim():'', out={kind:'UNKNOWN',relation:'unknown',queryPresent:false,fragmentPresent:false};
        if(!x){out.kind='EMPTY';return out;}
        if(x.charAt(0)==='#'){out.kind='FRAGMENT_ONLY';return out;}
        if(/^javascript:/i.test(x)){out.kind='JAVASCRIPT_ACTION';return out;}
        if(/^(?:acestream|magnet):/i.test(x)){out.kind='EXTERNAL_APP';return out;}
        if(/^(?:data|blob|file|about|intent):/i.test(x)){out.kind='OTHER_SCHEME';return out;}
        var u=safely(function(){return new root.URL(x,base);}), b=safely(function(){return new root.URL(base);});
        if(!u){out.kind='INVALID_URL';return out;}
        if(!/^https?:$/.test(u.protocol)){out.kind='OTHER_SCHEME';return out;}
        if(u.username||u.password){out.kind='CREDENTIALS_PRESENT';return out;}
        out.relation=b&&b.origin===u.origin?'same_origin':'external_origin';
        out.queryPresent=!!u.search;out.fragmentPresent=!!u.hash;
        if(/\/webplayer2\.php$/i.test(u.pathname)){out.kind='SITE_PLAYER_LINK';out.corePrefix=x.indexOf('/webplayer2.php')===0;out.requiredFields=!!(u.searchParams.get('t')&&u.searchParams.get('c'));}
        else if(/\/eventinfo\//i.test(u.pathname))out.kind='EVENT_PAGE';
        else out.kind='OTHER_HTTP_LINK';
        return out;
    }
    function labelProvider(row){
        var raw=String((select(row,'.lnktyt')||{}).textContent||'').trim().toLowerCase();
        if(/^(?:aliez\s*tv|aliez)$/.test(raw))return 'alieztv';
        if(/^tv\s*ope$/.test(raw))return 'tvope';
        if(/^ace\s*stream$/.test(raw))return 'acestream';
        if(/^you\s*tube$/.test(raw))return 'youtube';
        return 'unknown';
    }
    function sourceShape(doc,base,p){
        var frames=all(doc,'iframe'), srcCount=0, entries=[];
        frames.slice(0,16).forEach(function(f,i){
            var present=f.hasAttribute?f.hasAttribute('src'):array(f.attributes).some(function(a){return a.name==='src';});
            var raw=attr(f,'src'), v=raw.trim(), item={index:i+1,srcPresent:present,empty:present&&!v,form:!v?'EMPTY':/^https?:\/\//i.test(v)?'ABSOLUTE_HTTP':/^\/\//.test(v)?'SCHEME_RELATIVE':/^[a-z][a-z0-9+.-]*:/i.test(v)?'OTHER_SCHEME':'RELATIVE_OR_INVALID',length:raw.length,leadingOrTrailingWhitespace:raw!==v,parse:'NOT_CHECKED',reason:'NO_SRC',host:null};
            if(present)srcCount++;
            if(present&&v){
                var u=safely(function(){return new root.URL(v,base);});
                if(!u){item.parse='INVALID';item.reason='INVALID_URL';}
                else if(!/^https?:$/.test(u.protocol)){item.parse='NON_HTTP';item.reason='UNSUPPORTED_SCHEME';}
                else if(u.username||u.password){item.parse='REJECTED';item.reason='CREDENTIALS_PRESENT';}
                else{
                    item.parse='HTTP_URL';
                    // Core.url is the existing pure URL validator. Do not invoke the resolver.
                    var checked=safely(function(){var c=root.LiveTvCore;return c&&typeof c.url==='function'?c.url(v,base):null;});
                    if(!checked){item.reason='CORE_URL_REJECTED_OR_UNAVAILABLE';}
                    else {
                        var h=String(u.hostname||'').toLowerCase();
                        item.host=/^[a-z0-9.-]{1,160}$/.test(h)&&h.indexOf('.')>=0&&!/^\d+(?:\.\d+)+$/.test(h)?h:null;
                        var core=root.LiveTvCore, hasRule=core&&typeof core.frameHostAllowed==='function', allowed=hasRule?safely(function(){return core.frameHostAllowed(p,v,base);}):null;
                        item.ruleSource=hasRule?'ACTIVE_CORE':'UNAVAILABLE';
                        item.reason=allowed===true?'MATCHES_CURRENT_CORE_HOST_RULE':allowed===false?'NOT_MATCHING_CURRENT_CORE_HOST_RULE':'NO_RULE_CHECKED';
                    }
                }
            }else if(present)item.reason='EMPTY_SRC';
            entries.push(item);
        });
        return {frameCount:frames.length,srcCountInInspectedFrames:srcCount,frames:entries,truncated:frames.length>16,networkPerformed:false};
    }
    function scheduleLabelShape(value,off,start){
        var s=String(value||'').slice(0,300), t=tokenTime(s), lower=s.toLowerCase(), before=t?s.slice(0,s.search(/(?:[01]?\d|2[0-3]):[0-5]\d/)):s;
        var relative=/сьогодні|сегодня|today|завтра|tomorrow|вчора|yesterday|heute|morgen|gestern|dzisiaj|jutro|wczoraj/i.test(lower);
        var numericDate=/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/.test(before);
        var namedDate=/(?:^|\s)\d{1,2}\s+(?:de\s+)?[^\s\d,()]+/i.test(before);
        var offsetOK=typeof off==='number'&&Number.isFinite(off)&&Math.abs(off)<=840;
        var reason=isoStamp(start)?'PARSED':!offsetOK?'OFFSET_MISSING_OR_INVALID':!t?'CLOCK_MISSING':!relative&&!numericDate&&!namedDate?'NO_EXPLICIT_DATE_TOKEN':numericDate?'NUMERIC_DATE_NOT_SUPPORTED_OR_INVALID':'DATE_TOKEN_NOT_PARSED';
        var candidates=[], re=/(?:^|[^\d])(\d{1,2})(?:-?(?:го|й|st|nd|rd|th))?\s+(?:de\s+)?([a-z\u00c0-\u024f\u0400-\u052f]{1,18})\.?/gi,m;
        while((m=re.exec(before))&&candidates.length<4)candidates.push({day:Number(m[1]),token:m[2].toLowerCase()});
        return {length:s.length,clock:t,relativeDateHint:relative,numericDateHint:numericDate,namedDateHint:namedDate,yearHint:/\b20\d{2}\b/.test(before),offsetValid:offsetOK,reason:reason,dateTokenCandidates:candidates,heuristic:true};
    }
    function countdown(v,now){
        if(!isoStamp(v))return {state:'UNKNOWN',remainingMinutes:null};
        var diff=v-now;
        if(diff<=0)return {state:'START_TIME_REACHED',remainingMinutes:0};
        return {state:diff<60000?'LESS_THAN_MINUTE':'UPCOMING',remainingMinutes:Math.ceil(diff/60000)};
    }
    // Intern equal response structures; URLs are not included in the key or output.
    function compactEvidence(){
        var shapes=[],shapeKeys=Object.create(null),detailShapes=[],detailKeys=Object.create(null);
        function intern(value,table,keys){
            var k=JSON.stringify(value);
            if(Object.prototype.hasOwnProperty.call(keys,k))return keys[k];
            var id=table.length+1;keys[k]=id;table.push({id:id,value:value});return id;
        }
        var attempts=records.map(function(r){
            var out=Object.assign({},r);
            out.steps=r.steps.map(function(s){
                var step=Object.assign({},s);
                if(s.response){
                    var rr=s.response, shape={};
                    ['iframeCount','iframeSrc','iframeDataSrc','frameHosts','markupShape','parsedMarkupShape','markers','frameSourceCheck'].forEach(function(k){if(Object.prototype.hasOwnProperty.call(rr,k))shape[k]=rr[k];});
                    var res=Object.assign({},rr);Object.keys(shape).forEach(function(k){delete res[k];});
                    res.shapeRef=intern(shape,shapes,shapeKeys);step.response=res;
                }
                return step;
            });
            return out;
        });
        var details=history.map(function(d){
            var content={total:d.total,providers:d.providers,coreError:d.coreError,inventory:d.inventory,timing:d.timing,inspection:d.inspection};
            return {id:d.id,utc:d.utc,detailRef:intern(content,detailShapes,detailKeys)};
        });
        return {attempts:attempts,responseShapes:shapes,details:details,detailShapes:detailShapes};
    }

    function rememberSchedule(items){
        if(!Array.isArray(items))return;
        items.slice(0,1000).forEach(function(e){
            if(!e||!/^\d{1,30}$/.test(String(e.id||'')))return;
            var k=String(e.id);if(!Object.prototype.hasOwnProperty.call(schedule,k))scheduleOrder.push(k);
            schedule[k]={labelTime:tokenTime(e.label),siteOffsetMinutes:typeof e.offset==='number'&&Math.abs(e.offset)<=840?e.offset:null,startUtc:isoStamp(e.start),startLocal:localStamp(e.start),parseEvidence:scheduleLabelShape(e.label,e.offset,e.start)};
        });
        while(scheduleOrder.length>1500)delete schedule[scheduleOrder.shift()];
    }
    function startInventory(doc,result,prior){
        var current=result&&result.start, json=[], hints=[], rawText=String(doc&&doc.textContent||'').slice(0,500000);
        all(doc,'script[type="application/ld+json"]').slice(0,30).forEach(function(s){
            var a=safely(function(){return JSON.parse(s.textContent);});if(!a)return;
            var arr=Array.isArray(a)?a:[a];
            arr.slice(0,50).forEach(function(v){if(!v||v['@type']!=='BroadcastEvent'||typeof v.startDate!=='string'||v.startDate.length>80)return;
                var x=v.startDate,m=x.match(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i), stamp=Date.parse(x);
                if(m&&json.length<12)json.push({clock:m[1]+':'+m[2],explicitOffset:m[3]||null,parsedUtc:isoStamp(stamp)});
            });
        });
        var pattern=/(?:початок|начало|start(?:s|ing)?|beginn|początek)\s*[^<>\n\r]{0,70}?([01]?\d|2[0-3]):([0-5]\d)(?!\d)|(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d)\s*(CET|CEST|EET|EEST|UTC|GMT)\b/gi, m;
        while((m=pattern.exec(rawText))&&hints.length<12){var h={clock:('0'+(m[1]||m[3])).slice(-2)+':'+(m[2]||m[4]),context:m[5]?'explicit_zone':'start_label',zone:m[5]?m[5].toUpperCase():null};if(!hints.some(function(x){return x.clock===h.clock&&x.context===h.context&&x.zone===h.zone;}))hints.push(h);}
        var off=rawText.match(/\bUTC\s*([+−-])\s*(\d{1,2})(?::(\d{2}))?/i), offset=off?(off[1]==='+'?1:-1)*(Number(off[2])*60+Number(off[3]||0)):null;
        var mode=safely(function(){return root.Lampa.Storage.get('livetv_time','system');});
        var delta=prior&&prior.startUtc&&isoStamp(current)?Math.round((current-Date.parse(prior.startUtc))/60000):null;
        return {mode:mode==='site'?'site':mode==='system'?'system':'unknown',deviceOffsetNowMinutes:-new Date().getTimezoneOffset(),deviceZone:safely(function(){return Intl.DateTimeFormat().resolvedOptions().timeZone;})||null,documentUtcOffsetMinutes:offset!==null&&Math.abs(offset)<=840?offset:null,schedule:prior||null,detailStartUtc:isoStamp(current),detailStartLocal:localStamp(current),detailMinusScheduleMinutes:delta,jsonLd:json,visibleClockHints:hints,visibleClockHintsAreHeuristic:true,startTimeHasExplicitZone:json.some(function(x){return !!x.explicitOffset&&x.parsedUtc===isoStamp(current);}),scheduleMissingAbsoluteStart:!!prior&&!prior.startUtc};
    }
    function rowInventory(doc,base,result){
        var block=select(doc,'#links_block'), output=result&&Array.isArray(result.sources)?result.sources:[], canon=all(block,'table.lnktbj'), candidates=canon.slice(), seen=Object.create(null), used=Object.create(null), accepted=Object.create(null);
        output.forEach(function(s){var k=[s.type,s.id,s.linkId||''].join('|');accepted[k]=(accepted[k]||0)+1;});
        all(block,'img[src*="/linkflag/"], a[href], .rate, .lnktyt').slice(0,1500).forEach(function(n){
            var href=attr(n,'href'), isAnchor=String(n.tagName||'').toLowerCase()==='a';
            if(isAnchor&&!/\/webplayer2\.php(?:[?#]|$)/i.test(href))return;
            if(!n.closest||n.closest('table.lnktbj'))return;
            var row=n.closest('tr')||n.closest('table');
            if(row&&row!==block&&candidates.indexOf(row)<0)candidates.push(row);
        });
        var rows=candidates.slice(0,160).map(function(row,i){
            var canonical=canon.indexOf(row)>=0, a=select(row,'a[href^="/webplayer2.php"]'), other=all(row,'a[href]'), reason='', type='unknown', key=null, flags={flag:!!select(row,'img[src*="/linkflag/"]'),rating:!!select(row,'.rate'),providerLabel:!!select(row,'.lnktyt'),coreAnchor:!!a,alternateAnchor:other.some(function(n){return n!==a;}),disabledMarkupHint:!!select(row,'[disabled], [aria-disabled="true"], .disabled')||/opacity\s*:\s*(?:0(?:\.\d+)?|\.\d+)/i.test(attr(row,'style'))};
            if(!canonical)reason='OUTSIDE_CORE_ROW_SELECTOR';
            else if(!a)reason='NO_CORE_ANCHOR';
            else{
                var parsed=safely(function(){return new root.URL(attr(a,'href'),base);});
                if(!parsed||!/^https?:$/.test(parsed.protocol)||parsed.username||parsed.password)reason='INVALID_LINK';
                else{
                    var t=parsed.searchParams.get('t')||'',id=parsed.searchParams.get('c')||'',lid=parsed.searchParams.get('lid')||'';
                    type=safeType(t);key=[t,id,lid].join('|');
                    if(!t||!id)reason='MISSING_REQUIRED_PARAMETERS';
                    else if(seen[key])reason='DUPLICATE_CORE_KEY';
                    else{seen[key]=true;if(accepted[key]&&(used[key]||0)<accepted[key]){used[key]=(used[key]||0)+1;reason='ACCEPTED';}
                        else reason='NOT_RETURNED_BY_CORE';}
                }
            }
            var alternate=reason==='ACCEPTED'?[]:other.filter(function(n){return n!==a;}).slice(0,12).map(function(n){return linkShape(attr(n,'href'),base);});
            return {index:i+1,canonical:canonical,provider:type==='unknown'?labelProvider(row):type,reason:reason,flags:flags,alternateLinks:alternate,alternateTruncated:reason!=='ACCEPTED'&&other.filter(function(n){return n!==a;}).length>12};
        });
        var matched=rows.filter(function(r){return r.reason==='ACCEPTED';}).length;
        return {linksBlockPresent:!!block,coreSelectorRows:canon.length,candidateRows:candidates.length,additionalHeuristicRows:candidates.length-canon.length,coreAccepted:output.length,matchedAccepted:matched,unmatchedCoreAccepted:Math.max(0,output.length-matched),classifiedSkipped:rows.length-matched,reasonCounts:countBy(rows,'reason'),rows:rows,truncated:candidates.length>160,heuristicAdditionalRows:true,availabilityNotVerified:true};
    }
    function recordDetail(c,input,base,result,err){
        var counts=Object.create(null),sources=result&&Array.isArray(result.sources)?result.sources:[];
        sources.forEach(function(s){var p=safeType(s.type);counts[p]=(counts[p]||0)+1;});
        var d={id:++seqDetail,utc:iso(),total:sources.length,providers:counts,coreError:err?errorInfo(err):null,inventory:null,timing:null,inspection:'UNAVAILABLE'};
        var doc=safely(function(){return inert(input);});
        if(doc){d.inventory=safely(function(){return rowInventory(doc,base,result);})||null;d.timing=safely(function(){return startInventory(doc,result,schedule[eventKey(c,base)]);})||null;d.inspection=d.inventory&&d.timing?'COMPLETE':'PARTIAL';}
        detail=d;history.push(d);if(history.length>8)history.shift();
    }
    function parsedMarkupShape(s){
        var doc=safely(function(){return inert(s);});
        if(!doc)return null;
        var known=['src','data-src','srcdoc','id','name','class','style','sandbox','allow','allowfullscreen','loading','width','height','title','data-url','data-lazy-src','data-original','frameborder','referrerpolicy'],counts=Object.create(null),other=0,empty=0,blank=0,frames=all(doc,'iframe');
        frames.slice(0,100).forEach(function(frame){array(frame.attributes).forEach(function(a){var n=String(a.name||'').toLowerCase();if(known.indexOf(n)>=0)counts[n]=(counts[n]||0)+1;else other++;if(n==='src'){if(!String(a.value||'').trim())empty++;else if(/^about:blank$/i.test(String(a.value||'').trim()))blank++;}});});
        return {parser:'inert_template',iframeCount:frames.length,iframeAttributeCounts:counts,otherIframeAttributes:other,emptySrc:empty,aboutBlankSrc:blank,externalScripts:all(doc,'script[src]').length,inlineScripts:all(doc,'script:not([src])').length,truncated:frames.length>100};
    }

    function summarize(meta,requested,stage,p){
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
            markupShape:markupShape(s,iframeTags), parsedMarkupShape:parsedMarkupShape(s),
            frameSourceCheck:stage==='EXPORT'?safely(function(){return sourceShape(inert(s),base,p);})||null:null,
            markers:{p2pPlayer:/\b__p2pPlayer\b/.test(s),plInit:/\bpl\s*\.\s*init\s*\(/.test(s),
                videoTag:/<video\b/i.test(s),scriptTags:(s.match(/<script\b/gi)||[]).length,
                m3u8Mention:/\.m3u8\b/i.test(s),hlsManifest:hls,
                hlsVariants:hls?(s.match(/^#EXT-X-STREAM-INF:/gm)||[]).length:null,
                challengeHint:/(?:cf-chl-|just a moment|verify you are human|captcha)/i.test(s)}
        };
    }
    function nativeErrorShape(args){
    var out={callbackArgs:Math.min(args.length,20),argTypes:[],http:null,statusZero:false,readyState:null,fields:[],hints:[]}, candidates=[];
    var fields=['status','statusCode','readyState','code','name','message','error','statusText','errorCode','description','type'];
    Array.prototype.slice.call(args,0,6).forEach(function(a){
        var type=a===null?'null':typeof a;
        out.argTypes.push(type);
        if(type==='string')candidates.push(a.slice(0,600));
        if(type==='number'){if(status(a)&&out.http===null)out.http=status(a);}
        if(a&&type==='object'){
            fields.forEach(function(k){
                var v=safely(function(){return a[k];});
                if(v===undefined||v===null)return;
                if(out.fields.indexOf(k)<0)out.fields.push(k);
                if(k==='status'||k==='statusCode'){
                    if(status(v)&&out.http===null)out.http=status(v);
                    if(v===0||v==='0')out.statusZero=true;
                }else if(k==='readyState'){
                    if(typeof v==='number'&&v>=0&&v<=4)out.readyState=v;
                }else if(typeof v==='string')candidates.push(v.slice(0,600));
                else if(k==='error'&&v&&typeof v==='object'){
                    ['code','name','message'].forEach(function(n){var x=safely(function(){return v[n];});if(typeof x==='string')candidates.push(x.slice(0,600));});
                }
            });
        }
    });
    var joined=candidates.join('\n');
    var patterns=[
        ['DNS_HINT',/ERR_NAME_NOT_RESOLVED|ERR_DNS_|UnknownHostException|EAI_AGAIN|ENOTFOUND|unable to resolve host|name or service not known/i],
        ['TLS_HINT',/SSLHandshakeException|SSLPeerUnverifiedException|CERTIFICATE_VERIFY_FAILED|ERR_CERT_|ERR_SSL_|SSLException|certificate (?:expired|verify|validation)|Trust anchor for certification path/i],
        ['CONNECTION_REFUSED_HINT',/ECONNREFUSED|ERR_CONNECTION_REFUSED|connection refused/i],
        ['CONNECTION_RESET_HINT',/ECONNRESET|ERR_CONNECTION_RESET|connection reset|unexpected end of stream/i],
        ['TIMEOUT_HINT',/ETIMEDOUT|ERR_TIMED_OUT|SocketTimeoutException|timed?\s*out|timeout/i],
        ['UNREACHABLE_HINT',/ENETUNREACH|EHOSTUNREACH|ERR_ADDRESS_UNREACHABLE|ERR_INTERNET_DISCONNECTED|network is unreachable|no route to host/i],
        ['CANCELLED_HINT',/ERR_ABORTED|\babort(?:ed)?\b|\bcancel(?:led|ed)?\b/i],
        ['CLEARTEXT_POLICY_HINT',/ERR_CLEARTEXT_NOT_PERMITTED|CLEARTEXT communication.*not permitted/i],
        ['CORS_HINT',/\bCORS\b|cross.origin request blocked/i],
        ['GENERIC_NETWORK_HINT',/NetworkError|network error|failed to fetch|ERR_FAILED|ERR_NETWORK_CHANGED|Load failed/i]
    ];
    patterns.forEach(function(pair){if(pair[1].test(joined))out.hints.push(pair[0]);});
    return out;
}
    function observeNativeInstance(instance){
    if(!instance||typeof instance.native!=='function')return false;
    var original=instance.native;
    var wrapped=function(){
        var slot=activeStep;
        if(!slot||slot.native||typeof arguments[0]!=='string'||typeof arguments[2]!=='function')return original.apply(this,arguments);
        var target=arguments[0];
        if(!slot.requestHost||host(target)!==slot.requestHost)return original.apply(this,arguments);
        var args=Array.prototype.slice.call(arguments), started=Date.now(), ok=args[1], err=args[2];
        var observation={state:'NATIVE_CALLED',callback:null,ms:null,error:null};
        slot.native=observation;nativeObs.scopedCalls++;
        if(typeof ok==='function')args[1]=function(){
            safely(function(){observation.state='NATIVE_SUCCESS_CALLBACK';observation.callback='SUCCESS';observation.ms=Date.now()-started;});
            return ok.apply(this,arguments);
        };
        args[2]=function(){
            var callbackArgs=arguments;
            safely(function(){nativeObs.errorCallbacks++;observation.state='NATIVE_ERROR_CALLBACK';observation.callback='ERROR';observation.ms=Date.now()-started;observation.error=nativeErrorShape(callbackArgs);});
            return err.apply(this,arguments);
        };
        try{return original.apply(this,args);}catch(e){
            safely(function(){observation.state='NATIVE_THROW';observation.ms=Date.now()-started;observation.error=nativeErrorShape([e]);});throw e;
        }
    };
    try{instance.native=wrapped;return instance.native===wrapped;}catch(ignore){return false;}
}
    function createObservedTransport(original,self,args){
    nativeObs.factoryCalls++;
    var L=args[0],d=L&&safely(function(){return Object.getOwnPropertyDescriptor(L,'Reguest');});
    if(!L||!d||typeof d.value!=='function'||(!d.configurable&&!d.writable)||typeof Reflect==='undefined'||typeof Reflect.construct!=='function'){
        nativeObs.unavailable++;return original.apply(self,args);
    }
    var Constructor=d.value;
    function Probe(){
        var instance=Reflect.construct(Constructor,Array.prototype.slice.call(arguments),Constructor);
        if(safely(function(){return observeNativeInstance(instance);}))nativeObs.instancesHooked++;
        else nativeObs.unavailable++;
        return instance;
    }
    Probe.prototype=Constructor.prototype;
    var replaced=false;
    try{Object.defineProperty(L,'Reguest',Object.assign({},d,{value:Probe}));replaced=L.Reguest===Probe;}catch(ignore){}
    if(!replaced){nativeObs.unavailable++;return original.apply(self,args);}
    try{return original.apply(self,args);}
    finally{if(L.Reguest===Probe)Object.defineProperty(L,'Reguest',d);}
}
    function step(record,stage,options,invoke){
        var t=Date.now(), slot={stage:stage,requestHost:host(options&&options.url),state:'PENDING'};
        safely(function(){record.steps.push(slot);});
        var result;
        var previous=activeStep;activeStep=slot;
        try{result=invoke();}catch(e){safely(function(){slot.state='ERROR';slot.error=errorInfo(e);slot.ms=Date.now()-t;});throw e;}finally{activeStep=previous;}
        return Promise.resolve(result).then(function(meta){
            safely(function(){slot.state='RESPONSE';slot.ms=Date.now()-t;slot.response=summarize(meta,options&&options.url,stage,record.provider);});
            return meta;
        },function(e){safely(function(){slot.state='ERROR';slot.error=errorInfo(e);slot.ms=Date.now()-t;});throw e;});
    }
    function trim(){
        if(records.length>MAX){droppedAttempts+=records.length-MAX;records.splice(0,records.length-MAX);}
        var now=Date.now();links=links.filter(function(l){return now-l.time<180000&&records.indexOf(l.record)>=0;});
    }
    function wrapCore(c){
        if(!c||typeof c.resolve!=='function')return false;
        if(installedCore===c)return true;
        var orig=c.resolve;
        c.resolve=function(request,source){
            // YouTube and AceStream are outside the IPTV diagnostic scope.
            if(!source||source.type==='youtube'||source.type==='acestream'||typeof request!=='function')return orig.apply(this,arguments);
            var record={id:++seq,utc:iso(),provider:safeType(source.type),detailId:detail?detail.id:null,result:'PENDING',resolver:'PENDING',steps:[],playback:null,playing:'NOT_OBSERVED'};
            records.push(record);trim();
            var n=0, self=this, args=Array.prototype.slice.call(arguments), result;
            args[0]=function(options){
                var originalThis=this, originalArgs=arguments, index=++n;
                return step(record,index===1?'EXPORT':index===2?'PROVIDER':'RESOLVE_REQUEST_'+index,options,function(){return request.apply(originalThis,originalArgs);});
            };
            try{result=orig.apply(self,args);}catch(e){record.result='FAILED';record.resolver='FAILED';record.error=errorInfo(e);throw e;}
            return Promise.resolve(result).then(function(stream){
                safely(function(){record.result='RESOLVED';record.resolver='RESOLVED';record.kind=stream&&stream.kind==='hls'?'hls':'unknown';record.mediaHost=host(stream&&stream.url);record.protected=!!(stream&&stream.protected);
                    if(stream&&stream.kind==='hls'&&typeof stream.url==='string')links.push({record:record,stream:stream,url:stream.url,time:Date.now(),manifestSeen:false});trim();});
                return stream;
            },function(e){safely(function(){record.result='FAILED';record.resolver='FAILED';record.error=errorInfo(e);});throw e;});
        };
        if(typeof c.events==='function'){
            var oldEvents=c.events;
            c.events=function(){var result=oldEvents.apply(this,arguments);safely(function(){rememberSchedule(result);});return result;};
        }
        if(typeof c.detail==='function'){
            var oldDetail=c.detail;
            c.detail=function(input,base){
                var result;
                try{result=oldDetail.apply(this,arguments);}catch(e){safely(function(){recordDetail(c,input,base,null,e);});throw e;}
                safely(function(){recordDetail(c,input,base,result,null);});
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
            var obj=root.LiveTv&&root.LiveTv.version==='0.15.3'?createObservedTransport(orig,this,arguments):orig.apply(this,arguments);
            if(!obj||typeof obj.request!=='function')return obj;
            var old=obj.request;
            obj.request=function(options){
                trim();var link=null;
                for(var i=links.length-1;i>=0;i--){if(!links[i].manifestSeen&&options&&options.url===links[i].url){link=links[i];break;}}
                if(!link)return old.apply(this,arguments);
                link.manifestSeen=true;
                var self=this,args=arguments;
                function failed(e){link.record.manifest='REQUEST_FAILED';link.record.result='FAILED';link.record.error=errorInfo(e);link.record.failedAt='MANIFEST';}
                var requestResult;
                try{requestResult=step(link.record,'MANIFEST',options,function(){return old.apply(self,args);});}catch(e){safely(function(){failed(e);});throw e;}
                return requestResult.then(function(meta){
                    safely(function(){
                        var body=typeof meta==='string'?meta:meta&&meta.body, valid=typeof body==='string'&&/^\s*#EXTM3U/.test(body);
                        link.record.manifest=valid?'HLS_HEADER_PRESENT':'HLS_HEADER_MISSING';
                        link.record.result=valid?'MANIFEST_HEADER_PRESENT':'FAILED';
                        if(!valid){link.record.error={code:'MANIFEST_INVALID',http:status(meta&&(meta.status||meta.statusCode))};link.record.failedAt='MANIFEST';}
                    });return meta;
                },function(e){safely(function(){failed(e);});throw e;});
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
            if(typeof onError==='function')args[5]=function(err){safely(function(){record.playback.state='ERROR_CALLBACK';record.playback.error=errorInfo(err);record.result='FAILED';record.error=errorInfo(err);record.failedAt='PLAYER';});return onError.apply(this,arguments);};
            try{var result=orig.apply(this,args);if(record.playback.state==='PREPARE_CALLED'){record.playback.state='PREPARE_RETURNED';record.result='PLAYER_PREPARED';}return result;}catch(err){safely(function(){record.playback.state='PREPARE_FAILED';record.playback.error=errorInfo(err);record.result='FAILED';record.error=errorInfo(err);record.failedAt='PLAYER_PREPARE';});throw err;}
        };
        installedEngine=e;return true;
    }
    function report(){
        var L=root.Lampa, hotfix=root.LiveTvTvopeHotfix, evidence=compactEvidence(), now=Date.now(), t=detail&&detail.timing, preview=countdown(t&&t.startTimeHasExplicitZone?Date.parse(t.detailStartUtc):null,now);
        return JSON.stringify({diagnostic:VERSION,utc:iso(),liveTvVersion:safely(function(){var v=String(root.LiveTv&&root.LiveTv.version||'');return /^[0-9.]{1,30}$/.test(v)?v:'unknown';}),
            hotfix:safely(function(){var v=String(hotfix&&hotfix.version||'');return /^[a-z0-9.-]{1,50}$/i.test(v)?v:null;}),
            hotfixActive:!!safely(function(){return hotfix&&hotfix.isActive();}),
            hooks:state,platform:safely(function(){return L&&L.Platform&&L.Platform.is('android')?'android':'other';}),
            conflict:{olderDiagnosticPresent:olderPresent(),observationsMayOverlap:olderPresent()&&state.core},schema:'compact-v2',nativeObservation:Object.assign({},nativeObs),attemptHistory:{limit:MAX,retained:records.length,dropped:droppedAttempts},lastDetailId:detail?detail.id:null,details:evidence.details,detailShapes:evidence.detailShapes,responseShapes:evidence.responseShapes,attempts:evidence.attempts,countdownPreview:preview,limitations:['Player preparation is not evidence of playing; native playback events are not observed.','Manifest header check is not full media validation.','Additional rows and visible clock hints are heuristic.','No raw HTML, URLs with paths or parameters, cookies or account identifiers exported.','Resolve shapeRef through responseShapes and detailRef through detailShapes.','Countdown preview uses explicit-offset JSON-LD and device clock; not a UI change or verification of actual match start.','Alternative link classification is static, not proof of access or availability. Calendar token candidates are limited excerpts of public schedule labels. Frame host rules are evaluated by the active core when available.','Native callback observations cover only newly constructed LiveTV transports and matching observed request stages; hints are classifications, not proof of a network cause. No raw native error messages are exported.']});
    }
    function fingerprint(value){
    var h=2166136261;
    for(var i=0;i<value.length;i++){h=Math.imul(h^value.charCodeAt(i),16777619);}
    return ('00000000'+(h>>>0).toString(16)).slice(-8);
}
    function snapshotOf(value){
    var pieces=[],pos=0,fullChecksum=fingerprint(value),fullId=fullChecksum+'-'+value.length;
    while(pos<value.length){
        var low=1,high=Math.min(3000,value.length-pos),best=1;
        while(low<=high){var mid=(low+high)>>1;if(JSON.stringify(value.slice(pos,pos+mid)).length<=3000){best=mid;low=mid+1;}else high=mid-1;}
        var end=pos+best;
        if(end<value.length&&end>pos+1&&/[\uD800-\uDBFF]/.test(value.charAt(end-1))&&/[\uDC00-\uDFFF]/.test(value.charAt(end)))end--;
        pieces.push(value.slice(pos,end));pos=end;
    }
    var parts=pieces.map(function(payload,i){
        return JSON.stringify({schema:'livetv-diag-part-v1',reportId:fullId,part:i+1,parts:pieces.length,reportChars:value.length,partChars:payload.length,checksumAlgorithm:'fnv1a-utf16',reportChecksum:fullChecksum,partChecksum:fingerprint(payload),payload:payload});
    });
    return {id:fullId,chars:value.length,checksum:fullChecksum,value:value,parts:parts};
}
    function shortSummary(snapshot){
    var data=JSON.parse(snapshot.value),details=data.details||[],shapes=data.detailShapes||[],last=details.filter(function(d){return d.id===data.lastDetailId;})[0],shape=last&&shapes.filter(function(s){return s.id===last.detailRef;})[0],d=shape&&shape.value,inv=d&&d.inventory,t=d&&d.timing;
    var attempts=data.attempts||[], summary={diagnostic:data.diagnostic,utc:data.utc,liveTvVersion:data.liveTvVersion,platform:data.platform,hooks:data.hooks,conflict:data.conflict,schema:'summary-v1',reportId:snapshot.id,fullChars:snapshot.chars,parts:snapshot.parts.length,fullChecksum:snapshot.checksum,checksumAlgorithm:'fnv1a-utf16',nativeObservation:data.nativeObservation,attemptHistory:data.attemptHistory,latestDetail:d?{total:d.total,providers:d.providers,inspection:d.inspection,coreError:d.coreError,inventory:inv?{candidateRows:inv.candidateRows,coreAccepted:inv.coreAccepted,matchedAccepted:inv.matchedAccepted,classifiedSkipped:inv.classifiedSkipped,reasonCounts:inv.reasonCounts,truncated:inv.truncated}:null,timing:t?{scheduleStartUtc:t.schedule&&t.schedule.startUtc,detailStartUtc:t.detailStartUtc,detailStartLocal:t.detailStartLocal,detailMinusScheduleMinutes:t.detailMinusScheduleMinutes,explicitZone:t.startTimeHasExplicitZone}:null}:null,countdownPreview:data.countdownPreview,attemptCounts:Object.create(null),latestAttempts:[],omittedAttempts:attempts.length,playingVerified:false};
    attempts.forEach(function(a){var key=a.provider+':'+a.result;summary.attemptCounts[key]=(summary.attemptCounts[key]||0)+1;});
    function brief(a){
        var steps=(a.steps||[]),s=steps.filter(function(x){return x.state==='ERROR';}).slice(-1)[0]||steps[steps.length-1],n=s&&s.native;
        return {id:a.id,provider:a.provider,result:a.result,resolver:a.resolver,playing:a.playing,error:a.error||null,lastStep:s?{stage:s.stage,host:s.requestHost,state:s.state,ms:s.ms,error:s.error||null,native:n?{state:n.state,ms:n.ms,http:n.error&&n.error.http,hints:n.error&&n.error.hints,statusZero:n.error&&n.error.statusZero}:null}:null,manifest:a.manifest||null};
    }
    for(var i=attempts.length-1;i>=0&&summary.latestAttempts.length<8;i--){
        summary.latestAttempts.unshift(brief(attempts[i]));summary.omittedAttempts=attempts.length-summary.latestAttempts.length;
        if(JSON.stringify(summary).length>3600){summary.latestAttempts.shift();summary.omittedAttempts=attempts.length-summary.latestAttempts.length;break;}
    }
    if(JSON.stringify(summary).length>3600){summary.attemptCounts=null;summary.latestAttempts=[];summary.omittedAttempts=attempts.length;}
    if(JSON.stringify(summary).length>3600){summary.latestDetail=null;}
    return JSON.stringify(summary);
}

    function notify(msg){safely(function(){root.Lampa.Noty.show(msg);});}
    function getSnapshot(){if(!snapshot)snapshot=snapshotOf(report());return snapshot;}
    function freshSnapshot(){snapshot=snapshotOf(report());return snapshot;}
    function clearHistory(){
        records=[];links=[];detail=null;droppedAttempts=0;history=[];snapshot=null;
        nativeObs.scopedCalls=0;nativeObs.errorCallbacks=0;
        notify('LiveTV DIAG: історію очищено');
    }
    function copyText(value,label){
        var L=root.Lampa, finished=false;
        function success(){if(finished)return;finished=true;notify('LiveTV DIAG: '+label+' · '+value.length+' симв. · копіювання підтверджено API');}
        function failure(){if(finished)return;finished=true;notify('LiveTV DIAG: копіювання не вдалося. Спробуй JSON-файл або повтори.');}
        if(typeof value!=='string'||value.length>3600){notify('LiveTV DIAG: текст перевищує ліміт; використай частини');return;}
        notify('LiveTV DIAG: копіюю '+label+' · '+value.length+' симв.');
        try{
            if(L&&L.Utils&&typeof L.Utils.copyTextToClipboard==='function'){L.Utils.copyTextToClipboard(value,success,failure);return;}
            if(root.navigator&&root.navigator.clipboard&&root.navigator.clipboard.writeText){root.navigator.clipboard.writeText(value).then(success,failure);return;}
        }catch(ignore){}failure();
    }
    function downloadSnapshot(s){
        try{
            var blob=new root.Blob([s.value],{type:'application/json'}),u=root.URL.createObjectURL(blob),a=root.document.createElement('a');
            a.href=u;a.download='LiveTV_IPTV_DIAG_0153_diag7_'+s.id+'.json';root.document.body.appendChild(a);
            try{a.click();}finally{a.remove();root.setTimeout(function(){root.URL.revokeObjectURL(u);},30000);}
            notify('LiveTV DIAG: запит на збереження JSON · '+s.chars+' симв. Перевір Downloads.');
        }catch(e){notify('LiveTV DIAG: файл недоступний. Використай копіювання частинами.');}
    }
    function returnMenu(){safely(function(){root.Lampa.Controller.toggle('menu');});}
    function selectMenu(title,items,onSelect,onBack){
        var L=root.Lampa;
        if(!L||!L.Select||typeof L.Select.show!=='function')return false;
        try{L.Select.show({title:title,items:items,onSelect:onSelect,onBack:onBack||returnMenu});return true;}catch(ignore){return false;}
    }
    function copyPart(s,index){
        if(index<0||index>=s.parts.length)return false;
        copyText(s.parts[index],'частина '+(index+1)+'/'+s.parts.length);return true;
    }
    var fallbackIndex=0;
    function showParts(s){
        var items=s.parts.map(function(p,i){return {title:'Частина '+(i+1)+' / '+s.parts.length+' · '+p.length+' симв.',partIndex:i};});
        if(!selectMenu('LiveTV DIAG · '+s.id,items,function(item){if(item)copyPart(s,item.partIndex);returnMenu();},returnMenu)){
            if(fallbackIndex>=s.parts.length)fallbackIndex=0;
            copyPart(s,fallbackIndex++);
        }
    }
    function exportReport(){
        if(olderPresent()){notify('LiveTV DIAG: вимкни попередню діагностику та перезапусти Lampa');return;}
        var s=getSnapshot(), items=[
            {title:'Копіювати короткий звіт',action:'short'},
            {title:'Копіювати частинами ('+s.parts.length+')',action:'parts'},
            {title:'Зберегти повний JSON ('+s.chars+' симв.)',action:'file'},
            {title:'Оновити знімок звіту',action:'refresh'},
            {title:'Очистити історію діагностики',action:'clear'}
        ];
        if(!selectMenu('LiveTV DIAG · '+s.id,items,function(item){
            if(!item)return;
            if(item.action==='short'){copyText(shortSummary(s),'короткий звіт');returnMenu();}
            else if(item.action==='parts'){showParts(s);}
            else if(item.action==='file'){downloadSnapshot(s);returnMenu();}
            else if(item.action==='refresh'){var next=freshSnapshot();fallbackIndex=0;notify('LiveTV DIAG: новий знімок '+next.id+' · '+next.parts.length+' частин');returnMenu();}
            else if(item.action==='clear'){
                if(!selectMenu('Очистити історію?', [{title:'Ні',yes:false},{title:'Так, очистити',yes:true}],function(answer){if(answer&&answer.yes){clearHistory();fallbackIndex=0;}returnMenu();},returnMenu))returnMenu();
            }
        },returnMenu)){
            copyText(shortSummary(s),'короткий звіт');
        }
    }
    function installMenu(){
        var $=root.jQuery||root.$, d=root.document,L=root.Lampa;
        if(!$||!d||!L)return false;
        if(d.querySelector('.livetv-diag7-menu'))return true;
        var target=$('.menu .menu__list').eq(0);if(!target.length)return false;
        function add(title,action,main){
            var item=$('<li class="menu__item selector livetv-diag7-menu"><div class="menu__ico"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M5 3h14v18H5zM8 7v2h8V7zM8 11v2h8v-2zM8 15v2h5v-2z" fill-rule="evenodd"/></svg></div><div class="menu__text"></div></li>');
            item.find('.menu__text').text(title);item.on('hover:enter',action);target.append(item);
        }
        add('LiveTV DIAG · 0.15.3-diag.7',exportReport,true);
        if(!L.Select||typeof L.Select.show!=='function'){
            add('LiveTV DIAG · наступна частина',function(){if(!olderPresent())showParts(getSnapshot());});
            add('LiveTV DIAG · JSON',function(){if(!olderPresent())downloadSnapshot(getSnapshot());});
            add('LiveTV DIAG · новий знімок',function(){if(!olderPresent()){freshSnapshot();fallbackIndex=0;notify('LiveTV DIAG: новий знімок');}});
            add('LiveTV DIAG · очистити історію',function(){if(!olderPresent()){clearHistory();fallbackIndex=0;}});
        }
        return true;
    }
    function attach(){
        state.menu=!!safely(installMenu);
        if(olderPresent())return false;
        // Wait for the actual core and the appended 0.15.0 hotfix, if present.
        if(!root.LiveTv||!root.LiveTvCore)return false;
        var hotfix=root.LiveTvTvopeHotfix;
        if(hotfix&&typeof hotfix.isActive==='function'&&!hotfix.isActive())return false;
        state.core=!!safely(function(){return wrapCore(root.LiveTvCore);});
        state.transport=!!safely(function(){return wrapTransport(root.LiveTvTransport);});
        state.engine=!!safely(function(){return wrapEngine(root.LiveTvEngine);});
        return state.core&&state.transport&&state.engine&&state.menu;
    }
    root.LiveTvIptvDiag7={version:VERSION,report:report,exportReport:exportReport,clear:clearHistory,refresh:function(){return freshSnapshot().id;},shortReport:function(){return shortSummary(getSnapshot());},partCount:function(){return getSnapshot().parts.length;},part:function(index){return getSnapshot().parts[index-1]||null;},status:function(){return JSON.parse(JSON.stringify(state));}};
    function watchMenu(){if(menuObserver||!root.MutationObserver||!root.document||!root.document.documentElement)return;menuObserver=new root.MutationObserver(function(){if(!root.document.querySelector('.livetv-diag7-menu'))state.menu=!!safely(installMenu);});menuObserver.observe(root.document.documentElement,{childList:true,subtree:true});}
    if(attach())safely(watchMenu);
    else timer=root.setInterval(function(){ticks++;if(attach()||ticks>=180){root.clearInterval(timer);timer=null;safely(watchMenu);}},500);
})(window);
