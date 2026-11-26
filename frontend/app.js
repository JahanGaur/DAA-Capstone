const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let projects=[],project=null,activeView='board';
async function api(url,options={}){const res=await fetch('/api'+url,{headers:{'Content-Type':'application/json'},...options});const data=await res.json();if(!res.ok)throw new Error(data.error||'Something went wrong.');return data;}
function notice(message){const box=$('#notice');box.textContent=message;box.classList.remove('hidden');clearTimeout(notice.timer);notice.timer=setTimeout(()=>box.classList.add('hidden'),4000);}
function taskById(id){return project.tasks.find(t=>t.id===id)}
async function refresh(keepResults=false){projects=await api('/projects');if(project){project=projects.find(p=>p.id===project.id)||null;}if(!project)project=projects[0]||null;if(!project){$('#project-dialog').showModal();$('#board-view').classList.add('hidden');return;}render();if(!keepResults){$('#results').classList.add('hidden');$('#analysis-content').innerHTML='<div class="panel analysis-placeholder">Run a comparison to see execution times and complexity.</div>';}}
function render(){
 $('#board-view').classList.toggle('hidden',activeView!=='board');$('#analysis-view').classList.toggle('hidden',activeView!=='analysis');$('#nav-project').classList.toggle('active',activeView==='board');$('#nav-analysis').classList.toggle('active',activeView==='analysis');
 $('#project-title').textContent=project.name;$('#project-name').textContent=project.name;$('#project-description').textContent=project.description||'Manage the work and see what needs to happen first.';
 const tasks=project.tasks,edges=tasks.reduce((n,t)=>n+(t.dependencies||[]).length,0);$('#stat-total').textContent=tasks.length;$('#stat-done').textContent=tasks.filter(t=>t.status==='done').length;$('#stat-edges').textContent=edges;$('#task-count').textContent=`${tasks.length} task${tasks.length===1?'':'s'}`;
 const ready=tasks.filter(t=>t.status!=='done'&&(t.dependencies||[]).every(d=>taskById(d)?.status==='done')).length;$('#stat-ready').textContent=ready;
 $('#task-list').innerHTML=tasks.length?tasks.map(t=>`<div class="task-row"><input class="task-check" type="checkbox" data-done="${esc(t.id)}" ${t.status==='done'?'checked':''} aria-label="Mark ${esc(t.title)} complete"><div><div class="task-title ${t.status==='done'?'done':''}">${esc(t.title)}</div>${t.description?`<div class="task-desc">${esc(t.description)}</div>`:''}<div class="deps">${(t.dependencies||[]).map(d=>`<span class="dep-chip" data-remove-dep="${esc(t.id)}|${esc(d)}" title="Click to remove">← ${esc(taskById(d)?.title||'Missing task')} ×</span>`).join('')}</div></div><div class="row-actions"><button class="tiny-btn" data-add-dep="${esc(t.id)}">+ Prerequisite</button><button class="tiny-btn" data-delete-task="${esc(t.id)}" title="Delete task">×</button></div></div>`).join(''):'<div class="empty">No tasks yet. Add a task to start planning.</div>';
 drawGraph();
}
function drawGraph(){
 const host=$('#graph'),empty=$('#empty-graph'),tasks=project.tasks;
 if(!tasks.length){host.innerHTML='';empty.classList.remove('hidden');return;}
 empty.classList.add('hidden');

 // Condense cycles into components first, then layer the resulting DAG.
 // This keeps cyclic tasks in one column instead of recursively assigning
 // unstable positions to them.
 const indexById=new Map(tasks.map((task,index)=>[task.id,index]));
 const outgoing=new Map(tasks.map(task=>[task.id,[]]));
 for(const task of tasks)for(const dependency of task.dependencies||[])
  if(outgoing.has(dependency))outgoing.get(dependency).push(task.id);
 let nextIndex=0;const indexes=new Map(),lowLinks=new Map(),stack=[],onStack=new Set(),components=[];
 function connect(id){
  indexes.set(id,nextIndex);lowLinks.set(id,nextIndex++);stack.push(id);onStack.add(id);
  for(const next of outgoing.get(id)){
   if(!indexes.has(next)){connect(next);lowLinks.set(id,Math.min(lowLinks.get(id),lowLinks.get(next)));}
   else if(onStack.has(next))lowLinks.set(id,Math.min(lowLinks.get(id),indexes.get(next)));
  }
  if(lowLinks.get(id)===indexes.get(id)){
   const component=[];let member;
   do{member=stack.pop();onStack.delete(member);component.push(member);}while(member!==id);
   component.sort((a,b)=>indexById.get(a)-indexById.get(b));components.push(component);
  }
 }
 for(const task of tasks)if(!indexes.has(task.id))connect(task.id);
 const componentOf=new Map();components.forEach((members,index)=>members.forEach(id=>componentOf.set(id,index)));
 const componentEdges=new Map(components.map((_,index)=>[index,new Set()])),indegree=new Map(components.map((_,index)=>[index,0]));
 for(const [source,targets] of outgoing)for(const target of targets){
  const from=componentOf.get(source),to=componentOf.get(target);
  if(from!==to&&!componentEdges.get(from).has(to)){componentEdges.get(from).add(to);indegree.set(to,indegree.get(to)+1);}
 }
 const layerByComponent=new Map(components.map((_,index)=>[index,0]));
 const ready=[...indegree].filter(([,degree])=>degree===0).map(([index])=>index);let head=0;
 while(head<ready.length){const from=ready[head++];for(const to of componentEdges.get(from)){
  layerByComponent.set(to,Math.max(layerByComponent.get(to),layerByComponent.get(from)+1));
  indegree.set(to,indegree.get(to)-1);if(indegree.get(to)===0)ready.push(to);
 }}
 const byLayer=new Map();components.forEach((members,index)=>{const layer=layerByComponent.get(index);if(!byLayer.has(layer))byLayer.set(layer,[]);byLayer.get(layer).push({index,members});});
 for(const groups of byLayer.values())groups.sort((a,b)=>indexById.get(a.members[0])-indexById.get(b.members[0]));

 const nodeW=160,nodeH=56,gapY=22,pad=28,topLaneGap=10;
 const links=tasks.flatMap(task=>(task.dependencies||[]).filter(id=>outgoing.has(id)).map(dependency=>({source:dependency,target:task.id,from:componentOf.get(dependency),to:componentOf.get(task.id)})));
 const maxInternal=Math.max(0,...components.map((members,index)=>links.filter(link=>link.from===index&&link.to===index).length));
 const longLinks=links.filter(link=>link.from!==link.to&&layerByComponent.get(link.to)-layerByComponent.get(link.from)>1);
 const gapX=Math.max(88,36+maxInternal*12),topPad=longLinks.length?32+longLinks.length*topLaneGap:24;
 const maxLayer=Math.max(...byLayer.keys()),positions=new Map(),bounds=new Map();let maxColumnHeight=0;
 for(const groups of byLayer.values()){
  const count=groups.reduce((sum,group)=>sum+group.members.length,0),componentGaps=Math.max(0,groups.length-1)*14;
  maxColumnHeight=Math.max(maxColumnHeight,count*nodeH+Math.max(0,count-1)*gapY+componentGaps);
 }
 const height=topPad+Math.max(190,maxColumnHeight)+pad,width=pad*2+(maxLayer+1)*nodeW+maxLayer*gapX;
 for(const [layer,groups] of byLayer){
  let y=topPad+(height-topPad-pad-(groups.reduce((sum,group)=>sum+group.members.length*nodeH,0)+Math.max(0,groups.reduce((sum,group)=>sum+group.members.length,0)-1)*gapY+Math.max(0,groups.length-1)*14))/2;
  for(const group of groups){const x=pad+layer*(nodeW+gapX),top=y;
   for(const id of group.members){positions.set(id,{x,y});y+=nodeH+gapY;}
   bounds.set(group.index,{x,top,bottom:y-gapY});y+=14;
  }
 }
 const internalLanes=new Map();let longLane=0;
 const edges=links.map(link=>{
  const source=positions.get(link.source),target=positions.get(link.target),delta=layerByComponent.get(link.to)-layerByComponent.get(link.from);
  let d;
  if(link.from===link.to){
   const lane=internalLanes.get(link.from)||0;internalLanes.set(link.from,lane+1);const routeX=source.x+nodeW+18+lane*12;
   d=`M ${source.x+nodeW} ${source.y+nodeH/2} C ${routeX} ${source.y+nodeH/2}, ${routeX} ${target.y+nodeH/2}, ${target.x+nodeW} ${target.y+nodeH/2}`;
  }else if(delta>1){
   const lane=longLane++,routeY=14+lane*topLaneGap,sx=source.x+nodeW,tx=target.x;
   d=`M ${sx} ${source.y+nodeH/2} C ${sx+20} ${source.y+nodeH/2}, ${sx+20} ${routeY}, ${sx+38} ${routeY} L ${tx-38} ${routeY} C ${tx-20} ${routeY}, ${tx-20} ${target.y+nodeH/2}, ${tx} ${target.y+nodeH/2}`;
  }else{
   const sx=source.x+nodeW,tx=target.x,middle=(sx+tx)/2;
   d=`M ${sx} ${source.y+nodeH/2} C ${middle} ${source.y+nodeH/2}, ${middle} ${target.y+nodeH/2}, ${tx} ${target.y+nodeH/2}`;
  }
  return `<path class="graph-edge ${taskById(link.source)?.status==='done'?'':'blocked'}" marker-end="url(#arrow)" d="${d}"/>`;
 }).join('');
 const nodes=tasks.map(task=>{const p=positions.get(task.id),label=task.title.length>23?`${task.title.slice(0,21)}…`:task.title;return `<g class="graph-node"><title>${esc(task.title)}</title><rect x="${p.x}" y="${p.y}" width="${nodeW}" height="${nodeH}" rx="7" style="${task.status==='done'?'stroke:#55bd91;':''}"/><circle cx="${p.x+15}" cy="${p.y+18}" r="4" fill="${task.status==='done'?'#4fbd8c':'#8394e3'}"/><text x="${p.x+27}" y="${p.y+22}">${esc(label)}</text><text class="graph-status" x="${p.x+13}" y="${p.y+43}">${task.status==='done'?'Complete':'Task'}</text></g>`;}).join('');
 host.innerHTML=`<svg width="${width}" height="${height}" style="width:${width}px;height:${height}px" viewBox="0 0 ${width} ${height}" role="img" aria-label="Directed task dependency graph"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L6,3 z" fill="#aeb8d7"/></marker></defs>${edges}${nodes}</svg>`;
}
function showResult(label,r){const container=$('#results');container.classList.remove('hidden');const card=document.createElement('article');card.className='result-card';const cycle=r.hasCycle;card.innerHTML=`<div class="result-title"><strong>${esc(label)}</strong><span class="timing">${r.elapsedMs} ms · ${r.vertices}V / ${r.edges}E</span></div>${cycle?`<div class="cycle">Circular dependency found. ${r.cyclePath?.length?`Cycle: ${r.cyclePath.map(x=>taskById(x)?.title||x).join(' → ')}`:`Affected tasks: ${r.cycleTasks.map(x=>taskById(x)?.title||x).join(', ')}`}</div>`:`<div class="order-list">${r.order.map(x=>`<span class="order-item">${esc(x)}</span>`).join('')}</div><div class="muted" style="margin-top:10px">Time: ${r.complexity} · Space: O(V + E)</div>`}`;container.append(card);}
async function run(which){try{const r=await api(`/projects/${project.id}/algorithm/${which}`);$('#results').innerHTML='';showResult(which==='bfs'?'BFS · Kahn’s algorithm':'DFS topological sort',r);if(r.hasCycle)notice('Schedule unavailable: this graph contains a cycle.');}catch(e){notice(e.message);}}
async function compare(){try{const r=await api(`/projects/${project.id}/analysis`);$('#analysis-content').innerHTML=`<article class="panel"><h3>BFS · Kahn’s algorithm</h3><div class="metric"><span>Average runtime · ${r.samples} runs</span><strong>${r.bfs.averageMs} ms</strong></div><div class="metric"><span>Execution order</span><strong>${r.bfs.hasCycle?'Cycle detected':'Valid'}</strong></div><div class="metric"><span>Time complexity</span><strong>${r.complexity}</strong></div><div class="bar-wrap"><div class="bar-label"><span>Relative runtime</span><span>${r.bfs.averageMs} ms</span></div><div class="bar"><i style="width:${Math.max(3,Math.min(100,r.bfs.averageMs/(Math.max(r.bfs.averageMs,r.dfs.averageMs)||1)*100))}%"></i></div></div></article><article class="panel"><h3>DFS topological sort</h3><div class="metric"><span>Average runtime · ${r.samples} runs</span><strong>${r.dfs.averageMs} ms</strong></div><div class="metric"><span>Execution order</span><strong>${r.dfs.hasCycle?'Cycle detected':'Valid'}</strong></div><div class="metric"><span>Time complexity</span><strong>${r.complexity}</strong></div><div class="bar-wrap"><div class="bar-label"><span>Relative runtime</span><span>${r.dfs.averageMs} ms</span></div><div class="bar"><i style="width:${Math.max(3,Math.min(100,r.dfs.averageMs/(Math.max(r.bfs.averageMs,r.dfs.averageMs)||1)*100))}%;background:#55bd91"></i></div></div></article><article class="panel" style="grid-column:1/-1"><h3>Reading the results</h3><p class="muted" style="line-height:1.7;margin-top:8px">Both algorithms run in <strong>O(V + E)</strong> time. Auxiliary space is O(V); graph storage is O(V + E). Measured runtimes vary with machine load and graph size, so these values are illustrative, not a universal speed ranking.</p><div class="metric"><span>Graph size</span><strong>${r.bfs.vertices} vertices · ${r.bfs.edges} edges</strong></div><div class="metric"><span>Space complexity</span><strong>${r.spaceComplexity}</strong></div></article>`;}catch(e){notice(e.message);}}

