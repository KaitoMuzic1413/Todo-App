export const DELETE_REASON = Object.freeze({
  MANUAL: 'manual',
  PARENT: 'parent',
  ACCOUNT: 'account',
  INACTIVE: 'inactive',
  ADMIN: 'admin',
});

const MAX_CASCADE_DEPTH = 100;
const MAX_CASCADE_NODES = 10000;

export const buildTrashPatch = ({ reason = DELETE_REASON.MANUAL, at = new Date() } = {}) => ({
  isDeleted: true,
  deletedAt: at,
  deletedReason: reason,
  archivedAt: null,
});

export const buildArchivePatch = ({ reason = DELETE_REASON.MANUAL, at = new Date() } = {}) => ({
  isDeleted: true,
  deletedAt: at,
  deletedReason: reason,
  archivedAt: at,
});

export const buildRestorePatch = () => ({
  isDeleted: false,
  deletedAt: null,
  deletedReason: null,
  archivedAt: null,
});

export const isCascadeRecord = (record, reason) => (
  Boolean(record) && record.isDeleted === true && record.deletedReason === reason && !record.archivedAt
);

export const collectDescendantIds = (records, rootId) => {
  const byParent = new Map();
  for (const record of Array.isArray(records) ? records : []) {
    const parentId = String(record.parentTaskId || '');
    if (!parentId) continue;
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(record);
  }

  const root = String(rootId || '');
  const visited = new Set([root]);
  const queue = [{ id: root, depth: 0 }];
  const ids = [];

  while (queue.length) {
    const current = queue.shift();
    if (current.depth >= MAX_CASCADE_DEPTH) continue;
    for (const child of byParent.get(current.id) || []) {
      const childId = String(child._id || '');
      if (!childId || visited.has(childId) || ids.length >= MAX_CASCADE_NODES) continue;
      visited.add(childId);
      ids.push(child._id);
      queue.push({ id: childId, depth: current.depth + 1 });
    }
  }

  return ids;
};
