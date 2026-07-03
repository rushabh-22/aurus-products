import { API } from '@/utils/API';

const normalizeIdentityKey = (value) => {
    if (!value || typeof value !== 'string') return '';
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
};

const coerceIdentityName = (entry) => {
    if (!entry) return '';
    if (typeof entry === 'string') return entry;
    if (typeof entry === 'object') return entry.name || '';
    return '';
};

export const buildIdentityValidationMeta = (changedIdentities, tasks) => {
    const meta = new Map();
    const addIdentity = (name) => {
        const normalized = normalizeIdentityKey(name);
        if (!normalized) return null;
        let entry = meta.get(normalized);
        if (!entry) {
            entry = { key: normalized, name: name.trim(), taskIds: new Set() };
            meta.set(normalized, entry);
        }
        return entry;
    };

    const changedNames = (changedIdentities || [])
        .map(coerceIdentityName)
        .map((name) => name.trim())
        .filter(Boolean);

    changedNames.forEach((name) => addIdentity(name));

    (tasks || []).forEach((task) => {
        const taskId = task.task_id || task.taskId || task.id;
        if (!taskId) return;
        let identityNames = Array.isArray(task.identity_names) ? task.identity_names : [];
        if (!identityNames.length && changedNames.length) {
            identityNames = changedNames;
        }
        identityNames.forEach((name) => {
            const entry = addIdentity(name);
            if (entry) entry.taskIds.add(taskId);
        });
    });

    return Array.from(meta.values());
};

const isTaskDoneStatus = (status) => {
    const normalized = (status || '').toLowerCase();
    return ['validated', 'failed', 'error', 'timeout'].includes(normalized);
};

export const summarizeIdentityProgress = (meta, taskStatusById) => (
    (meta || []).map((entry) => {
        const taskIds = Array.from(entry.taskIds);
        const completed = taskIds.filter((id) => isTaskDoneStatus(taskStatusById[id])).length;
        const total = taskIds.length;
        return {
            key: entry.key,
            name: entry.name,
            totalFiles: total,
            completedFiles: completed,
            status: total === 0 || completed >= total ? 'done' : 'validating',
        };
    })
);

const normalizeTask = (task) => ({
    ...task,
    task_id: task.task_id || task.taskId || task.id,
});

const fetchTaskStatus = async (task) => {
    try {
        const response = await API.get(`/check-status/${task.task_id}/`);
        return {
            task_id: task.task_id,
            file_id: task.file_id,
            status: response.data.status,
        };
    } catch (error) {
        console.error(`Failed to check status for task ${task.task_id}:`, error);
        return {
            task_id: task.task_id,
            file_id: task.file_id,
            status: 'error',
        };
    }
};

export const pollAllTasks = async (taskData, onProgress) => {
    const maxRetries = 60;
    const pollInterval = 2000;
    const tasks = (taskData || []).map(normalizeTask).filter((task) => task.task_id);

    if (!tasks.length) return;

    const taskStatusById = {};
    const completedTasks = new Set();
    let attempts = 0;

    while (completedTasks.size < tasks.length && attempts < maxRetries) {
        const pendingTasks = tasks.filter((task) => !completedTasks.has(task.task_id));
        const statusResults = await Promise.all(pendingTasks.map(fetchTaskStatus));

        statusResults.forEach((result) => {
            taskStatusById[result.task_id] = result.status;
            if (isTaskDoneStatus(result.status)) {
                completedTasks.add(result.task_id);
            }
        });

        if (onProgress) {
            onProgress({ ...taskStatusById });
        }

        if (completedTasks.size < tasks.length) {
            await new Promise((resolve) => setTimeout(resolve, pollInterval));
            attempts++;
        }
    }

    if (attempts >= maxRetries) {
        console.warn('Polling timeout reached. Some tasks may still be processing.');
        throw new Error('Task polling timeout - some files may still be processing');
    }
};