$('#add-task').onclick=()=>{$('#task-form').reset();$('#task-dialog').showModal();};$('#new-project').onclick=()=>{$('#project-form').reset();$('#project-dialog').showModal();};$('#delete-project').onclick=async()=>{if(!confirm(`Delete “${project.name}” and its tasks?`))return;try{await api(`/projects/${project.id}`,{method:'DELETE'});project=null;await refresh();}catch(e){notice(e.message);}};
$('#project-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{project=await api('/projects',{method:'POST',body:JSON.stringify({name:f.get('name'),description:f.get('description')})});$('#project-dialog').close();activeView='board';await refresh();}catch(err){notice(err.message);}});
$('#task-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api(`/projects/${project.id}/tasks`,{method:'POST',body:JSON.stringify({title:f.get('title'),description:f.get('description')})});$('#task-dialog').close();await refresh();}catch(err){notice(err.message);}});
$('#dependency-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api(`/projects/${project.id}/tasks/${f.get('taskId')}/dependencies`,{method:'POST',body:JSON.stringify({dependencyId:f.get('dependencyId')})});$('#dependency-dialog').close();await refresh();}catch(err){notice(err.message);}});
$('#task-list').addEventListener('click',async e=>{const add=e.target.closest('[data-add-dep]'),del=e.target.closest('[data-delete-task]'),remove=e.target.closest('[data-remove-dep]');try{if(add){const task=taskById(add.dataset.addDep),available=project.tasks.filter(t=>t.id!==task.id&&!task.dependencies.includes(t.id));if(!available.length)return notice('No other tasks are available as prerequisites.');const form=$('#dependency-form');form.elements.taskId.value=task.id;form.elements.dependencyId.innerHTML=available.map(t=>`<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('');$('#dependency-dialog').showModal();}else if(del){await api(`/tasks/${del.dataset.deleteTask}`,{method:'DELETE'});await refresh();}else if(remove){const [taskId,depId]=remove.dataset.removeDep.split('|');await api(`/projects/${project.id}/tasks/${taskId}/dependencies/${depId}`,{method:'DELETE'});await refresh();}}catch(err){notice(err.message);}});
$('#task-list').addEventListener('change',async e=>{if(e.target.matches('[data-done]'))try{await api(`/tasks/${e.target.dataset.done}`,{method:'PATCH',body:JSON.stringify({status:e.target.checked?'done':'todo'})});await refresh();}catch(err){notice(err.message);}});
document.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>run(b.dataset.run));$('#compare').onclick=async()=>{await compare();$('#analysis-view').classList.remove('hidden');$('#board-view').classList.add('hidden');activeView='analysis';render();};$('#compare2').onclick=compare;
$('#nav-project').onclick=()=>{activeView='board';render();};$('#nav-analysis').onclick=()=>{activeView='analysis';render();};
refresh().catch(e=>notice(e.message));
