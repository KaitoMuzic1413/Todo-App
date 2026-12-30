const dueTaskTranslations = {
  en: {
    dateLocale: 'en-US',
    notificationTitle: 'Task due soon',
    notificationContent: 'Task “{title}” is due soon.',
    emailSubject: 'Task due within 24 hours: {title}',
    emailHeading: 'Task due soon',
    emailDueLabel: 'Due:',
    emailBody: 'This task is due within the next 24 hours.',
    emailCalendarLink: 'Open calendar',
  },
  vi: {
    dateLocale: 'vi-VN',
    notificationTitle: 'Công việc sắp đến hạn',
    notificationContent: 'Công việc “{title}” sắp đến hạn.',
    emailSubject: 'Nhắc hạn công việc: {title}',
    emailHeading: 'Công việc sắp đến hạn',
    emailDueLabel: 'Hạn hoàn thành:',
    emailBody: 'Công việc sẽ đến hạn trong vòng 24 giờ tới.',
    emailCalendarLink: 'Mở lịch',
  },
};

export const getDueTaskTranslations = (language) =>
  dueTaskTranslations[language] || dueTaskTranslations.en;
