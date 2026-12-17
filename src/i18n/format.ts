// Date/time formatting shared by server and client components. School times are
// shown in Ethiopian time (Africa/Addis_Ababa) in the reader's language.
export const SCHOOL_TIME_ZONE = 'Africa/Addis_Ababa';

export function formatDateTime(date: Date | string, intl: string) {
  return new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: SCHOOL_TIME_ZONE }).format(new Date(date));
}

export function formatDate(date: Date | string, intl: string) {
  return new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', year: 'numeric', timeZone: SCHOOL_TIME_ZONE }).format(new Date(date));
}
