import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'taskflow-check-'));
assert.ok(path.resolve(tempDir).startsWith(path.resolve(os.tmpdir()) + path.sep));
process.env.TASKFLOW_DATA_FILE = path.join(tempDir, 'projects.json');
process.env.PORT = '0';
const { server } = await import('./server.js');
await new Promise((resolve, reject) => {
  if (server.listening) resolve();
  else { server.once('listening', resolve); server.once('error', reject); }
});
const origin = `http://127.0.0.1:${server.address().port}`;
async function request(url, method = 'GET', data) {
  const response = await fetch(`${origin}${url}`, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  const body = await response.json();
  assert.equal(response.ok, true, `${method} ${url}: ${body.error || response.status}`);
  return body;
}
try {
  assert.match(await (await fetch(origin)).text(), /TaskFlow/);
  const projects = await request('/api/projects');
  assert.equal(projects.length, 1);
  const project = await request('/api/projects', 'POST', { name: 'Smoke project' });
  assert.equal((await request(`/api/projects/${project.id}`)).id, project.id);
  const first = await request(`/api/projects/${project.id}/tasks`, 'POST', { title: 'First task' });
  const second = await request(`/api/projects/${project.id}/tasks`, 'POST', { title: 'Second task' });
  await request(`/api/projects/${project.id}/tasks/${second.id}/dependencies`, 'POST', { dependencyId: first.id });
  for (const algorithm of ['bfs', 'dfs']) {
    const result = await request(`/api/projects/${project.id}/algorithm/${algorithm}`);
    assert.equal(result.hasCycle, false);
    assert.equal(result.order.length, 2);
  }
  assert.equal((await request(`/api/projects/${project.id}/analysis`)).samples, 80);
  const updated = await request(`/api/tasks/${first.id}`, 'PATCH', { status: 'done' });
  assert.equal(updated.status, 'done');
  await request(`/api/tasks/${first.id}`, 'DELETE');
  assert.equal((await request(`/api/projects/${project.id}`)).tasks.some(task => task.dependencies.includes(first.id)), false);
  const cycle = await request(`/api/projects/${project.id}/tasks`, 'POST', { title: 'Cycle task' });
  await request(`/api/projects/${project.id}/tasks/${cycle.id}/dependencies`, 'POST', { dependencyId: second.id });
  await request(`/api/projects/${project.id}/tasks/${second.id}/dependencies`, 'POST', { dependencyId: cycle.id });
  assert.equal((await request(`/api/projects/${project.id}/algorithm/dfs`)).hasCycle, true);
  assert.equal((await request(`/api/projects/${project.id}/algorithm/bfs`)).hasCycle, true);
  await request(`/api/projects/${project.id}`, 'DELETE');
  console.log('PASS: page load, project/task creation, prerequisite API, BFS, DFS, analysis, and cycle detection.');
} finally {
  await new Promise(resolve => server.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
}
