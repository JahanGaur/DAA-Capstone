import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, 'data');
const dataFile = path.resolve(process.env.TASKFLOW_DATA_FILE || path.join(dataDir, 'projects.json'));
const frontendDir = path.resolve(root, '..', 'frontend');
const port = Number(process.env.PORT || 5000);
const demo = { id: 'college-system', name: 'College Management System', description: 'A sample project to explore task dependencies.', tasks: [
  {id:'t1',title:'Database design',description:'Plan the core schema',status:'todo',dependencies:[]},
  {id:'t2',title:'Backend development',description:'Build the APIs',status:'todo',dependencies:['t1']},
  {id:'t3',title:'Frontend development',description:'Build the student portal',status:'todo',dependencies:['t1']},
  {id:'t4',title:'API integration',description:'Connect the portal and services',status:'todo',dependencies:['t2','t3']},
  {id:'t5',title:'Testing',description:'Verify key workflows',status:'todo',dependencies:['t4']},
  {id:'t6',title:'Deployment',description:'Prepare the production release',status:'todo',dependencies:['t5']}
]};
await mkdir(dataDir,{recursive:true});
if (!existsSync(dataFile)) await writeFile(dataFile, JSON.stringify([demo],null,2));
const read = async()=>JSON.parse(await readFile(dataFile,'utf8'));
const save = async data=>writeFile(dataFile,JSON.stringify(data,null,2));
const id = ()=>`t${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`;
const json = (res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
async function body(req){let s='';for await(const c of req)s+=c;return s?JSON.parse(s):{};}

function buildGraph(project){const tasks=project.tasks, ids=new Set(tasks.map(t=>t.id)), graph=new Map(tasks.map(t=>[t.id,[]]));
  for(const task of tasks) for(const dep of task.dependencies||[]) if(ids.has(dep)) graph.get(dep).push(task.id);
  return graph;
}
function kahn(project){const graph=buildGraph(project), indegree=new Map([...graph.keys()].map(k=>[k,0]));for(const edges of graph.values())for(const v of edges)indegree.set(v,indegree.get(v)+1);
  const q=[...indegree].filter(([,n])=>n===0).map(([k])=>k), order=[];let head=0;
  while(head<q.length){const u=q[head++];order.push(u);for(const v of graph.get(u)){indegree.set(v,indegree.get(v)-1);if(indegree.get(v)===0)q.push(v);}}
  return {order,hasCycle:order.length!==graph.size,cycleTasks:[...indegree].filter(([,n])=>n>0).map(([k])=>k)};
}
function dfsSort(project){const graph=buildGraph(project), state=new Map(), stack=[], order=[], cycles=[];
  function visit(u){state.set(u,1);stack.push(u);for(const v of graph.get(u)){if(state.get(v)===1){const i=stack.indexOf(v);cycles.push(stack.slice(i).concat(v));}else if(!state.has(v))visit(v);}stack.pop();state.set(u,2);order.push(u);}
  for(const u of graph.keys())if(!state.has(u))visit(u);
  return {order:order.reverse(),hasCycle:cycles.length>0,cyclePath:cycles[0]||[],cycleTasks:[...new Set(cycles.flat())]};
}
function runAlgorithm(project,which){const start=performance.now(),result=which==='bfs'?kahn(project):dfsSort(project),elapsed=performance.now()-start;
 return {...result,order:result.hasCycle?[]:result.order.map(x=>project.tasks.find(t=>t.id===x)?.title),orderIds:result.hasCycle?[]:result.order,elapsedMs:Number(elapsed.toFixed(4)),vertices:project.tasks.length,edges:project.tasks.reduce((n,t)=>n+(t.dependencies||[]).length,0),complexity:'O(V + E)'};}
function compare(project){const samples=80, bfs=[],dfs=[];let a,b;for(let i=0;i<samples;i++){a=performance.now();kahn(project);bfs.push(performance.now()-a);a=performance.now();dfsSort(project);dfs.push(performance.now()-a);}
 const avg=arr=>Number((arr.reduce((x,y)=>x+y,0)/arr.length).toFixed(4));return {bfs:{...runAlgorithm(project,'bfs'),averageMs:avg(bfs)},dfs:{...runAlgorithm(project,'dfs'),averageMs:avg(dfs)},samples,complexity:'O(V + E)',spaceComplexity:'O(V + E) including the graph; O(V) auxiliary'};}

const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
 if(parts[0]==='api'){
  let projects=await read();
  if(parts[1]==='projects'&&parts.length===2&&req.method==='GET')return json(res,200,projects);
  if(parts[1]==='projects'&&parts.length===2&&req.method==='POST'){const b=await body(req);if(!b.name?.trim())return json(res,400,{error:'Project name is required.'});const p={id:id(),name:b.name.trim(),description:(b.description||'').trim(),tasks:[]};projects.push(p);await save(projects);return json(res,201,p);}
  const pi=projects.findIndex(p=>p.id===parts[2]);if(parts[1]==='projects'&&pi<0)return json(res,404,{error:'Project not found.'});const p=projects[pi];
  if(parts[1]==='projects'&&parts.length===3&&req.method==='GET')return json(res,200,p);
  if(parts[1]==='projects'&&parts.length===3&&req.method==='DELETE'){projects.splice(pi,1);await save(projects);return json(res,200,{ok:true});}
  if(parts[1]==='projects'&&parts.length===4&&parts[3]==='tasks'&&req.method==='POST'){const b=await body(req);if(!b.title?.trim())return json(res,400,{error:'Task title is required.'});const task={id:id(),title:b.title.trim(),description:(b.description||'').trim(),status:'todo',dependencies:[]};p.tasks.push(task);await save(projects);return json(res,201,task);}
  if(parts[1]==='projects'&&parts[3]==='analysis'&&req.method==='GET')return json(res,200,compare(p));
  if(parts[1]==='projects'&&parts[3]==='algorithm'&&['bfs','dfs'].includes(parts[4])&&req.method==='GET')return json(res,200,runAlgorithm(p,parts[4]));
  if(parts[1]==='tasks'&&req.method==='PATCH'){const task=projects.flatMap(x=>x.tasks).find(t=>t.id===parts[2]);if(!task)return json(res,404,{error:'Task not found.'});const b=await body(req);if(b.title!==undefined){if(!b.title.trim())return json(res,400,{error:'Task title is required.'});task.title=b.title.trim();}if(b.description!==undefined)task.description=b.description.trim();if(b.status!==undefined){if(!['todo','done'].includes(b.status))return json(res,400,{error:'Invalid task status.'});task.status=b.status;}await save(projects);return json(res,200,task);}
  if(parts[1]==='tasks'&&req.method==='DELETE'){for(const project of projects){project.tasks=project.tasks.filter(t=>t.id!==parts[2]);for(const task of project.tasks)task.dependencies=task.dependencies.filter(d=>d!==parts[2]);}await save(projects);return json(res,200,{ok:true});}
  if(parts[1]==='projects'&&parts[3]==='tasks'&&parts[5]==='dependencies'&&req.method==='POST'){const task=p.tasks.find(t=>t.id===parts[4]),b=await body(req);if(!task)return json(res,404,{error:'Task not found.'});if(!p.tasks.some(t=>t.id===b.dependencyId))return json(res,400,{error:'Choose a task in this project.'});if(task.id===b.dependencyId)return json(res,400,{error:'A task cannot depend on itself.'});if(task.dependencies.includes(b.dependencyId))return json(res,400,{error:'That dependency already exists.'});task.dependencies.push(b.dependencyId);await save(projects);return json(res,200,task);}
  if(parts[1]==='projects'&&parts[3]==='tasks'&&parts[5]==='dependencies'&&req.method==='DELETE'){const task=p.tasks.find(t=>t.id===parts[4]);if(!task)return json(res,404,{error:'Task not found.'});task.dependencies=task.dependencies.filter(d=>d!==parts[6]);await save(projects);return json(res,200,task);}
  return json(res,404,{error:'API route not found.'});
 }
 const safe=parts.join('/')||'index.html',file=path.resolve(frontendDir,safe);if(!file.startsWith(frontendDir+path.sep)&&file!==path.join(frontendDir,'index.html'))return json(res,403,{error:'Forbidden'});
 try{const content=await readFile(file);const ext=path.extname(file);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'}[ext]||'application/octet-stream')});res.end(content);}catch{const content=await readFile(path.join(root,'public','index.html'));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(content);}
 }catch(error){json(res,500,{error:error.message||'Server error.'});}});
server.listen(port,()=>console.log(`TaskFlow is running at http://localhost:${port}`));
export { server };
