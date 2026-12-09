export function homeOf(perms: string[]) {
  if (perms.includes('records.final_approve') || perms.includes('records.instructor_approve')) return '/records';
  if (perms.includes('schedules.view') || perms.includes('schedules.manage')) return '/schedules';
  if (perms.includes('stats.view')) return '/stats';
  return '/settings';
}
