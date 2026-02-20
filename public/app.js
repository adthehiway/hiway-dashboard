class HiwayDashboard {
    constructor() {
        this.tasks = { p1: [], p2: [], p3: [], p4: [] };
        this.currentEditingTask = null;
        this.init();
    }

    async init() {
        await this.loadTasks();
        this.setupEventListeners();
        this.setupDragAndDrop();
        document.getElementById('loading').style.display = 'none';
        document.getElementById('dashboard').style.display = 'block';
    }

    async loadTasks() {
        try {
            const response = await fetch('/api/tasks');
            if (response.ok) {
                this.tasks = await response.json();
                this.renderTasks();
                this.updateStats();
            } else {
                this.showToast('Failed to load tasks', 'error');
            }
        } catch (error) {
            console.error('Error loading tasks:', error);
            this.showToast('Error loading tasks', 'error');
        }
    }

    renderTasks() {
        ['p1', 'p2', 'p3', 'p4'].forEach(priority => {
            const container = document.getElementById(`${priority}-tasks`);
            container.innerHTML = '';
            
            this.tasks[priority].forEach(task => {
                const taskElement = this.createTaskElement(task, priority);
                container.appendChild(taskElement);
            });
        });
    }

    createTaskElement(task, priority) {
        const taskDiv = document.createElement('div');
        taskDiv.className = 'task-card';
        taskDiv.draggable = true;
        taskDiv.dataset.taskId = task.id;
        taskDiv.dataset.priority = priority;

        const formattedDate = new Date(task.created).toLocaleDateString();
        const truncatedDescription = task.description ? 
            (task.description.length > 100 ? task.description.substring(0, 100) + '...' : task.description) : '';

        taskDiv.innerHTML = `
            <div class="task-title">${this.escapeHtml(task.title)}</div>
            <div class="task-meta">
                <span class="task-assignee">${task.assignee || 'Unassigned'}</span>
                <span>${formattedDate}</span>
            </div>
            ${truncatedDescription ? `<div class="task-description">${this.escapeHtml(truncatedDescription)}</div>` : ''}
            <div class="task-actions">
                <a href="${task.url}" target="_blank" class="task-github-link">🐙 GitHub</a>
                <button class="btn btn-secondary btn-sm" onclick="dashboard.editTask(${task.id}, '${priority}')">✏️ Edit</button>
                <button class="btn btn-danger btn-sm" onclick="dashboard.deleteTask(${task.id}, '${priority}')">🗑️ Close</button>
            </div>
        `;

        return taskDiv;
    }

    updateStats() {
        ['p1', 'p2', 'p3', 'p4'].forEach(priority => {
            const count = this.tasks[priority].length;
            document.getElementById(`${priority}-count`).textContent = count;
            document.getElementById(`${priority}-header-count`).textContent = count;
        });
    }

    setupEventListeners() {
        // Task form submission
        document.getElementById('task-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            await this.submitTask();
        });

        // Modal overlay click to close
        document.getElementById('modal-overlay').addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                this.hideModal();
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.hideModal();
            }
        });
    }

    setupDragAndDrop() {
        // Add drag event listeners to task lists
        ['p1', 'p2', 'p3', 'p4'].forEach(priority => {
            const taskList = document.getElementById(`${priority}-tasks`);
            const column = taskList.closest('.column');
            
            column.addEventListener('dragover', (e) => {
                e.preventDefault();
                column.classList.add('drag-over');
            });

            column.addEventListener('dragleave', (e) => {
                if (!column.contains(e.relatedTarget)) {
                    column.classList.remove('drag-over');
                }
            });

            column.addEventListener('drop', async (e) => {
                e.preventDefault();
                column.classList.remove('drag-over');
                
                const taskId = e.dataTransfer.getData('text/plain');
                const sourcePriority = e.dataTransfer.getData('application/x-priority');
                
                if (sourcePriority !== priority) {
                    await this.moveTask(taskId, sourcePriority, priority);
                }
            });
        });

        // Add dragstart listener to task cards (will be added dynamically)
        document.addEventListener('dragstart', (e) => {
            if (e.target.classList.contains('task-card')) {
                e.target.classList.add('dragging');
                e.dataTransfer.setData('text/plain', e.target.dataset.taskId);
                e.dataTransfer.setData('application/x-priority', e.target.dataset.priority);
            }
        });

        document.addEventListener('dragend', (e) => {
            if (e.target.classList.contains('task-card')) {
                e.target.classList.remove('dragging');
            }
            // Remove drag-over class from all columns
            document.querySelectorAll('.column').forEach(col => {
                col.classList.remove('drag-over');
            });
        });
    }

    async moveTask(taskId, fromPriority, toPriority) {
        try {
            const response = await fetch(`/api/tasks/${taskId}/priority`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ priority: toPriority })
            });

            if (response.ok) {
                // Move task in local state
                const taskIndex = this.tasks[fromPriority].findIndex(task => task.id == taskId);
                if (taskIndex !== -1) {
                    const task = this.tasks[fromPriority].splice(taskIndex, 1)[0];
                    this.tasks[toPriority].push(task);
                    this.renderTasks();
                    this.updateStats();
                    this.showToast(`Task moved to ${toPriority.toUpperCase()}`, 'success');
                }
            } else {
                this.showToast('Failed to move task', 'error');
            }
        } catch (error) {
            console.error('Error moving task:', error);
            this.showToast('Error moving task', 'error');
        }
    }

    showAddTaskModal(priority = 'p2') {
        this.currentEditingTask = null;
        document.getElementById('modal-title').textContent = 'Add New Task';
        document.getElementById('task-title').value = '';
        document.getElementById('task-description').value = '';
        document.getElementById('task-priority').value = priority;
        document.getElementById('task-assignee').value = '';
        document.getElementById('modal-overlay').style.display = 'flex';
        document.getElementById('task-title').focus();
    }

    editTask(taskId, priority) {
        const task = this.tasks[priority].find(t => t.id == taskId);
        if (!task) return;

        this.currentEditingTask = { id: taskId, priority };
        document.getElementById('modal-title').textContent = 'Edit Task';
        document.getElementById('task-title').value = task.title;
        document.getElementById('task-description').value = task.description || '';
        document.getElementById('task-priority').value = priority;
        document.getElementById('task-assignee').value = task.assignee === 'Unassigned' ? '' : task.assignee;
        document.getElementById('modal-overlay').style.display = 'flex';
        document.getElementById('task-title').focus();
    }

    hideModal() {
        document.getElementById('modal-overlay').style.display = 'none';
        this.currentEditingTask = null;
    }

    async submitTask() {
        const title = document.getElementById('task-title').value.trim();
        const description = document.getElementById('task-description').value.trim();
        const priority = document.getElementById('task-priority').value;
        const assignee = document.getElementById('task-assignee').value.trim();

        if (!title) {
            this.showToast('Task title is required', 'error');
            return;
        }

        const taskData = { title, description, priority, assignee };

        try {
            let response;
            if (this.currentEditingTask) {
                // Update existing task
                response = await fetch(`/api/tasks/${this.currentEditingTask.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(taskData)
                });
            } else {
                // Create new task
                response = await fetch('/api/tasks', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(taskData)
                });
            }

            if (response.ok) {
                await this.loadTasks(); // Refresh tasks from server
                this.hideModal();
                this.showToast(
                    this.currentEditingTask ? 'Task updated successfully' : 'Task created successfully',
                    'success'
                );
            } else {
                const error = await response.json();
                this.showToast(error.error || 'Failed to save task', 'error');
            }
        } catch (error) {
            console.error('Error saving task:', error);
            this.showToast('Error saving task', 'error');
        }
    }

    async deleteTask(taskId, priority) {
        if (!confirm('Are you sure you want to close this task? This will close the GitHub issue.')) {
            return;
        }

        try {
            const response = await fetch(`/api/tasks/${taskId}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                // Remove from local state
                this.tasks[priority] = this.tasks[priority].filter(task => task.id != taskId);
                this.renderTasks();
                this.updateStats();
                this.showToast('Task closed successfully', 'success');
            } else {
                this.showToast('Failed to close task', 'error');
            }
        } catch (error) {
            console.error('Error closing task:', error);
            this.showToast('Error closing task', 'error');
        }
    }

    async refreshTasks() {
        this.showToast('Refreshing tasks...', 'info');
        await this.loadTasks();
        this.showToast('Tasks refreshed', 'success');
    }

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;

        const container = document.getElementById('toast-container');
        container.appendChild(toast);

        // Trigger animation
        setTimeout(() => toast.classList.add('show'), 100);

        // Auto remove after 3 seconds
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                if (toast.parentNode) {
                    container.removeChild(toast);
                }
            }, 300);
        }, 3000);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Global functions for HTML onclick handlers
window.showAddTaskModal = (priority) => dashboard.showAddTaskModal(priority);
window.refreshTasks = () => dashboard.refreshTasks();
window.hideModal = () => dashboard.hideModal();

// Initialize dashboard when DOM is loaded
let dashboard;
document.addEventListener('DOMContentLoaded', () => {
    dashboard = new HiwayDashboard();
});

// Export for OpenClaw integration
if (typeof module !== 'undefined' && module.exports) {
    module.exports = HiwayDashboard;
}