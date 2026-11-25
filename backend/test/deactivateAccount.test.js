import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.MONGODB_CONNECTIONSTRING = 'mongodb://127.0.0.1:27017/test';
process.env.JWT_SECRET = 'test-access-secret-0123456789abcdef';
process.env.OTP_SECRET = 'test-otp-secret-0123456789abcdef';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { default: User } = await import('../src/models/User.js');
const { default: Task } = await import('../src/models/Task.js');
const { default: Attachment } = await import('../src/models/Attachment.js');
const { default: RefreshToken } = await import('../src/models/RefreshToken.js');
const { deactivateCurrentUser } = await import('../src/controllers/usersControllers.js');

const USER_ID = '507f1f77bcf86cd799439011';

const createResponse = () => ({
  statusCode: null,
  body: null,
  clearedCookie: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
  clearCookie(name, options) {
    this.clearedCookie = { name, options };
  },
});

test('self deactivation marks data for account restore while keeping user reason self', async (t) => {
  t.mock.method(User, 'findOne', () => ({
    select: async () => ({ _id: USER_ID, email: 'user@example.com' }),
  }));
  const claim = t.mock.method(User, 'findOneAndUpdate', async (_filter, update) => ({
    _id: USER_ID,
    ...update.$set,
  }));
  const tokenDelete = t.mock.method(RefreshToken, 'deleteMany', async () => ({ deletedCount: 2 }));
  const taskUpdate = t.mock.method(Task, 'updateMany', async () => ({ modifiedCount: 3 }));
  const attachmentUpdate = t.mock.method(Attachment, 'updateMany', async () => ({ modifiedCount: 1 }));
  const res = createResponse();

  await deactivateCurrentUser({ user: { userId: USER_ID } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.code, 'ACCOUNT_DEACTIVATED');
  assert.equal(claim.mock.calls[0].arguments[1].$set.deletionReason, 'self');
  assert.equal(taskUpdate.mock.calls[0].arguments[1].deletedReason, 'account');
  assert.equal(attachmentUpdate.mock.calls[0].arguments[1].deletedReason, 'account');
  assert.equal(tokenDelete.mock.callCount(), 1);
  assert.equal(res.clearedCookie.name, 'todo_refresh');
});
