import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.MONGODB_CONNECTIONSTRING = 'mongodb://127.0.0.1:27017/test';
process.env.JWT_SECRET = 'test-access-secret-0123456789abcdef';
process.env.OTP_SECRET = 'test-otp-secret-0123456789abcdef';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { default: Task } = await import('../src/models/Task.js');
const { default: Attachment } = await import('../src/models/Attachment.js');
const { default: User } = await import('../src/models/User.js');
const { DELETE_REASON } = await import('../src/utils/deletion.js');
const { restoreTask } = await import('../src/controllers/tasksControllers.js');

const createResponse = () => ({
  statusCode: null,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

test('restoring a parent task skips descendants that were archived separately', async (t) => {
  const records = [
    { _id: 'root', parentTaskId: null },
    { _id: 'child-active', parentTaskId: 'root' },
    { _id: 'child-archived', parentTaskId: 'root' },
  ];

  t.mock.method(Task, 'findOne', async () => ({ _id: 'root' }));
  const find = t.mock.method(Task, 'find', (filter) => {
    let value;
    if (filter.status === 'complete') value = [];
    else if (filter.deletedReason === DELETE_REASON.PARENT) value = [{ _id: 'child-active' }];
    else value = records;
    return {
      select() {
        return {
          async lean() { return value; },
        };
      },
    };
  });
  t.mock.method(Task, 'findOneAndUpdate', async () => ({ _id: 'root' }));
  const taskUpdateMany = t.mock.method(Task, 'updateMany', async () => ({ modifiedCount: 1 }));
  const attachmentUpdateMany = t.mock.method(Attachment, 'updateMany', async () => ({ modifiedCount: 0 }));
  t.mock.method(User, 'findByIdAndUpdate', async () => ({}));

  const response = createResponse();
  await restoreTask(
    { params: { id: 'root' }, user: { userId: 'user-1' } },
    response
  );

  assert.equal(response.statusCode, 200);
  const cascadedCall = find.mock.calls.find(({ arguments: [filter] }) => filter.deletedReason === DELETE_REASON.PARENT);
  assert.ok(cascadedCall);
  assert.equal(cascadedCall.arguments[0].archivedAt, null);
  assert.deepEqual(taskUpdateMany.mock.calls[0].arguments[0]._id.$in, ['child-active']);
  assert.equal(taskUpdateMany.mock.calls[0].arguments[0].archivedAt, null);
  assert.deepEqual(attachmentUpdateMany.mock.calls[0].arguments[0].taskId.$in, ['root', 'child-active']);
  assert.equal(attachmentUpdateMany.mock.calls[0].arguments[0].archivedAt, null);
});
