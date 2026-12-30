import Task from '../models/Task.js';
import { sendEmail } from './email.js';
import { getDueTaskTranslations } from './dueTaskTranslations.js';

const EMAIL_RETRY_DELAY_MS = 60 * 60 * 1000;

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

const formatDueDate = (date, timeZone, t) => {
  let validTimeZone = timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: validTimeZone }).format(date);
  } catch {
    validTimeZone = 'UTC';
  }
  return new Intl.DateTimeFormat(t.dateLocale, {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: validTimeZone,
  }).format(date);
};

export const runDueTaskEmailReminders = async (now = new Date()) => {
  try {
    const upperBound = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const dueTasks = await Task.find({
      isDeleted: false,
      status: 'active',
      dueAt: { $gt: now, $lte: upperBound },
      dueEmailReminderSentFor: null,
      $and: [
        {
          $or: [
            { dueEmailReminderRetryAfter: null },
            { dueEmailReminderRetryAfter: { $lte: now } },
          ],
        },
        { $or: [{ contentType: 'task' }, { contentType: { $exists: false } }] },
      ],
    }).populate('userId', 'email preferences.language').limit(100);

    let sent = 0;
    for (const task of dueTasks) {
      if (!task.userId?.email) continue;

      // Claim this schedule before sending so concurrent server instances do not email twice.
      const claim = await Task.findOneAndUpdate(
        { _id: task._id, dueAt: task.dueAt, dueEmailReminderSentFor: null, status: 'active', isDeleted: false },
        { $set: { dueEmailReminderSentFor: task.dueAt } },
        { returnDocument: 'after' }
      );
      if (!claim) continue;

      const t = getDueTaskTranslations(task.userId.preferences?.language);
      const title = escapeHtml(task.title);
      const dueDate = escapeHtml(formatDueDate(task.dueAt, task.timeZone, t));
      const frontendUrl = process.env.FRONTEND_URL || 'https://todo-app.kaitomuzicvn.workers.dev';
      const subject = t.emailSubject.replace('{title}', task.title);
      const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#1e293b"><h2>${t.emailHeading}</h2><p><strong>${title}</strong></p><p>${t.emailDueLabel} ${dueDate}</p><p>${t.emailBody}</p><p><a href="${frontendUrl}/calendar">${t.emailCalendarLink}</a></p></div>`;

      try {
        await sendEmail({ to: task.userId.email, subject, html });
        await Task.updateOne(
          { _id: task._id, dueAt: task.dueAt, dueEmailReminderSentFor: task.dueAt },
          { $set: { dueEmailReminderRetryAfter: null } }
        );
        sent += 1;
      } catch (error) {
        await Task.updateOne(
          { _id: task._id, dueAt: task.dueAt, dueEmailReminderSentFor: task.dueAt },
          {
            $set: {
              dueEmailReminderSentFor: null,
              dueEmailReminderRetryAfter: new Date(now.getTime() + EMAIL_RETRY_DELAY_MS),
            },
          }
        );
        console.error(
          `Could not send due reminder for task ${task._id}; will retry after `
          + `${new Date(now.getTime() + EMAIL_RETRY_DELAY_MS).toISOString()}: ${error.message}`
        );
      }
    }

    return sent;
  } catch (error) {
    console.error('Could not process scheduled task reminder emails:', error);
    return 0;
  }
};
