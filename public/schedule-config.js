// Demo scheduling rules. All times on the simulated clock are UTC.
export const SCHEDULE_CONFIG = Object.freeze({
  opensDaysBeforeDue: 14,
  introductoryDay: 90,
  reminderHours: Object.freeze([72, 48, 24]),
  upcomingDays: 30,
  onTimeTarget: 90,
  minimumDepartmentSize: 5,
});
