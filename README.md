# TaskFlow

A small, local-first project dependency manager for demonstrating directed graphs and topological sorting. The frontend and backend live in separate folders. The backend serves the frontend, so you start one server and do not need to run two terminals.

## Run it

Requires Node.js 20 or newer.

From the repository root:

```bash
node backend/server.js
```

Or from `backend/`, run `node server.js`.

To check the API and scheduler flows without changing the saved project data, run `node smoke-check.mjs` from `backend/`.

Open [http://localhost:5000](http://localhost:5000). The first launch creates `backend/data/projects.json` with a sample College Management System project. Projects and task changes are saved there.

```text
frontend/   HTML, CSS, and browser JavaScript
backend/    Node.js API, graph algorithms, and JSON storage
```

## What is implemented

- Projects and tasks, completion status, and prerequisite management.
- Directed graph display, with arrows from each prerequisite to the task it unlocks.
- BFS topological sort using Kahn's algorithm and DFS topological sort.
- Cycle detection from both algorithms. Cyclic graphs do not produce an execution schedule.
- Runtime comparison over repeated runs, graph size, and complexity notes.
- JSON file persistence and a small responsive dashboard.

## Graph convention

Tasks are vertices. If task B depends on task A, the stored prerequisite is `B.dependencies = [A.id]` and the graph edge is `A → B`. Both schedulers take O(V + E) time. A valid topological ordering may differ between BFS and DFS when tasks can run independently.

## API

- `GET /api/projects`, `POST /api/projects`
- `GET /api/projects/:id`, `DELETE /api/projects/:id`
- `POST /api/projects/:id/tasks`
- `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id`
- `POST /api/projects/:id/tasks/:taskId/dependencies`
- `DELETE /api/projects/:id/tasks/:taskId/dependencies/:dependencyId`
- `GET /api/projects/:id/algorithm/bfs`, `GET /api/projects/:id/algorithm/dfs`
- `GET /api/projects/:id/analysis`

This is a single-user local demo. JSON file storage is intended for coursework and local use. It uses Node.js built-ins only; no `npm install` is required.
