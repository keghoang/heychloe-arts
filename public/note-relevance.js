/* Shared, pure version relevance rule; never places old pins on a new frame. */
globalThis.NoteRelevance={matches(note,{assetId,frame,version,versions=[],allVersions=false}){
 if(note.asset_id!==assetId||note.frame!==frame)return false;
 if(allVersions)return true;
 if(!version)return !note.version;
 const selected=versions.find(v=>v.version===version);
 const meta=selected?.frame_metadata?.[frame];
 let parent=meta&&'parent'in meta?meta.parent:selected?.parent;
 if(parent===undefined){parent=versions.filter(v=>v.version<version&&v.files?.[frame]).sort((a,b)=>b.version.localeCompare(a.version))[0]?.version;}
 const linked=new Set([note.origin_version,note.version,note.result?.version,...(note.related_versions||[]),...(note.updates||[]).map(u=>u.version)].filter(Boolean));
 return linked.has(version)||!!parent&&linked.has(parent);
}};
