const collatorCache = new Map();

const getCollator = (language, options) => {
  const key = `${language || 'default'}:${options ? 'text' : 'id'}`;
  if (!collatorCache.has(key)) {
    collatorCache.set(key, new Intl.Collator(language, options));
  }
  return collatorCache.get(key);
};

export const sortTasks = (tasks, { sortBy = 'createdAt', sortDirection, language = 'en' } = {}) => {
  const direction = sortDirection || (sortBy === 'title' ? 'asc' : 'desc');
  const textCollator = getCollator(language, { sensitivity: 'base', numeric: true });
  const idCollator = getCollator(undefined, undefined);

  const decorated = (Array.isArray(tasks) ? tasks : []).map((task) => {
    let value;
    if (sortBy === 'title') {
      value = String(task.title || '');
    } else if (sortBy === 'important') {
      value = Number(Boolean(task.important));
    } else {
      value = new Date(task.lastUsedAt || task.createdAt || 0).getTime();
    }
    return { task, value, id: String(task._id || '') };
  });

  decorated.sort((left, right) => {
    let comparison;
    if (sortBy === 'title') {
      comparison = textCollator.compare(left.value, right.value);
    } else {
      comparison = left.value - right.value;
    }
    if (direction !== 'asc') comparison *= -1;
    return comparison || idCollator.compare(left.id, right.id);
  });

  return decorated.map(({ task }) => task);
};
