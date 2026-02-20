const express = require('express');
const cors = require('cors');
const path = require('path');
const { Octokit } = require('@octokit/rest');

const app = express();
const PORT = process.env.PORT || 3000;

// GitHub setup
const octokit = new Octokit({
  auth: process.env.GITHUB_TOKEN,
});

const REPO_OWNER = 'adthehiway';
const REPO_NAME = 'hiway-dashboard';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Priority labels mapping
const PRIORITY_LABELS = {
  p1: { name: '🔥 P1 Critical', color: 'e11d21' },
  p2: { name: '⚡ P2 High', color: 'fbca04' },
  p3: { name: '🛠️ P3 Medium', color: '0e8a16' },
  p4: { name: '🔄 P4 Low', color: '6c757d' }
};

// Initialize GitHub labels
async function initializeLabels() {
  try {
    for (const [key, label] of Object.entries(PRIORITY_LABELS)) {
      try {
        await octokit.rest.issues.createLabel({
          owner: REPO_OWNER,
          repo: REPO_NAME,
          name: label.name,
          color: label.color,
          description: `Priority ${key.toUpperCase()} tasks`
        });
        console.log(`✅ Created label: ${label.name}`);
      } catch (error) {
        if (error.status === 422) {
          console.log(`📝 Label exists: ${label.name}`);
        } else {
          console.error(`❌ Error creating label ${label.name}:`, error.message);
        }
      }
    }
  } catch (error) {
    console.error('❌ Error initializing labels:', error.message);
  }
}

// Routes

// Serve main dashboard
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'Hiway Dashboard',
    github: process.env.GITHUB_TOKEN ? 'connected' : 'disconnected'
  });
});

// Get all tasks (from GitHub issues)
app.get('/api/tasks', async (req, res) => {
  try {
    const { data: issues } = await octokit.rest.issues.listForRepo({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      state: 'open',
      sort: 'created',
      direction: 'desc'
    });

    const tasks = {
      p1: [],
      p2: [],
      p3: [],
      p4: []
    };

    issues.forEach(issue => {
      const priority = getPriorityFromLabels(issue.labels);
      if (priority) {
        tasks[priority].push({
          id: issue.number,
          title: issue.title,
          description: issue.body || '',
          assignee: issue.assignee ? issue.assignee.login : 'Unassigned',
          created: issue.created_at,
          updated: issue.updated_at,
          url: issue.html_url,
          state: issue.state
        });
      }
    });

    res.json(tasks);
  } catch (error) {
    console.error('❌ Error fetching tasks:', error.message);
    res.status(500).json({ error: 'Failed to fetch tasks from GitHub' });
  }
});

// Create new task (GitHub issue)
app.post('/api/tasks', async (req, res) => {
  try {
    const { title, description, priority, assignee } = req.body;

    if (!title || !priority) {
      return res.status(400).json({ error: 'Title and priority are required' });
    }

    const labels = [PRIORITY_LABELS[priority].name];
    
    const issueData = {
      owner: REPO_OWNER,
      repo: REPO_NAME,
      title,
      body: description || '',
      labels
    };

    if (assignee && assignee !== 'Unassigned') {
      issueData.assignee = assignee;
    }

    const { data: issue } = await octokit.rest.issues.create(issueData);

    res.json({
      id: issue.number,
      title: issue.title,
      description: issue.body,
      assignee: issue.assignee ? issue.assignee.login : 'Unassigned',
      url: issue.html_url,
      created: issue.created_at
    });
  } catch (error) {
    console.error('❌ Error creating task:', error.message);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// Update task (GitHub issue)
app.put('/api/tasks/:id', async (req, res) => {
  try {
    const issueNumber = parseInt(req.params.id);
    const { title, description, priority, assignee } = req.body;

    const updateData = {};
    if (title) updateData.title = title;
    if (description) updateData.body = description;
    
    if (priority) {
      updateData.labels = [PRIORITY_LABELS[priority].name];
    }

    if (assignee && assignee !== 'Unassigned') {
      updateData.assignee = assignee;
    }

    const { data: issue } = await octokit.rest.issues.update({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      issue_number: issueNumber,
      ...updateData
    });

    res.json({
      id: issue.number,
      title: issue.title,
      description: issue.body,
      assignee: issue.assignee ? issue.assignee.login : 'Unassigned',
      updated: issue.updated_at
    });
  } catch (error) {
    console.error('❌ Error updating task:', error.message);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// Move task priority (update labels)
app.put('/api/tasks/:id/priority', async (req, res) => {
  try {
    const issueNumber = parseInt(req.params.id);
    const { priority } = req.body;

    if (!PRIORITY_LABELS[priority]) {
      return res.status(400).json({ error: 'Invalid priority' });
    }

    const { data: issue } = await octokit.rest.issues.update({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      issue_number: issueNumber,
      labels: [PRIORITY_LABELS[priority].name]
    });

    res.json({ success: true, priority, updated: issue.updated_at });
  } catch (error) {
    console.error('❌ Error moving task:', error.message);
    res.status(500).json({ error: 'Failed to move task' });
  }
});

// Close task (close GitHub issue)
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const issueNumber = parseInt(req.params.id);

    await octokit.rest.issues.update({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      issue_number: issueNumber,
      state: 'closed'
    });

    res.json({ success: true, message: 'Task closed' });
  } catch (error) {
    console.error('❌ Error closing task:', error.message);
    res.status(500).json({ error: 'Failed to close task' });
  }
});

// Helper functions
function getPriorityFromLabels(labels) {
  for (const label of labels) {
    for (const [key, value] of Object.entries(PRIORITY_LABELS)) {
      if (label.name === value.name) {
        return key;
      }
    }
  }
  return null;
}

// Start server
app.listen(PORT, async () => {
  console.log(`🛣️ Hiway Dashboard running on port ${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}`);
  console.log(`🐙 GitHub: https://github.com/${REPO_OWNER}/${REPO_NAME}`);
  
  // Initialize GitHub labels
  await initializeLabels();
});

module.exports = app;